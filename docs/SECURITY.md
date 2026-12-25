# Sécurité de Coffre

Ce document décrit le modèle de menace, la conception cryptographique, le
stockage local et les limites connues de Coffre 0.19.0.

> **Avertissement.** Coffre n’a pas fait l’objet d’un audit de sécurité
> indépendant. Ne l’utilisez pas comme unique copie de secrets critiques sans
> sauvegarde vérifiée. Les choix décrits ici peuvent évoluer avant la version
> 1.0.

---

## 1. Objectifs et périmètre

Coffre vise à protéger des secrets stockés sur un appareil personnel contre :

- la lecture du stockage au repos (vol de disque, sauvegarde système, accès
  physique à un appareil verrouillé) ;
- la modification ou la substitution de fichiers chiffrés ;
- l’exposition accidentelle par un service en ligne, puisqu’aucune donnée du
  coffre n’est transmise ;
- l’accès après inactivité grâce au verrouillage automatique.

Coffre **ne prétend pas** protéger contre :

- un système d’exploitation compromis, un logiciel espion, un keylogger ou une
  attaque par canal auxiliaire ;
- une extension de navigateur malveillante, un gestionnaire de mots de passe
  concurrent, ou tout script injecté dans la page ;
- un accès physique à l’appareil pendant que le coffre est déverrouillé ;
- la capture d’écran, l’enregistrement de la mémoire ou l’analyse forensique de
  la RAM ;
- un serveur web ou une chaîne de build compromis qui servirait du code
  malveillant ;
- une personne qui connaît le mot de passe maître et l’accès à l’appareil.

L’application est un client statique. Elle ne fait aucune requête réseau pour
lire ou écrire le coffre. Le service worker peut vérifier la disponibilité d’une
mise à jour de l’application et mettre en cache ses ressources, mais il ne
transmet jamais le contenu du coffre.

---

## 2. Cryptographie

### 2.1 Primitives

| Usage | Primitive | Paramètres |
| --- | --- | --- |
| Dérivation du mot de passe | Argon2id (`hash-wasm`) | 64 Mio, 3 itérations, 4 threads, clé de 32 octets |
| Sel KDF | Aléatoire | 16 octets, base64 |
| Chiffrement authentifié | AES-256-GCM (WebCrypto) | Clé 32 octets, nonce 12 octets, tag 128 bits |
| Aléa | `crypto.getRandomValues` | 16 octets pour les identifiants, 32 pour les clés, 12 pour les nonces |
| TOTP | HMAC SHA-1/256/512 (WebCrypto) | RFC 6238, période et chiffres configurables |
| Lecture de QR code 2FA | jsQR (Apache-2.0), chargé à la demande | Décodage local d’une image choisie/collée/déposée (10 Mio, 6 000 px et 16 Mpx maximum, dimensions contrôlées dans l’en-tête avant tout décodage — repli après bitmap pour les formats non sniffables) ; seul un lien `otpauth://` strictement validé et reconstruit (paramètres connus, sans doublon ni fragment, émetteur cohérent) est accepté, l’image n’est ni envoyée ni stockée et le secret lu ne va que dans le champ TOTP de l’élément |
| Passkeys WebAuthn | ECDSA P-256 (WebCrypto), SHA-256, CBOR | Attestation `none`, clé publique COSE ES256, signature DER |
| Pont natif | ECDH P-256, HKDF-SHA-256, AES-256-GCM | Compteurs anti-rejeu par session |
| Générateur | `crypto.getRandomValues` | Mots de passe et phrases de passe |

Chaque chiffrement utilise un nonce aléatoire distinct. Le nonce et le
ciphertext (tag inclus) sont stockés en base64 dans un objet `Sealed` :

```json
{ "n": "<nonce base64>", "c": "<ciphertext + tag base64>" }
```

### 2.2 Hiérarchie de clés

```text
mot de passe maître
        │  Argon2id(salt, 64 Mio, 3, 4)
        ▼
   clé maîtresse (32 octets, en mémoire)
        │  AES-256-GCM, AAD coffre:v1:vault-key:<vaultId>
        ▼
   clé de coffre (32 octets, aléatoire)
        │  AES-256-GCM, AAD coffre:v1:item-key:<vaultId>:<itemId>
        ▼
   clé d’élément (32 octets, aléatoire)
        │  AES-256-GCM, AAD coffre:v1:item-content:<vaultId>:<itemId>
        ▼
   contenu de l’élément (JSON)
         ├─ version : AES-256-GCM, AAD
         │  coffre:v1:item-version:<vaultId>:<itemId>:<versionId>
         └─ pièce jointe : AES-256-GCM, AAD
            coffre:v1:item-attachment:<vaultId>:<itemId>:<attachmentId>
```

Les AAD (Associated Authenticated Data) lient chaque ciphertext à son rôle et à
ses identifiants. Déplacer un ciphertext d’un coffre, d’un élément, d’une
version ou d’une pièce jointe à un autre fait échouer le déchiffrement. Une
version ne peut donc pas être substituée au contenu courant. Le préfixe `v1`
est celui du domaine AAD : il est indépendant de la version du format de
fichier.

#### Enveloppe de récupération optionnelle

```text
phrase de récupération (10 mots EFF, ~129 bits)
        │  Argon2id(salt distinct, 64 Mio, 3, 4)
        ▼
   clé de phrase (32 octets)
        │  AES-256-GCM, AAD coffre:v1:recovery-key
        ▼
   clé de récupération (32 octets, aléatoire)
        │  AES-256-GCM, AAD coffre:v1:recovery-vault-key:<vaultId>
        ▼
   clés de coffre

   clé maîtresse ──AES-256-GCM, AAD coffre:v1:recovery-guard──► clé de récupération
```

La phrase n’est jamais stockée. L’enveloppe contient la clé de récupération
scellée par la clé de phrase, une copie de cette clé scellée par la clé
maîtresse (`guard`) et les clés de coffre scellées par la clé de récupération.
Le `guard` permet de maintenir l’enveloppe lors d’un ajout de coffre ou d’un
changement de mot de passe sans redemander la phrase. Sans le fichier `.coffre`
(ou le stockage local) et sans la phrase, l’enveloppe ne révèle rien.

### 2.3 Corbeille et historique

La corbeille est une suppression logique : l’élément reste dans le fichier et sa
date de mise à la corbeille (`deletedAt`) est écrite **dans le contenu
chiffré**. Un fichier `.coffre` ne révèle donc pas quels éléments sont dans la
corbeille.

- La restauration remet `deletedAt` à `null` sans changer le contenu.
- La suppression définitive retire l’élément, ses pièces jointes et toutes ses
  versions.
- La purge automatique compare `deletedAt` au délai de rétention configuré
  (30 jours par défaut, 0 = jamais). Elle s’exécute à l’ouverture du coffre,
  après un import de coffre ou une restauration de sauvegarde.

L’historique conserve le contenu **précédent** d’un élément à chaque
modification réelle :

- chaque version est chiffrée avec la clé de l’élément et une AAD incluant son
  propre identifiant ;
- une modification sans changement effectif, un changement de favori ou
  d’épinglage (`pinnedAt`, C11 : épingler, désépingler ou réordonner ne
  crée pas de version), un ajout ou une suppression de pièce jointe, ou un
  passage en corbeille ne crée pas de
  version ;
- restaurer une version archive d’abord le contenu courant, ce qui rend
  l’opération réversible ;
- limites : 20 versions par élément et 2 000 versions par coffre.

La fusion de doublons proposée depuis le tableau de bord Sécurité est
réversible : les champs manquants du survivant sont repris des doublons,
son contenu précédent est archivé, puis le contenu actuel et l’historique
du perdant sont rechiffrés sous la clé du survivant (AAD de version du
survivant). Ses pièces jointes inline sont dédupliquées par SHA-256 du
contenu déchiffré puis rechiffrées sous cette clé ; les pièces jointes
blob voyagent par leurs métadonnées chiffrées. Le perdant est ensuite
placé en corbeille (`deletedAt` dans son contenu chiffré) : aucune pierre
tombale n’est créée et rien n’est supprimé définitivement, donc il reste
restaurable avec ses versions et pièces jointes d’origine. Toute fusion
impliquant une passkey est refusée avant réécriture ; le marqueur de
conflit de synchronisation d’un doublon n’est jamais recopié sur le
survivant.

### 2.4 Pièces jointes

Chaque pièce jointe est chiffrée séparément avec la clé de son élément et une
AAD qui inclut le coffre, l’élément et l’identifiant de la pièce jointe. Le
contenu binaire n’est jamais stocké en clair.

- Le nom, le type MIME, la taille et la date de la pièce jointe sont conservés
  dans le contenu chiffré de l’élément.
- Le contenu binaire est stocké dans une entrée séparée du fichier `.coffre`.
- Limites : 25 Mo par fichier, 10 pièces jointes par élément, 50 Mo par élément
  et 64 Mo par coffre (pièces inline). Le dépassement est refusé sur la
  métadonnée de taille du fichier, avant toute lecture. Le plafond par
  coffre est fixé pour rester synchronisable : les pièces inline sont
  sérialisées en base64 dans le fichier .coffre (environ 4/3 du clair),
  relu et réécrit entièrement à chaque mutation ; 64 Mo de clair font
  environ 85 Mo de caractères base64, sous les plafonds de sérialisation
  existants de 100 Mo côté synchronisation, avec marge pour le reste du
  JSON — 100 Mo de clair produiraient environ 133 Mo de base64, au-dessus
  de ces plafonds.
- À la suppression d’un élément ou d’un coffre, les pièces jointes associées
  sont supprimées du fichier.
- Une pièce jointe orpheline (référencée par aucun élément) est rejetée à la
  validation du fichier.

Le nom d’un coffre est chiffré avec la clé du coffre et l’AAD
`coffre:v1:vault-meta:<vaultId>`.

### 2.5 Changement de mot de passe maître

Le changement de mot de passe :

1. génère un nouveau sel et de nouveaux paramètres Argon2id ;
2. dérive une nouvelle clé maîtresse ;
3. ré-enveloppe chaque clé de coffre avec la nouvelle clé maîtresse ;
4. génère une nouvelle clé HMAC (format 4), incrémente `keyEpoch` et recalculera
   le MAC global à l’écriture ;
5. remplace la clé maîtresse en mémoire et efface l’ancienne.

