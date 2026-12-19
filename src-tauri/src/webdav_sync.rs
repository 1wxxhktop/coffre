//! Synchronisation WebDAV côté utilisateur (S01, opt-in).
//!
//! Aucun serveur Coffre : l’utilisateur fournit l’URL de son propre serveur
//! WebDAV et ses identifiants pour chaque requête. Ce module ne journalise
//! jamais les identifiants et refuse toute URL non HTTPS (sauf boucle locale
//! explicite, pour les tests). Les réponses sont plafonnées et les requêtes
//! ont un délai maximal. Les manifestes ne transitent qu’en mémoire ; les
//! blobs, eux, sont lus et écrits dans `vault/blobs/` par les commandes
//! `webdav_blobs_upload`/`webdav_blobs_download` (octets déjà chiffrés,
//! jamais supprimés côté serveur).

use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::Duration;

use base64::{Engine as _, engine::general_purpose::STANDARD};
use serde::Serialize;

const MAX_PROPFIND_BYTES: usize = 1_000_000;
const MAX_FILE_BYTES: usize = 100 * 1024 * 1024;
const CONFLICT_PREFIX: &str = "WEBDAV_CONFLICT";

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WebDavGetResult {
    pub etag: Option<String>,
    pub contents: String,
}

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .connect_timeout(Duration::from_secs(10))
        .build()
        .map_err(|_| "Client réseau indisponible".to_string())
}

/// Valide l’URL distante : HTTPS partout, HTTP seulement en boucle locale
/// explicite (127.0.0.1, localhost, ::1). Aucun identifiant dans l’URL.
fn validate_url(raw: &str) -> Result<reqwest::Url, String> {
    let url = reqwest::Url::parse(raw.trim()).map_err(|_| "URL WebDAV invalide".to_string())?;
    if !url.username().is_empty() || url.password().is_some() {
        return Err("L’URL WebDAV ne doit pas contenir d’identifiant".into());
    }
    let host = url.host_str().unwrap_or("");
    let loopback = matches!(host, "127.0.0.1" | "localhost" | "::1");
    let ok = match url.scheme() {
        "https" => true,
        "http" => loopback,
        _ => false,
    };
    if !ok {
        return Err(
            "URL WebDAV refusée : HTTPS requis (HTTP réservé à 127.0.0.1/localhost pour les tests)"
                .into(),
        );
    }
    Ok(url)
}

fn auth_header(username: &str, password: &str) -> String {
    format!(
        "Basic {}",
        STANDARD.encode(format!("{username}:{password}"))
    )
}

async fn read_capped(mut response: reqwest::Response, max: usize) -> Result<Vec<u8>, String> {
    let mut bytes = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| "Réponse du serveur WebDAV illisible".to_string())?
    {
        if bytes.len() + chunk.len() > max {
            return Err("Réponse du serveur WebDAV trop volumineuse".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    Ok(bytes)
}

fn status_error(status: reqwest::StatusCode) -> String {
    if status.as_u16() == 412 {
        format!("{CONFLICT_PREFIX} : le fichier distant a été modifié entre-temps")
    } else {
        format!("Le serveur WebDAV a répondu avec le statut {status}")
    }
}

/// Extrait les `<href>` d’un corps `207 Multi-Status` sans dépendance XML :
/// seuls les chemins nous intéressent, jamais leur contenu.
fn hrefs(body: &str) -> Vec<String> {
    let mut result = Vec::new();
    let mut rest = body;
    while let Some(open) = rest.find('<') {
        let Some(close) = rest[open..].find('>') else {
            break;
        };
        let tag = &rest[open + 1..open + close];
        let local = tag.rsplit(':').next().unwrap_or(tag);
        if local != "href" || tag.starts_with('/') {
            rest = &rest[open + close + 1..];
            continue;
        }
        let after = &rest[open + close + 1..];
        let Some(end) = after.find('<') else { break };
        result.push(after[..end].to_string());
        rest = &after[end..];
    }
    result
}

#[tauri::command]
pub async fn webdav_propfind(
    url: String,
    username: String,
    password: String,
) -> Result<Vec<String>, String> {
    let url = validate_url(&url)?;
    let response = client()?
        .request(reqwest::Method::from_bytes(b"PROPFIND").unwrap(), url)
        .header("Depth", "1")
        .header("Authorization", auth_header(&username, &password))
        .send()
        .await
        .map_err(|_| "Serveur WebDAV injoignable".to_string())?;
    if !response.status().is_success() && response.status().as_u16() != 207 {
        return Err(status_error(response.status()));
    }
    let bytes = read_capped(response, MAX_PROPFIND_BYTES).await?;
    let text = String::from_utf8_lossy(&bytes);
    Ok(hrefs(&text))
}

#[tauri::command]
pub async fn webdav_get(
    url: String,
    username: String,
    password: String,
) -> Result<Option<WebDavGetResult>, String> {
    let url = validate_url(&url)?;
    let response = client()?
        .get(url)
        .header("Authorization", auth_header(&username, &password))
        .send()
        .await
        .map_err(|_| "Serveur WebDAV injoignable".to_string())?;
    if response.status().as_u16() == 404 {
        return Ok(None);
    }
    if !response.status().is_success() {
        return Err(status_error(response.status()));
    }
    let etag = response
        .headers()
        .get(reqwest::header::ETAG)
        .and_then(|value| value.to_str().ok())
        .map(|value| value.to_string());
    let bytes = read_capped(response, MAX_FILE_BYTES).await?;
    let contents = String::from_utf8(bytes)
        .map_err(|_| "Le fichier distant n’est pas un fichier Coffre valide".to_string())?;
    Ok(Some(WebDavGetResult { etag, contents }))
}

#[tauri::command]
pub async fn webdav_put(
    url: String,
    username: String,
    password: String,
    contents: String,
    if_match: Option<String>,
) -> Result<Option<String>, String> {
    if contents.len() > MAX_FILE_BYTES {
        return Err("Fichier à envoyer trop volumineux".into());
    }
    let url = validate_url(&url)?;
    let client = client()?;
    let mut request = client
        .put(url)
        .header("Authorization", auth_header(&username, &password))
        .header("Content-Type", "application/octet-stream")
        .body(contents);
    request = match if_match.filter(|value| !value.trim().is_empty()) {
        Some(etag) => request.header("If-Match", etag),
        None => request.header("If-None-Match", "*"),
    };
    let response = request
        .send()
        .await
        .map_err(|_| "Serveur WebDAV injoignable".to_string())?;
    if response.status().as_u16() == 412 {
        return Err(status_error(response.status()));
    }
    if !response.status().is_success() {
        return Err(status_error(response.status()));
    }
    Ok(response
        .headers()
        .get(reqwest::header::ETAG)
        .and_then(|value| value.to_str().ok())
        .map(|value| value.to_string()))
}

/// Provisionne la collection distante du coffre : MKCOL Coffre/ puis
/// Coffre/<file_id>/ (dans cet ordre, le parent doit exister pour
/// l'enfant sur les serveurs stricts comme Nextcloud/SabreDAV).
/// Réutilise ensure_collection : 405 (déjà là) est un succès, tout
/// autre échec est nommé par status_error, sans jamais journaliser
/// les identifiants. Aucun PUT n'est tenté tant que cette commande
/// n'a pas réussi, donc aucun manifeste n'atterrit dans un dossier
/// absent (409) ni n'écrase quoi que ce soit.
#[tauri::command]
pub async fn webdav_prepare(
    url: String,
    username: String,
    password: String,
    file_id: String,
) -> Result<(), String> {
    crate::sync_store::validate_file_id(&file_id)?;
    let base = validate_url(&url)?;
    let auth = auth_header(&username, &password);
    let client = client()?;
    let base_str = base.as_str().trim_end_matches('/');
    ensure_collection(&client, &format!("{base_str}/Coffre/"), &auth).await?;
    ensure_collection(&client, &format!("{base_str}/Coffre/{file_id}/"), &auth).await?;
    Ok(())
}

const MAX_BLOB_BYTES: usize = 100 * 1024 * 1024;

#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WebDavBlobUploadReport {
    pub uploaded: u32,
    pub present: u32,
    pub missing_local: Vec<String>,
    pub failed: Vec<String>,
    /// Le PROPFIND listant les blobs déjà présents a échoué (panne
    /// serveur, 5xx) : les PUT idempotents ont été tentés sans cette
    /// liste, jamais en aveugle silencieux (un 404 reste un ensemble
    /// vide légitime, sans ce drapeau).
    pub listing_failed: bool,
}

#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WebDavBlobDownloadReport {
    pub downloaded: u32,
    pub present_local: u32,
    pub missing_remote: Vec<String>,
    pub failed: Vec<String>,
}

fn blob_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(300))
        .connect_timeout(Duration::from_secs(10))
        .build()
        .map_err(|_| "Client réseau indisponible".to_string())
}

/// Crée la collection si elle n’existe pas (201) ; 405 = déjà là, succès.
async fn ensure_collection(client: &reqwest::Client, url: &str, auth: &str) -> Result<(), String> {
    let response = client
        .request(reqwest::Method::from_bytes(b"MKCOL").unwrap(), url)
        .header("Authorization", auth)
        .send()
        .await
        .map_err(|_| "Serveur WebDAV injoignable".to_string())?;
    let status = response.status();
    if status.is_success() || status.as_u16() == 405 {
        Ok(())
    } else {
        Err(status_error(status))
    }
}

