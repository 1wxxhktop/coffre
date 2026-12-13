/**
 * Lecture d’un export Bitwarden « protégé par mot de passe ».
 *
 * Format retenu (sources publiques, voir la PR E06) :
 *  - documentation Bitwarden « Encrypted Exports » :
 *    https://bitwarden.com/help/encrypted-export/ ;
 *  - clients Bitwarden publiés (libs/tools/export-vault-core,
 *    libs/legacy-crypto) et SDK `bitwarden_crypto` : sérialisation
 *    EncString, dérivation KDF, extension HKDF-Expand.
 *
 * Le fichier externe ressemble à :
 * { encrypted: true, passwordProtected: true, salt, kdfType: 0|1,
 *   kdfIterations, kdfMemory?, kdfParallelism?,
 *   encKeyValidation_DO_NOT_EDIT, data }
 * où `data` est l’export JSON Bitwarden habituel (celui qu’importe
 * `parseImport`) chiffré par une clé dérivée du mot de passe dédié de
 * l’export — jamais du mot de passe maître du coffre Coffre.
 *
 * Dérivation : PBKDF2-SHA256, ou Argon2id avec le sel SHA-256 de la chaîne
 * base64 du fichier (le sel n’est pas décodé). La clé KDF de 32 octets est
 * étirée par HKDF-Expand (RFC 5869, info « enc » puis « mac ») en une clé
 * AES-256-CBC et une clé HMAC-SHA-256. Chaque EncString (type 2) vaut
 * « 2.<iv>|<ciphertext>|<mac> » en base64, avec mac = HMAC(iv || ciphertext).
 *
 * Toutes les bornes (paramètres KDF, longueurs du sel et des EncString,
 * taille du mot de passe) sont validées AVANT la moindre dérivation
 * coûteuse : un fichier piégé ne peut pas déclencher une KDF géante.
 * Le déchiffrement a lieu en mémoire seulement ; rien n’est journalisé et
 * aucun réseau n’est utilisé.
 *
 * L’export chiffré « lié au compte » (encrypted: true sans
 * passwordProtected, chiffré par la clé du compte ou d’une organisation)
 * ne peut pas être lu avec un mot de passe : il est refusé avec un
 * message explicite.
 */

import { argon2id } from 'hash-wasm'
import { equalBytes, fromBase64, hmacSha256, sha256, utf8, wipe } from './crypto'
import { ImportError } from './import'

export type BitwardenEncryptedKind = 'password-protected' | 'account-restricted'

export type BitwardenKdfConfig =
  | { type: 'pbkdf2'; iterations: number }
  | { type: 'argon2id'; iterations: number; memoryMiB: number; parallelism: number }

/**
 * Bornes appliquées aux paramètres lus dans le fichier, avant dérivation.
 * PBKDF2 : 5 000 (minimum du SDK Bitwarden) à 2 000 000 itérations (maximum
 * serveur Bitwarden ; les exports historiques à 100 000 passent).
 * Argon2id : plages publiées par Bitwarden (itérations 2–10, mémoire
 * 16–1024 Mio, parallélisme 1–16), resserrées côté mémoire à 256 Mio —
 * le plafond déjà appliqué aux KDF de Coffre — pour protéger l’appareil.
 */
export const BITWARDEN_KDF_LIMITS = {
  pbkdf2: { minIterations: 5_000, maxIterations: 2_000_000 },
  argon2id: {
    minIterations: 2,
    maxIterations: 10,
    minMemoryMiB: 16,
    maxMemoryMiB: 256,
    minParallelism: 1,
    maxParallelism: 16,
  },
  saltBytes: 16,
  passwordMaxBytes: 4_096,
  maxCiphertextBytes: 32 * 1024 * 1024,
} as const

const ACCOUNT_MESSAGE =
  'Cet export Bitwarden est chiffré avec la clé du compte Bitwarden (ou de l’organisation) : ' +
  'Coffre ne peut pas le lire. Dans Bitwarden, exportez plutôt au format JSON protégé ' +
  'par un mot de passe dédié, qui se déchiffre avec ce mot de passe seul.'

const VALIDATION_ERROR =
  'Mot de passe de l’export Bitwarden incorrect ou export corrompu : déchiffrement refusé.'

const DATA_ERROR =
  'Export Bitwarden modifié ou corrompu (MAC invalide) : déchiffrement refusé.'

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function isStrictBase64(value: string): boolean {
  return value.length > 0 && value.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(value)
}

