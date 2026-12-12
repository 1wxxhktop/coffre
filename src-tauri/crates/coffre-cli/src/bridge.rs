//! Client du pont natif desktop pour coffre-cli (lot X11, phase Unix).
//!
//! Le CLI parle au même socket que l'extension (dossier 0700, socket 0600,
//! même utilisateur) mais avec sa propre clé d'appairage, stockée dans
//! bridge/cli-session.key. Le canal reprend le protocole du pont natif :
//! les NOUVEAUX appairages sont en v3 (P19 : SAS lié au transcript et
//! dérivation HKDF v3) ; une clé déjà stockée (dérivée v1 historique) reste
//! utilisable pendant la fenêtre de transition bornée d'une release.
//! ECDH P-256 puis HKDF-SHA-256 pour la clé de session,
//! AES-256-GCM avec AAD liée à la session, à la direction et à un compteur
//! monotone par direction. Seuls les types de messages cli-* sont nouveaux
//! (additif) : un desktop ancien répond unknown-type, et l'appelant retombe
//! alors sur la saisie du mot de passe dans le terminal. Le CLI ne reçoit
//! jamais la clé maîtresse ni le mot de passe.

#[cfg(unix)]
use std::path::PathBuf;

#[cfg(unix)]
const MAX_FRAME_BYTES: usize = 1024 * 1024;
#[cfg(unix)]
const REQUEST_TIMEOUT_SECS: u64 = 15;
#[cfg(unix)]
const PAIRING_TIMEOUT_SECS: u64 = 125;
/// Version du pont natif exigée sur tout nouvel appairage (P19, D3),
/// alignée sur BRIDGE_PROTOCOL_VERSION côté TS (vecteurs croisés des
/// deux côtés dans les tests).
#[cfg(unix)]
const BRIDGE_PROTOCOL_VERSION: u64 = 3;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct CliListItem {
    pub kind: String,
    pub title: String,
    pub username: String,
}

#[cfg(unix)]
pub struct BridgePaths {
    pub socket: PathBuf,
    pub key_file: PathBuf,
}

#[cfg(unix)]
pub struct Session {
    stream: std::os::unix::net::UnixStream,
    session_id: String,
    key: [u8; 32],
    key_file: PathBuf,
    ext_counter: u64,
    app_counter: u64,
    vault_ids: Vec<String>,
}

#[cfg(not(unix))]
pub struct Session {
    _unused: (),
}

#[cfg(unix)]
impl Drop for Session {
    fn drop(&mut self) {
        self.key.fill(0);
    }
}

#[cfg(not(unix))]
pub fn open(_vault_ids: &[String]) -> Result<Session, String> {
    Err("pont desktop non pris en charge sur cette plateforme".to_string())
}

#[cfg(unix)]
pub fn open(vault_ids: &[String]) -> Result<Session, String> {
    let paths = default_paths()?;
    open_with_paths(&paths, vault_ids, &mut |line| eprintln!("{line}"))
}

#[cfg(unix)]
fn home_dir() -> Result<PathBuf, String> {
    std::env::var_os("HOME")
        .map(PathBuf::from)
        .ok_or_else(|| "dossier personnel introuvable".to_string())
}

#[cfg(unix)]
fn app_data_root() -> Result<PathBuf, String> {
    #[cfg(target_os = "macos")]
    {
        Ok(home_dir()?.join("Library/Application Support/app.coffre.desktop"))
    }
    #[cfg(target_os = "linux")]
    {
        let base = std::env::var_os("XDG_DATA_HOME")
            .map(PathBuf::from)
            .unwrap_or(home_dir()?.join(".local/share"));
        Ok(base.join("app.coffre.desktop"))
    }
    #[cfg(not(any(target_os = "macos", target_os = "linux")))]
    {
        Err("plateforme non prise en charge par le pont CLI".to_string())
    }
}

#[cfg(unix)]
fn default_paths() -> Result<BridgePaths, String> {
    let root = app_data_root()?;
    // Même variable de surcharge que le pont desktop, réservée aux builds de
    // développement/tests (absente des binaires de production).
    let socket = {
        #[cfg(debug_assertions)]
        {
            std::env::var_os("COFFRE_BRIDGE_SOCKET")
                .map(PathBuf::from)
                .unwrap_or_else(|| root.join("bridge").join("bridge.sock"))
        }
        #[cfg(not(debug_assertions))]
        {
            root.join("bridge").join("bridge.sock")
        }
    };
    let key_file = {
        #[cfg(debug_assertions)]
        {
            std::env::var_os("COFFRE_CLI_BRIDGE_KEY_FILE")
                .map(PathBuf::from)
                .unwrap_or_else(|| root.join("bridge").join("cli-session.key"))
        }
        #[cfg(not(debug_assertions))]
        {
            root.join("bridge").join("cli-session.key")
        }
    };
    Ok(BridgePaths { socket, key_file })
}

#[cfg(unix)]
fn random_bytes(length: usize) -> Result<Vec<u8>, String> {
    use std::io::Read;
    let mut buf = vec![0u8; length];
    std::fs::File::open("/dev/urandom")
        .and_then(|mut file| file.read_exact(&mut buf))
        .map_err(|_| "aléa indisponible pour le pont CLI".to_string())?;
    Ok(buf)
}

#[cfg(unix)]
fn random_id() -> Result<String, String> {
    use base64::{Engine as _, engine::general_purpose::STANDARD};
    Ok(STANDARD
        .encode(random_bytes(16)?)
        .chars()
        .filter(|c| *c != '+' && *c != '/' && *c != '=')
        .take(22)
        .collect())
}