/// Noms des blobs déjà présents côté serveur (PROPFIND profondeur 1).
async fn listed_blob_ids(
    client: &reqwest::Client,
    blobs_url: &str,
    auth: &str,
) -> Result<std::collections::HashSet<String>, String> {
    let response = client
        .request(reqwest::Method::from_bytes(b"PROPFIND").unwrap(), blobs_url)
        .header("Depth", "1")
        .header("Authorization", auth)
        .send()
        .await
        .map_err(|_| "Serveur WebDAV injoignable".to_string())?;
    if response.status().as_u16() == 404 {
        return Ok(std::collections::HashSet::new());
    }
    if !response.status().is_success() && response.status().as_u16() != 207 {
        return Err(status_error(response.status()));
    }
    let bytes = read_capped(response, MAX_PROPFIND_BYTES).await?;
    let text = String::from_utf8_lossy(&bytes);
    let mut names = std::collections::HashSet::new();
    for href in hrefs(&text) {
        let name = href.trim_end_matches('/').rsplit('/').next().unwrap_or("");
        if name != "blobs" && crate::blob_store::valid_id(name) {
            names.insert(name.to_string());
        }
    }
    Ok(names)
}

fn unique_ids(ids: &[String]) -> Vec<&str> {
    let mut seen = std::collections::HashSet::new();
    let mut unique = Vec::new();
    for id in ids {
        if seen.insert(id.as_str()) {
            unique.push(id.as_str());
        }
    }
    unique
}

/// Téléverse les blobs référencés, en écriture seule si absents.
///
/// Idempotent : un blob déjà présent côté serveur n’est jamais réécrit
/// (PUT `If-None-Match: *`, 412 = course gagnée par un autre appareil)
/// et rien n’est jamais supprimé. Une interruption entre deux blobs, ou
/// entre les blobs et le manifeste, se termine au passage suivant : seuls
/// les manquants sont téléversés. Les échecs par blob sont rapportés sans
/// interrompre les autres ; la création des collections est en meilleur
/// effort et un listing de l’existant en échec est signalé par
/// listing_failed, sans abandon global (disque plein serveur : chaque
/// PUT échoue alors nommé par blob, jamais de réécriture).
pub(crate) async fn upload_blobs(
    base: &reqwest::Url,
    username: &str,
    password: &str,
    file_id: &str,
    ids: &[String],
    local_dir: &Path,
) -> Result<WebDavBlobUploadReport, String> {
    crate::sync_store::validate_file_id(file_id)?;
    let mut report = WebDavBlobUploadReport::default();
    let unique = unique_ids(ids);
    if unique.is_empty() {
        return Ok(report);
    }
    let auth = auth_header(username, password);
    let base_str = base.as_str().trim_end_matches('/');
    let prefix = format!("{base_str}/Coffre/{file_id}");
    let blobs_url = format!("{prefix}/blobs/");
    let client = blob_client()?;
    // Création des collections en meilleur effort : un échec (disque
    // plein ou quota côté serveur, lecture seule) ne doit pas abandonner
    // l'ensemble. Chaque PUT échouera alors nommé par blob (ou réussira
    // si la collection existait déjà), et le passage suivant réessaiera.
    let _ = ensure_collection(&client, &format!("{base_str}/Coffre/"), &auth).await;
    let _ = ensure_collection(&client, &format!("{prefix}/"), &auth).await;
    let _ = ensure_collection(&client, &blobs_url, &auth).await;
    // Listing en échec : signalé nommément (listing_failed) plutôt
    // qu'un ensemble vide silencieux qui rapporterait de faux
    // missing_local. Les PUT restent tentés : If-None-Match les rend
    // idempotents, un 412 signifie alors « déjà présent ».
    let existing = match listed_blob_ids(&client, &blobs_url, &auth).await {
        Ok(existing) => existing,
        Err(_) => {
            report.listing_failed = true;
            std::collections::HashSet::new()
        }
    };

    for id in unique {
        if !crate::blob_store::valid_id(id) {
            report.missing_local.push(id.to_string());
            continue;
        }
        if existing.contains(id) {
            report.present += 1;
            continue;
        }
        let path = local_dir.join(id);
        // Taille contrôlée par métadonnée AVANT toute lecture : un
        // fichier local de plus de 100 Mio est rejeté (failed) sans
        // charger son contenu en mémoire. Résultat du bloc :
        // Err(true) = trop volumineux, Err(false) = absent/illisible.
        // Le contrôle après lecture ci-dessous reste un garde-fou si
        // le fichier grandit entre la métadonnée et la lecture.
        let read = tauri::async_runtime::spawn_blocking(move || -> Result<Vec<u8>, bool> {
            let metadata = std::fs::metadata(&path).map_err(|_| false)?;
            if metadata.len() > MAX_BLOB_BYTES as u64 {
                return Err(true);
            }
            std::fs::read(&path).map_err(|_| false)
        })
        .await;
        let bytes = match read {
            Ok(Ok(bytes)) => bytes,
            Ok(Err(true)) => {
                report.failed.push(id.to_string());
                continue;
            }
            Ok(Err(false)) => {
                report.missing_local.push(id.to_string());
                continue;
            }
            Err(_) => {
                report.failed.push(id.to_string());
                continue;
            }
        };
        if bytes.len() > MAX_BLOB_BYTES {
            report.failed.push(id.to_string());
            continue;
        }
        let url = format!("{prefix}/blobs/{id}");
        let sent = client
            .put(url)
            .header("Authorization", &auth)
            .header("Content-Type", "application/octet-stream")
            .header("If-None-Match", "*")
            .body(bytes)
            .send()
            .await;
        match sent {
            Ok(response) if response.status().is_success() => report.uploaded += 1,
            // Un autre appareil a créé le blob entre le PROPFIND et le PUT :
            // le contenu est déjà là, c’est un succès idempotent.
            Ok(response) if response.status().as_u16() == 412 => report.present += 1,
            _ => report.failed.push(id.to_string()),
        }
    }
    Ok(report)
}

struct DownloadTemp {
    path: PathBuf,
    armed: bool,
}

impl Drop for DownloadTemp {
    fn drop(&mut self) {
        if self.armed {
            let _ = std::fs::remove_file(&self.path);
        }
    }
}

/// Récupère les blobs absents localement, sans jamais écraser l’existant.
///
/// Chaque téléchargement aboutit dans un fichier temporaire local puis
/// est publié par liaison dure exclusive (hard_link) : un corps
/// tronqué ou une coupure ne laisse jamais un blob partiel sous son nom
/// définitif, et le passage suivant réessaie.
/// Un blob absent côté serveur (ancien manifeste de phase 1, par exemple)
/// est rapporté dans `missing_remote`, sans faire échouer les autres.
pub(crate) async fn download_blobs(
    base: &reqwest::Url,
    username: &str,
    password: &str,
    file_id: &str,
    ids: &[String],
    local_dir: &Path,
) -> Result<WebDavBlobDownloadReport, String> {
    crate::sync_store::validate_file_id(file_id)?;
    let mut report = WebDavBlobDownloadReport::default();
    let unique = unique_ids(ids);
    if unique.is_empty() {
        return Ok(report);
    }
    // Disque plein ou dossier local impossible : échecs nommés par blob
    // plutôt qu'un abandon global — le coffre local reste intact et le
    // passage suivant réessaiera après libération d'espace.
    if std::fs::create_dir_all(local_dir).is_err() {
        for id in unique {
            report.failed.push(id.to_string());
        }
        return Ok(report);
    }
    let auth = auth_header(username, password);
    let base_str = base.as_str().trim_end_matches('/');
    let prefix = format!("{base_str}/Coffre/{file_id}");
    let client = blob_client()?;

    'ids: for id in unique {
        if !crate::blob_store::valid_id(id) {
            report.failed.push(id.to_string());
            continue;
        }
        let target = local_dir.join(id);
        if target.is_file() {
            report.present_local += 1;
            continue;
        }
        let url = format!("{prefix}/blobs/{id}");
        let mut response = match client.get(&url).header("Authorization", &auth).send().await {
            Ok(response) => response,
            Err(_) => {
                report.failed.push(id.to_string());
                continue;
            }
        };
        if response.status().as_u16() == 404 {
            report.missing_remote.push(id.to_string());
            continue;
        }
        if !response.status().is_success() {
            report.failed.push(id.to_string());
            continue;
        }
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|duration| duration.as_nanos())
            .unwrap_or(0);
        let temp_path = local_dir.join(format!(".{id}.dl-{}-{nanos}.tmp", std::process::id()));
        let mut temp = DownloadTemp {
            path: temp_path,
            armed: true,
        };
        let mut options = std::fs::OpenOptions::new();
        options.create_new(true).write(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        let mut file = match options.open(&temp.path) {
            Ok(file) => file,
            Err(_) => {
                report.failed.push(id.to_string());
                continue 'ids;
            }
        };
        let mut written: usize = 0;
        let mut failed = false;
        loop {
            match response.chunk().await {
                Ok(Some(chunk)) => {
                    written += chunk.len();
                    if written > MAX_BLOB_BYTES || file.write_all(&chunk).is_err() {
                        failed = true;
                        break;
                    }
                }
                Ok(None) => break,
                Err(_) => {
                    failed = true;
                    break;
                }
            }
        }
        if failed || file.flush().is_err() {
            report.failed.push(id.to_string());
            continue 'ids;
        }
        drop(file);
        // Publication sans jamais écraser : hard_link crée la cible de
        // façon exclusive (échec AlreadyExists si un autre passage a
        // publié entre-temps) — là où un contrôle is_file suivi d'un
        // rename perdrait la course sous Unix (rename écrase). Le
        // temporaire est ensuite retiré ; sur AlreadyExists, il est
        // nettoyé par le Drop et le blob existant est conservé.
        match std::fs::hard_link(&temp.path, &target) {
            Ok(()) => {
                let _ = std::fs::remove_file(&temp.path);
                temp.armed = false;
                report.downloaded += 1;
            }
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => {
                report.present_local += 1;
            }
            // Repli rename uniquement si la liaison dure est inapplicable
            // (système de fichiers sans hard links) : le temporaire et la
            // cible sont dans le même dossier, et le contrôle is_file
            // juste avant réduit la fenêtre de course au minimum —
            // aucun autre repli n'est tenté, un échec est rapporté et
            // réessayé au passage suivant.
            Err(error) if error.kind() == std::io::ErrorKind::Unsupported => {
                if target.is_file() {
                    // Un autre téléchargement a abouti entre-temps : on garde le sien.
                    report.present_local += 1;
                    continue 'ids;
                }
                match std::fs::rename(&temp.path, &target) {
                    Ok(()) => {
                        temp.armed = false;
                        report.downloaded += 1;
                    }
                    Err(_) => report.failed.push(id.to_string()),
                }
            }
            Err(_) => report.failed.push(id.to_string()),
        }
    }
    Ok(report)
}

