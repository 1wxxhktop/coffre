/**
 * Types partagés du coffre.
 *
 * Le modèle d'éléments s'inspire de `protonpass/pass-contents-proto-definition`
 * (item_v1.proto) : types login / note / carte / identité, champs libres et
 * sections personnalisées. Le format de fichier, lui, est propre à Coffre.
 */

import type { GeneratorSiteModel } from './siteGeneratorModels'
import type { LocalItemTemplate } from './itemTemplates'

export const ITEM_TYPES = [
  'login',
  'note',
  'card',
  'identity',
  'bank-account',
  'passkey',
  'ssh-key',
  'wifi',
  'api-credential',
  'software-license',
  'document',
  'recovery-codes',
] as const

export const WIFI_SECURITY = ['WPA', 'WEP', 'nopass'] as const

export type WifiSecurity = (typeof WIFI_SECURITY)[number]

export type ItemType = (typeof ITEM_TYPES)[number]

export const DOCUMENT_KINDS = [
  'identity',
  'contract',
  'invoice',
  'certificate',
  'other',
] as const

export type DocumentKind = (typeof DOCUMENT_KINDS)[number]

/**
 * Types de champs personnalisés. Un type inconnu (fichier écrit par une
 * version plus récente) est lu comme `text` : voir `customFieldSchema`.
 */
export const CUSTOM_FIELD_TYPES = [
  'text',
  'multiline',
  'hidden',
  'password',
  'pin',
  'totp',
  'url',
  'email',
  'phone',
  'number',
  'date',
  'month',
  'iban',
  'bic',
  'card',
  'currency',
  'checkbox',
  'color',
  'reference',
  'file',
] as const

export type CustomFieldType = (typeof CUSTOM_FIELD_TYPES)[number]

/** Champ libre défini par l’utilisateur, chiffré avec le contenu de l’élément. */
export interface CustomField {
  id: string
  label: string
  value: string
  type: CustomFieldType
  /** Date de rappel propre au champ (AAAA-MM-JJ), vide si aucune. */
  expiresAt?: string
}

/** Métadonnées d’une pièce jointe ; le contenu binaire est chiffré séparément. */
export interface AttachmentMeta {
  id: string
  name: string
  mime: string
  size: number
  createdAt: string
  /** Stockage inline (dans le fichier) ou blob chiffré séparé. */
  storage?: 'inline' | 'blob'
  blobId?: string
  /** Clé du blob, protégée par le chiffrement du contenu de l’élément. */
  blobKey?: string
  sha256?: string
}

/**
 * Limites des pièces jointes inline (C06), définies une seule fois ici :
 * tout contrôle et tout message les lit, jamais un nombre recopié.
 * 25 Mio par fichier et 50 Mio par élément relèvent l’ancien plafond
 * (5 / 25 Mio). Le plafond par coffre est fixé à 64 Mio de clair :
 * les pièces inline sont sérialisées en base64 dans le .coffre
 * (environ 4/3 du clair) et relues entièrement à chaque mutation,
 * et le fichier sérialisé est plafonné à 100 Mio côté synchronisation
 * (MAX_SYNC_FILE_BYTES, MAX_WEB_SYNC_BYTES) : 64 Mio de clair font
 * environ 85 Mio de caractères base64, sous ce plafond avec marge
 * pour le reste du JSON, alors que 100 Mio de clair produiraient
 * environ 133 Mio de base64, insynchronisable. Le nombre de pièces
 * par élément reste 10.
 */
export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024
export const MAX_ATTACHMENTS_PER_ITEM = 10
export const MAX_ATTACHMENTS_TOTAL_BYTES = 50 * 1024 * 1024
export const MAX_VAULT_ATTACHMENT_BYTES = 64 * 1024 * 1024

/** Libellé d’une limite en Mo (« 25 Mo »), construit depuis la constante. */
export function attachmentLimitLabel(bytes: number): string {
  const mo = bytes / (1024 * 1024)
  return `${Number.isInteger(mo) ? String(mo) : String(Math.round(mo * 10) / 10)} Mo`
}

/** Message de refus au-delà du plafond par fichier (nommé dans l’interface). */
export function attachmentTooLargeMessage(name?: string): string {
  const limite = attachmentLimitLabel(MAX_ATTACHMENT_BYTES)
  return name
    ? `« ${name} » dépasse la limite de ${limite}.`
    : `La pièce jointe dépasse la limite de ${limite}`
}

/** Message de refus au-delà du total par élément (déclaratif, ou conditionnel avant ajout). */
export function attachmentsTotalTooLargeMessage(conditional = false): string {
  const limite = attachmentLimitLabel(MAX_ATTACHMENTS_TOTAL_BYTES)
  return conditional
    ? `Les pièces jointes de cet élément dépasseraient ${limite}.`
    : `Les pièces jointes de cet élément dépassent ${limite}`
}