Les éléments ne sont pas réchiffrés : leurs clés et leurs contenus restent
inchangés. Cette opération est atomique du point de vue du fichier produit, mais
la sauvegarde locale (fichier natif ou IndexedDB) peut encore contenir la
version précédente. Voir [§ 5.2](#52-sauvegardes-locales).

Si l’écriture échoue après le changement de clés, la session est verrouillée :
le fichier sur disque utilise encore l’ancien mot de passe, et l’application ne
continue jamais avec des clés qui ne correspondent pas au fichier enregistré.

Limite connue : comme les clés de coffre ne changent pas, l’ancien mot de passe
associé à une **ancienne copie** du fichier (sauvegarde, export, dossier
synchronisé) ouvre toujours les clés de coffre, donc aussi le contenu ajouté
ensuite si l’attaquant obtient aussi le nouveau fichier. Une rotation des clés
de contenu n’est pas appliquée, car elle couperait l’accès des membres des
coffres partagés ([§ 2.26](#226-socle-de-partage-et-accès-durgence-l10)) ;
après une fuite de l’ancien mot de passe, créez un nouveau coffre et importez-y
les éléments.

### 2.5.1 Déplacement d’un élément entre coffres

Déplacer un élément ne recopie aucun ciphertext tel quel : la clé d’élément,
le contenu, chaque version et chaque pièce jointe sont déchiffrés puis
réchiffrés avec une nouvelle clé d’élément enveloppée par la clé du coffre de
destination. Les AAD sont recalculées avec le nouveau `vaultId`, ce qui empêche
de rejouer un enregistrement déplacé dans son ancien coffre. L’ancienne clé
d’élément et les anciens tampons sont effacés dès l’opération terminée.

### 2.6 Ce qui est visible dans un fichier `.coffre`

Le fichier exporté est du JSON. Les champs suivants sont **en clair** :

- le format et la version ;
- l’identifiant aléatoire du fichier ;
- les dates de création et de modification ;
- les paramètres KDF et le sel ;
- les identifiants aléatoires des coffres, des éléments, des versions et des
  pièces jointes ;
- les dates des coffres, des éléments, des versions et des pièces jointes ;
- les ciphertexts (noms de coffres, clés, contenus, versions, pièces jointes) ;
- depuis le format 4 : l’identifiant de l’appareil écrivain, la révision du
  fichier, l’époque des clés, les pierres tombales (type, identifiant et date de
  suppression), le MAC global et la clé HMAC scellée ;
- si elle est configurée, l’enveloppe de récupération : sel et paramètres
  Argon2id, date de création, clé de récupération et clés de coffre scellées.

Les titres, identifiants, mots de passe, notes, cartes, identités, étiquettes,
URL, secrets TOTP, champs personnalisés, noms de fichiers, tailles, types MIME,
dates de mise à la corbeille, contenus des pièces jointes et entrées de
l’historique du générateur (mot de passe et domaine) sont **chiffrés**. Un
attaquant peut néanmoins déduire le nombre de coffres, d’éléments, de versions et
de pièces jointes, ainsi que leurs dates — mais pas quels éléments sont dans la
corbeille.

### 2.7 Intégrité globale et révisions (format 4)

Le format 4 ajoute au fichier :

```text
writer      identifiant aléatoire de l’appareil qui a écrit en dernier
revision    compteur monotone, incrémenté à chaque écriture signée
keyEpoch    époque des clés, incrémentée à chaque rotation
tombstones  suppressions définitives récentes (type, id, date), purgées à 180 jours
integrity   { mac: HMAC-SHA-256, key: clé HMAC scellée par la clé maîtresse }
```

Chaque coffre et chaque élément porte une horloge `{ rev, writer }` ; la
révision de l’enregistrement est incrémentée lorsqu’un ciphertext change.
Le MAC couvre un manifeste canonique (JSON à clés triées) contenant
l’identifiant du fichier, l’appareil écrivain, `revision`, `keyEpoch`,
l’empreinte SHA-256 des ciphertexts de tous les coffres (clé et nom), éléments
(clé et contenu), pièces jointes, versions, modèles, événements d’activité,
clés d’alias, identité de partage, accès d’urgence et entrées de l’historique
du générateur, ainsi que les horloges `{ rev, writer }` et les pierres
tombales. Il ne contient aucun contenu déchiffré.

Trois versions de manifeste coexistent en lecture. Le manifeste 3, écrit par
les versions 0.13 et suivantes, couvre l’identité publique complète de chaque
contact d’urgence (`encryptionPublicKey`, `signingPublicKey`, `fingerprint` et
enveloppe scellée). Le manifeste 2 couvre l’historique du générateur ; le
manifeste 1 est conservé pour les fichiers signés avant cette couverture. Toute
écriture signe en manifeste 3. Les sidecars `activity`, `templates`,
`aliasKeys`, `sharing`, `emergency` et `generatorHistory` sont conservés par le
cœur Rust et couverts par le manifeste. Une application 0.12 qui lit un fichier
signé en manifeste 3 ne peut pas vérifier le MAC : elle l’ouvre en lecture seule
et refuse les écritures.

La clé HMAC est aléatoire, scellée avec l’AAD `coffre:v1:integrity-key` et
tournée au changement de mot de passe maître ou après une récupération par
phrase ; `keyEpoch` est alors incrémenté. À l’ouverture :

- MAC valide : le coffre est ouvert normalement ;
- fichier v1 à v3 : aucun MAC, le fichier est migré et signé à la première
  écriture ;
- fichier v4 sans `integrity`, clé illisible ou MAC différent : le coffre est
  ouvert **en lecture seule** avec un avertissement bloquant, pour permettre
  l’export d’une sauvegarde. Une version 4 dégradée en v3 est refusée par le
  validateur.

La plus haute `revision` vue pour un fichier est conservée **hors du fichier**
(`vault/state.json` sur desktop, clé `state` d’IndexedDB sur le Web). Si un
fichier de même identifiant présente une révision inférieure, un avertissement
explicite est ajouté. Une restauration volontaire depuis l’écran des sauvegardes
ou un import volontaire abaisse la référence sans alerter. Cette protection
détecte une substitution accidentelle ou un remplacement par une sauvegarde
ancienne ; elle ne protège pas si l’attaquant contrôle aussi le fichier d’état.


Conflit de synchronisation sur un élément : quand la fusion (`mergeVaultFiles`,
appelée par `reconcileVaultFiles`) départage deux contenus concurrents à
révision égale, le perdant est archivé dans l'historique par
`preserveConflictVersion` avec un identifiant déterministe, puis l'élément
gagnant reçoit un **marqueur de conflit** dans son contenu chiffré :
identifiant de la version perdante archivée, révision, appareil écrivain
(`writer`) et date du perdant. Le marqueur est un champ **optionnel** du
contenu (format 4 inchangé, aucun bump) : les anciennes versions qui
valident le contenu avec un schéma ignorant les champs inconnus le lisent
et l'ignorent — elles ne voient que le contenu gagnant, sans erreur.
C'est en revanche une application récente qui le pose, compte les
marqueurs des éléments non supprimés (les éléments en corbeille ne sont
pas comptés) dans les réglages de synchronisation et propose la
comparaison côte à côte (secrets masqués par défaut, révélation explicite
champ par champ, comme sur la fiche : mots de passe, PIN/CVC, TOTP,
IBAN et numéros, clés privées et de licence, champs personnalisés de
type secret au sens de `isSecretFieldType` — masqué, mot de passe, PIN,
TOTP, carte — ainsi que les IBAN en champ personnalisé, les adresses et
le mot de passe d'une URL `utilisateur:motdepasse@` ; tout repli
d'affichage JSON assainit récursivement les clés sensibles et les
identifiants d'URL avant sérialisation). Résoudre « garder la version
actuelle » efface le marqueur
sans créer de version d'historique (le marqueur est hors empreinte de
version) ; restaurer la version perdante, en entier ou champ par champ,
passe par `updateItem`, crée une version d'historique du contenu courant
et efface le marqueur. Aucune donnée nouvelle n'est exposée hors du
contenu chiffré : le marqueur ne contient que la référence à la version
déjà archivée et des métadonnées d'horloge déjà présentes dans le fichier.

#### Pierres tombales et fusion

Les pierres tombales sont conservées jusqu’à 180 jours, même lorsqu’un
enregistrement plus récent ressuscite le même identifiant. Le validateur accepte
cette coexistence uniquement si `deletedAt` est **antérieur** à `updatedAt` de
l’enregistrement ; une pierre tombale plus récente que l’enregistrement rend le
fichier invalide. Cette règle permet à une fusion ultérieure de savoir quels
historiques et pièces jointes précèdent une suppression définitive.

`mergeVaultFiles` (`src/lib/sync.ts`) est la couche de fusion pure :

- elle exige des fichiers v4 de même identifiant, même époque de clés et mêmes
  paramètres KDF ;
- elle choisit chaque enregistrement par `{ rev, writer }` et signale les
  conflits à révision égale sans les archiver elle-même (l’appelant possède la
  clé de l’élément) ;
- elle applique les pierres tombales, unit versions et pièces jointes, puis
  applique les plafonds ;
- elle ne vérifie ni MAC ni mot de passe et ne signe jamais : le résultat doit
  passer par `signVaultFile` avant écriture ;
- les versions et pièces jointes antérieures à une suppression définitive sont
  écartées, même si l’élément est ressuscité ; seuls les enregistrements créés
  après la suppression peuvent subsister.

### 2.8 Validation à l’import

Le fichier importé est validé avec Zod :

- format `coffre`, version `1` à `4` (les fichiers v1 à v3 sont lus puis migrés
  en v4 à la première écriture) ;
- paramètres KDF dans des bornes acceptées ;
- identifiants de coffres, d’éléments, de versions et de pièces jointes uniques ;
- élément rattaché à un coffre existant ;
- pièce jointe et version rattachées à un élément existant et au bon coffre ;
- enveloppe de récupération, si présente : une clé scellée par coffre, sans
  doublon ni coffre inconnu, et couvrant tous les coffres du fichier ;
- pour la version 4 : `writer`, `revision`, `keyEpoch`, `tombstones` et
  `integrity` obligatoires, horloge présente sur chaque coffre et chaque
  élément, pierres tombales sans doublon et sans enregistrement encore présent ;
- schémas de contenu par type ;
- champs personnalisés, pièces jointes, versions et enveloppe de récupération
  optionnels (rétrocompatibilité avec les fichiers antérieurs).

Un fichier peut néanmoins spécifier des paramètres Argon2id plus faibles que les
valeurs par défaut (le format accepte une mémoire minimale de 8 Mio, notamment
pour les tests). N’importez que des fichiers dont vous connaissez la provenance.

### 2.9 Import depuis un autre gestionnaire

L’import externe accepte un export JSON non chiffré de Bitwarden, Proton Pass,
Enpass ou Dashlane (export JSON déjà déchiffré hors de Coffre : les notes
sécurisées et cartes y sont lues selon les listes documentées par les
convertisseurs publics, sans garantie de schéma — les champs d’entrée
inconnus hors métadonnées connues (valeurs scalaires non vides, objets et
tableaux) et les listes tableaux inconnues à la racine sont nommés (noms
tronqués seuls, jamais leurs valeurs) dans l’aperçu, au plus 5 000 entrées
sont examinées toutes listes confondues, et une entrée malformée est sautée
et comptée sans arrêter l’import ni fuiter son contenu), un export JSON Bitwarden protégé par un mot de passe dédié (déchiffré
localement, paramètres de dérivation bornés avant tout calcul — plafond mémoire
Argon2id propre à Coffre : 256 Mio),
Enpass, un fichier CSV (1Password, LastPass, Chrome, Firefox, Safari, Dashlane,
KeePass/KeePassXC, NordPass, Keeper, RoboForm, SafeInCloud, Enpass) ou une
archive 1Password `.1pux` non chiffrée. Le fichier est lu localement, analysé,
converti en brouillons, puis chiffré par le coffre de destination.

- Le fichier source n’est ni conservé ni transmis.
- La taille du fichier est limitée à 20 Mo (50 Mo pour une archive `.1pux`) et
  l’import à 5 000 éléments par opération.
- Les exports chiffrés liés au compte ou à l’organisation (Bitwarden, Proton
  Pass, `.enpassbackup`) sont refusés, avec un message disant quel format serait
  lisible. Seul l’export Bitwarden protégé par un mot de passe dédié est lu,
  avec le mot de passe saisi pour l’export, distinct du mot de passe maître.
- Les exports chiffrés d’autres gestionnaires détectés par le parseur générique
  sont refusés avec le nom du gestionnaire concerné.
  Une archive `.1pux` est lue entièrement en mémoire : les entrées
  `files/<documentId>__<nom>` référencées par l’élément (attribut
  `documentAttributes` ou champ fichier de section) sont alimentées au
  décompresseur par segments de 8 Kio et comptées octet par octet pendant
  la décompression. Dès qu’une pièce franchit le plafond (25 Mo par pièce,
  ou 64 Mo de pièces retenues au total), l’alimentation cesse : la pièce
  est refusée sans vider le reste de son entrée, et le travail de
  décompression comme l’allocation transitoire restent bornés à la
  granularité du segment déjà alimenté — y compris quand l’en-tête
  annonce une taille mensongère ou absente. C’est la borne obtenue :
  aucune garantie générique « anti-bombe zip » au-delà. Le parseur compte
  en outre un total logique de 64 Mo par pièce poussée (un même document
  référencé par plusieurs éléments est compté à chaque pièce, le plafond
  du coffre restant le filet), puis les pièces sont chiffrées comme les
  pièces jointes de l’élément correspondant, dans les limites du modèle
  (25 Mo par pièce jointe, 10 par élément, 50 Mo par élément). Seules les
  entrées plates directement sous `files/` sont admises : une entrée en
  traversée (`../`, sous-dossier), un `documentId` non sûr, un nom de
  fichier contenant un séparateur ou un segment `..`, ou un nom illisible
  est refusé nommément, et aucun nom d’entrée ne sert de chemin de sortie ;
  le nom affiché dans le rapport est nettoyé des caractères de contrôle.
  La taille annoncée de chaque fichier (`decryptedSize`) est vérifiée sur
  le contenu lu. Une pièce jointe absente, corrompue ou au-delà des bornes
  est refusée nommément dans le rapport d’import, sans bloquer l’import du
  reste ; les octets bruts ne sont conservés nulle part après chiffrement.
- Les doublons sont détectés localement (même type et mêmes informations
  d’identification) et peuvent être ignorés avant l’import.
- Les données importées restent en clair dans la mémoire du navigateur pendant
  l’opération ; supprimez le fichier source après l’import.
- Un fichier `.coffre` doit être importé avec son mot de passe via « Importer un
  coffre », et non via l’import externe.

### 2.10 Extension navigateur

L’extension Manifest V3 (`extension/`) ne stocke ni coffre ni identifiant. Sur
le Web, elle interroge l’onglet Coffre déverrouillé via
`window.__coffreExtension`, une passerelle en mémoire supprimée au
verrouillage — **uniquement après appairage** (P20, constat EXT-03 : avant
0.19, n’importe quel serveur local à l’adresse configurée était accepté sans
preuve). L’appairage réutilise les primitives du pont natif
(`src/lib/bridgeProtocol.ts` : ECDH P-256, HKDF-SHA-256, AES-256-GCM, aucune
nouvelle dépendance) : l’application affiche un code à six chiffres calculé
depuis les deux clés publiques (transcript), l’extension affiche le même code
et l’utilisateur autorise explicitement dans l’application (expiration de
120 s, tentatives limitées, sur le modèle du pont natif). La clé privée de
l’application est persistée en IndexedDB de l’origine Coffre Web (option B-a :
jamais `localStorage`, jamais dans le contenu chiffré du coffre, donc aucun
changement de format) ; la clé de session de l’extension est stockée
liée à l’origine `appUrl` configurée — changer d’adresse exige un
ré-appairage, jamais la réutilisation de la clé pour une autre origine.
Avant chaque opération sensible du mode onglet (recherche, remplissage et
détails, enregistrement de connexion/carte/identité, contrôle d’une connexion,
enregistrement d’un mot de passe généré, passkeys, génération d’alias,
évaluation anti-hameçonnage et journalisation de son choix), ainsi que pour
rapporter le statut déverrouillé de l’onglet (méthode `status`, correctif du
statut prouvé), l’extension exige une preuve fraîche — un défi aléatoire à
usage unique chiffré sous la clé de session — et l’application n’accepte
l’opération que si une preuve de moins de 30 secondes vient d’être émise pour
elle. Chaque preuve n’autorise qu’un seul appel ; plusieurs preuves d’une
même méthode peuvent être en attente en même temps (16 au plus, les plus
anciennes tombent d’abord), pour que deux opérations concurrentes de
l’extension ne s’annulent pas (Q13). L’enveloppe de preuve fixe le compteur à 1 : la fraîcheur ne repose pas
sur un compteur monotone (contrairement aux enveloppes du pont natif), mais
sur ce défi aléatoire à usage unique, lié à la méthode, jamais réutilisé par
l’extension. Sans appairage valide, un faux
serveur local n’obtient aucun identifiant envoyé et ne peut faire accepter
aucun résultat fabriqué. Le repli silencieux « auto/desktop → onglet non
appairé » est supprimé : en mode auto sans pont natif, `unlocked:true` de
l’onglet exige la preuve fraîche de statut ci-dessus — jamais la seule
présence d’une entrée d’appairage locale ; l’extension affiche sinon un
statut explicite (appairé mais verrouillé, ou appairage requis, ou application
à mettre à jour). En mode desktop explicite, l’onglet n’est jamais consulté.
Le mode Web explicite exige l’appairage. Une application Web
antérieure (passerelle v2) est refusée explicitement. Sur desktop, le pont
natif décrit en 2.11 reste prioritaire.

**Limite assumée — même origine.** Tout script exécuté dans l’origine Coffre
Web (monde `MAIN`) partage le niveau de privilège de la passerelle : un XSS
dans l’application Web peut appeler chaque méthode comme le ferait
l’extension. L’appairage authentifie l’application auprès de l’extension,
pas l’appelant auprès de l’application ; ce sont les garde-fous existants
(règle de domaines `loginAllowsHost`, confirmation biométrique des champs
sensibles) qui protègent ce côté. Seules les clés de session des ponts
appairés (natif et Web) sont conservées côté extension (`storage.local`,
`storage.session` et IndexedDB en secours).

**Limite — squat d’origine après appairage.** La protection « faux serveur »
ci-dessus ne tient que sans appairage préexistant, ou sur une autre origine que
celle configurée. Après un appairage, tout serveur occupant ensuite la même
origine configurée (par défaut `http://localhost:1420` — un processus local
liant ce port pendant que l’application véritable est fermée) sert une page de
cette origine : il peut lire l’IndexedDB de cette origine, y retrouver la clé
privée applicative persistée, dériver la même clé de session avec la clé
publique de l’extension appairée et produire des preuves valides. Pour un usage
réel, configurer une origine HTTPS non par défaut plutôt que le port local
attribué par défaut à un outil de développement.

**Migration.** Le mode et l’adresse configurés sont conservés tels quels
(aucun secret dedans) ; au premier usage après la mise à jour, le statut
« appairage requis » guide le ré-appairage. L’ancien appairage du pont natif
n’est ni réutilisé ni invalidé.

- L’extension ne peut lire que l’onglet Coffre configuré (permission d’hôte) et
  les pages explicitement autorisées. Le menu dans les champs est **désactivé
  par défaut** : il faut accorder `optional_host_permissions` (`http://*/*`,
  `https://*/*`) depuis le popup. Le content script n’est alors enregistré que
  par `scripting.registerContentScripts`, jamais avant.
- Détection locale des formulaires (`extension/detect.ts`) : types, attributs
  `autocomplete`, noms, libellés et position. Les champs masqués par `display`,
  `visibility`, `opacity`, `hidden` ou `aria-hidden` sont ignorés ; les
  formulaires à plusieurs mots de passe (inscription, changement) ne proposent
  pas le menu. Les shadow roots **ouverts** du document courant sont traversés
  récursivement (leurs libellés restent ceux du même arbre) ; les shadow roots
  **fermés** restent indétectables par construction et ne sont jamais
  contournés. Aucune permission n'est ajoutée et la détection ne lit aucun
  secret avant le clic dans le menu. Le remplissage injecté par le service
  worker (`injectCredentials`, chemin popup et raccourci `fill-login` à
  correspondance unique) suit la même règle : il collecte récursivement les
  shadow roots ouverts de la page (256 racines et 20 000 éléments visités au
  plus par recherche, comme la détection), ignore les shadow roots fermés
  (`shadowRoot === null`) et ne remplit que les champs visibles sélectionnés
  avec les mêmes critères que dans le DOM léger. Le remplissage automatique
  au chargement passe par la détection du content script ci-dessus.
- Le menu est rendu dans une **iframe d’origine extension** placée dans un
  shadow root fermé. La page ne peut ni lire son DOM, ni envoyer un message
  valide : le content script vérifie `event.source` et `event.origin`. Aucun
  identifiant n’est transmis au content script avant un clic dans ce menu.
  Avant toute action libérant un secret depuis le menu (remplissage, mot de
  passe proposé à l’inscription, enregistrement, exclusion du site et
  délivrance des détails d’une connexion — mot de passe et code TOTP
  renvoyés à l’iframe du menu), la surface demande une preuve de visibilité
  au content script : il vérifie que l’hôte et tous ses parents sont affichés
  (ni `display:none`, ni `visibility:hidden`, ni opacité réduite, ni filtre ou
  masque), que le rectangle de la surface est celui qu’il a posé et
  entièrement dans la fenêtre, qu’elle est au premier plan sur une grille
  dense couvrant tout le rectangle (pas d’environ 28 px, plafond de 144
  points), plus un balayage généralisé des peintres en
  `pointer-events:none` recouvrant la surface — tous les éléments, toute
  position comprise (relative et sticky incluses), qui peignent réellement
  (fond, image, bordures, contour, texte visible, `backdrop-filter`,
  `box-shadow` ou contenu remplacé), y compris dans les shadow roots
  ouverts, hors l’hôte, ses descendants et ses ancêtres (bornes : 20 000
  éléments et 256 racines shadow au plus par balayage). La surface doit être
  stable depuis au moins 250 ms et affichée depuis au moins 700 ms. La
  preuve, à usage unique et valable 3 secondes, est émise par le service
  worker pour cet onglet, ce cadre, cette action et ce jeton de menu ;
  l’horodatage d’affichage transmis au mint est refusé s’il est futur ou
  antérieur de plus de 10 minutes. Un moniteur profond rejoue la grille et
  ce balayage toutes les 150 ms et révoque les preuves dès que la surface
  devient illisible. Le secret délivré par les détails reste confiné à
  l’iframe d’origine extension (illisible par la page) : la preuve exigée
  avant délivrance vise la cohérence de l’invariant « preuve avant tout
  secret depuis une surface intégrée », pas une exfiltration directe ;
  révéler ou copier dans le panneau de détails ne redemande ensuite aucun
  secret au service worker. Les cartes et les identités demandent en outre
  une confirmation explicite dans la surface d’extension (site, élément et
  résumé non sensible) avant le remplissage : le contenu de cette surface
  (iframe d’origine extension) est hors de portée de la page et la preuve de
  visibilité est re-vérifiée au clic de confirmation lui-même ; seul le
  placement et la visibilité de l’hôte restent contrôlés par la page, limite
  résiduelle assumée (déni de service contre le menu), et non une fenêtre
  séparée.
- **Clavier (A16).** Depuis le champ d’ancrage, la flèche bas seule (sans
  modification, hors composition IME et répétition automatique de touche)
  est la seule touche interceptée quand le menu est fermé : le content
  script joint le jeton de la surface au message d’entrée et le menu refuse
  tout message sans ce jeton exact (la source seule serait forgeable par
  un script de la page parente) ; elle déploie le panneau et y déplace le
  focus ; toute autre touche reste à la page. Dans le panneau, une
  composition IME n’est jamais interceptée (ni flèches, ni Entrée, ni
  Échap) et une Entrée maintenue, en répétition automatique, est
  empêchée sans remplir — elle ne peut ni réémettre un remplissage ni
  franchir par répétition la confirmation d’une carte ou d’une identité
  (seul un appui Entrée distinct confirme ; les flèches répétées restent
  la navigation ordinaire) ; flèches haut/bas, Home et End déplacent la
  sélection (motif listbox du popup :
  `role="option"`, `aria-selected`, focus sur l’option), Entrée remplit
  par le même chemin que le clic — preuve de visibilité P16 exigée avant
  tout secret, confirmation explicite conservée pour les cartes et
  identités — sauf sur un bouton ou un lien descendant de l’option, où le
  comportement natif du contrôle prime (expansion des détails, lien
  suivi) ; Échap referme le menu en rendant le focus au champ d’ancrage.
  Aucune touche n’est interceptée quand le menu intégré est désactivé ou
  que le remplissage est exclu pour le site.
- Après une soumission, le **bandeau d’enregistrement** suit les mêmes règles :
  iframe `save-banner.html` dans un shadow root fermé, URL ne contenant qu’un
  identifiant d’offre aléatoire. Le content script ne reçoit jamais le nom
  d’utilisateur, le mot de passe ni le domaine de l’offre : il demande
  seulement l’identifiant à afficher. L’iframe interroge elle-même le service
  worker et ne reçoit qu’une vue non sensible (domaine, libellé, type, mode
  mise à jour) ; le mot de passe reste dans `storage.session`. Le bandeau ne
  s’affiche que dans le cadre principal et se ferme après 30 secondes sans
  interaction ; « Plus tard » conserve la proposition dans le popup. Aucune
  permission supplémentaire n’est demandée : le bandeau n’existe que là où le
  content script est déjà autorisé. L’enregistrement et le refus définitif
  depuis le bandeau intégré exigent la même preuve de visibilité que le menu
  (surface stable et au premier plan, affichée depuis au moins 700 ms), liée
  à l’onglet émetteur et au cadre principal ; au mint, l’offre doit en outre
  appartenir à l’onglet émetteur. La preuve est vérifiée à la consommation
  (enregistrement et exclusion) avec l’identifiant d’onglet déduit du
  message, pas du contenu.
- Un champ `risk` est réservé au signal anti-hameçonnage (Q1) ; tant que Q1
  n’est pas livré, il reste absent et le bouton « Enregistrer » n’est pas
  prioritaire par défaut en cas de signal.
- **Mot de passe fort à l’inscription** : un champ `autocomplete="new-password"`,
  une confirmation ou un formulaire d’inscription reconnu affiche d’abord
  « Utiliser un mot de passe fort » dans le menu du champ. Le mot de passe est
  généré localement selon les règles embarquées du site (aucune requête), et
  seul un aperçu partiel est affiché. Le secret complet n’est jamais dans le
  DOM de la page, dans l’URL ou dans un stockage : il est transmis une fois, du
  menu d’extension au content script, uniquement après le clic, puis rempli
  dans le champ et sa confirmation. L’utilisation du mot de passe proposé
  exige la même preuve de visibilité que le remplissage. Aucun formulaire n’est soumis
  automatiquement. Un formulaire de connexion simple avec
  `current-password` ne déclenche pas cette proposition.
- Lorsque le lot Q3 sera livré, l’historique du générateur pourra être alimenté
  depuis le service worker au moment du remplissage ; le mot de passe complet
  n’est volontairement pas conservé par l’extension en attendant.
- **Raccourcis clavier** : la section `commands` du manifeste n’ajoute aucune
  permission ; l’API `commands` est disponible sans permission et les
  commandes accordent `activeTab` lorsqu’elles sont invoquées par l’utilisateur.
  `fill-login` cherche la connexion du site actif, remplit directement s’il n’y
  en a qu’une, sinon ouvre le menu du champ actif. `generate-password` génère
  localement (règles de site chargées à la demande) et remplit le champ de mot
  de passe actif sans soumettre. `fill-totp` ne transmet que le code TOTP au
  content script. Aucune commande ne stocke de secret.
- Choix des touches par défaut : `⌘⇧Y` / `Ctrl+Shift+Y` pour la popup (au lieu
  de `Ctrl+Shift+K`, réservé à la console Web de Firefox) ; `⌘⇧L` est refusé
  par Chromium sur macOS et `Ctrl+Shift+L` n’est pas attribué par Chromium sous
  Linux (vérifié en CI), donc `Option+Shift+L` / `Alt+Shift+L` est utilisé
  partout. `generate-password` et `fill-totp` n’ont
  aucune touche par défaut et restent assignables dans les réglages du
  navigateur.
- Le canal interne `RUN_COMMAND` sert uniquement aux tests Playwright (l’API
  `commands` ne permet pas de déclencher une commande) ; il est refusé à toute
  page qui n’est pas une page d’extension et n’expose aucune opération
  supplémentaire.
- **Popup (E8)** : les icônes de type et les pastilles d’initiale sont des SVG
  embarqués ; aucune favicon n’est téléchargée et le rendu ne fait aucune
  requête réseau. Les raccourcis de copie (`⌘C`, `⌘⇧C`, `⌘⌥C`) passent par le
  message `DETAILS` existant, uniquement après une action explicite de
  l’utilisateur, et utilisent la permission `clipboardWrite` déjà déclarée. La
  sélection clavier ne conserve aucun secret dans le DOM : le mot de passe
  n’est demandé qu’au moment de la copie, jamais affiché dans la liste. Les
  états guidés ne font qu’ouvrir l’application, demander l’appairage, le
  déverrouillage ou l’activation de l’hôte ; ils n’ajoutent aucune permission
  et n’écrivent jamais dans le coffre.
- **Badge et copie TOTP (E10)** : le badge ne contient qu’un nombre de
  connexions pour l’hôte actif (ou le point d’une proposition d’enregistrement)
  et n’est renseigné que si le coffre est déverrouillé, le site autorisé et
  l’hôte non exclu. La copie TOTP après remplissage est désactivée par défaut.
  Lorsqu’elle est activée, le code est écrit dans le presse-papiers puis effacé
  après 30 secondes uniquement si une relecture montre qu’il n’a pas changé.
  `clipboardRead` est la seule permission ajoutée par E10 et sert exclusivement
  à cette comparaison ; le contenu lu n’est ni journalisé, ni stocké, ni
  transmis. Si la relecture échoue, l’effacement est abandonné plutôt que de
  risquer d’écraser un autre contenu. C’est l’exception documentée au principe
  « l’extension ne copie rien ».
- **Menu contextuel** : la permission `contextMenus` est la seule ajoutée par
  E4 ; elle ne donne accès à aucune page, aucun secret et aucun historique.
  Le menu est reconstruit à l’activation d’un onglet, au changement de fenêtre,
  à l’installation et au démarrage. Les connexions sont filtrées sur l’hôte de
  l’onglet actif avant de créer les entrées : un nom d’un autre domaine ne peut
  pas apparaître. Coffre verrouillé : une seule entrée « Déverrouiller
  Coffre ». Les clics utilisent `activeTab`, comme les raccourcis, et
  n’écrivent jamais dans le coffre : « Ajouter ce site » ouvre l’application
  pour que la saisie y soit faite. L’alias e-mail n’est inséré que si
  l’application Web le fournit (le pont natif ne l’expose pas encore).
- Le canal interne `RUN_CONTEXT_MENU` / `CONTEXT_MENU_SNAPSHOT` sert aux tests
  Playwright (les menus natifs ne sont pas cliquables depuis le navigateur) ;
  il est réservé aux pages d’extension et appelle le gestionnaire réel.
- **Réglages et activation** : `welcome.html` s’ouvre à l’installation et une
  note de mise à jour n’apparaît que lors d’un changement de version prévu.
  Les réglages vivent dans `storage.local` : adresse de l’application, mode
  (`desktop` ou `web`), activation (`site` ou `all`), menu dans les champs,
  bandeau d’enregistrement, copie TOTP, remplissage au chargement (désactivé
  par défaut) et les deux listes d’exclusions. Aucun secret, aucun mot de passe maître,
  aucun nom d’élément n’y figure ; les exclusions ne contiennent que des
  domaines, jamais d’URL, de chemin ni d’identifiant. Le mode Web ignore
  volontairement le pont natif.
- **Panneau latéral (E11b)** : Chromium utilise la permission `sidePanel` et
  Firefox `sidebar_action`. Le panneau charge la même page que la popup
  (`popup.html?panel=1`), donc les mêmes contrôles d’origine, le même
  verrouillage et les mêmes secrets en mémoire. Aucune permission d’hôte
  supplémentaire n’est demandée ; le panneau ne peut pas ouvrir le coffre sans
  appairage ou déverrouillage. Le bouton d’ouverture reste masqué si le
  navigateur ne fournit pas l’API.
- L’activation site par site ne demande que l’origine du site courant ; « tous
  les sites » demande `http://*/*` et `https://*/*`. Les content scripts sont
  enregistrés dynamiquement sur la liste exacte des origines accordées ; les
  permissions d’hôte restent optionnelles et révocables par l’utilisateur.
  La page d’options propose de révoquer l’accès global, puis rebascule sur
  l’activation site par site et resynchronise les content scripts. Aucune
  permission n’est ajoutée par l’accueil ou la page d’options.
- **Exclusions par site** : deux listes locales, `neverFillSites` et
  `neverSaveSites`, contiennent uniquement des domaines normalisés. Le domaine
  retenu est le domaine enregistrable de la Public Suffix List complète
  embarquée et datée (`login.example.com` → `example.com`, règles normales,
  jokers et exceptions comprises). Dans l'application, le service worker et
  les pages d'extension (popup, options — contextes où un chunk dynamique
  est permis), la normalisation qui produit une clé persistée attend le
  chargement de la liste complète et refuse nommément si ce chargement
  échoue, jamais le repli réduit (par exemple `foo.s3.amazonaws.com` est
  stocké tel quel, pas élargi à `amazonaws.com`). Seul le content script
  (fichier IIFE unique de Manifest V3) reste en permanence sur le repli
  réduit synchrone de 57 règles pour ses décisions locales ; le service
  worker revérifie chaque demande avec la liste complète (contrôles
  `fillAllowedForHost`/`saveAllowedForHost`, revalidation avant remplissage
  ou enregistrement) avant de libérer un secret. Une exclusion « remplissage »
  bloque le menu, les raccourcis, la génération et les messages de remplissage
  dans le content script et dans le service worker ; une exclusion
  « enregistrement » bloque la création et la conservation des propositions
  dans `storage.session`. Ajouter une exclusion d’enregistrement purge les
  propositions du domaine ; retirer une exclusion prend effet à chaud via
  `storage.onChanged`, sans recharger l’extension. Aucune donnée de coffre
  n’est lue pour gérer ces listes.
- Le remplissage vérifie l’hôte de la frame dans le content script **et** dans
  l’application (`loginAllowsHost`) ; les iframes ne sont remplies que si leur
  origine correspond à l’URL de l’élément.
- **Passkeys WebAuthn** : après activation des hôtes, un script `webauthn-main.js`
  est enregistré dans le monde `MAIN` à `document_start` et enveloppe
  `navigator.credentials.create/get`. Il ne reçoit jamais de clé privée : il
  transmet au content script les options publiques (challenge, `rpId`, `user`,
  descripteurs), qui les relaie au service worker. Le service worker déduit
  l’origine de `sender.url`, jamais d’un champ fourni par la page, et vérifie
  que le `rpId` est l’hôte ou un parent enregistrable. Le service worker
  comme l’application répètent ce contrôle avec `isValidRpId`, asynchrone :
  la validation attend le chargement de la liste complète et refuse — refus
  nommé (`PasskeyError`), jamais sur le repli réduit — si le chunk ne charge
  pas (origine HTTPS ou `localhost`, refus des IP, des domaines à une
  étiquette et des suffixes publics de la liste complète) avant toute
  création ou signature.
- Une **fenêtre de confirmation d’origine extension** affiche le domaine, le
  compte et le type d’opération ; aucune création ou signature n’a lieu avant un
  clic. Le refus, la fermeture de la fenêtre ou un délai de deux minutes rend la
  main au navigateur (« utiliser un autre appareil »). Une demande concurrente
  dans la même frame est refusée.
- Les clés sont générées en ECDSA P-256 dans l’application, exportées en PKCS#8
  et stockées uniquement dans le contenu chiffré de l’élément passkey. Les
  résultats transmis à l’extension sont une liste blanche de champs publics
  (`credentialId`, `clientDataJSON`, `attestationObject`, `authenticatorData`,
  signature) ; `privateKey` ne figure ni dans le protocole d’extension ni dans
  les messages du pont natif. Les drapeaux d’attestation indiquent UP, AT, BE et
  BS ; la vérification utilisateur (`UV`) n’est pas revendiquée et les sites qui
  l’exigent ne sont pas interceptés. Le compteur d’assertion reste à zéro.
- Le type `passkey` est en lecture seule dans l’interface : la création passe
  exclusivement par la fenêtre de confirmation de l’extension, ce qui évite de
  fabriquer un élément incohérent depuis le formulaire générique. Le partage
  hors ligne et la duplication sont masqués pour ne pas recopier une clé privée
  par inadvertance ; le déplacement entre coffres et la corbeille restent
  disponibles.
- Après soumission d’un formulaire, l’extension propose d’enregistrer ou de
  mettre à jour la connexion. La proposition, qui contient le mot de passe en
  transit, est conservée dans `storage.session` — mémoire du navigateur,
  jamais `storage.local` — pendant **dix minutes au plus**. `setAccessLevel`
  réserve ce stockage aux contextes de confiance (pages d’extension et service
  worker), pas aux content scripts. La proposition est purgée à chaque
  lecture, à la fermeture de l’onglet et au verrouillage du coffre, et seules
  les dix plus récentes sont conservées. Elle est perdue à la fermeture du
  navigateur, à la désinstallation ou au redémarrage de l’extension. Si la
  page navigue, le badge de l’extension et le popup conservent la proposition.
  La mutation réelle passe par le provider Coffre (desktop) ou par la
  passerelle de l’onglet déverrouillé.
- Le dernier identifiant utilisé pour un onglet est mémorisé deux minutes dans
  `storage.session` pour les connexions en plusieurs étapes ; ce n’est qu’un
  identifiant, pas un secret.
- **Connexion en deux étapes (A09)** : quand une page ne demande d'abord que
  l'identifiant, l'extension applique les mêmes critères qu'Android
  (CoffreAutofillService.kt) : `autocomplete="username"` seul suffit, sinon
  plusieurs indices concordants (type, autocomplete, nom, libellé) et un
  contexte de connexion (titre, bouton « Suivant/Continuer », formulaire de
  connexion) sont exigés, hors recherche, abonnement et réinitialisation de
  mot de passe. Un champ e-mail seul de newsletter ne propose rien. Le service
  worker sonde d'abord l'étape auprès du content script (sans secret) et, en
  première étape, ne transmet jamais le mot de passe à la page : seul
  l'identifiant est rempli, et le content script refuse de toute façon
  d'écrire un mot de passe quand aucun champ de mot de passe n'est visible.
  L'identifiant de première étape (saisi ou rempli) est conservé cinq minutes
  au plus dans `storage.session`, par onglet et par site, sans mot de passe,
  puis consommé à l'enregistrement pour réunir identifiant et mot de passe en
  un seul compte ; au verrouillage, il est purgé paresseusement — à la
  prochaine lecture d'un statut verrouillé (la lecture purge alors l'état
  de session), le TTL de cinq minutes faisant borne dans l'intervalle — et
  il est purgé réellement à la fermeture de l'onglet (tabs.onRemoved).
  Le compte choisi à la première étape est présenté en premier à la
  seconde, pendant les deux minutes de la sélection récente ci-dessus.
- Une demande de passkey en cours ne survit pas à l’arrêt du service worker :
  elle contient un résolveur de promesse lié à la page. Le navigateur reprend
  alors la main (« utiliser un autre appareil »). Le badge de propositions est
  recalculé au réveil du service worker à partir de `storage.session`.
- Les identifiants transitent en mémoire entre l’onglet Coffre, le service
  worker et la page active ; ils ne sont ni journalisés ni persistés. Le pont
  natif les chiffre en AES-256-GCM sur le socket local.
- Le remplissage est déclenché par un clic, ou au chargement de la page
  uniquement si l’option correspondante est activée ; aucun formulaire n’est
  soumis automatiquement.
- **Remplissage au chargement (E11a)** : désactivé par défaut et limité aux
  sites dont l’hôte a été autorisé, y compris après une navigation interne
  sans rechargement vers une nouvelle URL (une seule fois par URL). Le
  content script vérifie seulement qu’un formulaire de connexion vide est
  présent et transmet l’URL logique de la vue ; le service worker ne l’accepte
  qu’en HTTPS et sur la même origine que celle déclarée par le navigateur, et
  s’en sert comme clé du throttle de 10 secondes (une mutation du DOM sans
  changement d’URL ne réarme jamais le remplissage). Le service worker exige
  ensuite HTTPS, le cadre principal, une seule connexion correspondante, l’absence
  d’exclusion et aucun signal anti-hameçonnage. Le TOTP n’est jamais rempli et
  le formulaire n’est jamais soumis. Aucun secret n’est transmis avant ces
  contrôles ; si plusieurs comptes correspondent, rien n’est rempli et le menu
  reste disponible.
- Tout code exécuté dans l’onglet Coffre pendant le déverrouillage peut appeler
  la passerelle. Le risque est équivalent à celui d’un XSS dans l’application :
  verrouillez le coffre après usage et n’installez que des extensions de
  confiance.
- L’extension Chromium/Firefox n’est ni signée ni publiée : chargez uniquement
  un dossier `dist-extension/` construit localement.
- Le manifeste fournit `background.scripts` pour Firefox et
  `background.service_worker` pour Chromium ; les appels passent par l’API
  `browser` (promesses) sur Firefox et `chrome` sur Chromium.
- Limites passkeys : la Public Suffix List complète officielle est embarquée
  et datée (instantané du 13 décembre 2026, régénéré par
  `scripts/update-public-suffix-list.mjs`, licence MPL-2.0 dans `NOTICE`) et
  doit être régénérée à chaque release. Dans l'application, le service worker
  de l'extension, le popup et la page d'options, elle arrive dans un chunk
  paresseux chargé au démarrage. Les validations RP-ID — décisions de
  sécurité — attendent ce chargement et échouent fermées (refus nommé) si le
  chunk ne charge pas ; elles ne retombent jamais sur le repli réduit. Le
  repli réduit synchrone de 57 suffixes normaux ne sert qu'aux
  correspondances d'affichage tant que le chunk n'est pas arrivé. Le content
  script, compilé en fichier IIFE unique imposé par Manifest V3, reste en
  permanence sur ce repli pour ses décisions locales ; le service worker,
  l'application et Rust revérifient chaque opération avec la liste complète
  avant de libérer un secret. L’import/export FIDO CXF n’est pas encore disponible, et
  l’interception n’est pas revendiquée comme un authentificateur matériel.
- Badge et méthode A18 (tranche 1) : les résumés de connexion peuvent porter
  deux champs optionnels non secrets, calculés côté application en lecture
  seule — la présence d’une passkey associée (lien explicite, ou même domaine
  enregistrable avec le même identifiant ; à défaut d’identifiant comparable,
  domaine commun seul, badge neutre sans priorité) et la méthode habituelle
  lue dans un champ personnalisé conventionnel non secret, tronquée à
  120 caractères. Aucune donnée de clé, aucun rpId ni identifiant de
  credential ne transite. L’ordre de présentation peut placer une entrée à
  passkey avant les autres (après les favoris, hors recherche texte), mais
  aucun nouveau chemin ne libère de secret : le remplissage et les détails
  gardent exactement les mêmes preuves P16 et confirmations, et l’assertion
  passkey reste celle du site via WebAuthn. Limite résiduelle : un badge fondé
  sur le seul domaine commun peut être faux pour un autre compte du même
  domaine partagé — il ne délivre aucun secret, mais peut induire à chercher
  une passkey inexistante pour le compte affiché ; les deux premiers niveaux
  exigent un lien ou le même identifiant. Un `relatedIds` forgé à l’import
  (lien fabriqué dans un fichier ou une synchronisation malveillante) ne
  peut qu’influencer cet ordre de présentation et ces badges, au pire R1 à
  tort : il ne crée aucun remplissage nouveau. Les chemins `fill()` des
  ponts et les preuves P16 (visibilité, preuve fraîche, confirmations) sont
  inchangés et restent exigés avant toute libération de secret, exactement
  comme sans badge. La méthode suit la convention de libellé : renommer le
  champ la rend simplement non détectée, sans perte.
- Limites : le menu dans les champs et l’interception WebAuthn ne sont pas
  validés en exécution réelle sur Firefox ni empaquetés pour Safari.
  Protection contre le clickjacking : outre le shadow root fermé, le z-index
  et la validation d’origine, toute action libérant un secret depuis une
  surface intégrée (menu ou bandeau) exige une preuve fraîche de visibilité
  (surface affichée, stable, au premier plan, parents compris, délai minimal
  depuis l’affichage, confirmation supplémentaire pour les cartes et les
  identités). Limites restantes : une page qui contrôle son DOM peut toujours
  masquer, recouvrir ou déplacer la surface (déni de service contre le menu) ;
  la fenêtre de course résiduelle sépare le dernier contrôle approfondi du
  moniteur (grille + balayage des peintres à chaque tick de 150 ms) de la
  consommation de la preuve par le service worker : un peintre ajouté juste
  après un tick ne révoque la preuve qu’au tick suivant, soit une fenêtre
  réelle de l’ordre d’un intervalle du moniteur (150 ms) plus les délais de
  consommation, la preuve étant à usage unique, valable 3 secondes et
  révocable à chaque tick ; un peintre positionné légitime recouvrant la
  surface fait échouer le contrôle (échec sûr, le remplissage intégré peut
  être refusé) ; les recouvrements par pseudo-éléments
  (`::before`/`::after`) en `pointer-events:none` ne sont pas balayés ;
  une page parente de même origine qui intègre le formulaire dans une iframe
  peut de toute façon lire les champs remplis après remplissage : la preuve
  protège la surface, pas les champs de la page parente — borne du modèle,
  inchangée ; un menu ou un
  bandeau ouvert dans son propre onglet d’extension (surface de confiance,
  parcours de test) ne demande pas de preuve. Le popup, le menu contextuel du
  navigateur et les raccourcis restent des surfaces hors de la page et ne sont
  pas concernés par cette preuve.

### 2.10.1 Protection anti-hameçonnage

La protection anti-hameçonnage (`src/lib/phishing.ts`) est entièrement locale :
elle ne contacte aucune API de réputation, n’envoie aucun domaine et ne
conserve aucun résultat. Elle s’exécute dans l’application, avant un
remplissage forcé ou un enregistrement demandé par l’extension.

Signaux et seuils :

- **confusable** : l’hôte contient des caractères non ASCII ou un libellé
  `xn--` ; son squelette de confusables (table Unicode TR39 réduite, NFKC,
  leetspeak et séquences courantes) correspond à un domaine du coffre ou de la
  liste populaire, sans être le même domaine enregistrable ;
- **faute de frappe** : distance de Damerau-Levenshtein ≤ 2 entre le libellé de
  marque de la page et celui d’un domaine connu ; le libellé doit faire au
  moins 5 caractères, soit au moins 6 caractères pour le domaine complet, et
  conserver la première lettre de la marque ; un libellé `xn--` est comparé
  après décodage et squelette, pour que la marque décodée reste visible.
  Une distance de 1 est un danger, une distance de 2 un avertissement. Si les marques sont identiques, seule une
  faute sur le TLD (`github.co` face à `github.com`) est signalée ;
- **marque en sous-domaine** : un domaine connu apparaît comme libellé à
  gauche du domaine enregistrable de la page (`paypal.com.login-check.io`,
  `paypal.secure-login.io`), y compris décodé d'un libellé `xn--` ou en
  segment hyphené (`secure-paypal.evil.io`) ;
- **marque en segment hyphené** : un segment séparé par `-` du libellé
  enregistrable égale la marque d'un domaine connu sur un autre domaine
  enregistrable (`paypal-secure.com`, `brand-embedded`). La concaténation
  sans tiret (`googleapis.com`, `microsoftonline.com`) ne déclenche rien ;
- **identifiant piégeux dans l'URL** : le nom d'utilisateur de l'URL désigne
  un domaine ou une marque connu différent de l'hôte réel
  (`https://paypal.com@evil.io/…`), ou un mot de passe est intégré à l'URL
  (`userinfo`) ;
- **IP brute**, **HTTP** et **port inhabituel** : page servie depuis une adresse
  IP, en clair, ou sur un port autre que 80/443. Les adresses de bouclage
  (`localhost`, `127.0.0.0/8`, `::1`) sont ignorées ;
- **domaine jamais vu** : à l’enregistrement uniquement, le même nom
  d’utilisateur existe déjà sur un autre domaine enregistrable. C’est un
  avertissement doux, jamais un blocage.

Les domaines d’un même domaine enregistrable (`accounts.google.com` face à
`google.com`) et les groupes d’équivalences légitimes (`apple.com` /
`icloud.com`, `google.com` / `gmail.com`) ne déclenchent rien. La liste
d’équivalences est embarquée dans `src/assets/domain-equivalences.json`.
Une marque punycode décodée qui égale celle d'un domaine connu est
signalée `confusable` même sur un autre TLD (`xn--pypal-4ve.io`).

L'analyse de sécurité du coffre reprend ces signaux sous le kind
« Sites trompeurs » (`phishing`) : chaque connexion enregistrée est jugée
contre l'index populaire seul (pas celui du coffre, qui masquerait sa propre
adresse), et seuls les signaux de danger d'imitation comptent — `http` est
compté par « Sites sans HTTPS », et `ip`/`port` ne sont pas repris pour ne
pas pénaliser les adresses locales. Pondération : −20 au prorata des
connexions concernées, plafond 60 dès qu'une connexion est concernée, comme
les mots de passe compromis. Le score ne change donc que pour les éléments
flaggés ; aucun réseau, aucune liste nouvelle.

