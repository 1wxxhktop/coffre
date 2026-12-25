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
| C06 | Limites de pièces jointes augmentées + streaming UI | P1 | 0.19.0 | M | Livré | #244 ; non publié. 25 Mo par fichier, 50 Mo par élément, 64 Mo par coffre (inline), messages construits depuis les constantes types.ts, lecture par morceaux (File.stream / tranches) avec progression et annulation sans pièce partielle, refus sur File.size avant lecture. Reste : recette mainteneur en Tauri réel (File.stream selon WebView) ; mesure mémoire non instrumentée (le stockage inline borne le pic, voir la fiche) |
| C01 | Dossiers imbriqués et collections | P2 | 0.19 | M | À faire | Accord sur le format d’abord |
| C02 | Champs personnalisés supplémentaires (fichier, référence, couleur) | P2 | 0.19.0 | M | Livré | #256 ; non publié. Couleur hex normalisée `#rrggbb` (invalide → vide au schéma et à l’enregistrement, sélecteur + hex synchronisés, échantillon en fiche), référence à un élément du même coffre (sélecteur avec recherche, lien en fiche via le pattern des éléments associés, brisée affichée sans id brut, inter-coffres signalée par un hint dans l’éditeur, jamais bloquée à l’enregistrement ni vidée au nettoyage : donnée tolérée affichée « Référence introuvable »), fichier = pièce jointe du même élément choisie parmi les siennes (aperçu existant, aucun contenu stocké par le champ). Format v4 inchangé : ancien binaire → texte avec valeur préservée. Diff d’historique : couleur en hex, référence et fichier par présence seulement (aucun uuid). Reste : recette visuelle du mainteneur (échantillon, sélecteurs) |
| C03 | Modèles de notes et d’éléments partagés | P2 | 0.20 | M | Livré | #261 ; non publié. Modèles locaux dans les réglages applicatifs (migration absent = aucun modèle, bornes au schéma) : sélecteur « Modèle » avec les types dans le dialogue de création (trois modèles livrés + modèles utilisateur, pré-remplissage structure seule), enregistrement du modèle courant sans aucune valeur (reconstruction par liste blanche à la sauvegarde et au nettoyage), gestion dans Réglages → Modèles (section locale distincte des modèles chiffrés). Jamais synchronisés, utilisables dans un coffre partagé en écriture ; format `.coffre` inchangé. Reste : recette visuelle mainteneur |
| C09 | Archivage et corbeille par coffre | P2 | 0.19 | S | À faire | #248 ; corbeille filtrable par coffre dans la PR (sélecteur avec compteurs, vidage borné au coffre affiché). Reste : archives — aucun champ ni vue aujourd’hui, décision de format requise (C13), voir la fiche |
| C10 | Historique de versions avec diff visuel | P2 | 0.20 | M | Livré | #253 ; non publié. Diff visuel en lecture seule dans le dialogue d’historique : sélectionner une version montre ajoutés/retirés/modifiés par libellé de champ, valeurs non secrètes avant/après, secrets jamais en clair (masque, seul l’état compte), pièces jointes par nom/taille ; restauration confirmée inchangée, format inchangé. Reste : recette visuelle mainteneur |
| C11 | Épinglage et accès rapide personnalisable | P2 | 0.19.0 | S | Livré | #249 ; non publié. Champ optionnel `pinnedAt` dans le contenu chiffré (pattern favori/`syncConflict`, perte bornée à la préférence si un ancien binaire relit le fichier (schéma tolérant relu ; le test « schéma ancien » ne prouve que le strip par un schéma jouet)), « Épingler » / « Désépingler » au menu contextuel de la ligne (A10), section « Épinglés » en barre latérale dans l’ordre choisi, boutons Monter/Descendre au clavier avec restitution du focus, ordre relu après verrouillage/déverrouillage, corbeille et éléments supprimés filtrés ; coffre partagé : épingles visibles par tous les membres, modifiables par les membres en écriture, membre en lecture seule spectateur (boutons de réordonnancement absents, échange prévalidé sans écriture). Reste : recette mainteneur (appareil réel) |
| C12 | Modèles de générateur par site | P2 | 0.19 | S | Livré | #258 ; non publié. Domaine enregistré de l’URL de l’élément proposé comme site dans le générateur, enregistrement explicite des options courantes comme modèle du domaine (jamais silencieux), pré-remplissage à la réouverture pour le même domaine sans réécrire les préférences globales, liste des modèles avec appliquer/supprimer, domaine invalide et limite (100) refusés nommément ; stockage dans les réglages applicatifs locaux (migration absent = aucun modèle), format `.coffre` et algorithme inchangés. Reste : recette visuelle mainteneur |
| C13 | Archivage d’un élément (note de conception avec C01) | P2 | — | M | À faire | Accord sur le format d’abord |
| C07 | Recherche plein texte dans les pièces jointes (OCR local opt-in) | P3 | — | L | Plus tard | — |
| C04 | Notes Markdown | P1 | 0.17.0 | S | Livré | #149 |
| C05 | Aperçu intégré des pièces jointes (PDF, images, texte) | P1 | 0.10.0 | M | Livré | Images, PDF, texte, audio, vidéo |
| C08 | Déduplication et fusion d’éléments | P1 | 0.18.0 | M | Livré | #181 |

### Remplissage et navigateur

| ID | Tâche | Priorité | Version | Taille | Statut | PR ou reste à faire |
| --- | --- | --- | --- | --- | --- | --- |
| A09 | Remplissage des formulaires multi-étapes | P0 | 0.19.0 | M | Livré | #210 ; non publié |
| A16 | Menu de champ utilisable au clavier | P1 | 0.19.0 | S | Livré | #215 ; non publié |
| A17 | Corpus rejoué dans un vrai navigateur, avec iframes | P1 | 0.19.0 | M | Livré | #214 ; seuil navigateur dans baseline-browser.json |
| A18 | Passkey et méthode de connexion habituelle d’abord | P1 | 0.20 | M | Livré | #226 ; tranche 1 complète (détection R1/R2 prioritaire, R3 neutre, rangée d’édition, badge fiche). Reste : bouton direct WebAuthn et Android, exclus par arbitrage mainteneur |
| A19 | Extension : bandeau anti-hameçonnage sûr, jetons unifiés et copie rapide | P0 | 0.19 | M | Livré | Annuler primaire + focus initial sur le bandeau anti-hameçonnage, `linear-gradient` retiré et glyphes bruts remplacés par SVG dans la popup, copie rapide 1-clic (identifiant, mot de passe, TOTP) ; reste : captures clair/sombre par le mainteneur |
| A10 | Menu contextuel enrichi (copier, TOTP, alias) | P2 | 0.19.0 | S | Livré | #246 ; non publié. État des lieux : la liste n'avait aucun menu contextuel (l'alias reste dans la fiche uniquement) ; A10 ajoute au clic droit / Maj+F10 de la ligne « Copier le mot de passe » et « Copier le code 2FA » (code courant, même circuit presse-papiers que la fiche, jamais affiché dans le menu), lecture seule comprise comme les raccourcis existants. Reste : aucun pour copier + 2FA |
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
| S01 | Sync WebDAV | P1 | 0.19.0 | L | Livré | #224 ; non publié. Phase 1 (#183) ; tranche 1 #221 (blobs + reprise après coupure) ; tranche 2 #224 (conflit avancé, disque plein, ancien appareil sur vrai serveur local) ; reste : rejeu avec un binaire historique réel en recette (§7, mainteneur) |
| S02 | Sync S3-compatible | P1 | 0.19 | L | À faire | — |
| S03 | Sync Nextcloud | P1 | 0.19 | M | Livré | #262 ; non publié. Section dédiée dans les réglages de synchronisation existants : URL du serveur validée, identifiant et mot de passe d’application Nextcloud dérivés en URL WebDAV `/remote.php/dav/files/<identifiant>/`, stockés dans le sidecar chiffré existant (aucun nouveau format), même moteur WebDAV/blobs/conflits que S01, provisionnement MKCOL avant le manifeste, erreurs nommées sans secret, désactivé par défaut. Reste : recette sur une vraie instance Nextcloud par le mainteneur (aucune instance réelle testée ici, harnais WsgiDAV local à l’arborescence Nextcloud simulée) |
| S16 | Conception du partage familial (préalable à S06–S10) | P1 | 0.19 | M | Livré | #232 ; arbitrages Q1–Q10 du mainteneur validés le 15 décembre 2026 (note §5) |
| S05 | Sync sélective par coffre | P2 | 0.19 | M | À faire | — |
| S06 | Coffres partagés famille | P1 | 0.19.0 | L | Livré | #235 (socle déclaratif, option A) ; S07 #238 ; S08 #239 ; S09 #243 ; S10 #245 ; non publié. Séquence S06–S10 complète. Reste : recette mainteneur sur appareils réels (parcours familiaux complets, caméra QR, restauration d’urgence) |
| S07 | Rôles et permissions | P1 | 0.19.0 | L | Livré | #238 ; non publié. Choix du rôle à la génération, promotion/rétrogradation/déclaration adulte signées par l’administrateur épinglé, partage ponctuel refusé en lecture seule. Reste : S08 invitations QR/fichier, S09 guidage révocation et appareil perdu, S10 contact d’urgence familial |
| S08 | Invitations par fichier/QR/lien | P1 | 0.19.0 | M | Livré | #239 ; non publié. QR de l’identité publique vérifié par empreinte recalculée (caméra ou saisie, confrontation hors bande rappelée), fichier .coffre-invite = paquet v1 renommé relu par le même parseur, aucun lien. Reste : S09 guidage révocation et appareil perdu, S10 contact d’urgence familial |
| S09 | Révocation et rotation de clé | P1 | 0.19.0 | L | Livré | #243 ; non publié. Deux guidages administrateur épinglé (appareil perdu : révocation + rotation systématique Q5 + ré-invitation S08 ; retirer un membre : même chemin sans ré-invitation), cinq limites affichées avant confirmation explicite, bundle régénéré pour les restants, lien retiré. Reste : S10 contact d’urgence familial |
| S10 | Contact d’urgence | P1 | 0.19.0 | M | Livré | #245 ; non publié. Préréglages familiaux guidés sur le coffre personnel de l’enfant (« Un parent » immédiat, « Deux parents » Shamir seuil 2 sur deux identités distinctes), identités JSON ou QR S08, guidance administrateur dans les liens familiaux. Reste : recette mainteneur sur appareils réels |
| S12 | Groupes et collections d’équipe | P2 | — | L | Plus tard | — |
| S13 | Audit partagé et export | P2 | — | M | Plus tard | — |
| S15 | Appareils et révocation à distance | P2 | — | M | Plus tard | — |
| S14 | Sync P2P Internet | P3 | — | XL | Plus tard | — |
| S04 | Résolution visuelle des conflits | P1 | 0.18.0 | M | Livré | #180, #191 |

### Sécurité et passkeys

