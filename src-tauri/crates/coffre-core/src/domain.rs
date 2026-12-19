//! Correspondance de domaines pour le remplissage et les extensions natives.
//!
//! La règle reprend exactement `loginAllowsHost` côté TypeScript et lit le
//! même jeu Public Suffix List généré (`src/lib/public-suffix-list.json`,
//! MPL-2.0, voir NOTICE) avec le même algorithme complet que
//! `src/lib/publicSuffix.ts` : règles normales, jokers et exceptions, plus
//! la règle par défaut pour les TLD inconnus. Si le JSON complet est
//! illisible, repli sur le même jeu réduit commité que le repli TypeScript
//! (`public-suffixes.json`, 57 règles) — même dégradation des deux côtés,
//! jamais un jeu vide silencieux tant que ce repli est lisible. Elle ne
//! renvoie jamais de secret.

use std::collections::HashSet;
use std::net::IpAddr;
use std::sync::OnceLock;

use serde::Deserialize;
use url::Url;

const PUBLIC_SUFFIX_LIST_JSON: &str = include_str!("../../../../src/lib/public-suffix-list.json");
const PUBLIC_SUFFIX_FALLBACK_JSON: &str = include_str!("../../../../src/lib/public-suffixes.json");

#[derive(Deserialize)]
struct SuffixListFile {
    rules: Vec<String>,
}

struct RuleSets {
    normal: HashSet<String>,
    wildcard: HashSet<String>,
    exception: HashSet<String>,
}

/// Forme punycode d'un corps de règle Unicode : la liste officielle est en
/// Unicode alors que les hôtes arrivent souvent en punycode. Les deux formes
/// sont rangées pour rendre la correspondance insensible à l'écriture.
fn punycode_form(body: &str) -> Option<String> {
    if body.is_ascii() {
        return None;
    }
    let hostname = Url::parse(&format!("https://{body}"))
        .ok()?
        .host_str()?
        .to_string();
    let hostname = hostname.trim_end_matches('.').to_string();
    (hostname != body).then_some(hostname)
}

fn build_rule_sets(rules: &[String]) -> RuleSets {
    let mut sets = RuleSets {
        normal: HashSet::new(),
        wildcard: HashSet::new(),
        exception: HashSet::new(),
    };
    for rule in rules {
        let lowered = rule.to_lowercase();
        let (target, body) = if let Some(body) = lowered.strip_prefix('!') {
            (&mut sets.exception, body.to_string())
        } else if let Some(body) = lowered.strip_prefix("*.") {
            (&mut sets.wildcard, body.to_string())
        } else {
            (&mut sets.normal, lowered.clone())
        };
        target.insert(body.clone());
        if let Some(punycode) = punycode_form(&body) {
            target.insert(punycode);
        }
    }
    sets
}

/// Parse le jeu complet, sinon le repli réduit commité (même dégradation
/// que TypeScript : 57 règles), sinon — les deux JSON illisibles — un jeu
/// vide. Séparé de `rule_sets` pour être testé sans toucher aux `include_str`.
fn parse_rule_sets(full_json: &str, fallback_json: &str) -> RuleSets {
    if let Ok(file) = serde_json::from_str::<SuffixListFile>(full_json) {
        return build_rule_sets(&file.rules);
    }
    if let Ok(rules) = serde_json::from_str::<Vec<String>>(fallback_json) {
        return build_rule_sets(&rules);
    }
    build_rule_sets(&[])
}

fn rule_sets() -> &'static RuleSets {
    static SETS: OnceLock<RuleSets> = OnceLock::new();
    SETS.get_or_init(|| parse_rule_sets(PUBLIC_SUFFIX_LIST_JSON, PUBLIC_SUFFIX_FALLBACK_JSON))
}

fn normalize_host(host: &str) -> String {
    host.trim_start_matches('[')
        .trim_end_matches(']')
        .trim_end_matches('.')
        .to_lowercase()
}

pub(crate) fn is_ip_address(host: &str) -> bool {
    host.parse::<IpAddr>().is_ok()
}

/// Étiquettes de correspondance : forme canonique punycode quand l'hôte
/// contient des caractères non ASCII, forme brute sinon. Le nombre
/// d'étiquettes est invariant, le résultat est découpé dans les étiquettes
/// d'origine pour conserver la forme saisie.
fn match_labels(host: &str) -> Vec<String> {
    let value = normalize_host(host);
    if value.is_empty() {
        return Vec::new();
    }
    let candidate = if value.is_ascii() {
        value.clone()
    } else {
        Url::parse(&format!("https://{value}"))
            .ok()
            .and_then(|url| url.host_str().map(normalize_host))
            .unwrap_or(value)
    };
    candidate
        .split('.')
        .filter(|label| !label.is_empty())
        .map(str::to_string)
        .collect()
}

