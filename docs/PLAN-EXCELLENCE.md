# Plan Excellence — rejoindre les meilleurs, tâche par tâche

Document destiné aux agents de développement. Il découpe en tâches confiables
ce qui sépare encore Coffre des meilleurs gestionnaires de mots de passe.

- [ROADMAP.md](ROADMAP.md) reste la référence : vision, concurrents, backlog.
- [PLAN-UX.md](PLAN-UX.md) reste la référence pour l’interface (U14 à U19).
- Ce plan dit **quoi faire ensuite, dans quel ordre, et qui peut travailler en
  même temps que qui**.

Pour lancer un agent : [PROMPT-AGENT-EXCELLENCE.md](PROMPT-AGENT-EXCELLENCE.md).

État relevé le 10 décembre 2026 sur le commit `926c155` (après la 0.18.0).

---

## 1. Ce qui fera la différence

Coffre a déjà beaucoup de fonctions. L’écart avec les meilleurs se joue sur
cinq points, dans cet ordre :

1. **Le remplissage marche partout, sans risque.** C’est l’usage quotidien.
   Aujourd’hui, l’extension ne propose rien sur une page qui demande d’abord
   l’identifiant seul.
2. **Chaque geste courant est immédiat** : trouver, copier, annuler, au clavier.
3. **L’application reste rapide** avec un gros coffre, et un contrôle empêche
   qu’elle ralentisse.
4. **Arriver depuis un concurrent est simple** et rien ne se perd en route.
5. **La confiance se vérifie** : tests d’attaque, essais sur de vrais appareils.

### Ce que montrent les concurrents et la recherche