| ID | Tâche | Priorité | Version | Taille | Statut | PR ou reste à faire |
| --- | --- | --- | --- | --- | --- | --- |
| P16 | Menu de l’extension protégé du détournement de clic | P0 | 0.19.0 | M | Livré | #200 ; non publié. Limites restantes : `docs/SECURITY.md` § 2.9 |
| P19 | Appairage de l’extension lié aux clés | P0 | 0.19.0 | M | Livré | #207 ; non publié. Reste : extinction de la tolérance hello v1 à la release suivante (docs/VERSIONING.md § 3.4) |
| P20 | Mode Web de l’extension : authentifier l’application ou le retirer | P0 | 0.19.0 | M | Livré | #204 ; non publié. Reste : aligner le transcript avec P19 (pont natif) |
| P03 | Passkey unlock (PRF) | P1 | 0.19 | M | À faire | Clé matérielle (PRF) livrée ; reste le déverrouillage entre appareils |
| P04 | Transfert de passkey par QR | P1 | 0.19 | M | À faire | — |
| P09 | Secure Enclave / Windows Hello / Keystore | P1 | 0.18.0 | L | Livré | Windows Hello et Keystore Android ; Secure Enclave exclu (compte Apple) |
| P10 | Anti-hameçonnage v2 | P1 | 0.19.0 | M | Livré | #263 ; non publié. Signaux v2 locaux : marque punycode décodée confusable quel que soit le TLD, marque en segment hyphené du libellé enregistrable (`brand-embedded`) ou en sous-domaine, typo sur libellé décodé, identifiant piégeux dans l'URL (`userinfo`) — chacun avec vecteurs positif et négatif nommé. Nouveau kind `phishing` (« Sites trompeurs ») dans l'analyse de sécurité contre l'index populaire seul, danger uniquement : −20 au prorata, plafond 60 ; tableau de bord, plan d'action et fiche réutilisent l'affichage existant. Écartés après état des lieux : concaténation sans tiret (faux positifs légitimes), suppression de première lettre, chemin/requête d'URL. Aucun réseau, aucune liste nouvelle, format inchangé. Reste : recette mainteneur extension réelle (bandeau des nouveaux codes) et visuelle du kind dans le tableau de bord |
| P14 | Fuzzing des parseurs | P1 | 0.19.0 | M | Livré | #223 ; non publié. Corpus seedé de fichiers valides mutés (KDBX, CXF, .1pux, XML), erreurs typées seules, bornes mesurées ; pas de fuzzing longue durée |
| P18 | Revue d’attaque interne avant l’audit | P1 | 0.19.0 | M | Livré | #222 ; non publié. Rapport docs/AUDIT-P18-2026-12-13.md ; aucun constat grave ; expiration du partage hors ligne non authentifiée signalée (format v2) |
| P22 | Liste complète des suffixes publics | P1 | 0.19.0 | S | Livré | #250 ; non publié. PSL complète datée embarquée (10 600 règles, générée le 2026-12-15, MPL-2.0 NOTICE §12) + algorithme normal/joker/exception identique TS/Rust et extension ESM, vecteurs communs ; chunk paresseux chargé dans l'app, le service worker, le popup et les options, repli réduit synchrone (57 règles) réservé à l'affichage avant chargement et au content script IIFE (revérifié par le service worker) ; validations RP-ID et clés d'exclusion persistées dépendantes de la liste complète (refus nommé si le chargement échoue). Reste : régénérer le jeu à chaque release (scripts/update-public-suffix-list.mjs) ; recette mainteneur extension réelle non vérifiée ici (headless uniquement) |
| P06 | Santé des passkeys | P2 | 0.19 | S | À faire | « Passkey disponible » livré ; reste la liste des passkeys |
| P13 | Journal d’audit à chaîne de hachage | P2 | 0.20 | M | À faire | — |
| P17 | Prudence quand le navigateur est piloté | P2 | 0.20 | M | À faire | Étude livrée par #257 (`docs/P17-ETUDE-NAVIGATEUR-PILOTE.md`), recommandation No-go (abandon du mécanisme conditionnel) ; reste : décision du mainteneur (seule elle clôt la tâche) |
| P21 | Alerte « code 2FA et mot de passe au même endroit » | P2 | 0.20 | S | Livré | #242 ; non publié. Option désactivée par défaut, bandeau dans la fiche, déplacement du seul code 2FA vers un autre coffre du même fichier (confirmation source/cible sans le secret, retrait réversible par l’historique source) ; l’extension retrouve le code déplacé par domaine. Reste : remplissage combiné mot de passe + code depuis deux éléments en une seule action |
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
| X01 | `coffre scan` | P1 | 0.19 | M | Livré | #240 ; non publié. Lecture seule (#176) et `--import` (confirmation explicite, copie d’origine, `coffre run` redonne la valeur après remplacement, prouvé par test d’intégration) |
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
| U01 | Assistant de migration | P1 | 0.19.0 | M | Livré | #220 ; non publié |
| U05 | Accessibilité WCAG 2.2 AA | P1 | — | L | Bloqué | Contrôles automatiques livrés (#112) ; attend U06 |
| U15 | Fiche : actions utiles en premier | P1 | 0.19.0 | S | Livré | #203 ; non publié. Reste : confirmer en Tauri réel le placement de « Saisie automatique » (absent du harnais web) |
| U16 | Formulaire : l’essentiel d’abord | P1 | 0.19.0 | M | Livré | #208 ; non publié |
| U17 | Alertes plus calmes | P1 | 0.19.0 | S | Livré | #209 ; non publié |
| U18 | Premier lancement en trois étapes (ouvre sur U01) | P1 | 0.19.0 | M | Livré | #213 ; non publié |
| U19 | Accueil et barre latérale allégés | P1 | 0.19.0 | M | Livré | #217 ; arbitrages mainteneur appliqués sur les maquettes ; rail 64 px et palette ⌘K couverts par tests ; captures après réelles dans docs/screenshots/u19/ |
| U20 | Annuler une suppression | P1 | 0.19.0 | S | Livré | #205 ; non publié |
| U21 | Copier au clavier et aide des raccourcis | P1 | 0.19.0 | M | Livré | #211 ; non publié |
| U22 | Recherche qui tolère les fautes | P1 | 0.19.0 | S | Livré | #206 ; non publié |
| U23 | Mini-fenêtre d’accès rapide | P1 | 0.20 | L | À faire | #227 tranches 1+2 (implémentation, correctifs d’audit et durcissement headless testé) ; reste recette manuelle du mainteneur en Tauri réel (critère < 3 s, captures par OS, focus réel) — note §9.4 |
| U24 | Ajouter la 2FA depuis une image de QR code | P1 | 0.20 | M | Livré | #230 ; non publié. Reste : caméra (hors périmètre de la fiche), recette Tauri réel du mainteneur |
| U26 | Démarrage plus léger | P1 | 0.19 | M | Livré | #212 ; non publié ; fichier principal −56 % brut, budgets O11 abaissés d'autant |
| U27 | Liste fluide avec 10 000 éléments | P1 | 0.19.0 | L | Livré | #218 ; non publié |
| U29 | Parcours complet sans souris | P1 | 0.20 | M | Livré | #231 ; parcours clavier seul prouvé en e2e headless Chromium : FR complet (création du coffre, ajout, recherche, copie, modification, suppression, verrouillage/déverrouillage, principales étapes de la migration), EN limité à la bascule de langue puis verrouillage/déverrouillage ; anneau de focus vérifié explicitement après l’enregistrement de la modification et après la suppression, et à plusieurs autres étapes du parcours FR (`tabUntil` peut retrouver une cible après une perte transitoire de focus) ; sauté en WebKit/Playwright (Tab sans tabulation complète) ; reste : essai lecteur d’écran (U06) et recette Tauri réelle |
| U30 | Finitions visuelles desktop, mobile 390 px et déverrouillage | P1 | 0.19 | S | À faire | — |
| U31 | Actions rapides au survol et copie au clic sur les champs | P1 | 0.19 | M | À faire | — |
| U32 | Générateur inline dans le formulaire et historique en onglet | P1 | 0.19 | M | À faire | — |
| U33 | Accueil 2 colonnes et Bilan de sécurité intégré | P1 | 0.20 | L | À faire | Maquette d’abord |
| U04 | Palette de commandes enrichie | P2 | 0.19 | S | À faire | — |
| U34 | Rendu visuel par type (carte bancaire, QR Wi-Fi, anneau TOTP) | P2 | 0.20 | M | À faire | Après O12 ; maquette d’abord |
| U35 | Recherche instantanée dans les réglages | P2 | 0.20 | S | À faire | — |
| U36 | Filtres par jetons et glisser-déposer vers les coffres | P2 | 0.20 | M | À faire | — |
| U07 | Espagnol | P2 | 0.19 | M | Livré | #264 · Reste : erreurs natives (`backendErrors.ts`), menu barre de menus (`tray.rs`), invites biométriques Android (`biometrics.ts`) en espagnol (repli français existant) |
| U08 | Allemand | P2 | 0.19 | M | À faire | — |
| U12 | Thèmes/densité/typo | P2 | 0.19 | S | Livré | #259 ; non publié. Deux densités de liste et trois tailles de texte, réglages locaux persistés, appliqués immédiatement ; la compacte garde le minimum de ligne à 44 px. Reste : recette visuelle du mainteneur (combinaisons extrêmes, bureau et 390 px) |
| U25 | Lire un mot de passe sans erreur | P2 | 0.20 | S | Livré | #237 ; non publié. Reste : recette mainteneur de recopie sur un autre appareil (§7) |
| U28 | Analyse de sécurité hors de l’interface | P2 | 0.20 | M | Livré | #241 ; non publié. Mesure 10 000 éléments : 610 ms à froid en synchrone (médiane de 15, Apple M4, bun) → analyse découpée en tranches ≈ 8 ms dans l’interface, identité des résultats prouvée par test. Reste : recette mainteneur sur un gros coffre réel |
| U06 | Tests lecteur d’écran | P1 | — | M | Bloqué | Essai humain nécessaire |
| U09 | Portugais | P3 | — | M | Plus tard | — |
| U13 | Mode RTL | P3 | — | M | Plus tard | — |
| U10 | Messages Rust traduits | P1 | 0.17.0 | M | Livré | #143, erreurs de commandes |
| U11 | Performance unlock/recherche | P1 | 0.17.0 | M | Livré | #144, #146, #147, #150 ; suite : U26 à U28 |

### Écosystème et équipes

| ID | Tâche | Priorité | Version | Taille | Statut | PR ou reste à faire |
| --- | --- | --- | --- | --- | --- | --- |
| E05 | Import direct 1Password | P1 | 0.19.0 | M | Livré | #219 ; non publié |
| E06 | Import direct Bitwarden | P1 | 0.19.0 | M | Livré | #216 ; non publié. Reste l’export lié au compte, illisible par conception (message clair dans l’interface) |
| E07 | Import direct Dashlane | P1 | 0.19 | M | Livré | #252 ; non publié. Export JSON déchiffré : credentials (+TOTP, identifiant secondaire), notes sécurisées et cartes de paiement via `src/lib/dashlane.ts`, entrées malformées sautées sans fuite de valeur. Reste exact : l’export chiffré Dashlane n’est pas déchiffré par Coffre ; les listes notes/cartes reposent sur les alias documentés par les convertisseurs publics (le fixture réel du dépôt ne contient que `AUTHENTIFIANT`), toute variante hors alias est nommée dans les champs ignorés de l’aperçu ; pièces jointes/passkeys/groupes non repris |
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
| O01 | Site docs | P1 | 0.19 | M | Livré | #234 ; site statique généré depuis docs/ (`bun run docs:build`, sans dépendance), publication GitHub Pages (workflow manuel) en attente d’accord du mainteneur |
| O06 | Politique de sécurité publique | P1 | 0.19 | S | Livré | #251 ; page `docs/POLITIQUE-SECURITE.md` publiée dans le dépôt, entrée au manifeste du site (O01, catégorie Sécurité) ; la publication GitHub Pages reste l’accord séparé O01 déjà noté |
| O12 | Découper `ItemDialog.tsx` | P1 | 0.20 | L | Livré | #228, #229, #233, #236 ; tranches 1 lecture, 2 édition, 3 écriture des pièces jointes et 4 historique (refactors mécaniques sans changement visible) ; reste : aucun, ItemDialog réduit à l’orchestration des quatre blocs extraits (les autres dialogues inline subsistent) |
| O03 | Diagnostics opt-in | P2 | 0.19 | M | Livré | #260 ; non publié. Bascule « Activer les diagnostics locaux » désactivée par défaut (réglage applicatif local, migration absent = off), instantané JSON généré à la demande par un builder pur à allowlist stricte (version, plateforme, format, compteurs bornés, présences récupération/PRF/intégrité) et téléchargé localement, aucun réseau ; aucun journal d’erreurs borné n’existe en mémoire, `recentErrors` reste donc vide et nommé absent dans la fiche. Reste : recette visuelle mainteneur (section Sécurité des réglages) |
| O13 | Découper `VaultProvider.tsx` et `background.ts` | P2 | 0.20 | L | À faire | — |
| O02 | Page statut | P2 | — | S | Plus tard | — |
| O04 | Déploiement progressif | P2 | — | M | Plus tard | — |
| O05 | Rollback de release | P2 | — | S | Plus tard | — |
| O08 | Support/SLA | P2 | — | M | Plus tard | — |
| O10 | Provenance SLSA | P2 | — | M | Plus tard | — |
| O09 | Reproductibilité mobile | P3 | — | M | Plus tard | — |

### Qualité

| ID | Tâche | Priorité | Version | Taille | Statut | PR ou reste à faire |
| --- | --- | --- | --- | --- | --- | --- |
| Q13 | Fiabiliser le smoke « Extension Chromium » | P0 | 0.19.1 | S | Livré | PR à venir ; non publié. Cause réelle corrigée : preuves Web écrasées entre recherches concurrentes (menu ou popup vide). Pauses fixes P16 remplacées par des attentes observables ; refus vérifiés par leur message. Reste : rien |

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

#### C11 — Épinglage et accès rapide personnalisable

**État des lieux** (vérifié le 15 décembre 2026 sur origin/main 92cf67d,
avant tout code) :

- Aucune action d’épinglage n’existe : ni menu de ligne, ni fiche, ni section
  dédiée. Les seules occurrences de « pinned » sont l’administrateur épinglé
  des liens familiaux et la correspondance `pinned` → favori des imports.
- Favoris : champ `favorite` porté par l’élément, dans le contenu chiffré
  (`src/lib/types.ts`, `src/lib/vault.ts`), bascule par l’étoile dans la
  fiche, vue « Favoris » en barre latérale, tri en tête de liste. Le favori
  est exclu de l’empreinte de version (`versionFingerprint`) : le changer ne
  crée aucune version d’historique.
- Récents et fréquents : `src/lib/usage.ts` conserve identifiants, compteurs
  et horodatages en `localStorage` (aucun titre). Ils alimentent la vue
  « Récents », la carte « Récents » du tableau de bord et la rangée
  « Accès rapide » (fréquents, `quickAccessItems` dans `palette.ts`) de la
  liste, affichée seulement à partir de deux éléments. Ce sont des
  statistiques d’appareil, purgées à la réinitialisation du coffre.
- Menu contextuel de ligne (A10, PR #246) : clic droit, touche Menu ou
  Maj+F10 ; propose seulement « Copier le mot de passe » et « Copier le code
  2FA », et ne s’ouvre que si l’une de ces actions existe.
- Barre latérale : filtres et compteurs seulement ; aucune entrée d’élément
  cliquable, et le tableau de bord n’ouvre un élément que depuis ses cartes
  Récents / Points d’attention.

**Choix de stockage : champ optionnel `pinnedAt` sur l’élément, dans le
contenu chiffré du coffre.** C’est le pattern dominant du code pour un
marqueur personnel porté par l’élément (le favori ; aussi `syncConflict`,
`templateId`, `relatedIds`, tous optionnels dans le schéma v4). L’ordre des
épingles est l’ordre croissant de `pinnedAt` ; réordonner échange les
`pinnedAt` adjacents. Avantages sur un réglage local d’appareil (liste
d’identifiants en clair, comme `usage.ts`) : l’épinglage suit le fichier
`.coffre` (autre appareil, synchronisation), survit au verrouillage et à la
réinstallation, et ne révèle aucun identifiant hors du contenu chiffré —
les règles du § 3 demandent que ce qui révèle des usages vive dans le
contenu chiffré, jamais en clair. L’élément supprimé définitivement emporte
son épingle ; l’élément en corbeille est filtré à l’affichage (`deletedAt`)
et retrouve son épingle à la restauration.

Compatibilité du format : `pinnedAt` est optionnel et borné dans le schéma
zod de l’élément, écrit seulement quand il est défini (comme `syncConflict`
dans `cleanDraft`). Une ancienne version qui lit un fichier récent ignore
le champ (`z.object` retire les clés inconnues) : le schéma tolérant est
relu sans erreur, le contenu de l’élément reste intact et la perte est
bornée à la seule préférence d’épinglage — aucune corruption. La version
actuelle qui lit un ancien fichier voit un champ absent. Sans survendre :
le test « schéma ancien » ne prouve que le strip de la clé par un schéma
jouet sans le champ ; aucun ancien binaire réel n’est rejoué dans ce lot.
L’aller-retour du champ lui-même (sans champ, avec champ, écriture puis
réouverture) est en revanche prouvé sur le vrai schéma v4. Comme le
favori, `pinnedAt` est exclu de `versionFingerprint` et des lignes de résolution de conflit : épingler,
désépingler ou réordonner ne crée ni version d’historique ni conflit de
synchronisation. Rust ne parse pas le contenu chiffré champ par champ :
aucun changement de ce côté, aucune dépendance nouvelle.

**Sémantique en coffre partagé.** `pinnedAt` vit dans le contenu chiffré
commun de l’élément : dans un coffre partagé, l’épingle est donc visible
par tous les membres qui déchiffrent ce coffre, et modifiable par chaque
membre en écriture (épingler, désépingler, réordonner y sont des écritures
du coffre partagé, ensuite visibles des autres membres). Un membre en
lecture seule voit les épingles sans pouvoir les changer : aucune action
d’épinglage au menu de ligne, boutons Monter/Descendre absents pour ses
épingles dans la section, et le réordonnancement prévalide avant toute
écriture que tous les coffres touchés par l’échange sont en écriture
(refus net, aucun demi-échange ; le refus au niveau du coffre reste la
dernière garde). Ce n’est pas une préférence par appareil : deux membres
en écriture peuvent déplacer la même épingle, l’horodatage posé en
dernier fait foi dans l’ordre.

**À faire**

- Action « Épingler » / « Désépingler » dans le menu contextuel de la ligne
  (`ItemRow.tsx`, menu A10), y compris pour un élément sans action de copie
  (note, document…) ; une seule source de vérité : `pinnedAt`. Pas d’action
  dans la fiche : le menu de ligne est le pattern le plus simple livré par
  A10, et la fiche reste hors de la piste de cette tâche.
- Section « Épinglés » dans la barre latérale (`Sidebar.tsx`), dans le
  périmètre du coffre affiché, dans l’ordre épinglé : chaque entrée ouvre la
  fiche comme les cartes du tableau de bord (`onOpenItem`). Badge épinglé sur
  la ligne de la liste, comme l’étoile des favoris.
- Réordonnancement au clavier : boutons « Monter » / « Descendre » sur
  l’entrée épinglée, libellés avec le titre, désactivés aux extrémités, le
  focus restant sur le bouton après le déplacement. Pas de glisser-déposer
  (aucune bibliothèque de déplacement dans le dépôt).
- Épingles relues depuis le contenu déchiffré après verrouillage /
  déverrouillage ; éléments en corbeille ou supprimés définitivement absents
  de la section. Lecture seule (coffre partagé) : pas d’action d’épinglage
  proposée, comme l’écriture y est déjà refusée ; dans la section
  Épinglés, les boutons Monter/Descendre sont absents pour une épingle
  dont le coffre est en lecture seule, et tout réordonnancement
  prévalide avant écriture que les coffres touchés par l’échange sont
  tous en écriture (aucun demi-échange).
- Textes français et anglais (`i18n.ts`, `i18n-text-en.ts`), styles sur les
  jetons existants (`.sidebar__item`, `.menu__item`).

**Fichiers** : `src/lib/types.ts` (champ), `src/lib/vault.ts` (schéma +
`cleanDraft`), `src/lib/pinned.ts` (nouveau : ordre, horodatage d’ajout,
échange adjacent) et son test, `src/components/ItemRow.tsx` (action de menu
+ badge), `src/components/Sidebar.tsx` (section), `src/components/VaultApp.tsx`
(câblage seul : `onTogglePin`, `onOpenItem`, réordonnancement via l’action
`updateItem` existante — aucune nouvelle action dans `VaultProvider`),
`src/lib/i18n.ts`, `src/lib/i18n-text-en.ts`, `src/styles/app.css`,
`CHANGELOG.md`, cette fiche et la ligne du § 4.

**Tests** : rouge d’abord (aucune action d’épinglage). Unitaires : logique
d’ordre/persistance de `pinned.ts`, aller-retour du champ dans le schéma
(sans champ, avec champ, schéma ancien), menu de ligne, section de la barre
latérale. E2E en Chromium headless (`e2e/pinned.spec.ts`) : épingler deux
éléments depuis le menu de ligne, réordonner au clavier, verrouiller /
déverrouiller et retrouver l’ordre, désépingler retire de la liste.
`bun run typecheck`, `bun run lint`. Capture 390 px seulement si la section
change la disposition mobile ; sinon « Non vérifié » explicite.

**Terminé quand** épingler et désépingler se font depuis le menu de ligne,
la section Épinglés liste les éléments dans l’ordre choisi et les ouvre,
le réordonnancement au clavier fonctionne, l’ordre survit au
verrouillage / déverrouillage, et corbeille / éléments supprimés sont
filtrés — sans changement de format au-delà du champ optionnel prouvé
ci-dessus.
#### C02 — Champs personnalisés supplémentaires (couleur, référence, fichier)


#### C12 — Modèles de générateur par site

**État des lieux** (vérifié le 16 décembre 2026 sur origin/main 09fd77c,
avant tout code) :

- 17 types dans `CUSTOM_FIELD_TYPES` (`src/lib/types.ts:44`) ; aucun type
  couleur, référence ni fichier. Le schéma tolérant
  (`customFieldSchema`, `src/lib/vault.ts:668`) lit un type inconnu
  comme `text` en gardant la valeur, et le nettoyage à l’enregistrement
  (`cleanDraft`, `src/lib/vault.ts:2583`) fait de même : c’est le
  mécanisme de dégradation d’un ancien binaire devant un nouveau type,
  déjà prouvé par le test « type inconnu » de `vault.test.ts`.
- Éditeur : `CustomFieldInput` (`ItemEditForm.tsx`) rend un contrôle par
  type et signale les valeurs inhabituelles sans bloquer l’enregistrement.
- Fiche : `ItemDetails.tsx` rend une ligne par champ, avec copie et
  masquage selon `isSecretFieldType` ; le pattern d’ouverture d’un
  élément lié existe (`relatedItems`, `onOpenItem`).
- Diff d’historique C10 (`historyDiff.ts`) : les champs personnalisés se
  comparent par id, libellé et type inclus ; une valeur non secrète
  s’affiche avant/après, une valeur secrète seulement en présence.
- Pièces jointes : métadonnées par élément (`AttachmentMeta`, id/nom/
  taille) dans le brouillon comme dans la fiche, aperçu et téléchargement
  existants. Le modèle se prête donc à un champ « fichier » par
  référence à une pièce jointe du même élément, sans stocker de contenu.

**Choix**

- `color` : valeur hex normalisée `#rrggbb` (3 ou 6 chiffres acceptés à
  la saisie, `#` optionnel, sortie minuscule à 6 chiffres). Hex invalide
  = valeur vide au nettoyage du schéma comme à l’enregistrement, refus
  nommé dans l’éditeur ; jamais de couleur arbitraire stockée. Éditeur =
  sélecteur de couleur + champ hex synchronisés ; fiche = échantillon
  (swatch) et valeur hex lisible, copie du code normalisé.
- `reference` : valeur = id d’un autre élément du **même coffre**, choisi
  dans un sélecteur filtré par une recherche simple sur les titres du
  coffre (hors corbeille, hors soi-même). Le sélecteur ne propose que le
  même coffre : seul ce sélecteur empêche de créer une référence
  inter-coffres. Une référence inter-coffres ou introuvable arrivée par
  import (ou fabriquée) est seulement signalée par un hint dans
  l’éditeur : jamais bloquée à l’enregistrement, et le nettoyage ne la
  vide pas (seule la couleur invalide est vidée au nettoyage). Cette
  donnée tolérée reste donc telle quelle — les imports qui référencent
  des éléments importés dans le même lot restent ainsi valides — et
  s’affiche en fiche « Référence introuvable », sans jamais exposer
  l’id brut. Une auto-référence importée reçoit le même traitement
  (exclue de la résolution côté fiche). En fiche, lien vers l’élément
  via le pattern existant des éléments associés ; cible supprimée, en
  corbeille ou introuvable = « Référence introuvable », jamais l’id
  brut. Dans le diff d’historique, comparaison par présence seulement
  (aucun uuid affiché).
- `file` : valeur = id d’une pièce jointe **du même élément**, choisie
  parmi les siennes dans l’éditeur (aucune pièce jointe sur un élément
  neuf tant qu’il n’est pas enregistré, comme l’édition de pièces
  jointes elle-même). En fiche, bouton au nom de la pièce jointe ouvrant
  l’aperçu existant (repli téléchargement) ; pièce jointe retirée =
  « Pièce jointe introuvable ». Diff : présence seulement, aucun id.
  Aucun contenu de fichier n’est stocké par le champ.

**Compatibilité** : format v4 inchangé, aucun champ obligatoire, aucune
dépendance. Un ancien binaire lit les trois nouveaux types comme `text`
avec la valeur préservée (même transform tolérant que le type
`signature` du test existant) : une couleur reste un hex lisible, une
référence montre un id technique en texte — perte bornée au rendu, pas
aux données. La couleur s’affiche en hex dans le diff ; référence et
fichier n’y exposent que leur présence.

**Fichiers** : `src/lib/types.ts`, `src/lib/customFields.ts` (libellés,
validation, normalisation, résolution même coffre et même élément),
`src/lib/vault.ts` (schéma + nettoyage), `src/components/ItemEditForm.tsx`,
`src/components/ItemDetails.tsx` (+ `referenceItems` passé par
`ItemDialog.tsx`), `src/lib/historyDiff.ts`,
`src/components/ConflictResolutionDialog.tsx` (masquage des ids de
référence comme celui de l’historique), `src/lib/vaultSearch.ts` (les ids
ne sont pas indexés), `src/lib/i18n-text-en.ts`, `src/styles/item.css`,
tests unitaires et `e2e/c02-custom-fields.spec.ts`, `CHANGELOG.md`,
cette fiche et la ligne du § 4.

**Tests** : rouge d’abord (types absents). Unitaires : validation et
normalisation couleur (hex invalide → vide), référence même coffre /
inter-coffres / brisée, fichier parmi les pièces de l’élément, schéma
(dégradation ancien type avec valeur préservée, nettoyage couleur),
diff sans uuid (référence et fichier par présence, couleur en hex).
E2E headless : créer un champ couleur et un champ référence, rouvrir la
fiche, suivre la référence ; élément avec pièce jointe existante, champ
fichier la sélectionnant, fiche rouverte, aperçu ouvert depuis le champ.

**Terminé quand** les trois types se créent dans l’éditeur, s’affichent
en fiche (swatch + hex ; lien ouvrant la cible ; pièce jointe du même
élément), les références brisées s’affichent sans id brut, le diff
n’expose aucun uuid, et un ancien schéma retombe en texte sans perdre
les valeurs.


- `GeneratorDialog.tsx` s’ouvre depuis `ItemDialog.tsx` (édition d’un
  élément, `onGeneratePassword` de la fiche et des champs de l’édition)
  avec la première URL de l’élément en prop `url` (connexions et comptes
  bancaires), et depuis `VaultApp.tsx` en générateur autonome, sans URL.
  La prop `url` sert aujourd’hui uniquement aux règles de mot de passe
  du site (`passwordRulesForUrl`) et à l’hôte de l’historique chiffré
  (`hostFromUrl`) : aucun modèle par site n’existe, les options
  (longueur, classes, phrase de passe) sont les mêmes préférences globales
  pour tous les contextes.
- Ces préférences globales vivent dans `src/lib/generatorOptions.ts`
  (`coffre:generator-options:v1`, sanitisées : longueur 8–64, mots 3–10,
  séparateurs fermés), relues à chaque ouverture et réécrites à chaque
  changement dans le dialogue. L’algorithme (`generator.ts`, réexport de
  `password.ts`) ne change pas.
- Les réglages applicatifs vivent dans `src/lib/settings.ts`
  (`coffre:settings:v1`, schéma `AppSettings` de `types.ts` relu et
  borné champ par champ, absent = valeur par défaut) : c’est là, et
  jamais dans le format `.coffre`, que les modèles par site sont stockés
  (ils ne contiennent aucun secret, seulement des options).
- La normalisation de domaine existe : `normalizeHostname` et
  `registrableDomain` (`src/lib/domains.ts`, suffixes publics PSL dans
  `publicSuffix.ts`) donnent le domaine enregistré (`app.exemple.com`
  → `exemple.com`, `foo.bar.co.uk` → `bar.co.uk`).

**À faire**

- Module pur `src/lib/siteGeneratorModels.ts` : domaine normalisé
  validé (URL ou hôte saisi → domaine enregistré ; IP, bouclage, nom en
  une étiquette, suffixe public seul, étiquettes invalides refusés),
  sanification des modèles (options relues par les sanitisateurs de
  `generatorOptions.ts`, déduplication par domaine normalisé, maximum
  100 modèles), résolution domaine → modèle, ajout/remplacement et
  suppression. Entrée invalide refusée nommément dans le dialogue
  (domaine invalide, limite atteinte), jamais d’enregistrement silencieux.
- `AppSettings.generatorSiteModels` (types + défaut `[]` + relecture
  sanitisée dans `settings.ts` ; réglage absent = aucun modèle), aucun
  changement du format `.coffre` ni de l’algorithme de génération.
- `GeneratorDialog.tsx` : quand la prop `url` donne un domaine valide,
  un modèle existant pour ce domaine pré-remplit les options à
  l’ouverture (les préférences globales ne sont pas réécrites par ce
  seul pré-remplissage) ; un champ « Site » pré-rempli avec ce domaine
  (saisissable aussi en générateur autonome) et des actions explicites
  « Enregistrer / Remplacer le modèle de ce site » et « Supprimer le
  modèle » ; la liste des modèles enregistrés avec `Appliquer` et
  `Supprimer` par domaine. Appliquer un modèle depuis la liste réécrit
  les préférences globales du générateur (comportement historique du
  dialogue) : le générateur autonome hérite alors des options appliquées.
  Sans domaine ni modèle, comportement actuel
  inchangé (préférences globales). Textes via `tt` + catalogue anglais
  (`i18n-text-en.ts`), styles sur les jetons existants
  (`src/styles/item.css`, section `.generator`).
- `ItemDialog.tsx` / `VaultApp.tsx` : aucun câblage nouveau — la prop
  `url` existante porte le contexte de site depuis la fiche, et
  l’absence de prop reste le générateur autonome.

**Fichiers** : `src/lib/siteGeneratorModels.ts` (nouveau : normalisation,
bornes, résolution, ajout/suppression) et son test,
`src/lib/types.ts` (champ), `src/lib/settings.ts` (migration +
relecture) et son test, `src/components/GeneratorDialog.tsx` (section
modèle par site), `src/lib/i18n-text-en.ts`, `src/styles/item.css`,
`e2e/generator-site-models.spec.ts` (nouveau), `CHANGELOG.md`, cette
fiche et la ligne du § 4.

**Tests** : rouge d’abord (aucun modèle par site). Unitaires : migration
(absent = aucun modèle), domaine invalide refusé, résolution par domaine
normalisé (sous-domaine, `www.`, casse, suffixe public), remplacement et
suppression, borne de nombre. E2E headless : générer pour un élément avec
URL, changer la longueur, enregistrer le modèle, changer la longueur,
rouvrir : options du modèle pré-remplies ; supprimer le modèle, rouvrir :
options globales. `bun run typecheck`, `bun run lint`,
`bun run version:check`.

**Terminé quand** sauvegarder, appliquer (pré-remplissage à l’ouverture)
et supprimer un modèle par site sont prouvés en unitaire et en e2e
headless, sans changement de format `.coffre` ni de l’algorithme, et
sans enregistrement silencieux.
#### C03 — Modèles d’éléments locaux réutilisables

**État des lieux** (vérifié le 16 décembre 2026 sur origin/main f98564c, avant tout code) :

- Il existe déjà des **modèles d’éléments chiffrés** (ItemTemplate, templateDraft.ts, Réglages → Modèles) : champs typés texte/secret/url/date/texte long, stockés dans le fichier .coffre et synchronisés avec lui. Leur création se fait dans les Réglages et « Créer un élément » y écrit directement l’élément, sans passer par le formulaire rempli. Ils ne portent ni étiquettes, ni squelette de note, ni valeurs non secrètes de référence.
- Le flux **Nouveau** (VaultApp.tsx) est un bouton qui ouvre le dialogue de création (ItemDialog.tsx, formulaire ItemEditForm.tsx) avec un sélecteur de type (pastilles + menu « … ») ; aucun modèle n’y est proposé. Convertir ce bouton en menu déroulant casserait le contrat des parcours e2e existants (clic → dialogue immédiat) ; le point de choix avec les types est donc le sélecteur de type du dialogue.
- Les **réglages applicatifs locaux** (settings.ts) portent déjà les modèles de générateur par site (C12, generatorSiteModels) : schéma validé à la lecture, absent = aucun modèle, bornes nommées, pattern que C03 réutilise. Aucun modèle d’élément local n’existe.

**Portée** : modèles **locaux à l’appareil**, dans les réglages applicatifs, sans changement de format .coffre et sans synchronisation (donc utilisables aussi pour créer dans un coffre partagé en écriture : l’élément créé est un élément normal du coffre courant).

1. **Créer depuis un modèle** dans le flux Nouveau : le sélecteur de type du dialogue de création propose, avec les types, les modèles livrés et les modèles de l’utilisateur ; le modèle choisi pré-remplit le formulaire (type, étiquettes, définitions de champs personnalisés aux valeurs vides, squelette de note).
2. **Enregistrer le modèle courant** depuis le formulaire de création : nom + structure seulement (type, étiquettes, définitions de champs personnalisés, squelette textuel de note si présent). **Jamais** de mot de passe, TOTP, numéro de carte, secret d’API/SSH, valeur de champ secret — ni aucune valeur de champ — par construction à la sauvegarde (reconstruction par liste blanche) comme au nettoyage du schéma.
3. **Gérer** les modèles de l’utilisateur (lister, supprimer) dans la page Réglages → Modèles, à côté des modèles chiffrés existants mais dans une section distincte et nommée « locaux ».
4. **Persistance** dans AppSettings.itemTemplates : migration absent = aucun modèle, bornes au schéma (100 modèles, nom ≤ 80, étiquettes et champs bornés, squelette ≤ 4000 caractères). Modèles livrés par type dans le code (FACTORY_ITEM_TEMPLATES, trois modèles sobres), hors premier écran (dialogue paresseux), budget bundle mesuré.

Hors portée : modifier les modèles chiffrés existants, synchroniser les modèles locaux entre appareils, modèles pour passkey (créées par WebAuthn, jamais à la main), tout changement de format ou de protocole.

**Fichiers** : nouveau module pur itemTemplates.ts (+ test), types.ts et settings.ts (schéma/migration), ItemEditForm.tsx (sélecteur), ItemDialog.tsx (application + enregistrement du modèle courant), TemplateSettings.tsx (gestion locale), i18n-text-en.ts, CHANGELOG.md, cette fiche et la ligne du § 4.

**Tests** : rouge d’abord (aucun modèle local). Unitaires : migration absente, secret tenté à la sauvegarde exclu de la sérialisation, bornes refusées nommément, application = brouillon attendu sans valeurs secrètes. E2E headless : créer depuis un modèle livré, enregistrer un modèle depuis le formulaire avec un mot de passe rempli, le retrouver, l’appliquer (mot de passe vide), le supprimer. bun run typecheck, lint, version:check, build + budget (modèles livrés statiques).

**Terminé quand** créer-depuis-modèle, enregistrer et gérer sont prouvés en unitaire et en e2e headless, sans changement de format .coffre.

#### U30 — Finitions visuelles desktop, mobile 390 px et déverrouillage

**Pourquoi.** L’inspection des captures récentes (`docs/screenshots/u15/`,
`u18/`, `u19/`) montre cinq défauts de finition visibles :
1. Sur mobile 390 px, le badge de score (`73`) mord sur l’icône bouclier dans
   l’en-tête.
2. Sur mobile 390 px, les descriptions dans « Actions de sécurité » sont
   tronquées et « Tout voir > » passe sous le sous-titre au lieu de rester
   aligné à droite du titre de section.
3. Sur mobile, le titre « Tableau de bord » est en sans-serif gras alors qu’il
   est en serif sur desktop.
4. En état vide (premier lancement), `+ Nouvel élément ⌘N` apparaît en double
   (barre du haut et carte Bienvenue).
5. Le toast en bas à droite recouvre le bas de la fiche détail (Pièces jointes /
   Sécurité), un petit bouclier vert flotte seul sans libellé au-dessus de
   « AUJOURD’HUI » dans la liste, et l’écran de déverrouillage n’indique pas
   l’activation de `Caps Lock`.

**À faire**
- Corriger le positionnement du badge de score sur mobile, autoriser le retour
  à la ligne des sous-titres d’alertes sur 2 lignes, aligner « Tout voir > »
  sur la ligne du titre de section et harmoniser la typographie des titres
  entre mobile et desktop.
- Masquer le bouton `+ Nouvel élément` de la barre supérieure quand la carte
  d’état vide affiche déjà le CTA principal.
- Donner un placement/libellé clair au bouclier de la colonne liste (ou le
  retirer s’il fait doublon avec la barre latérale).
- Décaler les toasts (bas-centre compact ou marge haute) pour qu’ils ne
  masquent pas les métadonnées de la fiche.
- Sur `AuthScreen.tsx` : afficher un indicateur discret si `Caps Lock` est
  actif dans le champ mot de passe, et mettre en avant l’action biométrique
  comme bouton principal quand elle est activée.

**Fichiers** : `src/components/Dashboard.tsx`, `src/components/AuthScreen.tsx`,
`src/components/VaultApp.tsx`, `src/state/ToastProvider.tsx`,
`src/styles/app.css`.

**Terminé quand** `e2e/design.spec.ts` et un nouveau test e2e couvrent
l’absence de chevauchement du badge mobile, l’absence de CTA dupliqué en état
vide et l’indicateur Caps Lock, avec captures avant/après à 1366×860 et 390×844
dans les deux thèmes.

#### U33 — Accueil 2 colonnes et Bilan de sécurité intégré

**Pourquoi.** Sur un écran 1366×860, les deux cartes empilées pleine largeur
s’étirent sur ~1000 px et laissent un grand vide inférieur. De plus, le Bilan de
sécurité (`SecurityDialog.tsx`) s’ouvre dans une modale plein écran : pour
corriger plusieurs comptes faibles à la suite, l’utilisateur doit quitter puis
rouvrir le bilan à chaque élément.

**À faire**
- **Accueil desktop (≥ 1024 px)** : organiser le tableau de bord en grille 2
  colonnes (colonne principale : Récents + Favoris/Épinglés ; colonne
  secondaire : jauge visuelle de sécurité, actions prioritaires et état
  synthétique stockage/sync). Conserver l’empilement 1 colonne sous 1024 px.
- **Bilan de sécurité intégré** : remplacer la modale plein écran par une vue
  dans la coque applicative (catégories + liste des comptes concernés à gauche,
  fiche éditable directement à droite) afin de corriger les mots de passe ou
  ajouter un TOTP sans quitter le bilan.
- Ne rien changer au calcul du score de sécurité.

**Fichiers** : `src/components/Dashboard.tsx`,
`src/components/SecurityDialog.tsx`, `src/components/VaultApp.tsx`,
`src/styles/app.css`.

**Accord** : maquette en clair et sombre (1366×860 et 390×844) validée par le
mainteneur **avant** de coder.

**Terminé quand** un compte faible peut être corrigé directement depuis la vue
Sécurité avec mise à jour immédiate du score et de la liste, couvert par tests
e2e et captures avant/après dans les deux thèmes et les deux tailles.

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

#### A19 — Extension : bandeau anti-hameçonnage sûr, jetons unifiés et copie rapide

**Pourquoi.**
1. Sur le bandeau anti-hameçonnage (`docs/screenshots/phishing-warning.png`),
   le bouton **« Continuer quand même »** porte le style primaire (blanc plein)
   tandis que **« Annuler »** est discret : cela pousse l’utilisateur vers
   l’action risquée.
2. `extension/popup.css` n’est pas aligné sur `src/styles/tokens.css`, garde un
   `linear-gradient` sur l’en-tête (interdit par `docs/DESIGN.md`) et affiche
   des glyphes Unicode bruts (`▤`, `⚙`, `×`) dans `extension/popup.html`.
3. Copier un identifiant, un mot de passe ou un code TOTP depuis la popup ou le
   panneau latéral demande trop de clics.

**À faire**
- **Bandeau anti-hameçonnage** : donner le style primaire à **Annuler** (et le
  focus initial) et un style secondaire/discret à **Continuer quand même**, en
  thème clair et sombre.
- **Unification visuelle** : supprimer le `linear-gradient` du header, aligner
  les surfaces/bordures/rayons/textes de `extension/popup.css` sur les valeurs
  de `tokens.css` et `light.css`, et remplacer les glyphes Unicode (`▤`, `⚙`,
  `×`) par des icônes SVG vectorielles cohérentes avec `lucide-react`.
- **Actions rapides 1-clic** : sur chaque résultat de la popup et du panneau
  latéral, proposer des boutons compacts accessibles au clavier pour copier
  l’identifiant, le mot de passe et le TOTP (si présent), avec retour visuel
  « Copié ✓ » sans fermer le panneau latéral.

**Fichiers** : `extension/popup.html`, `extension/popup.css`,
`extension/popup.ts`, `extension/public/_locales/`.

**Terminé quand** `bun run extension:build` et `bun run extension:smoke`
passent, un test vérifie que « Annuler » est le bouton primaire et reçoit le
focus par défaut sur le bandeau anti-hameçonnage, et des captures avant/après
(clair et sombre) sont jointes à la PR.

#### P17 — Prudence quand le navigateur est piloté

**Pourquoi.** Un agent IA ou un script peut cliquer à la place de l’utilisateur.

**À faire** : étudier les signaux réellement disponibles pour une extension et
dire honnêtement lesquels se contournent ; si le pilotage est détecté, exiger un
accord dans l’application avant tout remplissage.

**Accord** : étude courte d’abord. Abandonner si les signaux ne valent rien.

**Étude livrée par #257.** [P17-ETUDE-NAVIGATEUR-PILOTE.md](P17-ETUDE-NAVIGATEUR-PILOTE.md) :
inventaire honnête des signaux accessibles à une extension MV3
(`navigator.webdriver`, traces CDP côté page et côté extension,
artefacts d’injection Playwright/Puppeteer/Selenium, `isTrusted` et
`userActivation`, focus/visibilité, temps/réactivité et empreinte
d’exécution, signaux indisponibles par conception), chacun classé
détectable ou non, contournable comment, avec ses faux positifs
(accessibilité, lecteurs d’écran, autres gestionnaires) ; bornes déjà
fournies par la correspondance de domaine et par WebAuthn (§3 de l’étude).
**Recommandation : No-go** — abandonner le mécanisme « accord dans
l’application avant remplissage si pilotage détecté », aucun signal fort
n’étant disponible (§5.1 de l’étude, conditions exactes de réouverture
au §5.2). La ligne §4 reste **À faire** avec pour reste exact la décision
du mainteneur : seule cette décision clôt la tâche — l’étude ne passe pas
la ligne à « Livré ».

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

*Amendement mainteneur (tranche 1, PR #227) : après une copie, la fenêtre
reste ouverte pour une seconde copie avec un bref retour « copié », au lieu
de la fermeture immédiate ci-dessus. La mini-fenêtre est le nouveau défaut
du raccourci global ; l’ancien comportement reste une option des réglages.*

**Terminé quand** copier un mot de passe prend moins de 3 secondes au clavier, et
que les deux fenêtres se verrouillent ensemble.

**Accord** : maquette et note sur l’isolement de la seconde fenêtre : permissions
Tauri minimales et aucune copie durable du coffre. À livrer en deux PR.

#### U12 — Densité et taille du texte

**À faire** : deux densités de liste et trois tailles de texte, avec les jetons
existants. **Accord** : captures des combinaisons extrêmes d’abord.

#### U04 — Palette de commandes enrichie

**Pourquoi.** `CommandPalette.tsx` (`⌘K`) ne permet aujourd’hui que d’ouvrir un
élément ou une action globale, sans pouvoir copier directement un secret au
clavier.

**À faire**
- Sur l’élément actif dans `CommandPalette`, ajouter les actions clavier
  directes : `Entrée` (ouvrir la fiche), `⌘C`/`Ctrl+C` (copier le mot de passe
  ou secret principal), `⌘⇧C`/`Ctrl+Shift+C` (copier l’identifiant),
  `⌘T`/`Ctrl+T` (copier le code TOTP si présent), `⌘O`/`Ctrl+O` (ouvrir
  l’adresse principale).
- Afficher une barre d’aide compacte en bas de la palette listant les
  raccourcis disponibles pour l’élément surligné (adaptée au type et à l’OS).
- Utiliser `copySensitive` (effacement automatique du presse-papiers) et fermer
  la palette après copie avec toast de confirmation.

**Fichiers** : `src/components/CommandPalette.tsx`, `src/lib/palette.ts`,
`src/components/VaultApp.tsx`, `src/styles/app.css`.

**Terminé quand** les 4 raccourcis directs sont couverts par des tests
unitaires et e2e, en français et en anglais, sans jamais exposer de secret dans
l’index de recherche.

#### U31 — Actions rapides au survol et copie au clic sur les champs

**Pourquoi.** Copier un identifiant ou un mot de passe depuis la liste impose
d’ouvrir la fiche puis de viser une petite icône de copie.

**À faire**
- **Liste (`ItemRow.tsx`)** : au survol (et au focus clavier sur desktop),
  afficher des boutons discrets en bout de ligne (*Copier l’identifiant*,
  *Copier le mot de passe*, *Ouvrir le site* selon le type), sans provoquer de
  décalage de mise en page ni gêner la sélection multiple.
- **Fiche lecture (`ItemDialog.tsx`)** : rendre toute la valeur d’un champ
  copiable au clic (identifiant, mot de passe, TOTP, numéro de carte, IBAN…),
  avec retour visuel inline « Copié ✓ » pendant 1,5 s et indicateur discret du
  compte à rebours d’effacement du presse-papiers.
- Aucun secret en clair dans le DOM si le champ est masqué ; copier via
  `copySensitive`.

**Fichiers** : `src/components/ItemRow.tsx`, `src/components/ItemDialog.tsx`,
`src/styles/app.css`.

**Terminé quand** des tests e2e vérifient la copie 1-clic depuis la liste et
depuis une ligne de champ de la fiche, avec effacement automatique et sans
régression de la virtualisation (`U27`).

#### U36 — Filtres par jetons et glisser-déposer vers les coffres

**Pourquoi.** La recherche tolère les fautes (`U22`), mais ne permet pas de
combiner rapidement des filtres structurés ni de ranger des éléments à la souris
vers un coffre.

**À faire**
- **Jetons de filtre dans la recherche** : supporter des préfixes simples
  (`type:carte`, `coffre:pro`, `tag:banque`, `2fa:non`, `favori:oui`, plus
  leurs équivalents anglais) avec suggestions d’autocomplétion et pastilles
  retirables. Surligner les termes trouvés dans les titres/identifiants (jamais
  dans les secrets).
- **Glisser-déposer** : permettre de glisser un élément (ou la sélection
  multiple) depuis la liste vers un coffre de la barre latérale pour le
  déplacer, avec surbrillance de la cible et notification « Déplacé vers… » +
  bouton Annuler.

**Fichiers** : `src/lib/vaultSearch.ts`, `src/components/VaultApp.tsx`,
`src/components/ItemRow.tsx`, `src/components/Sidebar.tsx`,
`src/styles/app.css`.

**Terminé quand** des tests unitaires couvrent le parseur de jetons (FR + EN,
combinaison avec `U22`), un test e2e couvre le déplacement par glisser-déposer,
et `bench:vault` ne ralentit pas de plus de 5 %.
Les jetons d’affichage (--display-*) ne sont pas mis à l’échelle : seuls
les textes courants (--text-*) grandissent.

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

#### U32 — Générateur inline dans le formulaire et historique en onglet

**Pourquoi.** Dans la modale de création (`docs/screenshots/u16/`), le bloc
« Suggestion — mot de passe fort… » ajoute un second champ mot de passe
permanent sous le premier, ce qui alourdit la fenêtre et crée une confusion
visuelle. De plus, ouvrir l’historique dans `GeneratorDialog.tsx` empile une
seconde modale.

**À faire**
- **Formulaire d’édition** : supprimer le second champ « Suggestion » permanent
  et le remplacer par un popover/tiroir générateur inline déclenché depuis le
  bouton baguette magique du champ mot de passe (aperçu, curseur longueur,
  bascule Mot de passe / Phrase, bouton « Utiliser » en 1 clic).
- **Générateur** : ajouter des préréglages rapides en 1 clic (Fort, Phrase
  mémorisable, Code PIN) et intégrer l’Historique comme onglet interne dans
  `GeneratorDialog` au lieu d’ouvrir une seconde modale.
- Mettre à jour l’icône de service en temps réel dès la saisie de l’adresse web.

**Fichiers** : `src/components/ItemDialog.tsx`,
`src/components/GeneratorDialog.tsx`,
`src/components/GeneratorHistoryDialog.tsx`, `src/styles/app.css`.

**Terminé quand** créer une connexion avec mot de passe généré se fait sans
modale empilée, avec captures avant/après (1366×860 et 390×844, clair/sombre)
et tests `Generator` / `ItemDialog` verts.

#### U34 — Rendu visuel par type (carte bancaire, QR Wi-Fi, anneau TOTP)

**Pourquoi.** Tous les types d’éléments partagent une présentation tabulaire
uniforme. Un rendu dédié aux types courants améliore la lisibilité et la
rapidité d’usage.

**À faire** *(après `O12` — découpage de `ItemDialog.tsx`)*
- **Compte et carte** : aperçu visuel de carte bancaire (numéro groupé par 4,
  titulaire, expiration, réseau Visa/Mastercard/CB, copie 1-clic du numéro et
  CVC masqué jusqu’au clic).
- **Wi-Fi** : affichage direct du QR code de connexion (`WIFI:T:…;S:…;P:…;;`)
  prêt à être scanné par un téléphone, avec le mot de passe masqué par défaut.
- **TOTP** : code en blocs lisibles (`123 456`) accompagné d’un anneau de
  décompte SVG fluide passant en couleur d’alerte (`--state-warn` /
  `--state-danger`) dans les 5 dernières secondes.

**Fichiers** : sous-composants de fiche issus de `O12`,
`src/components/TotpCode.tsx`, `src/lib/qr.ts`, `src/styles/app.css`.

**Accord** : maquette en clair et sombre validée avant de coder.

**Terminé quand** `prefers-reduced-motion` et tous les jetons de `tokens.css`
sont respectés, avec tests e2e et captures avant/après sur les 3 types.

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

#### U07 — Espagnol (troisième langue complète)

**État des lieux** (vérifié le 16 décembre 2026 sur origin/main « cbbc6a6 », avant tout code) :

- Deux catalogues coexistent : le catalogue à clés (« i18n.ts », 541 clés, français en source, « MessageKey = keyof typeof fr ») traduit en anglais dans « i18n-en.ts » (« Record<MessageKey, string> », parité portée par le type), et le catalogue par texte source (« i18n-text-en.ts », 1 452 entrées indexées par la chaîne française, servi par « tt() » et vérifié par « scripts/check-i18n.mjs »). Une langue complète couvre les deux.
- « i18n.ts » ne connaît que « 'fr' | 'en' » (« Locale », « LOCALES », « intlLocale » « fr-FR »/« en-US ») ; « loadLocale » charge les deux catalogues anglais par « import() » paresseux (U26), précachés par le service worker (« globPatterns » du build). « I18nProvider » n'affiche la langue demandée qu'une fois son catalogue chargé (repli français entier, jamais un mélange). « main.tsx » précharge la langue enregistrée avant le premier rendu et pose « documentElement.lang ».
- Le sélecteur des Réglages (« SettingsDialog », section Langue) lit « LOCALES » : ajouter « 'es' » à « LOCALES » suffit côté interface. La persistance exige en plus « types.ts » (« language: 'fr' | 'en' ») et « settings.ts » (validation « 'en' | 'fr' »), sinon « 'es' » est relu comme le défaut au rechargement.
- Extension : « extension/public/_locales/{fr,en}/messages.json » (391 clés chacun, ensembles identiques, « default_locale: fr » dans le manifeste, qui ne déclare aucune liste de locales). Chrome choisit la locale du navigateur parmi les dossiers présents : un dossier « es » complet aux mêmes 391 clés active l'espagnol ; un dossier partiel est exclu (jamais de « es » déclaré à moitié).
- Repli existant par chaîne, propre mais partiel hors des deux catalogues : « translateText » et « translate » retombent sur le français quand le catalogue n'est pas chargé ; les erreurs natives (« backendErrors.ts », anglais seulement), les libellés du menu de la barre de menus (Rust, « tray.rs » : « 'en' » sinon français) et les invites biométriques Android (« biometrics.ts » : « 'en' » sinon français) restent en français pour « 'es' ». Limite assumée de cette tâche, reste nommé ci-dessous ; elle ne vaut que pour ces surfaces natives, pas pour les deux catalogues applicatifs, livrés à parité complète.

**Terminologie verrouillée** (une forme par concept, identique dans les deux catalogues et l'extension) : coffre = *bóveda* ; mot de passe = *contraseña* ; mot de passe maître = *contraseña maestra* ; déverrouiller = *desbloquear* ; verrouiller = *bloquear* ; Réglages = *Ajustes* ; élément = *elemento* ; identifiant (nom d'utilisateur) = *nombre de usuario* ; connexion = *inicio de sesión* ; corbeille = *papelera* ; sauvegarde = *copia de seguridad* ; synchronisation = *sincronización* ; extension de navigateur = *extensión del navegador* ; fichier = *archivo* ; pièce jointe = *archivo adjunto* ; compte = *cuenta* ; dossier = *carpeta*. Registre : *usted* neutre dans les phrases adressées à l'utilisateur (impératifs *Seleccione*, *Introduzca*, *Cree* ; possessif *su*), infinitif pour les libellés d'action (*Eliminar*, *Guardar*) ; jamais *vosotros* ni *tú*. Les paramètres « {nom} », les « $1 » de l'extension et les noms propres (Coffre, Argon2id, AES-256-GCM…) sont inchangés.

**À faire** : « src/lib/i18n-es.ts » (« Record<MessageKey, string> », mêmes 541 clés, même ordre) et « src/lib/i18n-text-es.ts » (mêmes 1 452 clés françaises que « EN_TEXT »), traduits depuis le français ; branchement « 'es' » dans « i18n.ts »/« i18n-text.ts » avec le même chargement paresseux (« import() », chunk séparé hors premier écran), « I18nProvider » généralisé, « main.tsx » (« lang »), « types.ts »/« settings.ts » (persistance), option Español via « LOCALES » ; « extension/public/_locales/es/messages.json » aux mêmes 391 clés ; parité vérifiée par les tests i18n étendus et par « check-i18n.mjs » étendu. Aucune chaîne française ni anglaise modifiée hors l'enregistrement de la locale.

**Terminé quand** : parité exacte des trois catalogues prouvée par test (clés et paramètres), sélecteur Español choisi en e2e headless avec libellés déverrouillés traduits puis retour au français, persistance « 'es' » au rechargement, chunks espagnols hors premier écran mesurés (« bun run build && bun run budget »).

**Reste nommé** : erreurs natives (« backendErrors.ts »), menu de la barre de menus (« tray.rs ») et invites biométriques Android (« biometrics.ts ») en espagnol — repli français existant par chaîne en attendant.

### Piste I — Arriver depuis un concurrent
#### E07 — Import direct Dashlane

**État des lieux** (vérifié le 15 décembre 2026 sur origin/main « 635e4d5 »,
avant tout code) :

- `src/lib/import.ts` détecte déjà un JSON Dashlane (`dashlane-json`) si la
  racine porte un tableau `AUTHENTIFIANT`, et `parseDashlaneJson` ne convertit
  que cette liste, en éléments `login` (`title`, `domain`, `login`,
  `password`, `note`, `email` en repli d'identifiant, `secondaryLogin` en
  champ personnalisé). Les autres champs sont nommés dans un avertissement
  (noms tronqués, jamais les valeurs), les entrées vides sont comptées.
- Le fixture réel anonymisé `src/lib/__fixtures__/dashlane-export.json`
  (jeu public pass-import, licence citée dans `__fixtures__/README.md`) ne
  contient que `AUTHENTIFIANT` et `EMAIL` : aucune liste de notes
  sécurisées, de cartes ou de secret TOTP n'y figure. Son entrée « note »
  (titre + note, sans identifiant ni mot de passe) est importée aujourd'hui
  comme un `login` vide, ce qui perd sa nature de note.
- Le CSV Dashlane (avec et sans en-tête, colonne `otpSecret` comprise) est
  déjà lu par le parseur CSV générique ; cette tâche ne le remplace pas.
- `SettingsDialog.tsx` propose déjà « Dashlane — JSON / CSV » dans
  l'assistant de migration, avec le même aperçu, les mêmes refus nommés et
  la même déduplication que les autres sources. Aucun changement
  d'interface n'est attendu si la détection par les listes suffit.
- Le pattern des importateurs dédiés existe : `onePassword.ts` construit ses
  brouillons avec `emptyDraft` (cartes vers `card`, notes vers `note`),
  bornés, sans valeurs dans les messages.

**Format source visé** — l'export JSON déchiffré du coffre Dashlane
(« exporter vos données » depuis Dashlane, fichier non chiffré lu
localement). Deux niveaux de certitude, jamais confondus :

1. *Attesté par le fixture réel du dépôt* : racine objet `AUTHENTIFIANT`
   (tableau d'objets `title, domain, login, password, email, secondaryLogin,
   note`) et `EMAIL` (ignoré : ce n'est pas un élément).
2. *Chemins plausibles documentés par les convertisseurs publics*
   (pass-import, déchiffreurs et convertisseurs communautaires de l'export
   déchiffré Dashlane — Dashlane ne publie pas de schéma stable) : listes
   de notes sécurisées et de cartes de paiement sous des noms de tables
   internes variables selon la version de l'export. Le parseur est donc
   défensif : clés de listes comparées insensibles à la casse et aux
   séparateurs (`NOTE_SECUR`, `noteSecure`, `secureNote`… ;
   `PAYMENT_CC_CLIENT`, `paymentCreditCard`, `creditCards`… ;
   `AUTHENTIFIANT`, `authentifiant`, `credentials`…), champs cherchés
   sous leurs alias documentés. Ce qui n'est pas couvert est nommé ci-dessous
   comme reste, jamais présenté comme un format officiel garanti.

**Mapping champ par champ** (vers `ItemDraft` via `emptyDraft`, bornes
identiques aux autres importateurs, champs inconnus ignorés et nommés) :

| Source Dashlane | Destination Coffre |
| --- | --- |
| `AUTHENTIFIANT[].title` (repli : titre tiré du domaine) | `title` |
| `login` (repli : `email`) | `username` |
| `password` | `password` |
| `domain` | `urls[0]` |
| `note` | `notes` |
| `secondaryLogin` | champ personnalisé « Identifiant secondaire » |
| `otpSecret` / `totp` (alias documentés, absents du fixture réel) | `totp`, normalisé par `normalizeTotpUri` |
| Entrée `AUTHENTIFIANT` sans identifiant, mot de passe ni URL, avec une note | élément `note` (au lieu d'un `login` vide) |
| Liste notes sécurisées : `title`, contenu (`content`/`note`/`text`) | élément `note` (`title`, `notes`) |
| Liste cartes : titre, titulaire (`cardHolder`…), numéro (`cardNumber`…), expiration (`expDate` en `MM/AA`, `AA/MM`, `AAAA-MM`, ou `expMonth`+`expYear`), `cvc`/`cvv`, `pin`, marque (`brand`…), `note` | élément `card` (mêmes champs que l'import 1Password) |
| Entrée malformée (non-objet ou liste non-tableau) | ignorée, comptée dans un avertissement sans aucune valeur |

**Limites assumées** :

- L'export chiffré lié au compte Dashlane (sauvegarde chiffrée et exports
  exigeant le mot de passe maître Dashlane pour être déchiffrés) n'est pas
  déchiffré par Coffre : seul le JSON déchiffré, déjà en clair chez
  l'utilisateur, est lu. Même limite que les autres imports directs.
- Le fixture réel ne contient ni notes sécurisées, ni cartes, ni TOTP :
  ces mappings sont prouvés sur des fixtures synthétiques construites
  d'après les chemins documentés ci-dessus, pas sur un export réel
  contenant ces listes. Toute variante de nom de liste/champ hors des
  alias couverts tombe dans les champs ignorés nommés de l'aperçu.
- Pièces jointes, passkeys, groupes/favoris Dashlane et listes sans
  équivalent d'élément (`EMAIL`…) ne sont pas importés ou sont perdus ;
  les métadonnées (`id`, dates…) sont ignorées.
- Aucun changement de format `.coffre` : les éléments créés sont les types
  existants `login`, `note`, `card`.

**À faire** : parseur dédié `src/lib/dashlane.ts` (détection des listes,
mapping ci-dessus, entrées malformées sautées sans fuite de secret),
enregistrement dans `src/lib/import.ts` (détection + délégation, mêmes
aperçu/refus que les autres sources), tests unitaires sur fixtures
synthétiques, e2e headless du flux Réglages, § de sécurité des imports si
la surface change, CHANGELOG et cette ligne.

**Tests** : rouge d'abord (notes/cartes/TOTP/malformées non convertis).
Unitaires `dashlane.test.ts` + suites d'import existantes ; e2e headless
(fichier fixture Dashlane sélectionné dans Réglages → aperçu → import →
éléments créés aux champs attendus). `bun run typecheck`, `bun run lint`,
`bun run version:check`.

#### U35 — Recherche instantanée dans les réglages

**Pourquoi.** `SettingsDialog.tsx` regroupe plus de dix sections (Général,
Sécurité, Sync dossier, LAN, WebDAV, Extension, Sauvegarde/Import, Modèles,
Activité, Partage, SSH, Mode voyage…). Retrouver un réglage précis demande de
parcourir plusieurs onglets.

**À faire**
- Ajouter un champ « Rechercher un réglage… » fixe en haut de la navigation de
  `SettingsDialog`.
- Indexer en mémoire les titres, sous-titres et descriptions traduits (FR/EN)
  de chaque bloc de réglage ; la saisie filtre les sections et affiche des
  résultats cliquables qui font défiler directement vers le bon bloc en le
  surlignant brièvement.
- Gérer le clavier (`Flèches`, `Entrée`, `Échap` efface la recherche avant de
  fermer la modale) et le mode mobile.

**Fichiers** : `src/components/SettingsDialog.tsx`, `src/styles/app.css`,
`src/lib/i18n-text.ts`, `src/lib/i18n-text-en.ts`.

**Terminé quand** des tests unitaires couvrent le filtrage (FR/EN, insensible
aux accents) et un test e2e vérifie la navigation vers un réglage depuis la
recherche.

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

#### P10 — Anti-hameçonnage v2 (signaux supplémentaires)

**État des lieux v1** (vérifié dans `src/lib/phishing.ts`, `docs/SECURITY.md`
§2.10.1 et `src/lib/phishing.test.ts` avant code) :

- Signaux au remplissage forcé / à l'enregistrement, aucun réseau : `confusable`
  (squelette TR39 réduit + NFKC + leetspeak, même hôte complet qu'un domaine du
  coffre ou des listes populaires 458 Apple + 777 CrUX), `typo` (Damerau-
  Levenshtein ≤ 2, marque ≥ 5 caractères, première lettre conservée ; 1 =
  danger, 2 = avertissement ; marque identique = faute sur le seul TLD),
  `brand-subdomain` (domaine connu ou sa marque comme libellé à gauche du
  domaine enregistrable), `ip` / `http` / `port`, `unknown-domain` (à
  l'enregistrement seulement). Équivalences légitimes embarquées
  (`apple.com`/`icloud.com`, `github.com`/`githubusercontent.com`, …) et
  même domaine enregistrable ne déclenchent rien.
- `src/lib/security.ts` ne connaît aucun de ces signaux : une connexion déjà
  enregistrée sur `paypa1.com`, `paypal.com.evil.io` ou une adresse piégeuse
  n'apparaît ni dans le score, ni au tableau de bord, ni en fiche. Le contrôle
  n'existe qu'au moment du remplissage/ de l'enregistrement (ponts extension).
- Trous prouvables dans v1 : le punycode n'est comparé qu'en hôte complet
  (même TLD), donc `xn--pypal-4ve.io` (pаypal en cyrillique) échappe ;
  la marque collée par tirets au libellé enregistrable
  (`paypal-secure.com`, `secure-paypal.evil.io`) échappe (ni libellé exact,
  ni distance ≤ 2) ; les libellés `xn--` échappent à `typo` et à
  `brand-subdomain` (comparés en ASCII brut) ; l'identifiant d'URL
  (`https://paypal.com@evil.io/…`) n'est jamais regardé.

**Signaux retenus** (chacun : vecteur positif ET négatif nommé) :

1. **Punycode décodé confusable** — si un libellé `xn--` décodé donne, après
   squelette, la marque d'un domaine connu (≥ 5 caractères, domaine
   enregistrable différent, non équivalent), signal `confusable` (existant,
   danger), quel que soit le TLD.
2. **Marque en segment hyphené** — nouveau signal `brand-embedded` (danger)
   quand un segment séparé par `-` du libellé enregistrable égale la marque
   connue et que le libellé n'est pas la marque seule ; la même forme en
   sous-domaine relève de `brand-subdomain` étendu aux segments et au
   décodé. La concaténation sans tiret est **écartée** : `googleapis.com`,
   `microsoftonline.com`, `githubusercontent.com` sont légitimes et déjà
   des négatifs v1.
3. **Typo sur libellé décodé** — `typo` existant appliqué au libellé décodé
   (squelette) quand il est en punycode, garde-fous v1 inchangés (≥ 5,
   première lettre du décodé). La suppression de la première lettre reste
   écartée (collision `icloud`/`cloud` documentée en v1).
4. **Identifiant piégeux dans l'URL** — nouveau signal `userinfo` (danger)
   si le nom d'utilisateur de l'URL désigne un domaine/marque connu différent
   de l'hôte réel, ou si un mot de passe est présent dans l'URL. Le chemin et
   la requête ne sont pas retenus (trop bruyants : redirections légitimes) ;
   l'IP littérale est déjà couverte en remplissage et n'est pas reprise dans
   l'analyse (réseaux locaux légitimes).

**Intégration à l'analyse de sécurité** : nouveau kind `phishing` dans
`security.ts`, calculé contre l'index populaire seul (pas l'index du coffre,
sinon l'adresse de l'élément se masque elle-même), pour les seuls signaux
`danger` d'imitation (`confusable`, `typo`, `brand-subdomain`,
`brand-embedded`, `userinfo`) ; `http` reste `noHttps`, `port` et
`ip` ne sont pas repris pour ne pas recompter ni pénaliser les adresses
locales. Pondération : **−20** au prorata des connexions concernées (entre
`reused` 25 et `no2fa` 15), avec **plafond 60** dès qu'une connexion est
concernée, comme les mots de passe compromis : un secret enregistré pour un
site qui imite un service connu ne doit pas produire un score rassurant.
Affichage réutilisé : catégorie du tableau de bord, plan d'action (priorité
95, critique, après les fuites), bandeau de fiche ; pas de nouveau design, pas
de badge de liste. Libellés FR/EN dans `i18n.ts` / `i18n-en.ts` (+ texte
source du tableau de bord). Aucun réseau, aucune liste de marques nouvelle,
format `.coffre` inchangé ; le score ne change que pour les éléments flaggés.