#[cfg(unix)]
fn from_base64(value: &str) -> Result<Vec<u8>, String> {
    use base64::{Engine as _, engine::general_purpose::STANDARD};
    STANDARD
        .decode(value)
        .map_err(|_| "encodage du pont invalide".to_string())
}

#[cfg(unix)]
fn to_base64(bytes: &[u8]) -> String {
    use base64::{Engine as _, engine::general_purpose::STANDARD};
    STANDARD.encode(bytes)
}

#[cfg(unix)]
fn read_frame(reader: &mut std::os::unix::net::UnixStream) -> Result<Vec<u8>, String> {
    use std::io::Read;
    let mut header = [0u8; 4];
    reader
        .read_exact(&mut header)
        .map_err(|_| "pont desktop fermé pendant la lecture".to_string())?;
    let length = u32::from_ne_bytes(header) as usize;
    if length == 0 || length > MAX_FRAME_BYTES {
        return Err("trame du pont desktop invalide".to_string());
    }
    let mut data = vec![0u8; length];
    reader
        .read_exact(&mut data)
        .map_err(|_| "pont desktop fermé pendant la lecture".to_string())?;
    Ok(data)
}

#[cfg(unix)]
fn write_frame(writer: &mut std::os::unix::net::UnixStream, data: &[u8]) -> Result<(), String> {
    use std::io::Write;
    if data.is_empty() || data.len() > MAX_FRAME_BYTES {
        return Err("trame du pont desktop invalide".to_string());
    }
    writer
        .write_all(&(data.len() as u32).to_ne_bytes())
        .and_then(|_| writer.write_all(data))
        .and_then(|_| writer.flush())
        .map_err(|_| "écriture vers le pont desktop impossible".to_string())
}

#[cfg(unix)]
fn send_json(
    stream: &mut std::os::unix::net::UnixStream,
    value: &serde_json::Value,
) -> Result<(), String> {
    let bytes = serde_json::to_vec(value).map_err(|_| "sérialisation impossible".to_string())?;
    // Le socket tient lieu de writer et de reader : on clone le descripteur
    // pour écrire sans emprunter le stream en lecture.
    let mut writer = stream
        .try_clone()
        .map_err(|_| "pont desktop illisible".to_string())?;
    write_frame(&mut writer, &bytes)
}

#[cfg(unix)]
fn recv_json(stream: &mut std::os::unix::net::UnixStream) -> Result<serde_json::Value, String> {
    let data = read_frame(stream)?;
    serde_json::from_slice(&data).map_err(|_| "réponse du pont desktop illisible".to_string())
}

#[cfg(unix)]
fn hmac_sha256(key: &[u8], message: &[u8]) -> [u8; 32] {
    use hmac::{Hmac, KeyInit, Mac};
    let mut mac = <Hmac<sha2::Sha256> as KeyInit>::new_from_slice(key)
        .expect("la clé HMAC du pont a une longueur fixe valide");
    mac.update(message);
    mac.finalize().into_bytes().into()
}

/// Dérivation identique à deriveBridgeSessionKey côté TS : HKDF-SHA-256
/// manuel (extract avec le sel fixe, expand sur l'info liées aux deux clés
/// publiques triées).
#[cfg(all(unix, test))]
fn derive_from_shared(shared: &[u8], own_public_key: &str, peer_public_key: &str) -> [u8; 32] {
    let mut pair = [own_public_key, peer_public_key];
    pair.sort();
    let info = format!("aes-256-gcm:{}:{}", pair[0], pair[1]);
    let prk = hmac_sha256(b"coffre-bridge-v1", shared);
    let mut block = info.into_bytes();
    block.push(1);
    hmac_sha256(&prk, &block)
}

/// Dérivation v3 d’un nouvel appairage (P19) : sel coffre-bridge-v3, info
/// ordonnée liant rôles, kind et recover aux deux clés — domaine distinct de
/// la v1 historique ci-dessus (les clés déjà stockées restent inchangées).
#[cfg(unix)]
fn derive_v3_from_shared(
    shared: &[u8],
    app_public_key: &str,
    client_public_key: &str,
    kind: &str,
    recover: bool,
) -> [u8; 32] {
    let info = format!(
        "aes-256-gcm-v3:app={}:client={}:kind={}:recover={}",
        app_public_key,
        client_public_key,
        kind,
        if recover { 1 } else { 0 }
    );
    let prk = hmac_sha256(b"coffre-bridge-v3", shared);
    let mut block = info.into_bytes();
    block.push(1);
    hmac_sha256(&prk, &block)
}

#[cfg(unix)]
fn derive_v3_from_secret(
    secret: &p256::ecdh::EphemeralSecret,
    peer_public_key: &str,
    app_public_key: &str,
    client_public_key: &str,
    kind: &str,
    recover: bool,
) -> Result<[u8; 32], String> {
    let peer_bytes = from_base64(peer_public_key)?;
    let peer = p256::PublicKey::from_sec1_bytes(&peer_bytes)
        .map_err(|_| "clé publique du pont desktop invalide".to_string())?;
    let shared = secret.diffie_hellman(&peer);
    Ok(derive_v3_from_shared(
        shared.raw_secret_bytes(),
        app_public_key,
        client_public_key,
        kind,
        recover,
    ))
}

