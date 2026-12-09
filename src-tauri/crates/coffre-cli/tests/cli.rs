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
fn scan_import_est_refuse_en_lecture_seule() {
    let sortie = lance_scan(&[".", "--import"]);
    assert_eq!(sortie.status.code(), Some(2));
    assert!(String::from_utf8_lossy(&sortie.stderr).contains("pas pris en charge"));
}