**Négatifs nommés à garder verts** : vrai sous-domaine d'une marque
(`accounts.google.com`), domaine international légitime
(`xn--mnchen-3ya.de` face au même domaine au coffre), concaténations
légitimes ci-dessus, `paypal.fr` / `paypal.com.br` (marque identique,
TLD national), `notpaypal.com`, identifiant simple dans l'URL
(`https://ada@example.com/…`). Les avertissements v1 de distance 2
vers une marque populaire (par exemple une adresse légitime proche d'une
autre marque réelle) restent propres au remplissage et n'entrent pas dans
le kind d'analyse, qui ne reprend que le danger.

### Piste N — Synchronisation et partage

#### S01 — WebDAV phase 2

**À faire** : synchroniser les pièces jointes chiffrées ; reprise après coupure ;
ne jamais supprimer un fichier encore utilisé par un autre appareil. Tester avec
un **vrai serveur WebDAV** local, pas seulement un faux.

**Terminé quand** deux coffres échangent des pièces jointes malgré coupure,
conflit, disque plein et ancien appareil. Plusieurs PR.

#### S03 — Nextcloud

**État des lieux** (vérifié le 16 décembre 2026 sur origin/main `cbbc6a6`, avant tout code) :

- Aucune configuration Nextcloud : `grep -ri nextcloud src` ne renvoie que
  l’icône de service ; aucun module de configuration, aucune section
  dédiée dans les réglages (rouge ciblé : tests unitaires S03 en échec,
  module `nextcloudSync` absent).