/// SAS v3 : premiers 4 octets (big-endian) du SHA-256 du transcript ordonné,
/// modulo 1 000 000 — identique à computeNativeBridgePairingCode côté TS.
#[cfg(unix)]
fn compute_pairing_code(
    app_public_key: &str,
    client_public_key: &str,
    kind: &str,
    recover: bool,
) -> String {
    use sha2::Digest;
    let transcript = format!(
        "coffre-bridge-pairing-v3\nversion={}\napp={}\nclient={}\nkind={}\nrecover={}",
        BRIDGE_PROTOCOL_VERSION,
        app_public_key,
        client_public_key,
        kind,
        if recover { 1 } else { 0 }
    );
    let digest = sha2::Sha256::digest(transcript.as_bytes());
    let value = u32::from_be_bytes([digest[0], digest[1], digest[2], digest[3]]);
    format!("{:06}", value % 1_000_000)
}

#[cfg(unix)]
fn aad(session: &str, direction: &str, counter: u64) -> Vec<u8> {
    format!("coffre-bridge:v1:{session}:{direction}:{counter}").into_bytes()
}

#[cfg(unix)]
fn encrypt_payload(
    key: &[u8; 32],
    session: &str,
    counter: u64,
    direction: &str,
    payload: &serde_json::Value,
) -> Result<serde_json::Value, String> {
    use aes_gcm::aead::{Aead, Payload};
    use aes_gcm::{Aes256Gcm, KeyInit};
    let cipher = Aes256Gcm::new_from_slice(key).map_err(|_| "clé du pont invalide".to_string())?;
    let nonce = random_bytes(12)?;
    let nonce = aes_gcm::Nonce::try_from(nonce.as_slice())
        .map_err(|_| "nonce du pont invalide".to_string())?;
    let plaintext =
        serde_json::to_vec(payload).map_err(|_| "sérialisation impossible".to_string())?;
    let ciphertext = cipher
        .encrypt(
            &nonce,
            Payload {
                msg: &plaintext,
                aad: &aad(session, direction, counter),
            },
        )
        .map_err(|_| "chiffrement du pont impossible".to_string())?;
    Ok(serde_json::json!({
        "iv": to_base64(&nonce),
        "data": to_base64(&ciphertext),
    }))
}

#[cfg(unix)]
fn decrypt_payload(
    key: &[u8; 32],
    session: &str,
    counter: u64,
    direction: &str,
    envelope: &serde_json::Value,
) -> Result<serde_json::Value, String> {
    use aes_gcm::aead::{Aead, Payload};
    use aes_gcm::{Aes256Gcm, KeyInit};
    let iv = envelope
        .get("iv")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "réponse du pont illisible".to_string())?;
    let data = envelope
        .get("data")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "réponse du pont illisible".to_string())?;
    let nonce = from_base64(iv)?;
    if nonce.len() != 12 {
        return Err("réponse du pont illisible".to_string());
    }
    let ciphertext = from_base64(data)?;
    let cipher = Aes256Gcm::new_from_slice(key).map_err(|_| "clé du pont invalide".to_string())?;
    let plaintext = cipher
        .decrypt(
            &aes_gcm::Nonce::try_from(nonce.as_slice())
                .map_err(|_| "réponse du pont illisible".to_string())?,
            Payload {
                msg: &ciphertext,
                aad: &aad(session, direction, counter),
            },
        )
        .map_err(|_| "réponse du pont illisible ou altérée".to_string())?;
    serde_json::from_slice(&plaintext).map_err(|_| "réponse du pont illisible".to_string())
}

/// Empreinte courte d'une clé publique (P19) : 16 hex majuscules du SHA-256
/// de la clé brute (8 premiers octets), regroupés par 4 — identique à
/// bridgePublicKeyFingerprint côté TS.
#[cfg(unix)]
fn public_key_fingerprint(public_key_b64: &str) -> Result<String, String> {
    use sha2::Digest;
    let bytes = from_base64(public_key_b64)?;
    let digest = sha2::Sha256::digest(&bytes);
    let hex: String = digest[..8].iter().map(|b| format!("{b:02X}")).collect();
    Ok((0..4)
        .map(|i| &hex[i * 4..i * 4 + 4])
        .collect::<Vec<_>>()
        .join("-"))
}

#[cfg(unix)]
fn load_stored_key(path: &std::path::Path) -> Option<[u8; 32]> {
    let text = std::fs::read_to_string(path).ok()?;
    let decoded = from_base64(text.trim()).ok()?;
    <[u8; 32]>::try_from(decoded.as_slice()).ok()
}

#[cfg(unix)]
fn store_key(path: &std::path::Path, key: &[u8; 32]) -> Result<(), String> {
    use std::io::Write;
    use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|_| "dossier de la clé du pont inaccessible".to_string())?;
        let _ = std::fs::set_permissions(parent, std::fs::Permissions::from_mode(0o700));
    }
    let mut file = std::fs::OpenOptions::new()
        .write(true)
        .create(true)
        .truncate(true)
        .mode(0o600)
        .open(path)
        .map_err(|_| "clé du pont CLI non enregistrable".to_string())?;
    file.write_all(to_base64(key).as_bytes())
        .and_then(|_| file.sync_all())
        .map_err(|_| "clé du pont CLI non enregistrable".to_string())
}

#[cfg(unix)]
fn delete_stored_key(path: &std::path::Path) {
    let _ = std::fs::remove_file(path);
}

