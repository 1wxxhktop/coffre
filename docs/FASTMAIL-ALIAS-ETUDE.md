# Étude E03 — Ajout de Fastmail (alias masqués JMAP) à côté de SimpleLogin et addy.io

> **Nature :** étude documentaire uniquement. Aucun code métier n’est proposé
> ni livré ici, aucun compte n’a été créé, aucun appel réel avec identifiant
> n’a été fait, aucun achat n’a été effectué. Les formes d’API Fastmail sont
> décrites à partir de connaissances publiques et chaque point non confirmé
> faute de compte est marqué **NON VÉRIFIÉ**.
>
> **Verdict en une phrase :** faisable sous conditions — la migration
> tolérante (lot A, §4) **doit** précéder tout support Fastmail, sinon une
> version antérieure refuse d’ouvrir tout le coffre (§2.5) ; l’intégration
> elle-même (lot B) est un ajout borné au patron SimpleLogin/addy.io déjà
> livré, sous réserve de la validation du compte du mainteneur (lot C).

Référence roadmap : ligne E03 « Alias Fastmail » ([ROADMAP.md](ROADMAP.md),
§7.8) et §6.13 point 1 ([ROADMAP.md](ROADMAP.md) §6.13). Cette étude répond
au lot E01-E04 du pilotage pour le seul cas Fastmail ; Proton est traité en
§7 pour justifier son exclusion.

---

## 1. Question et périmètre

Ajouter Fastmail comme troisième service d’alias distant, à côté de
SimpleLogin et addy.io déjà livrés, en réutilisant :

- le sidecar chiffré `aliasKeys` (une clé API par service) ;
- la commande native `alias_create` et le garde-fou « hôte fixe côté Rust » ;
- le dialogue `EmailAliasDialog` et son opt-in explicite.

Hors périmètre de cette étude et, sauf décision contraire du mainteneur,
hors périmètre v1 de l’implémentation :

- génération d’alias Fastmail depuis l’extension navigateur (§5.4) ;
- création de compte Fastmail, achat d’un plan, manipulation d’un mot de
  passe de signature ou d’un jeton réel par un agent ;
- listing/suppression d’alias existants, rotation de jeton, domaines
  personnalisés non documentés par l’usage réel.

## 2. État actuel (preuves par fichier:ligne)

### 2.1 Les services sont fermés des deux côtés de la frontière

TypeScript — union fermée, répétée à trois endroits :

- `src/lib/types.ts:417` :
  `export type AliasKeyService = 'simplelogin' | 'addy'`, utilisé par
  `EncryptedAliasKeyRecord` (`src/lib/types.ts:419-424`, champ
  `service: AliasKeyService`) et porté par `VaultFile.aliasKeys`
  (`src/lib/types.ts:611-612`).
- `src/lib/vault.ts:205` et `src/state/VaultProvider.tsx:228` :
  `aliasKeys: Partial<Record<AliasKeyService, string>>` (vue déchiffrée
  exposée à l’interface). Les signatures `setAliasKey`/`deleteAliasKey`
  sont typées de même (`src/lib/vault.ts:4972`, `src/lib/vault.ts:4991` ;
  `src/state/VaultProvider.tsx:396-397`).
- `src/lib/aliasServices.ts:9` : `export type AliasService =
  'simplelogin' | 'addy'`, distincte du type sidecar mais alignée dessus ;
  `createRemoteAlias` (`src/lib/aliasServices.ts:11-26`) n’accepte que
  cette union et refuse l’exécution hors runtime Tauri
  (`src/lib/aliasServices.ts:17-19`).

Rust — dispatch fermé par chaînes littérales :

- `src-tauri/src/alias_service.rs:30-53` : seuls `"simplelogin"` (ligne 31)
  et `"addy"` (ligne 38) ont une branche ; tout autre `service` retourne
  « Service d’alias inconnu » (ligne 52).
- interface : le `<select>` de `src/components/EmailAliasDialog.tsx:156-163`
  ne propose que `simplelogin` et `addy` ; l’état initial est codé en dur
  ligne 30.

### 2.2 Validation du fichier : stricte sur le service, par construction Zod

- Schéma d’enregistrement : `src/lib/vault.ts:535-540`,
  `aliasKeyRecordSchema` avec
  `service: z.enum(['simplelogin', 'addy'])` (ligne 536), `data: sealedSchema`,
  `createdAt` borné, `clock` optionnel.