- Le moteur WebDAV S01 est complet et réutilisable tel quel : commandes
  Rust `webdav_propfind`/`get`/`put` conditionnel et blobs chiffrés
  (`src-tauri/src/webdav_sync.rs`), identifiants scellés dans le sidecar
  chiffré `webdavCredentials` du coffre (`vault.ts`, manifeste 3), fusion
  et conflits inchangés (`sync.ts`), harnais WsgiDAV réel en boucle locale
  (`scripts/webdav-test-server.sh`, tests Rust). La seule contrainte
  propre à Nextcloud est son point de terminaison WebDAV
  `/remote.php/dav/files/<identifiant>/` : aucun protocole distant nouveau
  n’est nécessaire, donc aucun client Nextcloud parallèle.
- Trou borné du moteur : la création des collections n’était faite qu’en
  meilleur effort dans le téléversement des blobs ; un coffre sans pièce
  jointe destinataire d’un dossier distant absent écrivait son manifeste
  par PUT vers un parent inexistant (409 sur les serveurs stricts comme
  Nextcloud/SabreDAV). Le provisionnement du manifeste devait donc être
  exposé par les helpers existants (`ensure_collection`).
- `CHANGELOG.md` portait sur `main` des marqueurs de conflit de fusion
  commités (C03/O03) : union documentaire faite dans ce lot (les deux
  entrées sont conservées, les marqueurs retirés).

