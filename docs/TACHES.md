# Tâches Coffre — le suivi unique

**Tout ce qui est à faire, en attente ou livré est ici, et nulle part ailleurs.**
La direction et le pourquoi sont dans [ROADMAP.md](ROADMAP.md). Les règles de
travail sont dans [AGENTS.md](../AGENTS.md).

Tableau vérifié dans le code et les PR le 10 décembre 2026.

---

## 1. Comment suivre

| Question | Où regarder |
| --- | --- |
| Que faire ensuite ? | § 3, les vagues |
| Où en est une tâche ? | § 4, sa ligne |
| Qui travaille sur quoi **maintenant** ? | Les PR ouvertes : leur titre commence par `[ID]` |
| Que faut-il faire exactement ? | § 5, sa fiche |
| Qu’attend-on du mainteneur ? | § 7 |

```bash
gh pr list --state open --search "U14 in:title"
```

**Statuts**

| Statut | Sens |
| --- | --- |
| À faire | Peut être confiée, si ses dépendances sont fusionnées |
| Bloqué | Attend une décision, un compte, un appareil ou une autre tâche |
| Plus tard | Retenue, mais pas maintenant |
| Livré | Fusionnée dans `main`. Une validation manquante est notée sur la ligne |
| Exclu | Ne pas commencer |

Il n’y a pas de statut « En cours » : il resterait invisible tant que la PR n’est
pas fusionnée. **La PR en brouillon fait foi.**

**Règles de suivi**

1. Une tâche = un numéro = une PR `[ID] …` ouverte **dès le début**, en
   brouillon. Une tâche de taille L peut avoir plusieurs PR.
2. La PR qui livre passe **sa ligne** du § 4 à **Livré** dans la PR elle-même :
   version visée, numéro de PR, reste. Aucun autre statut (« En relecture »,
   « En cours »…). La ligne devient vraie à la fusion.
3. Une PR de tâche porte **toujours** le label `full-ci`, dès son ouverture.
4. Une tâche livrée garde sa ligne ; sa fiche du § 5 est retirée. L’historique
   Git la conserve.
5. Une nouvelle idée devient une ligne ici. **Pas de nouveau fichier de plan ni
   de prompt.**
6. Un numéro n’est jamais réutilisé.
7. La feuille de route n’est révisée qu’après une release.

**Priorités** : P0 d’abord, P1 fort impact, P2 confort, P3 exploration.
**Tailles** : S une PR courte, M une PR moyenne, L plusieurs PR, XL à découper.

---

## 2. Confier une tâche à un agent

Copier ce texte et remplacer `<TÂCHE>` par **un seul** numéro. Si la tâche n’a
pas de fiche au § 5, demander d’abord à l’agent de la rédiger.

```text
Tu travailles sur Coffre, un gestionnaire de mots de passe local-first
(dépôt 1wxxhktop/coffre). Ta mission : la tâche <TÂCHE> de
docs/TACHES.md, et seulement celle-là.

Avant d’écrire du code :
1. Lis AGENTS.md en entier : ses règles priment sur tes habitudes.
2. Lis docs/TACHES.md (§ 1 à § 3, la ligne et la fiche de ta tâche) et les
   documents qu’elle cite. Pour l’interface, lis aussi docs/DESIGN.md.
3. Pars du dernier origin/main, dans un worktree à toi. Vérifie que les tâches
   dont dépend la tienne sont fusionnées et qu’aucune PR ouverte ne touche la
   même piste. Sinon, arrête-toi et dis-le-moi.
4. Prouve que le manque existe encore : test qui échoue, mesure ou capture. S’il
   est déjà comblé, dis-le au lieu de le refaire.
5. Ouvre tout de suite une PR en brouillon avec [<TÂCHE>] au début du titre et
   le label full-ci : c’est elle qui montre aux autres que la tâche est prise.

Si la fiche ou le tableau indique « Accord » ou une maquette, montre-la-moi
(ou la note de conception) et attends ma réponse avant de coder.

Pendant le travail :
- reste dans les fichiers de ta piste ; si tu dois en sortir, dis pourquoi ;
- ne change ni le format .coffre ni les protocoles, n’ajoute aucune requête
  réseau active par défaut, n’enlève aucune fonction, sauf accord de ma part ;
- mesure les temps sur une machine au repos, et donne la machine et la méthode ;
- une faille de sécurité grave se signale à moi en privé, jamais dans une PR ou
  une issue publique avant son correctif.

Pour finir :
- lance les vérifications de AGENTS.md § 4 ;
- remplis la PR avec le modèle, des captures avant et après si l’interface
  change, et la section « Non vérifié » ; vérifie que le label full-ci est
  bien là ;
- dans la PR elle-même, mets à jour CHANGELOG.md (Non publié) et passe la
  ligne de ta tâche dans docs/TACHES.md à « Livré » : version visée, numéro
  de PR, ce qui reste. N’utilise aucun autre statut ;
- nettoie tes caches de build ;
- ne fusionne pas : donne-moi le lien de la PR et attends mon accord.
```

---

## 3. Ordre de travail

```text
Vague 1   P16 ─► A09                 U14                 O11
Vague 2   P20 ─► P19 ─► A17 ─► A16   U15 ─► U16 ─► U17   U20 ─► U22 ─► U21
Vague 3   E06 ─► E05 ─► U01          U18 ─► U19          U26 ─► U27
Vague 4   P18 ─► P14                 S01 ─► S03          M18 ─► M19
Vague 5   M09, A18, U23, U24, U29, O12, S16, O01, puis les P2
```

Les colonnes sont des agents ; les lignes se suivent. Une vague commence quand
la précédente est fusionnée.

| Piste | Fichiers qui lui appartiennent |
| --- | --- |
| R — remplissage | `extension/`, `e2e/corpus/` |
| A — fiche | `ItemDialog.tsx`, `ItemRow.tsx` |
| B — accueil | `Dashboard.tsx`, `Sidebar.tsx`, `AuthScreen.tsx` |
| C — liste et clavier | `VaultApp.tsx`, `CommandPalette.tsx`, `palette.ts`, `vaultSearch.ts` |
| V — vitesse | `vite.config.ts`, `scripts/`, `i18n*.ts`, `security.ts` |
| I — imports | `import.ts`, `onePassword.ts`, `SettingsDialog.tsx` |
| S — sécurité | `parserFuzz.test.ts`, `src-tauri/crates/coffre-core/fuzz`, tests |
| N — synchronisation | `sync*.ts`, WebDAV côté Rust |
| M — Android | `src-tauri/gen/android/` |
| Q, D — qualité, documentation | `e2e/`, `docs/` |

**Trois agents au maximum en même temps, une seule tâche à la fois par piste.**
U01 touche aussi l’accueil : la lancer après U18. U26 déplace des textes traduits : prévenir les autres agents.

### Règles communes

1. [AGENTS.md](../AGENTS.md) s’applique en entier.
2. **Vérifier avant de coder** que le manque existe encore. Plusieurs lignes du
   backlog ont été livrées sans être cochées.
3. **Pas de changement du format `.coffre` ni des protocoles** sans note de
   conception acceptée par le mainteneur.
4. **Aucun achat, aucun compte payant.** Aucune nouvelle requête réseau active
   par défaut.
5. Une nouvelle dépendance se justifie dans la PR : poids, licence, entretien.
6. Ce qui demande un vrai appareil va dans « Non vérifié » et dans la recette du
   § 7. Un émulateur ne le remplace pas.

### Règles de sécurité à ne pas perdre

- **Extension** : aucun identifiant stocké durablement ; un secret en transit
  reste en mémoire (`storage.session`), peu de temps. Toute interface dans une
  page vit dans une iframe d’extension. Le mot de passe maître n’y est jamais
  saisi. L’état utile doit survivre à l’arrêt du service worker.
- **Permissions** : toute nouvelle permission est justifiée dans la PR et dans
  [SECURITY.md](SECURITY.md). L’accès aux sites reste facultatif.
- **Données** : tout ce qui révèle des usages va dans le contenu chiffré du
  coffre, jamais en clair ni dans `localStorage`.
- **Format** : schéma, migration, fichiers de test et vecteurs Rust ensemble.
- **Jeux de données** : embarqués, datés, licence citée dans `NOTICE`, jamais
  téléchargés à l’exécution.
- **Domaines** : une seule règle de correspondance, identique dans l’application,
  l’extension et Rust, avec des vecteurs de test communs.
- **Verrouillage** : il coupe aussi l’accès de l’extension, du CLI et d’Android.