fn source_labels(host: &str) -> Vec<String> {
    normalize_host(host)
        .split('.')
        .filter(|label| !label.is_empty())
        .map(str::to_string)
        .collect()
}

/// Nombre d'étiquettes du suffixe public : règle la plus longue qui
/// correspond, l'exception l'emportant à égalité, sinon la dernière
/// étiquette (règle par défaut « * »).
fn public_suffix_label_count(labels: &[String]) -> usize {
    let sets = rule_sets();
    for index in 0..labels.len() {
        let suffix = labels[index..].join(".");
        if sets.exception.contains(&suffix) {
            return labels.len() - index - 1;
        }
        if sets.normal.contains(&suffix) {
            return labels.len() - index;
        }
        if index + 1 < labels.len() && sets.wildcard.contains(&labels[index + 1..].join(".")) {
            return labels.len() - index;
        }
    }
    1
}

/// Vrai si l'hôte lui-même est un suffixe public produit par une règle
/// (normale exacte, ou une étiquette devant un corps de joker). Une
/// exception n'est pas un suffixe public ; la règle par défaut ne suffit pas.
pub(crate) fn is_public_suffix(host: &str) -> bool {
    let value = normalize_host(host);
    if value.is_empty() || is_ip_address(&value) || value == "localhost" {
        return false;
    }
    let labels = match_labels(host);
    let joined = labels.join(".");
    let sets = rule_sets();
    if sets.exception.contains(&joined) {
        return false;
    }
    if sets.normal.contains(&joined) {
        return true;
    }
    labels.len() >= 2 && sets.wildcard.contains(&labels[1..].join("."))
}

/// Suffixe public d'un hôte selon la PSL, règle par défaut comprise, ou
/// `None` pour une entrée vide, une IP ou localhost.
pub fn public_suffix(host: &str) -> Option<String> {
    let value = normalize_host(host);
    if value.is_empty() || is_ip_address(&value) || value == "localhost" {
        return None;
    }
    let labels = match_labels(host);
    if labels.is_empty() {
        return None;
    }
    let count = public_suffix_label_count(&labels);
    if count == 0 {
        return None;
    }
    let original = source_labels(host);
    Some(original[original.len().saturating_sub(count)..].join("."))
}

/// Domaine enregistrable (eTLD+1), ou `None` pour une IP, `localhost`, un hôte
/// d’une seule étiquette ou un suffixe public.
pub fn registrable_domain(host: &str) -> Option<String> {
    let value = normalize_host(host);
    if value.is_empty() || is_ip_address(&value) || value == "localhost" || !value.contains('.') {
        return None;
    }
    let labels = match_labels(host);
    if labels.len() <= 1 {
        return None;
    }
    let count = public_suffix_label_count(&labels);
    if count >= labels.len() {
        return None;
    }
    let original = source_labels(host);
    Some(original[original.len().saturating_sub(count + 1)..].join("."))
}

fn looks_like_scheme(value: &str) -> bool {
    let Some(colon) = value.find(':') else {
        return false;
    };
    let prefix = &value[..colon];
    !prefix.is_empty()
        && prefix
            .chars()
            .next()
            .is_some_and(|character| character.is_ascii_alphabetic())
        && prefix.chars().all(|character| {
            character.is_ascii_alphanumeric() || matches!(character, '+' | '-' | '.')
        })
}

fn is_host_port(value: &str) -> bool {
    let Some((host, rest)) = value.split_once(':') else {
        return false;
    };
    let port = rest.split('/').next().unwrap_or_default();
    !host.is_empty() && !port.is_empty() && port.bytes().all(|byte| byte.is_ascii_digit())
}

/// Analyse un hôte ou une URL de service. Un hôte sans schéma est supposé
/// HTTPS ; `hôte:port` est accepté, les autres schémas sont refusés.
fn parse_web_url(value: &str) -> Option<Url> {
    let raw = value.trim();
    if raw.is_empty() {
        return None;
    }
    let candidate = if raw.contains("://") || raw.starts_with("http:") || raw.starts_with("https:")
    {
        raw.to_string()
    } else if is_host_port(raw) {
        format!("https://{raw}")
    } else if looks_like_scheme(raw) {
        return None;
    } else {
        format!("https://{raw}")
    };
    let url = Url::parse(&candidate).ok()?;
    if url.scheme() != "http" && url.scheme() != "https" {
        return None;
    }
    url.host_str()?;
    Some(url)
}

fn host_matches(item_host: &str, page_host: &str) -> bool {
    let item = normalize_host(item_host);
    let page = normalize_host(page_host);
    if item.is_empty() || page.is_empty() {
        return false;
    }
    if item == page {
        return true;
    }
    if is_ip_address(&item) || is_ip_address(&page) {
        return false;
    }
    if is_public_suffix(&item) || is_public_suffix(&page) {
        return false;
    }
    // Correspondance exacte, avec la seule exception `www.` : un sous-domaine
    // contrôlé par un tiers ne doit pas recevoir le secret du domaine parent.
    item == format!("www.{page}") || page == format!("www.{item}")
}

