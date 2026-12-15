use std::io::Write;
use std::process::{Command, Stdio};

const PASSWORD: &str = "phrase de passe de test solide";

fn fixture() -> String {
    format!(
        "{}/../../../src/lib/__fixtures__/v4.coffre.json",
        env!("CARGO_MANIFEST_DIR")
    )
}

#[test]
fn liste_et_lit_le_fichier_v4() {
    let mut child = Command::new(env!("CARGO_BIN_EXE_coffre-cli"))
        .args([fixture().as_str(), "--password-stdin", "list"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .expect("lancement");
    child
        .stdin
        .as_mut()
        .expect("stdin")
        .write_all(format!("{PASSWORD}\n").as_bytes())
        .expect("mot de passe");
    let output = child.wait_with_output().expect("sortie");
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    let stdout = String::from_utf8_lossy(&output.stdout);
    assert!(stdout.contains("GitHub"));
}

#[test]
fn refuse_un_mauvais_mot_de_passe() {
    let mut child = Command::new(env!("CARGO_BIN_EXE_coffre-cli"))
        .args([fixture().as_str(), "--password-stdin", "list"])
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .expect("lancement");
    child
        .stdin
        .as_mut()
        .expect("stdin")
        .write_all(b"mauvais mot de passe\n")
        .expect("mot de passe");
    let output = child.wait_with_output().expect("sortie");
    assert!(!output.status.success());
    assert!(
        String::from_utf8_lossy(&output.stderr).contains("mot de passe"),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
}

fn run_with_password(arguments: &[&str]) -> std::process::Output {
    let mut child = Command::new(env!("CARGO_BIN_EXE_coffre-cli"))
        .args(arguments)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .expect("lancement");
    child
        .stdin
        .as_mut()
        .expect("stdin")
        .write_all(format!("{PASSWORD}\n").as_bytes())
        .expect("mot de passe");
    child.wait_with_output().expect("sortie")
}

#[test]
fn lit_un_champ_sans_afficher_le_reste() {
    let output = run_with_password(&[
        fixture().as_str(),
        "--password-stdin",
        "get",
        "GitHub",
        "--field",
        "password",
    ]);
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    assert_eq!(String::from_utf8_lossy(&output.stdout).trim(), "s3cret-v2!");
}

#[cfg(unix)]
#[test]
fn injecte_un_secret_dans_l_environnement() {
    let output = run_with_password(&[
        fixture().as_str(),
        "--password-stdin",
        "run",
        "--env",
        "COFFRE_TEST=GitHub",
        "--",
        "/bin/sh",
        "-c",
        "printf %s \"$COFFRE_TEST\"",
    ]);
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    assert_eq!(String::from_utf8_lossy(&output.stdout), "s3cret-v2!");
}

#[cfg(unix)]
#[test]
fn propage_le_code_de_sortie_de_la_commande() {
    let output = run_with_password(&[
        fixture().as_str(),
        "--password-stdin",
        "run",
        "--env",
        "COFFRE_TEST=GitHub",
        "--",
        "/bin/sh",
        "-c",
        "exit 7",
    ]);
    assert_eq!(output.status.code(), Some(7));
}

#[cfg(unix)]
#[test]
fn lit_un_fichier_env_avec_reference_coffre() {
    let path = std::env::temp_dir().join(format!(
        "coffre-env-{}-{}.env",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    std::fs::write(&path, "COFFRE_TEST=coffre://*/GitHub/password\n").unwrap();
    let output = run_with_password(&[
        fixture().as_str(),
        "--password-stdin",
        "run",
        "--env-file",
        path.to_str().unwrap(),
        "--",
        "/bin/sh",
        "-c",
        "printf %s \"$COFFRE_TEST\"",
    ]);
    let _ = std::fs::remove_file(&path);
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    assert_eq!(String::from_utf8_lossy(&output.stdout), "s3cret-v2!");
}

#[test]
fn fournit_un_identifiant_git_apres_approbation() {
    let mut child = Command::new(env!("CARGO_BIN_EXE_coffre-cli"))
        .args([
            fixture().as_str(),
            "--password-stdin",
            "git-credential",
            "get",
            "--approve",
        ])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .expect("lancement");
    child
        .stdin
        .as_mut()
        .expect("stdin")
        .write_all(format!("{PASSWORD}\nhost=github.com\n\n").as_bytes())
        .expect("entrée");
    let output = child.wait_with_output().expect("sortie");
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    let stdout = String::from_utf8_lossy(&output.stdout);
    assert!(stdout.contains("username=studio26"));
    assert!(stdout.contains("password=s3cret-v2!"));
}

#[test]
fn refuse_git_credential_sans_approbation() {
    let mut child = Command::new(env!("CARGO_BIN_EXE_coffre-cli"))
        .args([
            fixture().as_str(),
            "--password-stdin",
            "git-credential",
            "get",
        ])
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .expect("lancement");
    child
        .stdin
        .as_mut()
        .expect("stdin")
        .write_all(format!("{PASSWORD}\nhost=github.com\n\n").as_bytes())
        .expect("entrée");
    let output = child.wait_with_output().expect("sortie");
    assert!(!output.status.success());
    assert!(String::from_utf8_lossy(&output.stderr).contains("approbation"));
}
fn coffre_avec_cle_ssh(comment: &str, custom_fields: serde_json::Value) -> String {
    coffre_avec_cle_ssh_complet(
        comment,
        custom_fields,
        "SHA256:empreinte-de-test",
        serde_json::Value::Null,
    )
}

fn coffre_avec_cle_ssh_complet(
    comment: &str,
    custom_fields: serde_json::Value,
    fingerprint: &str,
    deleted_at: serde_json::Value,
) -> String {
    let text = std::fs::read_to_string(fixture()).expect("fixture");
    let file = coffre_core::VaultFile::parse(&text).expect("analyse");
    let mut opened = coffre_core::open(&file, PASSWORD).expect("ouverture");
    let vault_id = opened.vaults[0].id.clone();
    let content = serde_json::json!({
        "type": "ssh-key",
        "title": "Serveur",
        "favorite": false,
        "notes": "",
        "tags": [],
        "customFields": custom_fields,
        "attachments": [],
        "deletedAt": deleted_at,
        "expiresAt": "",
        "privateKey": "cle de test",
        "publicKey": "ssh-ed25519 AAAA",
        "fingerprint": fingerprint,
        "comment": comment,
    });
    coffre_core::create_item(
        &mut opened.file,
        &opened.session,
        &vault_id,
        content,
        "2026-11-08T00:00:00.000Z",
    )
    .expect("element");
    let signed = coffre_core::sign(
        opened.file.clone(),
        &mut opened.session,
        Some(&file),
        "test-cli",
        "2026-11-08T00:00:01.000Z",
    )
    .expect("signature");
    static COUNTER: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let unique = COUNTER.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let path = std::env::temp_dir().join(format!(
        "coffre-cli-ssh-config-{}-{unique}-{nanos}.coffre.json",
        std::process::id()
    ));
    std::fs::write(&path, serde_json::to_string_pretty(&signed).unwrap()).expect("ecriture");
    path.display().to_string()
}

fn champ_personnalise(label: &str, value: &str) -> serde_json::Value {
    serde_json::json!({
        "id": format!("cf-{label}"),
        "label": label,
        "value": value,
        "type": "text",
    })
}

#[test]
fn ssh_config_refuse_une_injection_par_le_commentaire() {
    let path = coffre_avec_cle_ssh(
        "serveur\nHost *\n  ProxyCommand evil",
        serde_json::json!([]),
    );
    let output = run_with_password(&[
        path.as_str(),
        "--password-stdin",
        "ssh-config",
        "--agent",
        "/tmp/coffre-agent.sock",
    ]);
    let _ = std::fs::remove_file(&path);
    assert!(!output.status.success());
    let stderr = String::from_utf8_lossy(&output.stderr);
    let stdout = String::from_utf8_lossy(&output.stdout);
    assert!(stderr.contains("commentaire"), "{stderr}");
    assert!(!stdout.contains("ProxyCommand"), "{stdout}");
    assert!(!stdout.contains("Host *"), "{stdout}");
    assert!(stdout.is_empty(), "{stdout}");
}

#[test]
fn ssh_config_genere_un_bloc_avec_champs_personnalises() {
    let path = coffre_avec_cle_ssh(
        "serveur de test",
        serde_json::json!([
            champ_personnalise("host", "example.com"),
            champ_personnalise("user", "alice"),
            champ_personnalise("port", "2222"),
        ]),
    );
    let output = run_with_password(&[
        path.as_str(),
        "--password-stdin",
        "ssh-config",
        "--agent",
        "/tmp/coffre-agent.sock",
    ]);
    let _ = std::fs::remove_file(&path);
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    let stdout = String::from_utf8_lossy(&output.stdout);
    assert!(
        stdout.contains("# Coffre — serveur de test (SHA256:empreinte-de-test)"),
        "{stdout}"
    );
    assert!(stdout.contains("Host example.com"), "{stdout}");
    assert!(stdout.contains("HostName example.com"), "{stdout}");
    assert!(stdout.contains("User alice"), "{stdout}");
    assert!(stdout.contains("Port 2222"), "{stdout}");
    assert!(
        stdout.contains("IdentityAgent /tmp/coffre-agent.sock"),
        "{stdout}"
    );
    assert!(stdout.contains("IdentitiesOnly yes"), "{stdout}");
}

#[test]
fn ssh_config_quote_le_chemin_identity_agent() {
    let path = coffre_avec_cle_ssh("serveur de test", serde_json::json!([]));
    let output = run_with_password(&[
        path.as_str(),
        "--password-stdin",
        "ssh-config",
        "--agent",
        r#"/tmp/mon agent "coffre".sock"#,
    ]);
    let _ = std::fs::remove_file(&path);
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    let stdout = String::from_utf8_lossy(&output.stdout);
    assert!(
        stdout.contains(r#"IdentityAgent "/tmp/mon agent \"coffre\".sock""#),
        "{stdout}"
    );
}

#[test]
fn ssh_config_refuse_un_hote_invalide() {
    let path = coffre_avec_cle_ssh("mauvais!hôte", serde_json::json!([]));
    let output = run_with_password(&[
        path.as_str(),
        "--password-stdin",
        "ssh-config",
        "--agent",
        "/tmp/coffre-agent.sock",
    ]);
    let _ = std::fs::remove_file(&path);
    assert!(!output.status.success());
    let stderr = String::from_utf8_lossy(&output.stderr);
    let stdout = String::from_utf8_lossy(&output.stdout);
    assert!(stderr.contains("hôte"), "{stderr}");
    assert!(stdout.is_empty(), "{stdout}");
}

#[test]
fn ssh_config_refuse_un_agent_avec_saut_de_ligne() {
    let path = coffre_avec_cle_ssh("serveur de test", serde_json::json!([]));
    let output = run_with_password(&[
        path.as_str(),
        "--password-stdin",
        "ssh-config",
        "--agent",
        "/tmp/agent.sock\nHost *\n  ProxyCommand evil",
    ]);
    let _ = std::fs::remove_file(&path);
    assert!(!output.status.success());
    let stderr = String::from_utf8_lossy(&output.stderr);
    let stdout = String::from_utf8_lossy(&output.stdout);
    assert!(stderr.contains("IdentityAgent"), "{stderr}");
    assert!(!stdout.contains("ProxyCommand"), "{stdout}");
    assert!(stdout.is_empty(), "{stdout}");
}

#[test]
fn ssh_config_refuse_un_commentaire_en_joker() {
    let path = coffre_avec_cle_ssh("*.corp serveur de test", serde_json::json!([]));
    let output = run_with_password(&[
        path.as_str(),
        "--password-stdin",
        "ssh-config",
        "--agent",
        "/tmp/coffre-agent.sock",
    ]);
    let _ = std::fs::remove_file(&path);
    assert!(!output.status.success());
    let stderr = String::from_utf8_lossy(&output.stderr);
    let stdout = String::from_utf8_lossy(&output.stdout);
    assert!(stderr.contains("hôte"), "{stderr}");
    assert!(stderr.contains("joker"), "{stderr}");
    assert!(!stdout.contains("Host *"), "{stdout}");
    assert!(stdout.is_empty(), "{stdout}");
}

#[test]
fn ssh_config_refuse_un_hote_personnalise_en_joker() {
    let path = coffre_avec_cle_ssh(
        "serveur de test",
        serde_json::json!([champ_personnalise("host", "*")]),
    );
    let output = run_with_password(&[
        path.as_str(),
        "--password-stdin",
        "ssh-config",
        "--agent",
        "/tmp/coffre-agent.sock",
    ]);
    let _ = std::fs::remove_file(&path);
    assert!(!output.status.success());
    let stderr = String::from_utf8_lossy(&output.stderr);
    let stdout = String::from_utf8_lossy(&output.stdout);
    assert!(stderr.contains("hôte"), "{stderr}");
    assert!(stderr.contains("joker"), "{stderr}");
    assert!(!stdout.contains("Host *"), "{stdout}");
    assert!(stdout.is_empty(), "{stdout}");
}

#[test]
fn ssh_config_exclut_une_cle_en_corbeille() {
    let path = coffre_avec_cle_ssh_complet(
        "serveur de test",
        serde_json::json!([]),
        "SHA256:empreinte-de-test",
        serde_json::json!("2026-11-08T00:00:00.000Z"),
    );
    let output = run_with_password(&[
        path.as_str(),
        "--password-stdin",
        "ssh-config",
        "--agent",
        "/tmp/coffre-agent.sock",
    ]);
    let _ = std::fs::remove_file(&path);
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    let stdout = String::from_utf8_lossy(&output.stdout);
    assert!(!stdout.contains("Host "), "{stdout}");
    assert!(!stdout.contains("IdentityAgent"), "{stdout}");
    assert!(stdout.is_empty(), "{stdout}");
}

#[test]
fn ssh_config_refuse_un_utilisateur_invalide() {
    let path = coffre_avec_cle_ssh(
        "serveur de test",
        serde_json::json!([champ_personnalise("user", "-alice")]),
    );
    let output = run_with_password(&[
        path.as_str(),
        "--password-stdin",
        "ssh-config",
        "--agent",
        "/tmp/coffre-agent.sock",
    ]);
    let _ = std::fs::remove_file(&path);
    assert!(!output.status.success());
    let stderr = String::from_utf8_lossy(&output.stderr);
    let stdout = String::from_utf8_lossy(&output.stdout);
    assert!(stderr.contains("utilisateur"), "{stderr}");
    assert!(stdout.is_empty(), "{stdout}");
}

#[test]
fn ssh_config_refuse_un_port_zero() {
    let path = coffre_avec_cle_ssh(
        "serveur de test",
        serde_json::json!([champ_personnalise("port", "0")]),
    );
    let output = run_with_password(&[
        path.as_str(),
        "--password-stdin",
        "ssh-config",
        "--agent",
        "/tmp/coffre-agent.sock",
    ]);
    let _ = std::fs::remove_file(&path);
    assert!(!output.status.success());
    let stderr = String::from_utf8_lossy(&output.stderr);
    let stdout = String::from_utf8_lossy(&output.stdout);
    assert!(stderr.contains("port"), "{stderr}");
    assert!(stdout.is_empty(), "{stdout}");
}

#[test]
fn ssh_config_refuse_un_port_invalide() {
    let path = coffre_avec_cle_ssh(
        "serveur de test",
        serde_json::json!([champ_personnalise("port", "abc")]),
    );
    let output = run_with_password(&[
        path.as_str(),
        "--password-stdin",
        "ssh-config",
        "--agent",
        "/tmp/coffre-agent.sock",
    ]);
    let _ = std::fs::remove_file(&path);
    assert!(!output.status.success());
    let stderr = String::from_utf8_lossy(&output.stderr);
    let stdout = String::from_utf8_lossy(&output.stdout);
    assert!(stderr.contains("port"), "{stderr}");
    assert!(stdout.is_empty(), "{stdout}");
}

#[test]
fn ssh_config_refuse_une_empreinte_avec_caractere_de_controle() {
    let path = coffre_avec_cle_ssh_complet(
        "serveur de test",
        serde_json::json!([]),
        "SHA256:empreinte\nHost *",
        serde_json::Value::Null,
    );
    let output = run_with_password(&[
        path.as_str(),
        "--password-stdin",
        "ssh-config",
        "--agent",
        "/tmp/coffre-agent.sock",
    ]);
    let _ = std::fs::remove_file(&path);
    assert!(!output.status.success());
    let stderr = String::from_utf8_lossy(&output.stderr);
    let stdout = String::from_utf8_lossy(&output.stdout);
    assert!(stderr.contains("empreinte"), "{stderr}");
    assert!(!stdout.contains("Host *"), "{stdout}");
    assert!(stdout.is_empty(), "{stdout}");
}

#[test]
fn ssh_config_refuse_un_hote_personnalise_invalide() {
    let path = coffre_avec_cle_ssh(
        "serveur de test",
        serde_json::json!([champ_personnalise("host", "mauvais!hote")]),
    );
    let output = run_with_password(&[
        path.as_str(),
        "--password-stdin",
        "ssh-config",
        "--agent",
        "/tmp/coffre-agent.sock",
    ]);
    let _ = std::fs::remove_file(&path);
    assert!(!output.status.success());
    let stderr = String::from_utf8_lossy(&output.stderr);
    let stdout = String::from_utf8_lossy(&output.stdout);
    assert!(stderr.contains("hôte"), "{stderr}");
    assert!(stdout.is_empty(), "{stdout}");
}
fn lance_scan(arguments: &[&str]) -> std::process::Output {
    Command::new(env!("CARGO_BIN_EXE_coffre-cli"))
        .arg("scan")
        .args(arguments)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()
        .expect("lancement de scan")
}

#[test]
fn scan_propre_renvoie_zero() {
    let dossier = std::env::temp_dir().join(format!(
        "coffre-scan-propre-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    std::fs::create_dir_all(&dossier).unwrap();
    std::fs::write(
        dossier.join("propre.env"),
        "URL=https://example.com\nREF=${MA_CLE}\nVALEUR=coffre://*/GitHub/password\n",
    )
    .unwrap();
    let sortie = lance_scan(&[dossier.to_str().unwrap()]);
    let _ = std::fs::remove_dir_all(&dossier);
    assert_eq!(
        sortie.status.code(),
        Some(0),
        "{}",
        String::from_utf8_lossy(&sortie.stderr)
    );
    assert!(String::from_utf8_lossy(&sortie.stdout).is_empty());
}

#[test]
fn scan_trouvailles_renvoie_un_et_masque_le_secret() {
    let dossier = std::env::temp_dir().join(format!(
        "coffre-scan-sale-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    std::fs::create_dir_all(&dossier).unwrap();
    const SECRET: &str = "AKIAZ9Y8X7W6V5U4T3S2";
    std::fs::write(
        dossier.join("sale.env"),
        format!("aws = {SECRET}\nDB_PASSWORD=FauxMotDePasse42!\n"),
    )
    .unwrap();
    let sortie = lance_scan(&[dossier.to_str().unwrap()]);
    let _ = std::fs::remove_dir_all(&dossier);
    assert_eq!(
        sortie.status.code(),
        Some(1),
        "{}",
        String::from_utf8_lossy(&sortie.stderr)
    );
    let stdout = String::from_utf8_lossy(&sortie.stdout).to_string();
    assert!(stdout.contains("cle-aws"), "{stdout}");
    assert!(stdout.contains("AKIA… (20 caractères)"), "{stdout}");
    assert!(!stdout.contains(SECRET), "{stdout}");
    assert!(!String::from_utf8_lossy(&sortie.stderr).contains(SECRET));
    assert!(!stdout.contains("FauxMotDePasse42!"), "{stdout}");
}

#[test]
fn scan_chemin_absent_renvoie_deux() {
    let sortie = lance_scan(&["/chemin/inexistant/coffre-scan-q11"]);
    assert_eq!(sortie.status.code(), Some(2));
}

#[test]
fn scan_aide_documente_les_codes_de_sortie() {
    let sortie = lance_scan(&["--help"]);
    assert_eq!(sortie.status.code(), Some(0));
    let stdout = String::from_utf8_lossy(&sortie.stdout);
    assert!(stdout.contains("Codes de sortie"), "{stdout}");
    assert!(stdout.contains("--import"), "{stdout}");
}

#[test]
fn scan_import_sans_coffre_refuse() {
    let sortie = lance_scan(&[".", "--import"]);
    assert_eq!(sortie.status.code(), Some(2));
    assert!(String::from_utf8_lossy(&sortie.stderr).contains("--vault"));
}

#[cfg(unix)]
#[test]
fn scan_gitignore_symlink_externe_secret_signale() {
    let dossier = std::env::temp_dir().join(format!(
        "coffre-scan-gitignore-lien-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    let dehors = std::env::temp_dir().join(format!(
        "coffre-scan-gitignore-cible-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    std::fs::create_dir_all(&dossier).unwrap();
    std::fs::create_dir_all(&dehors).unwrap();
    std::fs::write(dehors.join("cible-ignore"), "*\n").unwrap();
    std::os::unix::fs::symlink(dehors.join("cible-ignore"), dossier.join(".gitignore")).unwrap();
    std::fs::write(
        dossier.join("secret.env"),
        "DB_PASSWORD=FauxMotDePasse42!\n",
    )
    .unwrap();
    let sortie = lance_scan(&[dossier.to_str().unwrap()]);
    let _ = std::fs::remove_dir_all(&dossier);
    let _ = std::fs::remove_dir_all(&dehors);
    // Le motif "*" du .gitignore externe ne doit pas être appliqué :
    // le secret présent est signalé (code 1) et le .gitignore non conforme
    // est compté dans le bilan.
    assert_eq!(
        sortie.status.code(),
        Some(1),
        "{}",
        String::from_utf8_lossy(&sortie.stderr)
    );
    let stdout = String::from_utf8_lossy(&sortie.stdout).to_string();
    let stderr = String::from_utf8_lossy(&sortie.stderr).to_string();
    assert!(stdout.contains("secret.env"), "{stdout}");
    assert!(stdout.contains("secret-en-dur"), "{stdout}");
    assert!(!stdout.contains("FauxMotDePasse42!"), "{stdout}");
    assert!(stderr.contains("ignoré"), "{stderr}");
}

#[test]
fn scan_url_mot_de_passe_court_ne_revele_pas_le_secret() {
    let dossier = std::env::temp_dir().join(format!(
        "coffre-scan-url-court-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    std::fs::create_dir_all(&dossier).unwrap();
    std::fs::write(
        dossier.join("url.txt"),
        "postgres://app:abc@db.invalid:5432/app\n",
    )
    .unwrap();
    let sortie = lance_scan(&[dossier.to_str().unwrap()]);
    let _ = std::fs::remove_dir_all(&dossier);
    assert_eq!(
        sortie.status.code(),
        Some(1),
        "{}",
        String::from_utf8_lossy(&sortie.stderr)
    );
    let stdout = String::from_utf8_lossy(&sortie.stdout).to_string();
    assert!(stdout.contains("url-avec-mot-de-passe"), "{stdout}");
    assert!(stdout.contains("(3 caractères)"), "{stdout}");
    // Un préfixe de quatre caractères serait le secret entier (3 caractères).
    assert!(!stdout.contains("abc…"), "{stdout}");
    assert!(!stdout.contains(": abc"), "{stdout}");
    assert!(!stdout.contains("app:abc"), "{stdout}");
}

#[test]
fn scan_fichier_trop_gros_signale_dans_le_bilan() {
    let dossier = std::env::temp_dir().join(format!(
        "coffre-scan-gros-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    std::fs::create_dir_all(&dossier).unwrap();
    let mut gros = "a".repeat(1_048_577);
    gros.push_str("\naws = AKIAZ9Y8X7W6V5U4T3S2\n");
    std::fs::write(dossier.join("gros.txt"), gros).unwrap();
    let sortie = lance_scan(&[dossier.to_str().unwrap()]);
    let _ = std::fs::remove_dir_all(&dossier);
    // Le fichier trop gros n’est pas analysé : le bilan le dit explicitement
    // (« ignoré ») au lieu de prétendre un scan complet et propre. Le code
    // reste 0 (aucun secret dans les fichiers analysés), jamais 2 pour cette
    // lecture périphérique.
    assert_eq!(
        sortie.status.code(),
        Some(0),
        "{}",
        String::from_utf8_lossy(&sortie.stderr)
    );
    assert!(String::from_utf8_lossy(&sortie.stdout).is_empty());
    let stderr = String::from_utf8_lossy(&sortie.stderr).to_string();
    assert!(stderr.contains("aucun secret"), "{stderr}");
    assert!(stderr.contains("ignoré"), "{stderr}");
}

// ---------------------------------------------------------------------------
// X01 : `coffre scan --import`
// ---------------------------------------------------------------------------

const SECRET_SCAN_IMPORT: &str = "FauxMotDePasse42!";

fn dossier_temp_scan_import(etiquette: &str) -> std::path::PathBuf {
    let dossier = std::env::temp_dir().join(format!(
        "coffre-scan-import-{etiquette}-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    std::fs::create_dir_all(&dossier).unwrap();
    dossier
}

fn copie_coffre_temp(etiquette: &str) -> std::path::PathBuf {
    let destination = std::env::temp_dir().join(format!(
        "coffre-scan-import-{etiquette}-{}-{}.coffre.json",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    std::fs::copy(fixture(), &destination).unwrap();
    destination
}

/// Lance `scan --import --vault <coffre> --password-stdin <chemin>` en lui
/// donnant sur stdin la ligne du mot de passe maître puis la réponse de
/// confirmation (vide = fin de flux immédiate après le mot de passe).
fn lance_scan_import(
    coffre: &std::path::Path,
    chemin: &std::path::Path,
    confirmation: &str,
) -> std::process::Output {
    let mut child = Command::new(env!("CARGO_BIN_EXE_coffre-cli"))
        .args([
            "scan",
            "--import",
            "--vault",
            coffre.to_str().unwrap(),
            "--password-stdin",
            chemin.to_str().unwrap(),
        ])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .expect("lancement de scan --import");
    child
        .stdin
        .as_mut()
        .expect("stdin")
        .write_all(format!("{PASSWORD}\n{confirmation}\n").as_bytes())
        .expect("stdin");
    child.wait_with_output().expect("sortie")
}

fn assert_sans_secret_import(sortie: &std::process::Output) {
    let stdout = String::from_utf8_lossy(&sortie.stdout);
    let stderr = String::from_utf8_lossy(&sortie.stderr);
    assert!(
        !stdout.contains(SECRET_SCAN_IMPORT),
        "secret complet sur stdout : {stdout}"
    );
    assert!(
        !stderr.contains(SECRET_SCAN_IMPORT),
        "secret complet sur stderr : {stderr}"
    );
}

#[cfg(unix)]
#[test]
fn scan_import_confirme_puis_run_redonne_la_valeur() {
    let dossier = dossier_temp_scan_import("confirme");
    let fichier = dossier.join("service.env");
    // La deuxième ligne est un commentaire : préservée dans le fichier, elle
    // est ignorée par `coffre run --env-file` (qui n’accepte que des
    // références coffre:// sur les lignes actives).
    let contenu_initial = format!("DB_PASSWORD={SECRET_SCAN_IMPORT}\n# AUTRE=rien\n");
    std::fs::write(&fichier, &contenu_initial).unwrap();
    let coffre = copie_coffre_temp("confirme");

    let sortie = lance_scan_import(&coffre, &fichier, "oui");
    assert_sans_secret_import(&sortie);
    assert_eq!(
        sortie.status.code(),
        Some(0),
        "stdout={} stderr={}",
        String::from_utf8_lossy(&sortie.stdout),
        String::from_utf8_lossy(&sortie.stderr)
    );

    // Le fichier d’origine contient la référence, plus le secret en clair.
    let contenu = std::fs::read_to_string(&fichier).unwrap();
    assert!(contenu.contains("coffre://"), "{contenu}");
    assert!(!contenu.contains(SECRET_SCAN_IMPORT), "{contenu}");
    assert!(contenu.contains("# AUTRE=rien"), "{contenu}");

    // Une copie de l’original existe, intacte, à côté du fichier.
    let copie = dossier
        .read_dir()
        .unwrap()
        .filter_map(Result::ok)
        .map(|entree| entree.path())
        .find(|chemin| {
            chemin
                .file_name()
                .and_then(|nom| nom.to_str())
                .is_some_and(|nom| nom.starts_with("service.env.bak-coffre-scan"))
        })
        .expect("copie de l’original");
    assert_eq!(std::fs::read_to_string(&copie).unwrap(), contenu_initial);

    // L’élément importé est dans le coffre…
    let liste = run_with_password(&[coffre.to_str().unwrap(), "--password-stdin", "list"]);
    assert!(
        liste.status.success(),
        "{}",
        String::from_utf8_lossy(&liste.stderr)
    );
    assert!(
        String::from_utf8_lossy(&liste.stdout).contains("scan-import"),
        "{}",
        String::from_utf8_lossy(&liste.stdout)
    );

    // …et `coffre run` redonne la valeur exacte à partir du fichier remplacé.
    let relance = run_with_password(&[
        coffre.to_str().unwrap(),
        "--password-stdin",
        "run",
        "--env-file",
        fichier.to_str().unwrap(),
        "--",
        "/bin/sh",
        "-c",
        "printf %s \"$DB_PASSWORD\"",
    ]);
    assert!(
        relance.status.success(),
        "{}",
        String::from_utf8_lossy(&relance.stderr)
    );
    assert_eq!(String::from_utf8_lossy(&relance.stdout), SECRET_SCAN_IMPORT);

    let _ = std::fs::remove_dir_all(&dossier);
    let _ = std::fs::remove_file(&coffre);
}

#[test]
fn scan_import_refuse_ne_touche_rien() {
    let dossier = dossier_temp_scan_import("refuse");
    let fichier = dossier.join("service.env");
    let contenu_initial = format!("DB_PASSWORD={SECRET_SCAN_IMPORT}\n");
    std::fs::write(&fichier, &contenu_initial).unwrap();
    let coffre = copie_coffre_temp("refuse");
    let coffre_avant = std::fs::read(&coffre).unwrap();

    let sortie = lance_scan_import(&coffre, &fichier, "non");
    assert_sans_secret_import(&sortie);
    assert_eq!(sortie.status.code(), Some(1));

    assert_eq!(std::fs::read_to_string(&fichier).unwrap(), contenu_initial);
    assert_eq!(std::fs::read(&coffre).unwrap(), coffre_avant);
    // Aucune copie n’est laissée en refus : seul le fichier source existe.
    let entrees: Vec<_> = dossier.read_dir().unwrap().filter_map(Result::ok).collect();
    assert_eq!(entrees.len(), 1);

    let _ = std::fs::remove_dir_all(&dossier);
    let _ = std::fs::remove_file(&coffre);
}

#[test]
fn scan_import_sans_coffre_est_refuse() {
    let dossier = dossier_temp_scan_import("sans-coffre");
    let fichier = dossier.join("service.env");
    let contenu_initial = format!("DB_PASSWORD={SECRET_SCAN_IMPORT}\n");
    std::fs::write(&fichier, &contenu_initial).unwrap();

    let sortie = lance_scan(&["--import", "--password-stdin", fichier.to_str().unwrap()]);
    assert_sans_secret_import(&sortie);
    assert_eq!(sortie.status.code(), Some(2));
    assert_eq!(std::fs::read_to_string(&fichier).unwrap(), contenu_initial);

    let _ = std::fs::remove_dir_all(&dossier);
}