- Le schéma racine `vaultFileSchema` (`src/lib/vault.ts:574-598`) inclut
  `aliasKeys: z.array(aliasKeyRecordSchema).max(10).default([])`
  (ligne 588) : au plus 10 entrées, défaut tableau vide pour les fichiers
  antérieurs à ce sidecar.
- Point d’entrée unique : `parseVaultFile`
  (`src/lib/vault.ts:818-826`) exécute `vaultFileSchema.parse(raw)` et
  convertit tout échec en `VaultValidationError`. `parseVaultFileText`
  (`src/lib/vault.ts:1011-1019`) y délègue après `JSON.parse`.
- Aucun `.strict()` / `.passthrough()` n’est utilisé dans `vault.ts`
  pour les objets du fichier (recherche `strict|passthrough|strip` :
  aucune occurrence dans les schémas du format) ; le comportement Zod par
  défaut s’applique, mais il est ici sans effet sur le rejet : c’est
  l’`enum` fermé ligne 536 qui rejette, avant toute question de champs
  supplémentaires.
- Précédent tolérant existant, mais à un autre niveau : `customFieldSchema`
  (`src/lib/vault.ts:624-635`) transforme un type de champ inconnu en
  `'text'` (commentaire lignes 628-629, `transform` lignes 630-633). Ce
  précédent concerne le contenu **déchiffré** d’un élément, validé par un
  schéma distinct ; il ne s’applique pas tel quel au sidecar du fichier,
  validé avant déchiffrement. Il montre seulement que le dépôt connaît
  déjà le motif « inconnu → dégradation explicite plutôt qu’illisible ».

### 2.3 Chemin de lecture complet d’une clé d’alias

1. Chargement brut → `parseVaultFile` / `parseVaultFileText`
   (`src/lib/storage.ts:112`, `src/lib/storage.ts:248`,
   `src/lib/storage.ts:420`).
2. Déchiffrement sidecar : boucle `src/lib/vault.ts:1978-1990` — pour
   chaque enregistrement, `openJson` avec
   `aliasKeyAad(record.service)` (`src/lib/crypto.ts:346-348` :
   `` `coffre:v1:alias-key:${service}` ``, paramètre déjà typé `string`),
   puis `aliasKeys[record.service] = value.key` si la valeur est une
   chaîne. Un échec de déchiffrement produit un avertissement, pas un
   rejet du coffre (lignes 1987-1989).
3. Écriture : `setAliasKey` (`src/lib/vault.ts:4969-4989`) scelle
   `{ key }` sous la clé maîtresse avec la même AAD, remplace l’entrée du
   même service (filtre lignes 4984-4987) ; `deleteAliasKey`
   (`src/lib/vault.ts:4991-4997`) filtre le service.
4. Rescellage au changement de mot de passe :
   `resealMasterKeySidecars` (`src/lib/vault.ts:4457-4472`) rouvre et
   rescelle chaque entrée, omet les illisibles avec avertissement.
   Exception connue : la récupération par phrase vide volontairement
   `next.aliasKeys = []` (`src/lib/vault.ts:2363`), les clés étant scellées
   par l’ancienne clé maîtresse.
5. Re-signature : `signVaultFile` conserve les entrées par spread avec
   horloge (`src/lib/vault.ts:1500-1502`, `src/lib/vault.ts:1557-1563`) et
   n’écrit la clé que si le tableau est non vide
   (`src/lib/vault.ts:1597`).
6. Fusion de synchronisation TS : `src/lib/sync.ts:428-437` choisit, par
   `service`, l’entrée à `createdAt` le plus récent ; réémission
   conditionnelle ligne 661. Le cœur Rust, lui, recopie les alias du
   fichier local (`src-tauri/crates/coffre-core/src/merge.rs:581`) —
   divergence à inventorier dans le lot A (§4.4).

### 2.4 Couverture par le manifeste d’intégrité (MAC global)

- Le manifeste TS inclut chaque alias comme enregistrement de type
  `alias-key` dont l’`id` est **la chaîne du service** et le ciphertext
  l’empreinte du `data` scellé : `src/lib/vault.ts:1216-1225`.
- Ordre de tri : `RECORD_TYPE_ORDER` place `alias-key` rang 6
  (`src/lib/vault.ts:1127-1138`). Les manifestes 1, 2 et 3 acceptés en
  lecture (`src/lib/vault.ts:157-162`) couvrent donc tous les alias de la
  même façon ; l’écriture signe en manifeste 3.