**Fait** : section « Serveur Nextcloud » dans les réglages de
synchronisation existants (desktop seulement, désactivée par défaut,
aucun appel réseau sans test ou activation explicite) : validation de
l’URL du serveur et des identifiants (HTTPS, boucle locale pour les
tests, URL avec identifiants embarqués ou recherche/fragment refusée),
dérivation de l’URL WebDAV Nextcloud depuis la racine, un sous-dossier
d’installation, `/remote.php/dav` ou une URL dav complète, stockage du
mot de passe d’application dans le sidecar chiffré existant (aucun
nouveau format), provisionnement `Coffre/<id>/` par la nouvelle commande
bornée `webdav_prepare` avant tout PUT, erreurs nommées sans secret
(injoignable, authentification refusée, dossier non créable), et le même
transport de fichiers, de blobs et de résolution de conflits que S01.
La configuration locale ne porte qu’un marqueur sans secret
(`provider: nextcloud`, cible `dav` inchangée) ; passer du WebDAV
générique à Nextcloud demande une désactivation préalable.

**Fichiers** : `src/lib/nextcloudSync.ts` (+ test), `src/lib/syncConfig.ts`,
`src/lib/syncService.ts`, `src/state/VaultProvider.tsx` (+ test de
branchement dans `VaultProvider.webdavBlobs.test.ts`),
`src/components/SyncSettings.tsx`, `src/lib/i18n-text-en.ts`,
`src-tauri/src/webdav_sync.rs` (commande `webdav_prepare` + tests sur le
harnais réel), `src-tauri/build.rs`, `src-tauri/src/lib.rs`,
`src-tauri/capabilities/default.json`, `e2e/sync.spec.ts`,
`docs/SECURITY.md`, `README.md`, `CHANGELOG.md`, cette fiche et la ligne §4.