#[cfg(unix)]
fn set_timeouts(stream: &std::os::unix::net::UnixStream, read_secs: u64) -> Result<(), String> {
    use std::time::Duration;
    stream
        .set_read_timeout(Some(Duration::from_secs(read_secs)))
        .map_err(|_| "pont desktop illisible".to_string())?;
    stream
        .set_write_timeout(Some(Duration::from_secs(REQUEST_TIMEOUT_SECS)))
        .map_err(|_| "pont desktop illisible".to_string())
}

#[cfg(unix)]
pub fn open_with_paths(
    paths: &BridgePaths,
    vault_ids: &[String],
    notice: &mut dyn FnMut(&str),
) -> Result<Session, String> {
    use p256::elliptic_curve::{Generate, sec1::ToSec1Point};
    let mut stream = std::os::unix::net::UnixStream::connect(&paths.socket)
        .map_err(|_| "application Coffre non ouverte".to_string())?;
    set_timeouts(&stream, REQUEST_TIMEOUT_SECS)?;

    let hello_id = random_id()?;
    send_json(
        &mut stream,
        &serde_json::json!({
            "id": hello_id,
            "type": "hello",
            "client": "cli",
            "protocolVersion": BRIDGE_PROTOCOL_VERSION,
        }),
    )?;
    let hello = recv_json(&mut stream)?;
    if hello.get("type").and_then(|v| v.as_str()) != Some("hello")
        || hello.get("id").and_then(|v| v.as_str()) != Some(hello_id.as_str())
    {
        return Err(pont_refusal(&hello));
    }
    // Version du desktop (P19, D3/D6) : 3 exigée pour tout nouvel
    // appairage ; > 3 refusée partout. Tolérance transitoire CLI : seule
    // une version PRÉSENTE et entière (u64) < 3 est tolérée pour réutiliser
    // une clé déjà stockée (fenêtre d’une release, possession prouvée
    // ensuite par le déchiffrement). Absente ou non entière (chaîne, 2.5,
    // négatif — as_u64() vaut alors None) : refus explicite, même avec une
    // clé stockée.
    let hello_version = hello.get("protocolVersion").and_then(|v| v.as_u64());
    if matches!(hello_version, Some(v) if v > BRIDGE_PROTOCOL_VERSION) {
        return Err(
            "version du pont desktop incompatible : mettez à jour l'application, puis réappairez"
                .to_string(),
        );
    }
    if hello_version.is_none() {
        return Err(
            "version du pont desktop incompatible : mettez à jour l'application, puis réappairez"
                .to_string(),
        );
    }
    let session_id = hello
        .get("session")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "réponse du pont desktop inattendue".to_string())?
        .to_string();
    if hello.get("unlocked").and_then(|v| v.as_bool()) != Some(true) {
        return Err("application Coffre verrouillée".to_string());
    }
    let paired = hello.get("paired").and_then(|v| v.as_bool()) == Some(true);

    let key = match (paired, load_stored_key(&paths.key_file)) {
        (true, Some(stored)) => stored,
        _ => {
            // Nouvel appairage : version 3 exigée des deux côtés (P19, D3).
            // Sans elle (desktop antérieur à la transition), refus explicite
            // avant tout pair-begin — la tolérance hello ci-dessus ne sert
            // qu’à réutiliser une clé déjà stockée.
            if hello_version != Some(BRIDGE_PROTOCOL_VERSION) {
                return Err("version du pont desktop incompatible : mettez à jour l'application, puis réappairez".to_string());
            }
            // Pas (ou plus) de clé locale pour ce canal : nouvel appairage,
            // validé dans l'application déverrouillée. Sans validation
            // explicite, l'application refuse et l'appelant retombe sur la
            // saisie terminale.
            set_timeouts(&stream, PAIRING_TIMEOUT_SECS)?;
            let secret = p256::ecdh::EphemeralSecret::generate();
            let own_public_bytes = secret.public_key().to_sec1_point(false).as_bytes().to_vec();
            let own_public_key = to_base64(&own_public_bytes);
            let pair_id = random_id()?;
            send_json(
                &mut stream,
                &serde_json::json!({
                    "id": pair_id,
                    "type": "pair-begin",
                    "protocolVersion": BRIDGE_PROTOCOL_VERSION,
                    "publicKey": own_public_key,
                    "client": "cli",
                }),
            )?;
            let pending = recv_json(&mut stream)?;
            if pending.get("type").and_then(|v| v.as_str()) != Some("pair-pending")
                || pending.get("id").and_then(|v| v.as_str()) != Some(pair_id.as_str())
            {
                return Err(pont_refusal(&pending));
            }
            if pending.get("protocolVersion").and_then(|v| v.as_u64())
                != Some(BRIDGE_PROTOCOL_VERSION)
            {
                return Err("version du pont desktop incompatible : mettez à jour l'application, puis réappairez".to_string());
            }
            let code = pending
                .get("code")
                .and_then(|v| v.as_str())
                .unwrap_or("??????")
                .to_string();
            let app_public_key = pending
                .get("publicKey")
                .and_then(|v| v.as_str())
                .ok_or_else(|| "réponse du pont desktop inattendue".to_string())?
                .to_string();
            // SAS recalculé au terminal (P19, D1) : écart = refus explicite,
            // rien n’est stocké. Contrôle de cohérence seulement — la
            // barrière réelle est la comparaison visuelle du code ET des
            // deux empreintes ci-dessous avec l’écran de l’application.
            let expected_code =
                compute_pairing_code(&app_public_key, &own_public_key, "cli", false);
            if code != expected_code {
                return Err(
                    "code d'appairage incohérent : association interrompue, réessayez".to_string(),
                );
            }
            notice(
                "Association du CLI : vérifiez que le code et les deux empreintes correspondent à ceux affichés dans Coffre (comparer le seul code ne suffit pas), puis autorisez-le dans l'application.",
            );
            notice(&format!("Code d'appairage CLI : {code}"));
            if let Ok(fingerprint) = public_key_fingerprint(&app_public_key) {
                notice(&format!("Empreinte de l'application : {fingerprint}"));
            }
            if let Ok(fingerprint) = public_key_fingerprint(&own_public_key) {
                notice(&format!("Empreinte du CLI : {fingerprint}"));
            }
            let accepted = recv_json(&mut stream)?;
            if accepted.get("type").and_then(|v| v.as_str()) != Some("pair-accepted")
                || accepted.get("id").and_then(|v| v.as_str()) != Some(pair_id.as_str())
            {
                return Err(pont_refusal(&accepted));
            }
            let derived = derive_v3_from_secret(
                &secret,
                &app_public_key,
                &app_public_key,
                &own_public_key,
                "cli",
                false,
            )?;
            store_key(&paths.key_file, &derived)?;
            set_timeouts(&stream, REQUEST_TIMEOUT_SECS)?;
            derived
        }
    };

    Ok(Session {
        stream,
        session_id,
        key,
        key_file: paths.key_file.clone(),
        ext_counter: 0,
        app_counter: 0,
        vault_ids: vault_ids.to_vec(),
    })
}