- Côté Rust, `coffre-core` est **déjà opaque** sur ce sidecar :
  `alias_keys: Vec<Value>` conservés tels quels
  (`src-tauri/crates/coffre-core/src/format.rs:155-156`), manifeste construit
  avec `value_str(alias, "service")` sans énumération des valeurs
  (`src-tauri/crates/coffre-core/src/format.rs:573-587`), rescellage
  générique par `alias_key_aad(service)` (`src-tauri/crates/coffre-core/src/lib.rs:1013-1023`,
  AAD en `src-tauri/crates/coffre-core/src/crypto.rs:211-213`).
- Conséquence importante pour §4 : le goulot strict est **TypeScript
  uniquement**. Le cœur Rust n’a, sur ce point, rien à assouplir — il
  faut seulement le prouver par vecteurs croisés (§4.3).

### 2.5 Comportement d’une ANCIENNE version lisant un service inconnu (prouvé par lecture)

Hypothèse testée : un fichier écrit par une version connaissant
`'fastmail'`, ouvert par la version actuelle (ou toute version portant
l’`enum` de `src/lib/vault.ts:536`).

 Chaîne d’échec, dans l’ordre :

1. `parseVaultFile` (`src/lib/vault.ts:818-826`) appelle
   `vaultFileSchema.parse` ; l’entrée `service: "fastmail"` échoue contre
   `z.enum(['simplelogin','addy'])` → `ZodError`.
2. L’erreur est convertie en `VaultValidationError`
   (« Fichier de coffre invalide : … », ligne 824).
3. Tous les chemins de chargement passent par ce parseur (§2.3 étape 1) :
   le coffre est **intégralement illisible**, pas seulement la clé
   Fastmail perdue. Le déchiffrement (§2.3 étape 2) et la vérification du
   MAC (§2.4) ne sont jamais atteints, puisque la validation structurelle
   précède l’ouverture.
4. Aucun repli « lecture seule tolérante » n’existe pour ce cas : la
   lecture seule actuelle ne couvre que MAC absent/invalide sur fichier
   v4 déjà parsé (`src/lib/vault.ts:1850-1880`).

Conclusion : ajouter `'fastmail'` à l’énumération sans assouplissement
préalable casserait le **downgrade** (réouvrir une copie synchronisée ou
une sauvegarde avec une version antérieure). C’est la cause racine qui
impose l’ordre des lots : tolérance d’abord, service ensuite. À l’inverse,
une version tolérante (§4) qui ne connaît pas encore Fastmail doit
préserver l’entrée opaque en aller-retour, de sorte que la version
Fastmail retrouve sa clé après un passage par l’ancienne copie.

Limite honnête : les versions antérieures à la tolérance restent
strictes à jamais ; la règle de sortie est documentaire (« ne pas
rétrograder sous la version tolérante avec une clé Fastmail enregistrée »,
§4.5), pas technique.

### 2.6 Surface d’attaque actuelle (référence pour §5)

- Commande `alias_create` déclarée dans `src-tauri/build.rs:51`,
  autorisée par `allow-alias-create` (`src-tauri/capabilities/default.json:9`),
  enregistrée dans `generate_handler!` (`src-tauri/src/lib.rs:872`) —
  le trio exigé par AGENTS.md. Tout nouveau nom de commande devrait suivre
  le même trio ; réutiliser `alias_create` évite ce coût.
- Client Rust : timeout 15 s (`src-tauri/src/alias_service.rs:11-16`),
  URL fixes codées en dur (lignes 32 et 44), refus des réponses
  > 100 000 octets (lignes 61-63), alias exigé avec `@` et ≤ 320
  caractères (lignes 74-77). La clé transite en mémoire pour la requête
  puis est oubliée (commentaire lignes 3-5).
- Garde-fou produit : aucun appel sans clic explicite « Générer via le
  service » (`src/components/EmailAliasDialog.tsx:177-186`), clé demandée
  en champ mot de passe (lignes 167-173), enregistrement chiffré seulement
  si la case dédiée est cochée (lignes 187-194).

## 3. API Fastmail « masques » (JMAP / MaskedEmail) — contrat à figer

### 3.1 Ce qui est solidement établi publiquement

- Fastmail expose une API **JMAP** (famille RFC 8620/8621) : session
  découverte, URLs par compte, méthodes préfixées par le nom de la capacité, réponses
  par `methodResponses` avec références d’objets. C’est le cadre général
  JMAP, pas une spécification Fastmail secrète.
- Fastmail publie une extension **Masked Email** pour JMAP (travail IETF
  sur `MaskedEmail/*` : création d’adresses masquées rattachées au
  domaine du compte, description libre, état activé/désactivé/supprimé).
  Les intégrations tierces publiques (gestionnaires de mots de passe)
  l’utilisent via un **mot de passe d’application** Fastmail (jeton),
  présenté en en-tête `Authorization: Bearer …` — patron cohérent avec
  addy.io déjà livré (`src-tauri/src/alias_service.rs:45`).
