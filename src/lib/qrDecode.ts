/**
 * Lecture d’un QR code de 2FA depuis une image (U24).
 *
 * Décodage 100 % local : l’image choisie, collée ou déposée par
 * l’utilisateur ne quitte jamais l’appareil, n’est ni journalisée ni
 * stockée. Le secret extrait ne ressort que dans l’URI `otpauth://`
 * rendue à l’appelant, pour remplir le champ TOTP de l’élément en cours
 * d’édition ; aucun message d’erreur ne contient le QR lu ni le secret.
 *
 * jsQR (Apache-2.0, zéro dépendance) est chargé à la demande, au moment
 * du décodage : le lecteur ne pèse donc rien au démarrage ni dans le
 * premier écran.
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

/**
 * Valide le texte d’un QR code comme lien TOTP (`otpauth://totp/…`).
 * Seuls l’émetteur et le compte sont exposés pour l’aperçu ; les erreurs
 * ne recopient ni le texte lu ni le secret.
 */
export function parseQrTotpUri(text: string): QrTotpPreview {
  const uri = text.trim()
  if (!/^otpauth:\/\//i.test(uri)) {
    throw new QrImageError('not-otpauth')
  }
  try {
    const parsed = parseTotpUri(uri)
    return { uri, issuer: parsed.issuer, account: parsed.account }
  } catch {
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