/** Message de refus au-delà du total par élément lors d’une fusion. */
export function mergedAttachmentsTooLargeMessage(): string {
  return `Les pièces jointes fusionnées dépassent ${attachmentLimitLabel(MAX_ATTACHMENTS_TOTAL_BYTES)}`
}

/** Message de refus au-delà du total par coffre (pièces inline). */
export function vaultAttachmentsTooLargeMessage(): string {
  return `Le coffre ne peut pas contenir plus de ${attachmentLimitLabel(MAX_VAULT_ATTACHMENT_BYTES)} de pièces jointes`
}

/** Message de refus au-delà du nombre de pièces par élément. */
export function tooManyAttachmentsMessage(): string {
  return `Un élément ne peut pas contenir plus de ${MAX_ATTACHMENTS_PER_ITEM} pièces jointes`
}
export const MAX_CUSTOM_FIELDS = 30
/** Nombre de versions conservées par élément. */
export const MAX_ITEM_VERSIONS = 20
/** Plafond global pour éviter qu’un historique ne fasse exploser le fichier. */
export const MAX_STORED_VERSIONS = 2_000

/**
 * Marqueur d'un conflit de synchronisation non résolu, porté par le contenu
 * chiffré de l'élément gagnant. Champ optionnel du format 4 (comme les champs
 * de bank-account) : les anciennes versions l'ignorent à la lecture.
 * versionId désigne la version archivée de l'élément perdant dans
 * l'historique du coffre ; rev/writer/at décrivent son horloge.
 */
export interface SyncConflictMarker {
  versionId: string
  rev: number
  writer: string
  at: string
}

export interface ItemBase {
  id: string
  vaultId: string
  type: ItemType
  title: string
  favorite: boolean
  notes: string
  tags: string[]
  customFields: CustomField[]
  /** Conflit de synchronisation en attente de résolution, si applicable. */
  syncConflict?: SyncConflictMarker
  /**
   * Horodatage d’épinglage (C11), si l’élément est épinglé. Champ optionnel
   * du format 4 comme `syncConflict` : les anciennes versions l’ignorent à
   * la lecture. L’ordre des épinglés est l’ordre croissant de ce champ.
   */
  pinnedAt?: string
  /** Modèle d’élément personnalisé utilisé, si applicable. */
  templateId?: string
  attachments: AttachmentMeta[]
  /**
   * Éléments liés (compte mail utilisé pour une confirmation, identité
   * rattachée à plusieurs comptes…). Les liens sont visibles des deux côtés.
   */
  relatedIds?: string[]
  /** Date de mise à la corbeille ; `null` pour un élément actif. */
  deletedAt: string | null
  /**
   * Date d’échéance ou de révision (AAAA-MM-JJ), vide si aucune. Pour une
   * connexion, sert de rappel « mot de passe à changer avant ».
   */
  expiresAt: string
  createdAt: string
  updatedAt: string
}

export interface LoginItem extends ItemBase {
  type: 'login'
  username: string
  password: string
  urls: string[]
  totp: string
  /** Séquence de saisie automatique compatible KeePass. */
  autotypeSequence?: string
  /** Alias e-mail généré pour ce site. */
  emailAlias?: string
}

export interface NoteItem extends ItemBase {
  type: 'note'
}

export interface CardItem extends ItemBase {
  type: 'card'
  cardholder: string
  number: string
  expiry: string
  cvc: string
  pin: string
  brand: string
}

export interface IdentityItem extends ItemBase {
  type: 'identity'
  firstName: string
  lastName: string
  email: string
  phone: string
  address: string
  city: string
  postalCode: string
  country: string
  birthDate: string
  /** Dates d’expiration des documents (AAAA-MM-JJ), vides si non renseignées. */
  passportExpiry: string
  idCardExpiry: string
  licenseExpiry: string
}

/**
 * Passkey WebAuthn. La clé privée PKCS#8 et la clé publique COSE sont stockées
 * dans le contenu chiffré de l’élément ; l’extension ne les reçoit jamais.
 */
/** Coordonnées d’un compte bancaire, sans données de carte de paiement. */
/**
 * Compte bancaire et carte associée. Les champs de carte sont vides quand le
 * compte n’a pas de carte ; le type historique `card` reste lisible.
 */
