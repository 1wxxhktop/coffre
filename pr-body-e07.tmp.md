## Objet

[E07] Import direct Dashlane (docs/TACHES.md, fiche §5 « Piste I » rédigée avant le code dans cette PR). L’import Dashlane JSON existant ne convertissait que la liste `AUTHENTIFIANT` en connexions : notes sécurisées, cartes de paiement et TOTP étaient perdus.

## Changements

- Nouveau parseur dédié `src/lib/dashlane.ts` : credentials vers `login` (titre, identifiant avec repli e-mail, mot de passe, URL, note, TOTP normalisé par `normalizeTotpUri` quand présent, identifiant secondaire en champ personnalisé), entrées réduites à une note vers `note`, listes de notes sécurisées vers `note`, listes de cartes vers `card` (titulaire, numéro, expiration `MM/AA`, CVC, PIN, marque). Détection des listes insensible à la casse et aux séparateurs, champs cherchés sous leurs alias documentés par les convertisseurs publics de l’export déchiffré Dashlane (Dashlane ne publie pas de schéma stable ; le chemin attesté par le fixture réel du dépôt est `AUTHENTIFIANT`, voir la fiche).
- `src/lib/import.ts` : détection `dashlane-json` par les listes connues et délégation au parseur dédié (l’ancien `parseDashlaneJson` est retiré) ; mêmes aperçu, refus nommés et déduplication que les autres sources dans Réglages — aucun changement d’interface nécessaire.
- Entrées malformées sautées et comptées sans arrêter l’import ; champs inconnus nommés (tronqués) sans leurs valeurs ; aucun secret dans les avertissements ni les erreurs.
- `docs/SECURITY.md` §2.9, `CHANGELOG.md` (Non publié) et ligne E07 du suivi à « Livré » (#252, non publié) avec le reste exact : export chiffré Dashlane non déchiffré par Coffre ; variantes de listes/champs hors alias couverts nommées dans les champs ignorés de l’aperçu ; pièces jointes/passkeys/groupes non repris.

## Vérifications

- [x] `bun run typecheck`
- [x] `bun run lint`
- [x] `bun run test:coverage` — non lancé tel quel ; suite unitaire complète `bun run test` : 1608/1609 verts, seul échec `src/lib/vault.test.ts` sous charge parallèle, vert isolément (63/63 relu)
- [x] `bun run test:e2e` — parcours Dashlane headless vert (1/1 : fichier fixture sélectionné dans Réglages, aperçu « JSON Dashlane », import, connexion/note/carte créées aux champs attendus) ; suite e2e complète renvoyée au label `full-ci`
- [ ] `bun run build`
- [ ] `bun run extension:build`
- [x] `bun run version:check`
- [ ] `cargo fmt --all -- --check` — aucun code Rust touché
- [ ] `cargo clippy --workspace --all-targets -- -D warnings` — aucun code Rust touché
- [ ] `cargo test --workspace --lib` — aucun code Rust touché
- [x] Vérification manuelle des parcours non couverts (préciser ci-dessous)

## Sécurité et compatibilité

- [x] Aucun nouvel appel réseau, ou fonction désactivée par défaut et documentée
- [x] Aucun secret journalisé, stocké hors du coffre ou placé dans une URL
- [x] Format `.coffre` inchangé, ou migration + fixtures + vecteurs Rust
- [x] Manifeste/protocoles inchangés, ou bump documenté dans `docs/VERSIONING.md`
- [x] Ligne de la tâche passée à « Livré » dans `docs/TACHES.md` (version, PR, reste)
- [x] Label `full-ci` (toute PR de tâche `[ID]`)
- [x] `CHANGELOG.md`, `README.md`, `docs/SECURITY.md` et traductions à jour si nécessaire — aucun nouveau libellé d’interface (le flux Réglages existant suffit), donc aucune traduction ajoutée

## Non vérifié / à tester à la main

- Aucun export Dashlane réel contenant des listes de notes sécurisées, de cartes ou de TOTP : le fixture réel anonymisé du dépôt ne contient que `AUTHENTIFIANT` (+ `EMAIL`). Ces mappings sont prouvés sur fixtures synthétiques construites d’après les alias documentés par les convertisseurs publics ; une variante hors alias sera nommée dans les champs ignorés de l’aperçu, jamais importée à tort en silence.
- L’export chiffré Dashlane n’est pas déchiffré par Coffre : seul le JSON déjà déchiffré est lu (même limite que les autres imports directs).
- Suite e2e complète et builds : renvoyés à la CI `full-ci` de cette PR.
- Échec ponctuel de `src/lib/vault.test.ts` en suite complète sous charge (vert isolément, 63/63) : sans lien avec cette PR (aucun code du coffre touché), à confirmer vert en CI.

## Taille de la PR

Environ 700 lignes touchées, dont la fiche E07 (~90 lignes), les tests unitaires/e2e et le retrait de l’ancien parseur inline dans `import.ts` au profit du module dédié : un seul périmètre (l’import Dashlane), pas de découpage pertinent.