Jeux de données embarqués et datés :

- `src/assets/popular-domains.json` : domaines dérivés d’Apple « Password
  Manager Resources » (MIT), instantané du 9 novembre 2026, régénéré par
  `scripts/update-popular-domains.mjs` sans réseau ;
- `src/assets/popular-domains-crux.json` : domaines enregistrables dérivés des
  1 000 origines les plus populaires du Chrome UX Report (Google, CC BY 4.0),
  instantané du 9 novembre 2026, régénéré par
  `scripts/update-crux-domains.ts` (seul script du lot à télécharger une source,
  lors de la mise à jour manuelle ; aucun téléchargement à l’exécution) ;
- `src/assets/confusables.json` : table réduite issue d’Unicode UTS #39
  `confusables.txt` (Unicode License V3), instantané du 6 août 2026, régénéré
  par `scripts/update-confusables.mjs` ;
- `src/assets/domain-equivalences.json` : liste originale Coffre
  (GPL-3.0-only).

Aucun de ces fichiers n’est téléchargé à l’exécution. Les listes populaires et
la table de confusables sont incluses dans le bundle de l’application ; elles
ne sont pas nécessaires au bundle de l’extension, qui interroge l’application
par le pont. Ce sont des ressources statiques de l’application, pas des données
du fichier `.coffre`.

Interface et journal :

- le bandeau est rendu dans l’iframe d’origine extension ; « Annuler » est le
  choix par défaut et ne transmet aucun identifiant ;
- « Continuer quand même » transmet un indicateur explicite à l’application,
  qui ne remplit ou n’enregistre qu’après cet accord ;
- le choix est écrit dans le journal d’activité chiffré (`phishing-warning`)
  avec les codes des signaux et l’hôte, jamais l’URL complète, jamais un
  secret ;
- le bandeau ne s’affiche pas pour un remplissage normal dont l’hôte
  correspond déjà à l’élément ; les signaux IP, HTTP et port restent vérifiés.

Limites : la liste de suffixes publics est complète dans l'application après
chargement du chunk ; les correspondances d'affichage synchrones peuvent
utiliser le repli réduit de 57 règles tant qu'il n'est pas arrivé, jamais les
validations RP-ID ni les clés d'exclusion persistées, qui attendent la liste
complète (voir 2.10). La table de
confusables est volontairement partielle, une faute de frappe peut passer si
elle affecte plusieurs caractères ou un domaine très court, et l’utilisateur
peut toujours forcer l’action après l’avertissement. La protection complète le
contrôle de domaine existant ; elle ne remplace ni la vigilance de
l’utilisateur ni un audit externe.

### 2.11 Pont natif de l’extension (desktop)

Sur desktop, l’extension peut parler directement à l’application au lieu de
passer par un onglet Coffre. Le navigateur lance le binaire Coffre en mode
« hôte de messagerie native » (argument `chrome-extension://…`) ; ce mode ne
démarre pas l’interface et relaie uniquement des trames préfixées par leur
longueur entre stdin/stdout et un socket local.

- Le socket est `app_data_dir()/bridge/bridge.sock`, dans un dossier `0700`,
  avec le socket en `0600` : seul le compte de l’utilisateur peut s’y connecter.
- Les manifestes d’hôte natif sont installés par l’application pour Chrome,
  Chromium, Edge, Brave, Vivaldi, Orion (macOS/Linux) et Firefox. Chromium et
  Orion n’autorisent que l’identifiant d’extension épinglé par la clé du
  manifeste ; Firefox n’autorise que `coffre@1wxxhktop.github.io`.
- **Appairage (v3, P19)** : l’extension ou le CLI génère une paire ECDH
  P-256 et demande l’association avec `protocolVersion: 3`. L’application
  calcule un code à six chiffres (SAS) depuis un transcript ordonné liant
  la version, les deux clés publiques, le kind (`extension`/`cli`) et le
  drapeau `recover` ; l’extension et le CLI recalculent ce code depuis leurs
  clés locales et abandonnent sans rien stocker en cas d’écart. La clé d’un
  nouvel appairage est dérivée en HKDF v3 (domaine distinct liant les mêmes
  éléments) ; les clés déjà stockées (dérivation v1 historique) sont
  conservées telles quelles pendant la fenêtre de transition ci-dessous.
  L’utilisateur confirme explicitement dans l’application.
- **Limite exacte du code court.** Le recalcul automatique du SAS est un
  contrôle de cohérence seulement : un intermédiaire actif calcule le SAS
  de chacune de ses deux jambes, et un code à six chiffres se meule hors
  ligne (~1000 paires éphémères par jambe pour une collision). La barrière
  réelle est la **comparaison visuelle, des deux côtés, du code ET des deux
  empreintes croisées** (16 caractères hexadécimaux du SHA-256 de chaque clé
  publique, libellées « Application » et « Extension »/« CLI ») : forcer une
  empreinte égale à une clé honnête imposée exige une seconde préimage
  (~2^64), pas une collision. L’extension affiche l’empreinte de la clé de
  l’application reçue (correction EXT-08 : elle affichait la sienne) ; le
  desktop affiche celle du demandeur et la sienne ; le CLI affiche celle du
  desktop reçue et la sienne. Si l’utilisateur ne compare que le code, un
  substitut ayant meulé ses clés passe les deux écrans. La modale desktop
  affiche aussi, à titre **indicatif seulement** (information déclarative
  non authentifiante), l’identifiant et le nom déclarés par l’extension
  dans `pair-begin` (EXT-08).
- **Version et anti-rétrogradation.** Aucun nouvel appairage v2 n’est
  accepté des deux côtés : version absente, < 3 ou > 3 = refus explicite
  `pairing-version`, sans modale ni code présenté comme valide. Tolérance
  transitoire bornée (une release, extinction documentée dans
  `docs/VERSIONING.md` § 3.4) : un `hello` sans version (extension/desktop)
  ou à version entière < 3 (2.5 refusé) n’est toléré que pour une session
  déjà appairée — clé stockée présente des deux côtés (côté CLI, seule une
  version présente et entière < 3 est tolérée : absente ou non entière =
  refus explicite, même avec une clé stockée), possession prouvée par le déchiffrement AES-GCM qui suit, aucun secret
  avant cette preuve, aucun appairage créé ou renouvelé par cette voie.
  **Résiduel assumé** : un appairage v2 déjà intercepté au moment de son
  premier appairage reste valide pendant cette fenêtre via la tolérance
  (sa session est indiscernable d’une session légitime) ; la seule issue
  est la **révocation globale** (oublier les clés des deux côtés — Réglages
  → Révoquer les extensions associées, stockage de l’extension et fichier
  du CLI — puis réappairer en v3).
- **Récupération visible.** Le drapeau `recover` (extension ayant perdu sa
  copie de la clé) entre dans le transcript SAS et dans la dérivation v3 de
  l’enveloppe : le modifier sur le fil fait échouer la comparaison ou le
  déchiffrement. Les deux écrans affichent « Restaurer l’appairage
  existant » (jamais de restauration silencieuse ni de repli silencieux sur
  un nouvel appairage) ; sans clé existante côté application, refus
  explicite `pairing-recover-unavailable`.
- **Tentatives.** Côté application : 5 `pair-begin` bien formés (forme et
  version validées d’abord) par fenêtre fixe de 5 minutes et par kind,
  comptés à la création de la demande en attente (autorisée, refusée ou
  expirée à 120 s — expiration inchangée) ; au-delà, refus explicite
  `pairing-rate-limited` ni compté ni prolongeant la fenêtre. Aucune remise
  à zéro au verrouillage ni au succès ; un redémarrage de l’application
  réinitialise le compteur en mémoire (limite assumée : action locale
  visible, chaque tentative reste soumise à l’autorisation et aux
  empreintes). Aucun secret (code, clé, enveloppe) ne part avant
  l’autorisation.
- La clé de session est conservée côté application et, côté extension, dans
  `chrome.storage.local`, `chrome.storage.session` et IndexedDB. La lecture
  accepte un objet ou une chaîne JSON, car Orion peut sérialiser différemment
  les valeurs. La clé n’est jamais écrite dans le fichier `.coffre`. Sous
  Windows et Linux, l’application la garde dans le trousseau du système. Sous
  macOS, elle la garde dans un fichier privé de son dossier de données
  (`bridge/session.key`, mode 0600, dossier 0700) : le trousseau lie chaque
  entrée à la signature de l’application, et celle d’une application signée ad
  hoc change à chaque version, ce qui rendait la clé illisible après chaque
  mise à jour et redemandait l’association. Cette clé ne protège que le canal
  local et l’extension en détient déjà une copie en clair dans son stockage :
  le fichier n’abaisse pas le niveau de protection. La clé maîtresse du coffre
  reste, elle, dans le trousseau.
- **Orion.** Orion peut perdre le stockage local des extensions après un
  redémarrage ou une mise à jour. L’extension conserve donc la clé dans trois
  backends et vérifie qu’elle est réellement relisible avant de déclarer
  l’appairage réussi. Si Orion les perd tous, le popup propose une reconnexion
  en un clic : après confirmation, le desktop renvoie la clé existante dans une
  enveloppe ECDH/AES-GCM, sans créer de nouvelle paire. Les autres contextes qui
  possèdent déjà la clé restent donc valides. Si le navigateur ne persiste
  toujours rien, la clé reste en mémoire pour la session et le popup l’indique ;
  aucune clé n’est recréée silencieusement.
- **Révocation.** La reconnexion réémet la clé existante au lieu d’en créer
  une nouvelle : un navigateur associé auparavant garde donc l’accès au pont
  tant que cette clé existe. Réglages → Mises à jour → Extension navigateur →
  **Révoquer les extensions associées** efface la clé côté application
  (`bridge_key_delete`), puis vide la clé et les sessions en mémoire. Une
  extension qui détient encore l’ancienne clé reçoit `unpaired` à sa requête
  suivante, oublie sa copie et doit être associée de nouveau avec
  confirmation ; la reconnexion ne peut plus réémettre une clé effacée. La
  révocation n’est annoncée qu’après avoir vérifié que la clé a disparu.
  Limite restante : la révocation est globale, pas sélective par navigateur
  (une seule clé partagée). Le risque est borné : le pont ne répond que
  lorsque l’application est déverrouillée, et seulement aux extensions dont
  l’identifiant est autorisé par le manifeste d’hôte natif.
- **Copie gérée de l’extension** : l’application embarque l’extension et en
  recopie les fichiers dans `extension/` de son dossier de données, au
  démarrage, quand la version diffère. L’utilisateur charge ce dossier une fois
  dans son navigateur. La réponse `status` du pont annonce la version présente
  sur le disque ; si elle est plus récente, l’extension appelle
  `runtime.reload()` et le navigateur relit ces fichiers. Aucune requête réseau
  n’est faite, aucun code n’est téléchargé par l’extension : les fichiers
  viennent du paquet de l’application, lui-même vérifié par la signature de
  mise à jour. Le rechargement n’est tenté qu’une fois par version.
- Après appairage, chaque requête et chaque réponse est chiffrée en
  AES-256-GCM avec un nonce aléatoire de 12 octets et une AAD qui lie
  l’identifiant de session, la direction et un compteur monotone. Un compteur
  qui recule est rejeté ; l’identifiant de session change à chaque connexion du
  pont et à chaque démarrage de l’application, ce qui invalide les anciens
  messages.
- L’application ne répond aux recherches et remplissages que lorsqu’elle est
  déverrouillée. Une demande alors qu’elle est verrouillée ramène la fenêtre au
  premier plan — et déclenche Touch ID si l’option est active — puis renvoie
  `locked` sans aucun secret.
- Le popup peut demander explicitement le déverrouillage (`UNLOCK_REQUEST`).
  Le message natif `unlock-request` reste en clair car l’application est encore
  verrouillée ; il ne contient aucun secret et ne libère aucune clé. La fenêtre
  de Coffre est affichée et Touch ID n’est déclenché que si l’extension est
  appairée et que l’option biométrique est active. Un refus ou une annulation
  laisse le coffre verrouillé ; l’extension se contente d’interroger l’état.
  Le mot de passe maître n’est jamais saisi dans la popup ni transmis par le
  pont.
- Si l’application est fermée, l’hôte natif peut la démarrer **uniquement**
  lorsque le premier message est un `hello` portant `launch: true`, envoyé par
  ce clic explicite. Un `hello` ordinaire (lecture d’état, recherche,
  remplissage) ne démarre jamais l’application. L’hôte attend ensuite le
  socket local et relaie le message initial ; il ne voit aucun secret.
- Limite : selon le navigateur et le système, la popup peut se fermer quand
  l’application prend le focus. Le déverrouillage continue dans Coffre ; à la
  réouverture, la popup affiche l’état déverrouillé.
- Le remplissage vérifie **dans l’application** que l’hôte de la page figure
  parmi les URL de l’élément (`loginAllowsHost`) ; l’extension ne peut pas
  demander les identifiants d’un autre domaine.
- Limites : la signature du binaire relais n’est pas vérifiée faute de
  certificat Developer ID ; le relais Windows (named pipe) n’est pas encore
  implémenté ; Firefox n’est pas validé en exécution réelle. Un processus du
  même compte utilisateur peut ouvrir le socket, mais ne peut ni déchiffrer les
  trames ni obtenir la clé de session sans le trousseau ou le profil du
  navigateur. L’identifiant Chromium est épinglé par la clé du manifeste ; une
  publication sur le Chrome Web Store avec un autre identifiant exigera de
  régénérer le manifeste d’hôte natif.

### 2.11.1 CLI via le pont desktop (Unix, lot X11)

`coffre-cli` peut servir `list`, `get` et `totp` sans lire le mot de
passe dans le terminal, en parlant à l'application desktop déverrouillée par
le même socket Unix que l'extension (§ 2.11 : dossier 0700, socket 0600, même
utilisateur). Le canal reprend le protocole du pont natif (ECDH P-256,
HKDF-SHA-256, AES-256-GCM, AAD session/direction/compteur inchangés) : les
nouveaux appairages CLI sont en v3 (P19, même transcript SAS, même refus
`pairing-version`/`pairing-rate-limited`, domaine HKDF v3) ; une clé CLI
déjà stockée (dérivation v1) reste utilisable pendant la fenêtre de
transition bornée d’une release (§ 2.11). Seuls des types de messages
additifs `cli-list`, `cli-get`, `cli-totp` sont ajoutés, de sorte qu'un desktop
antérieur répond simplement `unknown-type` et que le CLI retombe sur la
lecture du fichier avec le mot de passe saisi dans le terminal. Le bump du
pont natif à `3` est documenté dans `docs/VERSIONING.md` § 3.4. Windows/named pipe est hors périmètre
(lot séparé) : sur cette plateforme, le CLI utilise toujours le terminal. La
commande `run` n'est pas servie par le pont : elle passe intégralement par le
chemin fichier local existant (mot de passe terminal, parsing `--env`/`--env-file`
et lancement du sous-processus côté CLI), sans aucun spawn via le pont.

- **Appairage distinct.** Le CLI génère sa paire ECDH et demande l'association
  (`pair-begin` avec `client: "cli"`, `protocolVersion: 3`, jamais de
  `recover`) ; il recalcule le SAS au terminal et refuse sans rien stocker
  en cas d’écart, puis affiche le code et les deux empreintes (application
  reçue et CLI) que l’application affiche aussi dans sa modale ; l'utilisateur
  confirme dans l'application. La clé de session du CLI est
  stockée séparément de celle de l'extension (`bridge/cli-session.key`, mode
  0600, dossier 0700, sous Unix — y compris Linux, car le CLI doit pouvoir la
  relire sans trousseau système) : appairer le CLI n'invalide jamais
  l'extension, et réciproquement. La révocation du pont dans les réglages
  efface les deux clés. Le CLI ne reçoit jamais la clé maîtresse ni le mot de
  passe maître.
- **Modèle de confiance, identique à celui de l'extension.** Tant que
  l'application est déverrouillée, tout processus local du même utilisateur
  qui possède la clé du CLI (fichier ci-dessus) peut demander des champs au
  pont — exactement comme un processus possédant la clé de l'extension peut
  demander des remplissages. Le socket 0600 et l'appairage ne protègent pas
  contre un logiciel déjà exécuté dans la session de l'utilisateur ; ils
  protègent contre les autres comptes et contre les lecteurs passifs des
  trames. Le CLI, lui, ne demande jamais la clé maîtresse.
- **Minimisation.** `cli-list` ne renvoie que id, type, titre et nom
  d'utilisateur (ce que `list` affiche déjà, plus l'id qui sert à cibler
  `cli-get`) ; `cli-get` ne renvoie que le
  champ demandé (password, username, notes, première URL, ou champ
  personnalisé par étiquette — liste fermée côté application) ; `cli-totp`
  renvoie le code calculé par l'application, jamais le secret TOTP. Le champ
  `get --field json` n'est pas servi par le pont : le CLI retombe alors sur le
  fichier. Les requêtes portent les ids de coffres lus dans l'en-tête clair du
  fichier passé au CLI ; sans intersection avec les coffres déverrouillés,
  l'application refuse (le CLI retombe sur son fichier plutôt que de servir
  silencieusement un autre coffre déverrouillé).
- **Journalisation.** Chaque opération CLI qui révèle quelque chose est
  inscrite au journal d'activité chiffré (`cli-access` : `list`, ou
  `get:<titre>` / `totp:<titre>`, hôte `cli`) **avant** l'envoi de la valeur.
  Aucun secret n'est écrit dans le journal ni en log.
- **Pas de limitation de débit.** Le pont ne borne ni le débit ni le volume
  des requêtes CLI : un processus local du même utilisateur qui détient la clé
  du CLI peut vider le coffre déverrouillé champ par champ. La journalisation
  `cli-access` rend un tel vidage visible a posteriori, mais rien ne le
  limite — cohérent avec le modèle même-utilisateur déjà décrit ci-dessus.
- **Repli.** Application absente, verrouillée, appairage refusé/expiré,
  coffre différent ou réponse illisible : le CLI retombe sur la saisie du mot
  de passe existante (terminal ou `--password-stdin`). `--no-bridge` et
  `--password-stdin` désactivent le pont. Les autres commandes du CLI
  (`run`, `ssh-sign`, `ssh-config`, `git-credential`, `scan`) ne passent pas
  par le pont dans cette phase : `run` lit toujours le fichier localement.

### 2.11.2 `coffre scan --import` (CLI, lot X01)

`coffre scan <chemin>` reste en lecture seule par défaut : aucun coffre
n’est ouvert, rien n’est écrit, et seuls des secrets masqués (quatre
premiers caractères au plus pour les secrets longs, longueur seule pour
les courts) sont rapportés. Avec
`coffre scan --import --vault <fichier.coffre> [--password-stdin] <chemin>`,
chaque secret détecté — hors clés privées PEM, exclues, voir ci-dessous —
devient une proposition de remplacement affichée avec son secret masqué et
la référence `coffre://*/<titre>/password` qui le remplacera — jamais la
valeur complète. Le coffre est ouvert en lecture avant la confirmation pour
rendre les titres uniques contre ceux déjà présents : la référence affichée
est celle de l’élément qui sera créé.

- **Confirmation explicite, défaut non.** La réponse est lue sur stdin :
  seul « oui » (ou « o », casse et espaces ignorés) confirme ; toute autre
  réponse, une ligne vide ou la fin de flux annule l’import sans rien
  écrire, ni dans le coffre ni dans les fichiers, et sans laisser de copie.
  Avec `--password-stdin`, la première ligne de stdin est le mot de passe
  maître et la deuxième la réponse de confirmation, ce qui rend le parcours
  scriptable en headless sans jamais passer le mot de passe en argument.