| Constat | Conséquence ici |
| --- | --- |
| 1Password propose d’office la passkey quand le compte en a une, et signale les champs manquants d’un compte ([octobre 2026](https://www.1password.community/announcements-52/october-2026-at-1password-personal-ai-agent-integrations-login-item-improvements-and-more-25947)) | A18 |
| 1Password bloque son coffre quand un agent IA pilote le navigateur ([juillet 2026](https://1password.com/press/2026/july/1password-for-claude)) | P17 |
| Bitwarden refait son interface et ajoute l’archivage et les rapports dans l’extension ([bilan 2026](https://bitwarden.com/blog/bitwarden-2026-product-roundup/)) | PLAN-UX, C13 |
| Proton Pass a mis les iframes et les dossiers à son programme ([feuille de route 2026](https://proton.me/blog/pass-roadmap-spring-summer-2026)) | A17, C01 |
| Plusieurs gestionnaires ont été exposés au détournement de clic en 2025 ([CERT/CC](https://kb.cert.org/vuls/id/516608)) | P16 |
| Ceux qui changent de gestionnaire le font surtout pour des raisons d’usage, et déplacent souvent leurs comptes à la main ([ACM CCS 2023, 54 personnes](https://par.nsf.gov/biblio/10520326)) | U01, E06 |

### Mesures de départ

| Mesure | Valeur | Fiabilité |
| --- | --- | --- |
| Fichier JavaScript principal (`dist/assets/index-*.js`) | 803 Ko, 254 Ko compressé | Sûre |
| Fichiers JS et CSS cités par `index.html` | 1 331 Ko non compressés | Sûre |
| Plus gros fichiers source | `ItemDialog.tsx` 4 669 lignes, `VaultProvider.tsx` 4 074, `extension/background.ts` 3 425 | Sûre |
| Temps d’ouverture et d’analyse | À refaire : la machine était saturée pendant l’essai | **Non mesuré** |

---

## 2. Vue d’ensemble

Tailles : **S** une PR courte, **M** une PR moyenne, **L** plusieurs PR.
« Accord » : montrer une maquette ou une note de conception au mainteneur et
attendre sa réponse **avant de coder**.

| Tâche | Sujet | Priorité | Taille | Piste | Accord |
| --- | --- | --- | --- | --- | --- |
| P16 | Menu de l’extension protégé du détournement de clic | P0 | M | R | Non |
| A09 | Connexion en deux étapes | P0 | M | R | Non |
| A17 | Remplissage testé dans un vrai navigateur | P1 | M | R | Non |
| A16 | Menu de champ utilisable au clavier | P1 | S | R | Non |
| A18 | Passkey et méthode habituelle d’abord | P1 | M | R | Oui |
| P17 | Prudence quand le navigateur est piloté | P2 | M | R | Oui |
| U14–U19 | Interface : voir [PLAN-UX.md](PLAN-UX.md) | P0–P1 | S–M | A, B | Voir plan |
| U20 | Annuler une suppression | P1 | S | C | Non |
| U21 | Copier au clavier et aide des raccourcis | P1 | M | C | Non |
| U22 | Recherche qui tolère les fautes | P1 | S | C | Non |
| U23 | Mini-fenêtre d’accès rapide | P1 | L | C | Oui |
| U24 | Ajouter la 2FA depuis une image de QR code | P1 | M | A | Non |
| U25 | Lire un mot de passe sans erreur | P2 | S | A | Non |
| U12 | Densité et taille du texte | P2 | S | C | Oui |
| O11 | Budgets de poids et de vitesse | P0 | S | V | Non |
| U26 | Démarrage plus léger | P1 | M | V | Non |
| U27 | Liste fluide avec 10 000 éléments | P1 | L | C | Non |
| U28 | Analyse de sécurité hors de l’interface | P2 | M | V | Non |
| E06 | Import Bitwarden chiffré | P1 | M | I | Non |
| E05 | Import 1Password avec pièces jointes | P1 | M | I | Non |
| U01 | Assistant de migration | P1 | M | I | Oui |
| P18 | Revue d’attaque interne | P1 | M | S | Non |
| P14 | Fuzzing des fichiers importés | P1 | M | S | Non |
| P06 | Santé des passkeys | P2 | S | S | Non |
| S01 | WebDAV phase 2 : pièces jointes et vrai serveur | P1 | L | N | Non |
| S03 | Nextcloud | P1 | M | N | Non |
| S16 | Conception du partage familial | P1 | M | N | Oui |
| M18 | Créer une passkey depuis Android | P1 | L | M | Non |
| M19 | Remplissage Android : accord par proposition | P1 | M | M | Non |
| U29 | Parcours complet sans souris | P1 | M | Q | Non |
| O12 | Découper `ItemDialog.tsx` | P1 | L | A | Non |
| O13 | Découper `VaultProvider.tsx` et `background.ts` | P2 | L | Q | Non |
| O01 | Site de documentation | P1 | M | D | Oui |
| C01, C13 | Dossiers et archivage | P2 | M | — | Oui (format) |

---

## 3. Ordre et travail en parallèle

**Trois agents au maximum en même temps** : au-delà, les conflits et la machine
ralentissent tout le monde.

```text
Vague 1   P16 ─► A09          U14               O11
Vague 2   A17 ─► A16          U15 ─► U16 ─► U17   U20 ─► U22 ─► U21
Vague 3   E06 ─► E05 ─► U01   U18 ─► U19         U26 ─► U27
Vague 4   P18 ─► P14          S01 ─► S03         M18 ─► M19
Vague 5   A18, U23, U24, U29, O12, S16, O01, puis les P2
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

**Une seule tâche à la fois par piste.** U01 touche aussi l’accueil : la lancer
après U18. U26 déplace des textes traduits : prévenir les autres agents.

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
   § 6. Un émulateur ne le remplace pas.

---

## 4. Tâches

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

### Piste A — Fiche (après U17)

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

---

## 5. Objectifs mesurables

| Objectif | Cible | Tâches |
| --- | --- | --- |
| Remplissage réussi dans un vrai navigateur | ≥ 98 % du corpus | A09, A17 |
| Secret envoyé depuis un menu caché | 0 cas testé | P16 |
| Trouver et copier un mot de passe | Sans souris, moins de 5 s | U21, U22, U23 |
| Recherche, 10 000 éléments | p95 < 100 ms | U22, O11 |
| Déverrouillage, 10 000 éléments | p95 < 2 s | O11 |
| Fichier principal | −25 % | U26 |
| Quitter un concurrent | Moins de 10 min, rapport complet | E05, E06, U01 |

---

## 6. Ce que seul le mainteneur peut faire

| Action | Débloque |
| --- | --- |
| Essayer les bêtas sur un téléphone Android réel | M18, M19, validation des passkeys |
| Essayer sur Windows et Linux réels, ou trouver des testeurs | Parité desktop |
| Essayer avec VoiceOver ([guide](ACCESSIBILITY-MANUAL.md)) | U06 |
| Décider de publier l’extension sur Firefox ([STORES.md](STORES.md)) | Installation et mises à jour simples |
| Décider d’un budget d’audit externe | P07, version 1.0 |

## 7. Volontairement exclu

- **Compte Apple ou achat nécessaire** : Safari, AutoFill macOS, iOS,
  notarisation, signature Windows.
- **Offre entreprise** (SSO, SCIM, SIEM) : pas avant un besoin réel.
- **Cryptographie post-quantique et CXP** : après l’audit et des spécifications
  stables.
- **VPN, cloud Coffre obligatoire, télémétrie** : contraires au projet.

## 8. Suivi

Une ligne par tâche commencée, mise à jour dans sa PR.

| Tâche | État | PR |
| --- | --- | --- |
| — | Aucune tâche commencée | — |