export interface BankAccountItem extends ItemBase {
  type: 'bank-account'
  /** Identifiant du site bancaire, si le compte peut se connecter. */
  username?: string
  /** Mot de passe du site bancaire. */
  password?: string
  /** Adresses du site bancaire ou du portail de la carte. */
  urls?: string[]
  accountHolder: string
  bankName: string
  iban: string
  swift: string
  accountNumber: string
  routingNumber: string
  branch: string
  currency: string
  cardholder: string
  cardNumber: string
  cardExpiry: string
  cardCvc: string
  cardPin: string
  cardBrand: string
}

export interface PasskeyItem extends ItemBase {
  type: 'passkey'
  /** Domaine du relying party (sans schéma). */
  rpId: string
  /** Identifiant utilisateur WebAuthn, base64url. */
  userHandle: string
  userName: string
  /** Identifiant de credential, base64url. */
  credentialId: string
  /** Clé privée ECDSA P-256 PKCS#8, base64. */
  privateKey: string
  /** Clé publique COSE ES256, base64. */
  publicKeyCose: string
  signCount: number
}

/** Clé SSH stockée avec sa clé publique et son empreinte. */
export interface SshKeyItem extends ItemBase {
  type: 'ssh-key'
  /** Clé privée au format OpenSSH ou PEM. */
  privateKey: string
  publicKey: string
  fingerprint: string
  comment: string
}

/** Réseau Wi-Fi stocké avec son mot de passe et sa sécurité. */
export interface WifiItem extends ItemBase {
  type: 'wifi'
  ssid: string
  password: string
  security: WifiSecurity
  hidden: boolean
}

/** Identifiant d’API et secret associé, avec environnement et point de terminaison. */
export interface ApiCredentialItem extends ItemBase {
  type: 'api-credential'
  keyId: string
  secret: string
  environment: string
  endpoint: string
}

/** Licence logicielle avec sa clé et son titulaire. */
export interface SoftwareLicenseItem extends ItemBase {
  type: 'software-license'
  licenseKey: string
  licensedTo: string
  version: string
  website: string
  purchaseDate: string
}

/** Document administratif dont la pièce jointe principale est stockée dans le coffre. */
export interface DocumentItem extends ItemBase {
  type: 'document'
  documentKind: DocumentKind
  issuer: string
  documentNumber: string
  issuedAt: string
}

/** Code de secours à usage unique, avec sa date d’utilisation éventuelle. */
export interface RecoveryCode {
  id: string
  code: string
  /** Date ISO à laquelle le code a été marqué utilisé, ou `null`. */
  usedAt: string | null
}

/** Liste de codes de secours 2FA d’un service. */
export interface RecoveryCodesItem extends ItemBase {
  type: 'recovery-codes'
  codes: RecoveryCode[]
}

export type VaultItem =
  | LoginItem
  | NoteItem
  | CardItem
  | IdentityItem
  | BankAccountItem
  | PasskeyItem
  | SshKeyItem
  | WifiItem
  | ApiCredentialItem
  | SoftwareLicenseItem
  | DocumentItem
  | RecoveryCodesItem

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never

/** Contenu déchiffré d'un élément, sans les métadonnées de stockage. */
export type ItemContent = DistributiveOmit<
  VaultItem,
  'id' | 'vaultId' | 'createdAt' | 'updatedAt'
>

export type ItemDraft = ItemContent & { id?: string; vaultId: string }

/** Paramètres Argon2id stockés en clair dans l'en-tête du fichier. */
export interface KdfParams {
  algorithm: 'argon2id'
  salt: string
  memoryKiB: number
  iterations: number
  parallelism: number
  keyLength: number
}

/** Données scellées : nonce + ciphertext, encodés en base64. */
export interface Sealed {
  n: string
  c: string
}

/**
 * Horloge de Lamport d’un enregistrement (format 4). `rev` est incrémenté à
 * chaque mutation et `writer` identifie l’appareil qui a écrit en dernier ; le
 * couple sert à départager les modifications concurrentes lors d’une fusion.
 */
export interface RecordClock {
  rev: number
  writer: string
}

export interface EncryptedVaultRecord {
  id: string
  key: Sealed
  name: Sealed
  createdAt: string
  updatedAt: string
  clock?: RecordClock
}

export interface EncryptedItemRecord {
  id: string
  vaultId: string
  key: Sealed
  content: Sealed
  createdAt: string
  updatedAt: string
  clock?: RecordClock
}

/** Pièce jointe chiffrée avec la clé de son élément. */
export interface EncryptedAttachmentRecord {
  id: string
  itemId: string
  vaultId: string
  data: Sealed
  createdAt: string
}