#[cfg(unix)]
fn pont_refusal(message: &serde_json::Value) -> String {
    match message.get("type").and_then(|v| v.as_str()) {
        Some("pair-rejected") => "association refusée dans l'application".to_string(),
        Some("pair-expired") => "association expirée dans l'application".to_string(),
        Some("locked") => "application Coffre verrouillée".to_string(),
        Some("protocol-error") => match message.get("error").and_then(|v| v.as_str()) {
            Some("pairing-version") => {
                "version du pont incompatible : mettez à jour l'application, puis réappairez"
                    .to_string()
            }
            Some("pairing-rate-limited") => {
                "trop de tentatives d'appairage — réessayez dans quelques minutes".to_string()
            }
            _ => "association refusée par l'application".to_string(),
        },
        _ => "association refusée par l'application".to_string(),
    }
}

#[cfg(unix)]
fn cli_error_message(code: &str) -> String {
    match code {
        "not-found" => "élément introuvable".to_string(),
        "field-not-found" => "champ introuvable via le pont".to_string(),
        "no-totp" => "aucun TOTP configuré".to_string(),
        "vault-mismatch" => {
            "le fichier ne correspond pas au coffre déverrouillé dans l'application".to_string()
        }
        "vault-not-found" => "coffre introuvable dans l'application".to_string(),
        _ => "refusé par l'application".to_string(),
    }
}

#[cfg(unix)]
impl Session {
    fn request(&mut self, mut payload: serde_json::Value) -> Result<serde_json::Value, String> {
        if let serde_json::Value::Object(map) = &mut payload {
            map.insert("vaultIds".to_string(), serde_json::json!(self.vault_ids));
        }
        let id = random_id()?;
        self.ext_counter += 1;
        let counter = self.ext_counter;
        let encrypted = encrypt_payload(
            &self.key,
            &self.session_id,
            counter,
            "extension-to-app",
            &payload,
        )?;
        send_json(
            &mut self.stream,
            &serde_json::json!({
                "id": id,
                "type": "enc",
                "session": self.session_id,
                "counter": counter,
                "iv": encrypted["iv"],
                "data": encrypted["data"],
            }),
        )?;
        let response = recv_json(&mut self.stream)?;
        if response.get("type").and_then(|v| v.as_str()) == Some("protocol-error") {
            let code = response
                .get("error")
                .and_then(|v| v.as_str())
                .unwrap_or("unknown")
                .to_string();
            // Clé tournée ou révoquée côté desktop : l'oublier pour
            // ré-appairer au prochain appel plutôt que d'échouer en boucle.
            if matches!(
                code.as_str(),
                "unpaired" | "decrypt" | "stale-session" | "replay"
            ) {
                delete_stored_key(&self.key_file);
            }
            return Err(cli_error_message(&code));
        }
        if response.get("id").and_then(|v| v.as_str()) != Some(id.as_str())
            || response.get("type").and_then(|v| v.as_str()) != Some("enc")
            || response.get("session").and_then(|v| v.as_str()) != Some(self.session_id.as_str())
        {
            return Err("réponse du pont desktop inattendue".to_string());
        }
        let response_counter = response
            .get("counter")
            .and_then(|v| v.as_u64())
            .ok_or_else(|| "réponse du pont illisible".to_string())?;
        if response_counter != self.app_counter + 1 {
            delete_stored_key(&self.key_file);
            return Err("réponse du pont illisible (compteur)".to_string());
        }
        self.app_counter = response_counter;
        let plain = decrypt_payload(
            &self.key,
            &self.session_id,
            response_counter,
            "app-to-extension",
            &response,
        )?;
        // Une réponse cli-result en échec ne prouve pas que la clé est
        // mauvaise : ne pas l'effacer (vault-mismatch doit pouvoir retomber
        // sur le fichier sans ré-appairage systématique).
        match plain.get("type").and_then(|v| v.as_str()) {
            Some("cli-result") | Some("cli-list-result") => {
                if plain.get("ok").and_then(|v| v.as_bool()) == Some(false) {
                    let code = plain
                        .get("error")
                        .and_then(|v| v.as_str())
                        .unwrap_or("unknown");
                    return Err(cli_error_message(code));
                }
                Ok(plain)
            }
            _ => Err("réponse du pont desktop inattendue".to_string()),
        }
    }

