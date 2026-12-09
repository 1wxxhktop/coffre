//! `coffre scan` : détection de secrets en clair dans des fichiers.
//!
//! Parcours **en lecture seule** du système de fichiers : aucun coffre n’est
//! ouvert, rien n’est écrit (ni dans les fichiers sources, ni ailleurs), et
//! aucun secret complet n’est affiché. Pour un secret de plus de huit
//! caractères, seuls ses quatre premiers caractères et sa longueur sont
//! rapportés ; pour un secret de huit caractères ou moins, aucun préfixe
//! n’est affiché, seule la longueur. L’import dans le coffre
//! (`--import`, remplacement par une référence `coffre://`) n’est **pas**
//! pris en charge : il est reporté.
//!
//! Les fichiers ignorés pendant le parcours (trop volumineux, illisibles,
//! `.gitignore` non conforme) sont comptés dans le bilan du rapport ; ils ne
//! modifient pas le code de sortie.
//!
//! Codes de sortie : `0` aucun secret détecté dans les fichiers analysés,
//! `1` secret(s) détecté(s), `2` erreur (usage ou racine inaccessible).

use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

/// Nombre maximal de fichiers analysés pendant un parcours.
const MAX_FICHIERS: usize = 10_000;
/// Taille maximale d’un fichier analysé (1 Mio).
const MAX_TAILLE_FICHIER: u64 = 1_048_576;
/// Longueur maximale d’un secret pour lequel aucun préfixe n’est affiché :
/// en dessous ou à ce seuil, seuls la longueur est rapportée, car un préfixe
/// de quatre caractères révélerait tout ou partie importante du secret.
const SEUIL_PREFIXE_SECRET: usize = 8;
/// Profondeur maximale du parcours.
const MAX_PROFONDEUR: usize = 32;
/// Longueur minimale d’un candidat pour le détecteur d’entropie.
const ENTROPIE_MIN_LONGUEUR: usize = 24;
/// Entropie de Shannon minimale (bits/caractère) pour le détecteur d’entropie.
const ENTROPIE_MIN: f64 = 4.2;

const AIDE: &str = "\
coffre scan <chemin>

Analyse en lecture seule les fichiers d’un dossier (ou d’un fichier unique)
et signale les secrets en clair détectés : clés privées PEM, clés AWS,
jetons GitHub/Stripe/Slack, clés `sk-…`, JWT, URL avec mot de passe,
affectations sensibles et chaînes à haute entropie.

Le parcours respecte `.gitignore` (motifs simples), ignore `.git`,
`node_modules` et `target`, ne suit pas les liens symboliques sortant de
l’arbre analysé, et s’arrête aux plafonds de fichiers (10000) et de taille
(1 Mio par fichier). Un `.gitignore` n’est lu que s’il s’agit d’un fichier
régulier de 1 Mio au plus dont le chemin canonique reste dans l’arbre
analysé ; tout autre `.gitignore` (lien sortant de l’arbre, FIFO, dossier,
trop gros…) est ignoré comme motif et compté dans le bilan.

Aucun secret n’est affiché en entier : pour un secret de plus de 8 caractères,
seuls les quatre premiers caractères et la longueur sont rapportés ; pour un
secret de 8 caractères ou moins, aucun préfixe n’est affiché, seule la
longueur est rapportée. Aucun fichier n’est modifié ; l’import dans un
coffre (`--import`) n’est pas pris en charge.

Les fichiers ignorés pendant le parcours (trop volumineux, illisibles,
`.gitignore` non conforme, dossier illisible) sont comptés dans le bilan
(« fichier(s) ignoré(s) ») sans modifier le code de sortie : le code 0
signifie qu’aucun secret n’a été détecté dans les fichiers effectivement
analysés.

Codes de sortie :
  0  aucun secret détecté dans les fichiers analysés
  1  au moins un secret détecté
  2  erreur (usage ou racine inaccessible)
";

/// Un secret détecté, déjà masqué (préfixe éventuel + longueur, jamais la valeur).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Finding {
    /// Chemin relatif à la racine analysée.
    pub chemin: PathBuf,
    /// Numéro de ligne (1-based).
    pub ligne: usize,
    /// Type de secret détecté.
    pub kind: &'static str,
    /// Quatre premiers caractères du secret si sa longueur dépasse
    /// [SEUIL_PREFIXE_SECRET] ; chaîne vide sinon (aucun préfixe affiché).
    pub prefixe: String,
    /// Longueur du secret, en caractères.
    pub longueur: usize,
}

impl Finding {
    /// Ligne de rapport `chemin:ligne: type: prefixe… (N caractères)`, ou
    /// `chemin:ligne: type: (N caractères)` si aucun préfixe n’est affiché
    /// (secret court, longueur ≤ [SEUIL_PREFIXE_SECRET]).
    pub fn ligne_rapport(&self) -> String {
        if self.prefixe.is_empty() {
            format!(
                "{}:{}: {}: ({} caractères)",
                self.chemin.display(),
                self.ligne,
                self.kind,
                self.longueur
            )
        } else {
            format!(
                "{}:{}: {}: {}… ({} caractères)",
                self.chemin.display(),
                self.ligne,
                self.kind,
                self.prefixe,
                self.longueur
            )
        }
    }
}

/// Résultat d’une analyse.
#[derive(Debug, Default)]
pub struct Rapport {
    pub trouvailles: Vec<Finding>,
    /// Nombre de fichiers effectivement analysés.
    pub fichiers: usize,
    /// Nombre de fichiers ignorés pendant le parcours (trop volumineux,
    /// illisibles, `.gitignore` non conforme, dossier illisible). Ils sont
    /// comptés dans le bilan sans modifier le code de sortie.
    pub fichiers_ignores: usize,
    /// Le plafond de fichiers a-t-il interrompu le parcours ?
    pub plafond_atteint: bool,
}

// ---------------------------------------------------------------------------
// Détection sur une ligne
// ---------------------------------------------------------------------------

fn trouve(haystack: &[u8], needle: &[u8], from: usize) -> Option<usize> {
    if needle.is_empty() || haystack.len() < needle.len() || from > haystack.len() - needle.len() {
        return None;
    }
    haystack[from..]
        .windows(needle.len())
        .position(|window| window == needle)
        .map(|index| index + from)
}