function decodeBase64(value: string, label: string): Uint8Array {
  if (!isStrictBase64(value)) {
    throw new ImportError(label + ' illisible (base64 invalide).')
  }
  try {
    return fromBase64(value)
  } catch {
    throw new ImportError(label + ' illisible (base64 invalide).')
  }
}

/**
 * Classe un texte JSON : export Bitwarden chiffré protégé par mot de passe,
 * export chiffré lié au compte, ou autre chose (null). N’effectue aucun
 * déchiffrement.
 */
export function bitwardenEncryptedKind(text: string): BitwardenEncryptedKind | null {
  if (!text.trimStart().startsWith('{')) return null
  let data: unknown
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, '').trim())
  } catch {
    return null
  }
  if (!isRecord(data) || data.encrypted !== true) return null
  // Marqueurs d'un export Bitwarden chiffré ; sans eux (autre
  // gestionnaire chiffré), ne pas classer : le détecteur d'import
  // générique produit alors le refus adapté à ce gestionnaire.
  const hasBwMarkers =
    typeof data.salt === 'string' ||
    typeof data.encKeyValidation_DO_NOT_EDIT === 'string' ||
    (typeof data.data === 'string' &&
      ('kdfIterations' in data || 'kdfType' in data || 'passwordProtected' in data))
  if (!hasBwMarkers) return null
  return data.passwordProtected === true ? 'password-protected' : 'account-restricted'
}

function assertIntegerInRange(label: string, value: unknown, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new ImportError(
      'Paramètres de dérivation de l’export Bitwarden hors limites acceptées par Coffre (' + label + ').',
    )
  }
  return value
}

/** Valide une configuration KDF contre BITWARDEN_KDF_LIMITS. */
export function validateBitwardenKdfConfig(config: BitwardenKdfConfig): void {
  if (config.type === 'pbkdf2') {
    assertIntegerInRange(
      'itérations PBKDF2',
      config.iterations,
      BITWARDEN_KDF_LIMITS.pbkdf2.minIterations,
      BITWARDEN_KDF_LIMITS.pbkdf2.maxIterations,
    )
    return
  }
  const limits = BITWARDEN_KDF_LIMITS.argon2id
  assertIntegerInRange('itérations Argon2id', config.iterations, limits.minIterations, limits.maxIterations)
  assertIntegerInRange('mémoire Argon2id', config.memoryMiB, limits.minMemoryMiB, limits.maxMemoryMiB)
  assertIntegerInRange(
    'parallélisme Argon2id',
    config.parallelism,
    limits.minParallelism,
    limits.maxParallelism,
  )
}

/**
 * Dérive les 32 octets de clé KDF selon la configuration Bitwarden.
 * Le sel est la chaîne du fichier telle quelle (base64 non décodé) ;
 * pour Argon2id, Bitwarden utilise le SHA-256 de cette chaîne comme sel.
 * Les bornes sont vérifiées avant tout calcul coûteux.
 */
export async function deriveBitwardenKdfKey(
  password: string,
  salt: string,
  config: BitwardenKdfConfig,
): Promise<Uint8Array> {
  validateBitwardenKdfConfig(config)
  if (typeof salt !== 'string' || salt.length === 0 || utf8(salt).length > 256) {
    throw new ImportError('Sel de l’export Bitwarden invalide.')
  }

  const passwordBytes = utf8(password)
  try {
    if (config.type === 'pbkdf2') {
      const key = await crypto.subtle.importKey(
        'raw',
        passwordBytes as BufferSource,
        { name: 'PBKDF2' },
        false,
        ['deriveBits'],
      )
      return new Uint8Array(
        await crypto.subtle.deriveBits(
          {
            name: 'PBKDF2',
            hash: 'SHA-256',
            salt: utf8(salt) as BufferSource,
            iterations: config.iterations,
          },
          key,
          256,
        ),
      )
    }

    const saltHash = await sha256(utf8(salt))
    try {
      return await argon2id({
        password: passwordBytes,
        salt: saltHash,
        memorySize: config.memoryMiB * 1024,
        iterations: config.iterations,
        parallelism: config.parallelism,
        hashLength: 32,
        outputType: 'binary',
      })
    } finally {
      wipe(saltHash)
    }
  } finally {
    wipe(passwordBytes)
  }
}