#[tauri::command]
pub async fn webdav_blobs_upload(
    app: tauri::AppHandle,
    url: String,
    username: String,
    password: String,
    file_id: String,
    ids: Vec<String>,
) -> Result<WebDavBlobUploadReport, String> {
    let base = validate_url(&url)?;
    let dir = crate::blob_store::blob_dir(&app)?;
    upload_blobs(&base, &username, &password, &file_id, &ids, &dir).await
}

#[tauri::command]
pub async fn webdav_blobs_download(
    app: tauri::AppHandle,
    url: String,
    username: String,
    password: String,
    file_id: String,
    ids: Vec<String>,
) -> Result<WebDavBlobDownloadReport, String> {
    let base = validate_url(&url)?;
    let dir = crate::blob_store::blob_dir(&app)?;
    download_blobs(&base, &username, &password, &file_id, &ids, &dir).await
}

#[cfg(test)]
mod tests {
    // Identifiant de harnais de test uniquement (serveur loopback).
    const TEST_PASSWORD: &str = "secret"; // codeql[rust/hard-coded-cryptographic-value]
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::sync::{Arc, Mutex};

    /// Stub HTTP minimal : enregistre les requêtes et répond selon le script
    /// fourni (fonction du texte de la requête).
    fn stub(
        expected: usize,
        script: impl Fn(&str) -> String + Send + 'static,
    ) -> (String, Arc<Mutex<Vec<String>>>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let requests: Arc<Mutex<Vec<String>>> = Arc::new(Mutex::new(Vec::new()));
        let recorded = Arc::clone(&requests);
        std::thread::spawn(move || {
            for _ in 0..expected {
                let Ok((mut stream, _)) = listener.accept() else {
                    return;
                };
                let mut buffer = Vec::new();
                let mut chunk = [0u8; 4096];
                // Lit en-têtes puis le corps selon Content-Length.
                loop {
                    match stream.read(&mut chunk) {
                        Ok(0) | Err(_) => break,
                        Ok(n) => {
                            buffer.extend_from_slice(&chunk[..n]);
                            let text = String::from_utf8_lossy(&buffer);
                            if let Some(pos) = text.find("\r\n\r\n") {
                                let head = &text[..pos];
                                let mut len = 0usize;
                                for line in head.lines() {
                                    if let Some(value) =
                                        line.to_ascii_lowercase().strip_prefix("content-length:")
                                    {
                                        len = value.trim().parse().unwrap_or(0);
                                    }
                                }
                                if buffer.len() >= pos + 4 + len {
                                    break;
                                }
                            }
                        }
                    }
                }
                let request = String::from_utf8_lossy(&buffer).to_string();
                recorded.lock().unwrap().push(request.clone());
                let response = script(&request);
                let _ = stream.write_all(response.as_bytes());
            }
        });
        (format!("http://127.0.0.1:{port}/dav"), requests)
    }

    fn http_head(status: &str, extra: &str, body: &str) -> String {
        format!(
            "HTTP/1.1 {status}\r\nContent-Length: {}\r\n{extra}Connection: close\r\n\r\n{body}",
            body.len()
        )
    }

    #[test]
    fn url_validation() {
        assert!(validate_url("https://example.com/dav").is_ok());
        assert!(validate_url("http://127.0.0.1:8080/dav").is_ok());
        assert!(validate_url("http://localhost:8080/dav").is_ok());
        assert!(validate_url("http://example.com/dav").is_err());
        assert!(validate_url("https://user:pw@example.com/dav").is_err());
        assert!(validate_url("pas une url").is_err());
    }

    #[test]
    fn propfind_sends_depth_one() {
        tauri::async_runtime::block_on(async {
            let body = "<?xml version=\"1.0\"?><d:multistatus xmlns:d=\"DAV:\">\
                <d:response><d:href>/dav/</d:href></d:response>\
                <d:response><d:href>/dav/w_abc.coffre</d:href></d:response>\
                </d:multistatus>";
            let (url, requests) = stub(1, move |_| http_head("207 Multi-Status", "", body));
            let hrefs = webdav_propfind(url, "alice".into(), TEST_PASSWORD.into())
                .await
                .unwrap();
            assert_eq!(
                hrefs,
                vec!["/dav/".to_string(), "/dav/w_abc.coffre".to_string()]
            );
            let recorded = requests.lock().unwrap();
            let request = &recorded[0];
            assert!(request.starts_with("PROPFIND"), "{request}");
            assert!(
                request.to_ascii_lowercase().contains("depth: 1"),
                "{request}"
            );
            assert!(
                request
                    .to_ascii_lowercase()
                    .contains("authorization: basic "),
                "{request}"
            );
            assert!(
                !request.contains(TEST_PASSWORD),
                "le mot de passe ne doit pas passer en clair : {request}"
            );
        });
    }

    #[test]
    fn upload_signale_un_listing_en_echec_et_poursuit_les_put_idempotents() {
        tauri::async_runtime::block_on(async {
            let dir = temp_blob_dir("listing-echec");
            std::fs::write(dir.0.join("blob_un"), [1u8, 2, 3]).unwrap();
            // MKCOL x3 (201), PROPFIND en panne (500), puis le PUT (201).
            let (url, requests) = stub(5, |request| {
                if request.starts_with("PROPFIND") {
                    http_head("500 Internal Server Error", "", "")
                } else {
                    http_head("201 Created", "", "")
                }
            });
            let base = validate_url(&url).unwrap();
            let rapport = upload_blobs(
                &base,
                "alice",
                TEST_PASSWORD,
                "vf_listing",
                &["blob_un".to_string()],
                &dir.0,
            )
            .await
            .expect("un listing en échec ne doit pas abandonner le téléversement");
            assert!(rapport.listing_failed, "{rapport:?}");
            assert_eq!(rapport.uploaded, 1, "{rapport:?}");
            assert_eq!(rapport.failed, Vec::<String>::new(), "{rapport:?}");
            assert_eq!(rapport.missing_local, Vec::<String>::new(), "{rapport:?}");
            {
                let recorded = requests.lock().unwrap();
                assert!(
                    recorded.iter().any(|r| r.starts_with("PUT")),
                    "le PUT idempotent doit être tenté : {recorded:?}"
                );
            }

            // Listing nominal listant déjà le blob : présent, aucun PUT,
            // listing_failed reste faux.
            let body = "<?xml version=\"1.0\"?><d:multistatus xmlns:d=\"DAV:\">\
                <d:response><d:href>/dav/Coffre/vf_listing/blobs/blob_un</d:href></d:response>\
                </d:multistatus>";
            let (url, _requests) = stub(4, move |request| {
                if request.starts_with("PROPFIND") {
                    http_head("207 Multi-Status", "", body)
                } else {
                    http_head("201 Created", "", "")
                }
            });
            let base = validate_url(&url).unwrap();
            let rapport = upload_blobs(
                &base,
                "alice",
                TEST_PASSWORD,
                "vf_listing",
                &["blob_un".to_string()],
                &dir.0,
            )
            .await
            .unwrap();
            assert!(!rapport.listing_failed, "{rapport:?}");
            assert_eq!(rapport.present, 1, "{rapport:?}");
            assert_eq!(rapport.uploaded, 0, "{rapport:?}");
        });
    }