fn est_alnum(byte: u8) -> bool {
    byte.is_ascii_alphanumeric()
}

fn est_maj_alnum(byte: u8) -> bool {
    byte.is_ascii_uppercase() || byte.is_ascii_digit()
}

fn est_alnum_tiret(byte: u8) -> bool {
    byte.is_ascii_alphanumeric() || byte == b'-'
}

fn est_alnum_tiret_bas(byte: u8) -> bool {
    byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_'
}

fn est_alnum_bas(byte: u8) -> bool {
    byte.is_ascii_alphanumeric() || byte == b'_'
}

type Occurrence = (usize, usize, &'static str);

fn scan_prefixe(
    bytes: &[u8],
    prefixe: &str,
    charset: fn(u8) -> bool,
    min_corps: usize,
    corps_exact: Option<usize>,
    kind: &'static str,
    occurrences: &mut Vec<Occurrence>,
) {
    let needle = prefixe.as_bytes();
    let mut from = 0usize;
    while let Some(start) = trouve(bytes, needle, from) {
        let avant_ok =
            start == 0 || !(bytes[start - 1].is_ascii_alphanumeric() || bytes[start - 1] == b'_');
        if avant_ok {
            let debut_corps = start + needle.len();
            let mut end = debut_corps;
            while end < bytes.len() && charset(bytes[end]) {
                end += 1;
            }
            let longueur = end - debut_corps;
            let longueur_ok = match corps_exact {
                Some(exact) => longueur == exact,
                None => longueur >= min_corps,
            };
            if longueur_ok {
                occurrences.push((start, end, kind));
            }
            from = end.max(start + needle.len());
        } else {
            from = start + needle.len();
        }
    }
}

fn scan_jwt(bytes: &[u8], occurrences: &mut Vec<Occurrence>) {
    let mut from = 0usize;
    while let Some(start) = trouve(bytes, b"eyJ", from) {
        let mut segments = Vec::new();
        let mut pos = start;
        let mut valide = true;
        for segment_index in 0..3 {
            let seg_start = pos;
            while pos < bytes.len() && est_alnum_tiret_bas(bytes[pos]) {
                pos += 1;
            }
            segments.push(pos - seg_start);
            if segment_index < 2 {
                if pos < bytes.len() && bytes[pos] == b'.' {
                    pos += 1;
                } else {
                    valide = false;
                    break;
                }
            }
        }
        if valide && segments.iter().all(|longueur| *longueur >= 8) {
            occurrences.push((start, pos, "jwt"));
            from = pos;
        } else {
            from = start + 3;
        }
    }
}

fn scan_urls_avec_mot_de_passe(bytes: &[u8], ligne: &str, occurrences: &mut Vec<Occurrence>) {
    let mut from = 0usize;
    while let Some(sep) = trouve(bytes, b"://", from) {
        let autorite_debut = sep + 3;
        let mut autorite_fin = bytes.len();
        let mut index = autorite_debut;
        while index < bytes.len() {
            if matches!(
                bytes[index],
                b'/' | b'?' | b'#' | b'"' | b'\'' | b' ' | b'\t' | b'<' | b'>' | b')' | b']' | b','
            ) {
                autorite_fin = index;
                break;
            }
            index += 1;
        }
        let autorite = &ligne[autorite_debut..autorite_fin];
        if let Some(arobase) = autorite.rfind('@') {
            let userinfo = &autorite[..arobase];
            if let Some(colon) = userinfo.find(':') {
                let mot_de_passe = &userinfo[colon + 1..];
                if mot_de_passe.chars().count() >= 3 {
                    let debut = autorite_debut + colon + 1;
                    occurrences.push((debut, debut + mot_de_passe.len(), "url-avec-mot-de-passe"));
                }
            }
        }
        from = autorite_fin.max(sep + 3);
    }
}

fn cle_sensible(cle: &str) -> bool {
    let minuscules = cle.to_lowercase();
    [
        "password",
        "passwd",
        "pwd",
        "secret",
        "token",
        "api_key",
        "apikey",
        "api-key",
        "access_key",
        "access-key",
        "private_key",
        "private-key",
        "credential",
        "encryption_key",
        "signing_key",
        "session_key",
        "master_key",
    ]
    .iter()
    .any(|motif| minuscules.contains(motif))
}

fn valeur_plausible(valeur: &str) -> bool {
    let nombre = valeur.chars().count();
    if nombre < 8 {
        return false;
    }
    if valeur.contains("://") {
        return false;
    }
    let minuscules = valeur.to_lowercase();
    if minuscules.starts_with("${")
        || valeur.starts_with('$')
        || minuscules.starts_with("coffre://")
        || minuscules.contains("process.env")
        || minuscules.contains("os.environ")
        || minuscules.contains("os.getenv")
        || minuscules.starts_with("{{")
        || valeur.starts_with('<')
    {
        return false;
    }
    if [
        "changeme",
        "change-me",
        "change_me",
        "dummy",
        "placeholder",
        "your-password",
        "your_password",
        "motdepasse",
        "password",
        "secret",
        "letmein",
        "xxxxxx",
        "********",
        "null",
        "none",
        "undefined",
        "true",
        "false",
    ]
    .contains(&minuscules.as_str())
    {
        return false;
    }
    if [
        "your_", "your-", "insert-", "insert_", "replace-", "replace_", "change-", "change_",
        "example",
    ]
    .iter()
    .any(|prefixe| minuscules.starts_with(prefixe))
    {
        return false;
    }
    if valeur.chars().all(|c| c == '0') || valeur.chars().all(|c| c.is_ascii_digit()) {
        return false;
    }
    let premier = valeur.chars().next().unwrap_or(' ');
    if valeur.chars().all(|c| c == premier) {
        return false;
    }
    if ["abcdefgh", "12345678", "87654321", "hgfedcba"]
        .iter()
        .any(|seq| minuscules.contains(seq))
    {
        return false;
    }
    true
}

/// Détecte les affectations sensibles (`KEY=valeur`, `"cle": "valeur"`,
/// `cle: valeur`) dont la valeur ne ressemble pas à une référence ou à un
/// placeholder.
fn scan_affectations(bytes: &[u8], ligne: &str, occurrences: &mut Vec<Occurrence>) {
    let mut index = 0usize;
    while index < bytes.len() {
        let mut pos = index;
        if bytes[pos] == b'"' {
            pos += 1;
        }
        if pos < bytes.len() && (bytes[pos].is_ascii_alphabetic() || bytes[pos] == b'_') {
            let cle_debut = pos;
            while pos < bytes.len()
                && (bytes[pos].is_ascii_alphanumeric() || bytes[pos] == b'_' || bytes[pos] == b'-')
            {
                pos += 1;
            }
            let cle = &ligne[cle_debut..pos];
            let mut separateur = pos;
            while separateur < bytes.len()
                && (bytes[separateur] == b' ' || bytes[separateur] == b'\t')
            {
                separateur += 1;
            }
            if separateur < bytes.len() && bytes[separateur] == b'"' {
                separateur += 1;
                while separateur < bytes.len()
                    && (bytes[separateur] == b' ' || bytes[separateur] == b'\t')
                {
                    separateur += 1;
                }
            }
            if separateur < bytes.len() && (bytes[separateur] == b'=' || bytes[separateur] == b':')
            {
                let est_url = bytes[separateur] == b':'
                    && separateur + 2 < bytes.len()
                    && &bytes[separateur + 1..separateur + 3] == b"//";
                if !est_url {
                    let mut valeur_debut = separateur + 1;
                    while valeur_debut < bytes.len()
                        && (bytes[valeur_debut] == b' ' || bytes[valeur_debut] == b'\t')
                    {
                        valeur_debut += 1;
                    }
                    if valeur_debut < bytes.len() {
                        let (debut_valeur, fin_valeur) =
                            if bytes[valeur_debut] == b'"' || bytes[valeur_debut] == b'\'' {
                                let guillemet = bytes[valeur_debut];
                                let debut = valeur_debut + 1;
                                let mut fin = debut;
                                while fin < bytes.len() && bytes[fin] != guillemet {
                                    fin += 1;
                                }
                                (debut, fin)
                            } else {
                                let mut fin = valeur_debut;
                                while fin < bytes.len()
                                    && !matches!(
                                        bytes[fin],
                                        b' ' | b'\t' | b',' | b';' | b'}' | b']' | b')'
                                    )
                                {
                                    fin += 1;
                                }
                                (valeur_debut, fin)
                            };
                        let valeur = &ligne[debut_valeur..fin_valeur];
                        if cle_sensible(cle) && valeur_plausible(valeur) {
                            occurrences.push((debut_valeur, fin_valeur, "secret-en-dur"));
                        }
                        index = fin_valeur.max(cle_debut + 1);
                        continue;
                    }
                }
            }
        }
        index += 1;
    }
}

fn entropie_shannon(unites: &[u8]) -> f64 {
    if unites.is_empty() {
        return 0.0;
    }
    let mut comptes = [0usize; 256];
    for byte in unites {
        comptes[*byte as usize] += 1;
    }
    let total = unites.len() as f64;
    comptes
        .iter()
        .filter(|compte| **compte > 0)
        .map(|compte| {
            let probabilite = *compte as f64 / total;
            -probabilite * probabilite.log2()
        })
        .sum()
}

fn est_caractere_jeton(byte: u8) -> bool {
    byte.is_ascii_alphanumeric() || matches!(byte, b'+' | b'/' | b'=' | b'_' | b'-')
}

fn scan_entropie(bytes: &[u8], occurrences: &mut Vec<Occurrence>) {
    let mut index = 0usize;
    while index < bytes.len() {
        if !est_caractere_jeton(bytes[index]) {
            index += 1;
            continue;
        }
        let debut = index;
        while index < bytes.len() && est_caractere_jeton(bytes[index]) {
            index += 1;
        }
        let fin = index;
        if fin - debut < ENTROPIE_MIN_LONGUEUR {
            continue;
        }
        let candidat = &bytes[debut..fin];
        let classes = usize::from(candidat.iter().any(|b| b.is_ascii_uppercase()))
            + usize::from(candidat.iter().any(|b| b.is_ascii_lowercase()))
            + usize::from(candidat.iter().any(|b| b.is_ascii_digit()))
            + usize::from(candidat.iter().any(|b| !b.is_ascii_alphanumeric()));
        if classes >= 3 && entropie_shannon(candidat) >= ENTROPIE_MIN {
            occurrences.push((debut, fin, "entropie"));
        }
    }
}

/// Détecte les secrets d’une ligne. Si `entropie` est faux (fichier de
/// verrouillage), le détecteur d’entropie est sauté. Les occurrences qui se
/// chevauchent sont dédupliquées : les motifs connus gagnent.
fn detecte_ligne(ligne: &str, entropie: bool) -> Vec<Occurrence> {
    let bytes = ligne.as_bytes();
    let mut occurrences: Vec<Occurrence> = Vec::new();

    // En-tête PEM : `-----BEGIN <type> PRIVATE KEY-----` sur une même ligne.
    // L’espace après BEGIN évite de signaler les littéraux du détecteur lui-même.
    if let Some(debut) = ligne.find("-----BEGIN ")
        && let Some(rel) = ligne[debut..].find("PRIVATE KEY-----")
    {
        let fin = debut + rel + "PRIVATE KEY-----".len();
        occurrences.push((debut, fin, "cle-privee-pem"));
    }

    for prefixe in ["AKIA", "ASIA"] {
        scan_prefixe(
            bytes,
            prefixe,
            est_maj_alnum,
            16,
            Some(16),
            "cle-aws",
            &mut occurrences,
        );
    }
    for prefixe in ["ghp_", "gho_", "ghu_", "ghs_", "ghr_"] {
        scan_prefixe(
            bytes,
            prefixe,
            est_alnum,
            36,
            None,
            "jeton-github",
            &mut occurrences,
        );
    }
    scan_prefixe(
        bytes,
        "github_pat_",
        est_alnum_bas,
        22,
        None,
        "jeton-github",
        &mut occurrences,
    );
    for prefixe in ["sk_live_", "rk_live_", "sk_test_", "rk_test_"] {
        scan_prefixe(
            bytes,
            prefixe,
            est_alnum,
            16,
            None,
            "jeton-stripe",
            &mut occurrences,
        );
    }
    for prefixe in ["xoxb-", "xoxp-", "xoxa-", "xoxr-", "xoxs-"] {
        scan_prefixe(
            bytes,
            prefixe,
            est_alnum_tiret,
            10,
            None,
            "jeton-slack",
            &mut occurrences,
        );
    }
    scan_prefixe(
        bytes,
        "sk-",
        est_alnum_tiret_bas,
        20,
        None,
        "cle-api-sk",
        &mut occurrences,
    );
    scan_jwt(bytes, &mut occurrences);
    scan_urls_avec_mot_de_passe(bytes, ligne, &mut occurrences);
    scan_affectations(bytes, ligne, &mut occurrences);
    if entropie {
        scan_entropie(bytes, &mut occurrences);
    }

    // Déduplication : les occurrences sont examinées dans l’ordre des
    // détecteurs (motifs connus d’abord, entropie en dernier) ; une
    // occurrence qui en chevauche une déjà gardée est écartée.
    let mut gardees: Vec<Occurrence> = Vec::new();
    for occurrence in occurrences {
        let (debut, fin, _) = occurrence;
        if gardees.iter().any(|(d, f, _)| debut < *f && *d < fin) {
            continue;
        }
        gardees.push(occurrence);
    }
    gardees.sort_by_key(|(debut, _, _)| *debut);
    gardees
}

// ---------------------------------------------------------------------------
// .gitignore (motifs simples)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone)]
struct MotifIgnore {
    /// Dossier (relatif à la racine) où le motif a été lu.
    base: PathBuf,
    motif: String,
    negatif: bool,
    dossier_seul: bool,
}

fn parse_gitignore(contenu: &str, base: &Path) -> Vec<MotifIgnore> {
    let mut motifs = Vec::new();
    for ligne_brute in contenu.lines() {
        let ligne = ligne_brute.trim_end_matches('\r').trim();
        if ligne.is_empty() || ligne.starts_with('#') {
            continue;
        }
        let (negatif, reste) = match ligne.strip_prefix('!') {
            Some(reste) => (true, reste),
            None => (false, ligne),
        };
        let (dossier_seul, motif) = match reste.strip_suffix('/') {
            Some(sans_barre) => (true, sans_barre),
            None => (false, reste),
        };
        let motif = motif.trim_start_matches('/');
        if motif.is_empty() {
            continue;
        }
        motifs.push(MotifIgnore {
            base: base.to_path_buf(),
            motif: motif.to_string(),
            negatif,
            dossier_seul,
        });
    }
    motifs
}

fn segment_correspond(motif: &[u8], texte: &[u8]) -> bool {
    fn aux(motif: &[u8], texte: &[u8]) -> bool {
        if motif.is_empty() {
            return texte.is_empty();
        }
        if motif[0] == b'*' {
            let mut suite = 0usize;
            loop {
                if aux(&motif[1..], &texte[suite..]) {
                    return true;
                }
                if suite >= texte.len() {
                    return false;
                }
                suite += 1;
            }
        }
        if texte.is_empty() {
            return false;
        }
        if motif[0] == b'?' || motif[0] == texte[0] {
            return aux(&motif[1..], &texte[1..]);
        }
        false
    }
    aux(motif, texte)
}

fn chemin_correspond(motif: &str, chemin: &str) -> bool {
    fn aux(motif: &[&str], chemin: &[&str]) -> bool {
        if motif.is_empty() {
            return chemin.is_empty();
        }
        if motif[0] == "**" {
            if aux(&motif[1..], chemin) {
                return true;
            }
            return !chemin.is_empty() && aux(motif, &chemin[1..]);
        }
        if chemin.is_empty() {
            return false;
        }
        if segment_correspond(motif[0].as_bytes(), chemin[0].as_bytes()) {
            return aux(&motif[1..], &chemin[1..]);
        }
        false
    }
    let segments_motif: Vec<&str> = motif.split('/').filter(|s| !s.is_empty()).collect();
    let segments_chemin: Vec<&str> = chemin.split('/').filter(|s| !s.is_empty()).collect();
    aux(&segments_motif, &segments_chemin)
}

fn est_ignore(relatif: &Path, est_dossier: bool, motifs: &[MotifIgnore]) -> bool {
    let mut ignore = false;
    for motif in motifs {
        let Ok(sous_chemin) = relatif.strip_prefix(&motif.base) else {
            continue;
        };
        if sous_chemin.as_os_str().is_empty() {
            continue;
        }
        let texte = sous_chemin.to_string_lossy().replace('\\', "/");
        let correspond = if motif.motif.contains('/') {
            // Correspondance sur le chemin complet ou sur un préfixe ancêtre.
            let mut correspond = chemin_correspond(&motif.motif, &texte);
            if !correspond {
                let segments: Vec<&str> = texte.split('/').collect();
                let mut prefixe = String::new();
                for (index, segment) in segments.iter().enumerate() {
                    if index > 0 {
                        prefixe.push('/');
                    }
                    prefixe.push_str(segment);
                    let est_dernier = index + 1 == segments.len();
                    if chemin_correspond(&motif.motif, &prefixe)
                        && !(motif.dossier_seul && est_dernier && !est_dossier)
                    {
                        correspond = true;
                        break;
                    }
                }
            }
            correspond
        } else {
            let segments: Vec<&str> = texte.split('/').collect();
            let mut correspond = false;
            for (index, segment) in segments.iter().enumerate() {
                let est_dernier = index + 1 == segments.len();
                if (!motif.dossier_seul || !est_dernier || est_dossier)
                    && segment_correspond(motif.motif.as_bytes(), segment.as_bytes())
                {
                    correspond = true;
                    break;
                }
            }
            correspond
        };
        if correspond {
            ignore = !motif.negatif;
        }
    }
    ignore
}

fn motif_integres() -> Vec<MotifIgnore> {
    [".git", "node_modules", "target"]
        .iter()
        .map(|motif| MotifIgnore {
            base: PathBuf::new(),
            motif: (*motif).to_string(),
            negatif: false,
            dossier_seul: true,
        })
        .collect()
}

// ---------------------------------------------------------------------------
// Parcours
// ---------------------------------------------------------------------------

const EXTENSIONS_BINAIRES: &[&str] = &[
    "png", "jpg", "jpeg", "gif", "webp", "ico", "pdf", "zip", "gz", "tar", "xz", "7z", "rar",
    "exe", "dll", "so", "dylib", "class", "jar", "war", "woff", "woff2", "ttf", "otf", "mp3",
    "mp4", "mov", "bin", "dat", "db", "sqlite", "wasm", "pyc",
];

const FICHIERS_VERROUILLAGE: &[&str] = &[
    "Cargo.lock",
    "package-lock.json",
    "yarn.lock",
    "bun.lockb",
    "pnpm-lock.yaml",
    "go.sum",
];

#[derive(Default)]
struct Etat {
    trouvailles: Vec<Finding>,
    fichiers: usize,
    fichiers_ignores: usize,
    plafond_atteint: bool,
    dossiers_visites: HashSet<PathBuf>,
    fichiers_visites: HashSet<PathBuf>,
}

/// Préfixe affichable pour un secret : ses quatre premiers caractères si sa
/// longueur dépasse [SEUIL_PREFIXE_SECRET], chaîne vide sinon. Pour un secret
/// court (ex. mot de passe d’URL de 3 caractères), un préfixe de quatre
/// caractères serait le secret entier ; seul sa longueur est alors rapportée.
fn prefixe_masque(secret: &str) -> String {
    if secret.chars().count() <= SEUIL_PREFIXE_SECRET {
        String::new()
    } else {
        secret.chars().take(4).collect()
    }
}

fn scan_fichier(absolu: &Path, relatif: &Path, etat: &mut Etat) {
    if etat.fichiers >= MAX_FICHIERS {
        etat.plafond_atteint = true;
        return;
    }
    // Les fichiers de coffre sont chiffrés : le parcours les ignore.
    if relatif
        .extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| ext.eq_ignore_ascii_case("coffre"))
    {
        return;
    }
    if relatif
        .extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| {
            EXTENSIONS_BINAIRES
                .iter()
                .any(|binaire| binaire.eq_ignore_ascii_case(ext))
        })
    {
        return;
    }
    let Ok(metadonnees) = fs::metadata(absolu) else {
        etat.fichiers_ignores += 1;
        return;
    };
    if metadonnees.len() > MAX_TAILLE_FICHIER {
        etat.fichiers_ignores += 1;
        return;
    }
    let Ok(contenu) = fs::read(absolu) else {
        etat.fichiers_ignores += 1;
        return;
    };
    let limite_binaire = contenu.len().min(8192);
    if contenu[..limite_binaire].contains(&0) {
        return;
    }
    etat.fichiers += 1;
    let nom_fichier = relatif
        .file_name()
        .and_then(|nom| nom.to_str())
        .unwrap_or("");
    let entropie_active = !FICHIERS_VERROUILLAGE
        .iter()
        .any(|verrouillage| verrouillage.eq_ignore_ascii_case(nom_fichier));
    let texte = String::from_utf8_lossy(&contenu);
    for (index, ligne) in texte.lines().enumerate() {
        for (debut, fin, kind) in detecte_ligne(ligne, entropie_active) {
            let secret = &ligne[debut..fin];
            etat.trouvailles.push(Finding {
                chemin: relatif.to_path_buf(),
                ligne: index + 1,
                kind,
                prefixe: prefixe_masque(secret),
                longueur: secret.chars().count(),
            });
        }
    }
}