/** Événement du journal d’activité local chiffré. */
export type ActivityKind =
  | 'unlock'
  | 'unlock-failed'
  | 'lock'
  | 'export'
  | 'password-change'
  | 'recovery-change'
  | 'pairing'
  | 'share'
  | 'extension-fill'
  | 'cli-access'
  | 'phishing-warning'
  | 'autotype'
  | 'ssh-agent'

export interface ActivityEvent {
  id: string
  kind: ActivityKind
  at: string
  detail: string
  host?: string
}

export interface EncryptedActivityRecord {
  id: string
  data: Sealed
  createdAt: string
  clock?: RecordClock
}

/**
 * Entrée déchiffrée de l’historique du générateur. Le mot de passe reste dans
 * le contenu chiffré du coffre ; l’interface ne l’affiche que sur demande.
 */
export type GeneratorHistoryState = 'available' | 'used' | 'deleted'

export interface GeneratorHistoryEntry {
  id: string
  password: string
  /** Domaine associé, si le générateur a été ouvert depuis un site. */
  domain?: string
  createdAt: string
  state: GeneratorHistoryState
  stateAt?: string
  /** Élément dans lequel l’entrée a été enregistrée. */
  itemId?: string
}

/** Enregistrement chiffré d’une entrée de l’historique du générateur. */
export interface EncryptedGeneratorRecord {
  id: string
  data: Sealed
  createdAt: string
  clock?: RecordClock
}

/**
 * Services d’alias effectivement utilisables par cette version. Le nom de
 * fil (EncryptedAliasKeyRecord.service) est une chaîne bornée plus large :
 * une version plus récente peut y inscrire un service inconnu ici, qui doit
 * alors être conservé tel quel (voir isKnownAliasKeyService).
 */
export const ALIAS_KEY_SERVICES = ['simplelogin', 'addy'] as const
export type AliasKeyService = (typeof ALIAS_KEY_SERVICES)[number]

/** Vrai si le nom de fil désigne un service connu de cette version. */
export function isKnownAliasKeyService(service: string): service is AliasKeyService {
  return (ALIAS_KEY_SERVICES as readonly string[]).includes(service)
}

export interface EncryptedAliasKeyRecord {
  /** Nom de fil du service ([a-z0-9-]{1,32}), inconnu admis. */
  service: string
  data: Sealed
  createdAt: string
  clock?: RecordClock
}

/** Identifiants WebDAV en clair : en mémoire seulement, jamais persistés tels quels. */
export interface WebDavCredentials {
  url: string
  username: string
  password: string
}

/** Identifiants WebDAV chiffrés par la clé maîtresse (patron `aliasKeys`). */
export interface EncryptedWebDavCredentialsRecord {
  data: Sealed
  createdAt: string
  updatedAt: string
  clock?: RecordClock
}

/** Champ d’un modèle d’élément personnalisé. */
export type TemplateFieldType = 'text' | 'secret' | 'url' | 'date' | 'multiline'

export interface TemplateField {
  id: string
  label: string
  type: TemplateFieldType
  required?: boolean
  fillable?: boolean
}

/** Modèle d’élément personnalisé, chiffré avec une clé dédiée. */
export interface ItemTemplate {
  id: string
  name: string
  icon: string
  /** Type d’élément créé depuis ce modèle ; « note » pour les anciens modèles. */
  type?: ItemType
  fields: TemplateField[]
  createdAt: string
  updatedAt: string
}

export interface EncryptedTemplateRecord {
  id: string
  key: Sealed
  content: Sealed
  createdAt: string
  updatedAt: string
  clock?: RecordClock
}

/**
 * Version précédente du contenu d’un élément, chiffrée avec la clé de cet
 * élément et une AAD propre à la version.
 */
export interface EncryptedVersionRecord {
  id: string
  itemId: string
  vaultId: string
  content: Sealed
  createdAt: string
}

/**
 * Enveloppe de récupération optionnelle.
 *
 * La phrase de récupération dérive une clé qui scelle `key` (clé de récupération
 * aléatoire). Cette même clé est scellée une seconde fois par la clé maîtresse
 * (`guard`) afin que l’application puisse maintenir l’enveloppe sans redemander
 * la phrase, par exemple à l’ajout d’un coffre ou au changement de mot de passe.
 * Chaque clé de coffre est ensuite scellée par la clé de récupération.
 */
export interface RecoveryWrap {
  vaultId: string
  key: Sealed
}

export interface RecoveryEnvelope {
  version: 1
  /** Paramètres Argon2id propres à la phrase de récupération. */
  kdf: KdfParams
  createdAt: string
  key: Sealed
  guard: Sealed
  wraps: RecoveryWrap[]
  /** Clés des modèles, scellées par la clé de récupération. */
  templateWraps?: Array<{ templateId: string; key: Sealed }>
}