**Terminé quand** configurer puis synchroniser de bout en bout est prouvé
sur le harnais local : unitaires de validation et de dérivation,
branchement provider sur invoke simulé (provisionnement avant PUT,
aucun secret dans les URL ni dans le fichier persisté), échange réel
entre deux appareils simulés contre WsgiDAV loopback à l’arborescence
`/remote.php/dav/files/<identifiant>/`, refus nommé du provisionnement
sans parent, et e2e headless de la section Nextcloud. Reste hors lot :
la recette sur une vraie instance Nextcloud par le mainteneur (aucun
réseau externe pendant les tests).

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

#### M08 — Expérience mobile et PWA améliorée

**Pourquoi.** Sur écran tactile 390 px (PWA mobile et Android), les
interactions restent calquées sur la souris (pas de geste rapide sur une ligne,
peu de retour tactile visuel).

**À faire**
- **Gestes de balayage sur `ItemRow`** (tactile uniquement) : balayage droite →
  copier le mot de passe ; balayage gauche → basculer favori / menu rapide,
  avec seuil net pour ne pas interférer avec le défilement vertical et respect
  de `prefers-reduced-motion`.
- **Navigation tactile fluide** : retour arrière par glissement depuis le bord
  gauche sur la fiche détail, barre de recherche collée proprement et bouton
  biométrique immédiatement accessible à l’ouverture.