### Règles d’interface (U14 à U19)

1. Maquette en clair et sombre, en bureau et en 390 px, **avant** de coder U15,
   U16, U18 et U19.
2. Une action déplacée reste accessible au clavier et garde son nom.
3. Aucun changement du calcul du score de sécurité.
4. Captures avant et après : 1366 × 860 et 390 × 844, dans les deux thèmes.

---

## 4. Tableau de suivi

### Coffre

| ID | Tâche | Priorité | Version | Taille | Statut | PR ou reste à faire |
| --- | --- | --- | --- | --- | --- | --- |
| C06 | Limites de pièces jointes augmentées + streaming UI | P1 | 0.19 | M | À faire | Limite actuelle : 5 Mo par fichier |
| C01 | Dossiers imbriqués et collections | P2 | 0.19 | M | À faire | Accord sur le format d’abord |
| C02 | Champs personnalisés supplémentaires (fichier, référence, couleur) | P2 | 0.19 | M | À faire | — |
| C03 | Modèles de notes et d’éléments partagés | P2 | 0.20 | M | À faire | — |
| C09 | Archivage et corbeille par coffre | P2 | 0.19 | S | À faire | — |
| C10 | Historique de versions avec diff visuel | P2 | 0.20 | M | À faire | — |
| C11 | Épinglage et accès rapide personnalisable | P2 | 0.19 | S | À faire | — |
| C12 | Modèles de générateur par site | P2 | 0.19 | S | À faire | — |
| C13 | Archivage d’un élément (note de conception avec C01) | P2 | — | M | À faire | Accord sur le format d’abord |
| C07 | Recherche plein texte dans les pièces jointes (OCR local opt-in) | P3 | — | L | Plus tard | — |
| C04 | Notes Markdown | P1 | 0.17.0 | S | Livré | #149 |
| C05 | Aperçu intégré des pièces jointes (PDF, images, texte) | P1 | 0.10.0 | M | Livré | Images, PDF, texte, audio, vidéo |
| C08 | Déduplication et fusion d’éléments | P1 | 0.18.0 | M | Livré | #181 |

### Remplissage et navigateur

| ID | Tâche | Priorité | Version | Taille | Statut | PR ou reste à faire |
| --- | --- | --- | --- | --- | --- | --- |
| A09 | Remplissage des formulaires multi-étapes | P0 | 0.19 | M | À faire | — |
| A16 | Menu de champ utilisable au clavier | P1 | 0.19 | S | À faire | — |
| A17 | Corpus rejoué dans un vrai navigateur, avec iframes | P1 | 0.19 | M | À faire | — |
| A18 | Passkey et méthode de connexion habituelle d’abord | P1 | 0.20 | M | À faire | — |
| A10 | Menu contextuel enrichi (copier, TOTP, alias) | P2 | 0.19 | S | À faire | Menu livré ; restent copier et code 2FA |
| A03 | Publication Chrome Web Store | P0 | — | S | Bloqué | Paquet prêt. Compte payant à décider par le mainteneur |
| A04 | Validation et publication Firefox | P0 | — | M | Bloqué | Paquet prêt. Compte gratuit à créer par le mainteneur |
| A05 | Edge Add-ons | P1 | — | S | Bloqué | Paquet prêt. Compte à créer par le mainteneur |
| A13 | AutoFill Windows (application) | P2 | — | M | Plus tard | — |
| A14 | Remplissage de fichiers / documents | P3 | — | M | Plus tard | — |
| A01 | Panneau latéral | P0 | 0.17.0 | M | Livré | #102 |
| A02 | Corpus de détection | P0 | 0.17.0 | M | Livré | #104 ; vrai navigateur : A17 |
| A07 | Autofill SPA / routes internes | P1 | 0.18.0 | M | Livré | #178 |
| A08 | Détection Shadow DOM avancée | P1 | 0.18.0 | M | Livré | #179, #190 |
| A15 | Détection de formulaire de changement de mot de passe | P1 | 0.17.0 | M | Livré | #141 |
| A06 | Safari WebExtension | P1 | — | L | Exclu | Compte Apple nécessaire |
| A11 | AutoFill système macOS/iOS | P1 | — | XL | Exclu | Compte Apple nécessaire |

### Synchronisation et partage