/** Part d’accès d’urgence enveloppée pour un contact. */
export interface EmergencyShare {
  contact: PublicSharingIdentity
  sealed: SealedShareKey
}

/** Accès d’urgence immédiat pour un contact unique. */
export interface EmergencyImmediateRecord {
  version: 1
  mode: 'immediate'
  contact: PublicSharingIdentity
  sealed: SealedShareKey
  createdAt: string
}

/** Accès d’urgence Shamir : chaque part est enveloppée pour un contact. */
export interface EmergencyShamirRecord {
  version: 1
  mode: 'shamir'
  threshold: number
  total: number
  shares: EmergencyShare[]
  createdAt: string
}

export type EmergencyAccessRecord = EmergencyImmediateRecord | EmergencyShamirRecord

/** Membre associé à un coffre partagé, sans clé privée. */
export interface VaultSharingMember {
  encryptionPublicKey: string
  signingPublicKey: string
  fingerprint: string
  role: ShareRole
}

/** Identité de partage persistée : clés publiques en clair, privées scellées. */
export interface SealedSharingIdentity {
  version: 1
  encryptionPublicKey: string
  signingPublicKey: string
  fingerprint: string
  privateKeys: Sealed
  createdAt: string
}

/**
 * Enveloppe de déverrouillage par clé FIDO2/PRF. La clé maîtresse est scellée
 * par une KEK dérivée de la sortie PRF et de l’identifiant du fichier.
 */
export interface PrfEnvelope {
  version: 1
  /** Identifiant de credential WebAuthn, base64url. */
  credentialId: string
  /** Sel PRF, base64 standard. */
  salt: string
  createdAt: string
  wrap: Sealed
}

/**
 * Suppression définitive conservée en clair pour que les autres appareils
 * puissent la rejouer lors d’une fusion. Le contenu supprimé n’est plus présent.
 */
export interface VaultTombstone {
  kind: 'item' | 'vault' | 'template'
  id: string
  deletedAt: string
}

/**
 * MAC global du fichier. `key` est une clé HMAC aléatoire scellée par la clé
 * maîtresse ; `mac` couvre un manifeste canonique de tous les enregistrements.
 */
export interface VaultIntegrity {
  mac: string
  key: Sealed
}

/** Plus haute révision vue pour un fichier, conservée hors du fichier. */
export interface VaultRevisionState {
  fileId: string
  revision: number
  updatedAt: string
}

/**
 * Format de fichier `.coffre` (versions 1 à 4).
 *
 * Tout le contenu (noms des coffres, éléments, identifiants de connexion, notes,
 * historique) est chiffré. Seuls les identifiants aléatoires, les dates, les
 * paramètres KDF et, si elle est configurée, l’enveloppe de récupération sont
 * visibles. Les fichiers versions 1 et 2 restent lisibles et sont migrés à
 * l’écriture.
 *
 * La version 4 ajoute les champs `writer`, `revision`, `keyEpoch`, `tombstones`
 * et `integrity`. Ils sont absents d’un fichier antérieur ; la première
 * écriture le migre.
 */
export interface VaultFile {
  format: 'coffre'
  version: 1 | 2 | 3 | 4
  id: string
  createdAt: string
  updatedAt: string
  kdf: KdfParams
  vaults: EncryptedVaultRecord[]
  items: EncryptedItemRecord[]
  attachments: EncryptedAttachmentRecord[]
  versions: EncryptedVersionRecord[]
  /** Modèles d’éléments personnalisés, chiffrés avec le fichier. */
  templates?: EncryptedTemplateRecord[]
  /** Journal d’activité local, chiffré événement par événement. */
  activity?: EncryptedActivityRecord[]
  /** Historique chiffré du générateur, conservé selon la rétention choisie. */
  generatorHistory?: EncryptedGeneratorRecord[]
  /** Clés API des services d’alias, chiffrées par service. */
  aliasKeys?: EncryptedAliasKeyRecord[]
  /** Identifiants WebDAV (S01), chiffrés par la clé maîtresse. Absents par défaut. */
  webdavCredentials?: EncryptedWebDavCredentialsRecord
  recovery?: RecoveryEnvelope
  /** Déverrouillage optionnel par clé de sécurité FIDO2/PRF. */
  prf?: PrfEnvelope
  /** Identité de partage du fichier. */
  sharing?: SealedSharingIdentity
  /** Accès d’urgence optionnel pour un contact. */
  emergency?: EmergencyAccessRecord
  /** Identifiant aléatoire de l’appareil qui a écrit en dernier (v4). */
  writer?: string
  /** Compteur monotone du fichier, incrémenté à chaque écriture (v4). */
  revision?: number
  /** Époque des clés, incrémentée à chaque rotation (v4). */
  keyEpoch?: number
  /** Suppressions définitives récentes, pour la synchronisation (v4). */
  tombstones?: VaultTombstone[]
  /** MAC global (v4). */
  integrity?: VaultIntegrity
}