- Le produit « adresses masquées » de Fastmail est une fonction grand
  public documentée dans l’aide Fastmail : créer une adresse jetable,
  la désactiver ou la supprimer, la renvoyer vers l’adresse réelle.

### 3.2 Points NON VÉRIFIÉS faute de compte (à confirmer au lot C)

Chaque ligne ci-dessous est une **piste**, pas un fait établi par cette
étude. Le lot B figera un contrat mocké ; le lot C tranchera.

| # | Point | État |
|---|-------|------|
| F1 | URL exacte de découverte de session JMAP et champ `apiUrl` renvoyé (forme `https://api.fastmail.com/…`) | NON VÉRIFIÉ — ne pas coder l’URL de session en dur sans capture |
| F2 | Nom de capacité annoncé pour les masques et préfixe de méthodes (`MaskedEmail/create`, `MaskedEmail/get`, `MaskedEmail/query`) | NON VÉRIFIÉ — vérifier la liste de capacités de la session réelle |
| F3 | Forme exacte de l’argument de création : clés attendues (`forDomain`, `description`, `state`, `domain` ?) et valeurs admises du champ d’état à la création | NON VÉRIFIÉ — risque d’échec `invalidArguments` à figer par essai réel |
| F4 | Forme de la réponse de création : localisation de l’objet créé (référence `#` JMAP), champs renvoyés (`id`, et l’adresse `email` est-elle présente à la création ou seulement après `get` ?) | NON VÉRIFIÉ — le client devra probablement enchaîner create→get ; à confirmer |
| F5 | Nom exact du champ adresse dans l’objet masqué (`email`) et contraintes (longueur, domaines autorisés : domaine Fastmail du compte vs domaine personnalisé) | NON VÉRIFIÉ |
| F6 | Portée (scope) minimale du mot de passe d’application : existence d’un scope dédié masques/JMAP, ou jeton tout-puissant ? Révoquabilité granulaire ? | NON VÉRIFIÉ — point de sécurité majeur (§5.2) |
| F7 | Limites de plan : nombre d’adresses masquées, domaines personnalisés réservés à certains plans, quota de création | NON VÉRIFIÉ — ne promettre aucun quota dans l’UI avant confirmation |
| F8 | Codes d’erreur JMAP renvoyés en cas de jeton invalide, scope insuffisant, domaine refusé, quota dépassé ; forme `methodResponses` d’erreur | NON VÉRIFIÉ — le mock du lot B doit couvrir ces branches par hypothèse |
| F9 | Journalisation/aperçu côté Fastmail de l’usage API (visible dans l’activité du compte ?) | NON VÉRIFIÉ |

Règle pour le lot B : tout ce qui est « NON VÉRIFIÉ » ci-dessus devient
une **hypothèse de contrat figée dans le mock**, listée dans le test, de
sorte que le lot C n’ait qu’à cocher/corriger chaque ligne F1-F9 avec des
captures **expurgées** (jamais de jeton réel dans un journal, une URL de
test ou un commit — règle permanente AGENTS.md).

### 3.3 Forme cible côté Coffre (indépendante des détails F1-F9)

Quel que soit le détail JMAP confirmé, l’interface interne doit rester
celle de `src/lib/aliasServices.ts:11-26` inchangée dans son principe :
entrée `{ service, apiKey, description, domain? }`, sortie chaîne =
l’adresse masquée validée (`@`, ≤ 320 caractères, comme
`src-tauri/src/alias_service.rs:74-77`). La traduction JMAP
(découverte de session le cas échéant, `create`, `get` de confirmation)
vit uniquement dans `alias_service.rs`, sous allowlist (§5.1).

## 4. Lot A — Migration tolérante (préalable obligatoire, sans Fastmail)

### 4.1 Objectif

Une version qui ne connaît que SimpleLogin/addy.io ouvre, affiche un
avertissement non bloquant, et **réécrit à l’identique** un fichier
contenant un service inconnu (ex. futur `fastmail`), sans déchiffrer ni
exposer cette clé, et sans la perdre lors d’une re-signature, d’une
rotation de mot de passe ou d’une fusion.

### 4.2 Design

