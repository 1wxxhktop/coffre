//! Synchronisation WebDAV côté utilisateur (S01, opt-in).
//!
//! Aucun serveur Coffre : l’utilisateur fournit l’URL de son propre serveur
//! WebDAV et ses identifiants pour chaque requête. Ce module ne stocke rien,
//! ne journalise jamais les identifiants et refuse toute URL non HTTPS
//! (sauf boucle locale explicite, pour les tests). Les réponses sont
//! plafonnées et les requêtes ont un délai maximal.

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

#[cfg(test)]
mod tests {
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
            let hrefs = webdav_propfind(url, "alice".into(), "secret".into())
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
                !request.contains("secret"),
                "le mot de passe ne doit pas passer en clair : {request}"
            );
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
}