import type {
  PublicSharingIdentity,
  SealedShareKey,
  ShareRole,
} from './sharing'

export interface VaultSummary {
  id: string
  name: string
  /** Rôle appliqué aux mutations locales. */
  role: ShareRole
  adminFingerprint?: string
  createdAt: string
  updatedAt: string
  itemCount: number
}

export type VaultStatus = 'loading' | 'empty' | 'locked' | 'unlocked' | 'error'

export type ThemePreference = 'dark' | 'light' | 'system'

/**
 * U12 : densité d'affichage de la liste. Réglage d'interface local à
 * l'appareil (jamais dans le format .coffre) ; « comfortable » est
 * l'affichage historique, « compact » ne passe jamais sous les minima
 * tactiles existants (44 px sur la ligne).
 */
export type DensityPreference = 'comfortable' | 'compact'

/**
 * U12 : taille du texte de l'interface, trois pas bornés appliqués par
 * variable CSS à la racine. Réglage local ; « standard » est l'affichage
 * historique.
 */
export type TextSizePreference = 'standard' | 'large' | 'xlarge'

export interface AppSettings {
  /** Langue de l’interface et des dates. */
  language: 'fr' | 'en' | 'es'
  theme: ThemePreference
  /** U12 : densité de la liste (locale, sans effet sur le format). */
  density: DensityPreference
  /** U12 : taille du texte (locale, sans effet sur le format). */
  textSize: TextSizePreference
  /** Ajouter les séparateurs des IBAN, cartes, téléphones et codes de routage. */
  autoFormat: boolean
  autoLockMinutes: number
  clipboardClearSeconds: number
  lockOnHide: boolean
  /** Desktop : verrouiller lorsque la fenêtre perd le focus. */
  lockOnFocusLoss: boolean
  /** Desktop : verrouiller lorsque la session du système se verrouille. */
  lockOnSystemLock: boolean
  /** Desktop : verrouiller à la mise en veille. */
  lockOnSleep: boolean
  /** Desktop : garder l’application dans la barre de menus à la fermeture. */
  trayKeepOnClose: boolean
  /**
   * Desktop : comportement du raccourci global de recherche rapide.
   * 'mini' (défaut U23) ouvre la mini-fenêtre ; 'classic' ramène la fenêtre
   * principale et focalise sa recherche. Énumération non secrète.
   */
  quickSearchMode: 'mini' | 'classic'
  /** Desktop : démarrer Coffre à l’ouverture de session, verrouillé et masqué. */
  launchAtLogin: boolean
  /** Durée de conservation de la corbeille ; 0 = jamais purger automatiquement. */
  trashRetentionDays: number
  /** Durée de conservation de l’historique du générateur ; 0 = désactivé. */
  generatorHistoryRetentionDays: number
  /**
   * C12 : modèles de générateur par site (domaine enregistré → options).
   * Réglage local de l’appareil, relu et borné dans `settings.ts` ;
   * absent dans un ancien réglage = aucun modèle. Aucun secret.
   */
  generatorSiteModels: GeneratorSiteModel[]
  /**
   * C03 : modèles d’éléments locaux (structure seule, aucune valeur).
   * Réglage local de l’appareil, relu et borné dans settings.ts ; absent
   * dans un ancien réglage = aucun modèle. Jamais synchronisés.
   */
  itemTemplates: LocalItemTemplate[]
  /** Desktop : mémoriser la clé maîtresse dans le trousseau du système. */
  keychainUnlock: boolean
  /** Desktop macOS/Windows : déverrouiller par biométrie (Touch ID ou Windows Hello). */
  biometricUnlock: boolean
  /**
   * Android : publier les connexions au service de remplissage système.
   * Désactivé par défaut, comme toute fonction qui expose des secrets hors de
   * la fenêtre du coffre.
   */
  androidAutofill: boolean
  /**
   * Android : publier les passkeys au fournisseur Credential Manager.
   * Désactivé par défaut ; les clés privées restent en mémoire dans Rust.
   */
  androidPasskeys: boolean
  /**
   * Android : bloquer les captures d’écran et l’enregistrement avec
   * `FLAG_SECURE`. Actif par défaut ; le réglage natif est mémorisé pour
   * s’appliquer dès le démarrage.
   */
  androidSecureScreen: boolean
  /** Afficher des notifications locales pour les échéances proches. */
  expiryNotifications: boolean
  /** Vérifier les mots de passe dans les fuites connues, en k-anonymat. */
  breachCheck: boolean
  /**
   * P21 : signaler les connexions portant à la fois un mot de passe et un
   * secret TOTP dans le même élément. Désactivé par défaut ; réglage local,
   * sans effet sur le score de sécurité ni sur le format du fichier.
   */
  passwordTotpColocationAlert: boolean
  /**
   * O03 : diagnostics locaux opt-in. Désactivé par défaut ; quand il est
   * actif, l’utilisateur peut générer à la demande un instantané JSON
   * allowlisté, téléchargé localement. Aucun envoi réseau dans aucun cas,
   * rien n’est écrit dans le fichier `.coffre`.
   */
  diagnosticsEnabled: boolean
  /** Sauvegardes planifiées : désactivées, quotidiennes ou hebdomadaires. */
  backupFrequency: 'off' | 'daily' | 'weekly'
  /** Dossier cible des sauvegardes sur desktop. */
  backupFolder: string
  backupRetentionDaily: number
  backupRetentionWeekly: number
  backupRetentionMonthly: number
  /** Dernière exécution planifiée, réussie ou non. */
  backupLastRunAt: string | null
  /** Dernière sauvegarde réussie. */
  backupLastSuccessAt: string | null
  /** Code d’erreur stable, jamais un chemin ni un secret. */
  backupLastError: string | null
  /**
   * Desktop : recherche des mises à jour. Désactivée par défaut, comme toute
   * fonction réseau ; « Rechercher maintenant » reste disponible.
   */
  updateCheck: 'off' | 'launch' | 'daily' | 'weekly' | 'continuous'
  /** Canal suivi : versions publiées, ou aussi les préversions. */
  updateChannel: 'stable' | 'beta'
  /** Télécharger en arrière-plan dès qu’une mise à jour est trouvée. */
  updateAutoDownload: boolean
  /** Afficher une notification système quand une mise à jour est trouvée. */
  updateNotify: boolean
  /** Installer après confirmation, ou à la fermeture de Coffre. */
  updateInstallMode: 'ask' | 'on-quit'
  /** Version que l’utilisateur a choisi d’ignorer. */
  updateSkippedVersion: string | null
  /** Dernière vérification réussie (ISO). */
  updateLastCheckAt: string | null
}