1. **Schéma fichier** (`src/lib/vault.ts:535-540`) : remplacer l’`enum`
   fermé par une chaîne bornée et restrictive, par exemple
   `z.string().regex(/^[a-z0-9-]{1,32}$/)`. Bornes à décider avec le
   mainteneur (§8) : minuscules/digits/tiret seulement, pour que la
   valeur reste sûre dans l’AAD (`src/lib/crypto.ts:346-348`), dans
   l’`id` de manifeste (`src/lib/vault.ts:1219`) et comme clé de `Map`
   (`src/lib/sync.ts:428-437`), et qu’elle ne puisse pas usurper un
   service connu par casse ou homoglyphes.
2. **Types** (`src/lib/types.ts:417`) : distinguer le nom de fil
   (`service: string` sur `EncryptedAliasKeyRecord`) du sous-ensemble
   connu exposé à l’UI (`AliasKeyService` conservé comme type des
   services effectivement utilisables). `OpenedVault.aliasKeys`
   (`src/lib/vault.ts:205`) et `VaultProvider` (`src/state/VaultProvider.tsx:228`)
   ne contiennent que les services connus ; l’entrée inconnue reste
   uniquement dans `OpenedVault.file.aliasKeys` (déjà exposé,
   `src/lib/vault.ts:2070`), opaque.
3. **Ouverture** (`src/lib/vault.ts:1978-1990`) : ne déchiffrer que les
   services connus ; pour un service inconnu, ne pas tenter l’ouverture
   (évite un avertissement trompeur) et ajouter un avertissement explicite
   du type « clé d’un service d’alias non pris en charge conservée telle
   quelle ». Ne jamais écrire la valeur du service inconnu dans un log.
4. **Aller-retour** : les chemins existants propagent déjà l’entrée par
   copie — `signVaultFile` spread (`src/lib/vault.ts:1557-1563`),
   rescellage générique (`src/lib/vault.ts:4457-4472`, AAD déjà en
   `string`), fusion TS par service (`src/lib/sync.ts:428-437`). Le lot A
   vérifie chacun par test plutôt que de les réécrire ; là où un typage
   impose `AliasKeyService`, élargir au type de fil.
   Point de vigilance : la copie Rust `local.alias_keys.clone()`
   (`src-tauri/crates/coffre-core/src/merge.rs:581`) doit être confrontée
   à la fusion TS (qui choisit la plus récente par `createdAt`) ; le lot A
   documente l’écart constaté et n’aligne que si le mainteneur le décide.
   Autre vigilance : récupération par phrase qui vide `aliasKeys`
   (`src/lib/vault.ts:2363`) — comportement existant pour tous les
   services, à conserver et à retester avec une entrée inconnue.
5. **Manifeste** : aucun changement de format — `id` = chaîne du service
   et empreinte du `data` (`src/lib/vault.ts:1216-1225`) couvrent déjà
   l’inconnu, et le Rust est opaque (§2.4). Le lot A le prouve par
   vecteurs, il ne le modifie pas.

### 4.3 Vecteurs et fixtures de compatibilité à ajouter

- `test-vectors/manifest-v2-sidecars.file.json` (entrée `addy` actuelle,
  lignes 84-97) : ajouter un vecteur jumeau avec une entrée
  `service: "fastmail"` (fictive, ciphertext aléatoire de test) et un
  second avec `service: "service-inconnu"` ; régénérer les manifestes
  attendus 1/2/3 dans `test-vectors/manifest-v1-sidecars.manifest.json`,
  `manifest-v2-sidecars.manifest.json`, `manifest-v3-sidecars.manifest.json`
  via `test-vectors/generate-sidecars-vector.ts`, et étendre
  `src/lib/manifestVector.test.ts:9-25` pour recalculer les trois
  manifestes sur ces fichiers.
- Test Rust symétrique dans `coffre-core` (`format.rs` / `lib.rs`,
  modules de tests existants du crate) : manifeste avec service inconnu
  égal octet pour octet à celui du TS sur le même vecteur — même patron
  que `src/lib/coffreCoreVector.test.ts:15-58` pour le fichier Rust.
- Tests TS (`src/lib/aliasKeys.test.ts`, patron lignes 14-33, et
  `src/lib/vault.test.ts` / `src/lib/fixtures.test.ts` pour le parse) :
  - `parseVaultFile` accepte `fastmail` et un inconnu borné, rejette
    toujours une valeur hors bornes (majuscules, > 32, vide, caractères
    de contrôle) ;
  - aller-retour complet : `setAliasKey('simplelogin')` sur un fichier
    contenant l’inconnu → `signVaultFile` → réouverture : l’inconnu est
    présent à l’identique dans `file.aliasKeys`, absent de
    `opened.aliasKeys`, avertissement émis ;
  - rotation de mot de passe (`changeMasterPassword`, patron
    `aliasKeys.test.ts:25-31`) : l’inconnu survit rescellé ;
  - fusion (`src/lib/sync.ts`, patron `src/lib/sync.test.ts`) : l’inconnu
    de chaque côté est arbitré par `createdAt` sans perte ;
  - non-régression downgrade : l’inconnu n’est jamais mappé sur un
    service connu (pas de dégradation silencieuse type `'text'` de
    §2.2 — ici on préserve, on ne convertit pas).