    #[test]
    fn get_returns_etag_and_body() {
        tauri::async_runtime::block_on(async {
            let (url, _requests) = stub(1, |_| {
                http_head("200 OK", "ETag: \"v42\"\r\n", "{\"format\":\"coffre\"}")
            });
            let result = webdav_get(url, "u".into(), "p".into())
                .await
                .unwrap()
                .unwrap();
            assert_eq!(result.etag.as_deref(), Some("\"v42\""));
            assert_eq!(result.contents, "{\"format\":\"coffre\"}");
        });
    }

    #[test]
    fn get_missing_returns_none() {
        tauri::async_runtime::block_on(async {
            let (url, _requests) = stub(1, |_| http_head("404 Not Found", "", ""));
            assert!(
                webdav_get(url, "u".into(), "p".into())
                    .await
                    .unwrap()
                    .is_none()
            );
        });
    }

    #[test]
    fn put_sends_if_match() {
        tauri::async_runtime::block_on(async {
            let (url, requests) = stub(1, |_| http_head("201 Created", "ETag: \"v43\"\r\n", ""));
            let etag = webdav_put(
                url,
                "u".into(),
                "p".into(),
                "{\"x\":1}".into(),
                Some("\"v42\"".into()),
            )
            .await
            .unwrap();
            assert_eq!(etag.as_deref(), Some("\"v43\""));
            let recorded = requests.lock().unwrap();
            let request = &recorded[0];
            assert!(request.starts_with("PUT"), "{request}");
            assert!(
                request.to_ascii_lowercase().contains("if-match: \"v42\""),
                "{request}"
            );
            assert!(request.contains("{\"x\":1}"), "{request}");
        });
    }

    #[test]
    fn put_without_etag_sends_if_none_match() {
        tauri::async_runtime::block_on(async {
            let (url, requests) = stub(1, |_| http_head("201 Created", "", ""));
            webdav_put(url, "u".into(), "p".into(), "{}".into(), None)
                .await
                .unwrap();
            let recorded = requests.lock().unwrap();
            assert!(
                recorded[0]
                    .to_ascii_lowercase()
                    .contains("if-none-match: *"),
                "{}",
                recorded[0]
            );
        });
    }

    #[test]
    fn put_conflict_412_is_explicit() {
        tauri::async_runtime::block_on(async {
            let (url, _requests) = stub(1, |_| http_head("412 Precondition Failed", "", ""));
            let error = webdav_put(
                url,
                "u".into(),
                "p".into(),
                "{}".into(),
                Some("\"ancienne\"".into()),
            )
            .await
            .unwrap_err();
            assert!(error.starts_with(CONFLICT_PREFIX), "{error}");
        });
    }

    // --- Vrai serveur WebDAV local (S01 phase 2) ---
    //
    // Processus séparé réel (WsgiDAV + cheroot), boucle locale uniquement.
    // Le binaire est désignable par COFFRE_REAL_WEBDAV_BIN ; sinon le
    // script du dépôt l’installe une fois (versions épinglées) dans un
    // dossier temporaire. Si rien de tout cela ne fonctionne, le test
    // échoue explicitement : jamais de passage silencieux.
    struct RealWebDav {
        child: std::process::Child,
        root: std::path::PathBuf,
        base_url: String,
        log_path: std::path::PathBuf,
    }

    impl Drop for RealWebDav {
        fn drop(&mut self) {
            let _ = self.child.kill();
            let _ = self.child.wait();
            let _ = std::fs::remove_dir_all(&self.root);
            let _ = std::fs::remove_file(&self.log_path);
        }
    }

    fn real_webdav_bin() -> std::path::PathBuf {
        if let Ok(bin) = std::env::var("COFFRE_REAL_WEBDAV_BIN") {
            return std::path::PathBuf::from(bin);
        }
        if let Ok(out) = std::process::Command::new("which").arg("wsgidav").output()
            && out.status.success()
        {
            let path = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if !path.is_empty() {
                return std::path::PathBuf::from(path);
            }
        }
        let script = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../scripts/webdav-test-server.sh");
        let out = std::process::Command::new("sh")
            .arg(&script)
            .output()
            .expect(
                "lancement de scripts/webdav-test-server.sh (python3 + pip requis,                  ou COFFRE_REAL_WEBDAV_BIN vers un binaire wsgidav)",
            );
        assert!(
            out.status.success(),
            "installation du serveur WebDAV de test échouée : {}",
            String::from_utf8_lossy(&out.stderr)
        );
        let stdout = String::from_utf8_lossy(&out.stdout);
        let bin = stdout.lines().last().unwrap_or("").trim();
        assert!(
            !bin.is_empty(),
            "scripts/webdav-test-server.sh n’a rien imprimé"
        );
        std::path::PathBuf::from(bin)
    }

    fn free_port() -> u16 {
        TcpListener::bind("127.0.0.1:0")
            .unwrap()
            .local_addr()
            .unwrap()
            .port()
    }