    pub fn list(&mut self) -> Result<Vec<CliListItem>, String> {
        let result = self.request(serde_json::json!({ "type": "cli-list" }))?;
        let items = result
            .get("items")
            .and_then(|v| v.as_array())
            .ok_or_else(|| "réponse du pont illisible".to_string())?;
        Ok(items
            .iter()
            .filter_map(|item| {
                Some(CliListItem {
                    kind: item.get("type")?.as_str()?.to_string(),
                    title: item.get("title")?.as_str()?.to_string(),
                    username: item
                        .get("username")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string(),
                })
            })
            .collect())
    }

    pub fn get(&mut self, query: &str, field: &str, vault: Option<&str>) -> Result<String, String> {
        let mut payload = serde_json::json!({
            "type": "cli-get",
            "query": query,
            "field": field,
        });
        if let Some(vault) = vault {
            payload["vault"] = serde_json::Value::String(vault.to_string());
        }
        let result = self.request(payload)?;
        result
            .get("value")
            .and_then(|v| v.as_str())
            .map(str::to_string)
            .ok_or_else(|| "réponse du pont illisible".to_string())
    }

    pub fn totp(&mut self, query: &str) -> Result<String, String> {
        let result = self.request(serde_json::json!({
            "type": "cli-totp",
            "query": query,
        }))?;
        result
            .get("value")
            .and_then(|v| v.as_str())
            .map(str::to_string)
            .ok_or_else(|| "réponse du pont illisible".to_string())
    }
}

#[cfg(not(unix))]
impl Session {
    pub fn list(&mut self) -> Result<Vec<CliListItem>, String> {
        Err("pont desktop non pris en charge sur cette plateforme".to_string())
    }
    pub fn get(
        &mut self,
        _query: &str,
        _field: &str,
        _vault: Option<&str>,
    ) -> Result<String, String> {
        Err("pont desktop non pris en charge sur cette plateforme".to_string())
    }
    pub fn totp(&mut self, _query: &str) -> Result<String, String> {
        Err("pont desktop non pris en charge sur cette plateforme".to_string())
    }
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::io::{Read, Write};

    // Vecteur calculé indépendamment (scalaires P-256 1 et 2) : la clé de
    // session dérivée doit valoir celle de deriveBridgeSessionKey côté TS.
    const PUB_SCALAR_1: &str =
        "BGsX0fLhLEJH+Lzm5WOkQPJ3A32BLeszoPShOUXYmMKWT+NC4v4af5uO5+tKfA+eFivOM1drMV7Oy7ZAaDe/UfU=";
    const PUB_SCALAR_2: &str =
        "BHzyexiNA09+ilI4AwS1GsPAiWnid/IbNaYLSPxHZpl4B3dVENuO0EApPZrGn3Qw27p9reY86YIpngS3nSJ4c9E=";
    const SHARED_1_2: &str = "fPJ7GI0DT36KUjgDBLUaw8CJaeJ38hs1pgtI/EdmmXg=";
    const SESSION_KEY_1_2: &str = "dLDLNh1/Uqu5I4yl3sDo+gjfBVomAj8NCF4EYZOFAOs=";

    #[test]
    fn derivation_hkdf_vecteur_connu() {
        let shared = from_base64(SHARED_1_2).unwrap();
        let key = derive_from_shared(&shared, PUB_SCALAR_1, PUB_SCALAR_2);
        let key_swapped = derive_from_shared(&shared, PUB_SCALAR_2, PUB_SCALAR_1);
        assert_eq!(to_base64(&key), SESSION_KEY_1_2);
        assert_eq!(key, key_swapped);
    }

    #[test]
    fn empreinte_est_reproductible_et_courte() {
        let first = public_key_fingerprint(PUB_SCALAR_1).unwrap();
        assert_eq!(first, public_key_fingerprint(PUB_SCALAR_1).unwrap());
        // Vecteur hex16 partagé avec le TS (P19) : SHA-256 de la clé brute.
        assert_eq!(first, "698B-EA63-DC44-A344");
        assert_eq!(first.len(), 19);
        assert_ne!(first, public_key_fingerprint(PUB_SCALAR_2).unwrap());
    }

    #[test]
    fn sas_v3_vecteur_connu_et_derive_v3_distincte() {
        // Même vecteur que computeNativeBridgePairingCode côté TS.
        assert_eq!(
            compute_pairing_code(PUB_SCALAR_1, PUB_SCALAR_2, "cli", false),
            "373754"
        );
        assert_ne!(
            compute_pairing_code(PUB_SCALAR_2, PUB_SCALAR_1, "cli", false),
            "373754"
        );
        let shared = from_base64(SHARED_1_2).unwrap();
        let key = derive_v3_from_shared(&shared, PUB_SCALAR_1, PUB_SCALAR_2, "cli", false);
        assert_eq!(
            to_base64(&key),
            "z5izUTarOtQkn6f1uOCPRB/OKXTP+zuTuekvSZXn6e4="
        );
        let recovered =
            derive_v3_from_shared(&shared, PUB_SCALAR_1, PUB_SCALAR_2, "extension", true);
        assert_ne!(to_base64(&recovered), to_base64(&key));
    }