/// Lit le `.gitignore` d’un dossier uniquement s’il est conforme : fichier
/// régulier (ou lien vers un fichier régulier) de [MAX_TAILLE_FICHIER] octets
/// au plus dont le chemin canonique reste dans l’arbre analysé (`racine`
/// incluse). Tout autre `.gitignore` présent — lien sortant de l’arbre, FIFO,
/// dossier, socket, trop gros ou illisible — est ignoré comme motif et compté
/// dans `etat.fichiers_ignores` ; il n’est jamais ouvert, donc un FIFO ne peut
/// pas bloquer la lecture. Un `.gitignore` absent n’est pas compté.
fn lire_gitignore(
    dossier_absolu: &Path,
    racine_canonique: &Path,
    etat: &mut Etat,
) -> Option<String> {
    let gitignore = dossier_absolu.join(".gitignore");
    let metadonnees_lien = match fs::symlink_metadata(&gitignore) {
        Ok(metadonnees) => metadonnees,
        Err(erreur) if erreur.kind() == std::io::ErrorKind::NotFound => return None,
        Err(_) => {
            etat.fichiers_ignores += 1;
            return None;
        }
    };
    // Ni fichier régulier ni lien : dossier, FIFO, socket, périphérique…
    // Ne jamais ouvrir : la lecture d’un FIFO bloquerait indéfiniment.
    if !metadonnees_lien.is_file() && !metadonnees_lien.file_type().is_symlink() {
        etat.fichiers_ignores += 1;
        return None;
    }
    let canonique = match gitignore.canonicalize() {
        Ok(canonique) => canonique,
        Err(_) => {
            etat.fichiers_ignores += 1;
            return None;
        }
    };
    if !canonique.starts_with(racine_canonique) {
        etat.fichiers_ignores += 1;
        return None;
    }
    let metadonnees = match fs::metadata(&canonique) {
        Ok(metadonnees) => metadonnees,
        Err(_) => {
            etat.fichiers_ignores += 1;
            return None;
        }
    };
    if !metadonnees.is_file() || metadonnees.len() > MAX_TAILLE_FICHIER {
        etat.fichiers_ignores += 1;
        return None;
    }
    match fs::read(&canonique) {
        Ok(contenu) => Some(String::from_utf8_lossy(&contenu).into_owned()),
        Err(_) => {
            etat.fichiers_ignores += 1;
            None
        }
    }
}