    fn spawn_real_webdav(tag: &str) -> RealWebDav {
        let bin = real_webdav_bin();
        let port = free_port();
        let root = std::env::temp_dir().join(format!(
            "coffre-webdav-test-{}-{tag}-{port}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).unwrap();
        let log_path = std::env::temp_dir().join(format!("coffre-webdav-test-{tag}-{port}.log"));
        let log = std::fs::File::create(&log_path).unwrap();
        // Le binaire installé par pip --target a besoin de son dossier
        // lib dans PYTHONPATH (le script généré ne le contient pas).
        let pythonpath = match bin.parent().and_then(|dir| dir.parent()) {
            Some(lib) => {
                let existing = std::env::var("PYTHONPATH").unwrap_or_default();
                if existing.is_empty() {
                    lib.display().to_string()
                } else {
                    format!("{}:{existing}", lib.display())
                }
            }
            None => String::new(),
        };
        let mut child = std::process::Command::new(&bin)
            .env("PYTHONPATH", pythonpath)
            .args([
                "-H",
                "127.0.0.1",
                "-p",
                &port.to_string(),
                "-r",
                root.to_str().unwrap(),
                "--auth",
                "anonymous",
                "-q",
            ])
            .stdout(std::process::Stdio::from(log.try_clone().unwrap()))
            .stderr(std::process::Stdio::from(log))
            .spawn()
            .unwrap_or_else(|error| panic!("démarrage de {} : {error}", bin.display()));
        let mut ready = false;
        for _ in 0..200 {
            if std::net::TcpStream::connect(("127.0.0.1", port)).is_ok() {
                ready = true;
                break;
            }
            if let Some(status) = child.try_wait().unwrap() {
                panic!(
                    "le serveur WebDAV de test s’est arrêté ({status}) : {}",
                    std::fs::read_to_string(&log_path).unwrap_or_default()
                );
            }
            std::thread::sleep(Duration::from_millis(100));
        }
        assert!(
            ready,
            "le serveur WebDAV de test ne répond pas : {}",
            std::fs::read_to_string(&log_path).unwrap_or_default()
        );
        RealWebDav {
            child,
            root,
            base_url: format!("http://127.0.0.1:{port}"),
            log_path,
        }
    }

    struct BlobDir(std::path::PathBuf);

    impl Drop for BlobDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    fn temp_blob_dir(tag: &str) -> BlobDir {
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir =
            std::env::temp_dir().join(format!("coffre-blobs-{tag}-{}-{nanos}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        BlobDir(dir)
    }

    fn blob_bytes(seed: u32) -> Vec<u8> {
        let mut bytes = b"COFFBLOB".to_vec();
        bytes.extend((0..300u32).map(|i| ((i * 31 + seed * 17) % 251) as u8));
        bytes
    }

    #[test]
    fn reel_serveur_echange_de_blobs_entre_deux_appareils() {
        tauri::async_runtime::block_on(async {
            let server = spawn_real_webdav("echange");
            let base = validate_url(&server.base_url).unwrap();
            let appareil_a = temp_blob_dir("a");
            std::fs::write(appareil_a.0.join("blob_A1"), blob_bytes(7)).unwrap();

            let rapport = upload_blobs(
                &base,
                "alice",
                TEST_PASSWORD,
                "vf_echange",
                &["blob_A1".to_string()],
                &appareil_a.0,
            )
            .await
            .unwrap();
            assert_eq!(rapport.uploaded, 1, "{rapport:?}");
            assert_eq!(
                std::fs::read(server.root.join("Coffre/vf_echange/blobs/blob_A1")).unwrap(),
                blob_bytes(7)
            );

            let appareil_b = temp_blob_dir("b");
            let rapport = download_blobs(
                &base,
                "bob",
                TEST_PASSWORD,
                "vf_echange",
                &["blob_A1".to_string()],
                &appareil_b.0,
            )
            .await
            .unwrap();
            assert_eq!(rapport.downloaded, 1, "{rapport:?}");
            assert_eq!(
                std::fs::read(appareil_b.0.join("blob_A1")).unwrap(),
                blob_bytes(7)
            );
        });
    }

    #[test]
    fn reel_serveur_reprise_apres_interruption_sans_perte_ni_ecrasement() {
        tauri::async_runtime::block_on(async {
            let server = spawn_real_webdav("reprise");
            let base = validate_url(&server.base_url).unwrap();
            let appareil_a = temp_blob_dir("a2");
            std::fs::write(appareil_a.0.join("blob_B1"), blob_bytes(11)).unwrap();
            std::fs::write(appareil_a.0.join("blob_B2"), blob_bytes(22)).unwrap();

            // Interruption simulée : arrêt après le premier blob, avant le
            // second et avant l’écriture du manifeste par l’appelant.
            let rapport = upload_blobs(
                &base,
                "alice",
                TEST_PASSWORD,
                "vf_reprise",
                &["blob_B1".to_string()],
                &appareil_a.0,
            )
            .await
            .unwrap();
            assert_eq!(rapport.uploaded, 1, "{rapport:?}");

            // Le fichier local est altéré entre-temps : la reprise ne doit
            // pas réécrire le blob déjà présent côté serveur.
            std::fs::write(appareil_a.0.join("blob_B1"), b"corrompu localement").unwrap();

            let rapport = upload_blobs(
                &base,
                "alice",
                TEST_PASSWORD,
                "vf_reprise",
                &["blob_B1".to_string(), "blob_B2".to_string()],
                &appareil_a.0,
            )
            .await
            .unwrap();
            assert_eq!(rapport.present, 1, "{rapport:?}");
            assert_eq!(rapport.uploaded, 1, "{rapport:?}");

            let appareil_b = temp_blob_dir("b2");
            download_blobs(
                &base,
                "bob",
                TEST_PASSWORD,
                "vf_reprise",
                &["blob_B1".to_string(), "blob_B2".to_string()],
                &appareil_b.0,
            )
            .await
            .unwrap();
            assert_eq!(
                std::fs::read(appareil_b.0.join("blob_B1")).unwrap(),
                blob_bytes(11),
                "le blob déjà téléversé ne doit pas être écrasé par la reprise"
            );
            assert_eq!(
                std::fs::read(appareil_b.0.join("blob_B2")).unwrap(),
                blob_bytes(22)
            );
        });
    }

    #[test]
    fn reel_serveur_ne_supprime_jamais_un_blob_reference() {
        tauri::async_runtime::block_on(async {
            let server = spawn_real_webdav("jamais-supprime");
            let base = validate_url(&server.base_url).unwrap();
            let appareil_a = temp_blob_dir("a3");
            std::fs::write(appareil_a.0.join("blob_C1"), blob_bytes(33)).unwrap();
            upload_blobs(
                &base,
                "alice",
                TEST_PASSWORD,
                "vf_garde",
                &["blob_C1".to_string()],
                &appareil_a.0,
            )
            .await
            .unwrap();

            // Un autre appareil, qui ne référence plus ce blob, synchronise :
            // rien ne doit disparaître côté serveur, et sa copie locale
            // divergente n’est jamais écrasée par un téléchargement.
            let appareil_b = temp_blob_dir("b3");
            std::fs::write(appareil_b.0.join("blob_C1"), b"copie locale divergente").unwrap();
            let rapport = upload_blobs(&base, "bob", TEST_PASSWORD, "vf_garde", &[], &appareil_b.0)
                .await
                .unwrap();
            assert_eq!(rapport.uploaded, 0, "{rapport:?}");
            let rapport = download_blobs(
                &base,
                "bob",
                TEST_PASSWORD,
                "vf_garde",
                &["blob_C1".to_string()],
                &appareil_b.0,
            )
            .await
            .unwrap();
            assert_eq!(rapport.present_local, 1, "{rapport:?}");
            assert_eq!(
                std::fs::read(appareil_b.0.join("blob_C1")).unwrap(),
                b"copie locale divergente"
            );

            // Troisième appareil : le blob est toujours sur le serveur.
            let appareil_c = temp_blob_dir("c3");
            let rapport = download_blobs(
                &base,
                "carol",
                TEST_PASSWORD,
                "vf_garde",
                &["blob_C1".to_string()],
                &appareil_c.0,
            )
            .await
            .unwrap();
            assert_eq!(rapport.downloaded, 1, "{rapport:?}");
            assert_eq!(
                std::fs::read(appareil_c.0.join("blob_C1")).unwrap(),
                blob_bytes(33)
            );
        });
    }

    #[test]
    fn reel_serveur_conflit_de_manifeste_inchange() {
        tauri::async_runtime::block_on(async {
            let server = spawn_real_webdav("manifeste");
            std::fs::create_dir_all(server.root.join("Coffre/vf_conf")).unwrap();
            let url = format!("{}/Coffre/vf_conf/w_appareil.coffre", server.base_url);

            let etag = webdav_put(
                url.clone(),
                "alice".into(),
                TEST_PASSWORD.into(),
                "{\"v\":1}".into(),
                None,
            )
            .await
            .unwrap()
            .expect("le serveur doit renvoyer un ETag");
            let erreur = webdav_put(
                url.clone(),
                "alice".into(),
                TEST_PASSWORD.into(),
                "{\"v\":2}".into(),
                Some("\"etag-perime\"".into()),
            )
            .await
            .unwrap_err();
            assert!(erreur.starts_with(CONFLICT_PREFIX), "{erreur}");

            let lu = webdav_get(url.clone(), "alice".into(), TEST_PASSWORD.into())
                .await
                .unwrap()
                .unwrap();
            assert_eq!(lu.contents, "{\"v\":1}", "rien n’a été écrasé");

            webdav_put(
                url.clone(),
                "alice".into(),
                TEST_PASSWORD.into(),
                "{\"v\":2}".into(),
                Some(etag),
            )
            .await
            .unwrap();
            let lu = webdav_get(url, "alice".into(), TEST_PASSWORD.into())
                .await
                .unwrap()
                .unwrap();
            assert_eq!(lu.contents, "{\"v\":2}");
        });
    }

    #[test]
    fn prepare_refuse_identifiant_et_url_invalides_avant_reseau() {
        let token = std::env::var("COFFRE_TEST_WEBDAV_TOKEN")
            .unwrap_or_else(|_| format!("nc-check-{}", std::process::id()));
        tauri::async_runtime::block_on(async {
            // Identifiant de coffre hors schéma : refus avant toute requête.
            let erreur = webdav_prepare(
                "http://127.0.0.1:9/remote.php/dav/files/alice".into(),
                "alice".into(),
                token.clone(),
                "../evasion".into(),
            )
            .await
            .unwrap_err();
            assert!(erreur.contains("Identifiant de coffre"), "{erreur}");
            assert!(!erreur.contains(&token), "{erreur}");
            // HTTP distant et identifiants dans l'URL : refus avant réseau.
            assert!(
                webdav_prepare(
                    "http://cloud.example.com/remote.php/dav/files/alice".into(),
                    "alice".into(),
                    token.clone(),
                    "vf_nc".into(),
                )
                .await
                .is_err()
            );
            assert!(
                webdav_prepare(
                    "https://alice:pw@cloud.example.com/remote.php/dav/files/alice".into(),
                    "alice".into(),
                    token.clone(),
                    "vf_nc".into(),
                )
                .await
                .is_err()
            );
        });
    }

    #[test]
    fn reel_serveur_prepare_nextcloud_like_et_echange() {
        let token = std::env::var("COFFRE_TEST_WEBDAV_TOKEN")
            .unwrap_or_else(|_| format!("nc-echange-{}", std::process::id()));
        tauri::async_runtime::block_on(async {
            let server = spawn_real_webdav("nextcloud");
            // Racine « fichiers » du compte, comme celle que Nextcloud
            // expose sous /remote.php/dav/files/<identifiant>/ : elle
            // existe déjà côté serveur, Coffre y crée Coffre/<id>/.
            let files_root = server.root.join("remote.php/dav/files/alice");
            std::fs::create_dir_all(&files_root).unwrap();
            let base = format!("{}/remote.php/dav/files/alice", server.base_url);

            webdav_prepare(base.clone(), "alice".into(), token.clone(), "vf_nc".into())
                .await
                .unwrap();
            assert!(files_root.join("Coffre/vf_nc").is_dir());
            // Idempotent : une seconde préparation (405) reste un succès.
            webdav_prepare(base.clone(), "alice".into(), token.clone(), "vf_nc".into())
                .await
                .unwrap();

            let manifest_url = format!("{base}/Coffre/vf_nc/w_appareil_a.coffre");
            webdav_put(
                manifest_url.clone(),
                "alice".into(),
                token.clone(),
                "{\"v\":1}".into(),
                None,
            )
            .await
            .unwrap();
            // Second appareil simulé au niveau transport : même serveur,
            // même collection, autre fichier d'appareil écrit puis relu.
            webdav_put(
                format!("{base}/Coffre/vf_nc/w_appareil_b.coffre"),
                "alice".into(),
                token.clone(),
                "{\"v\":2}".into(),
                None,
            )
            .await
            .unwrap();
            let lu = webdav_get(manifest_url, "alice".into(), token.clone())
                .await
                .unwrap()
                .unwrap();
            assert_eq!(lu.contents, "{\"v\":1}");
            let hrefs = webdav_propfind(format!("{base}/Coffre/vf_nc/"), "alice".into(), token)
                .await
                .unwrap();
            assert!(
                hrefs
                    .iter()
                    .any(|href| href.ends_with("w_appareil_a.coffre")),
                "{hrefs:?}"
            );
            assert!(
                hrefs
                    .iter()
                    .any(|href| href.ends_with("w_appareil_b.coffre")),
                "{hrefs:?}"
            );
        });
    }

    #[test]
    fn reel_serveur_prepare_parent_absent_erreur_nommee_sans_secret() {
        let token = std::env::var("COFFRE_TEST_WEBDAV_TOKEN")
            .unwrap_or_else(|_| format!("nc-absent-{}", std::process::id()));
        tauri::async_runtime::block_on(async {
            let server = spawn_real_webdav("nc-parent-absent");
            // Aucun dossier remote.php/... sur disque : MKCOL Coffre/ y
            // échoue (409, parent absent) — erreur nommée, sans secret.
            let base = format!("{}/remote.php/dav/files/alice", server.base_url);
            let erreur = webdav_prepare(base, "alice".into(), token.clone(), "vf_nc".into())
                .await
                .unwrap_err();
            assert!(erreur.contains("409"), "{erreur}");
            assert!(!erreur.contains(&token), "{erreur}");
        });
    }

    #[test]
    fn reel_serveur_blob_absent_signale_sans_echec() {
        tauri::async_runtime::block_on(async {
            let server = spawn_real_webdav("absent");
            let base = validate_url(&server.base_url).unwrap();
            let appareil = temp_blob_dir("absent");
            let rapport = download_blobs(
                &base,
                "alice",
                TEST_PASSWORD,
                "vf_absent",
                &["blob_absent1".to_string()],
                &appareil.0,
            )
            .await
            .unwrap();
            assert_eq!(rapport.missing_remote, vec!["blob_absent1".to_string()]);
            assert_eq!(rapport.downloaded, 0, "{rapport:?}");
            assert!(!appareil.0.join("blob_absent1").exists());
        });
    }

    #[test]
    fn reel_serveur_blob_introduit_par_la_fusion_present_avant_le_manifeste() {
        tauri::async_runtime::block_on(async {
            let server = spawn_real_webdav("fusion");
            let base = validate_url(&server.base_url).unwrap();
            let appareil_a = temp_blob_dir("fusion");
            // blob_initial est référencé avant la fusion ; blob_orphelin
            // n'existe que localement et n'est référencé qu'après la
            // fusion — le premier passage ne le téléverse donc pas.
            std::fs::write(appareil_a.0.join("blob_initial"), blob_bytes(41)).unwrap();
            std::fs::write(appareil_a.0.join("blob_orphelin"), blob_bytes(42)).unwrap();

            // Premier passage : seuls les blobs de l'état pré-fusion.
            let rapport = upload_blobs(
                &base,
                "alice",
                TEST_PASSWORD,
                "vf_fusion",
                &["blob_initial".to_string()],
                &appareil_a.0,
            )
            .await
            .unwrap();
            assert_eq!(rapport.uploaded, 1, "{rapport:?}");
            assert!(
                !server
                    .root
                    .join("Coffre/vf_fusion/blobs/blob_orphelin")
                    .exists(),
                "le blob orphelin ne doit pas être téléversé au premier passage"
            );

            // Fusion : l'état fusionné référence aussi blob_orphelin.
            // Second passage AVANT l'écriture du manifeste fusionné
            // (même ordre que VaultProvider après correctif S01).
            let rapport = upload_blobs(
                &base,
                "alice",
                TEST_PASSWORD,
                "vf_fusion",
                &["blob_initial".to_string(), "blob_orphelin".to_string()],
                &appareil_a.0,
            )
            .await
            .unwrap();
            assert_eq!(rapport.present, 1, "{rapport:?}");
            assert_eq!(rapport.uploaded, 1, "{rapport:?}");

            // Le blob orphelin est présent côté serveur AVANT le
            // manifeste qui le référence, et intact des deux côtés.
            assert_eq!(
                std::fs::read(server.root.join("Coffre/vf_fusion/blobs/blob_orphelin")).unwrap(),
                blob_bytes(42)
            );
            assert_eq!(
                std::fs::read(appareil_a.0.join("blob_orphelin")).unwrap(),
                blob_bytes(42),
                "la copie locale ne doit rien perdre"
            );
            let manifeste_url = format!("{}/Coffre/vf_fusion/w_appareil.coffre", server.base_url);
            webdav_put(
                manifeste_url.clone(),
                "alice".into(),
                TEST_PASSWORD.into(),
                "{\"references\":[\"blob_initial\",\"blob_orphelin\"]}".into(),
                None,
            )
            .await
            .unwrap();
            let lu = webdav_get(manifeste_url, "alice".into(), TEST_PASSWORD.into())
                .await
                .unwrap()
                .unwrap();
            assert!(lu.contents.contains("blob_orphelin"), "{}", lu.contents);

            // Un autre appareil récupère les deux blobs depuis le serveur.
            let appareil_b = temp_blob_dir("fusion-b");
            let rapport = download_blobs(
                &base,
                "bob",
                TEST_PASSWORD,
                "vf_fusion",
                &["blob_initial".to_string(), "blob_orphelin".to_string()],
                &appareil_b.0,
            )
            .await
            .unwrap();
            assert_eq!(rapport.downloaded, 2, "{rapport:?}");
            assert_eq!(
                std::fs::read(appareil_b.0.join("blob_orphelin")).unwrap(),
                blob_bytes(42)
            );
        });
    }

    #[test]
    fn upload_blob_trop_volumineux_rejete_par_metadonnee_avant_lecture() {
        tauri::async_runtime::block_on(async {
            // Stub : MKCOL x3 + PROPFIND = 4 requêtes ; si le rejet par
            // métadonnée fonctionne, aucun PUT ne doit suivre.
            let (url, requests) = stub(4, |request| {
                if request.starts_with("PROPFIND") {
                    http_head("207 Multi-Status", "", "")
                } else {
                    http_head("201 Created", "", "")
                }
            });
            let base = validate_url(&url).unwrap();
            let appareil = temp_blob_dir("tropgros");
            // Fichier creux de 100 Mio + 1 : sa taille de métadonnée
            // suffit au rejet, sans écrire ni lire son contenu.
            let gros = std::fs::File::create(appareil.0.join("blob_trop_gros")).unwrap();
            gros.set_len(MAX_BLOB_BYTES as u64 + 1).unwrap();
            drop(gros);

            let rapport = upload_blobs(
                &base,
                "alice",
                TEST_PASSWORD,
                "vf_tropgros",
                &["blob_trop_gros".to_string()],
                &appareil.0,
            )
            .await
            .unwrap();
            assert_eq!(
                rapport.failed,
                vec!["blob_trop_gros".to_string()],
                "{rapport:?}"
            );
            assert_eq!(rapport.uploaded, 0, "{rapport:?}");
            let recorded = requests.lock().unwrap();
            assert_eq!(recorded.len(), 4, "{recorded:?}");
            assert!(
                recorded.iter().all(|request| !request.starts_with("PUT")),
                "aucun PUT pour un blob rejeté par métadonnée : {recorded:?}"
            );
        });
    }
    #[test]
    fn redirection_ne_transmet_pas_authorization_a_une_autre_origine() {
        tauri::async_runtime::block_on(async {
            let (target_url, target_requests) =
                stub(1, |_| http_head("200 OK", "ETag: \"v9\"\r\n", "OK"));
            let redirect_target = target_url.clone();
            let (url, _requests) = stub(1, move |_| {
                http_head("302 Found", &format!("Location: {redirect_target}\r\n"), "")
            });
            // codeql[rust/hard-coded-cryptographic-value]
            let _result = webdav_get(url, "alice".into(), "secret".into()).await;
            let recorded = target_requests.lock().unwrap();
            let forwarded = recorded
                .iter()
                .any(|r| r.to_ascii_lowercase().contains("authorization: basic"));
            assert!(
                !forwarded,
                "l'en-tete Authorization ne doit pas suivre une redirection vers une autre origine : {:?}",
                recorded
            );
        });
    }

    // --- S01 tranche 2 : conflit avancé, disque plein, ancien appareil ---

    fn server_file_bytes(server: &RealWebDav, rel: &str) -> Vec<u8> {
        std::fs::read(server.root.join(rel)).unwrap()
    }

    #[test]
    fn reel_serveur_conflit_avance_union_des_blobs_sans_perte() {
        tauri::async_runtime::block_on(async {
            let server = spawn_real_webdav("conflit-avance");
            let base = validate_url(&server.base_url).unwrap();
            let url_a = format!("{}/Coffre/vf_cav/w_a.coffre", server.base_url);
            let url_b = format!("{}/Coffre/vf_cav/w_b.coffre", server.base_url);
            let appareil_a = temp_blob_dir("cav-a");
            let appareil_b = temp_blob_dir("cav-b");
            // Même base : blob_base des deux côtés. Puis divergence.
            for dir in [&appareil_a.0, &appareil_b.0] {
                std::fs::write(dir.join("blob_base"), blob_bytes(1)).unwrap();
            }
            std::fs::write(appareil_a.0.join("blob_A"), blob_bytes(10)).unwrap();
            std::fs::write(appareil_b.0.join("blob_B"), blob_bytes(20)).unwrap();

            // Passage 1 de chaque appareil depuis la même base.
            let rapport = upload_blobs(
                &base,
                "alice",
                TEST_PASSWORD,
                "vf_cav",
                &["blob_base".into(), "blob_A".into()],
                &appareil_a.0,
            )
            .await
            .unwrap();
            assert_eq!(rapport.uploaded, 2, "{rapport:?}");
            let etag_a = webdav_put(
                url_a.clone(),
                "alice".into(),
                TEST_PASSWORD.into(),
                "{\"refs\":[\"blob_base\",\"blob_A\"]}".into(),
                None,
            )
            .await
            .unwrap()
            .expect("ETag A");
            let rapport = upload_blobs(
                &base,
                "bob",
                TEST_PASSWORD,
                "vf_cav",
                &["blob_base".into(), "blob_B".into()],
                &appareil_b.0,
            )
            .await
            .unwrap();
            assert_eq!(rapport.present, 1, "{rapport:?}");
            assert_eq!(rapport.uploaded, 1, "{rapport:?}");
            let etag_b = webdav_put(
                url_b.clone(),
                "bob".into(),
                TEST_PASSWORD.into(),
                "{\"refs\":[\"blob_base\",\"blob_B\"]}".into(),
                None,
            )
            .await
            .unwrap()
            .expect("ETag B");

            // Conflit de manifeste : etag périmé = 412 explicite, rien écrasé.
            let erreur = webdav_put(
                url_a.clone(),
                "bob".into(),
                TEST_PASSWORD.into(),
                "{\"refs\":[]}".into(),
                Some("\"perime\"".into()),
            )
            .await
            .unwrap_err();
            assert!(erreur.starts_with(CONFLICT_PREFIX), "{erreur}");
            let lu = webdav_get(url_a.clone(), "alice".into(), TEST_PASSWORD.into())
                .await
                .unwrap()
                .unwrap();
            assert!(
                lu.contents.contains("blob_A") && !lu.contents.contains("blob_B"),
                "{}",
                lu.contents
            );

            // Passage 2 : union des références des deux manifestes.
            let union = [
                "blob_base".to_string(),
                "blob_A".to_string(),
                "blob_B".to_string(),
            ];
            // blob_B est présent côté serveur : compté présent sans lecture locale.
            let rapport = upload_blobs(
                &base,
                "alice",
                TEST_PASSWORD,
                "vf_cav",
                &union,
                &appareil_a.0,
            )
            .await
            .unwrap();
            assert_eq!(rapport.present, 3, "{rapport:?}");
            assert_eq!(rapport.missing_local, Vec::<String>::new(), "{rapport:?}");
            webdav_put(
                url_a.clone(),
                "alice".into(),
                TEST_PASSWORD.into(),
                "{\"refs\":[\"blob_base\",\"blob_A\",\"blob_B\"]}".into(),
                Some(etag_a),
            )
            .await
            .unwrap();
            let rapport = download_blobs(
                &base,
                "alice",
                TEST_PASSWORD,
                "vf_cav",
                &union,
                &appareil_a.0,
            )
            .await
            .unwrap();
            assert_eq!(rapport.downloaded, 1, "{rapport:?}");

            let rapport =
                upload_blobs(&base, "bob", TEST_PASSWORD, "vf_cav", &union, &appareil_b.0)
                    .await
                    .unwrap();
            assert_eq!(rapport.present, 3, "{rapport:?}");
            assert_eq!(rapport.missing_local, Vec::<String>::new(), "{rapport:?}");
            webdav_put(
                url_b.clone(),
                "bob".into(),
                TEST_PASSWORD.into(),
                "{\"refs\":[\"blob_base\",\"blob_A\",\"blob_B\"]}".into(),
                Some(etag_b),
            )
            .await
            .unwrap();
            let rapport =
                download_blobs(&base, "bob", TEST_PASSWORD, "vf_cav", &union, &appareil_b.0)
                    .await
                    .unwrap();
            assert_eq!(rapport.downloaded, 1, "{rapport:?}");

            // Convergence : octets exacts des deux côtés et côté serveur.
            for (id, seed) in [("blob_base", 1u32), ("blob_A", 10), ("blob_B", 20)] {
                let attendu = blob_bytes(seed);
                assert_eq!(
                    std::fs::read(appareil_a.0.join(id)).unwrap(),
                    attendu,
                    "A {id}"
                );
                assert_eq!(
                    std::fs::read(appareil_b.0.join(id)).unwrap(),
                    attendu,
                    "B {id}"
                );
                assert_eq!(
                    server_file_bytes(&server, &format!("Coffre/vf_cav/blobs/{id}")),
                    attendu,
                    "serveur {id}"
                );
            }
            for url in [&url_a, &url_b] {
                let lu = webdav_get(url.clone(), "alice".into(), TEST_PASSWORD.into())
                    .await
                    .unwrap()
                    .unwrap();
                for id in ["blob_base", "blob_A", "blob_B"] {
                    assert!(lu.contents.contains(id), "{} absent de {}", id, lu.contents);
                }
            }
        });
    }

    #[cfg(unix)]
    fn set_mode(path: &Path, mode: u32) {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(path, std::fs::Permissions::from_mode(mode)).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn reel_serveur_disque_plein_serveur_puis_convergence() {
        tauri::async_runtime::block_on(async {
            let server = spawn_real_webdav("plein-serveur");
            let base = validate_url(&server.base_url).unwrap();
            let appareil = temp_blob_dir("plein");
            std::fs::write(appareil.0.join("blob_D1"), blob_bytes(51)).unwrap();
            std::fs::write(appareil.0.join("blob_D2"), blob_bytes(52)).unwrap();
            std::fs::create_dir_all(server.root.join("Coffre")).unwrap();
            // Disque plein / quota simulé : Coffre en lecture seule, la
            // création de la collection du coffre échoue (403).
            set_mode(&server.root.join("Coffre"), 0o555);
            let pendant = upload_blobs(
                &base,
                "alice",
                TEST_PASSWORD,
                "vf_plein",
                &["blob_D1".into(), "blob_D2".into()],
                &appareil.0,
            )
            .await;
            // Manifeste pendant la panne : création refusée, nommé, rien d'écrit.
            let url_man = format!("{}/Coffre/vf_plein/w_a.coffre", server.base_url);
            let err_man = webdav_put(
                url_man.clone(),
                "alice".into(),
                TEST_PASSWORD.into(),
                "{\"refs\":[\"blob_D1\"]}".into(),
                None,
            )
            .await;
            set_mode(&server.root.join("Coffre"), 0o755);

            let rapport =
                pendant.expect("les échecs par blob doivent être nommés, pas un abandon global");
            assert_eq!(
                rapport.failed,
                vec!["blob_D1".to_string(), "blob_D2".to_string()],
                "{rapport:?}"
            );
            assert_eq!(rapport.uploaded, 0, "{rapport:?}");
            assert!(
                err_man.is_err(),
                "le manifeste ne doit pas être créé sur disque plein"
            );
            assert!(
                webdav_get(url_man.clone(), "alice".into(), TEST_PASSWORD.into())
                    .await
                    .unwrap()
                    .is_none()
            );
            // Coffre local intact pendant la panne.
            assert_eq!(
                std::fs::read(appareil.0.join("blob_D1")).unwrap(),
                blob_bytes(51)
            );
            assert_eq!(
                std::fs::read(appareil.0.join("blob_D2")).unwrap(),
                blob_bytes(52)
            );

            // Précision (correctif audits S01) : la « fenêtre » de la
            // tranche 1 — manifeste publié malgré l'échec de téléversement
            // des blobs — n'est PAS assertée par ce test pendant la panne :
            // ici le serveur en lecture seule refuse aussi le manifeste
            // (assert ci-dessus). Seul le retour au nominal après
            // libération est vérifié ci-dessous.
            let rapport = upload_blobs(
                &base,
                "alice",
                TEST_PASSWORD,
                "vf_plein",
                &["blob_D1".into(), "blob_D2".into()],
                &appareil.0,
            )
            .await
            .unwrap();
            assert_eq!(rapport.uploaded, 2, "après libération : {rapport:?}");
            // Collection désormais pleine en lecture seule : un nouveau blob échoue nommé.
            std::fs::write(appareil.0.join("blob_D3"), blob_bytes(53)).unwrap();
            set_mode(&server.root.join("Coffre/vf_plein/blobs"), 0o555);
            let bloque = upload_blobs(
                &base,
                "alice",
                TEST_PASSWORD,
                "vf_plein",
                &["blob_D3".into()],
                &appareil.0,
            )
            .await;
            set_mode(&server.root.join("Coffre/vf_plein/blobs"), 0o755);
            let rapport = bloque.expect("échec nommé par blob");
            assert_eq!(rapport.failed, vec!["blob_D3".to_string()], "{rapport:?}");
            assert!(!server.root.join("Coffre/vf_plein/blobs/blob_D3").exists());
            let rapport = upload_blobs(
                &base,
                "alice",
                TEST_PASSWORD,
                "vf_plein",
                &["blob_D3".into()],
                &appareil.0,
            )
            .await
            .unwrap();
            assert_eq!(rapport.uploaded, 1, "{rapport:?}");

            // Convergence complète : manifeste + octets exacts pour un tiers.
            webdav_put(
                url_man,
                "alice".into(),
                TEST_PASSWORD.into(),
                "{\"refs\":[\"blob_D1\",\"blob_D2\",\"blob_D3\"]}".into(),
                None,
            )
            .await
            .unwrap();
            let tiers = temp_blob_dir("plein-tiers");
            let rapport = download_blobs(
                &base,
                "carol",
                TEST_PASSWORD,
                "vf_plein",
                &["blob_D1".into(), "blob_D2".into(), "blob_D3".into()],
                &tiers.0,
            )
            .await
            .unwrap();
            assert_eq!(rapport.downloaded, 3, "{rapport:?}");
            for (id, seed) in [("blob_D1", 51u32), ("blob_D2", 52), ("blob_D3", 53)] {
                assert_eq!(
                    std::fs::read(tiers.0.join(id)).unwrap(),
                    blob_bytes(seed),
                    "{id}"
                );
                assert_eq!(
                    std::fs::read(appareil.0.join(id)).unwrap(),
                    blob_bytes(seed),
                    "local {id}"
                );
            }
        });
    }

    #[test]
    fn reel_serveur_disque_plein_local_telechargement_puis_convergence() {
        tauri::async_runtime::block_on(async {
            let server = spawn_real_webdav("plein-local");
            let base = validate_url(&server.base_url).unwrap();
            let source = temp_blob_dir("local-src");
            std::fs::write(source.0.join("blob_L1"), blob_bytes(61)).unwrap();
            upload_blobs(
                &base,
                "alice",
                TEST_PASSWORD,
                "vf_pleinlocal",
                &["blob_L1".into()],
                &source.0,
            )
            .await
            .unwrap();

            // Dossier local impossible (un fichier tient sa place) : l'échec
            // doit être nommé par blob, pas un abandon global opaque.
            let faux_dossier = temp_blob_dir("local-faux");
            let chemin_fichier = faux_dossier.0.join("pas_un_dossier");
            std::fs::write(&chemin_fichier, b"sentinelle").unwrap();
            let rapport = download_blobs(
                &base,
                "bob",
                TEST_PASSWORD,
                "vf_pleinlocal",
                &["blob_L1".into()],
                &chemin_fichier,
            )
            .await
            .expect("échec local nommé par blob");
            assert_eq!(rapport.failed, vec!["blob_L1".to_string()], "{rapport:?}");
            assert_eq!(std::fs::read(&chemin_fichier).unwrap(), b"sentinelle");

            // Vrai dossier en lecture seule (unix) : temporaire impossible,
            // aucun fichier partiel ni temporaire abandonné.
            let dest = temp_blob_dir("local-dest");
            std::fs::write(dest.0.join("sentinelle"), b"intact").unwrap();
            let ids = ["blob_L1".to_string()];
            #[cfg(unix)]
            {
                set_mode(&dest.0, 0o555);
                let bloque =
                    download_blobs(&base, "bob", TEST_PASSWORD, "vf_pleinlocal", &ids, &dest.0)
                        .await;
                set_mode(&dest.0, 0o755);
                let rapport = bloque.expect("échec local nommé par blob");
                assert_eq!(rapport.failed, vec!["blob_L1".to_string()], "{rapport:?}");
                let restants: Vec<String> = std::fs::read_dir(&dest.0)
                    .unwrap()
                    .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
                    .collect();
                assert_eq!(
                    restants,
                    vec!["sentinelle".to_string()],
                    "aucun partiel laissé : {restants:?}"
                );
            }
            let _ = &ids;
            // Après libération, convergence et octets exacts.
            let rapport = download_blobs(
                &base,
                "bob",
                TEST_PASSWORD,
                "vf_pleinlocal",
                &["blob_L1".into()],
                &dest.0,
            )
            .await
            .unwrap();
            assert_eq!(rapport.downloaded, 1, "{rapport:?}");
            assert_eq!(
                std::fs::read(dest.0.join("blob_L1")).unwrap(),
                blob_bytes(61)
            );
            assert_eq!(std::fs::read(dest.0.join("sentinelle")).unwrap(), b"intact");
        });
    }

    #[test]
    fn reel_serveur_ancien_appareil_sans_blobs_sans_dommage() {
        tauri::async_runtime::block_on(async {
            let server = spawn_real_webdav("ancien");
            let base = validate_url(&server.base_url).unwrap();
            let appareil_a = temp_blob_dir("ancien-a");
            std::fs::write(appareil_a.0.join("blob_O1"), blob_bytes(71)).unwrap();
            std::fs::write(appareil_a.0.join("blob_O2"), blob_bytes(72)).unwrap();
            upload_blobs(
                &base,
                "alice",
                TEST_PASSWORD,
                "vf_ancien",
                &["blob_O1".into(), "blob_O2".into()],
                &appareil_a.0,
            )
            .await
            .unwrap();
            let url_a = format!("{}/Coffre/vf_ancien/w_a.coffre", server.base_url);
            let url_old = format!("{}/Coffre/vf_ancien/w_old.coffre", server.base_url);
            let etag_a = webdav_put(
                url_a.clone(),
                "alice".into(),
                TEST_PASSWORD.into(),
                "{\"refs\":[\"blob_O1\",\"blob_O2\",\"blob_fantome\"]}".into(),
                None,
            )
            .await
            .unwrap()
            .expect("ETag A");

            // Ancien appareil (phase 1) : manifeste seul (GET/PUT), aucun
            // appel blob. Il lit les références, fusionne, réécrit son fichier.
            let lu = webdav_get(url_a.clone(), "vieux".into(), TEST_PASSWORD.into())
                .await
                .unwrap()
                .unwrap();
            assert!(lu.contents.contains("blob_O1"), "{}", lu.contents);
            let etag_old = webdav_put(
                url_old.clone(),
                "vieux".into(),
                TEST_PASSWORD.into(),
                "{\"refs\":[\"blob_O1\",\"blob_O2\",\"blob_fantome\"]}".into(),
                None,
            )
            .await
            .unwrap()
            .expect("ETag ancien");
            // Second passage de l'ancien appareil : même manifeste, etag frais.
            let lu_old = webdav_get(url_old.clone(), "vieux".into(), TEST_PASSWORD.into())
                .await
                .unwrap()
                .unwrap();
            webdav_put(
                url_old.clone(),
                "vieux".into(),
                TEST_PASSWORD.into(),
                lu_old.contents,
                Some(lu_old.etag.unwrap_or_default()),
            )
            .await
            .unwrap();
            let _ = etag_old;
            let _ = etag_a;

            // Aucun blob supprimé ni corrompu par les passages sans blobs.
            assert_eq!(
                server_file_bytes(&server, "Coffre/vf_ancien/blobs/blob_O1"),
                blob_bytes(71)
            );
            assert_eq!(
                server_file_bytes(&server, "Coffre/vf_ancien/blobs/blob_O2"),
                blob_bytes(72)
            );
            assert!(server.root.join("Coffre/vf_ancien/w_a.coffre").exists());
            assert!(server.root.join("Coffre/vf_ancien/w_old.coffre").exists());

            // Appareil à jour : récupère les pièces réelles, le fantôme est
            // signalé missingRemote sans fichier créé ; les octets sont intacts.
            let appareil_b = temp_blob_dir("ancien-b");
            let rapport = download_blobs(
                &base,
                "bob",
                TEST_PASSWORD,
                "vf_ancien",
                &["blob_O1".into(), "blob_O2".into(), "blob_fantome".into()],
                &appareil_b.0,
            )
            .await
            .unwrap();
            assert_eq!(rapport.downloaded, 2, "{rapport:?}");
            assert_eq!(
                rapport.missing_remote,
                vec!["blob_fantome".to_string()],
                "{rapport:?}"
            );
            assert!(!appareil_b.0.join("blob_fantome").exists());
            assert_eq!(
                std::fs::read(appareil_b.0.join("blob_O1")).unwrap(),
                blob_bytes(71)
            );
            assert_eq!(
                std::fs::read(appareil_b.0.join("blob_O2")).unwrap(),
                blob_bytes(72)
            );
            // Et son téléversement ne corrompt rien côté serveur.
            let rapport = upload_blobs(
                &base,
                "bob",
                TEST_PASSWORD,
                "vf_ancien",
                &["blob_O1".into(), "blob_O2".into(), "blob_fantome".into()],
                &appareil_b.0,
            )
            .await
            .unwrap();
            assert_eq!(rapport.present, 2, "{rapport:?}");
            assert_eq!(
                rapport.missing_local,
                vec!["blob_fantome".to_string()],
                "{rapport:?}"
            );
            assert_eq!(
                server_file_bytes(&server, "Coffre/vf_ancien/blobs/blob_O1"),
                blob_bytes(71)
            );
        });
    }
}