- Fichier à ne pas toucher : les vecteurs `rust-v4.coffre.json` existants
  servent de témoins inchangés.

### 4.4 Fichiers exacts touchés par le lot A

| Fichier | Changement |
|---------|-----------|
| `src/lib/types.ts` (417-424) | `service: string` sur le fil ; `AliasKeyService` conservé pour l’UI |
| `src/lib/vault.ts` (535-540, 1978-1990, 4972, 4991) | schéma borné ; ouverture limitée aux connus + avertissement ; signatures élargies |
| `src/state/VaultProvider.tsx` (228, 396-397, 3791-3823) | inchangé fonctionnellement si le type UI est conservé ; à vérifier |
| `src/lib/sync.ts` (428-437) | typage de fil seulement |
| `test-vectors/*sidecars*` + `src/lib/manifestVector.test.ts` | vecteurs §4.3 |
| `src-tauri/crates/coffre-core/src/format.rs`, `lib.rs` | tests croisés uniquement (code déjà opaque) |
| `docs/SECURITY.md` §2.24, `CHANGELOG.md` (Non publié) | mention du comportement tolérant (hors cette étude) |

Aucun changement à `alias_service.rs`, à `EmailAliasDialog.tsx`, aux
capacités Tauri ni au format de fichier (toujours version 4, manifeste 3).

### 4.5 Règle de sortie

Après le lot A, toute version ≥ lot A peut ouvrir un fichier Fastmail.
Les versions < lot A le rejettent (§2.5). La note de version du lot A doit
le dire ; c’est le prix documenté, pas un défaut caché.

## 5. Lot B — Fastmail mocké (aucun compte réel)

### 5.1 Sécurité : allowlist d’hôtes côté Rust

- Le client Rust ne doit parler qu’à des hôtes Fastmail **fixés en dur**
  dans `alias_service.rs`, patron des lignes 32/44 actuelles. Tension à
  trancher au lot C : si la découverte de session (F1) renvoie une
  `apiUrl` par compte sur un hôte variable, l’allowlist doit être une
  liste de suffixes publics documentés (`api.fastmail.com` et,
  le cas échéant, `*.fastmail.com`), jamais l’URL fournie telle quelle par
  une réponse réseau sans re-validation du schéma `https` et de l’hôte.
  Décision mainteneur requise (§8) avant code.
- Réutiliser le durcissement existant : timeout court, plafond de réponse,
  validation de l’adresse renvoyée (`alias_service.rs:61-77`), erreurs
  génériques sans corps de réponse ni jeton dans le message.
- Commande : réutiliser `alias_create` (trio build.rs/capabilities/lib.rs
  déjà en place, §2.6) avec une branche `"fastmail"` supplémentaire ;
  créer une commande dédiée seulement si la découverte de session impose
  un second aller-retour (décision §8).

### 5.2 Jeton

- Même traitement que SimpleLogin/addy : saisi par l’utilisateur, jamais
  journalisé, jamais en URL ; stocké seulement s’il coche
  « Enregistrer la clé chiffrée dans le coffre »
  (`src/components/EmailAliasDialog.tsx:187-194`), dans le sidecar
  `aliasKeys` chiffré par la clé maîtresse avec AAD par service
  (`src/lib/vault.ts:4978`, `src/lib/crypto.ts:346-348`), ré-enveloppé à
  chaque rotation (`src/lib/vault.ts:4457-4472`).
- Exigence nouvelle liée à F6 : l’UI doit demander (et la doc décrire) le
  jeton au **scope minimal** permettant `MaskedEmail/create` (+ `get` si
  F4 l’impose), avec révocation dans les réglages Fastmail. Si Fastmail
  n’offre aucun scope restreint aux masques, ce fait doit être écrit dans
  `docs/SECURITY.md` avant livraison — un mot de passe d’application
  tout-puissant dans le coffre n’est pas équivalent à la clé addy actuelle.

### 5.3 Action explicite et surface UI