- Vérifier le comportement hors ligne PWA (service worker, installation écran
  d’accueil, zones sûres `env(safe-area-inset-*)`).

**Fichiers** : `src/components/ItemRow.tsx`, `src/components/VaultApp.tsx`,
`src/styles/app.css`.

**Terminé quand** des tests e2e en viewport 390×844 et 360×600 passent sans
débordement horizontal ni conflit de scroll ; essai sur vrai appareil noté dans
« Non vérifié » et au § 7.

### Qualité et documentation

#### O06 — Politique de sécurité publique

**État des lieux** (vérifié le 15 décembre 2026 sur origin/main `635e4d5`, avant tout code) :

- Aucune page publique dédiée n’existe : `docs/POLITIQUE-SECURITE.md` est absent et
  le nom n’apparaît ni dans `docs/SECURITY.md`, ni dans `README.md`, ni dans
  `site/site.json`, ni dans `CHANGELOG.md` (rouge ciblé : `docs:build` passe
  sans la page, `site/dist/politique-securite.html` absent).
- `docs/SECURITY.md` § 2.28 « Divulgation responsable » publie déjà tout le fond :
  contact par avis de sécurité privés GitHub
  (`https://github.com/1wxxhktop/coffre/security/advisories/new`), **Policy** : ce
  document, **Preferred-Languages** : français, anglais, **Expires** : 9 novembre
  2027, aucune prime financière proposée « encore », signalement avec version,
  plateforme, étapes de reproduction et preuve de concept minimale « sans secret
  réel ni donnée personnelle », échanges privés jusqu’à la publication d’un
  correctif, fichier validé par `bun run lint`.
- `public/.well-known/security.txt` dit la même chose en format machine
  (`Expires: 2027-11-09T00:00:00Z`, `Preferred-Languages: fr, en`, Policy vers
  `docs/SECURITY.md`) ; il est validé par `scripts/check-security-txt.mjs` via le lint.
- `docs/VERSIONING.md` (version de référence 0.18.0) : une seule version produit
  pour l’application web/PWA, la coque Tauri, l’extension, le CLI, l’agent SSH, le
  FFI et les crates Rust (§ 1) ; la version mineure précédente « reste supportée
  pour la lecture pendant au moins une release mineure » (§ 7). Aucun support de
  correctif au-delà n’est écrit : la page ne doit pas en inventer.
- `site/site.json` (O01) a déjà une catégorie « Sécurité » (`security-policy`,
  `security`, `privacy`) et son générateur exige que tout document de `docs/`
  soit inscrit au manifeste, sinon `bun run docs:build` échoue.
- `README.md` a une section « Sécurité en bref » qui renvoie déjà à
  `docs/SECURITY.md` : un lien y est donc possible sans créer de section.

**À faire** : créer `docs/POLITIQUE-SECURITE.md` en réutilisant ces formulations
sans en ajouter : portée (composants et versions selon `VERSIONING.md`), canal
de signalement existant (aucun nouveau contact, adresse ou délai), langues et
expiration reprises de `security.txt`, contenu d’un signalement utile (version,
plateforme, reproduction, preuve de concept minimale, sans données réelles ni
accès non autorisé à des systèmes tiers), absence de prime à ce jour, échanges
privés jusqu’à la publication d’un correctif, renvois vers `SECURITY.md` (détail
technique) et `security.txt`. Liens croisés : la page depuis `SECURITY.md` § 2.28
(comme sa page publique dédiée) et depuis « Sécurité en bref » du `README.md` ;
entrée au manifeste du site dans la catégorie Sécurité existante. `security.txt`
n’est pas modifié (hors zone) : son champ Policy continue de pointer vers
`docs/SECURITY.md`, le détail technique.

**Fichiers** : `docs/POLITIQUE-SECURITE.md` (nouveau), `docs/SECURITY.md` (renvoi
seulement), `site/site.json`, `README.md` (section Sécurité existante seulement),
`CHANGELOG.md` (Non publié), cette fiche et la ligne § 4.

**Terminé quand** `bun run docs:build` est vert (page présente dans le `dist`,
liens et ancres vérifiés), `bun run lint` est vert, et chaque fait daté ou
chiffré de la page se retrouve dans `SECURITY.md`, `VERSIONING.md` ou
`security.txt`. En cas de doute, la formulation existante la plus sobre gagne
et cette fiche le note : aucun engagement nouveau (délais, contacts, périmètre
légal) au-delà des textes déjà publiés. La publication GitHub Pages reste
l’accord séparé déjà noté sur la ligne O01.

#### O03 — Diagnostics opt-in locaux

**État des lieux** (vérifié le 16 décembre 2026 sur origin/main `f98564c`, avant tout code) :

- Aucun diagnostic n’existe : `grep -ri diagnostic src e2e` ne renvoie rien,
  aucun réglage `diagnosticsEnabled` dans `src/lib/types.ts`/`settings.ts` et
  aucun instantané exportable (rouge ciblé : tests unitaires O03 en échec —
  module `src/lib/diagnostics.ts` absent, réglage relu `undefined`).
- Politique actuelle : aucune télémétrie, aucun envoi du contenu du coffre
  (`docs/SECURITY.md` § 1 et § 2.13 : « aucune télémétrie ») ; les réglages
  applicatifs vivent dans `localStorage` (`coffre:settings:v1`, schéma relu et
  borné dans `src/lib/settings.ts`), jamais dans le fichier `.coffre`.
- Aucun journal d’erreurs récentes borné n’existe en mémoire : seuls des
  états d’erreur locaux par composant (`useState<string | null>`) existent.
  `recentErrors` est donc absent de la collecte (le builder sait borner
  code + horodatage si une source bornée apparaît, mais rien ne l’alimente).
- Disponibles sans secret au moment de l’export : version d’application
  (`__APP_VERSION__`), plateforme déduite de l’agent utilisateur, version de
  format du fichier ouvert, compteurs (coffres, éléments, corbeille, pièces
  jointes et taille totale des pièces jointes) et présence de l’enveloppe de
  récupération, de l’enrôlement PRF et de l’intégrité — jamais de titres,
  d’identifiants, d’URL, de noms de fichiers, de chemins ni de messages.

**À faire** : bascule explicite « Activer les diagnostics locaux » (désactivée
par défaut, persistée dans les réglages applicatifs seulement) dans la section
Sécurité des réglages ; quand elle est active, bouton « Générer l’instantané »
qui télécharge un JSON local construit par un builder pur à allowlist stricte
(`src/lib/diagnostics.ts`) alimenté par une collecte mince et explicite.
Aucun envoi réseau dans aucun cas, aucun changement de format `.coffre`,
aucune dépendance nouvelle. `SECURITY.md` documente la sous-section
diagnostics en gardant la politique « aucune télémétrie » vraie par défaut.

**Fichiers** : `src/lib/diagnostics.ts` (+ test de non-fuite),
`src/lib/settings.ts`, `src/lib/types.ts`, `src/components/SettingsDialog.tsx`
(section Sécurité existante ; aucune modification de `VaultApp.tsx`, le
dialogue lit déjà coffres/éléments/fichier via `useVault()`),
`src/lib/i18n-text-en.ts`, `docs/SECURITY.md`, `CHANGELOG.md`, `e2e/diagnostics.spec.ts`,
cette fiche et la ligne § 4.

**Terminé quand** la bascule vaut `false` par défaut (migration d’un ancien
réglage absent) et l’instantané généré depuis des fixtures piégées (titres,
secrets, URL, noms de fichiers, chemins, messages dans les entrées) ne
contient aucun d’eux en `JSON.stringify`, prouvé en unitaire et en e2e
headless (téléchargement parsé et asserté).
#### O13 — Découper `VaultProvider.tsx` et `background.ts`

**À faire** : séparer par domaine, sans changement de comportement. Ces fichiers
portent des secrets : petites PR, tests d’abord.

#### C01 et C13 — Dossiers et archivage

Les deux touchent probablement au format. Une note commune d’abord : besoin réel
face aux étiquettes existantes, migration, anciennes versions, synchronisation.

#### C06 — Limites de pièces jointes augmentées + streaming UI

**État des lieux (vérifié au commit de départ fb7be29).** Les constantes
existent déjà en un seul endroit (src/lib/types.ts : 5 Mo par fichier,
10 pièces par élément, 25 Mo par élément, 50 Mo par coffre), mais les
messages « 5 Mo », « 25 Mo » et « 50 Mo » sont recopiés en dur à chaque
contrôle (vault.ts, VaultProvider.tsx, useItemAttachments.ts,
onePassword.ts) et dans docs/SECURITY.md / README.md. La lecture
d’un fichier ajouté se fait d’un bloc : VaultProvider appelle
file.arrayBuffer() complet, puis vault.ts scelle les octets
(sealBytes) et les encode en base64. Le stockage inline est donc
borné par construction : chaque pièce vit dans le fichier .coffre
lui-même (EncryptedAttachmentRecord.data, base64, environ 4/3 de la
taille claire), le fichier entier est relu et réécrit à chaque
mutation. Le desktop possède en parallèle un chemin blob natif déjà
en flux, chiffré par Rust hors du fichier (blobStore.ts, bouton
« Document volumineux ») ; il ne concerne pas l’ajout par sélecteur de
fichier du web/PWA et n’est pas modifié ici. Aucun format .coffre
ne change : les anciennes pièces restent relues à l’identique.

