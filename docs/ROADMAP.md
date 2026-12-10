# Feuille de route Coffre — 2026–2028

**Version du document :** 2.0 — 10 décembre 2026, tâches séparées de la direction  
**Périmètre :** produit, plateformes, sécurité, distribution, écosystème.  
**Statut :** document de travail, révisé après la release 0.18.0 (10 décembre 2026), à réviser après chaque release.

> **Ambition.** Faire de Coffre le meilleur gestionnaire de mots de passe pour les personnes et les équipes qui refusent de dépendre d’un cloud propriétaire, sans sacrifier le confort d’1Password ni la transparence de Bitwarden.

---

> **Ce document dit où l’on va et pourquoi.** Les tâches, leur ordre et leur avancement sont dans [TACHES.md](TACHES.md), seul endroit où les suivre.

---

## 0. Résumé exécutif

Coffre a déjà un socle rare : format ouvert, chiffrement local, synchronisation par dossier et sur réseau local, passkeys, agent SSH, signature Git, récupération par phrase et par parts Shamir, mode voyage, journal d’activité, extension Chromium, application macOS, CLI et builds reproductibles. La prochaine étape n’est pas d’ajouter dix fonctions isolées : c’est de combler les **derniers gouffres d’usage** (mobile, AutoFill système, partage, audit) tout en gardant les différenciateurs qui rendent Coffre unique.

### Les cinq paris

1. **Local-first sans compte obligatoire.** Le coffre reste un fichier que l’utilisateur possède. La synchronisation devient un choix : dossier, réseau local, WebDAV, S3 ou Nextcloud. Aucun serveur Coffre n’est requis.
2. **Portabilité totale.** Format `.coffre` documenté, import/export KDBX 4, CXF/CXP, CLI, API locale. Aucun verrou de sortie.
3. **Sécurité vérifiable.** Code ouvert, builds reproductibles, SBOM, signatures, audit externe publié, migration post-quantique planifiée.
4. **Autofill et passkeys partout.** Chromium, Firefox, Safari, Android, iOS, application desktop et AutoFill système. C’est la table stakes ; sans cela, le reste ne compte pas.
5. **Outils développeurs et équipes.** SSH, Git, secrets de CI, partage familial, rôles, audit. Le gestionnaire des développeurs, pas seulement des consommateurs.

### Les trois gouffres à combler en priorité

| Gouffre | Pourquoi c’est bloquant | Horizon |
| --- | --- | --- |
| **Mobile** | 70–80 % des usages de mots de passe sont mobiles. Sans Android/iOS, Coffre reste un outil de desktop. | 0.18 (Android), 1.0 (iOS) |
| **AutoFill système** | Safari, applications natives et clavier système sont des points d’entrée attendus. Sur macOS/iOS, Apple Developer est indispensable. | 1.0, conditionnel |
| **Partage et collaboration** | Familles et équipes sont le cœur du marché payant. Le partage hors ligne existe, mais pas les coffres partagés vivants. | 0.19–0.20 |

### Séquence recommandée

```text
0.16  Extension partout, Windows/Linux
0.17  Confiance, portabilité, UX, audit préparatoire
0.18  Android
0.19  Synchronisation utilisateur, famille, partage
0.20  Équipes, SSO/SCIM, secrets manager
1.0   Audit externe, iOS, AutoFill système, post-quantique, WCAG
```

### Ce que « meilleur que les meilleurs » veut dire

Ce n’est pas copier 1Password sur le cloud, ni Bitwarden sur le self-host. C’est être **le seul** à réunir :

- la **propriété locale** du coffre ;
- la **portabilité réelle** des données et des passkeys ;
- des **outils développeurs** de niveau 1Password ;
- une **récupération** de niveau famille/entreprise ;
- une **transparence** de build qu’aucun concurrent cloud ne propose ;
- le **confort d’autofill** d’un produit grand public.

---

## 1. Méthode et règles du jeu

### 1.1 Principes non négociables