- Même patron que l’existant : génération uniquement sur clic
  « Générer via le service » (`src/components/EmailAliasDialog.tsx:177-186`),
  aucun appel au chargement, aucun appel en Web (desktop seulement,
  `src/lib/aliasServices.ts:17-19`).
- Ajout d’une option `Fastmail` au `<select>` (lignes 156-163) et
  extension de `AliasService` (`src/lib/aliasServices.ts:9`) et d’
  `AliasKeyService` (`src/lib/types.ts:417`) — **après** le lot A.
- Textes FR+EN via `src/lib/i18n-text.ts` (patron des libellés du
  dialogue) ; le champ « domaine » actuel ne doit être réutilisé pour
  Fastmail que si F3/F5 confirment le rôle de `forDomain`, sinon un champ
  dédié (domaine cible) est à concevoir au lot B.

### 5.4 Extension : hors périmètre v1

- Le manifeste d’extension ne déclare en hôtes permanents que le dev
  local (`extension/public/manifest.json`, `host_permissions` lignes
  18-23) et en optionnels `http://*/*` / `https://*/*` (lignes 24-27),
  accordés site par site depuis le popup.
- L’extension ne génère aujourd’hui que des alias **hors ligne**
  copiés dans le presse-papiers (`docs/SECURITY.md` §2.24). Générer un
  alias Fastmail depuis l’extension exigerait soit d’exposer la clé au
  service worker (à proscrire : la clé vit dans le sidecar chiffré du
  coffre), soit un nouvel aller-retour par le pont natif/app Web — nouveau
  périmètre, nouvelles permissions d’hôte pour l’hôte API Fastmail
  à justifier séparément. Recommandation : v1 = dialogue desktop seul,
  extension inchangée. L’acceptation roadmap « alias généré dans
  l’extension » (§6.13) resterait alors partiellement couverte (hors ligne
  oui, Fastmail non) — à faire acter par le mainteneur (§8).

### 5.5 Stratégie de test sans compte

1. **Serveur mock local** imitant le contrat figé du lot B : implémenté
   comme fixture de test Rust (serveur HTTP éphémère sur bouclage) ou
   injection de transport dans `alias_service.rs`, écoutant uniquement
   `127.0.0.1`. Il sert les formes F1-F8 **par hypothèse écrite**,
   notamment : session riche en `apiUrl` piégeuse (http, hôte tiers) que
   le client doit refuser ; `create` nominal ; `create` sans adresse dans
   la réponse imposant un `get` ; erreurs de scope/quota ; réponse
   surdimensionnée ; adresse invalide (sans `@`, > 320).
2. **Contrats figés** : chaque forme servie par le mock est versionnée
   dans le test avec la mention de l’hypothèse F# correspondante ; le lot C
différentiel ne recalibre que le mock, jamais la logique Coffre.
3. **Tests existants à étendre** : `aliasKeys.test.ts` (patron §4.3) avec
   le service `fastmail` désormais connu ; test unitaire du parseur de
   réponse JMAP (extraction de l’adresse, refus des formes ambiguës) ;
   e2e du dialogue desktop avec mock (option visible, génération, case
   « enregistrer la clé », absence de clé en clair dans le fichier).
4. **Ce que le mock ne prouve pas** : aucun des points F1-F9 en réel.
   Le livrable du lot B doit le dire dans sa PR (« Non vérifié : tout le
   contrat réel Fastmail »).

## 6. Lot C — Validation par le mainteneur avec SON compte

- Seul le mainteneur crée/utilise son compte Fastmail et son mot de passe
  d’application ; aucun agent ne voit ni ne manipule ce secret (règle
  permanente AGENTS.md, étendue par prudence aux jetons d’alias).
- Protocole proposé (dans la PR du lot C, captures expurgées uniquement) :
  1. créer le jeton au scope minimal offert, noter F6 ;
  2. rejouer F1→F5 en réel, corriger le contrat figé du mock ;
  3. vérifier F7 (limites du plan du mainteneur) et F8 (erreurs) ;
  4. créer un alias de test via Coffre, vérifier la réception,
     désactiver/supprimer l’adresse **depuis Fastmail** (le lot B ne
     livre ni désactivation ni suppression côté Coffre) ;
  5. cocher chaque ligne F1-F9 : confirmé / corrigé / écart documenté.
- Critère de sortie : les neuf points F1-F9 ont chacun un statut écrit ;
  tout écart de contrat est corrigé dans le client et le mock avant
  fusion. Sans ce lot, le support Fastmail ne doit pas être annoncé
  comme livré.

## 7. Pourquoi Proton est exclu du lot