export const DEFAULT_SETTINGS: AppSettings = {
  language: 'fr',
  theme: 'light',
  density: 'comfortable',
  textSize: 'standard',
  autoFormat: true,
  autoLockMinutes: 5,
  clipboardClearSeconds: 30,
  lockOnHide: true,
  lockOnFocusLoss: false,
  lockOnSystemLock: true,
  lockOnSleep: true,
  trayKeepOnClose: true,
  quickSearchMode: 'mini',
  launchAtLogin: false,
  trashRetentionDays: 30,
  generatorHistoryRetentionDays: 7,
  generatorSiteModels: [],
  itemTemplates: [],
  keychainUnlock: false,
  biometricUnlock: false,
  androidAutofill: false,
  androidPasskeys: false,
  androidSecureScreen: true,
  expiryNotifications: false,
  breachCheck: false,
  passwordTotpColocationAlert: false,
  diagnosticsEnabled: false,
  backupFrequency: 'off',
  backupFolder: '',
  backupRetentionDaily: 7,
  backupRetentionWeekly: 4,
  backupRetentionMonthly: 12,
  backupLastRunAt: null,
  backupLastSuccessAt: null,
  backupLastError: null,
  updateCheck: 'off',
  updateChannel: 'stable',
  updateAutoDownload: false,
  updateNotify: false,
  updateInstallMode: 'ask',
  updateSkippedVersion: null,
  updateLastCheckAt: null,
}

export function isItemType(value: unknown): value is ItemType {
  return typeof value === 'string' && (ITEM_TYPES as readonly string[]).includes(value)
}

export function isCustomFieldType(value: unknown): value is CustomFieldType {
  return (
    typeof value === 'string' &&
    (CUSTOM_FIELD_TYPES as readonly string[]).includes(value)
  )
}