fn parcourir(
    dossier_absolu: &Path,
    dossier_relatif: &Path,
    racine_canonique: &Path,
    motifs: &mut Vec<MotifIgnore>,
    profondeur: usize,
    etat: &mut Etat,
) {
    if profondeur > MAX_PROFONDEUR || etat.plafond_atteint {
        return;
    }
    let nombre_motifs_avant = motifs.len();
    if let Some(contenu) = lire_gitignore(dossier_absolu, racine_canonique, etat) {
        motifs.extend(parse_gitignore(&contenu, dossier_relatif));
    }

    let Ok(lecture) = fs::read_dir(dossier_absolu) else {
        etat.fichiers_ignores += 1;
        motifs.truncate(nombre_motifs_avant);
        return;
    };
    let mut entrees: Vec<fs::DirEntry> = Vec::new();
    for entree in lecture {
        match entree {
            Ok(entree) => entrees.push(entree),
            Err(_) => etat.fichiers_ignores += 1,
        }
    }
    entrees.sort_by_key(|entree| entree.file_name());

    for entree in entrees {
        if etat.plafond_atteint {
            break;
        }
        let nom = entree.file_name();
        let relatif = dossier_relatif.join(&nom);
        let absolu = entree.path();
        let Ok(type_fichier) = entree.file_type() else {
            etat.fichiers_ignores += 1;
            continue;
        };

        if type_fichier.is_symlink() {
            // Aucun suivi de lien sortant de l’arbre analysé ; les liens
            // internes ne sont parcourus qu’une fois (anti-cycle).
            let Ok(cible) = absolu.canonicalize() else {
                continue;
            };
            if !cible.starts_with(racine_canonique) {
                continue;
            }
            let Ok(metadonnees) = fs::metadata(&cible) else {
                continue;
            };
            if metadonnees.is_dir() {
                if est_ignore(&relatif, true, motifs) {
                    continue;
                }
                if etat.dossiers_visites.insert(cible.clone()) {
                    parcourir(
                        &absolu,
                        &relatif,
                        racine_canonique,
                        motifs,
                        profondeur + 1,
                        etat,
                    );
                }
            } else if metadonnees.is_file() {
                if est_ignore(&relatif, false, motifs) {
                    continue;
                }
                if etat.fichiers_visites.insert(cible) {
                    scan_fichier(&absolu, &relatif, etat);
                }
            }
            continue;
        }

        if type_fichier.is_dir() {
            if est_ignore(&relatif, true, motifs) {
                continue;
            }
            match absolu.canonicalize() {
                Ok(cible) => {
                    if !etat.dossiers_visites.insert(cible) {
                        continue;
                    }
                }
                Err(_) => {
                    etat.fichiers_ignores += 1;
                    continue;
                }
            }
            parcourir(
                &absolu,
                &relatif,
                racine_canonique,
                motifs,
                profondeur + 1,
                etat,
            );
        } else if type_fichier.is_file() {
            if est_ignore(&relatif, false, motifs) {
                continue;
            }
            match absolu.canonicalize() {
                Ok(cible) => {
                    if !etat.fichiers_visites.insert(cible) {
                        continue;
                    }
                }
                Err(_) => {
                    etat.fichiers_ignores += 1;
                    continue;
                }
            }
            scan_fichier(&absolu, &relatif, etat);
        }
    }

    motifs.truncate(nombre_motifs_avant);
}