/**
 * Étire une clé KDF de 32 octets en clé de chiffrement et clé MAC par
 * HKDF-Expand (RFC 5869 §2.3) avec les infos « enc » et « mac ».
 */
export async function stretchBitwardenKey(
  material: Uint8Array,
): Promise<{ encKey: Uint8Array; macKey: Uint8Array }> {
  if (material.length !== 32) {
    throw new ImportError('Clé de dérivation Bitwarden invalide (32 octets attendus).')
  }
  const expand = async (info: string): Promise<Uint8Array> => {
    const message = new Uint8Array([...utf8(info), 1])
    try {
      return await hmacSha256(material, message)
    } finally {
      wipe(message)
    }
  }
  const encKey = await expand('enc')
  try {
    const macKey = await expand('mac')
    return { encKey, macKey }
  } catch (error) {
    wipe(encKey)
    throw error
  }
}

interface ParsedEncString {
  iv: Uint8Array
  ciphertext: Uint8Array
  mac: Uint8Array
}

/** Analyse et borne une EncString de type 2, sans rien déchiffrer. */
function parseEncString(value: unknown, label: string): ParsedEncString {
  if (typeof value !== 'string' || value.length === 0 || value.length > 64_000_000) {
    throw new ImportError(label + ' illisible (chaîne absente ou trop longue).')
  }
  if (!value.startsWith('2.')) {
    throw new ImportError(label + ' illisible (type de chiffrement Bitwarden non pris en charge).')
  }
  const parts = value.slice(2).split('|')
  if (parts.length !== 3) {
    throw new ImportError(label + ' illisible (format « type.iv|ciphertext|mac » attendu).')
  }
  const iv = decodeBase64(parts[0], label)
  const ciphertext = decodeBase64(parts[1], label)
  const mac = decodeBase64(parts[2], label)
  if (iv.length !== 16) {
    throw new ImportError(label + ' illisible (vecteur d’initialisation de 16 octets attendu).')
  }
  if (mac.length !== 32) {
    throw new ImportError(label + ' illisible (MAC de 32 octets attendu).')
  }
  if (
    ciphertext.length === 0 ||
    ciphertext.length % 16 !== 0 ||
    ciphertext.length > BITWARDEN_KDF_LIMITS.maxCiphertextBytes
  ) {
    throw new ImportError(label + ' illisible (ciphertext hors bornes).')
  }
  return { iv, ciphertext, mac }
}

async function decryptEncString(
  parsed: ParsedEncString,
  encKey: Uint8Array,
  macKey: Uint8Array,
  failureMessage: string,
): Promise<Uint8Array> {
  const macData = new Uint8Array(parsed.iv.length + parsed.ciphertext.length)
  macData.set(parsed.iv)
  macData.set(parsed.ciphertext, parsed.iv.length)
  const computedMac = await hmacSha256(macKey, macData)
  wipe(macData)
  const macOk = equalBytes(computedMac, parsed.mac)
  wipe(computedMac)
  if (!macOk) throw new ImportError(failureMessage)

  const key = await crypto.subtle.importKey(
    'raw',
    encKey as BufferSource,
    { name: 'AES-CBC' },
    false,
    ['decrypt'],
  )
  try {
    return new Uint8Array(
      await crypto.subtle.decrypt(
        { name: 'AES-CBC', iv: parsed.iv as BufferSource },
        key,
        parsed.ciphertext as BufferSource,
      ),
    )
  } catch {
    throw new ImportError(failureMessage)
  }
}

const UUID_V4_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function decodeUtf8Strict(bytes: Uint8Array, failureMessage: string): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw new ImportError(failureMessage)
  }
}

interface ProtectedExportFile {
  salt: string
  config: BitwardenKdfConfig
  validation: ParsedEncString
  data: ParsedEncString
}

/**
 * Lit et borne le fichier externe : JSON, sel (16 octets décodés),
 * configuration KDF complète et les deux EncString sont entièrement
 * validés ici, avant la moindre dérivation coûteuse.
 */