- **Copie de l’original avant tout remplacement.** Après confirmation, le
  contenu de chaque fichier à modifier est d’abord copié à côté de
  l’original sous « <nom>.bak-coffre-scan » ; une copie existante n’est
  jamais écrasée (suffixes « -1 », « -2 »… via une création exclusive). Si
  une copie échoue, aucun remplacement n’a lieu et les copies créées pendant
  l’appel sont retirées. L’écriture de chaque fichier remplacé passe par un
  temporaire du même dossier renommé par-dessus l’original. Chaque fichier
  source est canonicalisé avant écriture : pour un lien symbolique interne,
  c’est sa cible qui est copiée (copie à côté de la cible) et remplacée, le
  lien reste un lien symbolique. Les permissions de l’original sont
  préservées sur la copie, sur le fichier remplacé et sur le coffre réécrit
  (sur Unix ; sans effet hors Unix) : un fichier en 0600 ne ressort pas en
  0644. Si l’écriture d’une copie ou d’un temporaire échoue, le fichier
  partiel déjà créé est retiré.
- **Création dans le coffre avant remplacement.** Un élément est créé par
  secret détecté dans le premier coffre déverrouillé du fichier `.coffre`
  donné, par le chemin d’écriture existant de `coffre-core`
  (`create_item` puis `sign`) : le fichier `.coffre` n’est réécrit qu’une
  fois, après création de tous les éléments en mémoire, de sorte qu’un
  échec de création laisse le fichier sur disque inchangé et ne remplace
  rien dans les fichiers sources. Un coffre en lecture seule (intégrité
  invalide) est refusé en écriture. Avant l’affichage des propositions et la
  confirmation, le coffre est ouvert en lecture pour relever les titres déjà
  présents dans le fichier visé et réserver des titres uniques (suffixe
  compteur « -2 », « -3 »… en cas de collision, y compris entre exécutions du
  même fichier) : un ré-import ne crée donc pas de doublon que `coffre run`
  résoudrait vers l’ancienne valeur. Le scan ne passe pas par le pont
  desktop : comme `run`, il ouvre le fichier localement avec le mot de
  passe saisi (terminal ou `--password-stdin`) et ne reçoit jamais la clé
  maîtresse du pont. Les trouvailles de clé privée PEM
  (« cle-privee-pem ») sont exclues des propositions d’import : la détection
  ne couvre que l’en-tête `-----BEGIN ... PRIVATE KEY-----`, un import
  créerait un élément tronqué et ne remplacerait que l’en-tête ; si toutes
  les trouvailles sont PEM, l’import est refusé (code 2, refus nommé), aucun
  élément n’est créé et aucun fichier n’est modifié — le scan en lecture
  seule continue de les signaler. Pour les autres secrets, le remplacement
  porte exactement sur la plage détectée ; les fichiers non UTF-8 ou
  modifiés entre l’analyse et le remplacement sont refusés sans rien écrire.
- **Échec partiel après écriture du coffre, et limites du renommage.** Si
  le remplacement d’un fichier source échoue après que les éléments ont été
  écrits dans le coffre, l’opération n’est pas annulable automatiquement :
  le message d’erreur liste les fichiers déjà remplacés, les autres fichiers
  gardent leur secret en clair, les éléments importés restent dans le
  coffre, et les copies « .bak-coffre-scan » sont conservées pour
  restauration manuelle (recopier la copie par-dessus l’original —
  l’original canonique pour un lien symbolique). L’écriture par temporaire
  renommé a deux limites connues : elle rompt les liens durs (les autres
  noms du même inode gardent l’ancien contenu, secret en clair compris —
  aucun suivi des hardlinks n’est fait), et pour les liens symboliques
  seule la cible canonique est remplacée, le lien lui-même inchangé (voir
  ci-dessus).
- **Non-journalisation des secrets.** À aucun stade — proposition,
  confirmation, copie, création, remplacement, erreurs — la valeur complète
  d’un secret n’est écrite sur stdout/stderr ni dans un journal : les
  messages ne contiennent que chemins, types, secrets masqués, titres
  d’éléments créés et références `coffre://`. La représentation de
  débogage des occurrences en mémoire masque aussi la valeur. Après
  remplacement, `coffre run --env-file <fichier>` redonne la valeur exacte
  en résolvant la référence insérée (critère de fin de la fiche X01, prouvé
  par un test d’intégration headless sur coffre et fichier temporaires).

### 2.12 Tableau de bord Sécurité

L’analyse de sécurité est entièrement locale et ne conserve aucun résultat :

- elle ne considère que les connexions actives ; les notes, cartes, identités
  et éléments en corbeille sont ignorés ;
- les mots de passe faibles sont estimés par longueur, entropie et présence du
  titre ou de l’identifiant dans le secret ; les réutilisations exactes et les
  variantes proches sont détectées sans exposer les secrets ;
- l’ancienneté utilise la dernière modification de l’élément ; l’absence de
  2FA n’est signalée que si le site est connu comme proposant une méthode
  (2FA Directory) et que le champ TOTP est vide ; les connexions incomplètes
  utilisent les champs identifiant, mot de passe et URL ;
- « Passkey disponible » signale une connexion par mot de passe sur un site du
  répertoire Passkeys Directory qui accepte les passkeys, sauf si une passkey
  existe déjà pour le même domaine enregistrable ;
- « Site sans HTTPS » signale une URL `http://` hors bouclage ;
- le score, la répartition solides/moyens/faibles et les listes ne contiennent
  que des références d’éléments et des compteurs, jamais un mot de passe ;
- l’historique du score conserve au plus une mesure par jour pendant 365 jours
  dans `localStorage` : date, score, version de formule et compteurs, jamais un
  secret ni une URL. Le calcul passe en version 2 avec Q2 (règle 2FA et
  pénalité HTTP) ; les mesures antérieures restent lisibles et la courbe est
  annotée lorsqu’elles côtoient les nouvelles ;
- « Changer sur le site » ouvre l’URL standard
  `https://<hôte>/.well-known/change-password` dans le navigateur système ; la
  requête est faite par le navigateur, pas par Coffre, et aucune donnée du
  coffre n’est transmise ;
- la vérification des fuites est une action explicite, désactivée par défaut
  (voir 2.12.1).

#### Disponibilité de la 2FA et des passkeys

Les répertoires `site-security.json` sont des instantanés embarqués, datés du
9 novembre 2026 :

- **2FA Directory** (`https://2fa.directory`) : 2 453 domaines avec au moins une
  méthode (`totp`, `sms`, `call`, `email`, `u2f`, `custom-software`,
  `custom-hardware`) et, lorsqu’elle existe, le lien de documentation. Données
  sous licence MIT, attribution dans `NOTICE` ;
- **Passkeys Directory** (`https://passkeys.directory`) : 403 domaines qui
  acceptent les passkeys et, lorsqu’il existe, le lien de documentation. Données
  sous licence CC BY 4.0, attribution dans `NOTICE`.

Le fichier est chargé par import dynamique dans un chunk séparé, uniquement
dans l’application ; il n’est pas inclus dans le bundle de l’extension. Il ne
contient aucun secret et aucune donnée du coffre. Aucune requête vers un
service externe n’est faite à l’exécution ; le script
`scripts/update-2fa-directory.mjs` est réservé aux mises à jour de version et
peut relire des instantanés locaux.

Limites : la couverture dépend des répertoires et de leurs domaines déclarés
(par exemple `mail.google.com` est couvert, `accounts.google.com` peut ne pas
l’être) ; un site absent ou inconnu ne déclenche aucune alerte « Sans 2FA » ;
le support des passkeys peut évoluer entre deux versions ; l’action « Créer une
passkey » ouvre simplement le site et ne crée rien sans la fenêtre de
confirmation de l’extension.

### 2.12.1 Surveillance optionnelle des fuites (HIBP)

Le réglage `breachCheck` est **désactivé par défaut**. Aucune requête n’est
émise tant que l’utilisateur n’a pas activé l’option et lancé « Vérifier
maintenant » depuis le tableau de bord Sécurité.

- Le SHA-1 est calculé localement avec WebCrypto, puis seuls les **5 premiers
  caractères hexadécimaux** sont envoyés à
  `https://api.pwnedpasswords.com/range/<préfixe>` avec l’en-tête
  `Add-Padding: true`. Le mot de passe, le hash complet et les suffixes
  recherchés ne sont jamais transmis.
- Sur le Web, `public/_headers` autorise uniquement cet hôte dans `connect-src`.
  La requête utilise `credentials: 'omit'`, `cache: 'no-store'`,
  `referrerPolicy: 'no-referrer'` et un délai maximal de 15 secondes.
- Sur desktop, la CSP Tauri reste sans `connect-src` externe : la commande Rust
  `hibp_range` valide le préfixe (`^[0-9A-F]{5}$`), impose un délai de
  10 secondes, refuse les réponses de plus de 2 Mo et ne construit que l’URL
  HIBP. Elle ne peut pas être détournée vers un autre hôte.
- La réponse HIBP (suffixes et occurrences) est parsée en mémoire ; seuls les
  identifiants d’éléments compromis sont conservés dans l’état React. Aucun
  hash, suffixe, mot de passe ou résultat n’est écrit dans `localStorage`,
  IndexedDB, le fichier `.coffre` ou les journaux. Désactiver l’option ou
  recharger l’application efface les résultats.
- Have I Been Pwned voit un préfixe partagé par de nombreux hashes : il ne peut
  pas identifier le mot de passe exact. Cela révèle néanmoins qu’une
  vérification a eu lieu à cet instant, comme toute requête réseau.
- En cas d’échec réseau, le tableau de bord affiche une erreur générique et
  aucun résultat n’est appliqué. Le score et les listes ne sont modifiés
  qu’après une réponse valide.
- Limites : couverture dépendante du service HIBP, SHA-1 de conception ancienne
  mais adapté au k-anonymat, et impossibilité de vérifier hors ligne sans base
  locale.

### 2.12.2 Historique chiffré du générateur

L’historique du générateur est un sidecar chiffré du fichier `.coffre` :

- chaque entrée est scellée par la clé maîtresse avec l’AAD
  `coffre:v1:generator-history:<id>` ; le contenu contient le mot de passe, le
  domaine éventuel, la date, l’état (`available`, `used`, `deleted`), la date
  de changement d’état et l’élément consommateur éventuel ;
- le fichier ne contient en clair que l’identifiant aléatoire de l’entrée, sa
  date de création, son horloge et son ciphertext. Un test vérifie que le mot
  de passe généré n’apparaît pas dans le JSON produit ;
- 50 entrées au maximum. La rétention est réglable (1, 7 ou 30 jours, ou
  désactivée ; défaut 7 jours) et stockée dans les préférences locales, qui ne
  contiennent aucun secret. La purge s’exécute à l’ouverture et lorsque le
  réglage change ; désactiver efface tout l’historique ;
- une entrée est marquée `used` et masquée dès qu’un élément de connexion est
  enregistré avec le même mot de passe ; « Supprimer » retire l’entrée et
  « Tout effacer » vide l’historique. La fusion de synchronisation choisit
  l’enregistrement à l’horloge la plus haute et plafonne à 50 entrées ;
- le menu de l’extension enregistre le mot de passe après une copie depuis son
  générateur ; aucun appel réseau n’est effectué. Le mot de passe n’est jamais
  écrit dans le journal d’activité ;
- les mots de passe déchiffrés restent en mémoire React tant que le coffre est
  déverrouillé, puis sont effacés au verrouillage avec le reste de l’état.

Intégrité : l’historique est inclus dans le manifeste 2 (et le manifeste 3) du
MAC global (identifiant de l’entrée, horloge et empreinte du ciphertext), en
même temps que les sidecars `activity`, `templates`, `aliasKeys`, `sharing` et
`emergency`. Une suppression, une substitution ou un rejeu d’entrée invalide
donc le MAC. Les fichiers signés avec les anciens manifestes 1 et 2 restent
lisibles ; leur première mutation les réécrit en manifeste 3. Le cœur Rust et le
code TypeScript partagent des vecteurs croisés qui vérifient l’égalité octet
pour octet des manifestes 1, 2 et 3.

### 2.12.3 Codes de secours 2FA

Le type d’élément `recovery-codes` stocke une liste de codes à usage unique
dans le contenu chiffré de l’élément, avec leur identifiant aléatoire, leur
valeur et, le cas échéant, la date à laquelle ils ont été marqués utilisés.

- L’import par collage est entièrement local. Le parseur accepte un code par
  ligne ou des codes séparés par des espaces, virgules ou points-virgules,
  ignore les puces, numéros de liste et doublons, et plafonne la liste à
  100 codes. Aucun code n’est envoyé sur le réseau ni écrit dans le journal
  d’activité.
- Les codes ne sont pas inclus dans l’index de recherche de l’interface. Ils
  ne sont affichés en clair que dans la fiche de l’élément et dans les exports
  explicitement demandés.
- « Copier » utilise le presse-papiers temporaire existant, puis propose de
  marquer le code utilisé ; la date est stockée dans le contenu chiffré. Le
  marquage est réversible depuis la fiche.
- Le tableau de bord affiche une alerte pour chaque élément actif dont il reste
  au plus deux codes non utilisés. La corbeille est ignorée.
- L’export `.coffre` conserve le type et l’état des codes. Le CSV complet
  ajoute une colonne `recovery_codes` (codes et dates d’utilisation) ; CXF et
  KDBX placent les codes dans un champ texte long, en clair, comme le reste de
  ces formats d’export. Ces fichiers doivent être protégés comme des secrets.
- CXF, KDBX et le CSV générique n’ont pas de type « codes de secours » : à la
  réimportation, les codes reviennent dans une note ou un champ texte, sans le
  suivi « utilisé ». Pour un aller-retour fidèle, utiliser le fichier `.coffre`.

### 2.12.4 Mot de passe et code 2FA au même endroit (P21)

Le réglage local `passwordTotpColocationAlert` est **désactivé par défaut** ;
un ancien réglage sans cette clé vaut désactivé. Aucune donnée nouvelle n’est
persistée hors des préférences locales existantes et le format `.coffre` ne
change pas.

- La détection est locale et pure : elle ne concerne que les connexions
  portant à la fois un mot de passe et un secret TOTP non vides. Activée,
  l’option affiche un bandeau dans la fiche de l’élément ; éteinte, rien
  n’est signalé. Le calcul du score de sécurité et les listes du tableau de
  bord Sécurité ne changent pas.
- Le déplacement du seul code 2FA vers un autre coffre **du même fichier**
  réutilise la création et la mise à jour d’éléments existantes : la cible
  reçoit une connexion sans mot de passe avec le même identifiant, les mêmes
  adresses et le secret (chiffrée par la clé de la cible) ; la source
  conserve son mot de passe et le retrait du secret crée une version
  d’historique, donc réversible depuis l’historique de la source. Les deux
  écritures ne produisent qu’un seul fichier en mémoire, persisté une seule
  fois en cas de succès complet : un échec laisse le fichier inchangé.
- La confirmation nomme le coffre source et le coffre cible ; le secret
  TOTP, le mot de passe et les adresses ne sont jamais affichés dans la
  confirmation, les libellés de résultat ni les journaux, et les erreurs
  restent génériques.
- Après le déplacement, le remplissage du code 2FA de l’extension retrouve
  l’élément cible par domaine : les résumés transmis au pont incluent les
  connexions du fichier déverrouillé sans filtre mot de passe ni coffre,
  dans la limite des 50 résultats existants du pont (`searchLogins`,
  `EXTENSION_MAX_RESULTS`). Le remplissage combiné mot de passe + code
  depuis deux éléments en une seule action n’existe pas (reste nommé dans
  le suivi).

### 2.13 Rappels d’échéance

Les dates d’échéance (révision d’un mot de passe, expiration d’une carte ou
d’un document d’identité) font partie du contenu chiffré de l’élément : elles ne
sont pas visibles dans les métadonnées du fichier `.coffre`.

- Le calcul des échéances et des badges `J-xx` est local, à partir des éléments
  déjà déchiffrés.
- Les notifications sont émises par l’API `Notification` du navigateur ou du
  système, au plus une fois par échéance et par jour. Le réglage est désactivé
  par défaut ; l’autorisation est demandée uniquement lorsque l’utilisateur
  l’active.
- Aucun serveur de notification, aucune télémétrie et aucune requête réseau
  propre aux rappels ne sont ajoutés. Si l’autorisation est refusée, la vue
  « Bientôt expirés » reste
  disponible dans l’application.
- La trace locale des rappels déjà affichés ne contient que des identifiants
  d’éléments, un type d’échéance et une date ; elle est conservée quatre-vingt-
  dix jours dans `localStorage`, puis purgée.

### 2.13 Kit d’urgence et parts Shamir

Le kit d’urgence découpe la **clé de récupération** (et non le mot de passe
maître) avec un partage de Shamir sur GF(256) :

- chaque part contient un seuil `k`, un index, la valeur évaluée et une somme de
  contrôle SHA-256 tronquée qui détecte une erreur de recopie sans révéler le
  secret ;
- `k` parts reconstituent la clé ; `k - 1` parts n’en révèlent rien. Une part
  isolée est statistiquement uniforme ;
- les parts sont encodées en mots de la liste EFF et en un payload compact pour
  les QR codes. Les deux formats sont relus localement ;
- la génération et l’impression se font dans le navigateur ; aucune part, aucun
  QR code et aucune clé ne sont écrits sur le disque ni envoyés sur le réseau.
  Les parts restent en mémoire tant que la boîte de dialogue est ouverte ;
- le kit contient aussi l’identifiant du coffre et des champs manuscrits. Il ne
  remplace ni le mot de passe maître ni une sauvegarde du fichier `.coffre` ;
- une personne qui réunit `k` parts peut rouvrir le coffre et imposer un nouveau
  mot de passe maître. Conservez les parts chez des personnes différentes et
  dans des lieux distincts.

Le découpage est testé par des vecteurs unitaires (reconstitution avec `k`,
échec avec `k - 1`, détection d’une part altérée, mélange de partages
incompatible) et par un parcours de bout en bout.

### 2.14 Partage ponctuel hors ligne

Le partage d’un élément produit deux secrets distincts :

- un fichier `.coffre-share` contenant l’élément chiffré en AES-256-GCM avec
  une clé aléatoire de 32 octets et une AAD liée à l’identifiant du partage ;
- la clé elle-même, encodée en mots EFF ou en QR code, à transmettre par un
  autre canal.

Le fichier seul ne permet pas de déchiffrer l’élément ; la clé seule ne contient
pas le ciphertext. Une clé incorrecte ou un fichier altéré échoue
l’authentification AES-GCM. La clé est enveloppée avec une somme de contrôle
pour détecter une recopie partielle.

- L’expiration est inscrite en clair dans le fichier et refusée par
  l’application Coffre lorsqu’elle est dépassée. Elle ne peut pas être imposée
  hors ligne : un tiers peut modifier le fichier.
- Les pièces jointes binaires ne sont pas incluses ; les métadonnées de
  l’élément et ses champs personnalisés le sont.
- Le fichier et la clé ne sont jamais envoyés sur le réseau par Coffre.
- Les dates, l’identifiant du partage et la taille approximative du ciphertext
  restent visibles dans le fichier.

---

### 2.15 Cœur Rust partagé (`coffre-core`)

Le crate `src-tauri/crates/coffre-core` porte le format et la crypto pour les
composants qui ne peuvent pas exécuter TypeScript (extensions mobiles, CLI,
agent SSH à venir). Il n’est pas encore utilisé par l’interface desktop, qui
reste sur l’implémentation TypeScript.

- crypto identique : Argon2id, AES-256-GCM, AAD par usage, HMAC-SHA-256,
  SHA-256, base64 standard ; paramètres KDF bornés aux mêmes limites ;
- clés maîtresses, de coffre, d’élément, de récupération et d’intégrité dans des
  `Zeroizing` ; `Session::lock` efface les buffers ;
- ouverture v1 à v4, déchiffrement des noms de coffres, éléments, pièces
  jointes et versions, vérification du MAC global v4 et manifeste canonique ;
- écriture v4 : création/modification/suppression d’éléments, horloges par
  enregistrement, tombstones, nouveau MAC et rotation du mot de passe maître
  avec re-enveloppe des clés et incrément de `keyEpoch` ;
- fusion L3 pure et déterministe : horloges, empreintes de ciphertexts,
  tombstones, unions de versions/pièces jointes et conflits signalés ;
- correspondance de domaines partagée : `coffre-core` lit la même liste
  `src/lib/public-suffix-list.json` que TypeScript (PSL complète datée,
  algorithme identique : normales, jokers, exceptions ; vecteurs communs
  `test-vectors/public-suffix.json`). La règle vérifie le schéma,
  les ports explicites, les suffixes publics, les IP, `localhost`, les hôtes
  d’une étiquette et la relation parent/sous-domaine. Les vecteurs
  `test-vectors/domain-matching.json` (plus de 40 cas, dont IDN, ports, IP,
  localhost et identifiants d’app) sont relus par les deux implémentations ;
- API AutoFill native : `core_open_vault_with_key` ouvre avec une clé maîtresse
  déjà libérée (sans Argon2id) et ne renvoie qu’un résumé ; les métadonnées
  `core_logins_for_service` et `core_credential_identities` ne contiennent
  jamais mot de passe, TOTP ni clé privée ; `core_reveal_login` ne renvoie le
  mot de passe et le code TOTP que pour l’élément explicitement demandé ;
- un fichier en lecture seule (MAC invalide ou retour en arrière) fait échouer
  ces opérations : l’extension doit renvoyer vers l’application. Toutes les
  mutations FFI (`core_create_item`, `core_update_item`, `core_remove_item`,
  `core_rotate_password`) et le démarrage de l’agent SSH refusent aussi un
  fichier en lecture seule ;