/// Analyse un dossier (récursivement) ou un fichier unique, en lecture seule.
pub fn analyser(racine: &Path) -> Result<Rapport, String> {
    let canonique = racine
        .canonicalize()
        .map_err(|_| format!("chemin inaccessible : {}", racine.display()))?;
    let metadonnees = fs::metadata(&canonique)
        .map_err(|_| format!("chemin inaccessible : {}", racine.display()))?;
    let mut etat = Etat::default();
    if metadonnees.is_file() {
        let relatif = canonique
            .file_name()
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from("fichier"));
        etat.fichiers_visites.insert(canonique.clone());
        scan_fichier(&canonique, &relatif, &mut etat);
    } else if metadonnees.is_dir() {
        etat.dossiers_visites.insert(canonique.clone());
        let mut motifs = motif_integres();
        parcourir(
            &canonique,
            Path::new(""),
            &canonique,
            &mut motifs,
            0,
            &mut etat,
        );
    } else {
        return Err(format!("ni fichier ni dossier : {}", racine.display()));
    }
    etat.trouvailles.sort_by(|a, b| {
        a.chemin
            .cmp(&b.chemin)
            .then_with(|| a.ligne.cmp(&b.ligne))
            .then_with(|| a.kind.cmp(b.kind))
    });
    Ok(Rapport {
        trouvailles: etat.trouvailles,
        fichiers: etat.fichiers,
        fichiers_ignores: etat.fichiers_ignores,
        plafond_atteint: etat.plafond_atteint,
    })
}