1. **Aucun secret en clair** dans les logs, les URLs, les crash reports ou les exports non demandés.
2. **Aucune connexion implicite.** Toute fonction réseau est opt-in, documentée dans `docs/SECURITY.md`, et bloquée par un test quand elle est désactivée.
3. **Aucune nouvelle permission** sans justification écrite, test de révocation et mise à jour de la politique de sécurité.
4. **Le format et les protocoles sont versionnés.** Toute évolution de format passe par une migration, des vecteurs de test et une revue.
5. **Une PR = un lot.** Pas de mélange fonctionnalité + refactor massif + changement de format.
6. **La documentation fait partie du lot** : README, `docs/SECURITY.md`, `CHANGELOG.md`, traductions anglaises, captures si l’interface change.
7. **La CI doit être verte avant fusion.** Les tests instables sont corrigés, pas ignorés.
8. **Pas de télémétrie par défaut.** Les diagnostics sont locaux et opt-in.

### 1.2 Définition de « terminé »

Un lot est terminé quand :

- le comportement est spécifié et testé (unitaire + e2e ou smoke selon la surface) ;
- les cas d’erreur sont couverts ;
- la documentation et le CHANGELOG sont à jour ;
- les permissions et la surface réseau sont documentées ;
- les versions et le format restent cohérents (`bun run version:check`) ;
- le lot a été relu pour les fuites de secrets et les régressions d’accessibilité.

### 1.3 Priorités

| Priorité | Sens |
| --- | --- |
| **P0** | Bloque la parité ou la confiance ; à faire dans les 90 jours. |
| **P1** | Fort impact utilisateur ou différenciation ; 3–6 mois. |
| **P2** | Confort, écosystème, entreprise ; 6–12 mois. |
| **P3** | Exploratoire, moonshot, veille. |

### 1.4 Efforts

| Taille | Ordre de grandeur |
| --- | --- |
| S | ≤ 1 semaine |
| M | 2–4 semaines |
| L | 1–3 mois |
| XL | > 3 mois |

Les estimations sont en **personne-semaines** pour une personne à temps plein, hors support et hors aléas de revue externe.

---

## 2. État des lieux

Photographie à la 0.18.0. L’avancement au jour le jour est dans [TACHES.md § 4](TACHES.md).

**Version de référence :** 0.18.0 stable (10 décembre 2026), format `.coffre` 4, manifeste 3, protocoles locaux 2 (voir `docs/VERSIONING.md` et `CHANGELOG.md`).

### 2.1 Ce qui est déjà livré