| ID | Tâche | Priorité | Version | Taille | Statut | PR ou reste à faire |
| --- | --- | --- | --- | --- | --- | --- |
| S01 | Sync WebDAV | P1 | 0.19 | L | À faire | Phase 1 livrée (#183) ; reste la phase 2 |
| S02 | Sync S3-compatible | P1 | 0.19 | L | À faire | — |
| S03 | Sync Nextcloud | P1 | 0.19 | M | À faire | — |
| S16 | Conception du partage familial (préalable à S06–S10) | P1 | 0.19 | M | À faire | — |
| S05 | Sync sélective par coffre | P2 | 0.19 | M | À faire | — |
| S06 | Coffres partagés famille | P1 | — | L | Bloqué | Attend S16 |
| S07 | Rôles et permissions | P1 | — | L | Bloqué | Attend S16 |
| S08 | Invitations par fichier/QR/lien | P1 | — | M | Bloqué | Attend S16 |
| S09 | Révocation et rotation de clé | P1 | — | L | Bloqué | Attend S16 |
| S10 | Contact d’urgence | P1 | — | M | Bloqué | Attend S16 |
| S12 | Groupes et collections d’équipe | P2 | — | L | Plus tard | — |
| S13 | Audit partagé et export | P2 | — | M | Plus tard | — |
| S15 | Appareils et révocation à distance | P2 | — | M | Plus tard | — |
| S14 | Sync P2P Internet | P3 | — | XL | Plus tard | — |
| S04 | Résolution visuelle des conflits | P1 | 0.18.0 | M | Livré | #180, #191 |

### Sécurité et passkeys

| ID | Tâche | Priorité | Version | Taille | Statut | PR ou reste à faire |
| --- | --- | --- | --- | --- | --- | --- |
| P16 | Menu de l’extension protégé du détournement de clic | P0 | 0.19.0 | M | Livré | #200 ; non publié. Limites restantes : `docs/SECURITY.md` § 2.9 |
| P19 | Appairage de l’extension lié aux clés | P0 | 0.19 | M | À faire | Constats EXT-02, 07, 08. Accord sur le protocole |
| P20 | Mode Web de l’extension : authentifier l’application ou le retirer | P0 | 0.19 | M | À faire | Constat EXT-03. Accord |
| P03 | Passkey unlock (PRF) | P1 | 0.19 | M | À faire | Clé matérielle (PRF) livrée ; reste le déverrouillage entre appareils |
| P04 | Transfert de passkey par QR | P1 | 0.19 | M | À faire | — |
| P09 | Secure Enclave / Windows Hello / Keystore | P1 | 0.18.0 | L | Livré | Windows Hello et Keystore Android ; Secure Enclave exclu (compte Apple) |
| P10 | Anti-hameçonnage v2 | P1 | 0.19 | M | À faire | Première version livrée ; signaux supplémentaires |
| P14 | Fuzzing des parseurs | P1 | 0.19 | M | À faire | Premier niveau livré (#115) |
| P18 | Revue d’attaque interne avant l’audit | P1 | 0.19 | M | À faire | — |
| P22 | Liste complète des suffixes publics | P1 | 0.19 | S | À faire | Liste embarquée réduite aujourd’hui |
| P06 | Santé des passkeys | P2 | 0.19 | S | À faire | « Passkey disponible » livré ; reste la liste des passkeys |
| P13 | Journal d’audit à chaîne de hachage | P2 | 0.20 | M | À faire | — |
| P17 | Prudence quand le navigateur est piloté | P2 | 0.20 | M | À faire | — |
| P21 | Alerte « code 2FA et mot de passe au même endroit » | P2 | 0.20 | S | À faire | Ancien Q6 |
| P01 | CXP import/export | P0 | — | L | Bloqué | Spécification instable |
| P07 | Audit externe | P0 | — | XL | Bloqué | Périmètre prêt (#111) ; budget à décider |
| P11 | Surveillance email/dark web opt-in | P2 | — | M | Bloqué | Le service envisagé (HIBP, e-mail) est payant, à vérifier |
| P05 | Windows passkey provider | P2 | — | L | Plus tard | Après M09 |
| P08 | Crypto post-quantique hybride | P2 | — | L | Plus tard | Après l’audit |
| P15 | Bug bounty | P2 | — | M | Plus tard | — |
| P12 | Mode contrainte / coffre leurre | P3 | — | M | Plus tard | — |
| P02 | CXF complet (tous types) | P1 | 0.17.0 | M | Livré | #114 |

### Plateformes

| ID | Tâche | Priorité | Version | Taille | Statut | PR ou reste à faire |
| --- | --- | --- | --- | --- | --- | --- |
| M09 | Windows bridge natif | P1 | 0.20 | L | À faire | Était P0 : aucune machine Windows pour le valider (M11) |
| M08 | PWA mobile améliorée (hors stores) | P1 | 0.19 | M | À faire | — |
| M13 | Linux Secret Service | P1 | 0.19 | M | À faire | — |
| M18 | Créer une passkey depuis Android | P1 | 0.19 | L | À faire | — |
| M19 | Remplissage Android : accord par proposition | P1 | 0.19 | M | À faire | — |
| M11 | Validation Windows 10/11 | P0 | — | M | Bloqué | Vraie machine nécessaire |
| M12 | Validation Linux GNOME/KDE | P0 | — | M | Bloqué | Vraie machine nécessaire |
| M04 | CXP Android | P1 | — | M | Bloqué | Attend P01 |
| M14 | macOS Intel validation | P1 | — | S | Bloqué | Vraie machine nécessaire |
| M20 | Orion validé en usage réel | P1 | 0.19 | S | Bloqué | Correctifs livrés (#130) ; essai humain nécessaire |
| M01 | Application Android | P0 | 0.18.0 | XL | Livré | 0.18.0 |
| M02 | AutoFill Android | P0 | 0.18.0 | L | Livré | #164, formulaires web ; suite : M19 |
| M03 | Passkeys Android | P0 | Non publié | L | Livré | #166, connexion ; création : M18 |
| M10 | Windows Hello | P1 | 0.10.0 | M | Livré | 0.10.0 ; à valider sur une vraie machine |
| M17 | Flatpak/Snap | P1 | 0.18.0 | M | Livré | #184 ; non validé sur Linux |
| M05 | Application iOS | P1 | — | XL | Exclu | Compte Apple nécessaire |
| M06 | AutoFill iOS | P1 | — | XL | Exclu | Compte Apple nécessaire |
| M07 | CXP iOS | P1 | — | M | Exclu | Compte Apple nécessaire |
| M15 | Signature/notarisation macOS | P1 | — | M | Exclu | Compte Apple nécessaire |
| M16 | Signature Windows | P1 | — | M | Exclu | Certificat payant |

### Développeurs

| ID | Tâche | Priorité | Version | Taille | Statut | PR ou reste à faire |
| --- | --- | --- | --- | --- | --- | --- |
| X01 | `coffre scan` | P1 | 0.19 | M | À faire | Lecture seule livrée (#176) ; reste `--import` |
| X09 | Clés SSH FIDO2 | P2 | 0.19 | M | À faire | — |
| X11 | Déverrouillage CLI socket/named pipe | P2 | 0.19 | M | À faire | macOS et Linux livrés (#193) ; reste Windows, après M09 |
| X02 | GitHub Action | P2 | — | M | Plus tard | — |
| X03 | GitLab CI | P2 | — | M | Plus tard | — |
| X04 | Jenkins | P2 | — | M | Plus tard | — |
| X05 | Kubernetes Operator | P2 | — | L | Plus tard | — |
| X06 | Terraform provider | P2 | — | M | Plus tard | — |
| X07 | Ansible | P2 | — | S | Plus tard | — |
| X08 | Comptes machine/tokens scopés | P2 | — | L | Plus tard | — |
| X12 | MCP / accès agents | P3 | — | L | Plus tard | — |
| X13 | Rotation de secrets | P3 | — | L | Plus tard | — |
| X14 | Baux d’accès et approbations | P3 | — | L | Plus tard | — |
| X10 | Génération `~/.ssh/config` | P2 | 0.18.0 | S | Livré | #177 |

### Interface, accessibilité, langues

| ID | Tâche | Priorité | Version | Taille | Statut | PR ou reste à faire |
| --- | --- | --- | --- | --- | --- | --- |
| U14 | Quatre défauts visibles (Verrouiller coupé, initiales, libellé, conseil inadapté) | P0 | 0.19.0 | S | Livré | #199 ; non publié. Réglages ouverts sur Général : #197 |
| U01 | Assistant de migration | P1 | 0.19 | M | À faire | — |
| U05 | Accessibilité WCAG 2.2 AA | P1 | — | L | Bloqué | Contrôles automatiques livrés (#112) ; attend U06 |
| U15 | Fiche : actions utiles en premier | P1 | 0.19.0 | S | Livré | #203 ; non publié. Reste : confirmer en Tauri réel le placement de « Saisie automatique » (absent du harnais web) |
| U16 | Formulaire : l’essentiel d’abord | P1 | 0.19 | M | À faire | — |
| U17 | Alertes plus calmes | P1 | 0.19 | S | À faire | — |
| U18 | Premier lancement en trois étapes (ouvre sur U01) | P1 | 0.19 | M | À faire | — |
| U19 | Accueil et barre latérale allégés | P1 | 0.19 | M | À faire | — |
| U20 | Annuler une suppression | P1 | 0.19.0 | S | Livré | #205 ; non publié |
| U21 | Copier au clavier et aide des raccourcis | P1 | 0.19 | M | À faire | — |
| U22 | Recherche qui tolère les fautes | P1 | 0.19 | S | À faire | — |
| U23 | Mini-fenêtre d’accès rapide | P1 | 0.20 | L | À faire | — |
| U24 | Ajouter la 2FA depuis une image de QR code | P1 | 0.20 | M | À faire | — |
| U26 | Démarrage plus léger | P1 | 0.19 | M | À faire | — |
| U27 | Liste fluide avec 10 000 éléments | P1 | 0.19 | L | À faire | — |
| U29 | Parcours complet sans souris | P1 | 0.20 | M | À faire | — |
| U04 | Palette de commandes enrichie | P2 | 0.19 | S | À faire | — |
| U07 | Espagnol | P2 | 0.19 | M | À faire | — |
| U08 | Allemand | P2 | 0.19 | M | À faire | — |
| U12 | Thèmes/densité/typo | P2 | 0.19 | S | À faire | — |
| U25 | Lire un mot de passe sans erreur | P2 | 0.20 | S | À faire | — |
| U28 | Analyse de sécurité hors de l’interface | P2 | 0.20 | M | À faire | — |
| U06 | Tests lecteur d’écran | P1 | — | M | Bloqué | Essai humain nécessaire |
| U09 | Portugais | P3 | — | M | Plus tard | — |
| U13 | Mode RTL | P3 | — | M | Plus tard | — |
| U10 | Messages Rust traduits | P1 | 0.17.0 | M | Livré | #143, erreurs de commandes |
| U11 | Performance unlock/recherche | P1 | 0.17.0 | M | Livré | #144, #146, #147, #150 ; suite : U26 à U28 |

### Écosystème et équipes

| ID | Tâche | Priorité | Version | Taille | Statut | PR ou reste à faire |
| --- | --- | --- | --- | --- | --- | --- |
| E05 | Import direct 1Password | P1 | 0.19 | M | À faire | `.1pux` livré ; restent les pièces jointes |
| E06 | Import direct Bitwarden | P1 | 0.19 | M | À faire | Export en clair livré ; reste l’export chiffré |
| E07 | Import direct Dashlane | P1 | 0.19 | M | À faire | — |
| E08 | Import direct Proton/Nord | P2 | 0.19 | M | À faire | — |
| E09 | Partage de lien | P2 | 0.19 | M | À faire | — |
| E03 | Alias Fastmail | P2 | — | M | Bloqué | Préparé (#185, #189) ; compte Fastmail nécessaire |
| E14 | SSO/OIDC | P2 | — | XL | Plus tard | — |
| E15 | SCIM | P2 | — | L | Plus tard | — |
| E16 | SIEM/webhooks | P2 | — | M | Plus tard | — |
| E17 | Self-host équipe | P2 | — | L | Plus tard | — |
| E10 | API locale | P3 | — | L | Plus tard | — |
| E11 | Shortcuts macOS/iOS | P3 | — | S | Plus tard | — |
| E12 | Intents Android | P3 | — | S | Plus tard | — |
| E13 | Raycast/Alfred | P3 | — | S | Plus tard | — |
| E18 | Baux/rotation de credentials | P3 | — | XL | Plus tard | — |
| E19 | SOC 2 / ISO 27001 | P3 | — | XL | Plus tard | — |
| E01 | Alias SimpleLogin | P2 | 0.10.0 | M | Livré | 0.10.0 |
| E02 | Alias Addy.io | P2 | 0.10.0 | M | Livré | 0.10.0 |
| E04 | Alias Proton | P2 | — | M | Exclu | Aucune interface publique documentée |

### Opérations

| ID | Tâche | Priorité | Version | Taille | Statut | PR ou reste à faire |
| --- | --- | --- | --- | --- | --- | --- |
| O11 | Budgets de poids et de vitesse | P0 | 0.19.0 | S | Livré | #198 ; non publié. Temps mesurés en CI sans seuil bloquant |
| O01 | Site docs | P1 | 0.19 | M | À faire | — |
| O06 | Politique de sécurité publique | P1 | 0.19 | S | À faire | — |
| O12 | Découper `ItemDialog.tsx` | P1 | 0.20 | L | À faire | — |
| O03 | Diagnostics opt-in | P2 | 0.19 | M | À faire | — |
| O13 | Découper `VaultProvider.tsx` et `background.ts` | P2 | 0.20 | L | À faire | — |
| O02 | Page statut | P2 | — | S | Plus tard | — |
| O04 | Déploiement progressif | P2 | — | M | Plus tard | — |
| O05 | Rollback de release | P2 | — | S | Plus tard | — |
| O08 | Support/SLA | P2 | — | M | Plus tard | — |
| O10 | Provenance SLSA | P2 | — | M | Plus tard | — |
| O09 | Reproductibilité mobile | P3 | — | M | Plus tard | — |

---

## 5. Fiches des tâches

Les noms de fichiers et de fonctions datent du commit `926c155`.

### Pistes A et B — Interface

#### U14 — Quatre défauts visibles

| # | Défaut constaté | Cause | Résultat attendu |
| --- | --- | --- | --- |
| 1 | « Verrouiller » est coupé de moitié en bas de la barre latérale | Trois colonnes égales dans `.sidebar__footer-actions` (`app.css`). Le bouton va jusqu’à 324 px alors que la barre s’arrête à 272 px, mesuré à 1180, 1366, 1440 et 1920 px | Bouton entièrement visible et cliquable, en français et en anglais |
| 2 | Initiales trompeuses : « Banque Postale » affiche L, « Impots.gouv » affiche G | `monogramForHost` prend l’initiale du domaine (`serviceIcons.ts`) | Initiale du **titre** ; celle du domaine seulement si le titre n’a ni lettre ni chiffre. Teinte toujours stable pour un même compte |
| 3 | Sur le tableau de bord, le lien des « Points d’attention » s’appelle « Tableau de bord » mais ouvre le bilan de sécurité | Texte en dur, non traduit (`Dashboard.tsx`) | « Voir le bilan de sécurité », traduit |
| 4 | « Changer le mot de passe » est proposé pour un compte sans 2FA au mot de passe solide | Le bouton s’affiche pour toute alerte dans `issueBanner` (`ItemDialog.tsx`) | Bouton réservé aux problèmes de mot de passe (`PASSWORD_ISSUE_CATEGORIES`) |

**Tests**

- e2e : le bord droit de « Verrouiller » ne dépasse pas celui de la barre
  latérale, à 1180, 1366 et 1920 px, dans les deux langues.
- Vitest : initiales de « Banque Postale » (B), « Impots.gouv » (I), d’un titre
  accentué et d’un titre sans lettre. Le test actuel qui attend « E » pour
  « Intranet » sur `portail.exemple.fr` doit changer : c’est le défaut corrigé.
- e2e : un compte sans 2FA au mot de passe solide ne propose pas de changer le
  mot de passe ; un compte faible le propose.

#### U15 — Fiche : actions utiles en premier

**Pourquoi**

Le bouton le plus visible d’une connexion est « Modifier », alors qu’on ouvre
une fiche surtout pour copier ou se connecter. « Alias e-mail », rarement utile,
occupe autant de place que « Copier le mot de passe ».

**Conception**

- Dans `primaryAction` et `secondaryActions` (`ItemDialog.tsx`), pour une
  connexion :
  - **action principale** : « Copier le mot de passe » ;
  - **action secondaire** : « Ouvrir le site », si une adresse sûre existe
    (`safeExternalUrl`) ;
  - « Alias e-mail » passe dans le menu « … ».
- « Modifier » **reste sur la ligne du titre à toutes les largeurs** (demande
  explicite du mainteneur), dans un style secondaire.
- Les autres actions restent sur **une seule ligne** justifiée.
- Autres types : l’action principale copie la valeur la plus utile (numéro de
  carte, clé d’API…) ; à défaut, garder l’affichage actuel.
- Édition et corbeille : inchangées.

**Critères d’acceptation**

- Copier un mot de passe demande un seul clic, sur le bouton le plus visible.
- Sans adresse, la ligne reste équilibrée, sans bouton mort.
- « Alias e-mail » reste accessible au clavier par le menu.

**Tests**

Adapter `design.spec.ts`, `comfort.spec.ts` et `accessibility.spec.ts` ; ajouter
un cas avec et un cas sans adresse.

#### U16 — Formulaire : l’essentiel d’abord

**Pourquoi**

Créer une connexion fait traverser « Coffre », « Étiquettes », puis « Rappel
d’échéance », placé **entre** l’identifiant et le mot de passe.

**Conception**

- Ordre pour une connexion : **site, titre, identifiant, mot de passe**.
- Le titre se remplit depuis le site (`github.com` → « GitHub ») tant que
  l’utilisateur ne l’a pas modifié. Calcul local, sans requête réseau.
- **À la création**, champ mot de passe vide : proposer dessous un mot de passe
  fort avec « Utiliser ». Ne **jamais** préremplir le champ : l’utilisateur
  enregistre souvent un mot de passe qui existe déjà. Rien n’est proposé en
  modification.
- Une suggestion utilisée suit l’historique du générateur, comme aujourd’hui.
- Le reste passe sous « Plus d’options » : coffre, étiquettes, rappel
  d’échéance, 2FA, champs personnalisés, notes, pièces jointes.
- En modification, « Plus d’options » est ouvert si l’un de ces champs est
  rempli : aucune donnée existante ne doit sembler avoir disparu.
- Avec plusieurs coffres, le coffre de destination reste visible sans déplier.

**Critères d’acceptation**

- Enregistrer une connexion demande au plus quatre champs, sans défiler en
  1366 × 860.
- Une erreur dans un champ replié déplie la section et y place le focus.

**Tests**

- Vitest : déduction du titre (sous-domaines, `co.uk`, adresse IP, saisie
  invalide).
- e2e : création minimale, suggestion utilisée, suggestion ignorée, modification
  d’un élément complet. Adapter `expiry-reminder.spec.ts`, `formatting.spec.ts`
  et `e2e/helpers.ts`.

#### U17 — Alertes plus calmes

**Pourquoi**

Dans le coffre de test, 9 comptes sur 10 portaient le même badge orange. Quand
tout alerte, plus rien n’alerte. Sur une fiche, la faiblesse du mot de passe est
dite trois fois : jauge, bandeau et bloc « Sécurité ».

**Conception**

- **Liste** (`ItemRow.tsx`) : badge seulement pour `breached`, `weak` et
  `reused`. Les autres catégories restent dans la fiche, le bilan de sécurité et
  les listes filtrées ouvertes depuis ce bilan.
- Le niveau se distingue par la forme ou le texte, pas par la seule couleur.
- **Fiche** : un problème de mot de passe est dit **une fois**, sous le mot de
  passe, avec **une** action principale. Le bloc « Sécurité » garde les
  informations non répétées (ancienneté, réutilisation, fuites, 2FA).
- « Sans 2FA » devient une suggestion neutre, pas une alerte orange.
- Le score et le contenu du bilan de sécurité ne changent pas.

**Critères d’acceptation**

- Un compte au mot de passe solide mais sans 2FA n’a pas de badge dans la liste.
- Un compte compromis, faible ou réutilisé en a un, lisible sans la couleur.
- Le nombre de problèmes du bilan est identique avant et après.

**Tests**

Vitest pour le choix des badges ; e2e dans `security-dashboard.spec.ts` et
`comfort.spec.ts` ; axe dans les deux thèmes.

#### U18 — Premier lancement en trois étapes

Sert de point d’entrée à **U01**
(assistant de migration).

**Pourquoi**

L’accueil d’un coffre vide affiche des zéros et un anneau vert sans valeur. Il
ne propose pas d’importer ses mots de passe, alors que c’est la première chose
que fait quelqu’un qui change de gestionnaire.

**Conception**

- Tant que le coffre est vide, `Dashboard.tsx` affiche trois étapes à la place
  des statistiques :
  1. **Importer** vos mots de passe, ou ajouter le premier à la main ;
  2. **Installer l’extension** (rouvre `ExtensionOnboarding`) ;
  3. **Prévoir la récupération** : sauvegarde ou phrase de récupération.
- « Importer » ouvre directement la page « Sauvegarde et import ».
- Chaque étape se coche d’après **l’état réel** (éléments présents, extension
  associée, sauvegarde faite), pas après un simple clic.
- Les étapes restantes demeurent visibles, en format réduit, après le premier
  élément. Elles peuvent être masquées et retrouvées dans les réglages.
- Web et Android : n’afficher que les étapes possibles sur la plateforme.
- Aucune donnée d’usage envoyée ; l’état masqué est une préférence locale.

**Critères d’acceptation**

- Depuis un coffre vide, l’import s’ouvre en un clic.
- Aucun zéro ni score vide n’est affiché tant qu’il n’y a rien à mesurer.

**Tests**

e2e dans `dashboard.spec.ts` : coffre vide, import puis retour à l’accueil,
étapes cochées, étapes masquées. Vérifier aussi 390 px et le clavier seul.

#### U19 — Accueil et barre latérale allégés

**Pourquoi**

L’accueil répète la barre latérale (compteurs par type) et affiche deux fois
« Nouvel élément ». La barre latérale liste tous les types, même vides.

**Conception**

- **Accueil** d’un coffre rempli, dans cet ordre : recherche, comptes récents,
  trois actions de sécurité au plus, puis l’état des sauvegardes et de la
  synchronisation s’il demande une action.
- Un seul bouton « Nouvel élément » par écran. Les compteurs à zéro
  disparaissent.
- **Barre latérale** : les types sans élément sont regroupés sous « Autres
  types », repliés par défaut. Un type apparaît dès son premier élément. L’état
  replié est une préférence locale.
- Le type affiché reste visible même s’il est vide, pour ne jamais perdre sa
  position.
- La palette `⌘K` et le rail de 64 px donnent toujours accès à tous les types.

**Critères d’acceptation**

- En 1366 × 860, l’accueil montre la recherche, les récents et les actions de
  sécurité sans défiler.
- Aucun type d’élément ne devient inaccessible à la souris, au clavier ou sur
  mobile.

**Tests**

Adapter `dashboard.spec.ts`, `Sidebar.test.ts`, `Dashboard.test.ts` et
`e2e/helpers.ts` ; ajouter le passage d’un type de vide à non vide.

### Piste R — Remplissage

#### P16 — Menu de l’extension protégé du détournement de clic

**Pourquoi.** [SECURITY.md](SECURITY.md) le reconnaît : la protection repose sur
le shadow root fermé, l’ordre d’affichage et l’origine. Rien ne vérifie que le
menu est **réellement visible** au moment du clic. Constat fait en lisant le
code, pas en reproduisant une attaque.

**À faire**
- Écrire d’abord les tests qui échouent, sur des pages locales : menu rendu
  transparent, recouvert, déplacé ou réduit par la page.
- Refuser le remplissage si le menu n’est pas visible, stable et au premier
  plan. Couvrir les parents du menu, pas seulement le menu.
- Imposer un court délai entre l’affichage et le premier clic accepté.
- Demander une confirmation dans une surface que la page ne contrôle pas pour
  les cartes et les identités.
- Appliquer la même règle à la bannière d’enregistrement et au mot de passe
  proposé à l’inscription.

**Fichiers** : `extension/content.ts`, `menu.ts`, `save-banner.ts`,
`background.ts` (`menuFill`).

**Terminé quand** aucun secret ne quitte le service worker dans les cas testés,
que le remplissage normal marche toujours (`smoke-extension.mjs`, corpus), et
que `SECURITY.md` décrit la protection et ses limites restantes.

#### A09 — Connexion en deux étapes

**Pourquoi.** Beaucoup de grands sites demandent l’identifiant, puis le mot de
passe sur l’écran suivant. `detectLoginFields` abandonne sans champ de mot de
passe, et le corpus classe ce cas parmi les pages à ignorer
(`negative-login-first-step.html`). Android le gère déjà lorsque le champ est
marqué comme identifiant.

**À faire**
- Reconnaître la première étape avec la même prudence qu’Android :
  `autocomplete="username"`, ou plusieurs indices concordants. Un champ e-mail
  seul de newsletter ne propose rien.
- Remplir l’identifiant seul, sans envoyer le mot de passe à la page.
- À la seconde étape, présenter en premier le compte choisi, pour le même
  onglet et le même site, pendant quelques minutes au plus.
- À l’enregistrement, réunir identifiant et mot de passe en un seul compte.

**Fichiers** : `extension/detect.ts`, `content.ts`, `background.ts`,
`loginSubmit.ts`, `e2e/corpus/`.

**Terminé quand** la page du corpus devient un cas positif, qu’au moins six
variantes sont ajoutées (dont trois pièges), que le taux par catégorie ne baisse
pas, et qu’un test réel couvre les deux étapes, avec et sans rechargement.

#### A17 — Remplissage testé dans un vrai navigateur

**Pourquoi.** Le corpus tourne dans JSDOM, qui ne calcule pas l’affichage. Les
iframes et les formulaires créés après coup n’y sont pas.

**À faire**
- Rejouer un échantillon du corpus dans Chromium avec l’extension chargée.
- Ajouter iframe de même origine, iframe d’une autre origine, formulaire
  injecté tard et champ masqué puis affiché.
- Vérifier la **valeur reçue par la page**, pas seulement la détection.
- Publier le taux dans [QA-FINAL.md](QA-FINAL.md), séparé de celui de JSDOM.

**Terminé quand** la suite tourne avec `full-ci` et échoue si le taux baisse.

#### A16 — Menu de champ utilisable au clavier

**Pourquoi.** `menu.ts` et `content.ts` n’ont aucune gestion des flèches.

**À faire** : flèche bas depuis le champ pour entrer dans le menu, flèches pour
choisir, Entrée pour remplir, Échap pour revenir au champ. Ne jamais voler une
touche utilisée par la page quand le menu est fermé. Annoncer la sélection aux
lecteurs d’écran.

**Terminé quand** une connexion complète se fait sans souris. Dépend de P16 :
les mêmes contrôles s’appliquent à un choix fait au clavier.

#### A18 — Passkey et méthode habituelle d’abord

**Pourquoi.** L’utilisateur oublie s’il se connecte par mot de passe, passkey ou
« Continuer avec Google », et crée des comptes en double.

**À faire** : proposer la passkey en premier quand le compte en a une ;
permettre de noter « Je me connecte avec… » et l’afficher dans le menu et la
popup ; signaler sans bloquer un compte sans site ou sans identifiant.

**Accord** : note de conception d’abord. Chercher une solution avec les champs
existants, pour ne pas changer le format.

#### P17 — Prudence quand le navigateur est piloté

**Pourquoi.** Un agent IA ou un script peut cliquer à la place de l’utilisateur.

**À faire** : étudier les signaux réellement disponibles pour une extension et
dire honnêtement lesquels se contournent ; si le pilotage est détecté, exiger un
accord dans l’application avant tout remplissage.

**Accord** : étude courte d’abord. Abandonner si les signaux ne valent rien.

### Piste C — Vitesse des gestes

#### U20 — Annuler une suppression

**Pourquoi.** La notification « mis à la corbeille » n’a pas de bouton. Il faut
ouvrir la corbeille pour revenir en arrière.

**À faire** : ajouter une action facultative aux notifications
(`ToastProvider.tsx`), puis « Annuler » après la mise à la corbeille d’un ou de
plusieurs éléments. Laisser au moins 8 secondes, suspendues au survol et au
focus. La suppression définitive garde sa confirmation.

**Terminé quand** l’annulation rend exactement les éléments supprimés, même si
la synchronisation est passée entre-temps.

#### U21 — Copier au clavier et aide des raccourcis

**À faire** : sur l’élément sélectionné, raccourcis pour copier l’identifiant,
le mot de passe et le code 2FA, et ouvrir le site ; une touche `?` affiche tous
les raccourcis ; chacun est rappelé dans le menu correspondant. Aucune
collision avec la copie d’un texte sélectionné ni avec la saisie.

**Terminé quand** trouver un compte et copier son mot de passe se fait sans
souris, avec l’effacement du presse-papiers habituel.

#### U22 — Recherche qui tolère les fautes

**Pourquoi.** `searchPalette` et `vaultSearch.ts` exigent une suite de lettres
exacte : « gihub » ne trouve pas GitHub.

**À faire** : garder les résultats exacts en tête, puis ajouter les proches
**seulement s’il y a peu de résultats**. Une même logique pour la liste et la
palette. Toujours aucun secret dans l’index.

**Terminé quand** une liste de fautes courantes est testée, que l’ordre des
résultats exacts ne change pas, et que `bench:vault` ne ralentit pas de plus de
10 % sur une machine au repos.

#### U23 — Mini-fenêtre d’accès rapide

**Pourquoi.** Le raccourci global ramène toute l’application au premier plan et
fait perdre le fil. Les meilleurs ouvrent une petite barre de recherche.

**À faire** : petite fenêtre au-dessus des autres ; chercher, copier, puis
retour à l’application précédente. Déverrouillage possible sur place.
Disparition à la perte du focus et au verrouillage.
Garder une option pour l’ancien comportement. Si le système le permet, la fenêtre
est absente des captures partagées.

**Terminé quand** copier un mot de passe prend moins de 3 secondes au clavier, et
que les deux fenêtres se verrouillent ensemble.

**Accord** : maquette et note sur l’isolement de la seconde fenêtre : permissions
Tauri minimales et aucune copie durable du coffre. À livrer en deux PR.

#### U27 — Liste fluide avec 10 000 éléments

**Pourquoi.** La liste ajoute 200 lignes à chaque défilement et n’en retire
aucune.

**À faire** : n’afficher que les lignes visibles, en gardant les en-têtes de
date, la sélection multiple, les flèches, Début et Fin, et la position au retour.

**Terminé quand** moins de 100 lignes existent dans la page après un défilement
complet et que les tests d’accessibilité passent. Dépend de O11.

#### U12 — Densité et taille du texte

**À faire** : deux densités de liste et trois tailles de texte, avec les jetons
existants. **Accord** : captures des combinaisons extrêmes d’abord.

### Piste A — Fiche, suite (après U17)

#### U24 — Ajouter la 2FA depuis une image de QR code

**Pourquoi.** `qr.ts` sait créer un QR code, pas en lire un. Il faut recopier la
clé à la main.

**À faire** : coller, déposer ou choisir une image ; lecture **sur l’appareil**.
Montrer le service et le compte avant d’enregistrer. Accepter seulement un
lien `otpauth://` valide. La caméra viendra plus tard.

**Terminé quand** images nettes, floues, inversées, énormes et sans QR code sont
testées, et que le lecteur ne pèse rien au démarrage.

#### U25 — Lire un mot de passe sans erreur

**À faire** : chiffres et symboles distincts des lettres, par la couleur **et**
un autre signe ; affichage en grand, caractères numérotés, pour recopier sur un
autre appareil. Masquage automatique et au verrouillage.

#### O12 — Découper `ItemDialog.tsx`

**Pourquoi.** 4 669 lignes : chaque tâche de la fiche y entre en conflit.

**À faire** : une PR par bloc (lecture, édition, pièces jointes, historique),
**sans changement visible**. Les tests visuels ne doivent pas bouger.

### Piste V — Vitesse de l’application

#### O11 — Budgets de poids et de vitesse

**Pourquoi.** Aucun contrôle n’empêche l’application de grossir.

**À faire**
- Un script qui échoue si les fichiers du premier écran dépassent un budget,
  fixé au poids actuel plus 3 %.
- Mesurer, sur une machine au repos : lancement, déverrouillage, recherche,
  ouverture d’une fiche, avec 100, 1 000 et 10 000 éléments. Noter la machine.
- En CI, **ne pas bloquer sur des temps** : les machines partagées varient trop.
  Publier seulement la comparaison.

**Terminé quand** le budget est dans `bun run lint` ou `Qualité`, et que les
mesures sont dans `QA-FINAL.md`.

#### U26 — Démarrage plus léger

**À faire** : analyser le contenu du fichier principal **avant** de changer quoi
que ce soit ; piste probable, les textes des deux langues (`i18n.ts` et
`i18n-text.ts`, 137 Ko de source) et les écrans ouverts après le déverrouillage.
Aucun écran ne doit clignoter ni attendre le réseau hors ligne.

**Terminé quand** le fichier principal perd au moins 25 % et que le budget de
O11 est abaissé d’autant. Si l’objectif n’est pas tenable, l’expliquer.

#### U28 — Analyse de sécurité hors de l’interface

**À faire** : mesurer d’abord le blocage réel avec 10 000 éléments. S’il dépasse
50 ms, découper l’analyse ou la déplacer dans un worker, effacé au
verrouillage. Sinon, fermer la tâche.

### Piste I — Arriver depuis un concurrent

#### E06 — Import Bitwarden chiffré

**Pourquoi.** Coffre demande un export **non chiffré**, qui laisse tous les mots
de passe en clair sur le disque.

**À faire** : lire l’export protégé par mot de passe, à partir du format publié,
avec des bornes sur les paramètres de dérivation. L’export lié au compte
Bitwarden ne peut pas être lu : le dire clairement.

**Terminé quand** de vrais exports fictifs sont testés, avec mauvais mot de
passe, fichier modifié et paramètres extrêmes.

#### E05 — Import 1Password avec pièces jointes

**Pourquoi.** `onePassword.ts` lit déjà `.1pux`, mais laisse les pièces jointes.

**À faire** : les importer dans les limites actuelles et lister celles qui sont
trop grosses. Garder les protections contre les archives piégées.

#### U01 — Assistant de migration

**À faire** : choisir son ancien gestionnaire ; voir comment exporter ; aperçu ;
doublons ; import ; **rapport de ce qui n’a pas été repris** ; rappel de
supprimer le fichier exporté. Rien n’est écrit avant la confirmation.

**Accord** : maquette. Dépend de U18, E05 et E06.

### Piste S — Sécurité

#### P18 — Revue d’attaque interne

**Pourquoi.** L’audit externe coûte cher. Arriver préparé le rend plus utile.

**À faire** : suivre [AUDIT-SCOPE.md](AUDIT-SCOPE.md) et tenter de casser pont
natif, extension, synchronisation, partage et imports. Un constat compte
**seulement avec un test qui le reproduit**.

**Important** : le dépôt est public. Une faille grave est signalée au mainteneur
en privé, jamais dans une PR ou une issue avant son correctif.

#### P14 — Fuzzing des fichiers importés

**Pourquoi.** `parserFuzz.test.ts` envoie déjà des données au hasard, presque
toujours rejetées dès l’en-tête. `.1pux` n’y est pas.

**À faire** : partir de fichiers KDBX, CXF et `.1pux` **valides**, puis les
abîmer, pour atteindre le cœur des lecteurs. Chaque plantage trouvé devient un
test permanent. Borner aussi la mémoire et la durée.

#### P06 — Santé des passkeys

**À faire** : dans Sécurité, lister les passkeys, leur site et les comptes qui
pourraient en avoir une, avec des données embarquées. Aucun effet sur le score.

### Piste N — Synchronisation et partage

#### S01 — WebDAV phase 2

**À faire** : synchroniser les pièces jointes chiffrées ; reprise après coupure ;
ne jamais supprimer un fichier encore utilisé par un autre appareil. Tester avec
un **vrai serveur WebDAV** local, pas seulement un faux.

**Terminé quand** deux coffres échangent des pièces jointes malgré coupure,
conflit, disque plein et ancien appareil. Plusieurs PR.

#### S03 — Nextcloud

**À faire** : guide, mot de passe d’application, messages d’erreur adaptés, test
contre une instance locale. Dépend de S01.

#### S16 — Conception du partage familial

**À faire** : **un document, pas de code**. Invitations, rôles, retrait d’un
membre, appareil perdu, contact d’urgence, conflits, compatibilité avec le
partage actuel. Dire ce que le retrait **ne peut pas** reprendre.

**Accord** : S06 à S10 ne commencent qu’après cette décision.

### Piste M — Android

#### M18 — Créer une passkey depuis Android

**Pourquoi.** La connexion est livrée ; `onBeginCreateCredentialRequest` répond
volontairement qu’il n’y a rien à proposer.

**À faire** : enregistrer la passkey dans le coffre **avant** de répondre au
site, pour ne jamais la perdre. Coffre verrouillé, écriture impossible et
abandon sont testés.

#### M19 — Remplissage Android : accord par proposition

**À faire** : demander l’empreinte au moment de remplir ; ne pas garder plus de
secrets que nécessaire dans le cache ; suggestions dans le clavier.

### Qualité et documentation

#### U29 — Parcours complet sans souris

**À faire** : un test qui crée un coffre, ajoute, trouve, copie, modifie,
supprime et verrouille **au clavier seul**, en français et en anglais, avec un
focus toujours visible. Corriger ce qui bloque. Ne remplace pas l’essai avec un
lecteur d’écran (U06).

#### O13 — Découper `VaultProvider.tsx` et `background.ts`

**À faire** : séparer par domaine, sans changement de comportement. Ces fichiers
portent des secrets : petites PR, tests d’abord.

#### O01 — Site de documentation

**À faire** : installer, migrer, synchroniser, récupérer, dépanner. Hébergement
gratuit, sans traceur, contenu tiré de `docs/`. **Accord** avant publication.

#### C01 et C13 — Dossiers et archivage

Les deux touchent probablement au format. Une note commune d’abord : besoin réel
face aux étiquettes existantes, migration, anciennes versions, synchronisation.

### Reprises des anciens plans et des audits

#### P19 — Appairage de l’extension lié aux clés

**Pourquoi.** Constats EXT-02, EXT-07 et EXT-08 de
[l’audit de l’extension](EXTENSION-AUDIT-2026-11-15.md) : le code à six chiffres
n’est pas lié aux clés échangées, et la version du protocole n’est pas négociée.

**À faire** : code court calculé depuis les deux clés publiques et affiché des
deux côtés ; version négociée, avec un refus clair ; limite du nombre d’essais.

**Accord** : note de conception, car le protocole change. Prévoir le passage des
extensions déjà associées.

**Terminé quand** une clé substituée donne un code différent ou un refus, et
qu’un échange modifié est rejeté.

#### P20 — Mode Web de l’extension

**Pourquoi.** Constat EXT-03 : l’extension fait confiance à l’adresse configurée
sans vérifier que l’application est bien Coffre.

**À faire** : proposer au mainteneur soit de retirer ce mode, soit d’exiger un
appairage. **Accord** avant de coder.

**Terminé quand** un faux serveur local n’obtient aucun identifiant.

#### P21 — Code 2FA et mot de passe au même endroit

**À faire** : option **désactivée par défaut** qui signale ces connexions ;
« Déplacer le code 2FA » vers un autre coffre, réversible par l’historique. Le
remplissage retrouve le code dans l’autre coffre pour le même domaine.

#### M09 — Pont natif Windows

**À faire** : canal nommé Windows, mêmes trames et même chiffrement ;
enregistrement de l’hôte `app.coffre.bridge` pour Chrome, Edge, Brave et
Firefox ; repli clair si le trousseau échoue (EXT-09, EXT-11). Aujourd’hui,
`install_native_hosts` renvoie une erreur sur Windows.

**Terminé quand** la CI Windows teste le relais. Le remplissage dans Edge et
Chrome sur une vraie machine reste à valider (M11).

#### M13 — Linux : Secret Service

**À faire** : exposer **un** coffre choisi par l’API `org.freedesktop.secrets`,
désactivé par défaut, avec confirmation pour chaque nouvelle application.
Détecter `gnome-keyring` déjà actif et l’expliquer.

**Terminé quand** `secret-tool store` puis `secret-tool lookup` marchent coffre
ouvert et échouent coffre verrouillé.

#### X01 — `coffre scan --import`

**À faire** : créer un élément par secret trouvé et le remplacer par une
référence `coffre://`, après confirmation et avec copie du fichier d’origine.
Jamais de secret complet à l’écran ni dans les journaux.

**Terminé quand** `coffre run` redonne la bonne valeur après remplacement.

---

## 6. Chantiers à découper

Notes reprises de l’ancienne feuille de route. Elles servent à écrire une fiche ;
**le statut du § 4 prime** sur ce qui est dit ici.

### Windows (M09, M11, P05)

**Pourquoi.** Windows est le premier parc desktop. Aujourd’hui : build CI, pas de validation sur machine réelle, pas de pont natif ; Windows Hello est livré (déverrouillage biométrique avec consentement vérifié avant lecture du trousseau), reste sa validation sur Windows réel.

1. **Pont natif** : implémenter le named pipe dans `src-tauri/src/bridge.rs` (`CreateNamedPipe` ou `tokio::net::windows::named_pipe`), avec les mêmes frames et le même chiffrement.
2. **Manifeste** : écrire la clé de registre `HKCU\Software\Google\Chrome\NativeMessagingHosts\app.coffre.bridge` (et Edge/Brave) pointant vers le JSON.
3. **Extension** : vérifier `connectNative` sur Windows, l’ouverture de l’app et le statut.
4. **Windows Hello** : livré (consentement vérifié avant chaque lecture de l’entrée Credential Manager protégée par DPAPI, repli mot de passe maître) ; reste la validation sur machines Windows réelles.
5. **Auto-type** : valider l’existant, corriger les dispositions clavier, tester UAC et élévation.
6. **Packaging** : MSI/NSIS signés, winget, mise à jour signée.
7. **Validation** : VM Windows 10/11, écrans 100/125/150 %, clavier AZERTY/QWERTY.
8. **Docs** : installation, SmartScreen, permissions, limites.

**Acceptation :** installation propre, extension appairée, Hello validé sur machine réelle, auto-type validé, mise à jour testée.

### Linux (M12, M13, M17)

1. **Secret Service** (S7) : fournir une collection `org.freedesktop.secrets` via D-Bus ; stocker la clé de session ; déverrouillage par le trousseau système.
2. **Auto-type Wayland** : utiliser `wtype`/portail RemoteDesktop ou `ydotool` ; documenter les limites.
3. **X11** : valider le raccourci global et l’envoi de touches.
4. **Packaging** : Flatpak, Snap, AppImage, `.deb`, `.rpm` ; mise à jour.
5. **Validation** : GNOME, KDE, Wayland, X11, HiDPI.
6. **Docs** : permissions, portails, dépannage.

**Acceptation :** coffre utilisable sur GNOME/KDE, auto-type documenté et testé.

### Synchronisation (S01 à S05)

**Pourquoi.** Le cloud Coffre n’existe pas et ne doit pas devenir obligatoire. L’utilisateur doit pouvoir choisir son stockage.

1. Abstraire `SyncTarget` : dossier, LAN, WebDAV, S3.
2. WebDAV : `PROPFIND`, `GET`, `PUT`, `ETag`, `If-Match`, reprise.
3. S3 : SigV4, presigned URLs, compatible MinIO/Backblaze/Wasabi.
4. Nextcloud : WebDAV + gestion des conflits.
5. Chiffrer le fichier et les métadonnées ; ne jamais envoyer la clé maître.
6. Détection de conflits par révision/MAC ; fusion ; UI de résolution.
7. Planification, retry/backoff, bande passante, mode économie.
8. Tests avec MinIO, Nextcloud, coupure réseau, conflit concurrent.
9. Docs : configuration, sécurité, limites.

**Acceptation :** deux appareils synchronisent via WebDAV/S3 sans serveur Coffre, conflits visibles et résolus.

### Famille et partage (S06 à S10, S16, E09)

**Pourquoi.** C’est le marché payant et la promesse « coffre pour la maison ».

1. **Format v5** : métadonnées de coffre partagé, membres, rôles, enveloppes de clé, révocation, audit.
2. **Crypto** : clé de coffre aléatoire, enveloppée pour chaque membre avec X25519 + HKDF ; signature Ed25519 des invitations.
3. **Invitation** : fichier `.coffre-invite`, QR ou lien ; le destinataire importe avec son empreinte.
4. **Rôles** : lecture, édition, partage, administration ; UI et contrôles côté cœur.
5. **Révocation** : rotation de clé, ré-enveloppe, ré-encryption des éléments, distribution.
6. **Contact d’urgence** : demande d’accès, délai, approbation, journal.
7. **Partage d’élément** : lien chiffré avec expiration, via stockage utilisateur ou fichier.
8. **Audit** : qui a vu/modifié/partagé, export.
9. **Tests** : 3 appareils, révocation, perte d’appareil, conflit, urgence.

**Acceptation :** une famille partage un coffre, révoque un membre, et retrouve l’accès d’urgence.

### Équipes (S12, S13, E14 à E19)

1. **Groupes et collections** : organisation, permissions, héritage.
2. **SSO/OIDC** : service self-hosted optionnel ; release de clé après authentification ; zero-knowledge à préserver.
3. **SCIM** : provisionnement utilisateurs/groupes.
4. **Politiques** : mot de passe maître, 2FA, session, export, partage, autofill.
5. **Console d’administration** : membres, rôles, audit, SIEM, webhooks.
6. **Self-host** : Docker/Helm, HA, sauvegarde, mises à jour.
7. **SIEM** : export JSON/CEF, HEC, webhooks.
8. **Baux et rotation** : accès temporaire, approbation, rotation de secrets.
9. **Conformité** : SOC 2/ISO 27001 selon marché.

**Acceptation :** une équipe de 20 personnes gère ses accès, audit et révocation sans cloud Coffre.

### Passkeys et CXP (P01 à P06)

1. **CXF** : vérifier l’export/import existant ; compléter les types, les champs et les passkeys.
2. **CXP** : implémenter le protocole sur Android/iOS/macOS 26+ ; sinon export/import fichier sécurisé.
3. **Export de passkey** : confirmation utilisateur, compteur à zéro, validation RP ID, pas de clé en clair.
4. **Cross-device** : QR + ECDH éphémère pour transférer une passkey entre appareils sans cloud.
5. **Passkey unlock** : clé PRF de plateforme enveloppe la clé maître ; repli maître.
6. **Windows provider** : intégration Windows 11 (phase 2).
7. **Santé des passkeys** : liste, RP ID, dernier usage, sites sans passkey.
8. **Tests** : Apple Passwords, Bitwarden, 1Password, Dashlane.

**Acceptation :** une passkey créée dans Coffre s’exporte vers un autre gestionnaire et inversement.

### Sécurité et audit (P07 à P15)

1. **Audit externe** : périmètre (crypto, format, sync, parsers, mobile, extension), appel d’offres, corrections, rapport public. **Périmètre et modèle de menace prêts** dans `docs/AUDIT-SCOPE.md` ; reste à budgéter, consulter 3 à 5 prestataires, corriger et retester.
2. **Post-quantique** : hybride X25519 + ML-KEM-768, Ed25519 + ML-DSA-65 ; format v6 ; migration et vecteurs.
3. **Matériel** : Secure Enclave macOS, Windows Hello, Android Keystore, TPM.
4. **Mémoire** : `zeroize`, `mlock`, éviter le swap, effacer les secrets.
5. **Anti-hameçonnage v2** : signaux locaux, punycode, homoglyphes, formulaires suspects, réputation locale.
6. **Fuites** : HIBP mots de passe, email opt-in, cache local, aucune persistance des résultats sensibles.
7. **Duress/panique** : mot de passe de contrainte, coffre leurre, effacement d’urgence.
8. **Journal d’audit** : chaîne de hachage, export, vérification.
9. **Fuzzing** : KDBX, CXF, CXP, imports, parsers ; `cargo-fuzz` pour le cœur
   Rust et tests `fast-check` pour CXF, imports, TOTP, Shamir et KDBX. Le
   fuzzing binaire KDBX/CXF et CXP reste à ajouter.
10. **Bug bounty** : périmètre, récompenses, divulgation.

**Acceptation :** audit sans finding critique/haut, migration PQ testée, fuzzing en CI.

### Développeurs (X01 à X14)

1. **`coffre scan`** (Q11) : motifs, entropie, `.gitignore`, masquage, `--import`, `coffre run`.
2. **CI** : GitHub Action, GitLab CI, Jenkins, Kubernetes Operator, Terraform provider, Ansible.
3. **Comptes machine** : tokens scopés, expiration, audit, approbation.
4. **SSH** : clés FIDO2 `sk-ssh-*`, génération de `~/.ssh/config`, hôtes multiples.
5. **Déverrouillage CLI** : socket desktop, named pipe Windows.
6. **MCP / agents** : serveur local, demandes de secrets avec approbation humaine, audit.
7. **Shell** : complétions, man pages, `coffre run --env-file`.

**Acceptation :** un pipeline CI récupère un secret sans le stocker, un agent IA demande un accès approuvé.

### Écosystème (E01 à E13)

1. **Alias email** : SimpleLogin, Addy.io, Fastmail, Proton ; tokens chiffrés ; génération dans l’extension.
2. **Imports directs** : 1Password, Bitwarden, Dashlane, Proton, Nord, KeePass ; chiffrés si possible.
3. **Partage de lien** : payload chiffré dans le fragment pour les petits éléments ; stockage utilisateur pour les gros.
4. **API locale** : tokens scopés, lecture/écriture contrôlée, audit.
5. **Intégrations OS** : Shortcuts macOS/iOS, intents Android, Raycast/Alfred.
6. **Stores** : Chrome, Firefox, Edge, Safari (conditionnel).

**Acceptation :** un utilisateur quitte un concurrent en moins de 10 minutes, alias email généré dans l’extension.

### Opérations (O01 à O13)

1. **Signature** : Developer ID/notarisation (conditionnel), signature Windows, Android/iOS.
2. **Reproductibilité** : builds reproductibles, SBOM, provenance SLSA.
3. **Diagnostics** : crash reports opt-in, redaction, pas de secrets.
4. **Mises à jour** : stable/beta, déploiement progressif, rollback.
5. **Docs** : site, guides, FAQ, statut, changelog.
6. **Support** : canal, SLA, base de connaissances.
7. **Cadence** : mineure toutes les 4–6 semaines, patch selon besoin.
8. **Gouvernance** : roadmap publique, RFC, politique de sécurité, code de conduite.

---

## 7. Ce qui attend le mainteneur

| Action | Débloque |
| --- | --- |
| Essayer les bêtas sur un téléphone Android réel | M18, M19, validation des passkeys |
| Essayer sur Windows et Linux réels, ou trouver des testeurs | Parité desktop |
| Essayer avec VoiceOver ([guide](ACCESSIBILITY-MANUAL.md)) | U06 |
| Décider de publier l’extension sur Firefox ([STORES.md](STORES.md)) | Installation et mises à jour simples |
| Décider d’un budget d’audit externe | P07, version 1.0 |

## 8. Objectifs mesurables

| Objectif | Cible | Tâches |
| --- | --- | --- |
| Remplissage réussi dans un vrai navigateur | ≥ 98 % du corpus | A09, A17 |
| Secret envoyé depuis un menu caché | 0 cas testé | P16 |
| Trouver et copier un mot de passe | Sans souris, moins de 5 s | U21, U22, U23 |
| Recherche, 10 000 éléments | p95 < 100 ms | U22, O11 |
| Déverrouillage, 10 000 éléments | p95 < 2 s | O11 |
| Fichier principal | −25 % | U26 |
| Quitter un concurrent | Moins de 10 min, rapport complet | E05, E06, U01 |

**Mesures de départ** (10 décembre 2026)

| Mesure | Valeur | Fiabilité |
| --- | --- | --- |
| Fichier JavaScript principal (`dist/assets/index-*.js`) | 803 Ko, 254 Ko compressé | Sûre |
| Fichiers JS et CSS cités par `index.html` | 1 331 Ko non compressés | Sûre |
| Plus gros fichiers source | `ItemDialog.tsx` 4 669 lignes, `VaultProvider.tsx` 4 074, `extension/background.ts` 3 425 | Sûre |
| Temps d’ouverture et d’analyse | À refaire : la machine était saturée pendant l’essai | **Non mesuré** |

---

## 9. Anciens numéros

Les anciens plans utilisaient des numéros proches mais différents : `S1` n’était
pas `S01`. Les commits et le CHANGELOG les citent encore.

| Ancien | Aujourd’hui |
| --- | --- |
| E0 à E10 (plan extension) | Livrés |
| E11 | Livré : remplissage au chargement (#96) et A01 |
| E12 | A02 livré, suite A17 |
| E13 | A03, A04, A05 |
| Q1 à Q5, Q7, Q10, Q12 (plan quotidien) | Livrés ; copie au clavier : U21 |
| Q6 | P21 |
| Q8 | U23 |
| Q9 | S04 |
| Q11 | X01 |
| S1, S2 (plan système) | Livrés |
| S0, S3, S4 | A11, exclu. Architecture : [MACOS-AUTOFILL.md](MACOS-AUTOFILL.md) |
| S5 | A06, exclu |
| S6 | M09 et P05 |
| S7 | M13 |
| A12 (doublon) | M02 |
| O07 (doublon) | P15 |
| S11 (doublon) | E09 |
| U02 (doublon) | U18 |
| U03 (doublon) | C04 |

Les plans complets d’origine restent lisibles dans Git :

```bash
git show 29b1058:docs/PLAN-EXTENSION.md
```