- Le dépôt ne contient **aucune** API d’alias Proton documentée et stable :
  `docs/PROTON-PASS.md:109-114` établit que le backend Proton (comptes,
  partage, fonctions de service « alias, surveillance de fuites, etc. »)
  n’est pas publié ; les clients publics supposent compte + API +
  stockage distant sans option locale (`docs/PROTON-PASS.md:103-107`).
- Les seules occurrences « alias Proton » du code sont l’import d’une
  note (`src/lib/import.ts:868`), c’est-à-dire une donnée lue dans un
  export tiers, pas une API d’écriture.
- Les alias Proton (« pass-inbox ») passent par l’API propriétaire du
  compte Proton : surface non documentée publiquement de façon stable,
  non couverte par un contrat JMAP ouvert comparable à §3, et couplée à
  l’authentification du compte. La fonder reviendrait à deviner un
  protocole privé — exactement ce que §3.2 interdit pour Fastmail faute
  de compte, mais sans l’excuse d’une spécification publique.
- Décision proposée : E04 reste une ligne roadmap en attente d’une API
  publique documentée par Proton ; aucun sous-lot n’est chiffré ici.

## 8. Découpage en sous-lots, efforts et décisions requises

Efforts au sens roadmap (S/M/L) avec estimation indicative en
jours-homme de réalisation+tests, à confirmer par le mainteneur.

| Lot | Contenu | Effort | Estimation | Livrable vérifiable |
|-----|---------|--------|-----------|---------------------|
| **A** | Migration tolérante (§4) : schéma borné, types de fil, ouverture/sauvegarde des inconnus, vecteurs TS+Rust, tests aller-retour/rotation/fusion | M | 3-5 j | Fichier avec service inconnu ouvert par l’ancienne UI, préservé octet pour octet hors horloge/MAC ; vecteurs croisés verts |
| **B** | Fastmail mocké (§5) : branche Rust allowlist + JMAP sur contrat figé, option dialogue, i18n FR/EN, e2e sur mock, doc `SECURITY.md` §2.24 | M | 4-7 j | Génération complète contre mock local ; PR portant « Non vérifié : contrat réel F1-F9 » |
| **C** | Validation compte du mainteneur (§6) + recalibrage contrat/mock | S | 1-2 j + temps mainteneur | Matrice F1-F9 cochée sur captures expurgées ; alias réel créé/reçu/supprimé |

Total indicatif : 8-14 jours-homme, en trois PR séparées et fusionnables
séparément (A est utile même si B/C sont abandonnés).

### Décisions du mainteneur requises AVANT code

1. **Ordre et séparation** : lot A livré (et publié dans une version) avant
   tout code Fastmail ? (recommandé : oui — §2.5).
2. **Bornes du nom de service** de fil : regex exacte (proposition
   `^[a-z0-9-]{1,32}$`, §4.2) et comportement voulu au-delà (rejet du
   fichier vs entrée ignorée).
3. **Identifiant Fastmail** côté Coffre : `fastmail` (recommandé, cohérent
   avec `simplelogin`/`addy`).
4. **Allowlist JMAP** : hôtes fixes seulement, ou suffixe `*.fastmail.com`
   validé (dépend de F1) ; réutilisation de `alias_create` vs commande
   dédiée si découverte de session.
5. **Scope de jeton minimal** acceptable (F6) et, s’il n’existe pas de
   scope restreint, acceptation explicite du risque dans `SECURITY.md`.
6. **Extension v1** : exclusion actée (§5.4) malgré l’acceptation roadmap
   « généré dans l’extension » (§6.13).
7. **Downgrade** : note de version interdisant la réouverture < lot A avec
   clé Fastmail enregistrée ; avertissement UI éventuel côté lot A.
8. **Périmètre fonctionnel v1** : création seule (recommandé) —
   pas de listage, désactivation ni suppression d’alias depuis Coffre.

## 9. Non vérifié par cette étude

- Tout le contrat réel Fastmail F1-F9 (§3.2) : aucune requête réelle,
  aucun compte, aucune documentation téléchargée dans ce lot.
- Le comportement exact de divergence fusion Rust/TS sur `aliasKeys`
  (§2.3 étape 6) : constaté par lecture, non éprouvé par un test.
- La couverture manifeste sur un fichier **réellement** produit avec un
  service inconnu : déduite de la lecture (`src/lib/vault.ts:1216-1225`,
  `coffre-core` opaque), à prouver par les vecteurs du lot A.
- L’existence d’un précédent de tolérance équivalent dans les versions
  antérieures à 0.17.0 : hors périmètre, les lignes citées sont celles du
  worktree courant.