import { describe, expect, it } from 'vitest'
import { encode } from 'uqr'
import {
  decodeTotpFromImageFile,
  decodeTotpFromPixels,
  MAX_QR_IMAGE_BYTES,
  MAX_QR_IMAGE_DIMENSION,
  MAX_QR_IMAGE_PIXELS,
  parseQrTotpUri,
  QrImageError,
  type QrImageErrorCode,
} from './qrDecode'

const URI =
  'otpauth://totp/ACME%20Co:ada%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=ACME%20Co'
const SECRET = 'JBSWY3DPEHPK3PXP'

interface Pixels {
  data: Uint8ClampedArray
  width: number
  height: number
}

/** Rend une chaîne en pixels RGBA (fixture générée, aucun fichier réseau). */
function renderQr(
  text: string,
  options: { scale?: number; invert?: boolean; blur?: boolean } = {},
): Pixels {
  const scale = options.scale ?? 8
  const { data, size } = encode(text)
  const border = 4
  const dim = (size + border * 2) * scale
  const gray = new Array<number>(dim * dim)
  for (let y = 0; y < dim; y += 1) {
    for (let x = 0; x < dim; x += 1) {
      const mx = Math.floor(x / scale) - border
      const my = Math.floor(y / scale) - border
      const dark =
        mx >= 0 && my >= 0 && mx < size && my < size ? data[my][mx] : false
      gray[y * dim + x] = (options.invert ? !dark : dark) ? 0 : 255
    }
  }
  let values = gray
  if (options.blur) {
    values = new Array<number>(dim * dim)
    for (let y = 0; y < dim; y += 1) {
      for (let x = 0; x < dim; x += 1) {
        let sum = 0
        let count = 0
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            const xx = x + dx
            const yy = y + dy
            if (xx >= 0 && yy >= 0 && xx < dim && yy < dim) {
              sum += gray[yy * dim + xx]
              count += 1
            }
          }
        }
        values[y * dim + x] = Math.round(sum / count)
      }
    }
  }
  const rgba = new Uint8ClampedArray(dim * dim * 4)
  for (let i = 0; i < dim * dim; i += 1) {
    rgba[i * 4] = values[i] ?? 255
    rgba[i * 4 + 1] = values[i] ?? 255
    rgba[i * 4 + 2] = values[i] ?? 255
    rgba[i * 4 + 3] = 255
  }
  return { data: rgba, width: dim, height: dim }
}

async function expectQrError(
  promise: Promise<unknown>,
  code: QrImageErrorCode,
): Promise<QrImageError> {
  try {
    await promise
  } catch (error) {
    expect(error).toBeInstanceOf(QrImageError)
    expect((error as QrImageError).code).toBe(code)
    return error as QrImageError
  }
  throw new Error('Décodage accepté à tort')
}

describe('lecture d’un QR code TOTP depuis des pixels (U24)', () => {
  it('décode une URI otpauth nette et rend l’aperçu émetteur/compte', async () => {
    const pixels = renderQr(URI)
    const preview = await decodeTotpFromPixels(pixels.data, pixels.width, pixels.height)
    expect(preview.uri).toBe(URI)
    expect(preview.issuer).toBe('ACME Co')
    expect(preview.account).toBe('ada@example.com')
  })

  it('décode une image inversée', async () => {
    const pixels = renderQr(URI, { invert: true })
    const preview = await decodeTotpFromPixels(pixels.data, pixels.width, pixels.height)
    expect(preview.issuer).toBe('ACME Co')
    expect(preview.account).toBe('ada@example.com')
  })

  it('décode une image légèrement floue', async () => {
    const pixels = renderQr(URI, { blur: true })
    const preview = await decodeTotpFromPixels(pixels.data, pixels.width, pixels.height)
    expect(preview.uri).toBe(URI)
  })

  it('refuse une image sans QR code, sans jamais citer son contenu', async () => {
    const dim = 120
    const blank = new Uint8ClampedArray(dim * dim * 4).fill(255)
    const error = await expectQrError(
      decodeTotpFromPixels(blank, dim, dim),
      'no-qr-code',
    )
    expect(error.message).not.toContain(SECRET)
  })

  it('refuse un QR qui ne contient pas un lien otpauth', async () => {
    const text = `https://exemple.com/?jeton=${SECRET}`
    const pixels = renderQr(text)
    const error = await expectQrError(
      decodeTotpFromPixels(pixels.data, pixels.width, pixels.height),
      'not-otpauth',
    )
    expect(error.message).not.toContain(SECRET)
    expect(error.message).not.toContain('exemple.com')
  })

  it('refuse une URI otpauth invalide sans recopier le secret dans l’erreur', () => {
    const invalid = `otpauth://totp/ACME?secret=${SECRET}&algorithm=MD5`
    let caught: unknown
    try {
      parseQrTotpUri(invalid)
    } catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(QrImageError)
    expect((caught as QrImageError).code).toBe('invalid-otpauth')
    expect((caught as Error).message).not.toContain(SECRET)
  })

  it('refuse des dimensions ou un nombre de pixels au-delà des bornes', async () => {
    const empty = new Uint8ClampedArray(0)
    await expectQrError(
      decodeTotpFromPixels(
        empty,
        MAX_QR_IMAGE_DIMENSION + 1,
        10,
      ),
      'image-dimensions-too-large',
    )
    const side = Math.ceil(Math.sqrt(MAX_QR_IMAGE_PIXELS)) + 100
    await expectQrError(
      decodeTotpFromPixels(empty, side, side),
      'image-dimensions-too-large',
    )
  })

  it('refuse un tampon de pixels incohérent avec les dimensions', async () => {
    await expectQrError(
      decodeTotpFromPixels(new Uint8ClampedArray(4), 10, 10),
      'image-unreadable',
    )
  })

  it('refuse un fichier trop volumineux avant toute lecture d’image', async () => {
    const file = new Blob([new Uint8Array(MAX_QR_IMAGE_BYTES + 1)], {
      type: 'image/png',
    })
    const error = await expectQrError(
      decodeTotpFromImageFile(file),
      'image-too-large',
    )
    expect(error.message).not.toContain(SECRET)
  })

  it('refuse un fichier qui n’est pas une image', async () => {
    const file = new Blob([`texte ${SECRET}`], { type: 'text/plain' })
    const error = await expectQrError(
      decodeTotpFromImageFile(file),
      'not-an-image',
    )
    expect(error.message).not.toContain(SECRET)
  })
})
