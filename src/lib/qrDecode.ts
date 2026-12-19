/**
 * Lecture d’un QR code de 2FA depuis une image (U24).
 *
 * Décodage 100 % local : l’image choisie, collée ou déposée par
 * l’utilisateur ne quitte jamais l’appareil, n’est ni journalisée ni
 * stockée. Le secret extrait ne ressort que dans l’URI `otpauth://`
 * rendue à l’appelant, pour remplir le champ TOTP de l’élément en cours
 * d’édition ; aucun message d’erreur ne contient le QR lu ni le secret.
 *
 * jsQR choisi faute de BarcodeDetector disponible en WebKit/Safari (plateforme Tauri macOS visée) : jsQR (Apache-2.0, zéro dépendance) est chargé à la demande, au moment du décodage.
 *
 * chunk paresseux absent du premier écran parsé mais présent au précache du service worker (téléchargé à l'installation du SW, comme les autres chunks paresseux).
 *
 * Les dimensions déclarées dans l’en-tête du fichier sont contrôlées
 * avant tout décodage ; pour les formats non sniffables, le même contrôle
 * est appliqué après création du bitmap (repli explicite).
 */

import { parseTotpUri } from './totp'

/** Taille maximale du fichier image accepté (10 Mio). */
export const MAX_QR_IMAGE_BYTES = 10 * 1024 * 1024
/** Dimension maximale acceptée, en pixels. */
export const MAX_QR_IMAGE_DIMENSION = 6000
/** Nombre maximal de pixels acceptés (16 mégapixels). */
export const MAX_QR_IMAGE_PIXELS = 16_000_000
/**
 * Au-delà, l’image est réduite avant décodage (le refus nommé ci-dessus
 * s’applique avant réduction, sur l’image d’origine).
 */
const MAX_DECODE_DIMENSION = 2400

export type QrImageErrorCode =
  | 'image-too-large'
  | 'image-dimensions-too-large'
  | 'not-an-image'
  | 'image-unreadable'
  | 'no-qr-code'
  | 'not-otpauth'
  | 'invalid-otpauth'

const QR_IMAGE_ERROR_MESSAGES: Record<QrImageErrorCode, string> = {
  'image-too-large': 'Image trop volumineuse pour la lecture d’un QR code.',
  'image-dimensions-too-large':
    'Image trop grande pour la lecture d’un QR code.',
  'not-an-image': 'Le fichier choisi n’est pas une image.',
  'image-unreadable': 'Image illisible.',
  'no-qr-code': 'Aucun QR code lisible dans cette image.',
  'not-otpauth': 'Ce QR code ne contient pas un lien otpauth://.',
  'invalid-otpauth': 'Le QR code contient un lien otpauth:// invalide.',
}

/** Erreur typée de lecture d’image. Le message ne contient jamais le contenu lu. */
export class QrImageError extends Error {
  readonly code: QrImageErrorCode

  constructor(code: QrImageErrorCode) {
    super(QR_IMAGE_ERROR_MESSAGES[code])
    this.name = 'QrImageError'
    this.code = code
  }
}

/** Aperçu d’un QR TOTP lu : ni le secret ni l’URI complète à afficher. */
export interface QrTotpPreview {
  uri: string
  issuer: string
  account: string
}

function assertImageBounds(width: number, height: number): void {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width <= 0 ||
    height <= 0
  ) {
    throw new QrImageError('image-unreadable')
  }
  if (
    width > MAX_QR_IMAGE_DIMENSION ||
    height > MAX_QR_IMAGE_DIMENSION ||
    width * height > MAX_QR_IMAGE_PIXELS
  ) {
    throw new QrImageError('image-dimensions-too-large')
  }
}

function uint16be(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 8) | bytes[offset + 1]
}
function uint32be(bytes: Uint8Array, offset: number): number {
  return (
    bytes[offset] * 0x1000000 +
    ((bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3])
  )
}
function uint16le(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8)
}
function uint32le(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      bytes[offset + 3] * 0x1000000) >>>
    0
  )
}
function uint24le(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16)
}
function int32le(bytes: Uint8Array, offset: number): number {
  return (
    bytes[offset] |
    (bytes[offset + 1] << 8) |
    (bytes[offset + 2] << 16) |
    (bytes[offset + 3] << 24)
  )
}
function ascii(bytes: Uint8Array, offset: number, length: number): string {
  let out = ''
  for (let i = 0; i < length; i += 1) out += String.fromCharCode(bytes[offset + i])
  return out
}

/**
 * Dimensions déclarées dans l’en-tête d’une image, lues sans la décoder
 * (PNG IHDR, JPEG SOF, GIF, WebP VP8/VP8L/VP8X, BMP). Renvoie null pour un
 * format non sniffable ou un en-tête tronqué : l’appelant applique alors
 * le repli explicite assertImageBounds après création du bitmap.
 */
