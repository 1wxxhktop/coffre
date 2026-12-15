# S16 — Note de conception : le partage familial

**Statut : note de conception uniquement (phase S16). Aucun code applicatif,
aucun changement de format ou de protocole dans cette PR d’origine.** Elle
attendait la validation du mainteneur (§ 5, questions Q1 à Q10) avant toute
implémentation.

**Mise à jour du 15 décembre 2026.** Les arbitrages Q1–Q10 ont été validés
tels que recommandés : administrateur unique épinglé qui tranche les
désaccords, catégorie déclarative manuelle sans date de naissance ni
transitions automatiques, enfant en lecture stricte par défaut, adolescent
en `write` pouvant partager ponctuellement (`read` ne le peut pas, tranche
S07), rotation de clé systématique dans le guidage « appareil perdu »
(tranche S09), contact d’urgence de l’enfant en Shamir 2/3 si deux parents
sinon parent unique (tranche S10), granularité coffre entier + partage
ponctuel, option A sans format v5, deux coffres par enfant (personnel +
familial), lecture familiale sur toutes les surfaces dès la v1. La tranche 1
(S06, § 4) est implémentée dans la PR #235 ; les tranches S07 à S10 restent
des fiches distinctes, hors de cette PR.

Ancrage : relevés du 14 décembre 2026 sur `origin/main` au commit `22eb0bd`
(merge de la PR #231). Les références sont des `fichier:ligne` vérifiés par
`grep` à cette date ; elles peuvent glisser après les fusions en cours, les
symboles cités restent la référence stable.

Périmètre de la fiche S16 : invitations, rôles, retrait d’un membre, appareil
perdu, contact d’urgence, conflits, compatibilité avec le partage actuel, et
dire ce que le retrait **ne peut pas** reprendre.

---

## 0. Recommandation en une page

1. **Réutiliser le socle de partage livré (L10), sans nouveau format.**
   Le partage familial v1 est une convention au-dessus du coffre partagé
   actuel : une identité de partage par personne, un paquet signé par
   l’administrateur épinglé du coffre, des enveloppes HPKE par membre, une
   révocation par rotation de clé. Aucune tranche S06–S10 de l’option retenue
   (§ 3, option A) ne touche à la version du fichier `.coffre`, au paquet v1
   ni au bundle v1.
2. **« Famille » = métadonnées déclaratives chiffrées, pas un état civil.**
   Le lien parent → enfant est une déclaration de l administrateur au moment de l émission du paquet par
   l’administrateur qui émet le paquet : empreinte de l’enfant, catégorie
   (enfant / adolescent / adulte), date de création. Pas de date de naissance,
   pas de vérification d’identité légale, pas de transition automatique par
   l’âge en v1 (décision Q2).
3. **Rôles = garde-fous du client honnête, mapping sur `read`/`write`
   existants.** Enfant = `read`, adolescent et adulte = `write`,
   parent-administrateur = l’émetteur épinglé du paquet (il n’existe pas de
   valeur de rôle « admin »). Un membre qui modifie son client et détient la
   clé du coffre peut toujours écrire : les rôles ne sont pas une barrière
   cryptographique (`docs/SECURITY.md:2007-2011`). Toute promesse contraire
   serait fausse.
4. **Un seul administrateur épinglé par coffre en v1** (celui qui signe les
   rôles). Le second parent est membre `write` de confiance. Des
   co-administrateurs délégués exigeraient un paquet v2 signé en chaîne —
   décision explicite du mainteneur (Q1), jamais glissée en douce.
5. **Granularité par défaut : le coffre entier.** Le partage d’un élément seul
   reste le partage ponctuel hors ligne existant (fichier `.coffre-share` +
   clé par un second canal), pas une collection synchronisée par élément.
6. **Le retrait est *forward-only*.** Révoquer tourne la clé du coffre ; le
   membre retiré garde tout ce qu’il a déjà reçu (§ 2.8). L’interface doit le
   dire avant la révocation, pas après.

Si le mainteneur exige l’une des choses suivantes, la conception bascule en
option B (§ 3.2) et S06 s’arrête avant code : co-administrateurs parents,
relations familiales signées opposables entre appareils, date de naissance
stockée et transitions automatiques, partage synchronisé par élément.

---

## 1. État actuel prouvé

Le socle L10 est livré et testé. Ce § le décrit tel qu’il est, pas tel que le
§ 6 de `docs/TACHES.md` l’avait imaginé (voir § 1.9).

### 1.1 Format du fichier et identité de partage

- Le format `.coffre` est en **version 4** : `src/lib/vault.ts:161`
  (`VAULT_FILE_VERSION = 4`), `src/lib/types.ts:640` (`version: 1 | 2 | 3 | 4`),
  `src-tauri/crates/coffre-core/src/format.rs:11` (`VAULT_FILE_VERSION: u8 = 4`).
  Il n’existe pas de format v5 dans le code.
- Chaque fichier `.coffre` personnel porte **une** identité de partage :
  champ `sharing` du fichier (`src/lib/types.ts:663`), type
  `SealedSharingIdentity` (`src/lib/types.ts:576-585`).
- L’identité est une paire **X25519** (HPKE) + une paire **Ed25519**
  (signatures de rôles) : `src/lib/sharing.ts:21-27`. L’empreinte est un
  SHA-256 des deux clés publiques, préfixée `SHA256:`
  (`src/lib/sharing.ts:74-97`, fonction `sharingFingerprint`).
- Les clés publiques et l’empreinte sont en clair ; les clés privées sont
  scellées par la clé maîtresse avec une AAD liée à l’identifiant du fichier
  et aux deux clés publiques (`src/lib/sharingVault.ts:17-24` fonction
  `sharingAad`, `:31` `sealSharingIdentity`, `:68` `openSharingIdentity`).
  Déplacer l’enveloppe vers un autre fichier ou remplacer une clé publique
  fait échouer l’ouverture. Le ciphertext est couvert par le MAC global v4
  (`docs/SECURITY.md:1964-1979`).
- L’identité est ré-enveloppée au changement de mot de passe et supprimée
  lors d’une récupération (`src/lib/sharingVault.ts:116`
  `resealSharingIdentity` ; `docs/SECURITY.md:1975-1978`). Conséquence
  familiale immédiate : **récupérer un coffre détruit son identité de
  partage** ; il faut la recréer et faire ré-émettre les paquets.
- Le cœur Rust traite `sharing` comme une valeur opaque couverte par le
  manifeste MAC (`src-tauri/crates/coffre-core/src/format.rs:162` champ
  `Option<Value>`, `:609-615` et `:662` entrée de manifeste n° 7), refuse
  toute rotation de clé maîtresse quand `sharing` ou `emergency` est présent
  (`src-tauri/crates/coffre-core/src/lib.rs:971-975`), et la fusion Rust
  conserve l’identité **locale** (`src-tauri/crates/coffre-core/src/merge.rs:643`
  `sharing: local.sharing.clone()`).

### 1.2 Paquet, bundle et synchronisation par dossier

- **Paquet de partage v1** : `src/lib/sharingPackage.ts:25-39`
  (`SharedVaultMember`, `SharedVaultPackage` version 1). Il contient, par
  membre, l’identité publique, le rôle **signé Ed25519** par l’administrateur
  (`src/lib/sharing.ts:52-59` `SignedShareRole`, `:337` `signShareRole`,
  `:352` `verifyShareRole`) et la clé du coffre enveloppée HPKE pour ce
  membre (`src/lib/sharing.ts:226` `sealVaultKeyForMember`, contexte lié au
  coffre et au membre `:216`). Il ne contient aucune clé privée ni contenu
  déchiffré (`docs/SECURITY.md:1981-1986`). À l’import, le destinataire
  vérifie la signature, que `issuedBy` est l’administrateur déclaré du
  paquet, et n’ouvre que **sa propre** enveloppe
  (`src/lib/sharingPackage.ts:175-205` `openSharedVaultPackage`).
- Le paquet révèle l’identifiant du coffre et la liste des membres : il se
  transmet par un canal de confiance (`docs/SECURITY.md:1985-1986`). Le
  nom du coffre est choisi par le destinataire à l’import ; l’import ajoute
  un coffre local avec la clé partagée (`src/lib/vault.ts:4708`
  `addSharedVault`).
- **Bundle de contenu v1** : enregistrements déjà chiffrés (éléments,
  pièces jointes, versions, pierres tombales) + le paquet
  (`src/lib/sharedVaultBundle.ts:57-77`, création `:98`), signé Ed25519 par
  l’expéditeur (`:142` `signSharedVaultBundle`). Plafonds 20 000 éléments /
  pièces jointes / versions (`:53-55`). L’import fusionne par identifiant :
  le contenu le plus récent (`updatedAt`) gagne, un écart plus ancien est
  compté en conflit et le contenu distant est ignoré — il n’y a pas d’écran
  de résolution visuelle pour les bundles (comptage dans
  `src/lib/sharedVaultBundle.ts:369` `importSharedVaultBundle`, comparaison
  `:545-568` ; les pierres tombales s’appliquent si plus récentes `:487-514`).
- **Synchronisation par dossier partagé** : chaque membre écrit
  `shared-<coffre>-<empreinte>.coffre-shared.json`
  (`src/lib/sharedSync.ts:26-27`, `:79-84`). À l’import, l’application vérifie
  la signature du bundle, que l’expéditeur est membre du paquet local et a le
  rôle `write` (ou est l’administrateur) ; un bundle non signé, d’un expéditeur
  inconnu, en lecture ou d’un autre administrateur est ignoré
  (`src/lib/sharedSync.ts:109` `syncSharedVault`, contrôles `:180-195`,
  notamment `:183` `senderIsAdmin` et `:189` rejet des expéditeurs en
  `read`). Aucune requête réseau n’est faite par Coffre ; le dossier peut être
  synchronisé par l’utilisateur (iCloud, Dropbox, Syncthing…), texte affiché
  dans `src/components/SharingSettings.tsx:510`.
- Si la clé du coffre change (révocation), l’import adopte la nouvelle clé
  uniquement si le paquet vient du même administrateur épinglé : les clés
  d’éléments locales sont ré-enveloppées et les métadonnées ré-scellées avant
  fusion (`src/lib/sharedVaultBundle.ts:391-420` ; refus explicites
  « Changement d’administrateur… refusé » `:394-396` et « Rotation refusée »
  `:409`). L’adoption est refusée si l’administrateur diffère ou si la clé de
  récupération locale est indisponible (`docs/SECURITY.md:2048-2055`).

### 1.3 Rôles, administrateur, promotion

- Il n’existe que **deux valeurs de rôle** : `read` et `write`
  (`src/lib/sharing.ts:19`). Il n’y a pas de rôle `admin` dans le type.
  L’« administrateur » est l’**émetteur épinglé** du paquet : une seule
  empreinte, stockée dans les métadonnées chiffrées du coffre
  (`adminFingerprint`, lue par `src/lib/vault.ts:4785` `readVaultSharing`,
  écrite par `setVaultSharingMembers`/`sealVaultSharing` `:4840-4900`
  environ). Toute la liste des membres, leurs rôles, l’empreinte admin et le
  paquet local vivent dans le JSON des métadonnées du coffre, scellé par la
  clé du coffre (`vaultMetaAad`) — donc lisibles par tout membre détenteur de
  la clé, et absents du paquet v1 sauf rôles signés.
- Créer un paquet exige d’être cet administrateur : si
  `adminFingerprint` existe et diffère de l’identité locale, l’application
  refuse (« Seul l’administrateur peut modifier le partage de ce coffre »,
  `src/state/VaultProvider.tsx:1277-1285`). Les membres ajoutés par l’UI
  naissent en **`read`** ; l’administrateur s’inscrit lui-même en `write`
  (`src/state/VaultProvider.tsx:1286-1299`, membres en `read` à `:1295`).
  Il n’y a donc aujourd’hui **aucune UI de promotion** `read → write` : la
  seule voie est un nouveau paquet signé par l’administrateur.
- L’historique AUD-13 (un membre `write` s’auto-promouvant administrateur via
  un bundle forgé, `docs/AUDIT-2026-11-11.md:237-249`, périmètre rappelé dans
  `docs/AUDIT-SCOPE.md:42,56`) est corrigé par l’épinglage ci-dessus : un
  paquet d’un autre administrateur est refusé à l’import de bundle
  (`src/lib/sharedVaultBundle.ts:391-396`, testée par
  `src/lib/sharedSync.test.ts` « refuse une rotation décidée par un autre
  administrateur »). C’est ce mécanisme — pas un rôle — que S07 doit
  généraliser, pas contourner.
- L’application du rôle est locale : un coffre `read` refuse création,
  modification, déplacement, corbeille, pièces jointes et suppression
  (`src/lib/vault.ts:2760-2764` `assertVaultWritable`, appelée par toutes les
  mutations d’éléments). Mais un membre qui modifie son client et possède la
  clé partagée peut toujours écrire : les rôles ne sont pas une barrière
  cryptographique contre un membre malveillant (`docs/SECURITY.md:2007-2011`),
  et un membre `write` peut forger des contenus avec la clé partagée
  (`docs/SECURITY.md:2048-2050`).

### 1.4 Révocation et rotation de clé

- Révoquer exige le rôle administrateur, interdit l’auto-révocation de
  l’administrateur, génère une nouvelle clé de coffre aléatoire de 32 octets
  (`src/lib/sharing.ts:281-292` `rotateSharedVaultKey` ; côté fichier,
  `src/lib/vault.ts:4925` `rotateVaultKey` ré-enveloppe les clés d’éléments
  sous la nouvelle clé et incrémente l’époque), ré-enveloppe les clés
  d’éléments et les métadonnées, puis produit un nouveau paquet pour les
  membres restants (`src/state/VaultProvider.tsx:1518-1578`, garde admin
  `:1536-1541`, rotation `:1548-1553`). L’UI annonce « Membre révoqué,
  nouveau paquet généré » (`src/components/SharingSettings.tsx:489` bouton
  Révoquer, `:475` badge Lecture/Écriture).
- La révocation est **forward-only** : l’ancien membre conserve l’ancienne clé
  pour les contenus déjà reçus et ne peut plus lire les nouvelles écritures
  (`docs/SECURITY.md:2012-2015`). Après révocation, le paquet signé par le
  même administrateur peut être adopté automatiquement par les membres
  restants (§ 1.2).
- La rotation Rust est refusée sur un fichier avec identité de partage ou
  accès d’urgence (§ 1.1) : la rotation d’un coffre familial se fait donc dans
  l’application TypeScript (desktop/web), pas via le CLI.

### 1.5 Accès d’urgence (contact de confiance)

- Deux modes existants, sur le **coffre personnel** du propriétaire (pas sur
  le coffre familial) : enveloppe de la clé maîtresse HPKE pour un contact
  unique (`src/lib/emergencyVault.ts:48` `createEmergencyRecord`, types
  `src/lib/types.ts:547-554`) ou parts Shamir `k`/`n` enveloppées par contact
  distinct (`src/lib/emergencyVault.ts:63` `createShamirEmergencyRecord`,
  seuil par défaut 2/3, types `src/lib/types.ts:556-565`). Ouverture :
  `:101` (immédiat) et `:109` (`openShamirEmergencyRecord`, au moins `k`
  contacts). Ré-enveloppement au changement de mot de passe : `:136`.
  Les empreintes des contacts sont revérifiées avant tout ré-scellage (`:36`).
- Le contact doit posséder le fichier `.coffre` **et** sa clé privée
  d’identité de partage. **Sans serveur, aucun délai ne peut être imposé** :
  un accès immédiat s’ouvre dès que le contact a les deux
  (`src/lib/emergencyVault.ts:1-7` en tête de module ;
  `docs/SECURITY.md:2020-2025` ; texte honnête affiché dans
  `src/components/EmergencyAccessSettings.tsx:195-196`). Toute conception
  familiale qui promettrait un « délai de rétractation » serait fausse sans
  serveur tiers — hors programme (aucun serveur Coffre,
  `docs/AUDIT-SCOPE.md` § 3).
- L’UI Shamir demande une identité publique JSON par ligne
  (`src/components/EmergencyAccessSettings.tsx:149-156`, options
  immédiat/Shamir `:129-130`).

### 1.6 Partage ponctuel d’un élément

- Le partage d’**un élément** existe déjà, hors ligne :
  `src/lib/offlineShare.ts:25-27` (format `coffre-share` v1, clé aléatoire de
  32 octets), fichier `:29-36`, création `:191`, ouverture `:237`. Le fichier
  seul ne déchiffre rien ; la clé part en mots EFF ou QR par un second canal
  (`docs/SECURITY.md:1344-1355`). L’expiration est inscrite dans le fichier et
  refusée par l’application qui l’ouvre, mais elle ne peut pas être imposée
  hors ligne (`src/lib/offlineShare.ts:243-249` ;
  `docs/SECURITY.md:1358-1360`). Les pièces jointes binaires ne sont pas
  incluses (`:74` `shareableContent` retire les pièces jointes ;
  `docs/SECURITY.md:1361-1363`).

### 1.7 Surfaces : où vit le partage aujourd’hui

- **Desktop/web (TypeScript)** : identité, paquet, bundle, sync dossier,
  révocation, urgence — tout le socle ci-dessus. Entrée UI unique :
  Réglages → Sécurité (`src/components/SharingSettings.tsx` : identité
  copiable `:330-340`, paquet copié/téléchargé en
  `partage-<coffre>.coffre-shared.json` `:442-444`, membres `:463-495`,
  dossier de partage `:510`, import `:589-638` ;
  `src/components/EmergencyAccessSettings.tsx` pour l’urgence).
- **Rust (`coffre-core`, CLI/Android)** : `sharing`/`emergency` sont opaques,
  couverts par le MAC, jamais interprétés (§ 1.1). Aucune création de paquet,
  aucune révocation, aucune invitation côté Rust au relevé du 14 décembre.
- **Extension** : aucun module de partage au relevé (recherche `sharing` dans
  `extension/` sans résultat hors socle). L’extension voit les coffres par la
  session déverrouillée du desktop ; elle n’invite, ne révoque et ne crée pas
  de paquet. Ce point est un relevé de code, pas un test sur appareil.
- **Tests existants du socle** (relevé du 14 décembre) : `sharing.test.ts`,
  `sharingPackage.test.ts`, `sharingVault.test.ts`,
  `sharingRevocation.test.ts`, `sharedVaultBundle.test.ts`,
  `sharedSync.test.ts`, `sharedSyncConfig.test.ts`, `emergencyVault.test.ts`,
  `offlineShare.test.ts` — 9 fichiers, 1 511 lignes, 49 tests verts au run
  vitest du 14 décembre sur le code inchangé. La famille n’a aucun test
  dédié : il n’y a pas de code famille à tester.

### 1.8 Ce qui n’existe pas (relevé négatif)

Recherche du 14 décembre 2026 sur `src/lib`, `src/components`, `src/state`,
`extension/` et `coffre-core` pour `famille`, `enfant`, `parent` (hors sens
processus/répertoire), `âge`/`minor` au sens personne, date de naissance
comme donnée de membre : **aucun modèle famille, aucun lien de parenté, aucun
champ d’âge, aucun rôle enfant**. Par ailleurs, au même relevé :

- pas d’invitation par QR code pour un **coffre** (le QR existe pour la clé du
  partage ponctuel d’élément et pour le kit d’urgence papier, pas pour une
  identité publique de partage ni pour un paquet) ;
- pas d’invitation par lien (et il ne doit pas y en avoir : aucun secret dans
  une URL, aucun réseau par défaut — modèle de PR, `docs/SECURITY.md` § 2.26
  « aucune requête réseau n’est effectuée ») ;
- pas de co-administrateur, pas de délégation signée, pas de valeur de rôle
  au-delà de `read`/`write` ;
- pas de partage synchronisé par élément (le partage d’élément est ponctuel
  et hors ligne, § 1.6) ;
- pas d’appareil « enfant » avec politique locale distincte : un membre
  `read` est un membre `read`, sur n’importe quel appareil.

### 1.9 Écart avec la fiche § 6

Le § 6 de `docs/TACHES.md:729-743` décrit un chantier « format v5 » (métadonnées
de membres et rôles, invitations fichier/QR/lien, rôles lecture/édition/
partage/administration, contact d’urgence avec délai, audit qui a vu/modifié).
Le code livré a fait d’autres choix, **meilleurs sur la compatibilité** :
format v4 inchangé, deux rôles, invitations par fichier/copie, urgence sans
délai, pas d’audit d’accès (un membre détenteur de la clé lit sans journal).
Cette note part du code livré. Le § 6 reste une intention ; seule une décision
du mainteneur (§ 5) peut rouvrir un format v5.

---

## 2. Modèle familial proposé

### 2.1 Principes

1. **Le socle L10 est l’autorité cryptographique.** Tout ce qui touche à qui
   peut déchiffrer passe par paquet signé + enveloppe HPKE + administrateur
   épinglé. La famille n’ajoute aucune clé, aucun secret, aucun canal.
2. **La famille est une convention déclarative dans les métadonnées
   chiffrées du coffre**, lue par l’UI pour proposer les bons gestes
   (inviter, promouvoir, révoquer). Elle n’est pas une preuve d’état civil,
   pas une vérification d’identité, pas un contrôle parental imposé à un
   client modifié (§ 1.3).
3. **Minimisation** : aucune date de naissance par défaut (donnée sensible,
   visible par tous les membres détenteurs de la clé du coffre familial).
   Catégorie déclarative suffit aux gestes proposés.
4. **Réversibilité par l’administrateur seul** : toute transition (promotion,
   rétrogradation, retrait) est un nouveau paquet signé par l’administrateur
   épinglé, ou une révocation. Jamais une écriture locale non signée qui
   changerait le rôle d’un autre membre.

### 2.2 Relations et « état civil numérique » minimal

Proposition (option A, § 3.1) : dans le JSON des métadonnées du coffre
(aujourd’hui `{name, role, members, adminFingerprint, package}`,
`src/lib/vault.ts:4840-4900`), les membres restent tels quels
(`src/lib/types.ts:568-575`) et un tableau optionnel `familyLinks` est ajouté :

```text
familyLinks[]: {
  parentFingerprint: string   // administrateur épinglé (ou parent membre, voir Q1)
  childFingerprint:  string   // identité de partage de l’enfant
  category:          'enfant' | 'adolescent' | 'adulte'
  createdAt:         string   // ISO, date de déclaration
}
```

- L’enfant est identifié **uniquement par son empreinte de partage** : c’est
  la seule identité que le code sait vérifier. Ni nom d’état civil, ni date
  de naissance, ni lien de parenté légal ne sont demandés ni vérifiés.
- Le lien est créé par l’administrateur au moment où il émet le paquet
  incluant l’enfant ; il est donc adossé à l’émission du paquet par
  l’administrateur. Dans le client honnête, seuls l’interface et le provider
  (identité locale épinglée) permettent cette création, et la déclaration
  exige la correspondance catégorie/rôle signé (enfant ⇒ `read`,
  adolescent/adulte ⇒ `write`). La catégorie elle-même reste dans les
  métadonnées scellées par la clé du coffre : un membre `write` doté d’un
  client modifié peut donc forger ou resceller des liens (impact affichage/
  badge seulement, jamais les permissions — garde applicative administrateur
  en S06 dans le client honnête, jamais source des permissions), sans
  nouveau type de signature en option A. Un bundle ne prouve pas davantage
  l’identité de l’expéditeur pour les liens : il prouve qui a émis le
  bundle, pas que l’administrateur a rédigé le tableau familial.
- Tous les membres détenteurs de la clé du coffre peuvent lire ce tableau
  (métadonnées scellées par la clé du coffre, pas par membre). C’est assumé :
  la famille ne cache rien à ses membres ; un secret inter-membres exigerait
  des enveloppes par membre supplémentaires, hors v1.
- Un enfant peut être lié à plusieurs parents dans le tableau (deux parents
  déclarés), mais **un seul administrateur signe** (§ 2.3). Le tableau
  n’accorde aucun droit supplémentaire au second parent.

### 2.3 Qui invite, qui approuve, qui révoque

- **Invite** : seul l’administrateur épinglé du coffre familial. Il reçoit
  l’identité publique de l’enfant (copier-coller aujourd’hui, QR en S08),
  vérifie l’empreinte hors bande avec l’enfant (le parent voit l’empreinte à
  l’écran des deux côtés — geste existant pour toute identité publique,
  `src/lib/sharing.ts:123` `parsePublicSharingIdentity` recalcule et compare
  l’empreinte), puis génère le paquet. Un parent non-administrateur membre
  `write` **ne peut pas** inviter : `createSharingPackage` refuse déjà tout
  émetteur autre que l’administrateur épinglé (§ 1.3). Si le mainteneur veut
  deux parents invitants, c’est Q1 → option B.
- **Approuve** : l’enfant (ou le parent sur l’appareil de l’enfant) importe
  le paquet ; l’application vérifie la signature du rôle et ouvre la seule
  enveloppe destinée à l’enfant (`src/lib/sharingPackage.ts:175-205`). Il
  n’y a pas de second canal d’approbation serveur : l’approbation est
  l’import lui-même, sur l’appareil de l’enfant, idéalement en présence du
  parent pour la confrontation d’empreinte.
- **Révoque** : seul l’administrateur épinglé, jamais l’administrateur sur
  lui-même (`src/state/VaultProvider.tsx:1536-1541`). La révocation d’un
  enfant, d’un adolescent ou d’un autre adulte suit le même chemin (§ 1.4).
  Un désaccord entre parents se règle donc, en v1, par l’unique
  administrateur ; l’autre parent ne peut ni révoquer ni promouvoir (§ 2.6).

### 2.4 Rôles des enfants (mapping sur l’existant)

| Catégorie familiale | Rôle signé dans le paquet | Ce que le client honnête permet | Ce qu’il refuse déjà |
|---|---|---|---|
| Enfant | `read` | Lire le coffre familial, utiliser les éléments | Toute mutation (§ 1.3), publier un bundle de sync (`src/lib/sharedSync.ts:189`) |
| Adolescent | `write` | Lire et modifier le coffre familial, publier des bundles signés | Émettre un paquet, inviter, révoquer, changer l’administrateur épinglé |
| Adulte (membre) | `write` | Idem adolescent | Idem ; la différence adulte/adolescent est déclarative (catégorie), pas un droit de plus |
| Parent-administrateur | `write` + émetteur épinglé | Tout ce qui précède + inviter, promouvoir, révoquer | Se révoquer lui-même ; transférer l’administration (refusé à l’import, § 1.2) |

Précisions honnêtes :

- `read` enfant n’empêche pas l’enfant de **copier** le contenu lu (chez un
  client modifié qui détient la clé) : c’est inévitable avec une clé de
  coffre partagée, et c’est déjà documenté pour les rôles en général.
- L’enfant garde, sur son fichier personnel, exactement les droits de tout
  propriétaire : son coffre personnel n’est pas gouverné par la famille
  (§ 2.8). Le « contrôle parental » de Coffre se limite au coffre familial
  partagé et aux gestes ci-dessus.
- Créer un partage ponctuel d’élément (`src/lib/offlineShare.ts`) depuis un
  coffre familial en `read` : proposition v1 = refusé pour `enfant`
  (lecture seule du coffre), autorisé pour `adolescent`/`adulte` ; arbitrage
  Q4 validé par le mainteneur, appliqué en S07. Ce refus est applicatif,
  pas cryptographique.

### 2.5 Transitions d’âge

- **Manuelles, par l’administrateur, en v1 recommandé.** Passage
  `enfant → adolescent` = nouveau paquet signé avec rôle `write`
  (promotion, § 1.3 : aujourd’hui sans UI, S07 l’ajoute) + catégorie mise à
  jour dans `familyLinks`. Passage `→ adulte` = catégorie seule (le rôle est
  déjà `write`), toujours par nouveau paquet pour laisser une trace applicative.
- **Pas de transition automatique par l’âge en v1** : elle exigerait une date
  de naissance stockée (sensible, seuil à décider Q2), une horloge d’appareil
  de confiance (l’horloge locale se règle), et une notification. Si le
  mainteneur impose l’automatique, le calcul ne doit jamais porter une
  permission seul : au plus un affichage « cet enfant aura 16 ans le …,
  validez la promotion », la promotion restant un paquet signé.
- Rétrogradation (`adolescent → enfant`, rôle `write → read`) : nouveau
  paquet signé en `read`. Elle ne reprend pas les écritures déjà publiées
  dans le dossier de sync (forward-only, et les bundles déjà déposés restent
  importables par les autres membres tant qu’ils sont dans le dossier).

### 2.6 Récupération : appareil perdu, mot de passe oublié, désaccord

**Appareil remplacé, non compromis présumé** (transfert voulu) : l’enfant
restaure son fichier `.coffre` personnel (sauvegarde ou copie) avec son mot
de passe maître — son identité de partage scellée survit, aucun geste
familial n’est requis. Si le fichier personnel est perdu mais pas compromis
(ex. appareil détruit) : l’enfant crée une **nouvelle identité** sur le
nouvel appareil, le parent-administrateur ré-émet un paquet pour la nouvelle
empreinte et retire l’ancienne empreinte des membres ; sans rotation de clé
si l’ancien appareil est certain d’avoir disparu avec ses données — ce
raisonnement est dangereux si l’appareil est perdu (pas détruit) : dans le
doute, traiter en compromis.

**Appareil perdu ou volé, compromis possible** : révocation de l’ancienne
identité + rotation de clé du coffre familial (§ 1.4), puis ré-invitation
de la nouvelle identité. C’est le seul cas où la rotation est
recommandée systématique (Q5 : la rendre obligatoire dans l’UI familiale).

**Mot de passe maître de l’enfant oublié** : les voies existantes
s’appliquent à son coffre personnel — phrase de récupération / kit papier,
parts Shamir (`src/lib/emergencyVault.ts`), ou contact d’urgence parent sur
le coffre personnel de l’enfant (S10). Le coffre familial n’a pas besoin
d’être touché : la clé du coffre familial, enveloppée dans le fichier
personnel de l’enfant, est restaurée avec lui.

**Désaccord** (un parent veut révoquer/promouvoir, l’autre non) : en v1
l’administrateur épinglé tranche seul (§ 2.3). Le membre révoqué garde les
contenus déjà reçus (§ 2.8) ; le parent non-administrateur ne peut pas
s’opposer cryptographiquement — son recours est hors Coffre (parler,
reprendre l’appareil). Des co-administrateurs ou un seuil de parents
exigeraient l’option B (Q1).

### 2.7 Granularité du partage

- **Défaut : le coffre entier.** C’est la granularité du paquet et du bundle
  (§ 1.2). Le « coffre familial » est un coffre partagé comme un autre, que
  l’UI étiquette « Famille » ; les identifiants personnels des parents
  restent dans leurs coffres personnels, jamais dans le coffre familial par
  obligation (recommandation Q9 : deux coffres, personnel + familial).
- **Élément seul : le partage ponctuel hors ligne existant** (§ 1.6), pour un
  geste ponctuel (un identifiant transmis à un adolescent présent). Pas de
  collection synchronisée par élément en v1 : elle exigerait des enveloppes
  par élément et par membre, une révocation par élément, et un vrai changement
  de modèle (§ 3.2, Q7).
- **Pas de lien de partage** : aucun secret dans une URL, aucun réseau (§ 1.8).

### 2.8 Ce que le retrait ne peut pas reprendre

La fiche S16 exige de le dire. Après révocation d’un membre familial
(enfant devenu adulte en désaccord, adolescent dont l’appareil est perdu,
parent retiré) :

1. **Les contenus déjà reçus restent lisibles** par l’ancien membre : il a
   l’ancienne clé du coffre et ses copies des éléments, pièces jointes et
   versions reçus avant la rotation. La rotation protège les écritures
   **futures** seulement (`docs/SECURITY.md:2012-2015`).
2. **Ce qui a été lu, copié, photographié ou exporté en clair ne revient
   pas.** Aucune révocation ne les efface sur l’appareil de l’ancien membre.
3. **Les bundles déjà déposés dans le dossier de sync restent importables**
   par les membres restants tant qu’ils y sont ; retirer le fichier du
   dossier est un geste manuel hors Coffre.
4. **Les métadonnées de famille** (`familyLinks`) déjà lues par l’ancien
   membre (catégories, empreintes) restent connues de lui.
5. **L’identité de partage de l’ancien membre n’est pas « désactivée » chez
   elle** : son fichier personnel continue de s’ouvrir ; seule la clé du
   coffre familial a changé. Si l’on révoque pour compromission, il faut
   aussi considérer les secrets familiaux déjà lus comme exposés.

L’UI de révocation (S09) doit afficher ces cinq points avant confirmation.

---

## 3. Compatibilité avec le format actuel

### 3.1 Option A (recommandée) : zéro changement de version

- Fichier `.coffre` : **version 4 inchangée**. Seul ajout : le tableau
  optionnel `familyLinks` dans le JSON des métadonnées du coffre, déjà libre
  et scellé par la clé du coffre. Le lecteur actuel
  (`src/lib/vault.ts:4785` `readVaultSharing`) sélectionne les champs
  `members`/`adminFingerprint`/`package` qu’il connaît et ignore le reste :
  un ancien client ouvre le fichier sans erreur.
- **Risque connu et à traiter en S06** : un ancien client qui ré-écrit les
  métadonnées (`sealVaultSharing`) reconstruit le JSON à partir de ses
  champs connus et **perdrait** `familyLinks`. Mitigation proposée : le
  lecteur TS actuel préserve les champs inconnus des métadonnées à la
  ré-écriture (test de non-régression), et l’option A documente que la
  catégorie familiale est un cache déclaratif régénérable par
  l’administrateur — jamais la source des permissions, qui restent le rôle
  signé du paquet.
- Paquet de partage : **v1 inchangé**. Bundle : **v1 inchangé**. Sync dossier :
  inchangée. Rust : inchangé (`sharing` reste opaque ; le champ ajouté vit
  dans `name`, déjà opaque aux yeux de Rust).
- Conséquence : S06–S10 en option A sont des tranches **sans changement de
  format ni de protocole** au sens de `docs/VERSIONING.md` (patch-compatible
  sur le format), donc sans migration ni bump de manifeste.

### 3.2 Option B (décision explicite seulement) : format v5 / paquet v2

À n’ouvrir que si le mainteneur répond aux questions § 5 par des exigences
que l’option A ne peut pas porter : co-administrateurs parents délégués avec
chaîne de signatures, relations familiales signées et opposables entre
appareils, date de naissance stockée signée, transitions automatiques.

Elle impliquerait, ensemble et dans cet ordre : note acceptée (celle-ci,
révisée), schéma TS + Rust + fixtures + vecteurs croisés, migration v4→v5
des métadonnées, paquet v2 avec délégations signées (l’audit AUD-13 impose
de pinner la racine de confiance et de refuser toute délégation non chaînée
à l’administrateur initial), bump documenté dans `docs/VERSIONING.md`, et
tests de rétrocompatibilité (un v5 ouvert par un v4 doit échouer proprement,
jamais silencieusement). **Aucune de ces tranches ne commence sans la
décision explicite correspondante.**

### 3.3 Matrice de compatibilité (option A)

| Surface | Coffre familial v1 (option A) | Refus/limite connue |
|---|---|---|
| Desktop / web TS | Complet : invitation, promotion, révocation, sync dossier | — (référence) |
| Extension (via desktop) | Lecture des éléments du coffre familial dans la session déverrouillée ; aucun geste de partage | Pas d’UI d’invitation/révocation ; non vérifié sur appareil (§ 6) |
| Android / CLI (Rust) | Ouverture du fichier et lecture des enregistrements ; `sharing` opaque couvert par le MAC (`format.rs:162,609-615`) | Rotation refusée si `sharing` présent (`lib.rs:971-975`) ; pas de création de paquet |
| Ancien client TS (avant S06) | Ouvre le coffre, rôles `read`/`write` inchangés | Peut perdre `familyLinks` à la ré-écriture des métadonnées (§ 3.1) |
| Membre révoqué (ancien paquet) | Lit les contenus reçus avant rotation | Ne peut ouvrir ni les nouveaux bundles (clé tournée) ni les nouvelles enveloppes (absent du paquet) |

---

## 4. Découpage proposé (S06–S10 révisées)

Ordre strict : les réponses § 5 d’abord, puis S06 → S07 → S08 → S09 → S10.
Chaque tranche = une PR testable, dans sa piste, sans toucher aux autres.

### S06 — Socle familial déclaratif (option A)

- Contenu : lecture/écriture préservant les champs inconnus des métadonnées
  du coffre ; ajout optionnel de `familyLinks` (§ 2.2) émis par
  l’administrateur ; étiquette « Famille » et badges de catégorie dans
  Réglages → Sécurité → Partage. Aucune permission nouvelle.
- Critères d’acceptation : tests unitaires (aller-retour métadonnées avec
  champ inconnu préservé ; lien créé, dans le client honnête, seulement
  par l’administrateur épinglé avec catégorie cohérente avec le rôle signé) ; parcours e2e headless (deux fichiers, création du lien, badge
  visible) ; `bun run lint` vert ; format toujours v4 (test de version).
- Réalité du code (tranche 1, PR #235) : la préservation des champs inconnus
  a dû couvrir aussi le renommage de coffre, qui reconstruisait les
  métadonnées au seul nom, et l’import d’un bundle complet, qui reconstruit
  les métadonnées locales. Ce dernier reprend les liens présents dans les
  métadonnées de l’expéditeur quand le parent est l’administrateur du
  paquet et l’enfant un membre du paquet (premier import, adoption d’un
  paquet plus récent et adoption avec rotation de clé) — toujours
  déclaratif, jamais une source de permission, et sans preuve que
  l’administrateur a rédigé ces liens (un membre `write` en client modifié
  peut les resceller sous la clé du coffre ; seul l’affichage est touché).
  Une liste expéditeur présente mais vide efface les liens locaux à
  l’adoption ; des métadonnées expéditeur sans `familyLinks` (ancien
  client) conservent les liens locaux. La déclaration dans le client
  honnête est réservée à l’administrateur épinglé et exige la
  correspondance catégorie/rôle signé. Les liens sont filtrés aux membres
  actuels avec parent admin épinglé à la lecture, au rescèlement des
  membres/adoptions et au renommage (la rotation de clé seule recopie
  verbatim, filtré ensuite à la lecture). Un import par le seul paquet de
  clé (v1 inchangé) ne porte pas de lien : le membre importé ne voit alors
  le badge qu’après un import complet. Aucune autre partie du découpage
  n’est amendée ; S07–S10 restent nommées ci-dessous.

### S07 — Rôles, promotion et rétrogradation

- Contenu : choix du rôle à la génération du paquet (aujourd’hui tout membre
  ajouté naît `read`, `src/state/VaultProvider.tsx:1295`) ; boutons
  « Promouvoir en adolescent » / « Rétrograder » / « Déclarer adulte » pour
  l’administrateur seul, chacun produisant un **nouveau paquet signé** ;
  refus applicatif du partage ponctuel d’élément en `read` (§ 2.4, selon Q4).
  La promotion ne contourne jamais l’épinglage AUD-13 : signature vérifiée
  contre l’administrateur épinglé, `issuedBy` contrôlé.
- Critères d’acceptation : tests (enfant `read` : mutations refusées par
  `assertVaultWritable` et bundle refusé à la sync ; promotion signée par un
  non-administrateur refusée ; régression AUD-13 rejouée en test) ; e2e
  headless du parcours enfant → adolescent en deux fichiers.

### S08 — Invitations par QR et fichier (pas de lien)

- Contenu : QR code de l’**identité publique** de l’enfant (affiché sur son
  appareil, scanné ou saisi par le parent — même discipline que le QR de clé
  du partage ponctuel, aucun secret dedans : une identité publique n’est pas
  un secret, mais l’empreinte reste à confronter hors bande) ; fichier
  `.coffre-invite` désignant en fait le paquet v1 existant renommé pour
  l’usage familial (même format, pas de nouveau protocole). Le « lien »
  du § 6 est **écarté** (§ 2.7).
- Critères d’acceptation : tests du payload QR (aller-retour, empreinte
  incohérente refusée) ; import du fichier `.coffre-invite` = chemin paquet
  v1 existant, aucun nouveau parseur de secrets ; aucun appel réseau ajouté.

### S09 — Révocation, appareil perdu et rotation

- Contenu : dans l’UI familiale, écran de retrait affichant les cinq limites
  du § 2.8 avant confirmation ; deux guidages distincts — « appareil
  perdu » (révocation + rotation + ré-invitation, rotation par défaut, Q5)
  et « membre à retirer » (même chemin) ; réaffichage du paquet régénéré
  pour les membres restants.
- Critères d’acceptation : tests 3 fichiers (admin + enfant + adolescent :
  après révocation, l’ancien membre ne déchiffre pas le bundle tourné, les
  membres restants adoptent la rotation du même administrateur, un bundle
  d’un autre administrateur reste refusé) ; test documentant que l’ancien
  contenu reste lisible par le révoqué (comportement assumé, pas un bug) ;
  e2e headless de bout en bout.

### S10 — Contact d’urgence familial

- Contenu : proposer, pour le coffre **personnel** de l’enfant, un parent
  comme contact d’urgence (immédiat, ou Shamir 2/3 parents selon Q6) par les
  mécanismes existants (§ 1.5) ; textes honnêtes repris tels quels (aucun
  délai possible sans serveur). Le coffre familial lui-même n’a pas
  d’enveloppe d’urgence propre en v1 : l’administrateur y est le recours, et
  la perte de son identité se traite par recréation + ré-émission (§ 1.1).
- Critères d’acceptation : parcours existant réutilisé (`emergencyVault`) ;
  tests (contact parent ouvre le coffre personnel de l’enfant en restauration
  simulée) ; aucun nouveau mode d’enveloppe.

### Hors tranches (option B uniquement, si Q l’impose)

Co-administration déléguée signée, relations signées inter-appareils, date
de naissance et transitions automatiques, partage synchronisé par élément :
chacun exige la décision explicite du § 3.2 avant d’être inscrit comme
nouvelle fiche. Ne pas les « préparer » en douce dans S06–S10.

---

## 5. Questions au mainteneur (validation requise avant S06)

En l’absence de réponse, le **défaut recommandé** entre parenthèses est celui
que cette note propose ; il ne vaut pas décision.

**Arbitrages du mainteneur, validés le 15 décembre 2026** (tous les défauts
recommandés ci-dessous sont retenus ; voir aussi la mise à jour en tête de
note) :

- **Q1** : un seul administrateur épinglé par coffre ; il tranche les
  désaccords. Pas de co-administrateurs délégués en v1 (option A).
- **Q2** : catégorie déclarative manuelle, aucune date de naissance, aucune
  transition automatique ; les transitions restent des paquets signés.
- **Q3** : enfant en lecture seule stricte par défaut (rôle read).
- **Q4** : adolescent en écriture autorisé à partager ponctuellement ;
  refus en lecture seule (appliqué en S07).
- **Q5** : rotation de clé systématique dans le guidage « appareil perdu »
  (tranche S09).
- **Q6** : contact d’urgence de l’enfant dans son coffre personnel —
  Shamir 2/3 si deux parents, sinon parent unique (tranche S10).
- **Q7** : granularité coffre entier par défaut, plus partage ponctuel
  d’élément hors ligne ; pas de partage synchronisé par élément en v1.
- **Q8** : option A sans format v5 pour S06–S10 (format .coffre v4,
  paquet et bundle v1 inchangés).
- **Q9** : deux coffres par enfant (personnel non partagé + familial
  partagé).
- **Q10** : lecture familiale sur toutes les surfaces dès la v1 (Rust
  opaque, extension via le desktop), sans geste de partage supplémentaire.

- **Q1 — Combien de parents administrent ?** Un seul administrateur épinglé
  (défaut recommandé) ou co-administrateurs délégués signés (→ option B,
  paquet v2) ? Qui tranche en cas de désaccord entre parents ?
- **Q2 — Faut-il un âge ?** Catégorie déclarative manuelle (défaut
  recommandé) ou date de naissance stockée avec seuils (lesquels : 13, 16,
  18 ans ?) et transitions automatiques ? Si automatique : calcul local
  d’affichage seulement, promotion toujours signée (§ 2.5) ?
- **Q3 — L’enfant écrit-il dans le coffre familial ?** `read` strict par
  défaut (recommandé), ou `write` dès l’entrée pour certains enfants ?
- **Q4 — L’adolescent peut-il partager un élément seul ?** Partage ponctuel
  `.coffre-share` autorisé en `write`, refusé en `read` (défaut recommandé),
  ou interdit aux deux catégories tant qu’il n’est pas adulte ?
- **Q5 — Appareil perdu : rotation obligatoire ?** Rendre la rotation de clé
  systématique dans le guidage « appareil perdu » (recommandé), ou offrir
  la simple ré-émission d’enveloppe quand l’appareil est détruit ?
- **Q6 — Contact d’urgence de l’enfant : qui, et quel mode ?** Parent unique
  en immédiat (simple, mais accès instantané au coffre personnel) ou Shamir
  2/3 entre les deux parents (recommandé si deux parents) ?
- **Q7 — Granularité :** coffre entier par défaut et élément ponctuel hors
  ligne suffisent-ils en v1 (recommandé), ou le partage synchronisé par
  élément est-il une exigence (→ option B) ?
- **Q8 — L’option A sans format v5 est-elle acceptée** pour S06–S10
  (recommandé), ou le format v5 du § 6 est-il la cible dès le départ ?
- **Q9 — Deux coffres par enfant** (personnel non partagé + familial
  partagé, recommandé) ou un seul coffre familial contenant tout ?
- **Q10 — Surfaces v1 :** un enfant sur Android/CLI ou via l’extension lit
  le coffre familial sans aucun geste de partage (Rust opaque, § 3.3) —
  acceptable en v1, ou faut-il bloquer l’ouverture familiale hors desktop ?

## 6. Hors périmètre et limites assumées

- Aucune vérification d’état civil réel, d’identité légale ou d’autorité
  parentale : Coffre ne peut pas les établir hors ligne.
- Aucun contrôle parental système (temps d’écran, filtrage de contenu,
  validation des écritures d’un client modifié) : les rôles sont applicatifs
  (§ 1.3).
- Aucun serveur, aucun délai d’urgence, aucun lien de partage, aucune
  télémétrie, aucune requête réseau ajoutée.
- Aucun audit « qui a vu quoi » : un membre détenteur de la clé lit sans
  journal opposable ; le § 6 S13 (audit partagé) reste « Plus tard ».
- Non vérifié par cette note : tout parcours sur appareil réel
  (Android, extension, CLI) — relevés de code uniquement ; la PR qui
  implémentera chaque tranche devra les traiter en « Non vérifié » ou les
  tester selon ses moyens.

## 7. Ce que cette note ne décide pas

Cette note propose un modèle et un découpage. Elle ne choisit ni le nombre
d’administrateurs, ni l’existence d’un âge stocké, ni le sort du format v5 :
ce sont les décisions Q1, Q2 et Q8. Tant qu’elles ne sont pas données,
S06–S10 restent bloquées et **aucune implémentation ne commence** — c’est
l’objet de la fiche S16 (« S06 à S10 ne commencent qu’après cette décision »,
`docs/TACHES.md:604-610`). (Décisions données le 15 décembre 2026 : voir la
mise à jour en tête de note ; la tranche 1 est la PR #235.)