    #[test]
    fn aad_compteur_ou_direction_refuse() {
        let key = derive_from_shared(
            &from_base64(SHARED_1_2).unwrap(),
            PUB_SCALAR_1,
            PUB_SCALAR_2,
        );
        let payload = serde_json::json!({ "type": "cli-list" });
        let encrypted = encrypt_payload(&key, "sess", 1, "extension-to-app", &payload).unwrap();
        let decoded = decrypt_payload(&key, "sess", 1, "extension-to-app", &encrypted).unwrap();
        assert_eq!(decoded, payload);
        assert!(decrypt_payload(&key, "sess", 2, "extension-to-app", &encrypted).is_err());
        assert!(decrypt_payload(&key, "sess", 1, "app-to-extension", &encrypted).is_err());
        assert!(decrypt_payload(&key, "autre", 1, "extension-to-app", &encrypted).is_err());
    }

    fn temp_dir(tag: &str) -> PathBuf {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        // /tmp plutôt que le dossier temporaire système : les chemins de
        // socket Unix sont plafonnés (SUN_LEN), ceux de temp_dir dépassent.
        let dir =
            PathBuf::from("/tmp").join(format!("coffre-cli-{tag}-{}-{stamp}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn read_frame_from(stream: &mut std::os::unix::net::UnixStream) -> serde_json::Value {
        let mut header = [0u8; 4];
        stream.read_exact(&mut header).unwrap();
        let length = u32::from_ne_bytes(header) as usize;
        let mut data = vec![0u8; length];
        stream.read_exact(&mut data).unwrap();
        serde_json::from_slice(&data).unwrap()
    }

    fn write_frame_to(stream: &mut std::os::unix::net::UnixStream, value: &serde_json::Value) {
        let bytes = serde_json::to_vec(value).unwrap();
        stream
            .write_all(&(bytes.len() as u32).to_ne_bytes())
            .unwrap();
        stream.write_all(&bytes).unwrap();
        stream.flush().unwrap();
    }

    #[test]
    fn appairage_puis_get_avec_un_faux_serveur() {
        use p256::elliptic_curve::{Generate, sec1::ToSec1Point};
        let dir = temp_dir("pair");
        let socket = dir.join("bridge.sock");
        let key_file = dir.join("cli-session.key");
        let listener = std::os::unix::net::UnixListener::bind(&socket).unwrap();

        let server_key_file = key_file.clone();
        let server = std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let hello = read_frame_from(&mut stream);
            assert_eq!(hello["client"], "cli");
            assert_eq!(hello["protocolVersion"], BRIDGE_PROTOCOL_VERSION);
            write_frame_to(
                &mut stream,
                &serde_json::json!({
                    "id": hello["id"], "type": "hello", "session": "sess-test",
                    "protocolVersion": BRIDGE_PROTOCOL_VERSION,
                    "paired": false, "unlocked": true, "client": "cli",
                }),
            );
            let pair_begin = read_frame_from(&mut stream);
            assert_eq!(pair_begin["protocolVersion"], BRIDGE_PROTOCOL_VERSION);
            let client_pub = pair_begin["publicKey"].as_str().unwrap().to_string();
            let secret = p256::ecdh::EphemeralSecret::generate();
            let server_pub = to_base64(secret.public_key().to_sec1_point(false).as_bytes());
            let sas_code = compute_pairing_code(&server_pub, &client_pub, "cli", false);
            write_frame_to(
                &mut stream,
                &serde_json::json!({
                    "id": pair_begin["id"], "type": "pair-pending",
                    "protocolVersion": BRIDGE_PROTOCOL_VERSION,
                    "code": sas_code, "publicKey": server_pub,
                }),
            );
            write_frame_to(
                &mut stream,
                &serde_json::json!({
                    "id": pair_begin["id"], "type": "pair-accepted", "session": "sess-test",
                }),
            );
            let key =
                derive_v3_from_secret(&secret, &client_pub, &server_pub, &client_pub, "cli", false)
                    .unwrap();
            let envelope = read_frame_from(&mut stream);
            assert_eq!(envelope["type"], "enc");
            assert_eq!(envelope["counter"], 1);
            let plain =
                decrypt_payload(&key, "sess-test", 1, "extension-to-app", &envelope).unwrap();
            assert_eq!(plain["type"], "cli-get");
            assert_eq!(plain["query"], "github");
            let encrypted = encrypt_payload(
                &key,
                "sess-test",
                1,
                "app-to-extension",
                &serde_json::json!({ "type": "cli-result", "ok": true, "value": "s3cret-faux-serveur" }),
            )
            .unwrap();
            write_frame_to(
                &mut stream,
                &serde_json::json!({
                    "id": envelope["id"], "type": "enc", "session": "sess-test", "counter": 1,
                    "iv": encrypted["iv"], "data": encrypted["data"],
                }),
            );
            let _ = server_key_file;
        });

        let paths = BridgePaths {
            socket: socket.clone(),
            key_file: key_file.clone(),
        };
        let mut notices: Vec<String> = Vec::new();
        let mut session = open_with_paths(&paths, &["vault-1".to_string()], &mut |line| {
            notices.push(line.to_string())
        })
        .expect("l'appairage avec le faux serveur doit réussir");
        assert!(
            notices
                .iter()
                .any(|line| line.contains("Code d'appairage CLI"))
        );
        assert!(
            notices
                .iter()
                .any(|line| line.contains("Empreinte de l'application"))
        );
        let value = session.get("github", "password", None).unwrap();
        assert_eq!(value, "s3cret-faux-serveur");
        server.join().unwrap();

        use std::os::unix::fs::PermissionsExt;
        let mode = std::fs::metadata(&key_file).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode, 0o600);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn refuse_si_application_verrouillee_ou_absente() {
        let dir = temp_dir("locked");
        let socket = dir.join("bridge.sock");
        let listener = std::os::unix::net::UnixListener::bind(&socket).unwrap();
        let server = std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let hello = read_frame_from(&mut stream);
            write_frame_to(
                &mut stream,
                &serde_json::json!({
                    "id": hello["id"], "type": "hello", "session": "sess",
                    "protocolVersion": BRIDGE_PROTOCOL_VERSION,
                    "paired": true, "unlocked": false,
                }),
            );
        });
        let paths = BridgePaths {
            socket: socket.clone(),
            key_file: dir.join("cli-session.key"),
        };
        let error = open_with_paths(&paths, &[], &mut |_| {})
            .err()
            .expect("l'ouverture doit échouer");
        assert!(error.contains("verrouillée"), "erreur inattendue : {error}");
        server.join().unwrap();
        assert!(!paths.key_file.exists());

        let absent = BridgePaths {
            socket: dir.join("absent.sock"),
            key_file: dir.join("cli-session.key"),
        };
        let error = open_with_paths(&absent, &[], &mut |_| {})
            .err()
            .expect("l'ouverture doit échouer");
        assert!(error.contains("non ouverte"), "erreur inattendue : {error}");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn refuse_si_code_sas_incoherent_ou_version_downgradee() {
        use p256::elliptic_curve::{Generate, sec1::ToSec1Point};
        for (tag, pending_version, wrong_code) in [
            ("sas", BRIDGE_PROTOCOL_VERSION, true),
            ("downgrade", 2u64, false),
        ] {
            let dir = temp_dir(tag);
            let socket = dir.join("bridge.sock");
            let listener = std::os::unix::net::UnixListener::bind(&socket).unwrap();
            let server = std::thread::spawn(move || {
                let (mut stream, _) = listener.accept().unwrap();
                let hello = read_frame_from(&mut stream);
                write_frame_to(
                    &mut stream,
                    &serde_json::json!({
                        "id": hello["id"], "type": "hello", "session": "sess",
                        "protocolVersion": BRIDGE_PROTOCOL_VERSION,
                        "paired": false, "unlocked": true, "client": "cli",
                    }),
                );
                let pair_begin = read_frame_from(&mut stream);
                let client_pub = pair_begin["publicKey"].as_str().unwrap().to_string();
                let secret = p256::ecdh::EphemeralSecret::generate();
                let server_pub = to_base64(secret.public_key().to_sec1_point(false).as_bytes());
                let expected = compute_pairing_code(&server_pub, &client_pub, "cli", false);
                let code = if wrong_code {
                    if expected == "000000" {
                        "000001".to_string()
                    } else {
                        "000000".to_string()
                    }
                } else {
                    expected
                };
                write_frame_to(
                    &mut stream,
                    &serde_json::json!({
                        "id": pair_begin["id"], "type": "pair-pending",
                        "protocolVersion": pending_version,
                        "code": code, "publicKey": server_pub,
                    }),
                );
            });
            let paths = BridgePaths {
                socket: socket.clone(),
                key_file: dir.join("cli-session.key"),
            };
            let error = open_with_paths(&paths, &[], &mut |_| {})
                .err()
                .expect("l'ouverture doit échouer");
            if wrong_code {
                assert!(error.contains("incohérent"), "erreur inattendue : {error}");
            } else {
                assert!(
                    error.contains("incompatible"),
                    "erreur inattendue : {error}"
                );
            }
            assert!(!paths.key_file.exists());
            server.join().unwrap();
            let _ = std::fs::remove_dir_all(&dir);
        }
    }

    #[test]
    fn refuse_si_version_hello_cli_absente_ou_non_entiere_meme_avec_cle_stockee() {
        // Tolérance CLI bornée : seule une version présente et entière
        // (u64) < 3 peut réutiliser une clé stockée ; absente, chaîne ou
        // flottante (2.5) = refus explicite avant tout pair-begin/enveloppe,
        // et la clé stockée n'est pas effacée.
        for (tag, version) in [
            ("chaine", Some(serde_json::json!("3"))),
            ("flottante", Some(serde_json::json!(2.5))),
            ("absente", None),
        ] {
            let dir = temp_dir(tag);
            let socket = dir.join("bridge.sock");
            let key_file = dir.join("cli-session.key");
            std::fs::write(&key_file, to_base64(&[7u8; 32])).unwrap();
            let listener = std::os::unix::net::UnixListener::bind(&socket).unwrap();
            let server = std::thread::spawn(move || {
                let (mut stream, _) = listener.accept().unwrap();
                let hello = read_frame_from(&mut stream);
                let mut response = serde_json::json!({
                    "id": hello["id"], "type": "hello", "session": "sess",
                    "paired": true, "unlocked": true,
                });
                if let Some(value) = version {
                    response["protocolVersion"] = value;
                }
                write_frame_to(&mut stream, &response);
            });
            let paths = BridgePaths {
                socket: socket.clone(),
                key_file: key_file.clone(),
            };
            let error = open_with_paths(&paths, &[], &mut |_| {})
                .err()
                .expect("l'ouverture doit échouer");
            assert!(
                error.contains("incompatible"),
                "erreur inattendue : {error}"
            );
            assert!(paths.key_file.exists());
            server.join().unwrap();
            let _ = std::fs::remove_dir_all(&dir);
        }
    }
}