export function readDeclaredImageDimensions(
  bytes: Uint8Array,
): { width: number; height: number } | null {
  if (
    bytes.length >= 24 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    ascii(bytes, 12, 4) === 'IHDR'
  ) {
    return { width: uint32be(bytes, 16), height: uint32be(bytes, 20) }
  }
  if (
    bytes.length >= 10 &&
    ascii(bytes, 0, 4) === 'GIF8' &&
    (bytes[4] === 0x37 || bytes[4] === 0x39)
  ) {
    return { width: uint16le(bytes, 6), height: uint16le(bytes, 8) }
  }
  if (
    bytes.length >= 21 &&
    ascii(bytes, 0, 4) === 'RIFF' &&
    ascii(bytes, 8, 4) === 'WEBP'
  ) {
    const fourcc = ascii(bytes, 12, 4)
    if (fourcc === 'VP8X' && bytes.length >= 30) {
      return {
        width: uint24le(bytes, 24) + 1,
        height: uint24le(bytes, 27) + 1,
      }
    }
    if (fourcc === 'VP8L' && bytes.length >= 25 && bytes[20] === 0x2f) {
      const packed = uint32le(bytes, 21)
      return {
        width: (packed & 0x3fff) + 1,
        height: ((packed >> 14) & 0x3fff) + 1,
      }
    }
    if (
      fourcc === 'VP8 ' &&
      bytes.length >= 30 &&
      bytes[23] === 0x9d &&
      bytes[24] === 0x01 &&
      bytes[25] === 0x2a
    ) {
      return {
        width: uint16le(bytes, 26) & 0x3fff,
        height: uint16le(bytes, 28) & 0x3fff,
      }
    }
    return null
  }
  if (
    bytes.length >= 26 &&
    bytes[0] === 0x42 &&
    bytes[1] === 0x4d &&
    uint32le(bytes, 14) >= 40
  ) {
    return {
      width: int32le(bytes, 18),
      height: Math.abs(int32le(bytes, 22)),
    }
  }
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2
    while (offset + 1 < bytes.length) {
      if (bytes[offset] !== 0xff) return null
      let markerOffset = offset + 1
      while (markerOffset < bytes.length && bytes[markerOffset] === 0xff) {
        markerOffset += 1
      }
      if (markerOffset >= bytes.length) return null
      const marker = bytes[markerOffset]
      if ((marker >= 0xd0 && marker <= 0xd9) || marker === 0x01) {
        if (marker === 0xd9) return null
        offset = markerOffset + 1
        continue
      }
      if (marker === 0xda) return null
      if (markerOffset + 2 >= bytes.length) return null
      const segmentLength = uint16be(bytes, markerOffset + 1)
      if (segmentLength < 2) return null
      const isSof =
        marker >= 0xc0 &&
        marker <= 0xcf &&
        marker !== 0xc4 &&
        marker !== 0xc8 &&
        marker !== 0xcc
      if (isSof) {
        if (markerOffset + 7 >= bytes.length) return null
        return {
          width: uint16be(bytes, markerOffset + 6),
          height: uint16be(bytes, markerOffset + 4),
        }
      }
      offset = markerOffset + 1 + segmentLength
    }
    return null
  }
  return null
}

/** Paramètres otpauth acceptés depuis un QR code : aucun autre, en un seul exemplaire. */
const QR_TOTP_ALLOWED_PARAMS = new Set([
  'secret',
  'issuer',
  'algorithm',
  'digits',
  'period',
])
/**
 * Valide strictement le texte d’un QR code comme lien TOTP et rend l’URI
 * reconstruite depuis les champs validés — jamais le texte brut lu.
 * Refuse fragment, paramètre inconnu ou dupliqué, chiffres/période non
 * strictement numériques ou hors bornes, et émetteur du paramètre
 * différent de celui du label. Seuls l’émetteur et le compte sont exposés
 * pour l’aperçu ; les erreurs ne recopient ni le texte lu ni le secret.
 */