/// Point d’entrée du dispatch `scan` : analyse les arguments qui suivent le
/// mot-clé `scan` et retourne le code de sortie (0, 1 ou 2).
pub fn run(arguments: &[String]) -> u8 {
    let mut chemin: Option<PathBuf> = None;
    for argument in arguments {
        match argument.as_str() {
            "-h" | "--help" => {
                print!("{AIDE}");
                return 0;
            }
            "--import" => {
                eprintln!(
                    "coffre scan : --import n’est pas pris en charge (reporté) : le scan est en lecture seule"
                );
                return 2;
            }
            autre if autre.starts_with('-') && autre.len() > 1 => {
                eprintln!("coffre scan : option inconnue : {autre}");
                eprintln!("coffre scan : lancez `coffre scan --help`");
                return 2;
            }
            autre => {
                if chemin.is_some() {
                    eprintln!("coffre scan : un seul chemin peut être analysé");
                    return 2;
                }
                chemin = Some(PathBuf::from(autre));
            }
        }
    }
    let Some(chemin) = chemin else {
        eprintln!("coffre scan : chemin manquant");
        eprintln!("coffre scan : lancez `coffre scan --help`");
        return 2;
    };
    match analyser(&chemin) {
        Ok(rapport) => {
            for trouvee in &rapport.trouvailles {
                println!("{}", trouvee.ligne_rapport());
            }
            if rapport.trouvailles.is_empty() {
                eprintln!(
                    "coffre scan : aucun secret détecté ({} fichier(s) analysé(s))",
                    rapport.fichiers
                );
            } else {
                eprintln!(
                    "coffre scan : {} secret(s) détecté(s) ({} fichier(s) analysé(s))",
                    rapport.trouvailles.len(),
                    rapport.fichiers
                );
            }
            if rapport.fichiers_ignores > 0 {
                eprintln!(
                    "coffre scan : {} fichier(s) ignoré(s) (trop volumineux, illisibles ou .gitignore non conforme) : le résultat peut être incomplet",
                    rapport.fichiers_ignores
                );
            }
            if rapport.plafond_atteint {
                eprintln!(
                    "coffre scan : plafond de {MAX_FICHIERS} fichiers atteint, parcours interrompu"
                );
            }
            if rapport.trouvailles.is_empty() { 0 } else { 1 }
        }
        Err(erreur) => {
            eprintln!("coffre scan : {erreur}");
            2
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    fn dossier_temp(etiquette: &str) -> PathBuf {
        let chemin = std::env::temp_dir().join(format!(
            "coffre-scan-{}-{}-{}",
            etiquette,
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&chemin).unwrap();
        chemin
    }

    const AWS: &str = "AKIAZ9Y8X7W6V5U4T3S2";
    const JWT: &str = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IlRlc3QifQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c";
    const ENTROPIE: &str = "Xk9Qm2Lp7Rt4Vw8Zs3Nb6Yh1Jd5Fg0KaQ7";

    #[test]
    fn detecte_tous_les_motifs_connus() {
        let dossier = dossier_temp("motifs");
        let ghp = format!("ghp_{}", "Ab1Cd2Ef3Gh4".repeat(4));
        let pat = format!("github_pat_{}", "Ab1_".repeat(8));
        let stripe = format!("sk_live_{}", "Ab1Cd2Ef3Gh4Ij5K");
        let slack = "xoxb-1234567890-AbCdEfGh";
        let sk = "sk-abcdefghijklmnopqrstuvwxyz012345";
        let lignes = [
            format!("aws = {AWS}"),
            format!("token_gh = {ghp}"),
            format!("pat = {pat}"),
            format!("stripe = {stripe}"),
            format!("slack = {slack}"),
            format!("openai = {sk}"),
            format!("jwt = {JWT}"),
            "-----BEGIN OPENSSH PRIVATE KEY-----".to_string(),
            "postgres://app:FauxMotDePasse42@db.invalid:5432/app".to_string(),
            "DB_PASSWORD=FauxMotDePasse42!".to_string(),
            format!("blob: {ENTROPIE}"),
        ];
        fs::write(dossier.join("fichier.txt"), lignes.join("\n") + "\n").unwrap();

        let rapport = analyser(&dossier).unwrap();
        let types: HashSet<&str> = rapport.trouvailles.iter().map(|t| t.kind).collect();
        for attendu in [
            "cle-aws",
            "jeton-github",
            "jeton-stripe",
            "jeton-slack",
            "cle-api-sk",
            "jwt",
            "cle-privee-pem",
            "url-avec-mot-de-passe",
            "secret-en-dur",
            "entropie",
        ] {
            assert!(
                types.contains(attendu),
                "type manquant : {attendu} dans {types:?}"
            );
        }
        assert!(
            rapport
                .trouvailles
                .iter()
                .all(|t| t.prefixe.chars().count() == 4)
        );

        // Le secret complet n’apparaît jamais dans le rapport.
        let rapport_texte = rapport
            .trouvailles
            .iter()
            .map(Finding::ligne_rapport)
            .collect::<Vec<_>>()
            .join("\n");
        for secret in [
            AWS,
            JWT,
            ENTROPIE,
            ghp.as_str(),
            pat.as_str(),
            stripe.as_str(),
            slack,
            sk,
        ] {
            assert!(
                !rapport_texte.contains(secret),
                "secret en entier dans : {rapport_texte}"
            );
        }
        assert!(rapport_texte.contains("AKIA… (20 caractères)"));
        let _ = fs::remove_dir_all(&dossier);
    }

    #[test]
    fn respecte_gitignore_et_dossiers_ignores() {
        let dossier = dossier_temp("gitignore");
        fs::write(dossier.join(".gitignore"), "ignore.env\nsecret/\n*.log\n").unwrap();
        fs::write(
            dossier.join("ignore.env"),
            "DB_PASSWORD=FauxMotDePasse42!\n",
        )
        .unwrap();
        fs::create_dir_all(dossier.join("secret")).unwrap();
        fs::write(dossier.join("secret/dans.txt"), format!("aws = {AWS}\n")).unwrap();
        fs::write(dossier.join("x.log"), format!("aws = {AWS}\n")).unwrap();
        fs::create_dir_all(dossier.join("node_modules")).unwrap();
        fs::write(
            dossier.join("node_modules/dep.env"),
            "DB_PASSWORD=FauxMotDePasse42!\n",
        )
        .unwrap();
        fs::write(
            dossier.join("visible.env"),
            "DB_PASSWORD=FauxMotDePasse42!\n",
        )
        .unwrap();

        let rapport = analyser(&dossier).unwrap();
        let chemins: Vec<String> = rapport
            .trouvailles
            .iter()
            .map(|t| t.chemin.display().to_string())
            .collect();
        assert_eq!(chemins, vec!["visible.env".to_string()]);
        let _ = fs::remove_dir_all(&dossier);
    }

    #[cfg(unix)]
    #[test]
    fn ne_suit_pas_un_symlink_sortant() {
        let dossier = dossier_temp("symlink-dedans");
        let dehors = dossier_temp("symlink-dehors");
        fs::write(dehors.join("secret.env"), "DB_PASSWORD=FauxMotDePasse42!\n").unwrap();
        std::os::unix::fs::symlink(dehors.join("secret.env"), dossier.join("lien.env")).unwrap();
        fs::write(dossier.join("propre.txt"), "rien à signaler\n").unwrap();

        let rapport = analyser(&dossier).unwrap();
        assert!(rapport.trouvailles.is_empty(), "{:?}", rapport.trouvailles);
        let _ = fs::remove_dir_all(&dossier);
        let _ = fs::remove_dir_all(&dehors);
    }

    #[test]
    fn aucun_secret_dans_un_fichier_propre() {
        let dossier = dossier_temp("propre");
        let contenu = "\
URL=https://example.com/api
KEY_REF=${MA_CLE}
VALEUR=coffre://*/GitHub/password
DB_PASSWORD=${DB_PASSWORD}
EMPTY=
SHORT_TOKEN=abc
LIEN=https://user@host.invalid/path
empreinte = 0123456789abcdef0123456789abcdef
identifiant = 550e8400-e29b-41d4-a716-446655440000
";
        fs::write(dossier.join("propre.env"), contenu).unwrap();
        let rapport = analyser(&dossier).unwrap();
        assert!(rapport.trouvailles.is_empty(), "{:?}", rapport.trouvailles);
        let _ = fs::remove_dir_all(&dossier);
    }

    #[test]
    fn ignore_binaires_et_tres_gros_fichiers() {
        let dossier = dossier_temp("binaire");
        let mut binaire = Vec::from(b"aws = ");
        binaire.extend_from_slice(AWS.as_bytes());
        binaire.push(0);
        binaire.extend_from_slice(b"\n");
        fs::write(dossier.join("binaire.bin"), &binaire).unwrap();
        let mut gros = "a".repeat(1_048_577);
        gros.push_str(&format!("\naws = {AWS}\n"));
        fs::write(dossier.join("gros.txt"), gros).unwrap();
        // Un fichier de coffre (chiffré) n’est jamais analysé.
        fs::write(dossier.join("coffre.coffre"), format!("aws = {AWS}\n")).unwrap();

        let rapport = analyser(&dossier).unwrap();
        assert!(rapport.trouvailles.is_empty(), "{:?}", rapport.trouvailles);
        // Seul le trop-gros fichier est compté comme ignoré (le binaire et le
        // fichier de coffre sont écartés volontairement, pas comptés).
        assert_eq!(rapport.fichiers_ignores, 1, "{:?}", rapport.trouvailles);
        let _ = fs::remove_dir_all(&dossier);
    }

    #[test]
    fn masquage_secret_court_dans_url() {
        let dossier = dossier_temp("url-court");
        fs::write(
            dossier.join("url.txt"),
            "postgres://app:abc@db.invalid:5432/app\npostgres://app:12345678@db.invalid/app\npostgres://app:123456789@db.invalid/app\n",
        )
        .unwrap();
        let rapport = analyser(&dossier).unwrap();
        let urls: Vec<&Finding> = rapport
            .trouvailles
            .iter()
            .filter(|t| t.kind == "url-avec-mot-de-passe")
            .collect();
        assert_eq!(urls.len(), 3, "{:?}", rapport.trouvailles);
        // Secret de 3 caractères : aucun préfixe, seule la longueur.
        let court = urls.iter().find(|t| t.longueur == 3).unwrap();
        assert_eq!(court.prefixe, "", "{court:?}");
        let ligne = court.ligne_rapport();
        assert!(ligne.contains("(3 caractères)"), "{ligne}");
        assert!(!ligne.contains("abc…"), "{ligne}");
        assert!(!ligne.contains(": abc"), "{ligne}");
        // Secret de 8 caractères : aucun préfixe non plus.
        let huit = urls.iter().find(|t| t.longueur == 8).unwrap();
        assert_eq!(huit.prefixe, "", "{huit:?}");
        assert!(
            !huit.ligne_rapport().contains("1234…"),
            "{}",
            huit.ligne_rapport()
        );
        // Secret de 9 caractères : préfixe de quatre caractères autorisé.
        let neuf = urls.iter().find(|t| t.longueur == 9).unwrap();
        assert_eq!(neuf.prefixe, "1234", "{neuf:?}");
        let _ = fs::remove_dir_all(&dossier);
    }

    #[cfg(unix)]
    #[test]
    fn gitignore_symlink_externe_est_ignore_et_compte() {
        let dossier = dossier_temp("gitignore-lien-dehors");
        let dehors = dossier_temp("gitignore-cible-dehors");
        fs::write(dehors.join("cible-ignore"), "*\n").unwrap();
        std::os::unix::fs::symlink(dehors.join("cible-ignore"), dossier.join(".gitignore"))
            .unwrap();
        fs::write(
            dossier.join("secret.env"),
            "DB_PASSWORD=FauxMotDePasse42!\n",
        )
        .unwrap();

        let rapport = analyser(&dossier).unwrap();
        // Le motif "*" externe ne doit pas être appliqué : le secret est signalé.
        assert!(
            rapport
                .trouvailles
                .iter()
                .any(|t| t.chemin == Path::new("secret.env")),
            "{:?}",
            rapport.trouvailles
        );
        assert!(
            rapport.fichiers_ignores >= 1,
            "gitignore non conforme non compté : {}",
            rapport.fichiers_ignores
        );
        let _ = fs::remove_dir_all(&dossier);
        let _ = fs::remove_dir_all(&dehors);
    }

    #[cfg(unix)]
    #[test]
    fn gitignore_fifo_est_ignore_sans_bloquer() {
        let dossier = dossier_temp("gitignore-fifo");
        let statut = std::process::Command::new("mkfifo")
            .arg(dossier.join(".gitignore"))
            .status()
            .unwrap();
        assert!(statut.success());
        fs::write(
            dossier.join("secret.env"),
            "DB_PASSWORD=FauxMotDePasse42!\n",
        )
        .unwrap();

        // Si le FIFO était ouvert, cet appel bloquerait indéfiniment.
        let rapport = analyser(&dossier).unwrap();
        assert!(
            rapport
                .trouvailles
                .iter()
                .any(|t| t.chemin == Path::new("secret.env")),
            "{:?}",
            rapport.trouvailles
        );
        assert!(
            rapport.fichiers_ignores >= 1,
            "gitignore FIFO non compté : {}",
            rapport.fichiers_ignores
        );
        let _ = fs::remove_dir_all(&dossier);
    }

    #[cfg(unix)]
    #[test]
    fn lien_interne_ne_produit_pas_de_doublon() {
        let dossier = dossier_temp("lien-interne");
        fs::write(dossier.join("reel.env"), format!("aws = {AWS}\n")).unwrap();
        std::os::unix::fs::symlink(dossier.join("reel.env"), dossier.join("lien.env")).unwrap();
        fs::create_dir_all(dossier.join("reel-dossier")).unwrap();
        fs::write(
            dossier.join("reel-dossier/dedans.env"),
            format!("aws = {AWS}\n"),
        )
        .unwrap();
        std::os::unix::fs::symlink(dossier.join("reel-dossier"), dossier.join("lien-dossier"))
            .unwrap();

        let rapport = analyser(&dossier).unwrap();
        // reel.env et reel-dossier/dedans.env, une seule fois chacun,
        // quel que soit l’ordre lien/cible dans le parcours.
        assert_eq!(rapport.fichiers, 2, "{:?}", rapport.trouvailles);
        assert_eq!(rapport.trouvailles.len(), 2, "{:?}", rapport.trouvailles);
        let _ = fs::remove_dir_all(&dossier);
    }

    #[test]
    fn entropie_seuil() {
        assert!(entropie_shannon(ENTROPIE.as_bytes()) >= ENTROPIE_MIN);
        assert!(entropie_shannon(b"0123456789abcdef0123456789abcdef") < ENTROPIE_MIN);
    }
}