export function emptyDraft(type: ItemType, vaultId: string): ItemDraft {
  const base = {
    vaultId,
    type,
    title: '',
    favorite: false,
    notes: '',
    tags: [],
    customFields: [],
    attachments: [],
    relatedIds: [],
    deletedAt: null,
    expiresAt: '',
  }

  switch (type) {
    case 'login':
      return { ...base, type: 'login', username: '', password: '', urls: [''], totp: '' }
    case 'note':
      return { ...base, type: 'note' }
    case 'card':
      return {
        ...base,
        type: 'card',
        cardholder: '',
        number: '',
        expiry: '',
        cvc: '',
        pin: '',
        brand: '',
      }
    case 'identity':
      return {
        ...base,
        type: 'identity',
        firstName: '',
        lastName: '',
        email: '',
        phone: '',
        address: '',
        city: '',
        postalCode: '',
        country: '',
        birthDate: '',
        passportExpiry: '',
        idCardExpiry: '',
        licenseExpiry: '',
      }
    case 'bank-account':
      return {
        ...base,
        type: 'bank-account',
        username: '',
        password: '',
        urls: [''],
        accountHolder: '',
        bankName: '',
        iban: '',
        swift: '',
        accountNumber: '',
        routingNumber: '',
        branch: '',
        currency: '',
        cardholder: '',
        cardNumber: '',
        cardExpiry: '',
        cardCvc: '',
        cardPin: '',
        cardBrand: '',
      }
    case 'passkey':
      return {
        ...base,
        type: 'passkey',
        rpId: '',
        userHandle: '',
        userName: '',
        credentialId: '',
        privateKey: '',
        publicKeyCose: '',
        signCount: 0,
      }
    case 'ssh-key':
      return {
        ...base,
        type: 'ssh-key',
        privateKey: '',
        publicKey: '',
        fingerprint: '',
        comment: '',
      }
    case 'wifi':
      return {
        ...base,
        type: 'wifi',
        ssid: '',
        password: '',
        security: 'WPA',
        hidden: false,
      }
    case 'api-credential':
      return {
        ...base,
        type: 'api-credential',
        keyId: '',
        secret: '',
        environment: '',
        endpoint: '',
      }
    case 'software-license':
      return {
        ...base,
        type: 'software-license',
        licenseKey: '',
        licensedTo: '',
        version: '',
        website: '',
        purchaseDate: '',
      }
    case 'document':
      return {
        ...base,
        type: 'document',
        documentKind: 'other',
        issuer: '',
        documentNumber: '',
        issuedAt: '',
      }
    case 'recovery-codes':
      return { ...base, type: 'recovery-codes', codes: [] }
  }
}

export function itemSubtitle(item: VaultItem): string {
  switch (item.type) {
    case 'login':
      return item.username || item.urls.find(Boolean) || 'Connexion'
    case 'note':
      return item.notes.replace(/\s+/g, ' ').trim().slice(0, 80) || 'Note sécurisée'
    case 'card':
      return item.number ? `•••• ${item.number.replace(/\s/g, '').slice(-4)}` : 'Carte bancaire'
    case 'identity': {
      const name = [item.firstName, item.lastName].filter(Boolean).join(' ')
      return name || item.email || 'Identité'
    }
    case 'bank-account': {
      const iban = item.iban.replace(/\s+/g, '')
      const card = item.cardNumber.replace(/\s+/g, '')
      const masked =
        iban.length > 4
          ? `•••• ${iban.slice(-4)}`
          : card.length > 4
            ? `•••• ${card.slice(-4)}`
            : ''
      const label =
        [item.bankName || item.cardBrand, masked].filter(Boolean).join(' · ') ||
        'Compte et carte'
      return item.username ? `${label} · ${item.username}` : label
    }
    case 'passkey':
      return item.userName || item.rpId || 'Passkey'
    case 'ssh-key':
      return item.comment || item.fingerprint || 'Clé SSH'
    case 'wifi':
      return item.ssid || 'Wi-Fi'
    case 'api-credential':
      return item.keyId || item.environment || 'Identifiant d’API'
    case 'software-license':
      return item.licensedTo || item.version || 'Licence logicielle'
    case 'document':
      return item.issuer || item.documentNumber || 'Document'
    case 'recovery-codes': {
      const remaining = item.codes.filter((code) => !code.usedAt).length
      return remaining === 0
        ? 'Aucun code restant'
        : `${remaining} code${remaining > 1 ? 's' : ''} restant${remaining > 1 ? 's' : ''}`
    }
  }
}

export function itemTypeLabel(type: ItemType): string {
  switch (type) {
    case 'login':
      return 'Connexion'
    case 'note':
      return 'Note'
    case 'card':
      return 'Carte'
    case 'identity':
      return 'Identité'
    case 'bank-account':
      return 'Compte et carte'
    case 'passkey':
      return 'Passkey'
    case 'ssh-key':
      return 'Clé SSH'
    case 'wifi':
      return 'Wi-Fi'
    case 'api-credential':
      return 'Identifiant d’API'
    case 'software-license':
      return 'Licence logicielle'
    case 'document':
      return 'Document'
    case 'recovery-codes':
      return 'Codes de secours'
  }
}