function parseProtectedExport(text: string): ProtectedExportFile {
  let data: unknown
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, '').trim())
  } catch {
    throw new ImportError('Fichier JSON illisible (export Bitwarden protégé attendu).')
  }
  if (!isRecord(data) || data.encrypted !== true) {
    throw new ImportError('Ce fichier n’est pas un export Bitwarden chiffré.')
  }
  if (data.passwordProtected !== true) {
    throw new ImportError(ACCOUNT_MESSAGE)
  }

  if (typeof data.salt !== 'string' || data.salt.length > 64) {
    throw new ImportError('Sel de l’export Bitwarden invalide.')
  }
  const saltBytes = decodeBase64(data.salt, 'Sel de l’export Bitwarden')
  if (saltBytes.length !== BITWARDEN_KDF_LIMITS.saltBytes) {
    throw new ImportError(
      'Sel de l’export Bitwarden invalide (16 octets attendus, reçu ' + saltBytes.length + ').',
    )
  }
  wipe(saltBytes)

  let config: BitwardenKdfConfig
  if (data.kdfType === 0) {
    config = {
      type: 'pbkdf2',
      iterations: assertIntegerInRange(
        'itérations PBKDF2',
        data.kdfIterations,
        BITWARDEN_KDF_LIMITS.pbkdf2.minIterations,
        BITWARDEN_KDF_LIMITS.pbkdf2.maxIterations,
      ),
    }
  } else if (data.kdfType === 1) {
    const limits = BITWARDEN_KDF_LIMITS.argon2id
    config = {
      type: 'argon2id',
      iterations: assertIntegerInRange('itérations Argon2id', data.kdfIterations, limits.minIterations, limits.maxIterations),
      memoryMiB: assertIntegerInRange('mémoire Argon2id', data.kdfMemory, limits.minMemoryMiB, limits.maxMemoryMiB),
      parallelism: assertIntegerInRange('parallélisme Argon2id', data.kdfParallelism, limits.minParallelism, limits.maxParallelism),
    }
  } else {
    throw new ImportError('Type de dérivation Bitwarden non pris en charge (kdfType).')
  }

  return {
    salt: data.salt,
    config,
    validation: parseEncString(data.encKeyValidation_DO_NOT_EDIT, 'Validation de clé Bitwarden'),
    data: parseEncString(data.data, 'Données de l’export Bitwarden'),
  }
}

/**
 * Déchiffre un export Bitwarden protégé par un mot de passe et rend le
 * JSON clair en mémoire (à passer ensuite à `parseImport`). Le mot de
 * passe est celui choisi pour l’export dans Bitwarden, distinct du mot
 * de passe maître du coffre Coffre. Aucun réseau, aucun journal.
 */
export async function decryptBitwardenPasswordExport(
  text: string,
  password: string,
): Promise<string> {
  if (typeof password !== 'string' || password.length === 0) {
    throw new ImportError('Saisissez le mot de passe dédié de l’export Bitwarden.')
  }
  if (utf8(password).length > BITWARDEN_KDF_LIMITS.passwordMaxBytes) {
    throw new ImportError(
      'Mot de passe dédié de l’export Bitwarden trop long (4096 octets maximum).',
    )
  }

  // Bornes et formats entièrement validés avant la dérivation.
  const file = parseProtectedExport(text)

  const material = await deriveBitwardenKdfKey(password, file.salt, file.config)
  let encKey: Uint8Array | undefined
  let macKey: Uint8Array | undefined
  try {
    const stretched = await stretchBitwardenKey(material)
    encKey = stretched.encKey
    macKey = stretched.macKey

    // Validation de la clé : un mauvais mot de passe échoue ici, avant
    // même de toucher aux données.
    const validationBytes = await decryptEncString(
      file.validation,
      encKey,
      macKey,
      VALIDATION_ERROR,
    )
    let validationText: string
    try {
      validationText = decodeUtf8Strict(validationBytes, VALIDATION_ERROR)
    } finally {
      wipe(validationBytes)
    }
    if (!UUID_V4_RE.test(validationText.trim())) {
      throw new ImportError(VALIDATION_ERROR)
    }

    const clearBytes = await decryptEncString(file.data, encKey, macKey, DATA_ERROR)
    try {
      const clear = decodeUtf8Strict(clearBytes, DATA_ERROR)
      if (!clear.trimStart().startsWith('{')) {
        throw new ImportError(DATA_ERROR)
      }
      return clear
    } finally {
      wipe(clearBytes)
    }
  } finally {
    wipe(material)
    wipe(encKey)
    wipe(macKey)
    wipe(file.validation.iv)
    wipe(file.validation.ciphertext)
    wipe(file.validation.mac)
    wipe(file.data.iv)
    wipe(file.data.ciphertext)
    wipe(file.data.mac)
  }
}