| Domaine | État |
| --- | --- |
| Coffre | Multi-coffres, dossiers, étiquettes, favoris, recherche, actions groupées, corbeille, historique de versions, pièces jointes chiffrées, blobs hors fichier, modèles intégrés et personnalisés. |
| Types | Connexion, note, carte, identité, passkey, clé SSH, Wi-Fi, identifiant d’API, licence logicielle, document. |
| Champs | Jusqu’à 30 champs, 13 types, TOTP, codes de secours, dates, secrets masqués. |
| Sécurité | Argon2id, AES-256-GCM, manifeste 3, format 4, MAC global, anti-rollback, vérification d’intégrité, verrouillage auto, presse-papiers temporaire, mode voyage, journal d’activité. |
| Récupération | Phrase de récupération, kit papier, Shamir `k`/`n`, QR, restauration. |
| Analyse | Tableau de bord sécurité, mots de passe faibles/réutilisés/anciens, 2FA, passkeys disponibles, HTTPS, HIBP opt-in, assistant de changement. |
| Synchronisation | Dossier synchronisé, réseau local Noise XX, partage ponctuel hors ligne et socle de partage signé L10, conflits archivés puis résolubles (Q9, voir la ligne « Conflits et doublons »), rotation de clés. WebDAV phase 1 desktop : voir la ligne dédiée ci-dessous. |
| Extension | Chromium, Firefox construit, menu inline, enregistrement/mise à jour, cartes, identités, TOTP, passkeys, autofill au chargement (réarmé après navigation SPA depuis la 0.18.0, une fois par visite d’URL), détection et remplissage dans les shadow roots ouverts (0.18.0), panneau latéral Chromium/Firefox, pont natif macOS/Linux. |
| Desktop | macOS universel, Touch ID + Windows Hello, barre de menus, auto-type, verrouillage système, mises à jour signées, mode voyage. |
| Développeurs | CLI (dont `coffre scan` Q11 en lecture seule depuis la 0.18.0, `--import` reporté), agent SSH, génération `ssh-config` par hôte durcie (X10/AUD-110, 0.18.0), signature Git, `coffre run`, exports CXF/KDBX/CSV. |
| Qualité | Tests Vitest, Playwright Chromium/WebKit, smoke extension, Rust, SBOM, builds reproductibles, bêta par PR, release stable ; `bun audit` et `cargo audit`/`cargo deny` à zéro vulnérabilité en 0.18.0, test du verrouillage système (`VaultProvider.systemLock.test.ts`) corrigé en 0.18.0. |
| Android (0.18.0) | Application livrée en 0.18.0 (bêta signée, hors Play Store) : déverrouillage biométrique par empreinte (clé chiffrée Android Keystore via `biometricCipher`), autofill web Android 8+ (cache en mémoire expirant au verrouillage, désactivé par défaut), blocage des captures par `FLAG_SECURE` par défaut (désactivable), mises à jour intégrées par APK signé (SHA-256 puis installateur système, aucune installation silencieuse), coque mobile refondue, APK bêta à chaque PR interne. Passkeys mobiles : connexion fusionnée après la 0.18.0 (PR #166), création non livrée (M18). |
| Synchronisation WebDAV (phase 1, 0.18.0) | Desktop uniquement et opt-in : fichiers `.coffre` chiffrés vers le WebDAV de l’utilisateur (`PROPFIND`/`GET`/`PUT` conditionnel, ETag/`If-Match`, conflit 412 sans écrasement), identifiants chiffrés dans le sidecar `webdavCredentials` (manifeste 3). **Partiel explicite** : les blobs (pièces jointes) ne sont pas synchronisés via WebDAV et aucun test sur serveur WebDAV réel n’est documenté. |
| Conflits et doublons (0.18.0) | Conflits de synchronisation visibles et résolubles (Q9 : marqueur sur la version gagnante, comparaison, restauration ou choix champ par champ, historique réversible) ; fusion réversible des doublons (C08) depuis le tableau de bord Sécurité, refusée si une passkey est impliquée. |
| Packaging Linux (0.18.0) | Manifestes Flatpak et Snap dans `packaging/` (M17, confinement sandbox, auto-mise à jour désactivée dans les builds sandbox). **Non validés sur Linux** : la machine de développement est macOS. |

### 2.2 Ce qui manque ou reste partiel

| Manque | Statut | Impact |
| --- | --- | --- |
| Passkeys Android (Credential Manager) | Connexion fusionnée après la 0.18.0 (PR #166) ; création (M18) et validation sur appareil à faire | Très haut |
| Application iOS / AutoFill système Apple | Absent ; hors programme sans compte Apple développeur (aucun achat) | Très haut |
| Safari / AutoFill système macOS/iOS | Absent ; bloqué par compte Apple | Très haut |
| Publication Firefox / Chrome Web Store / Edge / Play Store | Paquets, APK bêta signé et fiche prêts ; aucune soumission faite (Chrome/Firefox/Play non soumis ; comptes requis) | Haut |
| Corpus de détection de formulaires | Partiel : corpus JSDOM E12 livré (50 pages, 100 %) et shadow roots ouverts traités en 0.18.0 ; iframes, échantillon en navigateur réel et shadow roots fermés (indétectables par construction) restent ouverts | Moyen |
| Pont natif Windows | Absent (M09) | Haut |
| Linux Secret Service | Absent (M13) | Moyen |
| Validation Windows/Linux/Intel et appareils réels | Builds CI seulement pour Windows/Linux/Intel ; validation Android documentée sur émulateur, appareil physique restant à valider | Haut |
| Audit externe | Absent ; périmètre, menace et appel d’offres prêts | Critique pour la confiance |
| Notarisation / Developer ID | Absent (compte Apple) | Haut (installation) |
| Partage familial/équipe en temps réel | Partiel : socle de partage signé L10 livré (identités, paquets signés, bundles par dossier, rôles, révocation par rotation, accès d’urgence) ; coffres familiaux/équipe vivants au-delà du partage signé par dossier absents | Très haut |
| Sync WebDAV complète / S3 / Nextcloud | Partiel : WebDAV phase 1 desktop (fichiers seulement, blobs non synchronisés, aucun test sur serveur réel documenté) ; S3 et Nextcloud absents | Haut (différenciation) |
| CXP (passkeys portables) | CXF fichier seulement ; CXP différé (spec instable) | Haut |
| Passkey unlock / cross-device | Partiel (PRF matériel) | Moyen |
| Alertes de fuite email / dark web | HIBP mots de passe seulement | Moyen |
| Alias email en ligne | SimpleLogin et addy.io livrés ; Fastmail préparé | Faible |
| i18n complète (Rust, langues) | Erreurs natives FR/EN ; autres langues à faire | Moyen |
| Accessibilité certifiée WCAG 2.2 AA | Automatisée A/AA/WCAG 2.2 ; validation lecteur d’écran à faire | Moyen |
| SSO / SCIM / administration | Absent | Haut pour l’entreprise |
| Monitoring de corruption / crash opt-in | Absent | Moyen |
| Site docs / support / statut | Absent | Moyen |

### 2.3 Dette de validation

Ces points ne sont pas des fonctionnalités, mais ils bloquent la promesse « ça marche partout » :

- exécution réelle sur Windows 10/11 et Linux GNOME/KDE ;
- exécution sur Mac Intel ;
- Firefox réel (installation, autofill, passkeys) ;
- Orion et navigateurs Chromium secondaires ;
- deux machines pour la sync LAN et les blobs ;
- permissions système macOS (Accessibilité, Touch ID) ;
- Wayland pour l’auto-type ;
- mobile réel (appareil physique Android à valider : seul l’émulateur Android 15 est documenté) ;
- serveur WebDAV réel (phase 1 : aucun test sur serveur réel documenté) ;
- builds Linux réels pour Flatpak/Snap (manifestes livrés en 0.18.0, non validés sur Linux) ;
- audit externe.

### 2.4 Dette technique connue

- messages Rust autres que les erreurs de commandes natives encore en français seulement (les erreurs natives sont traduites FR/EN à la frontière Tauri depuis la 0.17.0) ;
- autofill au chargement : réarmé après navigation SPA depuis la 0.18.0, mais limité aux shadow roots ouverts — les shadow roots fermés restent indétectables par construction ;
- pas de CXP ;
- clés SSH FIDO2 (`sk-ssh-*`) refusées ;
- déverrouillage du CLI par l’application : livré sur macOS et Linux après la 0.18.0, absent sur Windows ;
- imports chiffrés (Bitwarden, Dashlane) non pris en charge ; `.1pux` importé sans ses pièces jointes ;
- limites de pièces jointes (5 Mo/fichier) et streaming/aperçu des gros blobs à revoir ;
- recherche et rendu à optimiser sur les très gros coffres (virtualisation complète restante).

---

## 3. Benchmark concurrentiel

> **Avertissement.** Ce tableau est un benchmark indicatif des offres grand public et payantes en 2026. Les plans, les plateformes et les fonctions changent vite ; toute affirmation commerciale doit être revérifiée avant publication.

### 3.1 Table stakes : ce que les meilleurs ont et que Coffre doit avoir

- autofill navigateur et mobile ;
- passkeys (création, stockage, synchronisation, portabilité) ;
- applications macOS, Windows, Linux, iOS, Android ;
- partage famille/équipe avec permissions ;
- surveillance des fuites et santé des mots de passe ;
- import/export large ;
- 2FA/TOTP, clés de sécurité, récupération ;
- support et documentation ;
- audit externe et conformité.

### 3.2 Matrice

Légende : ✅ présent, 🟡 partiel/limité, ❌ absent, 🔒 bloqué par une dépendance externe.

| Fonction | Coffre | 1Password | Bitwarden | Dashlane | Proton Pass | NordPass |
| --- | --- | --- | --- | --- | --- | --- |
| Chiffrement zero-knowledge | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Clients open source | ✅ | ❌ | ✅ | ❌ | ✅ | ❌ |
| Format ouvert / portabilité | ✅ | 🟡 | 🟡 | 🟡 | 🟡 | 🟡 |
| Sans compte ni cloud obligatoire | ✅ | ❌ | 🟡 | ❌ | ❌ | ❌ |
| Sync dossier / LAN | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Sync WebDAV/S3 utilisateur | 🟡 | ❌ | ❌ | ❌ | ❌ | ❌ |
| Extension Chromium | 🟡 | ✅ | ✅ | ✅ | ✅ | ✅ |
| Extension Firefox | 🟡 | ✅ | ✅ | ✅ | ✅ | ✅ |
| Extension Safari | ❌ | ✅ | 🟡 | ✅ | 🟡 | ✅ |
| Remplissage au chargement | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Panneau latéral | ✅ | 🟡 | 🟡 | 🟡 | 🟡 | 🟡 |
| Passkeys création/usage | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Portabilité CXP | ❌ | 🟡 | ✅ | ✅ | 🟡 | 🟡 |
| Déverrouillage par passkey | 🟡 | 🟡 | ✅ | 🟡 | 🟡 | 🟡 |
| Applications mobiles | 🟡 | ✅ | ✅ | ✅ | ✅ | ✅ |
| AutoFill mobile | 🟡 | ✅ | ✅ | ✅ | ✅ | ✅ |
| AutoFill système macOS/iOS | 🔒 | ✅ | 🟡 | ✅ | 🟡 | 🟡 |
| Windows Hello / biométrie | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Partage famille | 🟡 | ✅ | ✅ | ✅ | ✅ | ✅ |
| Équipes, rôles, collections | ❌ | ✅ | ✅ | ✅ | 🟡 | ✅ |
| SSO / SCIM | ❌ | ✅ | ✅ | ✅ | 🟡 | ✅ |
| Self-host | ✅ | ❌ | ✅ | ❌ | ❌ | ❌ |
| Accès d’urgence / contact | 🟡 | ✅ | ✅ | 🟡 | ✅ | 🟡 |
| Surveillance fuites mots de passe | 🟡 | ✅ | ✅ | ✅ | ✅ | ✅ |
| Dark web / identité | ❌ | 🟡 | 🟡 | ✅ | ✅ | ✅ |
| Alias email | 🟡 | ❌ | ❌ | ❌ | ✅ | 🟡 |
| TOTP | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Clés de sécurité / PRF | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Agent SSH / signature Git | ✅ | ✅ | ✅ | 🟡 | 🟡 | ❌ |
| CLI / secrets manager | ✅ | ✅ | ✅ | ❌ | 🟡 | ❌ |
| Intégrations CI/CD | 🟡 | 🟡 | ✅ | ❌ | 🟡 | ❌ |
| Mode voyage | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| Accès hors ligne | ✅ | 🟡 | 🟡 | 🟡 | 🟡 | ✅ |
| Journal d’audit | 🟡 | ✅ | ✅ | ✅ | 🟡 | ✅ |
| Audit externe publié | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Builds reproductibles / SBOM | ✅ | ❌ | 🟡 | ❌ | ❌ | ❌ |
| Accessibilité WCAG | 🟡 | ✅ | ✅ | ✅ | 🟡 | 🟡 |
| i18n | 🟡 | ✅ | ✅ | ✅ | ✅ | ✅ |
| Installateurs notariés | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ |
| VPN intégré | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ |
| Monitoring AI / agents | ❌ | 🟡 | ✅ | 🟡 | ❌ | ❌ |

### 3.3 Constats de décembre 2026

| Constat | Conséquence ici |
| --- | --- |
| 1Password propose d’office la passkey quand le compte en a une, et signale les champs manquants d’un compte ([octobre 2026](https://www.1password.community/announcements-52/october-2026-at-1password-personal-ai-agent-integrations-login-item-improvements-and-more-25947)) | A18 |
| 1Password bloque son coffre quand un agent IA pilote le navigateur ([juillet 2026](https://1password.com/press/2026/july/1password-for-claude)) | P17 |
| Bitwarden refait son interface et ajoute l’archivage et les rapports dans l’extension ([bilan 2026](https://bitwarden.com/blog/bitwarden-2026-product-roundup/)) | U14 à U19, C13 |
| Proton Pass a mis les iframes et les dossiers à son programme ([feuille de route 2026](https://proton.me/blog/pass-roadmap-spring-summer-2026)) | A17, C01 |
| Plusieurs gestionnaires ont été exposés au détournement de clic en 2025 ([CERT/CC](https://kb.cert.org/vuls/id/516608)) | P16 |
| Ceux qui changent de gestionnaire le font surtout pour des raisons d’usage, et déplacent souvent leurs comptes à la main ([ACM CCS 2023, 54 personnes](https://par.nsf.gov/biblio/10520326)) | U01, E06 |

### 3.4 Où Coffre peut gagner

1. **Propriété et portabilité** : aucun concurrent cloud ne peut offrir un coffre entièrement local avec sync au choix et sortie CXP/KDBX.
2. **Transparence de build** : reproductibilité, SBOM, code ouvert, audit publié.
3. **Développeurs** : SSH, Git, CLI, secrets de CI dans le même produit, sans serveur obligatoire.
4. **Récupération** : Shamir + kit papier + phrase + contact d’urgence, plus complet que la plupart.
5. **Vie privée** : pas de télémétrie, pas de scan dark web intrusif, réseau opt-in.

### 3.5 Où Coffre ne doit pas aller

- **VPN intégré** : hors périmètre, mieux vaut une intégration propre avec le VPN de l’utilisateur.
- **Cloud propriétaire obligatoire** : contraire à la promesse.
- **Télémétrie publicitaire** : jamais.
- **Scan dark web non consenti** : uniquement opt-in, avec explication du trade-off.
- **Crypto maison non auditée** : aucune.
- **Mobile “plus tard” indéfiniment** : c’est un prérequis de parité.

---

## 4. Stratégie produit

### 4.1 Positionnement

> **Coffre — le coffre que vous possédez vraiment.**  
> Aussi pratique qu’1Password, aussi ouvert que Bitwarden, aussi portable qu’un fichier KeePass, avec les outils des développeurs et la transparence du logiciel libre.

### 4.2 Personas

| Persona | Besoin principal | Fonctions gagnantes |
| --- | --- | --- |
| Particulier privacy-first | Ne pas confier ses secrets à un cloud | Local-first, sync dossier/LAN, audit, export |
| Famille | Partager sans perdre le contrôle | Coffres partagés, rôles, urgence, héritage |
| Développeur | Ne plus mettre de secrets dans `.env` | CLI, SSH, Git, `coffre scan`, CI |
| Petite équipe | Gérer les accès sans SaaS lourd | Sync utilisateur, rôles, audit, self-host |
| Entreprise | Conformité et gouvernance | SSO/SCIM, politiques, SIEM, audit, SLA |
| Migrateur | Quitter 1Password/Bitwarden/Dashlane | Import direct, CXP, KDBX, CXF |

### 4.3 Piliers

1. **Coffre & confort** : recherche, organisation, génération, TOTP, notes, pièces jointes.
2. **Remplissage & passkeys** : navigateur, OS, mobile, desktop.
3. **Synchronisation & partage** : dossier, LAN, WebDAV/S3, famille, équipes.
4. **Sécurité & confiance** : crypto, audit, récupération, post-quantique.
5. **Plateformes** : macOS, Windows, Linux, Android, iOS, Web, CLI.
6. **Développeurs & entreprise** : SSH, CI, secrets, SSO, SCIM, audit.
7. **Écosystème & migration** : imports, exports, alias, stores, API.
8. **Qualité & opérations** : CI, releases, support, docs, accessibilité.

### 4.4 Indicateurs

| Indicateur | Cible 1.0 |
| --- | --- |
| Taux de succès autofill sur corpus | ≥ 98 % |
| Taux de succès passkey (création + assertion) | ≥ 99 % |
| Déverrouillage p95 | < 2 s (coffre 10 000 éléments) |
| Recherche p95 | < 100 ms |
| Sessions sans crash | ≥ 99,5 % |
| Violations WCAG A/AA détectées | 0 sur les écrans principaux |
| Findings critiques/hauts d’audit | 0 |
| Couverture des tests unitaires `src/lib` | ≥ 85 % |
| Migration 1Password/Bitwarden réussie | ≥ 99 % des éléments supportés |
| Temps de première configuration | < 5 min |

### 4.5 Modèle économique et gouvernance

La fonctionnalité ne suffit pas : un projet qui veut dépasser les grands doit être finançable et crédible dans la durée.

- **Cœur open source GPL-3.0** : individus, associations, auto-hébergement personnel.
- **Offre famille** : confort de partage, support, sauvegardes guidées ; pas de cloud Coffre obligatoire.
- **Offre équipe/entreprise** : self-host, SSO/SCIM, audit, support, licences commerciales.
- **Support et intégrations** : contrats de support, migrations assistées, audits de déploiement.
- **Aucune publicité, aucune revente de données, aucune télémétrie par défaut.**
- **Gouvernance** : roadmap publique, RFC pour les changements de format/protocole, politique de sécurité, code de conduite, divulgation responsable.

Le financement doit rester aligné avec la promesse : l’utilisateur paie pour le support, la gouvernance et les fonctions d’équipe, jamais pour que ses secrets soient exploités.

---

## 5. Roadmap par horizons

### 5.1 Versions livrées

Le détail est dans [CHANGELOG.md](../CHANGELOG.md).

| Version | Date | Apport | Écart avec l’objectif |
| --- | --- | --- | --- |
| 0.16.0 | 13 novembre 2026 | Remplissage au chargement, fiabilité | — |
| 0.17.0 | 21 novembre 2026 | Panneau latéral, corpus, CXF complet, Android alpha | Extension publiée sur aucun store ; CXP reporté |
| 0.18.0 | 10 décembre 2026 | Application Android, WebDAV phase 1, conflits, doublons | Pas de Play Store ; passkeys Android fusionnées après la release ; appareils réels peu testés |

### 5.2 `0.18.x` et `0.19.0` — Le quotidien sans défaut

**Objectif :** rendre fiables et rapides les gestes de tous les jours, avant
d’ajouter de nouvelles surfaces.

- Remplissage sûr, connexions en deux étapes, vrai navigateur.
- Interface plus calme, gestes au clavier, démarrage plus léger.
- Migration depuis Bitwarden et 1Password sans perte.

**Sortie :** vagues 1 à 3 de [TACHES.md § 3](TACHES.md) livrées.

### 5.3 `0.19.x` — Partage et synchronisation utilisateur (mois 4–6)

**Objectif :** transformer Coffre en outil familial et multi-appareils sans cloud Coffre.

- **WebDAV phase 2 en tête** : synchroniser aussi les blobs (pièces jointes) et valider sur un serveur WebDAV réel (la phase 1 desktop/fichiers de la 0.18.0 ne couvre ni les blobs ni un serveur réel).
- Puis S3-compatible et Nextcloud, au-dessus du même transport utilisateur.
- Coffres partagés temps réel : clés de groupe, enveloppes par membre, rôles (au-delà du socle de partage signé L10 déjà livré par dossier).
- Invitations par fichier/QR/lien, révocation et rotation de clé.
- Contact d’urgence et héritage.
- Résolution visuelle des conflits : livrée en 0.18.0 pour la synchronisation par fichier (Q9) ; reste à l’étendre/la valider avec WebDAV phase 2.
- Partage de lien chiffré, avec expiration, via stockage utilisateur.
- Journal d’audit partagé et export.
- **Hubs d’entreprise ou de personne** : regrouper les éléments associés d’une
  société, d’un projet ou d’une famille dans une vue unique.

**Sortie :** famille utilisable, sync distante sans serveur Coffre.

### 5.4 `0.20.0` — Équipes et développeurs (mois 6–8)

**Objectif :** adresser les équipes et les développeurs, sans trahir le local-first.

- Groupes, collections, rôles, politiques.
- SSO/OIDC pour un service self-hosted optionnel.
- SCIM et annuaire.
- Audit SIEM, webhooks, export.
- `coffre scan`, intégrations GitHub/GitLab/Jenkins, Kubernetes, Terraform.
- Comptes machine, tokens scopés, approbations.
- MCP / accès agents avec validation humaine.
- Rotation de secrets et baux d’accès (phase 1).

**Sortie :** 0.20.0 stable, offre équipe self-hosted, secrets manager minimal.

### 5.5 `1.0.0` — Socle audité (mois 8–12)

**Objectif :** version de référence, auditable et distribuable largement.

- Audit externe complet et corrections.
- Notarisation Developer ID (si compte Apple) et signature Windows.
- iOS et AutoFill système (si compte Apple).
- Windows Hello, Secure Enclave, Keystore Android.
- CXP bidirectionnel mature.
- Crypto post-quantique hybride (X25519+ML-KEM, Ed25519+ML-DSA).
- WCAG 2.2 AA vérifié, i18n élargie.
- Support, docs, statut, politique de sécurité.
- Performance et stabilité sur 100 000 éléments.

**Sortie :** 1.0.0, audit publié, installateurs signés, mobile et desktop couverts.

### 5.6 Après 1.0 — Moonshots

- Identité décentralisée et passkey-only.
- PAM léger : baux, approbations, rotation automatisée.
- Accès agent IA avec preuve d’usage.
- Sync P2P Internet sans relais.
- Conformité SOC 2 / ISO 27001 / FedRAMP selon marché.
- Hardware wallet / secure element externe.
- Marché de plugins communautaires (avec bac à sable).

---

## 6. Planning et ressources

### 6.1 Scénarios

| Scénario | Équipe | 0.16 | 0.17 | 0.18 | 0.19 | 0.20 | 1.0 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Solo | 1 dev | 3 sem. | 2 mois | 4 mois | 3 mois | 3 mois | +6 mois |
| Petit | 2–3 devs | 2 sem. | 6 sem. | 3 mois | 2 mois | 2 mois | +4 mois |
| Équipe | 4–6 devs | 2 sem. | 4 sem. | 2 mois | 6 sem. | 6 sem. | +3 mois |

Le chemin critique est : **Android → AutoFill/passkeys → sync/partage → audit → iOS/AutoFill système**. Le reste peut avancer en parallèle.

### 6.2 Budget externe

| Poste | Coût indicatif |
| --- | --- |
| Apple Developer | 99 $/an |
| Google Play | 25 $ une fois |
| Certificat Windows | 200–500 $/an |
| Audit externe | 40 000–70 000 € (périmètre complet + retest) |
| Matériel de test (Android, Windows, Linux) | 1 500–3 000 $ |
| Bug bounty | variable |
| Support/CI | variable |

### 6.3 Portes de décision

1. **Compte Apple** : sans lui, pas de Safari/AutoFill/iOS distribuable. Décider avant 1.0.
2. **Audit externe** : budget et périmètre à figer avant 0.17.
3. **Android** : choix Tauri vs natif avant 0.18.
4. **Cloud** : confirmer le non-goal du cloud Coffre ; seulement du stockage utilisateur.
5. **Équipe** : SSO/SCIM seulement si offre entreprise validée.

---

## 7. Risques et parades

| Risque | Probabilité | Impact | Parade |
| --- | --- | --- | --- |
| Compte Apple absent | Haute | Très haut | Documenter, prioriser Android, PWA mobile |
| Audit coûteux | Moyenne | Haut | Audit ciblé crypto/parsers/sync, financement |
| Mobile sous-estimé | Haute | Très haut | Recruter/planifier 3–4 mois, commencer Android |
| Sync/conflits complexes | Haute | Haut | Design v5, tests 3 appareils, conflits visibles |
| Fuite de secret dans logs | Moyenne | Critique | Redaction, tests, revue, pas de télémétrie |
| Scope creep | Haute | Haut | Un lot = une PR, backlog priorisé |
| Runners macOS saturés | Moyenne | Moyen | Cross-compilation Intel, files d’attente |
| Support utilisateurs | Moyenne | Moyen | Docs, FAQ, diagnostics, communauté |
| Dépendance à un fournisseur | Moyenne | Moyen | Interfaces abstraites, formats ouverts |
| Régression de format | Faible | Critique | Vecteurs, migrations, audit, tests croisés |

---

## 8. Annexes

### 8.1 Glossaire

- **CXP** : Credential Exchange Protocol, transfert chiffré de credentials entre gestionnaires.
- **CXF** : Credential Exchange Format, représentation JSON normalisée.
- **PRF** : Pseudo-Random Function WebAuthn, utilisée pour déverrouiller un coffre.
- **KDBX** : format KeePass 4.
- **Argon2id** : fonction de dérivation de clé.
- **Zero-knowledge** : le serveur ne voit jamais les secrets en clair.
- **Local-first** : les données vivent d’abord chez l’utilisateur.

### 8.2 Références

- 1Password, fonctionnalités et SSH agent : <https://1password.com/features>
- Bitwarden, nouveautés 2026 et CXP : <https://bitwarden.com/blog/bitwarden-2026-product-roundup/>
- Dashlane, export CXP : <https://support.dashlane.com/hc/en-us/articles/32907864739474>
- Proton Pass : <https://proton.me/pass>
- NordPass / Dashlane, comparaison 2026 : <https://cybernews.com/password-managers/nordpass-vs-dashlane/>
- FIDO Alliance, CXF : <https://fidoalliance.org/specs/cx/cxf-v1.0-ps-errata-20260309.html>
- FIDO Alliance, CXP : <https://fidoalliance.org/specs/cx/cxp-v1.0-wd-20241003.html>

### 8.3 Règle de mise à jour

Cette roadmap est révisée :

- après chaque release mineure ;
- après chaque audit ;
- lorsqu’une dépendance externe change (Apple, Google, stores) ;
- lorsqu’un concurrent livre une fonction qui change la parité.

La version datée du document doit rester cohérente avec `CHANGELOG.md` et `docs/VERSIONING.md`.