export function parseQrTotpUri(text: string): QrTotpPreview {
  const uri = text.trim()
  if (!/^otpauth:\/\//i.test(uri)) {
    throw new QrImageError('not-otpauth')
  }
  const invalid = (): never => {
    throw new QrImageError('invalid-otpauth')
  }
  try {
    if (uri.includes('#')) invalid()
    const parsedUrl = new URL(uri)
    if (
      parsedUrl.protocol !== 'otpauth:' ||
      parsedUrl.hostname.toLowerCase() !== 'totp' ||
      parsedUrl.username ||
      parsedUrl.password ||
      parsedUrl.port
    ) {
      invalid()
    }
    const rawQuery = parsedUrl.search.startsWith('?')
      ? parsedUrl.search.slice(1)
      : parsedUrl.search
    if (rawQuery) {
      for (const pair of rawQuery.split('&')) {
        if (pair.indexOf('=') <= 0) invalid()
      }
    }
    const seen = new Set<string>()
    for (const [key] of parsedUrl.searchParams) {
      if (!QR_TOTP_ALLOWED_PARAMS.has(key) || seen.has(key)) invalid()
      seen.add(key)
    }
    for (const key of ['digits', 'period'] as const) {
      const value = parsedUrl.searchParams.get(key)
      if (value !== null && !/^[0-9]+$/.test(value)) invalid()
    }
    const rawLabel = parsedUrl.pathname.replace(/^\/+/, '')
    let label = rawLabel
    try {
      label = decodeURIComponent(rawLabel)
    } catch {
      // Même repli que le parseur partagé : le label brut est conservé.
    }
    const [labelIssuerPart, ...labelAccountParts] = label.split(':')
    const labelIssuer = labelAccountParts.length
      ? labelIssuerPart.trim()
      : ''
    const paramIssuer = parsedUrl.searchParams.get('issuer')?.trim() ?? null
    if (paramIssuer && labelIssuer && paramIssuer !== labelIssuer) invalid()
    const parsed = parseTotpUri(uri)
    const secret = (parsedUrl.searchParams.get('secret') ?? '')
      .replace(/[\s-]/g, '')
      .replace(/=+$/, '')
      .toUpperCase()
    const labelText =
      parsed.issuer && parsed.account
        ? encodeURIComponent(parsed.issuer) +
          ':' +
          encodeURIComponent(parsed.account)
        : encodeURIComponent(parsed.account || parsed.issuer)
    const params = ['secret=' + encodeURIComponent(secret)]
    if (parsed.issuer) {
      params.push('issuer=' + encodeURIComponent(parsed.issuer))
    }
    if (parsedUrl.searchParams.has('algorithm')) {
      const algorithm =
        parsed.algorithm === 'SHA-1'
          ? 'SHA1'
          : parsed.algorithm === 'SHA-256'
            ? 'SHA256'
            : 'SHA512'
      params.push('algorithm=' + algorithm)
    }
    if (parsedUrl.searchParams.has('digits')) {
      params.push('digits=' + String(parsed.digits))
    }
    if (parsedUrl.searchParams.has('period')) {
      params.push('period=' + String(parsed.period))
    }
    return {
      uri: 'otpauth://totp/' + labelText + '?' + params.join('&'),
      issuer: parsed.issuer,
      account: parsed.account,
    }
  } catch (error) {
    if (error instanceof QrImageError) throw error
    throw new QrImageError('invalid-otpauth')
  }
}

/** Décode le texte d’un QR code depuis des pixels RGBA, sur l’appareil. */
export async function decodeQrTextFromPixels(
  data: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): Promise<string> {
  assertImageBounds(width, height)
  if (data.length !== width * height * 4) {
    throw new QrImageError('image-unreadable')
  }
  const { default: jsQR } = await import('jsqr')
  const pixels =
    data instanceof Uint8ClampedArray
      ? data
      : new Uint8ClampedArray(data)
  const decoded = jsQR(pixels, width, height, {
    inversionAttempts: 'attemptBoth',
  })
  if (!decoded?.data) {
    throw new QrImageError('no-qr-code')
  }
  return decoded.data
}

/** Décode des pixels RGBA en aperçu TOTP (URI + émetteur + compte). */
export async function decodeTotpFromPixels(
  data: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): Promise<QrTotpPreview> {
  const text = await decodeQrTextFromPixels(data, width, height)
  return parseQrTotpUri(text)
}

/**
 * Lit le QR code TOTP d’un fichier image. Le fichier n’est jamais
 * envoyé ni conservé : seuls ses pixels sont lus, en mémoire.
 */
export async function decodeTotpFromImageFile(
  file: Blob,
): Promise<QrTotpPreview> {
  if (file.size > MAX_QR_IMAGE_BYTES) {
    throw new QrImageError('image-too-large')
  }
  if (file.type && !file.type.startsWith('image/')) {
    throw new QrImageError('not-an-image')
  }

  // Dimensions déclarées dans l’en-tête, avant tout décodage : un en-tête
  // mensonger aux dimensions démesurées est refusé sans créer de bitmap.
  // Repli explicite : pour un format non sniffable (readDeclaredImageDimensions
  // renvoie null), assertImageBounds est appliqué après le bitmap ci-dessous.
  let declared: { width: number; height: number } | null
  try {
    declared = readDeclaredImageDimensions(
      new Uint8Array(await file.arrayBuffer()),
    )
  } catch {
    throw new QrImageError('image-unreadable')
  }
  if (declared) assertImageBounds(declared.width, declared.height)

  if (
    typeof createImageBitmap !== 'function' ||
    typeof document === 'undefined'
  ) {
    throw new QrImageError('image-unreadable')
  }

  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new QrImageError('image-unreadable')
  }

  try {
    assertImageBounds(bitmap.width, bitmap.height)
    const scale = Math.min(
      1,
      MAX_DECODE_DIMENSION / Math.max(bitmap.width, bitmap.height),
    )
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) throw new QrImageError('image-unreadable')
    context.drawImage(bitmap, 0, 0, width, height)
    const imageData = context.getImageData(0, 0, width, height)
    return await decodeTotpFromPixels(imageData.data, width, height)
  } finally {
    bitmap.close()
  }
}