**Limites retenues.** 25 Mo par fichier, 10 pièces par élément
(inchangé), 50 Mo par élément, 64 Mo par coffre (pièces inline).
Justification : le plafond par fichier relève l’ordre de grandeur
demandé (un scan, une photo ou un PDF courant < 25 Mo) ; le plafond
par élément double l’ancien plafond (25 Mo) ; le plafond par coffre
est fixé à 64 Mo de clair pour rester synchronisable : sérialisées
en base64, 64 Mo font environ 85 Mo de caractères, sous les plafonds
de sérialisation existants de 100 Mo côté synchronisation
(MAX_SYNC_FILE_BYTES, MAX_WEB_SYNC_BYTES), avec marge pour le reste
du JSON — 100 Mo de clair inline feraient environ 133 Mo de base64,
au-dessus de ces plafonds, et le fichier resterait chargé entièrement
en mémoire. Les constantes restent définies une seule fois dans
types.ts, avec des messages construits depuis elles (plus aucun
« 5 Mo / 25 Mo / 50 Mo » en dur dans le code des contrôles).

**Streaming UI.** useItemAttachments lit le fichier par morceaux
avant tout appel au coffre : File.stream() quand il est disponible,
repli par tranches (Blob.slice + arrayBuffer borné, 1 Mio) sinon.
Les morceaux sont copiés dans un tampon unique préalloué à la taille
annoncée (File.size), jamais concaténés par copies répétées.
Progression affichée dans la section des pièces jointes, annulation
possible (AbortController) : en cas d’annulation ou d’échec, aucun
appel d’ajout n’a eu lieu, aucune métadonnée partielle n’est créée et
l’historique du coffre est inchangé. Le refus au-dessus des limites
se fait sur la métadonnée File.size, avant toute lecture. Limite
honnête : vault.ts continue de recevoir le tableau complet et de
sceller en une fois (API bytes inchangée, format inchangé), donc le
pic mémoire reste dominé par le stockage inline et la réécriture du
fichier entier ; le streaming supprime la lecture d’un bloc et les
copies répétées côté interface, pas le coût du modèle inline.

**Terminé quand** un fichier de plus de 5 Mo (et sous 25 Mo) s’ajoute
et se relit intégralement après réouverture, un fichier au-dessus de
25 Mo est refusé sans lecture, une annulation ne laisse aucune pièce
partielle, et les suites pièces jointes existantes restent vertes aux
nouveaux seuils.

#### C09 — Archivage et corbeille par coffre

**État des lieux (vérifié au commit de départ 92cf67d).** La corbeille
existe : `deletedAt` (date ou `null`) sur le contenu chiffré de chaque
élément (`src/lib/types.ts`), vue `trash` de `VaultApp.tsx` (liste
triée par date de suppression), `restoreItem` /
`deleteItemPermanently` / `emptyTrash` dans `VaultProvider.tsx` et
purge automatique après le délai de rétention. Le filtrage par coffre
existe déjà comme état global d’interface : `vaultFilter`
`'all' | string` dans `VaultApp.tsx`, choisi dans le menu de la barre
latérale (`Sidebar.tsx`) ; il borne déjà la liste de la corbeille via
`scopedItems`. Mais dans la vue Corbeille elle-même il n’y a **aucun
contrôle** pour changer de coffre : il faut rouvrir le menu de la barre
latérale, dont les compteurs sont ceux des éléments **actifs**
(`vault.itemCount` exclut `deletedAt`), pas de la corbeille. La barre
d’outils de la corbeille n’apparaît que si la liste filtrée est non
vide, et l’état vide annonce « La corbeille est vide » même quand seul
le coffre choisi est sans élément en corbeille. Enfin « Vider la
corbeille » vide **tous** les coffres (`emptyTrash()` sans argument),
même quand un seul coffre est affiché.

**Archives : aucun modèle.** Il n’existe ni champ `archivedAt`, ni vue
Archives, ni filtre `archived` : les seuls « archivé » du code sont le
tag « Archivé » posé à l’import 1Password/CSV
(`onePassword.ts`, `import.ts`), les versions archivées de
l’historique et les conflits archivés de synchronisation. Rendre des
archives filtrables par coffre demanderait donc un champ d’élément —
un changement de format `.coffre`, réservé à la note C13 (« Accord sur
le format d’abord »). Décision requise, hors de cette fiche : champ
dédié (migration, anciennes versions, synchronisation) ou vue sur le
tag existant (tag modifiable par l’utilisateur, donc fragile). **Cette
PR ne change pas le format** et ne crée pas d’archivage ; elle livre la
corbeille par coffre et laisse l’archivage au reste de la ligne.

**À faire (corbeille).** Dans la barre d’outils de la vue Corbeille, un
vrai sélecteur natif accessible, visible dès qu’il y a plusieurs
coffres **et** dès que la corbeille globale est non vide même si le
coffre choisi est vide : « Tous les coffres (N) » + chaque coffre avec
son compteur d’éléments en corbeille. Le sélecteur commande le même
état `vaultFilter` que le menu de la barre latérale (une seule source,
aucune persistance nouvelle : préférence d’interface en mémoire,
jamais dans le coffre). Restaurer et supprimer définitivement restent
les appels existants, inchangés. « Vider la corbeille » reçoit le
coffre affiché en argument optionnel : sans argument (Réglages) il
vide tout comme avant, depuis la vue filtrée il ne vide que le coffre
choisi, et le compteur de la confirmation suit. État vide filtré
explicite (« Corbeille vide pour ce coffre ») avec retour à tous les
coffres.

**Terminé quand** (corbeille) : avec deux coffres, un élément en
corbeille dans B est invisible quand le filtre de la corbeille est sur
A, les compteurs par coffre sont exacts, la restauration depuis la vue
filtrée fonctionne, le vidage filtré ne touche que le coffre choisi,
et `e2e/trash-history.spec.ts` reste vert. L’archivage reste à faire,
bloqué sur la décision de format C13 ; la ligne du § 4 ne passe donc
pas à « Livré » dans cette PR.

#### C10 — Historique de versions avec diff visuel

**État des lieux (vérifié sur origin/main 635e4d5, avant tout code).**
L’historique existe déjà et cette fiche ne change ni le format ni la
création des versions : `HistoryDialog.tsx` liste les versions
déchiffrées à l’ouverture via `getItemVersions` (`listItemVersions`
dans `vault.ts`, 20 dernières au plus, `MAX_ITEM_VERSIONS`), chacune
montrant titre, type et date de remplacement, avec un bouton
« Restaurer » gardé par `ConfirmDialog` (`restoreItemVersion` reste
la seule porte d’écriture). Un instantané est un `ItemContent`
(`VaultItem` sans `id` / `vaultId` / `createdAt` / `updatedAt`) :
tous les champs de l’élément (titre, identifiant, mot de passe,
adresses, TOTP, note, champs personnalisés, étiquettes, favori, dates,
pièces jointes en métadonnées) y sont présents tels quels.
`versionFingerprint` exclut `favorite`, `syncConflict` et
`pinnedAt` : les changer ne crée pas de version. Le diff peut montrer
`favorite` entre une version et l’état actuel ; `syncConflict`,
`pinnedAt` et `deletedAt` en sont exclus (bruit technique). Le dialogue ne
montre aujourd’hui **aucun diff** : pour savoir ce qui a changé,
l’utilisateur doit restaurer (et risquer l’écriture) ou comparer de
mémoire. La résolution de conflit de synchronisation calcule déjà des
lignes champ par champ (`conflictFieldRows`) et masque les secrets
(`SENSITIVE_KEY`, masque `••••••••`, mot de passe des URL masqué)
dans `ConflictResolutionDialog.tsx` ; les champs personnalisés
suivent `isSecretFieldType` (`hidden`, `password`, `pin`,
`totp`, `card`).

**À faire.** Dans le dialogue d’historique, sélectionner une version
affiche son diff visuel **en lecture seule** contre l’élément courant :
champs ajoutés (présents dans l’élément actuel, absents de la version),
retirés (l’inverse) et modifiés, regroupés par kind puis libellé de
champ existant (titre, identifiant, mot de passe, adresse, note, TOTP,
champs personnalisés par leur libellé propre, étiquettes, favori, dates
utiles, et les autres champs des types d’éléments). La logique est un
module pur séparé de l’interface (`src/lib/historyDiff.ts`) :
`diffItemVersions(previous, current)` renvoie des entrées typées
(`added` / `removed` / `modified`, `before` / `after`, drapeau
secret). Les valeurs non secrètes s’affichent avant/après ; les secrets
(mot de passe et TOTP de connexion, numéro/CVC/PIN de carte, IBAN et
numéro de compte bancaires, clés privées et secrets d’API/licence,
codes de secours, champs personnalisés secrets par type
(`isSecretFieldType`, IBAN) ou par libellé sensible — même convention
de nom que le dialogue de conflit —, champs inconnus au nom sensible
ou à valeur non scalaire) ne sont pas sérialisés dans le diff :
seul l’état modifié compte, l’interface affiche un masque. Un
changement de libellé ou de type d’un champ personnalisé, même à
valeur égale, produit aussi une entrée de diff. Les mots de passe
d’une URL affichée sont masqués en gardant l’hôte, ainsi que les
paramètres de query au nom sensible (nom conservé). Les pièces
jointes se comparent par nom et taille uniquement, sans contenu. La restauration existante est
inchangée : le diff n’écrit rien et la confirmation actuelle reste la
seule porte.

**Terminé quand** : le diff visuel des trois cas (ajouté, retiré,
modifié) est prouvé en unitaire (`historyDiff` : modifié, ajouté,
retiré, secret masqué des deux côtés, aucune différence = liste vide,
pièces jointes par nom/taille) et en e2e headless (modifier un élément,
ouvrir l’historique, sélectionner l’ancienne version, ancienne valeur
non secrète visible et mot de passe masqué, restauration toujours
fonctionnelle), sans changement de format `.coffre`.

### Reprises des anciens plans et des audits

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

#### P22 — Liste complète des suffixes publics (Public Suffix List)

**Pourquoi.** Trois listes réduites coexistent sans joker ni exception PSL :
src/lib/public-suffixes.json (39 règles, lue par publicSuffix.ts et par
coffre-core en Rust), le jeu codé en dur dans src/lib/domains.ts (39
règles, anti-hameçonnage et titres) et MULTI_LABEL_SUFFIXES dans
extension/siteExclusions.ts (41 règles à deux étiquettes). Aucune ne connaît
*.sch.uk, *.ck, !www.ck, k12.ca.us ni la plupart des suffixes du secteur privé :
un domaine enregistrable peut donc être tronqué, et un suffixe public méconnu
peut passer pour un domaine enregistrable (RP ID passkey, exclusions).

**À faire**
- Jeu officiel embarqué et daté : télécharger une seule fois la Public Suffix
  List officielle pendant le développement, la ranger en donnée générée sous
  src/lib/ avec date de génération en en-tête, régénérable par un script
  commité sous scripts/ (téléchargement explicite ou fichier local, jamais
  à l'exécution), source, version et licence (MPL-2.0) citées dans NOTICE.
- Algorithme PSL complet dans src/lib/publicSuffix.ts, même API publique
  (isPublicSuffix, registrableDomain inchangés pour les appelants) :
  règles normales, jokers (*.sch.uk) et exceptions (!www.ck) selon la
  spécification officielle, équivalence Unicode/punycode. domains.ts délègue
  à ce module en gardant sa sémantique propre (chaîne non nulle, www retiré).
- Pendant Rust aligné : coffre-core/src/domain.rs lit le même fichier
  généré et applique le même algorithme ; extension/siteExclusions.ts
  délègue aussi ; une seule règle de correspondance dans les contextes qui chargent la liste complète (application, service worker, popup, options), le content script IIFE restant sur le repli réduit avec revérification par le service worker.
- Poids du premier écran mesuré avant/après (bun run build + bun run budget) :
  le jeu complet part dans un chunk paresseux (import(), précédent
  siteSecurity/i18n), le repli synchrone reste le jeu réduit actuel tant
  qu'il n'est pas chargé. Relevé de seuils éventuel au plus juste, daté et
  justifié dans le script budget (processus O11).
- Vecteurs communs test-vectors/public-suffix.json (cas officiels : normal,
  joker, exception, TLD inconnu, casse, point final, Unicode/punycode) relus
  par les tests TypeScript et Rust.

**Fichiers** : scripts/ (générateur), src/lib/publicSuffix.ts et données
générées sous src/lib/, src/lib/domains.ts, extension/siteExclusions.ts,
src-tauri/crates/coffre-core/src/domain.rs, NOTICE, docs/SECURITY.md,
CHANGELOG.md.

**Terminé quand** la liste complète datée et l'algorithme sont livrés, les
vecteurs passent en TS et en Rust, le budget du premier écran est mesuré et
respecté (ou relevé au plus juste avec justification datée), et SECURITY.md
ne dit plus que la liste est réduite. Aucun changement de format .coffre,
aucun appel réseau à l'exécution.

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
| Rejouer S01 avec un ancien binaire réel (phase 1) contre un serveur WebDAV local | Preuve ancien appareil de bout en bout (simulation transport seulement dans #224) |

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