- passkeys natives : `core_passkey_assert` et `core_passkey_create` partagent
  les validations de `src/lib/passkeys.ts` (RP ID, origine sécurisée, challenge
  base64url, PKCS#8, ES256 DER). Les clés privées restent dans des buffers
  effacés ; les vecteurs `test-vectors/passkeys.json` vérifient une signature
  Rust côté TypeScript et inversement ;
- TOTP RFC 6238 : le secret reste dans un `Zeroizing`, le code est calculé dans
  `coffre-core` et seul le code (jamais le secret) accompagne le mot de passe
  dans la réponse AutoFill ;
- façade `coffre-core-ffi` pour UniFFI, en JSON sans état (le mot de passe ou la
  clé maîtresse est fourni à chaque appel, aucune session Rust n’est
  conservée), et commande Tauri `core_merge_files` qui fusionne des fichiers
  chiffrés sans mot de passe ;
- bindings Apple : `scripts/build-coffre-core-apple.sh` construit localement
  `CoffreCore.xcframework` (arm64 + x86_64) et les bindings Swift sans exiger
  Xcode complet ; le script n’est pas exécuté par la CI et les artefacts restent
  hors du dépôt ;
- limites : un identifiant d’app sans domaine associé ne correspond à aucun
  élément tant qu’un champ dédié n’existe pas ; la liste de suffixes publics
  embarquée est la liste complète datée partagée avec TypeScript — si son JSON
  est illisible, `coffre-core` retombe sur le même jeu réduit commité
  (`public-suffixes.json`, 57 règles) que le repli TypeScript, jamais sur un
  jeu vide silencieux ; les buffers JSON déchiffrés vivent
  jusqu’à la fin de l’appel FFI ;
- aucune dépendance réseau dans ce crate ;
- vecteurs croisés : les fixtures TypeScript `v1..v4` sont relues par Rust, et
  `test-vectors/rust-v4.coffre.json` est relu par le test TypeScript de
  production. Le MAC et les contenus déchiffrés sont vérifiés des deux côtés ;
- CLI `coffre-cli` : ouverture en lecture seule (`list`, `get`, `totp`,
  `run --env`), sans mutation ni réseau. Le mot de passe maître est lu sans
  écho sur le terminal (`rpassword`) ou sur stdin avec `--password-stdin` ; il
  n’est jamais accepté en argument. Les valeurs ne sont écrites sur stdout que
  pour `get`, `totp` et la commande enfant de `run` ;
- `run --env-file` n’accepte que des références
  `coffre://<coffre>/<élément>/<champ>` ; une valeur littérale est refusée pour
  éviter de stocker un secret en clair dans un fichier `.env` ;
- `git-credential get` exige `--approve` et ne renvoie que `username` et
  `password` pour un hôte correspondant ; `store` et `erase` ne modifient pas
  le coffre ;
- `ssh-sign` signe un fichier avec une clé SSH du coffre et n’écrit que la
  signature `SSHSIG` sur stdout ; la clé privée reste en mémoire ;
- `coffre-git-sign` lit `COFFRE_VAULT` et éventuellement `COFFRE_PASSWORD`
  (variable d’environnement visible par le processus Git), signe le fichier
  fourni par Git et écrit `<fichier>.sig` ; aucune clé privée n’est écrite ;
- `ssh-config` n’écrit aucun fichier et n’affiche que le commentaire,
  l’empreinte et le bloc `Host`/`IdentityAgent` ; un commentaire, un hôte,
  un utilisateur, un port ou un chemin `IdentityAgent` invalide (saut de
  ligne ou caractère de contrôle) fait échouer la commande sans produire
  de bloc, et le chemin `IdentityAgent` est quoté et échappé si nécessaire ;
  aucun joker `*` n’est jamais émis en `Host` généré (un commentaire ou un
  champ `host` personnalisé en joker est refusé) : la génération automatique
  n’émet qu’un bloc par hôte littéral ; les clés en corbeille
  (`deletedAt` non nul) sont exclues ; aucune clé privée n’est exposée ;
- `scan <chemin>` parcourt des fichiers en lecture seule, sans ouvrir de
  coffre ni rien écrire ; il signale fichier:ligne:type avec un secret
  masqué, jamais en entier, et renvoie 0 (aucun secret détecté dans les
  fichiers analysés), 1 (trouvaille) ou 2 (erreur d’usage ou racine
  inaccessible). Pour un secret de plus de 8 caractères, seuls ses quatre
  premiers caractères et sa longueur sont affichés ; pour un secret de 8
  caractères ou moins, aucun préfixe n’est affiché, seule sa longueur (un
  préfixe de quatre caractères révélerait un secret court, par exemple un
  mot de passe d’URL de trois caractères). Un `.gitignore` n’est lu que
  s’il s’agit d’un fichier régulier de 1 Mio au plus dont le chemin
  canonique reste dans l’arbre analysé ; tout autre `.gitignore` (lien
  sortant de l’arbre, FIFO, dossier, trop gros…) est ignoré comme motif,
  jamais ouvert — un FIFO ne peut donc pas bloquer le parcours. Les
  fichiers ignorés pendant le parcours (trop volumineux > 1 Mio,
  illisibles, `.gitignore` non conforme, dossier illisible) sont comptés
  dans le bilan (« fichier(s) ignoré(s) ») et signalés comme pouvant rendre
  le résultat incomplet ; ils ne provoquent pas le code 2, réservé à l’usage
  et à la racine inaccessible, et ne modifient pas le code de sortie.
  `--import` est refusé : l’import dans le coffre est reporté ;
- `run --env` et `run --env-file` transmettent les secrets par l’environnement
  du processus enfant, jamais par sa ligne de commande. Ce n’est pas une barrière d’isolation : un
  processus du même utilisateur peut inspecter l’environnement (par exemple
  `/proc/<pid>/environ` sous Linux) et l’enfant peut les journaliser ou les
  retransmettre. L’option vise les outils locaux de courte durée ;
- les clés et buffers cryptographiques du CLI restent en `Zeroizing` ; les
  valeurs JSON déchiffrées vivent en mémoire jusqu’à la fin du processus, comme
  dans la façade FFI ;
- la CI exécute `cargo test -p coffre-core -p coffre-core-ffi -p coffre-cli`
  sur Linux, macOS et Windows. Les bindings Swift/Kotlin sont générés avec
  `uniffi-bindgen` ; leur intégration dans les extensions mobiles relève de L8.

### 2.16 Compatibilité KeePass KDBX 4

L’import et l’export KDBX 4 sont traités localement, sans requête réseau :

- lecture des KDF Argon2d, Argon2id et AES-KDF avec des bornes de mémoire,
  d’itérations et de tours ;
- vérification de la signature, du hash et du HMAC d’en-tête, puis de chaque
  bloc HMAC-SHA-256 avant déchiffrement ;
- AES-256-CBC, ChaCha20, gzip et flux protégés internes ChaCha20/Salsa20 ;
- fichiers de clé XML v1/v2, binaires et hexadécimaux lus localement ;
- groupes convertis en étiquettes, champs protégés en champs masqués, TOTP
  conservé ;
- pièces jointes et historique KDBX signalés mais pas encore importés ;
  passkeys KeePassXC non importées ;
- export KDBX avec Argon2id, ChaCha20 et un mot de passe dédié demandé à
  l’utilisateur. Le fichier produit doit être traité comme une sauvegarde
  sensible.

AES-KDF est borné à 10 millions de tours pour éviter qu’un fichier hostile ne
bloque l’application.

### 2.17 Portabilité CXF 1.0

L’import et l’export CXF sont traités localement, sans requête réseau :

- lecture des documents CXF 1.x (version majeure 1) ; les versions majeures
  inconnues sont refusées et les justificatifs de type inconnu sont signalés ;
- les mots de passe, notes, cartes et identités sont convertis dans les deux
  sens ; les champs personnalisés deviennent un justificatif `custom-fields` ;
- les passkeys sont exportées en PKCS#8 et leur clé publique COSE est recalculée
  localement à l’import par WebCrypto, sans sortir de l’appareil ;
- les passkeys dont le compteur de signature n’est pas nul sont exclues de
  l’export, conformément à CXF 1.0 ;
- les pièces jointes et l’historique ne sont pas inclus ;
- le document CXF **n’est pas chiffré** : il contient des secrets en clair. Une
  confirmation explicite est demandée avant l’export ; le fichier doit être
  transféré uniquement vers un gestionnaire de confiance puis supprimé ;
- le protocole de transport CXP et son chiffrement ne sont pas implémentés ;
- les fichiers importés sont limités à 20 Mo et 5 000 éléments.

### 2.18 Remplissage des cartes et des identités

Le remplissage étendu de l’extension applique les règles suivantes :

- la détection est locale (attributs `autocomplete`, types et libellés) ; aucun
  sélecteur propre à un site n’est embarqué ;
- le CVC et le PIN ne sont jamais renvoyés par le pont si l’utilisateur n’a pas
  coché explicitement « Inclure le CVC et le PIN » pour ce remplissage ; le
  pont natif et la passerelle de l’onglet appliquent tous deux ce filtrage ;
- sur macOS, une confirmation Touch ID est demandée avant de livrer un CVC ou
  un PIN lorsque la biométrie est configurée ; sans biométrie, l’action
  explicite de l’utilisateur reste requise ;
- une carte n’est remplie que sur une page HTTPS ; dans une iframe d’origine
  différente, seuls les prestataires de paiement connus (Stripe, Adyen, PayPal,
  etc.) sont autorisés ; l’origine de l’iframe et celle de la page sont
  affichées dans le menu ;
- l’enregistrement d’une carte ou d’une identité après soumission demande une
  confirmation dans le menu ; les valeurs restent en mémoire au plus deux
  minutes et ne sont jamais envoyées sur le réseau ;
- les résumés de recherche ne contiennent que des métadonnées non sensibles
  (quatre derniers chiffres, titulaire, e-mail) ; le numéro complet, le CVC et
  le PIN ne sont transmis qu’après le clic de remplissage.

### 2.19 Synchronisation locale directe (F2)

La synchronisation locale est réservée aux applications desktop et désactivée
par défaut :

- chaque appareil possède une identité X25519 générée localement, stockée dans
  `lan/identity.json` avec des permissions `0600` ; le carnet de pairs est dans
  `lan/peers.json` ;
- le code d’appairage contient l’adresse locale, le port, la clé publique de
  l’appareil et un secret aléatoire à usage unique. Il expire au bout de deux
  minutes et ne doit pas être conservé après l’appairage ;
- l’appairage et la synchronisation utilisent Noise
  `XX_25519_ChaChaPoly_BLAKE2s` ; chaque côté vérifie la clé statique distante
  contre le code ou le carnet de pairs avant d’échanger le moindre fichier ;
- un appareil non appairé est refusé après la poignée de main, sans recevoir de
  fichier ni d’information sur le coffre ;
- le port TCP `47823` n’est ouvert que pendant une réception explicitement
  demandée, pendant au plus deux minutes ; aucun port n’est maintenu ouvert
  entre deux synchronisations ;
- les fichiers échangés sont déjà chiffrés par le format `.coffre` ; Noise
  chiffre et authentifie **chaque trame post-handshake** (appairage,
  synchronisation, blobs), pas seulement la poignée de main. Le protocole LAN
  est en version 2 et refuse les anciennes versions ;
- pendant la fenêtre de réception, l’appareil s’annonce en mDNS sous
  `_coffre._tcp.local.` avec son identifiant et son nom ; la découverte ne
  renvoie que des adresses et des identifiants, jamais de secret ;
- aucune connexion Internet et aucun serveur ne sont utilisés ; l’adresse
  initiale vient du code d’appairage.

### 2.17 Déverrouillage FIDO2/PRF

Le déverrouillage par clé de sécurité est optionnel et désactivé tant qu’aucune
enveloppe n’est configurée.

- La cérémonie WebAuthn crée un credential résident avec `userVerification:
  'required'` et l’extension `prf` ; le champ `prf.results.first` fournit
  32 octets.
- Une KEK AES-256 est dérivée par HKDF-SHA-256 avec un sel aléatoire de
  32 octets et l’identifiant du fichier. La clé maîtresse est scellée par
  AES-256-GCM avec l’AAD `coffre:v1:prf-unlock:<idFichier>`.
- Le résultat PRF ne quitte jamais la mémoire et est effacé après dérivation.
  Aucun secret PRF, aucune clé maîtresse et aucun sel ne sont journalisés.
- L’enveloppe `prf` est révocable depuis les réglages. Elle est supprimée lors
  d’un changement de mot de passe maître ou d’une récupération, car elle est
  scellée avec l’ancienne clé.
- Le MAC global ne couvre pas l’enveloppe PRF, comme l’enveloppe de récupération.
  L’AEAD et l’identifiant de fichier empêchent sa réutilisation sur un autre
  fichier ; retirer l’enveloppe ne fait que revenir au mot de passe.
- Limites : la clé doit prendre en charge PRF ; le support des WebViews
  desktop varie ; la validation avec une YubiKey 5 réelle reste à effectuer.
  Aucun repli silencieux vers un authentificateur non PRF n’est effectué.

### 2.20 Mode voyage (F6)

Le mode voyage est local à l’appareil et n’est jamais synchronisé :

- seuls les coffres marqués « sûrs pour le voyage » restent dans le fichier
  local ; les autres coffres, leurs éléments, pièces jointes et versions sont
  retirés du fichier et des trois sauvegardes locales ;
- la suppression est signée **sans pierre tombale** : les autres appareils ne
  reçoivent pas d’ordre de suppression et peuvent restaurer les coffres ;
- l’activation et la désactivation vérifient le mot de passe maître ; la
  désactivation exige une source de synchronisation par dossier contenant les
  coffres masqués et refuse de continuer si aucun fichier distant n’est trouvé ;
- pendant le mode voyage, la synchronisation par dossier normale est bloquée
  pour ne pas écraser la copie distante complète avec le fichier local réduit ;
- les pierres tombales existantes sont conservées : elles ne contiennent aucun
  ciphertext, seulement des identifiants et des dates ;
- le mode voyage protège contre l’inspection de l’appareil, **pas contre une
  contrainte exercée sur la personne** ni contre un adversaire qui obtient le
  mot de passe maître.

### 2.21 Modèles d’éléments personnalisés (F16)

Les modèles sont des métadonnées chiffrées, séparées des éléments :

- chaque modèle possède une clé aléatoire de 32 octets, scellée par la clé
  maîtresse avec l’AAD `coffre:v1:template-key:<id>` ;
- son contenu (nom, icône, champs) est chiffré avec cette clé et l’AAD
  `coffre:v1:template-content:<id>` ;
- les modèles sont couverts par le MAC global et fusionnés par horloge ; une
  suppression crée une pierre tombale `template` ;
- la clé de récupération contient une enveloppe `templateWraps` pour chaque
  modèle ; le changement de mot de passe et la récupération ré-enveloppent les
  clés sans réécrire les contenus ;
- l’éditeur propose des champs texte, secret, URL, date et texte long ; les
  champs marqués remplissables apparaissent dans l’onglet Modèles de
  l’extension et sont remplis par rapprochement de libellé, après clic ;
- aucun modèle n’est envoyé sur le réseau en dehors du fichier `.coffre`
  synchronisé ou exporté par l’utilisateur.

### 2.22 Journal d’activité local (F11)

Le journal d’activité est chiffré et local au coffre :

- chaque événement est chiffré avec la clé maîtresse et l’AAD
  `coffre:v1:activity:<id>` ; le fichier ne contient ni domaine, ni titre
  d’élément, ni détail en clair ;
- les événements sont fusionnés entre appareils par identifiant, plafonnés à
  5 000 entrées et couverts par le MAC global ;
- le journal est ré-enveloppé lors d’un changement de mot de passe ;
- une récupération par phrase ou parts réinitialise le journal, car les
  anciens événements sont scellés par l’ancienne clé maîtresse ;
- les échecs de déverrouillage ne sont pas enregistrés : aucun secret n’est
  disponible pour chiffrer l’événement tant que le coffre est verrouillé ;
- l’export JSON est une action explicite de l’utilisateur ; le fichier produit
  est en clair et doit être protégé comme une sauvegarde sensible ;
- aucun journal n’est envoyé sur le réseau en dehors du fichier `.coffre`
  synchronisé ou exporté.

### 2.22 Noyau de l’agent SSH

Le crate `src-tauri/crates/coffre-ssh-agent` fournit l’agent `SSH_AUTH_SOCK`.
L’application desktop l’active à la demande depuis **Réglages → Sécurité** ;
aucun socket n’est créé par défaut.

- l’activation transmet la clé maîtresse par l’IPC local à Rust ; Rust ouvre
  lui-même le fichier `.coffre` et ne renvoie jamais une clé privée à la
  WebView. Les identités restent en mémoire Rust tant que l’agent tourne ;
- chaque demande de signature émet un événement d’approbation ; la modale
  affiche le commentaire, l’empreinte SHA-256 de la clé, l’algorithme, la taille,
  l’empreinte SHA-256 des données et un aperçu lorsqu’elles sont textuelles.
  Sans réponse sous 60 secondes, la signature est refusée ;
- l’agent est arrêté au verrouillage, au démontage de l’interface ou via le
  bouton **Arrêter l’agent** ; les approbations en attente reçoivent un refus ;
- si le déverrouillage par Touch ID est activé, une authentification
  biométrique réussie est exigée après le clic sur **Signer**. Une annulation
  laisse la demande ouverte ; elle expire normalement après 60 secondes ;
- une case décochée par défaut permet d’autoriser la même clé pendant
  15 secondes ; les signatures suivantes avec la même empreinte sont approuvées
  sans nouvelle modale ni Touch ID. Cette mémorisation reste en mémoire,
  n’est jamais persistée et est effacée au verrouillage ;
- Git peut signer via `ssh-keygen -Y sign` et l’agent : la clé privée reste
  dans le coffre et chaque signature passe par la même approbation. Un test
  crée un commit Git réellement signé avec l’agent ;

- le socket est créé à la demande avec des permissions `0600` dans un dossier
  `0700` ; un chemin existant qui n’est pas un socket est refusé et un ancien
  socket est supprimé avant la réécoute ;
- chaque demande de signature passe par un callback d’approbation bloquant.
  Sans décision positive, la réponse est `SSH_AGENT_FAILURE` ; aucun mode
  « tout autoriser » n’est exposé par le crate ;
- l’approbation reçoit le commentaire, l’empreinte SHA-256, l’algorithme et les
  données exactes à signer, jamais la clé privée ;
- ed25519 et RSA sont pris en charge ; les clés RSA de moins de 2048 bits, les
  clés chiffrées par phrase de passe, les clés FIDO2 `sk-ssh-*` et les
  algorithmes inconnus sont refusés ;
- la clé publique stockée dans l’élément est comparée à celle dérivée de la clé
  privée avant toute utilisation ;
- les messages sont plafonnés à 256 Kio, les données à signer sont effacées
  après la demande et aucun contenu de clé ni secret n’est journalisé ;
- le binaire `coffre-ssh-agent` exige un terminal interactif (`/dev/tty`) pour
  approuver chaque signature ; sans terminal, il refuse la demande. Le mot de
  passe du coffre est lu sans écho ou sur stdin avec `--password-stdin`, jamais
  en argument ;
- l’agent supprime son socket à l’arrêt s’il est toujours propriétaire du même
  fichier (comparaison du périphérique et de l’inode), et le prochain démarrage
  nettoie un socket orphelin ;
- au plus 16 connexions simultanées sont servies ; les suivantes sont
  fermées immédiatement ;
- limites : le socket Unix n’est pas implémenté sous Windows (named pipe à
  faire), et la mémorisation porte sur une clé pendant 15 secondes, pas sur un
  hôte.

### 2.23 Saisie automatique desktop (F9)

La saisie automatique est une action explicite depuis une connexion :

- Coffre masque sa fenêtre, attend 650 ms puis identifie la fenêtre active ;
- Rust compare l’identifiant de fenêtre et le PID avant **chaque jeton** ; si
  le focus change, la séquence est interrompue avec une erreur ;
- les jetons sont limités à 4 000 caractères, les délais à 60 secondes, et les
  jetons inconnus sont refusés ;
- les valeurs `{USERNAME}`, `{PASSWORD}` et `{TOTP}` ne sont transmises que par
  l’IPC local entre la WebView et Rust ; elles ne sont jamais journalisées ni
  écrites sur disque ;
- sur macOS, la permission **Accessibilité** est requise pour envoyer les
  événements clavier ; le message d’erreur explique comment l’accorder ;
- la fenêtre active est refusée si son nom contient « Coffre », pour éviter une
  saisie dans l’application elle-même ;
- le raccourci global `Cmd+Shift+A`/`Ctrl+Shift+A` capture la fenêtre active
  avant de ramener Coffre au premier plan, puis propose les connexions
  correspondantes ; la fenêtre cible est revérifiée au moment de la frappe ;
- la saisie automatique est journalisée dans le journal d’activité chiffré
  (type `autotype`, titre de l’élément et nom de l’application cible) ;
- Windows et Linux utilisent la même bibliothèque d’entrée, mais leurs
  permissions et leur comportement n’ont pas encore été validés.

### 2.24 Alias e-mail hors ligne (F7)

Le générateur d’alias est entièrement local :

- l’adresse de base, le mode et l’étiquette sont transformés en adresse
  « plus » ou catch-all sans requête réseau ;
- l’alias est stocké dans le champ `emailAlias` de l’élément et dans le
  contenu chiffré du coffre ;
- les préférences d’adresse de base et de mode sont mémorisées dans le
  `localStorage` de l’application ; elles ne contiennent aucun secret ;
- aucun service SimpleLogin/addy.io n’est contacté sans saisie explicite d’une
  clé API et clic sur « Générer via le service » ; les URL sont fixes
  (`app.simplelogin.io`, `app.addy.io`) ; la clé peut être chiffrée dans la
  section `aliasKeys` du coffre, une entrée par service, et est ré-enveloppée
  lors d’un changement de mot de passe ; le menu de l’extension peut générer
  un alias hors ligne et le copier dans le presse-papiers, sans requête
  réseau ;
- les entrées `aliasKeys` d’un service inconnu de cette version (nom borné
  `[a-z0-9-]{1,32}`, inscrit par une version plus récente) sont conservées
  telles quelles : ni déchiffrées, ni exposées, ni converties ; elles
  survivent aux sauvegardes, aux rotations de mot de passe et aux fusions,
  et l’ouverture le signale par un avertissement. À la fusion, l’arbitrage entre entrées
  d’un même service est identique côté TypeScript et côté cœur Rust (createdAt, puis
  horloge {rev, writer}, puis forme canonique), donc convergent entre appareils ; une
  entrée devenue illisible à la rotation de mot de passe est omise avec avertissement,
  comme pour les services connus avant cette tolérance. À l’inverse, une version
  antérieure à cette tolérance rejette tout fichier portant un service
  inconnu : ne rouvrez pas un tel fichier avec une version plus ancienne ;
- aucun alias n’est envoyé sur le réseau en dehors du fichier `.coffre`
  synchronisé ou exporté.

### 2.25 Coffre de fichiers chiffrés en flux (F8)

Les blobs sont des fichiers chiffrés séparés du `.coffre` :

- stockage dans `vault/blobs/<id>` avec un identifiant restreint
  (`[a-zA-Z0-9_-]`, 80 caractères) pour empêcher toute traversée de chemin ;
- chiffrement AES-256-GCM par blocs de 64 Kio ; nonce de 12 octets formé d’un
  préfixe aléatoire de 7 octets, d’un compteur de 4 octets et d’un drapeau de
  dernier bloc ;
- chaque bloc est authentifié avec l’en-tête du blob, son index et le drapeau
  de dernier bloc dans l’AAD ; une troncature, un réordonnancement ou une
  substitution échoue avant écriture du clair ;
- les fichiers sont écrits atomiquement (`.tmp` puis renommage) et reçoivent
  les permissions `0600` ; le dossier `blobs` est en `0700` ;
- les aperçus sont déchiffrés en mémoire et plafonnés à 16 Mio ; aucune copie
  en clair n’est créée pour un aperçu ;
- la clé de blob est stockée dans les métadonnées de la pièce jointe, elles-mêmes
  chiffrées avec la clé de l’élément ; elle n’apparaît jamais en clair dans le
  fichier `.coffre` ;
- l’ajout et le téléchargement passent par des dialogues natifs ouverts côté
  Rust ; la WebView ne fournit aucun chemin de fichier. La suppression de la
  pièce jointe retire aussi le blob, après l’écriture signée ;
- la synchronisation par dossier copie les blobs chiffrés dans
  `Coffre/<idFichier>/blobs/` et importe les blobs absents ; aucun clair n’est
  écrit ; les réglages de stockage listent les blobs et permettent de supprimer
  ceux qui ne sont référencés par aucun élément ; la synchronisation des blobs
  par le réseau local F2 transfère les blobs manquants après l’échange du
  `.coffre`, par blocs de 256 Kio et uniquement pour les identifiants
  référencés, avec un plafond de 2 Gio par transfert ; un test Rust en boucle
  locale vérifie l’échange entre deux dossiers de blobs ; un test manuel de 1 Gio vérifie le streaming en mémoire
  constante.

### Synchronisation WebDAV de l’utilisateur (S01)

La synchronisation WebDAV est **opt-in** et uniquement sur desktop. Elle est
désactivée par défaut : aucune requête n’est envoyée tant que l’utilisateur
n’a pas saisi l’URL de son propre serveur et lancé un test ou une
synchronisation explicites. **Aucun serveur Coffre n’intervient** ; le
stockage distant appartient à l’utilisateur et ne reçoit que des fichiers
`.coffre` déjà chiffrés et signés, dans un sous-dossier `Coffre/<id>/`.

- **Transport** (`src-tauri/src/webdav_sync.rs`) : `PROPFIND` (profondeur 1),
  `GET` et `PUT` conditionnel (`If-Match` sur l’ETag lu, ou
  `If-None-Match: *` à la création). Un conflit distant (412) fait échouer
  la synchronisation avec un message explicite, sans jamais écraser le
  fichier distant. Délai maximal de 15 s et réponses plafonnées (1 Mio pour
  `PROPFIND`, 100 Mio pour un fichier).
- **URL** : HTTPS obligatoire partout ; HTTP n’est accepté que pour la boucle
  locale explicite (`127.0.0.1`, `localhost`, `::1`), réservée aux tests.
  Aucun identifiant n’est accepté dans l’URL. L’authentification HTTP Basic
  n’est envoyée qu’à cette URL validée.
- **Identifiants** : URL, nom d’utilisateur et mot de passe du serveur sont
  scellés par la clé maîtresse (AES-GCM, AAD dédié
  `coffre:v1:webdav-credentials:<idFichier>`) dans le sidecar
  `webdavCredentials` du fichier, sur le même patron que `aliasKeys`. Ils
  ne sont jamais stockés en clair (ni en `localStorage`, ni dans l’URL, ni
  dans les journaux) et ne transitent côté Rust que pour la requête en
  cours. Le sidecar est couvert par le manifeste d’intégrité 3, côté TS et
  côté cœur Rust (`coffre-core`) ; il est re-scellé lors d’un changement de
  mot de passe ou de l’adoption d’une nouvelle époque de clés, et supprimé
  du fichier lors de la désactivation de la synchronisation.
- **Propagation** : comme les autres sidecars du fichier, les identifiants
  chiffrés voyagent avec le coffre vers les appareils du même fichier
  (même mot de passe maître). Désactiver la synchronisation WebDAV les
  retire de l’appareil courant ; pensez à révoquer ou faire tourner le mot
  de passe du serveur si un appareil est perdu.
- **Fusion** : inchangée (`mergeVaultFiles`). Les pièces jointes en blobs
  chiffrés séparés sont téléversées dans `Coffre/<id>/blobs/` en deux
  passages — avant le snapshot local, puis, sur les identifiants de
  l’état fusionné, avant l’écriture du manifeste fusionné (PUT
  `If-None-Match: *`, jamais réécrites ni supprimées ; téléchargement
  vers un temporaire `0600` puis publication par liaison dure exclusive,
  jamais d’écrasement local). Garantie exacte : en nominal, le manifeste
  publié ne référence que des pièces déjà présentes côté serveur. Ce
  n’est pas un invariant absolu : si un téléversement échoue pendant un
  passage, le manifeste est tout de même publié avec un avertissement
  explicite ; il existe alors une fenêtre de disponibilité pendant
  laquelle un autre appareil peut voir la référence avant la pièce, et
  les blobs manquants sont réessayés au passage suivant. Ce qui est
  toujours garanti est l’ordre nominal ci-dessus, la reprise idempotente
  au passage suivant et l’absence de toute suppression — jamais de perte
  définitive de blob par cette fenêtre. Les octets sont ceux du dossier
  applicatif des blobs, déjà chiffrés par la clé de la pièce jointe : le
  serveur ne voit que des noms de blobs aléatoires et du texte chiffré,
  comme pour les fichiers `.coffre`. Un blob référencé mais absent du
  serveur (coffre synchronisé avant cette phase) est signalé, sans
  interrompre la synchronisation. Si le `PROPFIND` listant les blobs déjà
  présents échoue, le rapport porte `listingFailed` et la synchronisation
  affiche un avertissement nommé : les PUT idempotents sont tentés sans
  cette liste, jamais en réécriture (un 404 de listing reste un ensemble
  vide légitime, sans ce signalement). Depuis la tranche 2 de S01,
  les blobs référencés uniquement par une version archivée déchiffrée
  (version perdante d'un conflit, restaurable) sont aussi téléversés et
  récupérés — si les versions archivées d'un élément ne peuvent pas être
  lues, le passage le signale nommément dans le résultat de
  synchronisation et omet ces seules références historiques, sans perdre
  les références courantes : deux appareils divergents convergent par union des blobs
  sans jamais supprimer un blob référencé d'un côté ou de l'autre, et le
  comportement du manifeste en conflit (412, jamais d'écrasement) est
  inchangé. Un disque plein — quota ou lecture seule côté serveur,
  dossier temporaire impossible côté local — est rapporté par blob
  (champ failed), le coffre local reste intact et le passage suivant,
  espace libéré, converge complètement ; pendant la panne simulée ici
  (lecture seule), le serveur refuse aussi le manifeste et le test disque
  plein n'assère pas la fenêtre de disponibilité pendant la panne —
  elle reste celle documentée en tranche 1 pour le seul échec de
  téléversement des blobs.
  Un même `blobId` présent avec des octets différents n'est ni écrasé ni
  fusionné côté synchronisation : déjà listé côté serveur, un blob n'est
  jamais réécrit (PUT `If-None-Match: *`, course = 412 compté présent),
  et un fichier local existant n'est jamais écrasé (téléchargement
  seulement si absent, publication par liaison dure exclusive). La
  divergence est détectée à l'ouverture de la pièce jointe : chaque bloc
  est authentifié AES-GCM (`decrypt_preview`/`decrypt_file` dans
  `blob_store.rs` refusent un bloc altéré), et l'aperçu
  (`VaultProvider.readAttachment`) vérifie en plus la taille exacte et,
  quand les métadonnées en portent une, l'empreinte SHA-256
  (`verifyBlobPlaintext`, même refus que `openAttachment` dans
  `vault.ts`).
  Dans les tests de cette tranche, l'ancien appareil est simulé au
  niveau transport — re-PUT verbatim du manifeste lu (GET/PUT avec ETag),
  aucun appel blob, comme le client phase 1 — et non rejoué avec un
  binaire historique réel : dans cette simulation, il ne supprime ni ne
  corrompt aucun blob, et un appareil à jour récupère ensuite les pièces
  intactes (référence absente du serveur = avertissement, sans pièce
  partielle créée). Rejouer avec un binaire historique réel reste à
  faire en recette avec le mainteneur (`docs/TACHES.md` §7). La résolution
  visuelle des conflits reste hors lot (S04).

### Synchronisation Nextcloud (S03)

Nextcloud est un fournisseur du transport WebDAV décrit ci-dessus, pas un
protocole distinct : aucun format distant nouveau, aucun client Nextcloud
parallèle, et les mêmes fichiers chiffrés, la même fusion et les mêmes
blobs que S01.

- **Point de terminaison** : l’utilisateur saisit l’adresse de son instance
  (racine du serveur ou sous-dossier d’installation, HTTPS — HTTP seulement
  en boucle locale pour les tests, aucun identifiant embarqué dans l’URL,
  ni recherche ni fragment). Coffre dérive l’URL WebDAV
  `/remote.php/dav/files/<identifiant>/` (une URL `/remote.php/dav` ou
  `/remote.php/dav/files/…` complète, ainsi que l’ancien point de
  terminaison `/remote.php/webdav`, sont conservées) et y écrit le même
  sous-dossier `Coffre/<idFichier>/` que le WebDAV générique.
- **Mot de passe d’application** : créé par l’utilisateur dans les réglages
  de sécurité de son Nextcloud, c’est le seul secret spécifique au
  fournisseur. Il est stocké exactement comme les identifiants WebDAV
  génériques : scellé par la clé maîtresse (AES-GCM, AAD dédié) dans le
  sidecar `webdavCredentials` du fichier, couvert par le manifeste
  d’intégrité 3, re-scellé au changement de mot de passe et supprimé à la
  désactivation. Il n’apparaît jamais en clair, ni dans l’URL, ni dans le
  stockage local (la configuration locale ne porte que l’emplacement et,
  sans secret, le marqueur provider nextcloud), ni dans les journaux ;
  côté Rust, il ne sert qu’à l’en-tête `Authorization: Basic` de la requête
  en cours vers l’URL dérivée et validée. Le révoquer ou le tourner côté
  Nextcloud coupe l’accès du serveur sans toucher au coffre.
- **Provisionnement et erreurs** : avant tout PUT de manifeste, la
  commande `webdav_prepare` crée `Coffre/` puis `Coffre/<idFichier>/` par
  MKCOL séquentiel (405 = déjà présent, succès ; le parent doit exister
  pour l’enfant sur les serveurs stricts). URL injoignable, authentification
  refusée (401/403) et dossier non créable (409/507) sont affichés par des
  messages nommés côté interface (`describeNextcloudError`), construits
  sans aucune valeur saisie, donc sans secret ; un message inconnu du
  transport retombe sur un libellé générique plutôt que d’être repris tel
  quel.
- **Sur le serveur Nextcloud** : dans l’espace fichiers du compte, le
  dossier `Coffre/<idFichier>/` (et son sous-dossier `blobs/`) ne contient
  que des fichiers `.coffre` déjà chiffrés et signés par appareil et des
  blobs chiffrés. Le serveur voit les noms de fichiers d’appareil et de
  blobs aléatoires, l’identifiant de coffre dans le chemin, et les
  métadonnées WebDAV habituelles (dates, tailles, ETags) — jamais de
  contenu en clair.
- **Activation** : désactivée par défaut, comme le WebDAV générique ;
  aucun appel réseau tant que l’utilisateur n’a pas lancé un test,
  l’activation ou une synchronisation explicites. Un seul transport
  WebDAV à la fois par coffre : passer du WebDAV générique à Nextcloud
  (ou l’inverse) demande une désactivation préalable, qui retire le
  sidecar d’identifiants de l’appareil courant.
- **Limite de vérification** : ce lot est prouvé contre le harnais WsgiDAV
  local en boucle locale, à l’arborescence simulée
  `/remote.php/dav/files/<identifiant>/` (provisionnement, échange entre
  deux appareils simulés, provisionnement refusé nommé). Aucune instance
  Nextcloud réelle n’a été testée ici ; la recette sur une vraie instance
  (mot de passe d’application réel, certificat, sous-dossier d’installation)
  reste au mainteneur (`docs/TACHES.md` §7).

### 2.21 Réseaux Wi-Fi

Les identifiants Wi-Fi sont chiffrés avec le contenu de l’élément, comme les
autres types :

- le SSID, le mot de passe, la sécurité et l’indicateur de réseau masqué sont
  stockés dans le contenu chiffré de l’élément, jamais dans les métadonnées du
  fichier ;
- le QR code `WIFI:` n’est généré qu’après une action explicite, localement,
  sous forme de data URL SVG ; il n’est ni écrit sur disque ni envoyé sur le
  réseau ;
- le QR code et le mot de passe affiché contiennent le secret en clair : ne pas
  les photographier ni les partager dans un environnement observé ;
- les exports CSV de connexions n’incluent pas les réseaux Wi-Fi ; le format
  « Coffre complet » reste un export chiffré par le fichier `.coffre`.

### 2.22 Identifiants d’API

Les identifiants d’API suivent le même chiffrement que les autres éléments :

- l’identifiant de clé, le secret, l’environnement et le point de terminaison
  sont stockés dans le contenu chiffré ; les métadonnées du fichier ne les
  exposent pas ;
- le secret est masqué par défaut dans la fiche et n’est révélé ou copié que
  sur action explicite ;
- les exports CSV de connexions ne contiennent pas ces secrets ; le format
  « Coffre complet » reste un export chiffré du fichier `.coffre`.

### 2.23 Licences logicielles

Les clés de licence sont chiffrées avec le contenu de l’élément :

- la clé, le titulaire, la version, le site web et la date d’achat restent dans
  le contenu chiffré ; les métadonnées du fichier ne les exposent pas ;
- la clé est masquée par défaut et n’est révélée ou copiée que sur action
  explicite ;
- les exports CSV de connexions ne contiennent pas ces clés ; le format
  « Coffre complet » reste un export chiffré du fichier `.coffre`.

### 2.24 Documents

Les documents administratifs sont des éléments chiffrés dont la pièce jointe
principale est une pièce jointe Coffre :

- le type, l’émetteur, le numéro et la date d’émission sont chiffrés avec le
  contenu de l’élément ;
- la pièce jointe principale est chiffrée séparément, avec sa propre clé
  protégée par le contenu de l’élément ; elle n’est jamais envoyée sur le
  réseau par Coffre ;
- la fiche affiche le nom de la première pièce jointe ; les pièces jointes
  restent soumises aux mêmes limites de taille et de type que les autres
  éléments ;
- les exports CSV de connexions n’incluent pas les documents ; le format
  « Coffre complet » reste un export chiffré du fichier `.coffre`.

### 2.25 Règles de mot de passe par site

Le générateur peut appliquer les contraintes d’un site :

- le dataset Apple « Password Manager Resources » est embarqué dans
  l’application (`src/assets/password-rules.json`) ; aucune requête réseau n’est
  faite pour récupérer ou mettre à jour les règles ;
- les règles sont appliquées localement au moment de la génération ; le mot de
  passe généré n’est jamais envoyé sur le réseau ;
- le parseur accepte les classes de caractères contenant des virgules, des
  espaces ou des points-virgules ; les règles inconnues ou invalides sont
  ignorées et le générateur revient à ses options normales ;
- le dataset est distribué sous licence MIT par Apple et son attribution figure
  dans `NOTICE`.

### 2.26 Socle de partage et accès d’urgence (L10)

Les modules `src/lib/sharing.ts` et `src/lib/sharingVault.ts` portent le
partage de coffres et l’accès d’urgence. L’identité est persistée dans le champ
`sharing` du fichier `.coffre` ; l’interface est intégrée aux réglages.

- chaque identité contient une paire X25519 pour HPKE et une paire Ed25519 pour
  signer les rôles ; les clés publiques et l’empreinte sont en clair, les clés
  privées sont scellées par la clé maîtresse avec une AAD liée au fichier et aux
  deux clés publiques ;
- le ciphertext des clés privées est couvert par le MAC global v4 ; une clé
  publique modifiée fait échouer l’ouverture AEAD, et déplacer l’enveloppe vers
  un autre fichier échoue également ;
- l’identité est ré-enveloppée lors d’un changement de mot de passe et supprimée
  lors d’une récupération, car elle est scellée par l’ancienne clé maîtresse ;
  la fusion de synchronisation conserve l’identité locale si elle existe ;
- l’identité peut être créée depuis **Réglages → Sécurité → Identité de
  partage**. L’export affiché ne contient que les clés publiques et l’empreinte ;
- un paquet de partage contient la clé du coffre enveloppée pour chaque membre,
  les rôles signés et les identités publiques. Il ne contient aucune clé privée
  ni contenu déchiffré ; son import vérifie la signature du rôle et l’identité
  du destinataire avant d’ouvrir la clé. Le paquet révèle l’identifiant du
  coffre et la liste des membres : le transmettre par un canal de confiance ;
- les identités publiques et les paquets importés sont validés (forme,
  empreinte recalculée, cohérence des rôles et signatures) avant utilisation ;
- les paquets peuvent être générés et importés depuis **Réglages → Sécurité**.
  L’import ajoute un coffre local avec la clé partagée, son nom chiffré et son
  rôle. Le paquet complet contient en plus les enregistrements déjà chiffrés
  (éléments, pièces jointes, versions). L’import fusionne par identifiant et
  date de mise à jour, avec un plafond de 20 000 éléments. Les pierres tombales
  des éléments supprimés sont incluses et appliquées si elles sont plus
  récentes. Le paquet peut être copié ou téléchargé comme fichier
  `.coffre-shared.json`, puis importé par le membre ;
- synchronisation par dossier : chaque membre écrit
  `shared-<coffre>-<empreinte>.coffre-shared.json`, un bundle signé par son
  identité Ed25519. Le paquet de partage est conservé chiffré dans les
  métadonnées du coffre. À l’import, l’application vérifie la signature, que
  l’expéditeur appartient au paquet local et qu’il a le rôle `write` (ou
  administrateur). Si la clé du coffre change, elle vérifie que le paquet
  provient du même administrateur, ré-enveloppe les clés d’éléments locales et
  ré-scellle les métadonnées avec la nouvelle clé avant de fusionner. Un bundle
  non signé, altéré, d’un expéditeur inconnu, en lecture ou d’un autre
  administrateur est ignoré ;
- les mutations d’éléments vérifient le rôle local : un coffre `read` refuse
  création, modification, déplacement, corbeille, pièces jointes et suppression.
  Cette restriction est appliquée par l’application ; un membre qui modifie son
  client et possède la clé partagée peut toujours écrire. Les rôles ne sont donc
  pas une barrière cryptographique contre un membre malveillant ;
- la révocation d’un membre exige le rôle administrateur, génère une nouvelle
  clé de coffre, ré-enveloppe les clés d’éléments et les métadonnées, puis
  produit un nouveau paquet pour les membres restants. La révocation est
  **forward-only** : l’ancien membre conserve l’ancienne clé pour les contenus
  déjà reçus, mais ne peut plus lire les nouvelles écritures ;
- l’accès d’urgence enveloppe la **clé maîtresse** avec HPKE pour l’identité
  publique d’un contact. L’enveloppe et l’identité publique complète sont
  couvertes par le manifeste 3 du MAC. L’empreinte est vérifiée contre les deux
  clés avant tout reseal ; une identité incohérente bloque le changement de mot
  de passe et est retirée lors d’une récupération. L’enveloppe est
  ré-enveloppée au changement de mot de passe et après une récupération, car la
  clé maîtresse change ;
- le contact doit posséder le fichier `.coffre` et sa clé privée d’identité pour
  ouvrir l’enveloppe. Sans serveur, aucun délai ne peut être imposé : l’accès
  immédiat est immédiat ;
- le mode Shamir partage la clé maîtresse en `n` parts avec un seuil `k`
  (2/3 par défaut) ; chaque part est enveloppée pour un contact distinct,
  des empreintes dupliquées étant refusées nommément avant tout
  enveloppement (une même identité ne doit pas ouvrir deux parts). Il
  faut au moins `k` identités de contact pour reconstituer la clé. Les parts
  sont ré-générées lors d’un changement de mot de passe ou d’une récupération ;
- les préréglages familiaux guidés (S10) réutilisent ces modes existants
  pour le coffre **personnel** de l’enfant, configurés sur son appareil
  dans Réglages → Accès d’urgence : « Un parent » enveloppe immédiatement
  la clé maîtresse pour l’identité publique d’un parent ; « Deux parents »
  partage la clé en Shamir avec un seuil de 2 sur exactement deux
  identités parentales distinctes — deux identités parentales distinctes
  sont requises. Les identités acceptées sont l’identité publique JSON
  existante (les trois champs publics exacts seulement, tout champ
  supplémentaire — notamment un champ secret — est refusé) ou le payload
  QR S08 (`coffre-invite-id:v1:…`, relu par le même parseur : empreinte
  recalculée depuis les deux clés publiques, champ secret et version
  inconnue refusés, confrontation hors bande rappelée dans l’interface),
  collée ou saisie depuis l’appareil du parent (aucune caméra dans ce
  parcours ; la caméra reste celle de l’ajout de membre S08) ; elles sont
  converties en JSON puis enveloppées par les fonctions existantes, sans
  nouveau mode d’enveloppe. Garde technique : préréglages familiaux
  réservés au coffre personnel (garde technique), coffre familial sans
  enveloppe via ces préréglages en v1 — dans un fichier ouvert sans aucun
  coffre personnel (tous ses coffres portent un administrateur épinglé de
  partage, signal `adminFingerprint` des métadonnées du coffre), les
  préréglages sont masqués dans l’interface et refusés nommément par le
  provider, le mode libre préexistant restant inchangé. Le coffre
  familial lui-même n’a donc pas d’enveloppe d’urgence propre en v1 :
  l’administrateur épinglé en est le recours, et la perte de son identité
  se traite par recréation de l’identité puis ré-émission des paquets ;
  aucun délai n’est promis, comme pour tout accès immédiat sans serveur ;
- les enveloppes utilisent HPKE base mode avec X25519, HKDF-SHA-256 et
  AES-256-GCM ; l’information `info` lie le chiffré au coffre et au membre, ou
  au contact d’urgence ;
- les rôles `read`/`write` sont signés par Ed25519 sur une chaîne canonique
  incluant le coffre, le membre, le rôle, la date et l’émetteur ;
- les liens familiaux (S06, tranche 1) sont une convention déclarative dans
  les mêmes métadonnées chiffrées du coffre (`familyLinks` : empreinte du
  parent administrateur épinglé, empreinte de l’enfant, catégorie manuelle
  enfant/adolescent/adulte, date de déclaration). Dans le client honnête,
  leur création est réservée à l’administrateur épinglé : l’interface et le
  provider vérifient l’identité locale épinglée, et la couche de déclaration
  revérifie l’administrateur épinglé, l’appartenance au coffre et la
  correspondance catégorie/rôle signé (enfant ⇒ `read`, adolescent/adulte
  ⇒ `write`), sinon rejet sans écriture. Cette réserve ne vaut que pour le
  client honnête : les métadonnées sont scellées sous la clé du coffre,
  donc un membre `write` doté d’un client modifié peut forger ou resceller
  des liens ; l’impact reste l’affichage (badge « Famille »), jamais les
  permissions, seul le rôle `read`/`write` signé du paquet étant opérant
  (prouvé en test). Ni date de naissance, ni transition automatique, ni
  droit supplémentaire. Le client actuel préserve les champs inconnus des
  métadonnées à chaque réécriture (ils survivent notamment à la rotation de
  clé, prouvé en test) et filtre les liens aux membres actuels dont le
  parent est l’administrateur épinglé sur ces chemins : lecture
  (`readVaultSharing`), rescèlement par `sealVaultSharing` (liste des
  membres, déclaration de liens, adoption de métadonnées y compris après
  rotation de clé) et renommage (`renameVault` rescelle filtré). La rotation
  de clé seule recopie les métadonnées verbatim sous la nouvelle clé :
  un lien fantôme y survit physiquement mais reste filtré à la lecture et
  aux rescèlements suivants. Un ancien client peut encore perdre ces liens
  en réécrivant les métadonnées, sans autre effet que la perte de badges
  déclaratifs. Un bundle complet peut porter les liens présents dans les
  métadonnées déjà chiffrées de l’expéditeur (parent égal à
  l’administrateur du paquet, enfant membre du paquet, puis refiltrés au
  rescèlement) : la signature du bundle ne prouve pas davantage que
  l’administrateur a rédigé ces liens, seulement qui a émis le bundle. À
  l’adoption, une liste expéditeur présente mais vide efface les liens
  locaux, tandis que des métadonnées expéditeur sans champ `familyLinks`
  (ancien client) conservent les liens locaux ; format du fichier toujours
  v4, paquet et bundle toujours v1, aucun nouvel appel réseau ;
- les rôles familiaux (S07) sont choisis à la génération du paquet
  (lecture seule par défaut, écriture possible) : un nouveau membre reçoit
  le rôle signé choisi, un membre déjà connu garde son rôle signé existant
  lors d’une régénération. La promotion en adolescent, la rétrogradation en
  enfant et la déclaration en adulte sont réservées à l’administrateur
  épinglé et produisent un nouveau paquet complet signé (même clé de
  coffre, rôle signé réémis pour le membre visé, catégorie mise à jour dans
  familyLinks) ; à l’adoption, un paquet d’un autre administrateur reste
  refusé (épinglage AUD-13, issuedBy et signature Ed25519 vérifiés contre
  l’administrateur du paquet). Le partage ponctuel d’élément
  (.coffre-share) est refusé applicativement quand la session du coffre
  partagé est en lecture seule et reste possible en écriture (adolescent) :
  refus du client honnête, pas une barrière cryptographique, comme les
  autres refus d'écriture d'un membre en lecture seule ;
- les invitations familiales (S08) : le QR code affiché dans Réglages →
  Sécurité encode uniquement l’identité **publique** de partage
  (`coffre-invite-id:v1:` suivi des clés publiques et de l’empreinte en
  base64url) — une identité publique n’est pas un secret, mais
  l’empreinte reste à confronter hors bande : un payload scanné sur un
  autre appareil ne prouve pas que cet appareil est celui de l’enfant.
  À la lecture (caméra locale via le décodeur jsQR existant, ou saisie),
  l’empreinte est recalculée depuis les deux clés publiques et l’égalité
  est exigée ; payload malformé, de version inconnue ou portant un champ
  secret (clés privées) est refusé avant tout remplissage de l’ajout de
  membre. Le fichier `.coffre-invite` transmis par le parent est le
  paquet v1 (ou le bundle complet) existant sous un autre suffixe,
  relu par le même parseur à l’import ; aucun nouveau format, aucun
  nouveau parseur de secrets, aucun appel réseau ajouté ; le « lien »
  d’invitation est écarté ;
- le retrait familial guidé (S09) : dans Réglages → Sécurité → Liens
  familiaux, l’administrateur épinglé seul choisit entre « appareil
  perdu » (révocation de l’ancienne identité + rotation systématique de
  la clé du coffre familial (arbitrage Q5), puis ré-invitation de la
  nouvelle identité par les flux QR/fichier existants (S08)) et
  « retirer un membre » (même révocation et rotation, sans
  ré-invitation) ; les deux guidages affichent les cinq limites
  ci-dessous avant une confirmation explicite (case à cocher), puis
  régénèrent le paquet complet signé (bundle) pour les membres restants
  et retirent le lien familial du membre révoqué. Comme pour toute
  révocation (voir ci-dessus) : (1) les contenus déjà reçus restent
  lisibles par l’ancien membre avec l’ancienne clé — la rotation ne
  protège que les écritures futures, comportement assumé et prouvé en
  test, pas un bug ; (2) ce qui a été lu, copié ou exporté en clair ne
  revient pas ; (3) les bundles déjà déposés dans le dossier de sync
  restent importables par les membres restants tant qu’ils y sont ;
  (4) les métadonnées familiales déjà lues restent connues de l’ancien
  membre ; (5) son identité de partage continue d’ouvrir son fichier
  personnel, seule la clé du coffre familial a changé — en cas de
  compromission, considérer les secrets familiaux déjà lus comme
  exposés. Un bundle tourné par un autre administrateur reste refusé à
  l’adoption (épinglage ci-dessus) ;
- les bundles de synchronisation sont signés par Ed25519 sur une sérialisation
  JSON canonique (paquet, métadonnées chiffrées, éléments, pièces jointes,
  versions, pierres tombales et date d’export). La signature ne remplace pas le
  chiffrement : la clé du coffre reste nécessaire pour lire le contenu ;
- les empreintes sont des SHA-256 des clés publiques, affichées avec le préfixe
  `SHA256:` ;
- une clé de coffre partagé peut être enveloppée pour plusieurs membres ;
  la révocation prépare une nouvelle clé et de nouvelles enveloppes pour les
  membres restants, sans réutiliser l’ancienne ;
- aucune requête réseau n’est effectuée ;
- limites : la distribution initiale des identités et des paquets reste
  manuelle ; la synchronisation par dossier est un échange de fichiers, sans
  service temps réel ni fusion des pièces jointes binaires. Les rôles restent
  appliqués par l’application : un membre `write` qui modifie son client peut
  forger des contenus avec la clé partagée. Après une révocation, le paquet
  signé par le même administrateur peut être adopté automatiquement : les
  clés d’éléments locales sont ré-enveloppées avec la nouvelle clé, les
  métadonnées et l’enveloppe de récupération sont ré-scellées, puis le contenu
  du bundle est fusionné. L’adoption est refusée si l’administrateur diffère ou
  si la clé de récupération locale est indisponible ; un import manuel du
  bundle complet reste alors possible.

### 2.27 Chaîne d’approvisionnement

- la toolchain Rust est épinglée dans `rust-toolchain.toml` (1.99.1) et Bun
  dans les workflows (1.4.3) ;
- la CI compare deux builds Web et extension avec `SOURCE_DATE_EPOCH=0` ; une
  différence fait échouer le job ;
- des SBOM CycloneDX sont générés pour chaque crate Rust et pour le projet
  npm, conservés comme artefact de CI et joints aux releases macOS avec un
  fichier `SHA256SUMS`. Ils ne sont pas encore signés séparément ;
- `cargo deny` vérifie les licences autorisées, les avis RUSTSEC et les sources
  (crates.io uniquement). Les avis temporairement ignorés sont documentés dans
  `src-tauri/deny.toml` : des crates transitoires non maintenues de la chaîne
  Tauri. L’avis `RUSTSEC-2023-0071` a été retiré après la migration de l’agent
  SSH vers `rsa` 0.10 et `ssh-key` 0.7.0-rc.12 (pré-version, en attendant une
  version stable) ;
- deux cibles de fuzzing (`vault_parse`, `merge`) sont exécutées chaque
  semaine en CI sur Rust nightly ; le corpus et les artefacts restent hors du
  dépôt ;
- les builds Web, extension et le bundle macOS sont comparés deux fois ; pour
  le desktop, la caisse applicative est recompilée entre les deux bundles et
  la signature ad hoc est incluse dans la comparaison. L’audit externe reste à
  intégrer.

### 2.28 Divulgation responsable

Le canal de signalement est public dans
`public/.well-known/security.txt` :

- **Contact** : avis de sécurité privés GitHub
  (`https://github.com/1wxxhktop/coffre/security/advisories/new`) ;
- **Policy** : ce document ; page publique dédiée :
  [POLITIQUE-SECURITE.md](POLITIQUE-SECURITE.md) ;
- **Preferred-Languages** : français, anglais ;
- **Expires** : 9 novembre 2027.

Le projet ne propose pas encore de prime financière. Les signalements doivent
inclure la version, la plateforme, les étapes de reproduction et une preuve de
concept minimale, sans secret réel ni donnée personnelle. Les échanges restent
privés jusqu’à la publication d’un correctif. Le fichier est validé par
`bun run lint` (contact, politique, langues et date d’expiration).

### 2.29 Sauvegardes planifiées

Sur desktop, un planificateur local copie le fichier `.coffre` **déjà chiffré**
dans un dossier choisi par l’utilisateur. Aucun déchiffrement n’est nécessaire :
la sauvegarde reste protégée par le mot de passe maître et peut être écrite
pendant que le coffre est verrouillé.

- La source est lue en octets par une commande Rust dédiée
  (`backup_copy_current`) ; le contenu du coffre ne transite pas par la WebView.
- Les noms acceptés sont strictement `coffre-daily-…`, `coffre-weekly-…` ou
  `coffre-monthly-…` avec une date valide. Les séparateurs de chemin, `..`, les
  octets nuls et les liens symboliques sont refusés. La liste ne remonte que
  les fichiers réguliers correspondant à ce motif.
- Le dossier révèle le nombre, la taille et les dates des sauvegardes, jamais
  leur contenu : le fichier copié reste le `.coffre` chiffré.
- Chaque copie est écrite dans un fichier temporaire `.nom.tmp`, synchronisée
  sur disque (`fsync`), puis renommée atomiquement. Les permissions sont
  `0600` sur Unix et la taille est plafonnée à 100 Mo. Le SHA-256 de la copie
  est comparé à celui de la source ; une différence supprime la copie et
  remonte `copy-verification-failed`.
- Quand le coffre est déverrouillé, le planificateur relit immédiatement la
  copie et vérifie son MAC global avec la clé de session. Verrouillé, ce
  contrôle n’est pas possible sans la clé : le SHA-256 garantit alors une copie
  identique octet pour octet, et « Tester la restauration » effectue le
  contrôle MAC ainsi qu’une comparaison du nombre d’éléments dès que
  l’utilisateur fournit le mot de passe ou dispose de la session ouverte.
- La rétention supprime uniquement les noms correspondant au motif, en gardant
  les N plus récents de chaque catégorie (7 / 4 / 12 par défaut, réglable).
- Le mode voyage suspend le planificateur : un coffre réduit ne doit pas
  remplacer une sauvegarde complète dans la rétention. Le planificateur ne
  tourne que pendant l’exécution de l’application ; aucun service système n’est
  installé.
- Sur le Web, aucune écriture en arrière-plan n’est possible : le même réglage
  affiche un rappel d’export manuel et l’export réussi met à jour la date de
  dernière sauvegarde.
- Les préférences ne contiennent que le dossier cible, la fréquence, les
  compteurs de rétention, des dates et un code d’erreur stable. Aucun chemin
  d’erreur système, aucun secret et aucun contenu de coffre n’est enregistré
  dans `localStorage` ni dans le journal d’activité. Aucune requête réseau n’est
  effectuée.

### 2.30 Remplissage Android (Autofill Framework)

Le service `CoffreAutofillService` expose les connexions du coffre aux
formulaires web d’Android, via l’`AutofillService` système (Android 8+).

- **Cache en mémoire seulement.** La WebView publie les connexions utilisables
  dans un `static` Rust (`android_autofill.rs`), lu par le service via JNI.
  Aucun fichier, aucune préférence et aucune trace ne contient les mots de
  passe. Le cache est vidé au verrouillage, à la désactivation du réglage et à
  la mort du processus.
- **Publication conditionnelle.** Le pont React ne publie que si le réglage
  `androidAutofill` est actif et que l’état du coffre est `unlocked`. Un
  changement d’élément remplace le cache ; un verrouillage le supprime.
- **Expiration native.** La durée de validité est fixée par le délai de
  verrouillage automatique (plafonnée à 24 h ; aucune expiration si le délai
  est désactivé) et vérifiée dans Rust, pas dans la WebView : les minuteurs
  ralentis en arrière-plan ne prolongent pas le cache. L’activité récente le
  rafraîchit ; le passage en arrière-plan le prolonge une dernière fois.
- **Correspondance de domaine.** Le service ne fournit à Rust qu’un service
  (`ViewNode.webDomain`, ou `schéma://domaine` quand Android 9+ expose
  `webScheme`) ; Rust applique `login_allows_host` (hôte exact, tolérance
  `www.`, pas de sous-domaine tiers, HTTPS non dégradé en HTTP). Un domaine
  vide ou une application native sans domaine ne reçoit aucune proposition. Le
  service ne renvoie jamais la liste complète des connexions.
- **Pas de capture.** `onSaveRequest` ne fait rien : Coffre ne propose jamais
  d’enregistrer un mot de passe saisi dans une autre application.
- **Mémoire.** Les chaînes du cache Rust sont effacées par `zeroize` lorsqu’il
  est remplacé ou vidé ; le nombre d’entrées, la taille des champs et le nombre
  d’URL sont plafonnés. Les copies Java/Kotlin nécessaires au `Dataset` restent
  soumises au ramasse-miettes d’Android, comme pour tout service de
  remplissage.
- **Surface Tauri.** Cinq commandes dédiées (`android_autofill_publish`,
  `android_autofill_touch`, `android_autofill_clear`,
  `android_autofill_status`, `android_autofill_open_settings`) sont autorisées
  à la fenêtre ; aucune n’accepte d’URL, de chemin ou de nom de package. Le
  service est protégé par `BIND_AUTOFILL_SERVICE` ; seul le système Android
  peut le lier.
- **Hameçonnage par domaine déclaré.** Android ne vérifie pas le domaine
  qu’une WebView déclare : une application malveillante peut présenter un
  formulaire en prétendant être `example.com` et recevoir le mot de passe si
  l’utilisateur choisit la proposition. C’est une limite du modèle Autofill,
  identique chez les autres gestionnaires ; l’utilisateur doit vérifier
  l’application. Une vérification par Digital Asset Links pourra réduire ce
  risque pour les applications natives.
- **Schéma et port.** Android 9+ fournit le schéma de la page : Coffre refuse
  alors un élément HTTPS sur une page HTTP, comme l’extension. Sur Android 8,
  seul le domaine est fourni et Coffre suppose HTTPS. Le port n’est jamais
  transmis : deux services sur le même hôte ne peuvent pas être distingués.
- **Limites.** Un processus tué perd le cache ; les applications natives sans
  domaine web, les codes TOTP et l’enregistrement ne sont pas couverts. Sur un
  build debug, le service porte le package `…debug` et doit être sélectionné
  séparément du build signé.

### 2.31 Protection contre les captures d’écran (Android)

`MainActivity` ajoute `WindowManager.LayoutParams.FLAG_SECURE` à la fenêtre.
Android bloque alors les captures d’écran et les enregistrements de cette
fenêtre, et masque son contenu dans l’aperçu des applications récentes.

- **Actif par défaut.** Un gestionnaire de mots de passe ne doit pas laisser
  capturer son écran sans choix explicite.
- Le choix est mémorisé dans les préférences natives (`secure_screen`) et
  appliqué dès la création de l’activité et réappliqué à chaque reprise.
  Il survit donc à un redémarrage, même si la WebView n’est pas encore prête.
- Le réglage est exposé dans **Réglages → Sécurité → Captures d’écran** et par
  deux commandes Tauri (`android_secure_screen_set`,
  `android_secure_screen_enabled`). Aucune donnée du coffre ne transite par ces
  commandes : seulement un booléen.
- **Limites.** `FLAG_SECURE` ne protège pas contre un appareil rooté, un outil
  de capture privilégié ou une caméra externe. Il empêche aussi la projection
  et le partage d’écran de Coffre ; l’utilisateur peut le désactiver
  temporairement s’il en a besoin.
- Le drapeau ne modifie ni le chiffrement, ni le stockage, ni les requêtes
  réseau.

### 2.32 Passkeys Android (Credential Manager)

Le fournisseur `CoffreCredentialProviderService` (Android 14+) signe les
passkeys déjà présentes dans le coffre. Cette version ne crée pas de passkey
depuis Android.

- **Cache mémoire seulement.** La WebView publie les passkeys actives dans un
  cache Rust (`android_passkeys.rs`) quand le réglage est actif et le coffre
  déverrouillé. Les clés privées ne sortent jamais de Rust : Kotlin ne reçoit
  que les métadonnées de sélection, puis une assertion signée. Les entrées sont
  effacées par `zeroize` au remplacement, au verrouillage et à la fermeture.
- **Signature.** L’activité `PasskeyCredentialActivity` vérifie l’origine avec
  la liste publique des navigateurs privilégiés de Google
  (`assets/privileged-apps.json`), demande une authentification système
  (`BiometricPrompt`, biométrie ou verrouillage de l’appareil), puis signe le
  `clientDataHash` fourni par Android. Le drapeau UV est positionné ; le
  `clientDataJSON` renvoyé est un espace réservé, comme le recommande Android
  pour les appels de navigateurs privilégiés.
- **Origine et RP ID.** Seuls les navigateurs de la liste de confiance peuvent
  présenter une origine. Les applications natives sans Digital Asset Links ne
  sont pas prises en charge. Le RP ID de la passkey doit correspondre à la
  demande ; la validation d’origine de l’extension n’est pas réutilisée car
  Android autorise les Related Origin Requests.
- **Pas de création, pas de capture.** Le fournisseur ne propose aucune entrée
  de création : une passkey ne peut pas être créée puis perdue si la WebView
  n’est pas disponible. Aucun mot de passe n’est enregistré.
- **Durée de vie.** Le cache expire avec le verrouillage automatique
  (plafonné à 24 h ; aucune expiration si l’auto-lock est désactivé) et est
  vidé au verrouillage ou à la désactivation du réglage. Un coffre verrouillé
  ne propose rien.
- **Limites connues.** Le compteur de signature n’est pas incrémenté après une
  assertion (la valeur stockée, typiquement 0, est renvoyée telle quelle) : la
  détection de clonage par compteur WebAuthn est donc inopérante. La liste des
  passkeys d’un domaine est énumérée avant l’authentification système (l’origine
  n’est vérifiée qu’au moment de signer) : une application appelante peut sonder
  l’existence d’une passkey Coffre pour un domaine donné. Le zeroize ne couvre
  que la copie Rust du cache (remplacement/verrouillage) : la fermeture du
  processus ne vide pas les statics, et les copies côté JavaScript (heap de la
  WebView) ne sont pas effaçables par zeroize.
- **Surface Tauri.** Quatre commandes (`android_passkeys_publish`,
  `android_passkeys_touch`, `android_passkeys_clear`,
  `android_passkeys_open_settings`) sont autorisées à la fenêtre ; aucune
  n’accepte d’URL, de chemin ou de nom de package.
- **Limites.** La liste de navigateurs est une copie locale à mettre à jour
  lors des changements de signature ; un navigateur absent de la liste est
  refusé. Le fournisseur doit être sélectionné par l’utilisateur et le coffre
  laissé déverrouillé en arrière-plan. Un appareil rooté ou un outil
  privilégié peut contourner les protections du système.

### 2.33 Mini-fenêtre d’accès rapide (U23, desktop)

Le raccourci global de recherche rapide (macOS ⌘⇧Espace, ailleurs
Ctrl+Shift+Espace) ouvre par défaut une seconde fenêtre Tauri « quick »,
créée à la demande par Rust. Le réglage « Recherche rapide » des réglages
existants (énumération non secrète `mini` / `classic`) conserve l’ancien
comportement en option : fenêtre principale au premier plan, recherche
focalisée.

- **Isolation.** La mini-fenêtre est une surface non digne de confiance :
  elle ne détient ni session déverrouillée, ni copie du coffre, ni secret.
  Sa capacité dédiée (`src-tauri/capabilities/quick.json`, vérifiée par
  `scripts/check-tauri-commands.mjs`) se limite aux événements du pont et
  au masquage/à la fermeture de sa propre fenêtre ; elle refuse coffre,
  presse-papiers, trousseau, biométrie, pont natif et mises à jour. La
  fenêtre principale demeure le seul détenteur des secrets.
- **Pont ciblé, zéro secret.** Recherche, copie, déverrouillage par mot de
  passe maître et biométrie sont délégués à la fenêtre principale par
  événements adressés à une seule fenêtre (`coffre:quick-*`). La
  mini-fenêtre ne reçoit que des métadonnées affichées (titre, type,
  identifiant, adresse — la même règle que l’index de la palette) et un
  libellé de copie ; elle ne renvoie qu’une requête tapée, un identifiant
  d’élément avec la nature du champ, ou le mot de passe maître une seule
  fois pour le déverrouillage sur place (effacé dès l’envoi, jamais
  journalisé ni renvoyé). La copie passe par le circuit existant de la
  fenêtre principale, effacement différé réglable compris.
- **Verrouillage conjoint.** Tout verrouillage de la session purge et
  masque la mini-fenêtre (numéro d’époque de session : les réponses d’une
  époque révolue sont rejetées). La perte de focus de la mini-fenêtre la
  masque et l’efface ; elle ne verrouille le coffre que si le réglage
  « verrouiller à la perte de focus » est actif.
- **Première ouverture et purge avant masquage.** À la première
  création, la fenêtre n'est affichée qu'après la préparation de
  l'interface (elle la notifie au montage et demande l'état courant
  `locked`/époque au pont) ; un repli borné affiche quand même au bout
  du délai si la préparation tarde. Échap purge mot de passe saisi,
  requête et métadonnées affichées avant le masquage côté interface ;
  sur une demande de fermeture interceptée ou une perte de focus, Rust
  émet la purge avant de masquer — résidu : aucun acquittement
  synchrone n'est possible, la WebView masquée purge à réception et la
  réinitialisation à la réouverture sert de filet. Ouvrir la
  mini-fenêtre depuis la fenêtre principale focalisée n'entraîne pas
  le verrouillage au blur de celle-ci (exemption tant que la mini est
  visible) ; avant la première synchronisation du réglage de mode,
  le raccourci retombe sur l'ancien comportement plutôt que d'ouvrir
  la mini à tort.
- **Réponses datées.** Chaque requête de la mini-fenêtre porte un
  identifiant incrémental que le pont renvoie dans l'état ; une réponse
  périmée de même époque est rejetée côté mini.
- **Après copie.** La fenêtre reste ouverte pour une seconde copie
  (arbitrage mainteneur, contraire à la fermeture immédiate de la fiche
  initiale) : seul un bref retour « copié » s’affiche.
- **Captures partagées.** La fenêtre est créée avec la protection de
  contenu demandée (`content-protected`) là où le système l’honore
  (macOS, Windows selon la version de Tauri épinglée) ; ailleurs, elle
  dégrade proprement et continue de fonctionner sans cette protection.
  La protection portable reste comportementale : brève, effacée à la
  perte de focus et au verrouillage, aucun secret affiché.
- **Limites.** Une WebView masquée réutilisée subsiste après le premier
  affichage (création à la demande, aucune surface au repos avant) ; les
  métadonnées affichées (identifiant et adresse, comme la palette)
  restent visibles par-dessus l’épaule pendant la fenêtre ouverte.

### 2.34 Mode lecture du mot de passe (U25)

Le bouton « Lire le mot de passe en grand » de la fiche déplie, pour les
mots de passe de connexion et de compte bancaire seulement, un affichage
temporaire où chaque caractère, vu comme un grapheme, est montré une fois, numéroté, avec sa
classe (lettre, chiffre, symbole) signalée par la couleur, un
soulignement ou un encadrement et un signe ajouté — jamais la couleur
seule :

- les fragments du mode lecture ne vivent dans le DOM que pendant que ce
  mode est ouvert ; à la fermeture (bascule, Échap, bouton, délai
  automatique — 30 s par défaut, suivant le réglage d’effacement du
  presse-papiers quand il est différent de 0, aucun réglage nouveau — ou
  verrouillage du coffre), le composant est démonté et ses fragments ne
  subsistent pas (la révélation ordinaire par l’œil, si elle est active,
  garde son comportement antérieur) ; rien n’est persisté ni journalisé ;
- les tuiles sont en `aria-hidden` : le libellé accessible ne contient
  que des comptages par classe, jamais le mot de passe ; la copie
  presse-papiers continue de copier la valeur exacte par le circuit
  existant ;
- format `.coffre` inchangé, aucun appel réseau.

### 2.36 Modèles d’éléments locaux (C03)

Les modèles locaux vivent dans les préférences `coffre:settings:v1` de
l’appareil, jamais dans le fichier `.coffre`, et ne sont pas synchronisés.
Ils ne contiennent que des structures — nom, type, étiquettes, définitions
de champs personnalisés (libellé et type) et squelette textuel de note —
et **aucune valeur** : ni mot de passe, ni TOTP, ni numéro de carte, ni
secret d’API ou de SSH, ni valeur d’aucun champ. Cette garantie est par
construction : la création d’un modèle depuis le brouillon courant et le
nettoyage du schéma à la lecture comme à l’écriture reconstruisent l’objet
par liste blanche, sans recopier aucune propriété hors schéma. L’utilisateur
doit néanmoins savoir que le texte du squelette de note (jusqu’à 4 000
caractères), les étiquettes et les noms de modèles sont conservés en clair
dans les préférences de l’appareil, comme les autres réglages non sensibles
(§3.3) : un squelette ne doit donc pas contenir de secret. Format `.coffre`
inchangé, aucun appel réseau.

### 2.35 Diagnostics locaux (O03, opt-in)

Coffre ne collecte ni n’envoie aucune télémétrie, et cette politique reste
vraie par défaut. Une bascule explicite « Activer les diagnostics locaux »
(section Sécurité des réglages, désactivée par défaut, persistée dans les
réglages applicatifs de l’appareil et jamais dans le fichier `.coffre`) peut
être activée par l’utilisateur : elle ne déclenche alors aucun envoi et
aucune collecte automatique. Seul un clic explicite sur « Générer
l’instantané » produit un fichier JSON, téléchargé localement sur
l’appareil ; aucun réseau n’est utilisé dans aucun cas.

L’instantané est construit par un builder pur (`buildDiagnosticsSnapshot`)
qui ne recopie que des champs allowlistés et bornés : version de
l’application, plateforme déduite de l’agent utilisateur (texte jamais
conservé), horodatage de génération, version du format du coffre ouvert,
nombre de coffres, d’éléments, d’éléments en corbeille et de pièces
jointes avec leur taille totale, et la seule présence de l’enveloppe de
récupération, de l’enrôlement PRF et du MAC d’intégrité. Il ne contient
jamais de titres, d’identifiants, d’URL, de noms de fichiers, de chemins,
de secrets ni de messages d’erreur bruts — par construction, tout champ
hors allowlist présent dans les entrées est impossible à retrouver dans la
sortie (testé avec des fixtures piégées).

Aucun journal d’erreurs récentes n’existe en mémoire dans le code : la
partie correspondante de l’instantané reste donc vide (`recentErrors: []`)
et aucun journal global n’a été construit pour cette fonction. Si une
source bornée apparaît un jour, seuls un code d’erreur stable et son
horodatage pourront y figurer, jamais le message ni le contexte.

Format `.coffre` inchangé, aucune dépendance nouvelle.
## 3. Stockage local

### 3.1 Application desktop (Tauri)

Le coffre est un fichier JSON chiffré dans le dossier de données de
l’application :

| Chemin | Contenu |
| --- | --- |
| `vault/vault.coffre` | Fichier de coffre courant, déjà chiffré |
| `vault/vault.coffre.bak1` | Version précédente, déjà chiffrée |
| `vault/vault.coffre.bak2` | Version antérieure à `bak1` |
| `vault/vault.coffre.bak3` | Version la plus ancienne conservée |
| `vault/state.json` | Plus haute révision vue (identifiant de fichier et compteur) |

Chaque écriture passe par un fichier temporaire, `fsync`, puis un renommage
atomique. Trois générations sont conservées. Le dossier est créé en `0700` et
les fichiers en `0600` sur macOS/Linux ; les écritures sont sérialisées et la
taille est plafonnée à 100 Mo (`state.json` à 64 Kio). Aucune clé, aucun mot de
passe et aucun contenu en clair ne sont écrits sur disque. Le fichier d’état ne
contient qu’un identifiant de coffre et une révision. Un coffre IndexedDB d’une
version antérieure est migré automatiquement au premier lancement, sauvegardes
comprises.

Les sauvegardes partagent le même disque et le même compte que le fichier
courant : elles protègent d’une corruption logique, pas d’une panne matérielle,
d’un compte compromis ni d’un rançongiciel. Le chiffrement du disque
(FileVault/BitLocker/LUKS) et un export hors appareil restent recommandés.

### 3.2 Application web (IndexedDB)

Sur le Web, les données sont stockées dans la base IndexedDB `coffre`, magasin
`vault` :

| Clé | Contenu |
| --- | --- |
| `current` | Fichier de coffre courant, déjà chiffré |
| `backup` | Version précédente du fichier, déjà chiffrée |
| `backup:2` | Version antérieure à `backup`, déjà chiffrée |
| `backup:3` | Version la plus ancienne conservée, déjà chiffrée |
| `state` | Plus haute révision vue (identifiant de fichier et compteur) |

Aucune clé, aucun mot de passe et aucun contenu en clair ne sont écrits dans
IndexedDB. Le fichier stocké est identique à celui exporté. Il peut contenir une
enveloppe de récupération optionnelle, elle aussi chiffrée (voir 2.2). La clé
`state` ne contient qu’un identifiant de coffre et une révision, jamais un
secret.

### 3.3 Préférences

Les préférences non sensibles sont dans `localStorage` sous
`coffre:settings:v1` : langue de l’interface, thème, délai de verrouillage
automatique, verrouillage lorsque l’onglet passe en arrière-plan, verrouillage
avec la session et à la mise en veille, délai d’effacement du presse-papiers,
durée de conservation de la corbeille, conservation dans la barre de menus,
démarrage à l’ouverture de session et activation du trousseau ou de la
biométrie. Elles ne contiennent aucun secret. Le choix de langue ne déclenche
aucune requête réseau.

Les options du générateur (mode, longueur, classes de caractères, réglages de
phrase de passe) sont conservées sous `coffre:generator-options:v1` : elles ne
contiennent aucun secret et ne sont pas incluses dans les exports.

L’historique « Récents » et l’accès rapide sont stockés séparément sous
`coffre:usage:v1` : une table d’identifiants aléatoires d’éléments, de compteurs
d’utilisation et d’horodatages, plafonnée à 500 entrées. L’ancien format
horodaté est migré à la lecture. Aucun titre, identifiant de compte ni secret
n’y figure, mais le rythme d’utilisation reste visible pour un tiers ayant accès
au profil du navigateur. La table est effacée à la réinitialisation du coffre ;
elle n’est jamais incluse dans un export `.coffre`.

### 3.4 Cycle de vie

- Au chargement, Coffre lit `current` et valide le format.
- Le déverrouillage dérive la clé maîtresse et ouvre les clés de coffre en
  mémoire ; si une enveloppe existe, sa clé de récupération est également
  ouverte via le `guard` et conservée en mémoire. La purge de la corbeille est
  appliquée avant l’affichage.
- À chaque mutation, le fichier courant est remplacé ; les trois versions
  précédentes glissent de `backup` vers `backup:2` puis `backup:3`, la plus
  ancienne étant écrasée. Dans l’application desktop, la rotation est effectuée
  par Rust avant le renommage atomique du nouveau fichier.
- Dans le navigateur, chaque mutation est une écriture contrôlée : la
  transaction IndexedDB vérifie que le fichier enregistré est toujours celui à
  partir duquel la modification a été calculée. Sinon, l’écriture est refusée
  (`StorageConflictError`) au lieu d’effacer la modification d’un autre onglet.
- Chaque déverrouillage relit le fichier enregistré : une écriture terminée
  après un verrouillage, ou faite ailleurs, sert de base aux écritures suivantes.
- Le verrouillage vide immédiatement l’état React et efface les clés en
  mémoire. Si une écriture était déjà en cours, les clés restent le temps de la
  signer et de l’enregistrer (quelques centaines de millisecondes), puis sont
  effacées : la modification n’est pas perdue, et rien n’est relu en clair.
- Un rechargement de page, un `pagehide` ou une fermeture d’onglet verrouille le
  coffre et passe l’état à « verrouillé » : les clés ne sont jamais persistées.
  Un retour depuis le cache d’arrière-plan (bfcache) retrouve donc un coffre
  verrouillé. La clé du déverrouillage rapide (trousseau) est conservée dans ce
  cas, puisque c’est son rôle au relancement ; un verrouillage explicite, par
  inactivité ou en arrière-plan la retire.
- La vérification d’intégrité déchiffre tous les enregistrements — contenus,
  versions et pièces jointes — et compare la taille des pièces jointes à leurs
  métadonnées ; elle ne modifie pas le fichier.

### 3.5 Dossier de synchronisation (desktop)

Le choix du dossier est explicite ; Coffre ne synchronise rien tant que
l’utilisateur n’a pas sélectionné un dossier déjà synchronisé (iCloud Drive,
Dropbox, Syncthing, clé USB…). Rust crée `Coffre/<idFichier>/` avec un
`README.txt`, puis chaque appareil n’écrit que son propre fichier `.coffre`.

- `sync_prepare`, `sync_list`, `sync_read` et `sync_write` valident le dossier
  canonique et n’acceptent qu’un nom `[A-Za-z0-9_-]+\.coffre` : aucun séparateur,
  aucune remontée `..`, aucun fichier d’un autre type.
- La lecture refuse les liens symboliques ; l’écriture passe par un fichier
  temporaire, `fsync`, puis un renommage atomique. Fichiers en `0600`, dossiers
  en `0700` sur macOS/Linux.
- La taille d’un fichier synchronisé est plafonnée à 100 Mo.
- La surveillance utilise `notify` (événements du système de fichiers) avec un
  anti-rebond de 500 ms. L’événement `coffre:sync-changed` ne contient que le
  chemin du dossier, jamais un contenu de coffre. Il signale qu’une
  synchronisation est disponible ; la fusion reste déclenchée par l’utilisateur.
- À chaque synchronisation, chaque fichier distant est ouvert en mémoire avec la
  clé maîtresse courante et son MAC global est vérifié. Un fichier invalide est
  ignoré et signalé.
- Si un fichier distant utilise une **époque de clés plus récente**, Coffre
  demande le nouveau mot de passe maître, vérifie que les clés de coffre sont
  identiques, reconstruit une session à la nouvelle époque puis fusionne. Aucun
  ciphertext d’époques différentes n’est fusionné sans cette étape.
- Les conflits à révision égale sont archivés dans l’historique de l’élément
  avec un identifiant de version déterministe, ce qui évite les doublons lors
  des synchronisations suivantes, et l’élément gagnant porte un marqueur de
  conflit référençant la version perdante (voir § 2.7) : les réglages de
  synchronisation comptent ces marqueurs et proposent la résolution.
- L’enveloppe de récupération d’un autre appareil n’est pas adoptée : celle de
  l’appareil local est conservée si elle couvre tous les coffres, sinon elle est
  retirée avec un avertissement. Régénérez la phrase après une fusion si
  nécessaire.
- Aucune requête réseau : le service de synchronisation est celui choisi par
  l’utilisateur, hors de Coffre.

**Sur le Web (Chromium)**, la même fusion utilise la File System Access API :

- le dossier est choisi par `showDirectoryPicker` en lecture/écriture ;
- seul un `FileSystemDirectoryHandle` est conservé dans IndexedDB
  (base `coffre-sync`), jamais un contenu de coffre ;
- la permission est vérifiée par `queryPermission` et redemandée si nécessaire ;
- les mêmes validations de noms, la même limite de 100 Mo et les mêmes fichiers
  `.coffre` signés sont utilisés ;
- Safari, Firefox et les navigateurs sans File System Access API conservent
  l’export/import manuel ; aucun cookie, compte ou service réseau n’est ajouté.
- Le watcher système n’existe pas sur le Web : la synchronisation est
  déclenchée manuellement depuis les réglages.

La fusion des fichiers (`mergeVaultFiles`) est décrite en 2.7. Les limites de
confiance restent celles du dossier partagé : un tiers qui peut lire les
fichiers obtient les métadonnées chiffrées, et un tiers qui peut les modifier
peut provoquer un déni de service ou une tentative de rejeu, détectée par le
MAC et la révision.

### 3.6 Limites du stockage local

- **Desktop** : un processus du même compte utilisateur peut lire ou modifier le
  fichier s’il contourne les permissions — comme pour tout gestionnaire de mots
  de passe local. Le fichier reste chiffré ; un malware déjà présent au moment
  du déverrouillage peut toutefois agir dans le processus de l’application.
- **Desktop** : une sauvegarde système (Time Machine, clone de disque) copie le
  fichier chiffré. Le mot de passe maître reste la protection principale.
- **Web** : le navigateur peut évincer les données d’un site. Les réglages
  permettent de demander `navigator.storage.persist()` et d’afficher le statut
  obtenu ainsi que l’espace utilisé ; le navigateur reste libre d’accorder ou de
  refuser.
- Le mode privé, la navigation restreinte ou certains WebViews peuvent refuser
  IndexedDB.
- Sur le Web, les données sont liées à l’origine (schéma + domaine + port).
  Changer de domaine ou de port crée un coffre vide distinct.
- Une sauvegarde système ou une synchronisation de profil navigateur peut
  copier la base chiffrée sur un autre support. Le chiffrement reste la
  protection principale.

---

## 4. Verrouillage et presse-papiers

### 4.1 Verrouillage automatique

- Délai par défaut : 5 minutes, configurable (jamais, 1, 5, 15, 30, 60).
- L’activité est détectée par `pointerdown`, `pointermove`, `keydown`, `wheel`,
  `touchstart` et `focus`.
- Un intervalle vérifie l’inactivité toutes les 5 secondes.
- **Verrouillage à la perte de visibilité** : actif par défaut, il efface les
  clés dès que `document.hidden` devient vrai. Il s’applique même si le délai
  d’inactivité est désactivé. L’option peut être décochée dans les réglages.
- Si l’option est désactivée, le temps passé hors écran est mesuré au retour :
  un onglet resté en arrière-plan plus longtemps que le délai se verrouille.
- **Perte de focus (desktop)** : option dédiée qui verrouille dès que la fenêtre
  Tauri n’est plus active. Désactivée par défaut pour ne pas gêner les dialogues
  système.
- **Verrouillage avec la session (desktop)** : deux options actives par défaut.
  Le verrouillage de la session macOS (`com.apple.screenIsLocked`), Windows
  (`WM_WTSSESSION_CHANGE`/`WTS_SESSION_LOCK`) ou Linux logind (`Session.Lock`),
  ainsi que la mise en veille (notification `NSWorkspaceWillSleepNotification`,
  `PBT_APMSUSPEND` ou `PrepareForSleep`), émettent l’événement
  `coffre://system-lock`. Sa charge utile ne contient que `{ kind: "lock" }` ou
  `{ kind: "sleep" }` : aucun nom d’élément, aucun secret, aucun chemin. La
  WebView appelle le même `lock()` que le verrouillage manuel, ce qui efface le
  presse-papiers et laisse les écritures déjà en file se terminer avant
  d’effacer les clés.
- **Barre de menus (desktop)** : le menu propose uniquement des actions fixes
  (ouvrir, recherche rapide, générateur, verrouiller, quitter). Il ne liste
  jamais un coffre, un élément, un utilisateur ou un domaine. Les libellés sont
  français ou anglais selon la langue de l’interface.
- **Démarrage à l’ouverture de session (desktop)** : désactivé par défaut. Quand
  il est activé, Coffre démarre masqué et verrouillé ; le déverrouillage rapide
  par trousseau est volontairement ignoré pour ce lancement.
- `pagehide` et `beforeunload` verrouillent également la session.
- Les minuteurs peuvent être ralentis par le navigateur lorsque l’onglet est en
  arrière-plan ; le verrouillage peut donc survenir au retour plutôt qu’à la
  seconde près.
- Le verrouillage manuel et le bouton « Verrouiller maintenant » sont toujours
  disponibles.

### 4.2 Presse-papiers

Dans l’application desktop, la copie passe par une commande Rust
(`clipboard_copy_secret`) qui marque le contenu comme secret pour les
gestionnaires d’historique du système ; l’effacement différé
(`clipboard_clear_if`) lit le presse-papiers côté natif, sans dépendre d’un
geste de l’utilisateur, et n’efface que si le contenu est toujours le secret
copié. La WebView ne reçoit aucune permission `clipboard-manager`.

Dans le navigateur, la copie utilise `navigator.clipboard.writeText` lorsque
disponible, sinon un repli `execCommand('copy')`. L’effacement automatique :

- lit le presse-papiers après le délai configuré ;
- tente aussi un effacement immédiat au verrouillage ;
- n’écrit une chaîne vide que si le contenu est **toujours identique** à la
  valeur copiée ;
- ne fait rien si la lecture est refusée par le navigateur.

Conséquences : si l’utilisateur copie autre chose, le secret n’est pas effacé
(comportement voulu) ; si la lecture est refusée, le secret peut rester dans le
presse-papiers. Le presse-papiers est partagé avec les autres applications.

---

## 5. Sauvegardes et récupération

### 5.1 Export

L’export produit un fichier JSON `.coffre` contenant le coffre chiffré complet.
Il ne contient pas le mot de passe maître. Sans ce mot de passe, le fichier est
inutilisable.

L’export CSV est une option de migration : il contient des secrets **en clair**
et ne doit être conservé que le temps de l’import. Le format Apple
(`Title,URL,Username,Password,Notes,OTPAuth`) ne contient que les connexions
actives ; le format complet Coffre inclut tous les types d’éléments et les
champs personnalisés, mais jamais les pièces jointes. Le fichier `.coffre`
reste la sauvegarde chiffrée de référence.

Recommandations :

- exporter après chaque ajout important ;
- conserver plusieurs copies sur des supports distincts ;
- vérifier régulièrement qu’un export s’importe et se déverrouille ;
- ne pas envoyer le fichier par un canal non maîtrisé sans chiffrement
  supplémentaire.

### 5.2 Sauvegardes locales

Le stockage local conserve automatiquement les **trois versions précédentes**
du fichier chiffré : `vault.coffre.bak1` à `bak3` dans l’application desktop,
clés `backup`, `backup:2` et `backup:3` dans IndexedDB sur le Web. Si le fichier
courant est corrompu ou illisible, l’écran d’erreur liste les générations
disponibles — date et nombre d’éléments, sans contenu — et permet d’en restaurer
une après saisie du mot de passe maître. La génération restaurée redevient le
fichier courant et la rotation reprend normalement.

Limites :

- ce ne sont pas des sauvegardes hors appareil : elles partagent le même
  appareil, le même compte et le même disque ;
- la plus ancienne est écrasée à chaque nouvelle écriture ;
- après un changement de mot de passe maître, les générations antérieures
  restent protégées par l’**ancien** mot de passe jusqu’à leur écrasement ;
- effacer le coffre local supprime `current` et les trois générations ;
- une écriture réussie mais logiquement erronée (par exemple un import massif
  involontaire) est répliquée dans les générations suivantes après trois
  enregistrements : un export `.coffre` reste indispensable.

### 5.3 Phrase de récupération optionnelle

Il n’existe ni question secrète, ni compte, ni récupération par un tiers. Une
**phrase de récupération** peut être configurée dans les réglages :

- elle est générée localement (dix mots EFF, ~129 bits) et affichée une seule
  fois ;
- seule une enveloppe chiffrée est enregistrée dans le fichier, jamais la
  phrase ;
- elle permet de rouvrir le coffre et d’imposer un nouveau mot de passe maître ;
- elle reste valable après un changement de mot de passe, un ajout de coffre ou
  un export/réimport ;
- la remplacer ou la supprimer invalide immédiatement l’ancienne.

Sans phrase configurée, perdre le mot de passe maître revient à perdre les
données. Avec une phrase, la sécurité repose sur deux secrets : le fichier
`.coffre` et la phrase. Un attaquant qui obtient les deux peut ouvrir le coffre ;
conservez la phrase sur un support distinct, à l’abri des regards.

### 5.4 Vérification d’intégrité

Le bouton « Vérifier le coffre » (section Sauvegarde) déchiffre et authentifie :

- le nom de chaque coffre ;
- la clé, le contenu et le schéma de chaque élément ;
- chaque version référencée, déchiffrée avec son AAD dédiée ;
- chaque pièce jointe référencée, avec comparaison de taille ;
- l’enveloppe de récupération : `guard` avec la clé maîtresse et chaque `wrap`
  avec la clé de récupération ;
- le MAC global du format 4 : manifeste canonique, tous les ciphertexts et
  pierres tombales ;
- la cohérence des pierres tombales (pas de doublon, pas d’entrée encore
  présente) ;
- l’absence de version et de pièce jointe orpheline.

Toute erreur AES-GCM, incohérence de taille, MAC différent ou référence
manquante produit un rapport d’échec. La vérification est en lecture seule :
elle ne répare ni ne réécrit le coffre. En cas d’échec, exportez immédiatement
une sauvegarde et n’effectuez plus de modification avant investigation.

**Limites d’intégrité.** Depuis le format 4, le MAC global et la révision hors
fichier détectent une suppression cohérente, une substitution d’enregistrement
ou un remplacement par un fichier antérieur. Un attaquant qui contrôle à la fois
le fichier de coffre et le fichier d’état local (`state.json` ou clé IndexedDB
`state`) peut toujours rejouer un fichier complet ancien : cette barrière
protège contre une substitution accidentelle ou partielle, pas contre un
attaquant disposant durablement du compte de l’utilisateur. Conservez un export
hors appareil et comparez les dates si cette menace fait partie de votre
modèle.

---

## 6. Surface d’attaque applicative

### 6.1 Réseau minimal et explicite

Le coffre n’utilise ni `XMLHttpRequest` ni WebSocket vers un service. Les
polices sont système, les icônes sont des composants SVG locaux et la liste EFF
est embarquée. L’import lit un fichier local via l’API `File` du navigateur et
ne l’envoie nulle part.

Deux fonctions optionnelles peuvent utiliser le réseau, jamais pour le contenu
du coffre :

- la synchronisation par dossier choisie par l’utilisateur, qui lit et écrit des
  fichiers `.coffre` chiffrés dans un dossier déjà synchronisé par un autre
  outil ;
- la vérification des fuites, désactivée par défaut et déclenchée manuellement,
  qui n’envoie qu’un préfixe SHA-1 de 5 caractères à Have I Been Pwned
  (voir 2.12.1). Sur desktop, cette requête passe par Rust ; sur le Web, seul
  `api.pwnedpasswords.com` est ajouté à `connect-src`.

Le build PWA ajoute un service worker Workbox qui :

- précache les ressources statiques de l’application ;
- peut contacter le serveur d’origine pour mettre à jour ces ressources ;
- ne met jamais le contenu du coffre dans le cache HTTP.

Mises à jour de l’application (desktop et Android, Réglages → Mises à jour) :

- **désactivées par défaut** : aucune requête tant que l’utilisateur n’a pas
  cliqué sur « Rechercher maintenant » ou choisi une fréquence. Sur Android,
  une proposition unique après le premier déverrouillage permet d’activer la
  recherche au démarrage ; refuser laisse le réglage sur « désactivée » ;
- la recherche lit un manifeste sur `github.com` (releases du projet) :
  `latest.json` sur desktop, `android-beta.json` sur Android. GitHub voit
  l’adresse IP et la version de Coffre ; aucune donnée du coffre n’est
  envoyée ;
- l’adresse et les paramètres de confiance sont fixés côté Rust
  (`updater.rs` pour le desktop, `android_update.rs` pour Android) ; la
  WebView n’a aucune permission `updater:*` et les commandes Android
  n’acceptent ni URL ni chemin fournis par la page ;
- chaque paquet desktop est signé (minisign) par une clé de release distincte
  du certificat Apple, et sa signature est vérifiée avant installation ; un
  manifeste ou un paquet modifié est refusé ;
- sur Android, l’APK est téléchargé dans le cache de l’application, son
  SHA-256 est comparé à l’empreinte publiée, puis l’installateur système est
  ouvert via un `FileProvider` et `REQUEST_INSTALL_PACKAGES`. Android vérifie
  que l’APK est signé par la même clé que l’application installée et demande
  confirmation : aucune installation silencieuse n’est possible. Un build
  debug, non signé par la clé fixe, ne propose pas de mise à jour ;
- `requireSignedVersion` exige que la signature couvre la version annoncée :
  un manifeste modifié ne peut pas réinstaller une ancienne version
  authentique, et le canal bêta ne recule jamais côté publication ;
- avant d’installer sur desktop, le coffre est verrouillé et les écritures en
  cours sont terminées ; l’installation « à la fermeture » n’intervient qu’à
  la sortie de l’application.

Limite : un attaquant qui obtiendrait la clé privée de signature et l’accès
aux releases GitHub pourrait publier une mise à jour malveillante. La clé
desktop est un secret de CI, sauvegardée hors ligne (voir `docs/RELEASE.md`
§ 3.1). Pour Android, la clé de signature de l’APK, détenue par le mainteneur
et conservée dans les secrets GitHub, est l’ancre de confiance : un manifeste
ou un APK d’une autre clé est refusé par Android. Une compromission de cette
clé ou du dépôt GitHub reste critique.

Le pont natif desktop n’ouvre aucune connexion réseau : il utilise uniquement
un socket Unix local dans le dossier de données de l’application. Aucune
donnée du coffre n’est envoyée à un service, même pendant l’appairage de
l’extension. Les seules requêtes sortantes possibles sont la plage HIBP
optionnelle décrite en 2.12.1 et la recherche de mises à jour décrite
ci-dessus, toutes deux désactivées par défaut.

### 6.2 Rendu

React échappe les valeurs affichées. Le code n’utilise pas
`dangerouslySetInnerHTML`, `eval` ni `new Function`. Les URL des éléments et
des champs personnalisés de type « adresse web » sont rendues comme liens
externes avec `rel="noreferrer noopener"` et `target="_blank"`, et uniquement
si le schéma est `http` ou `https`. La validation `safeExternalUrl`
(`src/lib/url.ts`) refuse explicitement tout autre schéma — `javascript:`,
`data:`, `file:`, `vbscript:`, `blob:`, `mailto:` — et est couverte par des tests
unitaires ainsi qu’un parcours Playwright.

### 6.3 Dépendances

Le projet dépend de React, Vite, `hash-wasm`, `idb`, Zod, Lucide,
`vite-plugin-pwa`/Workbox et Tauri. Une compromission d’une de ces dépendances
ou de la chaîne de build peut compromettre l’application. Verrouillez les
versions (`bun.lock`) et auditez les mises à jour avant de publier.

La CI exécute `bun audit --audit-level=moderate` à chaque poussée et Dependabot
propose les mises à jour chaque semaine. Les dépendances de build `glob` et
`minimatch` sont forcées vers des versions corrigées par `overrides` ; elles ne
sont pas incluses dans le bundle livré. `deepmerge@4.3.1` reste une alerte
faible, transitive de `vite-plugin-pwa > workbox-build`, sans version corrigée
publiée. `picomatch@4.0.7` (`GHSA-fc5q-39xc-vjpf`, ReDoS) est une dépendance de
build de Vite, Vitest et cyclonedx, absente du bundle d’exécution ; aucune
version corrigée n’est publiée. Ces deux avis sont documentés et ignorés
explicitement dans la CI, puis réévalués à chaque montée de version. Le workflow
échoue si une autre vulnérabilité `moderate` ou supérieure apparaît.

`cargo audit` signale six avertissements dans l’arbre Linux de Tauri :
`basic-toml`, `proc-macro-error`, `zbus_names`, `zvariant` et
`zvariant_derive` (non maintenus), ainsi que `glib`
(`GHSA-wrw7-89jp-8q8g`, unsound). Ils proviennent de dépendances transitives
de Tauri/zbus, ne sont pas utilisés par le code Coffre et aucune version
corrigée n’est disponible dans les versions épinglées. Pour `glib`, `gtk 0.18`
impose `glib ^0.18` ; le correctif 0.20.0 exige une montée de Tauri/GTK, suivie
avec Dependabot et réévaluée à chaque mise à jour. `cargo deny` vérifie les
avis, licences et sources.

### 6.4 Mémoire

Les clés sont stockées dans des `Uint8Array` et effacées avec `fill(0)` au
verrouillage ou après usage. JavaScript ne garantit pas l’effacement réel :
le ramasse-miettes, les copies internes du moteur et le système d’exploitation
peuvent conserver des traces. Utilisez un appareil de confiance et verrouillez
le coffre lorsque vous vous absentez.

---

## 7. Déploiement web

Servez Coffre exclusivement en **HTTPS** (ou sur `localhost`). Ajoutez des
en-têtes de sécurité au niveau du serveur ou de l’hébergeur. Le fichier
`public/_headers` fourni contient la politique suivante :

```http
Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob:; connect-src 'self'; worker-src 'self' blob:; manifest-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; frame-src 'none'; upgrade-insecure-requests
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
Referrer-Policy: no-referrer
Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), midi=(), interest-cohort=()
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Resource-Policy: same-origin
```

`'wasm-unsafe-eval'` est requis par `hash-wasm` pour compiler Argon2id.
`style-src 'unsafe-inline'` est nécessaire pour les styles calculés par React et
les transitions. `img-src` et `media-src` autorisent `blob:` pour les aperçus et
téléchargements de pièces jointes. Ne ajoutez aucun script tiers, aucune police
distante, aucun outil d’analytique et aucune régie publicitaire.

Le fichier `public/_redirects` fournit le repli monopage (`/* /index.html 200`).
Les deux fichiers sont copiés dans `dist/` par Vite. Pour les hébergeurs qui ne
lisent pas `_headers`, configurez les en-têtes dans le reverse proxy ou le CDN.

### 7.1 Tauri

La configuration `src-tauri/tauri.conf.json` applique une CSP stricte en
production (avec `'wasm-unsafe-eval'` et `blob:` pour les pièces jointes),
désactive la CSP en développement (pour Vite/HMR) et active `freezePrototype`.
La WebView n’accède au système que par des commandes IPC explicites :

| Groupe | Rôle |
| --- | --- |
| `keychain_store`, `keychain_load`, `keychain_delete` | trousseau de session |
| `bridge_key_store`, `bridge_key_load`, `bridge_key_delete` | clé d’appairage du pont natif (fichier privé sous macOS, trousseau ailleurs) |
| `extension_info`, `extension_reveal` | copie gérée de l’extension : état, mise à niveau et ouverture du dossier |
| `biometric_available`, `biometric_confirm`, `biometric_store`, `biometric_delete`, `biometric_load` | Touch ID macOS, Windows Hello et empreinte Android |
| `android_autofill_publish`, `android_autofill_touch`, `android_autofill_clear`, `android_autofill_status`, `android_autofill_open_settings` | cache mémoire du remplissage Android et écran système de sélection du service |
| `android_secure_screen_set`, `android_secure_screen_enabled` | blocage des captures d’écran Android (`FLAG_SECURE`) |
| `android_passkeys_publish`, `android_passkeys_touch`, `android_passkeys_clear`, `android_passkeys_open_settings` | cache mémoire des passkeys Android et écran système des fournisseurs |
| `autostart_enabled`, `autostart_set`, `startup_is_hidden` | démarrage à l’ouverture de session et lancement masqué |
| `tray_set_language`, `tray_set_keep_on_close` | libellés du menu et comportement à la fermeture |
| `vault_read`, `vault_write`, `vault_backup_read`, `vault_backup_write`, `vault_clear` | stockage natif du coffre |
| `lan_identity`, `lan_pair_start`, `lan_pair_join`, `lan_peers`, `lan_forget_peer`, `lan_sync_serve`, `lan_sync_pull` | synchronisation locale |
| `open_external_url` | ouverture contrôlée de liens http(s) |

Le service du trousseau est `app.coffre.desktop` et le compte est l’identifiant
du fichier `.coffre` (`file.id`). Le backend est fourni par la caisse `keyring`
3.6, avec `apple-native` sur macOS, `windows-native` sur Windows et
`sync-secret-service` sur Linux. Le trousseau n’est jamais utilisé pour les
coffres ouverts dans un navigateur. Aucun accès générique aux fichiers, au
réseau ou au shell n’est exposé.

Les permissions de fenêtre supplémentaires sont limitées au chrome :
`core:window:allow-start-dragging` pour déplacer la fenêtre sans barre de
titre, puis `allow-close`, `allow-minimize`, `allow-toggle-maximize` et
`allow-is-maximized` pour les boutons de la barre intégrée Windows. Elles
n’ouvrent aucun accès aux fichiers, au réseau ou au trousseau.

Le déverrouillage biométrique desktop ajoute cinq commandes, tandis qu’Android utilise les commandes du plugin `biometric` (`checkStatus`, `authenticate`, `biometricCipher`) :
`biometric_available`, `biometric_store`, `biometric_delete`,
`biometric_confirm` et `biometric_load`. Les clés biométriques sont rangées
dans le service `app.coffre.desktop.biometric`, distinct de
`app.coffre.desktop` : `keychain_load` ne peut donc pas les lire.
`biometric_load` ne renvoie la clé qu’après un succès ; une annulation renvoie
`authenticated: false`.

- **macOS** : `LocalAuthentication` avec
  `LAPolicyDeviceOwnerAuthenticationWithBiometrics` et un texte de dialogue fixé
  côté Rust.
- **Windows** : `UserConsentVerifier` vérifie Windows Hello avant chaque lecture
  de l’entrée du Credential Manager, elle-même protégée par DPAPI. Un refus, une
  annulation ou un échec ne renvoie aucune clé. La disponibilité est vérifiée à
  l’ouverture des réglages ; sans matériel configuré, l’option n’est pas
  proposée.
- **Android** : le plugin officiel `tauri-plugin-biometric` déclenche
  `BiometricPrompt` et `biometricCipher` chiffre la clé maîtresse avec une clé
  Android Keystore liée à l’authentification. Le chiffré est conservé dans le
  stockage local de l’application ; il est inutilisable sans l’empreinte (ou la
  biométrie) de l’appareil. Une annulation ne renvoie aucune clé ; une erreur
  autre qu’une annulation est remontée à l’interface. La clé Keystore est
  invalidée si les biométries de l’appareil changent : le mot de passe maître
  reste alors la voie de secours.

L’écran de verrouillage déclenche le dialogue automatiquement lorsque la fenêtre
est activée (avec un délai de refroidissement pour éviter une boucle après
annulation). La clé biométrique est conservée pendant le verrouillage — sinon le
déverrouillage rapide serait impossible — et supprimée à la désactivation de
l’option, à la réinitialisation ou au changement de coffre. Un changement de mot
de passe maître remplace l’entrée par une nouvelle enveloppe scellée avec la
nouvelle clé ; une récupération la supprime.

Le trousseau du login affiche son propre dialogue d’autorisation lors du premier
accès à l’entrée biométrique. macOS mémorise « Always Allow » en l’associant à
la signature de l’application. Le bundle est signé ad hoc (identifiant
`app.coffre.desktop`) : une signature ad hoc dépend du contenu du binaire, donc
l’autorisation peut être oubliée après chaque recompilation. Une signature
Developer ID stable, avec notarisation, est nécessaire pour une confiance
durable. Ce dialogue keychain est distinct de Touch ID.

Limite assumée : le trousseau reste celui de la session utilisateur et
l’authentification est imposée par l’application. Un processus disposant déjà
des droits de l’utilisateur pourrait tenter de lire l’entrée biométrique ;
le modèle de menace exclut un OS compromis. Sur un appareil partagé, préférez
le mot de passe maître seul.

Le déverrouillage rapide est **optionnel et désactivé par défaut**
(`keychainUnlock`). La clé n’est enregistrée que si l’utilisateur active
l’option, puis elle est supprimée au verrouillage, à la réinitialisation et au
changement de coffre. Une clé périmée est détectée à l’ouverture : l’entrée est
effacée et l’application revient à la saisie du mot de passe maître. Cette
protection réduit les ressaisies après un rechargement, mais elle élargit la
surface d’attaque : tout code exécuté dans la WebView, ou tout processus
capable de lire le trousseau de la session, peut demander la clé. Laissez
l’option désactivée sur un appareil partagé.

Le desktop Tauri utilise un fichier natif dans le dossier de données de
l’application (`vault/vault.coffre`). Le stockage est propre à l’application et
à l’identifiant Tauri ; un ancien coffre IndexedDB est migré au premier
lancement. Un raccourci global (`⌘⇧Espace` sur macOS, `Ctrl+Shift+Espace`
ailleurs) affiche la fenêtre et place le curseur dans la recherche ; il est
enregistré côté Rust et ne donne aucun accès supplémentaire à la WebView.

Le build macOS arm64 a été validé : l’application démarre, initialise le
stockage natif, migre un éventuel coffre IndexedDB, reste stable et n’ouvre
aucune connexion réseau. Les parcours Playwright passent sur WebKit, moteur des
WebViews macOS/iOS. Le bundle produit n’est ni signé ni notarisé, et les cibles
Windows/Linux restent à valider.

## 8. Risques résiduels

| Risque | Impact | Atténuation actuelle |
| --- | --- | --- |
| Mot de passe maître faible | Déchiffrement hors ligne | Argon2id, minimum 12 caractères, indicateur de robustesse |
| XSS ou code servi compromis | Vol des secrets pendant le déverrouillage | Réseau minimal (HIBP optionnel), CSP fournie, dépendances verrouillées, Tauri CSP |
| Extension malveillante | Lecture du DOM, du presse-papiers, des frappes | Navigateur/profil dédié, désactivation des extensions |
| Extension Coffre compromise | Lecture des identifiants pendant le remplissage | Aucun stockage, accès limité à l’onglet actif, verrouillage après usage |
| Appareil compromis | Keylogging, mémoire, écran | Hors périmètre ; utiliser un OS à jour |
| Presse-papiers non effacé | Fuite vers une autre application | Effacement au mieux, délai court |
| Perte du mot de passe | Perte définitive sans phrase configurée | Phrase de récupération optionnelle (~129 bits) ; exports réguliers |
| Phrase de récupération compromise | Ouverture du coffre avec le fichier | Phrase non stockée, à conserver séparément ; remplacement immédiat en cas de doute |
| Corruption du stockage | Perte du coffre courant | Trois générations `backup`, validation, vérification d’intégrité, export |
| Fichier d’import malveillant ou volumineux | Déni de service, import partiel | Limite de 20 Mo (50 Mo pour `.1pux`) et 5 000 éléments, validation, aperçu avant import |
| Pièce jointe malveillante | Exécution à l’ouverture hors de Coffre | Type MIME et extension non fiables ; ouvrir avec prudence, aucune exécution dans l’application |
| Métadonnées visibles | Fuite d’information limitée | Chiffrement du contenu ; métadonnées assumées |
| Rejeu d’un fichier complet ancien | Retour à un état antérieur du coffre | MAC global et révision hors fichier (format 4) ; limite si l’attaquant contrôle aussi l’état local |
| Historique et corbeille conservés | Données supprimées encore présentes dans le fichier | Chiffrés, plafonnés (20 versions/élément), purge configurable |
| Dépendance compromise | Exécution arbitraire | Versions verrouillées, revue, build reproductible à venir |

---

## 9. Signalement d’une vulnérabilité

Coffre n’a pas encore de programme de divulgation coordonnée. Si le dépôt est
publié, utilisez de préférence un avis de sécurité privé (GitHub Security
Advisory) plutôt qu’une issue publique. Indiquez la version, la plateforme, les
étapes de reproduction et l’impact estimé. Ne joignez jamais un vrai coffre ni
un vrai mot de passe.

---

## 10. Feuille de route sécurité

- audit cryptographique et test d’intrusion externes, y compris du cœur
  Rust/Tauri ;
- augmentation et calibration des paramètres Argon2id selon l’appareil ;
- extension du trousseau natif au mobile (iOS/Android) et validation des backends Windows/Linux ;
- extension des tests de bout en bout à Firefox et aux WebViews Android/iOS ;
- protection mémoire renforcée (WebAssembly, workers isolés) ;
- politique de divulgation et builds reproductibles ;
- import/export interopérable avec chiffrement supplémentaire optionnel.
