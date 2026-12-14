# A18 — Note de conception : passkey et méthode de connexion habituelle d’abord

**Statut : note de conception (phase 1 de A18). Aucun code applicatif n’est
modifié par cette note.** Elle attend la validation du mainteneur avant toute
implémentation (fiche A18, § 5 de `docs/TACHES.md` : « note de conception
d’abord, champs existants, aucun changement de format »). Version visée par la
fiche : 0.20, taille M, priorité P1.

Ancrage : lu dans le code de `origin/main` au 13 décembre 2026 (commit
`8876834`, merge de la PR #223). Les références sont des chemins et des symboles,
pas des numéros de ligne, pour rester valables après les fusions en cours.

## 1. Problème et périmètre

Fiche A18 (*Pourquoi*) : l’utilisateur oublie s’il se connecte par mot de passe,
passkey ou « Continuer avec Google », et crée des comptes en double.

À faire (fiche) :

- proposer la passkey en premier quand le compte en a une ;
- permettre de noter « Je me connecte avec… » et l’afficher dans le menu et la
  popup de l’extension ;
- signaler, sans bloquer, un compte sans site ou sans identifiant.

Périmètre de cette note : trancher le stockage de la méthode avec les champs
existants, définir la détection « ce login a une passkey », l’affichage dans
l’application, le menu de champ et la popup, le signalement non bloquant, les
impacts sur les confirmations P16, et un découpage en PR testables. Hors
périmètre : tout changement de format `.coffre`, toute nouvelle permission ou
requête réseau, la déduplication automatique de comptes (C08 existe déjà),
Android (voir question 10).

## 2. État actuel prouvé

### 2.1 Modèle de données (`src/lib/types.ts`, `src/lib/vault.ts`)

- `LoginItem` et `PasskeyItem` sont **deux éléments distincts** du coffre.
  Un login porte `username`, `password`, `urls`, `totp` ; une passkey porte
  `rpId`, `userHandle`, `userName`, `credentialId`, clés et compteur. Aucun
  des deux ne référence l’autre par construction.
- `ItemBase` (tous types) porte déjà : `title`, `notes` (texte libre jusqu’à
  100 000 caractères), `tags` (30 étiquettes de 40 caractères max),
  `customFields` (30 champs max, chacun `{id, label ≤ 80, value ≤ 10 000,
  type, expiresAt?}` — schéma Zod `customFieldSchema`/`itemBaseSchema` dans
  `vault.ts`), `favorite`, `relatedIds` (liens optionnels entre éléments,
  affichés des deux côtés dans `ItemDialog.tsx`, section « Éléments associés »
  avec bouton « Associer »), `expiresAt`, pièces jointes.
- **Il n’existe aucun champ dédié à la méthode de connexion** (« Je me connecte
  avec… ») sur `LoginItem`. Chercher un champ existant pour la méthode revient
  donc à choisir entre `notes`, `customFields`, `tags` et `relatedIds`
  (pour le lien passkey, pas pour le texte de la méthode) — voir § 3.
- La création de passkey (`createPasskeyInVault`, `src/lib/passkeyBridge.ts`)
  crée un élément autonome titré « Passkey · <rpId> » avec le `userName` reçu
  de WebAuthn. **Elle ne crée aucun lien** (`relatedIds`) vers un login
  existant, même quand le `userName` et le domaine correspondent.
- L’affichage app sait déjà montrer les champs personnalisés (lignes de détail
  dans `ItemDialog.tsx`, avec révélation/copie pour les types secrets —
  `isSecretFieldType` dans `src/lib/customFields.ts` : `hidden`, `password`,
  `pin`, `totp`, `card`), les notes (`MarkdownNotes`), les étiquettes et les
  éléments associés. La liste (`ItemRow.tsx`) n’affiche que le sous-titre
  `itemSubtitle` (pour un login : nom d’utilisateur, sinon première URL, sinon
  « Connexion » ; pour une passkey : `userName`, sinon `rpId`) et des badges
  d’alerte limités à compromis/faible/réutilisé (U17).

### 2.2 Extension : résumés, menu, popup

- Le pont entre l’application et l’extension (`searchLogins` dans
  `src/lib/extensionProtocol.ts`, appelé par `ExtensionBridge.tsx` après preuve
  `search`) ne renvoie que des éléments de type `login`. Le résumé
  (`ExtensionLoginSummary`) contient `id`, `title`, `username`, `host`,
  `hasTotp`, `urls`, `favorite`, `updatedAt`. **Aucune mention de passkey, des
  notes ou des champs personnalisés n’y figure**, et l’ordre est :
  correspondance d’hôte (`hostMatches` : exacte ou variante `www`, jamais un
  sous-domaine), puis favori, puis date de modification, puis titre.
- Le menu de champ (`extension/menu.ts`) re-classe ensuite la liste
  (sélection récente d’abord, puis ordre alphabétique). Son sous-titre
  (`summaryText`) vaut : nom d’utilisateur, sinon hôte, sinon « sans
  identifiant » traduit. Les onglets sont Connexions / Cartes / Identités /
  Modèles : **les passkeys n’y apparaissent jamais**.
- La popup (`extension/popup.ts`, `extension/popupModel.ts`) affiche le même
  sous-titre (nom d’utilisateur, sinon hôte). Ses groupes conservent l’ordre du
  pont pour « Pour ce site » (`groupLogins`), puis favoris, puis les cinq
  connexions récentes.
- Le panneau de détails commun (`extension/details.ts`,
  `renderLoginDetails`) n’affiche que identifiant, mot de passe et TOTP, avec
  copie champ par champ. La méthode et les champs personnalisés n’y sont pas
  repris.
- La passkey n’est donc visible aujourd’hui **que si le site déclenche
  lui-même** `navigator.credentials.get()` : `extension/webauthn-main.ts`
  intercepte l’appel dans le monde de la page, le service worker valide
  l’origine (`passkeyRequest`, `proveTabAccess('passkeyGet')`), l’application
  signe via `getPasskeyAssertion` (contrôle `isValidRpId` dans
  `passkeyBridge.ts`), et `extension/passkey.html` demande la confirmation
  (« Utiliser Coffre »). Un compte avec passkey mais dont la page de connexion
  ne propose le choix qu’après un clic « Continuer autrement » reste invisible
  dans le menu et la popup.

### 2.3 Relevé exécuté (données fictives, 13 décembre 2026)

Relevé généré headless par exécution du code actuel (`searchLogins` de
`src/lib/extensionProtocol.ts`) sur cinq éléments fictifs : un login GitHub
« Ada » avec champ personnalisé « Je me connecte avec : Passkey » et une
passkey séparée `github.com`/`ada@example.com`, un login GitHub favori plus
récent, un compte sans site, un compte sans identifiant sur
`sans-id.example.com`. Résultats observés :

| Requête | Résultat actuel |
| --- | --- |
| `github.com` | Le favori passe avant le compte « Ada » alors que celui-ci a une passkey **et** la méthode notée. La passkey (élément séparé) n’apparaît pas ; la méthode n’apparaît nulle part. |
| `sans-id.example.com` | Le compte sans identifiant est listé normalement, sous-titre = hôte. Aucun signal « sans identifiant ». |
| `GitHub` (texte) | Même ordre que ci-dessus : score texte, favori, récence, titre. |
| vide | Le compte sans site apparaît avec `host: ""`, `urls: []`, sans signal. |

Captures de référence de l’état actuel (déjà commitées, 420 × 760) :
`docs/extension-captures/popup-before-dark.png` et
`popup-before-light.png` — une entrée « Example / ada / Fill », sans badge ni
méthode. Les tentatives de régénération headless pendant cette phase (Chromium
headless shell sans service worker d’extension ; canal Chromium complet où la
navigation vers `popup.html` a fermé la cible) ont échoué et sont consignées
dans la PR, rubrique « Non vérifié » : les captures avant/après régénérées
feront partie de la phase d’implémentation (PR2), jamais en mode visible.

### 2.4 Signalements existants à réutiliser

- `incompleteReason(login)` (`src/lib/security.ts`) produit déjà, en français
  codé en dur : « mot de passe absent », « identifiant absent », « URL absente ».
  Le bilan de sécurité l’utilise (catégorie « connexion incomplète ») ; la
  liste ne l’affiche pas (U17 : badges calmes seulement). Le **calcul du score
  ne doit pas changer** (règle § 3 de `docs/TACHES.md`).
- `activePasskeyDomains` (`security.ts`) rapproche déjà passkeys et logins par
  domaine enregistrable (`registrableDomain` de `src/lib/domains.ts`) pour
  proposer « Passkey disponible » quand un site accepte les passkeys sans
  qu’aucune passkey du coffre ne couvre le domaine. C’est le précédent direct
  de la détection proposée au § 4 — sans jamais changer le score.

## 3. Décision : noter la méthode habituelle dans un champ personnalisé conventionnel

Proposition : **un champ personnalisé de type `text`, au libellé conventionnel
« Je me connecte avec », dont la valeur est la méthode en texte libre**
(« Passkey », « Continuer avec Google », « Mot de passe + code par e-mail »…).
Aucune évolution du schéma Zod, du format `.coffre`, de CXF ni des imports :
tout ce qui existe continue de fonctionner, et les anciennes versions ignorent
simplement un champ comme les autres.

Pourquoi ce choix, face aux alternatives :

| Support | Verdict | Raison tirée du code |
| --- | --- | --- |
| `notes` | Rejeté comme support de lecture automatique | Texte libre Markdown jusqu’à 100 000 caractères, rendu tel quel (`MarkdownNotes`), exporté dans CXF comme credential de type note. Y chercher une préfixe « Je me connecte avec » est fragile : traductions, formulations libres, faux positifs dans des notes rédigées pour autre chose. Les notes restent l’endroit du détail (« compte pro, ne pas utiliser le Google personnel »). |
| `tags` | Rejeté | Schéma limité (30 × 40 caractères), sémantique d’organisation/filtre affichée en pastilles dans la liste ; une phrase de méthode (« Continuer avec Google » tient, mais pas une explication) polluerait les filtres. |
| Nouvel attribut dédié sur `LoginItem` | Rejeté en phase 1 (accord de la fiche) | Changement de format : schéma `loginContentSchema`, migration, vecteurs, CXF/import/export, versions anciennes. Le précédent `syncConflict` montre qu’un champ optionnel est techniquement possible, mais la fiche exige d’abord les champs existants. À rouvrir seulement si le mainteneur le décide (question 1). |
| `relatedIds` | Complément, pas support du texte | C’est le bon support du **lien** login ↔ passkey existant (§ 4, règle R1), pas d’une méthode affichable (« Continuer avec Google » n’est pas un élément du coffre). |
| **`customFields`** | **Retenu** | Structuré `{label, value, type}` chiffré avec l’élément ; déjà éditable dans `ItemDialog.tsx` (ajout/suppression de champs, plafond 30) et affiché dans la fiche détail ; exporté tel quel en CXF (`baseCustomFields`, libellé + valeur + type) et en CSV (« libellé : valeur », `customFieldLines` dans `export.ts`) ; les imports les conservent. Le code a déjà la convention « sémantique par libellé » : CXF lit/écrit « Échéance », « Environnement », « Clé privée SSH » comme champs nommés (`fieldValue` dans `cxf.ts`). Un type `text` n’est pas secret (`isSecretFieldType`), donc la valeur peut être résumée dans le menu sans jamais exposer de secret ; la limite d’affichage (120 caractères utiles) est gérée à la lecture. |

Règles de lecture proposées pour la phase d’implémentation (helper pur, testé
en PR1) :

- Normaliser le libellé comme le fait déjà `normalize` dans
  `extensionProtocol.ts` (NFD, accents retirés, minuscules, `trim`) et comparer
  à un ensemble fermé, par exemple : `je me connecte avec`,
  `methode de connexion`, `connexion`, `sign-in`, `login method`,
  `sign-in method`. Liste exacte à valider (question 1). Comparaison **exacte**
  après normalisation, jamais en sous-chaîne, pour éviter les faux positifs
  (« Connexion de secours » reste un champ libre ordinaire).
- Ignorer les champs de type secret et les valeurs vides ; en cas de plusieurs
  champs candidats, prendre le premier dans l’ordre de stockage
  (comportement déterministe, couvert par test).
- Ne jamais écrire automatiquement dans les notes ni renommer les champs de
  l’utilisateur : si le champ disparaît ou est renommé, la méthode cesse
  simplement d’être détectée, sans perte de données.

Saisie (phase d’implémentation, PR3) : dans le dialogue d’édition d’un login,
une rangée dédiée « Je me connecte avec » reliée à ce champ conventionnel —
création du champ s’il n’existe pas, mise à jour de sa valeur sinon, jamais de
doublon — avec suggestions libres (« Passkey », « Mot de passe »,
« Continuer avec Google », « Continuer avec Apple », « Code reçu par
e-mail »…) tout en laissant le texte libre. La forme stockée reste un champ
personnalisé ordinaire. Choix à valider (question 3).

## 4. Détection « ce compte a une passkey » (sans changement de format)

Calcul côté application, sur les éléments déjà déchiffrés, dans le même
endroit que `searchLogins` : le résumé ne transporterait que deux booléens/
chaînes non sensibles (`hasPasskey`, `signInMethod`), jamais `rpId`, clé ni
identifiant de credential. Règles par ordre de force décroissante :

- **R1 — lien explicite.** `login.relatedIds` contient l’`id` d’une passkey
  active, ou l’inverse. C’est le lien que l’utilisateur a créé dans
  « Éléments associés ». Signal le plus fiable.
- **R2 — même compte, même domaine.** Une passkey active dont le domaine
  enregistrable du `rpId` égale celui d’une URL du login, **et** dont le
  `userName` normalisé égale le `username` du login (les deux non vides).
  Même domaine enregistré que `activePasskeyDomains`, mais resserrée par
  l’identifiant pour éviter d’attribuer la passkey au mauvais compte d’un
  domaine partagé.
- **R3 — même domaine seul (à trancher).** Domaine enregistrable commun sans
  identifiant comparable (par ex. passkey « sans nom d’utilisateur », login
  sans identifiant). Proposition : ne **pas** donner la priorité d’ordre sur
  R3 seul ; tout au plus un badge neutre. Ou rien du tout. Voir question 2.

Gardes :

- Éléments à la corbeille (`deletedAt`) ignorés, comme dans `searchLogins` et
  `passkeyItems` (`passkeyBridge.ts`).
- Le badge ne change aucune surface de remplissage : l’entrée est déjà filtrée
  par `hostMatches`/`loginAllowsHost` (exacte ou `www`, schéma et port
  contrôlés). L’assertion passkey elle-même continue d’exiger le flux WebAuthn
  du site et le contrôle `isValidRpId(origin)` de `getPasskeyAssertion`.
- Une seule règle de domaine partagée (règle § 3 de `docs/TACHES.md`) :
  réutiliser `registrableDomain`/`normalizeHostname`, pas de nouvel algorithme
  extension.

## 5. « Proposer la passkey en premier » : ce que cela peut et ne peut pas être

Limite technique structurante : **l’extension ne peut pas initier une
connexion passkey à la place du site.** L’assertion exige un challenge émis par
le serveur du site dans son propre flux (`navigator.credentials.get`), que
`webauthn-main.ts` intercepte. Fabriquer un challenge dans le menu serait à la
fois impossible et dangereux. « En premier » signifie donc, dans cette note :

1. **Ordre d’abord.** Pour le site courant, les logins avec passkey (R1/R2)
   passent avant les autres dans le menu et dans le groupe « Pour ce site » de
   la popup — y compris devant les favoris et la sélection récente si le
   mainteneur le valide (question 5 ; le menu re-classe aujourd’hui par
   `recentId` puis titre, la popup conserve l’ordre du pont).
2. **Badge et ligne de méthode.** Sous-titre enrichi, par exemple
   `ada@example.com · Passkey d’abord` ou, quand la méthode est notée,
   la valeur du champ (« Continuer avec Google ») en sous-titre principal avec
   l’identifiant ensuite. Le libellé exact est une question (8) ; le badge
   porte un texte, jamais la seule couleur (principe U17), et l’`aria-label`
   de l’option annonce titre, identifiant, badge et méthode.
3. **Panneau de détails.** Une rangée « Méthode de connexion » quand elle est
   connue, et une ligne d’information quand une passkey est associée : sur le
   site, choisir l’option passkey — Coffre répondra par sa confirmation
   habituelle (`passkey.html`). La rangée méthode suit le motif des rangées
   actuelles de `details.ts` (valeur en texte, pas d’attribut DOM portant de
   secret) ; elle est non secrète par construction puisque le helper ignore
   les types secrets.
4. **Application.** Dans la fiche détail d’un login : la méthode est déjà
   visible comme champ personnalisé ; s’ajoute une ligne d’information
   « Passkey associée sur ce site » (R1/R2) ouvrant l’élément passkey
   (même motif que la liste « Éléments associés »). Dans la liste, un badge
   neutre « Passkey » est proposé mais soumis à validation au regard des
   badges calmes d’U17 (question 4). Le sous-titre de la palette
   (`vaultSearch.ts`, `itemSubtitle`) reste inchangé en première tranche.

Le bouton « Remplir » reste le remplissage identifiant/mot de passe habituel,
avec exactement les mêmes preuves qu’aujourd’hui (§ 7). Un éventuel bouton
direct « Utiliser la passkey » est traité au § 7 comme une phase séparée
requérant un accord explicite.

## 6. Signalement sans blocage : sans site, sans identifiant

Principe : informer dans la fiche et dans les surfaces de lecture, ne jamais
empêcher l’enregistrement, l’édition ni le remplissage. Des comptes sans
identifiant (mot de passe seul, première étape d’un flux en deux temps) ou sans
URL (compte applicatif, code de secours rattaché…) sont légitimes.

- **Application.** Réutiliser les libellés d’`incompleteReason` dans la fiche
  détail (ligne d’information « Identifiant absent » / « URL absente »),
  traduits proprement au lieu des chaînes codées en dur de `security.ts`, sans
  toucher au score ni aux catégories du bilan. Pas de nouveau badge de liste
  (U17).
- **Menu et popup.** L’entrée reste listée et remplissable. Quand
  `username` est vide mais l’hôte présent, le sous-titre explicite le manque
  au lieu de masquer : hôte suivi du libellé « sans identifiant » validé
  (question 8). Quand ni site ni identifiant ne sont connus, le sous-titre
  actuel (« sans identifiant » générique du menu) est conservé ; ces comptes
  ne correspondent de toute façon à aucune requête d’hôte (`hostMatches`
  exige les deux côtés), seulement à une recherche texte ou à la vue complète.
- **Aucun blocage aval :** `menuFill`/`fetchCredentials`, le premier pas
  « identifiant seul » (`loginFirstStep`) et le remplissage par mot de passe
  seul fonctionnent comme aujourd’hui ; seuls les textes affichés changent.

## 7. Impacts sur les confirmations P16

État actuel (à ne pas affaiblir) : dans le menu intégré, toute action libérant
un secret exige une preuve de visibilité à usage unique — `requestProof`
(`menu.ts`, objet `fill`/`details`/`signup`/`save`/`never`) → le content script
(`content.ts`) prouve que la surface est visible, stable et au premier plan →
le service worker consomme la preuve (`consumeMenuProof`, `background.ts`)
avec écart minimal de 700 ms entre l’affichage et le premier clic accepté
(`MENU_PROOF_MIN_DWELL_MS`, vérifié aussi dans `docs/SECURITY.md` § extension).
Cartes et identités exigent en plus une confirmation explicite dans la surface
d’extension (`showConfirmFill` : titre, résumé non sensible, hôte), re-vérifiée
au clic. Le popup, page propre à l’extension, envoie `DETAILS` sans preuve de
surface mais ses opérations sensibles repassent par `proveTabAccess` côté
service worker. Le clavier A16 fait passer Entrée par **le même chemin que le
clic**, preuve comprise.

Conséquences pour A18 :

- **Tranche 1 (proposée) : aucun nouveau chemin de secret.** `hasPasskey` et
  `signInMethod` sont des données non sensibles jointes à des résumés déjà
  délivrés après preuve `search` ; l’ordre et le badge sont de la présentation.
  Le clic/Entrée « Remplir » suit inchangé : preuve `fill` → `MENU_FILL` →
  `menuFill`. Le panneau de détails suit inchangé : preuve `details` dans le
  menu, même réponse `DETAILS` enrichie de deux champs non secrets dans la
  popup. Aucune preuve nouvelle, aucun affaiblissement, aucune permission.
- **Ordre de présentation et clavier :** la première option (focus initial,
  `tabIndex 0`, Entrée) devient l’entrée passkey quand elle existe. C’est
  voulu (« en premier »), mais doit être testé comme parcours clavier complet
  (A16) et annoncé dans l’`aria-label`. La précédence exacte entre badge
  passkey, sélection récente et favori est la question 5.
- **Bouton direct « Utiliser la passkey » : hors tranche 1 par défaut.**
  Déclencher une signature depuis le menu serait une action libérant un
  équivalent de secret nouvelle : elle exigerait une preuve dédiée, une
  confirmation explicite du type carte/identité dans la surface d’extension,
  la conservation de la confirmation `passkey.html` pour le flux WebAuthn du
  site, des tests de pages locales (menu transparent, recouvert, déplacé — la
  matrice P16) et une mise à jour de `docs/SECURITY.md`. Et elle reste bornée
  par le challenge du site (§ 5). Si le mainteneur l’exige, elle devient une
  PR4 séparée après accord explicite (question 6).
- **Limite résiduelle nouvelle à documenter en implémentation :** un badge
  fondé sur R2/R3 peut être faux sur un domaine partagé (passkey d’un autre
  compte du même domaine). Le badge ne délivre aucun secret, mais un libellé
  trompeur peut induire l’utilisateur à chercher une passkey inexistante pour
  le compte affiché. D’où R1/R2 pour la priorité et la question 2 pour R3 ;
  `docs/SECURITY.md` devra le décrire en PR2.

## 8. Plan d’implémentation découpé en PR testables (après accord)

Chaque PR : titre `[A18] …`, label `full-ci` dès l’ouverture, commits en
français sans attribution, `docs/TACHES.md` mis à jour seulement dans la PR
qui livre (ligne passée à Livré, version 0.20, numéro de PR, reste), captures
avant/après quand l’interface change. Aucune PR ne change le format `.coffre`.

### PR1 — Détection et méthode (logique pure, invisible)

- Nouveau helper pur dans `src/lib` (nom proposé : `loginMethod.ts`) :
  `signInMethodOf(item)` (§ 3) et `loginHasPasskey(items, login)`
  (R1/R2, § 4), réutilisant `registrableDomain`/`normalizeHostname`.
- `searchLogins` enrichit `ExtensionLoginSummary` de `hasPasskey?: boolean` et
  `signInMethod?: string` (affichage tronqué à 120 caractères à la lecture).
  Champs optionnels : un ancien pont/une ancienne extension les ignorent.
  Question du bump de `EXTENSION_BRIDGE_VERSION` en question 7.
- Tests unitaires : libellés avec/sans accents et casse, type secret ignoré,
  valeur vide, premier champ gagnant, lien `relatedIds` dans les deux sens,
  `rpId`/`userName` concordants ou non, sous-domaine par domaine enregistrable,
  éléments supprimés ignorés, résumé sans aucune donnée de clé.
- Fichiers probables : `src/lib/loginMethod.ts` (+ test),
  `src/lib/extensionProtocol.ts`, `src/lib/extension.test.ts`.

### PR2 — Extension : menu, popup, détails

- Affichage du badge et de la méthode dans `extension/menu.ts`
  (`summaryText`, ordre de `renderResults`) et `extension/popup.ts`
  (sous-titre de `createResult`), ordre du groupe « Pour ce site » dans
  `extension/popupModel.ts` (fonction pure déjà testée unitairement).
- Rangée méthode dans `extension/details.ts` via deux champs non secrets de la
  réponse `DETAILS` (`ExtensionCredentials` dans `extensionProtocol.ts` ;
  remplie côté pont, jamais depuis la page).
- Signalement « sans identifiant » en sous-titre (§ 6), sans toucher aux
  chemins `MENU_FILL`/`DETAILS` ni à leurs preuves (§ 7).
- i18n : clés FR dans `extension/i18n.ts`, EN dans
  `extension/public/_locales/en/messages.json` (garde `scripts/check-i18n.mjs`).
- Tests : fonctions pures d’ordre (modèle popup/menu), parcours clavier A16,
  non-régression P16 (preuve `fill`/`details` toujours exigée, confirmation
  carte/identité inchangée), captures avant/après popup 420 × 760 et menu
  380 px en clair/sombre générées **headless** (script adapté, jamais visible),
  `bun run extension:build` + smoke extension.
- Fichiers probables : `extension/menu.ts`, `extension/popup.ts`,
  `extension/popupModel.ts`, `extension/details.ts`, `extension/i18n.ts`,
  locales EN, tests associés, `docs/SECURITY.md` (description du badge et de
  ses limites).

### PR3 — Application : saisie, fiche, liste éventuelle

- `ItemDialog.tsx` (édition d’un login) : rangée « Je me connecte avec »
  créant ou mettant à jour l’unique champ conventionnel, suggestions libres,
  aucun doublon ; affichage dans la fiche via le rendu existant des champs
  personnalisés, plus la ligne d’information passkey associée (R1/R2) ouvrant
  l’élément passkey.
- Signalement non bloquant « Identifiant absent » / « URL absente » dans la
  fiche détail à partir d’`incompleteReason` traduit ; score inchangé.
- Badge « Passkey » en liste seulement si la question 4 le valide.
- i18n FR/EN (`src/lib/i18n.ts`, `src/lib/i18n-text-en.ts` selon le motif des
  chaînes concernées, garde `check-i18n`).
- Tests : `ItemRow.test.ts` si badge, tests du dialogue (création/mise à jour
  sans doublon, champ secret jamais promu en méthode), e2e du parcours
  d’édition, captures avant/après 1366 × 860 et 390 × 844, clair/sombre.
- `README.md` : une phrase décrivant la convention du champ, si le mainteneur
  la souhaite, avec l’implémentation.

### PR4 — (seulement si exigée) Action passkey directe depuis le menu/popup

Voir § 7 : preuve dédiée, confirmation explicite de type carte, matrice de
tests P16 sur pages locales, `docs/SECURITY.md` réécrit, accord explicite du
mainteneur sur cette action précise. Par défaut : **non réalisée**.

## 9. Risques et limites assumées

- **Convention de libellé fragile :** renommer le champ fait disparaître la
  méthode détectée (jamais de perte : le champ reste un champ libre). C’est le
  prix du « aucun changement de format » ; la rangée dédiée de PR3 le rend
  visible et corrigeable.
- **Faux positifs de badge** sur domaines partagés : contenus par R1/R2 pour
  la priorité ; R3 tranché par le mainteneur. Le badge ne délivre rien.
- **Doublons de comptes :** A18 rend la méthode visible et la passkey
  prioritaire, mais ne fusionne et ne supprime rien. La déduplication reste
  C08 ; le signalement de doublons existant du bilan (`duplicates` dans
  `security.ts`) n’est pas modifié.
- **Données d’usage :** la méthode est une donnée d’usage stockée dans le
  contenu chiffré ; elle ne transite vers l’extension qu’en résumé déverrouillé
  comme le nom d’utilisateur aujourd’hui, tronquée à l’affichage, jamais en
  URL ni en attribut sensible.
- **Accessibilité :** badge textuel (pas seulement couleur/icône), ordre visuel
  = ordre de lecture clavier = `aria-label`, conforme au motif listbox
  existant du popup et du menu (A16).

## 10. Questions à valider par le mainteneur

1. Confirmer le support « champ personnalisé conventionnel » (§ 3) plutôt
   qu’un attribut dédié — et valider l’ensemble fermé de libellés normalisés
   (`je me connecte avec`, `methode de connexion`, `connexion`, `sign-in`,
   `login method`, `sign-in method`) ainsi que la règle « premier champ
   concordant, types secrets ignorés ».
2. Règle R3 (domaine commun sans identifiant comparable) : badge neutre sans
   priorité, badge avec priorité comme R1/R2, ou pas de badge du tout ?
3. Saisie dans l’application : rangée dédiée « Je me connecte avec » dans le
   dialogue d’édition (avec suggestions, création/mise à jour de l’unique
   champ conventionnel), ou simple convention documentée sans rangée dédiée ?
4. Badge « Passkey » dans la liste des éléments (`ItemRow`) en plus de la fiche
   détail, ou fiche détail seulement (U17 garde les badges de liste aux
   alertes) ?
5. Préséance d’ordre : la passkey passe-t-elle avant les favoris et avant la
   sélection récente du menu, ou seulement avant l’ordre alphabétique/la
   récence ? S’applique-t-elle aussi quand l’utilisateur a saisi un texte de
   recherche ?
6. Faut-il un bouton direct « Utiliser la passkey » dans le menu/la popup
   (phase séparée avec preuve et confirmation renforcées, § 7), ou la
   tranche 1 — ordre + badge + méthode, le site gardant l’initiative WebAuthn
   — suffit-elle ?
7. Les champs optionnels `hasPasskey`/`signInMethod` du résumé d’extension
   justifient-ils un bump de `EXTENSION_BRIDGE_VERSION` (3 → 4), ou la
   compatibilité optionnelle suffit-elle ?
8. Valider les formulations françaises : badge « Passkey d’abord » (ou
   « Passkey disponible »), sous-titre de méthode (§ 5), mention « sans
   identifiant » (§ 6). Les traductions anglaises suivront.
9. Lors de la création d’une passkey depuis un site, faut-il proposer de lier
   automatiquement (`relatedIds`) un login existant concordant
   (`userName` + domaine), ou garder une détection en lecture seule sans
   écriture ?
10. Android : le badge et la priorité passkey doivent-ils aussi s’appliquer
    aux jeux de données d’autofill Android dans cette tâche, ou A18 se limite
    à l’application bureau et à l’extension ?

## Annexe — Fichiers du code actuel cités

`src/lib/types.ts` (`ItemBase`, `LoginItem`, `PasskeyItem`, `itemSubtitle`),
`src/lib/vault.ts` (`customFieldSchema`, `itemBaseSchema`), `src/lib/customFields.ts`
(`isSecretFieldType`), `src/lib/cxf.ts` (`baseCustomFields`, `fieldValue`),
`src/lib/export.ts` (`customFieldLines`), `src/lib/extensionProtocol.ts`
(`ExtensionLoginSummary`, `searchLogins`, `hostMatches`, `loginAllowsHost`),
`src/lib/passkeyBridge.ts` (`findPasskey`, `createPasskeyInVault`,
`getPasskeyAssertion`), `src/lib/security.ts` (`incompleteReason`,
`activePasskeyDomains`), `src/lib/domains.ts` (`registrableDomain`),
`src/components/ExtensionBridge.tsx`, `src/components/ItemDialog.tsx`,
`src/components/ItemRow.tsx`, `extension/menu.ts`, `extension/popup.ts`,
`extension/popupModel.ts`, `extension/details.ts`, `extension/background.ts`
(`menuFill`, preuves de menu), `extension/content.ts` (preuve de visibilité),
`extension/webauthn-main.ts`, `extension/passkey.html`,
`docs/SECURITY.md` (preuve P16 et limite résiduelle), `docs/TACHES.md` (fiche
A18, règles § 3, ligne § 4).