/// Vrai si l’URL de l’élément autorise le remplissage pour ce service.
///
/// Les ports explicites sont comparés, un élément HTTPS exige une page HTTPS,
/// et deux hôtes ne correspondent que dans le même domaine enregistrable.
pub fn login_allows_host(item_url: &str, service: &str) -> bool {
    let Some(item) = parse_web_url(item_url) else {
        return false;
    };
    let Some(page) = parse_web_url(service) else {
        return false;
    };
    if item.scheme() == "https" && page.scheme() == "http" {
        return false;
    }
    if item.port().is_some() && item.port() != page.port() {
        return false;
    }
    let (Some(item_host), Some(page_host)) = (item.host_str(), page.host_str()) else {
        return false;
    };
    host_matches(item_host, page_host)
}

/// Extrait l’hôte normalisé d’une URL de connexion, pour les résumés.
pub fn host_from_url(value: &str) -> Option<String> {
    parse_web_url(value).map(|url| normalize_host(url.host_str().unwrap_or_default()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn calcule_les_domaines_enregistrables() {
        assert_eq!(
            registrable_domain("login.example.com").as_deref(),
            Some("example.com")
        );
        assert_eq!(
            registrable_domain("example.co.uk").as_deref(),
            Some("example.co.uk")
        );
        assert_eq!(
            registrable_domain("evil.github.io").as_deref(),
            Some("evil.github.io")
        );
        assert_eq!(registrable_domain("github.io"), None);
        assert_eq!(registrable_domain("localhost"), None);
        assert_eq!(registrable_domain("127.0.0.1"), None);
    }

    #[derive(serde::Deserialize)]
    struct PslVectors {
        cases: Vec<PslCase>,
    }

    #[derive(serde::Deserialize)]
    struct PslCase {
        host: String,
        #[serde(rename = "publicSuffix")]
        public_suffix: Option<String>,
        #[serde(rename = "registrableDomain")]
        registrable_domain: Option<String>,
        #[serde(rename = "isPublicSuffix")]
        is_public_suffix: bool,
        note: String,
    }

    #[test]
    fn suit_les_vecteurs_psl_typescript() {
        let path = format!(
            "{}/../../../test-vectors/public-suffix.json",
            env!("CARGO_MANIFEST_DIR")
        );
        let vectors: PslVectors =
            serde_json::from_str(&std::fs::read_to_string(path).expect("vecteurs lisibles"))
                .expect("vecteurs valides");
        assert_eq!(vectors.cases.len(), 32);
        for case in &vectors.cases {
            assert_eq!(
                registrable_domain(&case.host).as_deref(),
                case.registrable_domain.as_deref(),
                "{} ({}) : domaine enregistrable",
                case.host,
                case.note
            );
            assert_eq!(
                public_suffix(&case.host).as_deref(),
                case.public_suffix.as_deref(),
                "{} ({}) : suffixe public",
                case.host,
                case.note
            );
            assert_eq!(
                is_public_suffix(&case.host),
                case.is_public_suffix,
                "{} ({}) : est un suffixe public",
                case.host,
                case.note
            );
        }
    }

    #[test]
    fn repli_reduit_si_json_complet_illisible() {
        // Même dégradation que TypeScript : JSON complet illisible →
        // jeu réduit commité, jamais un jeu vide silencieux.
        let sets = parse_rule_sets("{ illisible", "[\"com\", \"github.io\", \"sch.uk\"]");
        assert!(sets.normal.contains("com"));
        assert!(sets.normal.contains("github.io"));
        assert!(sets.normal.contains("sch.uk"));
        assert!(sets.wildcard.is_empty() && sets.exception.is_empty());
        // Les deux illisibles : jeu vide (dernier recours).
        let empty = parse_rule_sets("{ illisible", "{ illisible aussi");
        assert!(empty.normal.is_empty() && empty.wildcard.is_empty() && empty.exception.is_empty());
    }

    #[test]
    fn refuse_les_schemas_et_ports_inattendus() {
        assert!(!login_allows_host(
            "https://example.com",
            "http://example.com"
        ));
        assert!(login_allows_host(
            "http://example.com",
            "https://example.com"
        ));
        assert!(!login_allows_host(
            "https://example.com:8443",
            "https://example.com"
        ));
        assert!(login_allows_host(
            "https://example.com",
            "https://example.com:8443"
        ));
        assert!(!login_allows_host(
            "https://example.com",
            "javascript:alert(1)"
        ));
        assert!(!login_allows_host(
            "https://example.com",
            "https://login.example.com"
        ));
        assert!(login_allows_host(
            "https://example.com",
            "https://www.example.com"
        ));
    }
}
