import { describe, expect, it, vi } from 'vitest'
import { encode } from 'uqr'
import {
  decodeTotpFromImageFile,
  decodeTotpFromPixels,
  MAX_QR_IMAGE_BYTES,
  MAX_QR_IMAGE_DIMENSION,
  MAX_QR_IMAGE_PIXELS,
  parseQrTotpUri,
  readDeclaredImageDimensions,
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

function pngHeader(width: number, height: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(33)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0)
  const view = new DataView(bytes.buffer)
  view.setUint32(8, 13)
  bytes.set([0x49, 0x48, 0x44, 0x52], 12) // IHDR
  view.setUint32(16, width)
  view.setUint32(20, height)
  return bytes
}

function jpegHeader(width: number, height: number): Uint8Array<ArrayBuffer> {
  // SOI, segment APP0, puis SOF0 (seul segment qui porte les dimensions).
  const bytes = new Uint8Array([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11,
    0x08,
  ])
  const out = new Uint8Array(bytes.length + 4)
  out.set(bytes)
  const view = new DataView(out.buffer)
  view.setUint16(25, height)
  view.setUint16(27, width)
  return out
}

function gifHeader(width: number, height: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(13)
  bytes.set([0x47, 0x49, 0x46, 0x38, 0x39, 0x61], 0) // GIF89a
  const view = new DataView(bytes.buffer)
  view.setUint16(6, width, true)
  view.setUint16(8, height, true)
  return bytes
}

function webpVp8xHeader(width: number, height: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(30)
  bytes.set([0x52, 0x49, 0x46, 0x46], 0) // RIFF
  const view = new DataView(bytes.buffer)
  view.setUint32(4, 22, true)
  bytes.set([0x57, 0x45, 0x42, 0x50], 8) // WEBP
  bytes.set([0x56, 0x50, 0x38, 0x58], 12) // VP8X
  view.setUint32(16, 10, true)
  const w = width - 1
  const h = height - 1
  bytes[24] = w & 0xff
  bytes[25] = (w >> 8) & 0xff
  bytes[26] = (w >> 16) & 0xff
  bytes[27] = h & 0xff
  bytes[28] = (h >> 8) & 0xff
  bytes[29] = (h >> 16) & 0xff
  return bytes
}

function webpVp8lHeader(width: number, height: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(25)
  bytes.set([0x52, 0x49, 0x46, 0x46], 0)
  const view = new DataView(bytes.buffer)
  view.setUint32(4, 17, true)
  bytes.set([0x57, 0x45, 0x42, 0x50], 8)
  bytes.set([0x56, 0x50, 0x38, 0x4c], 12) // VP8L
  view.setUint32(16, 5, true)
  bytes[20] = 0x2f
  view.setUint32(21, (width - 1) | ((height - 1) << 14), true)
  return bytes
}

function expectInvalidOtpauth(text: string): void {
  let caught: unknown
  try {
    parseQrTotpUri(text)
  } catch (error) {
    caught = error
  }
  expect(caught).toBeInstanceOf(QrImageError)
  expect((caught as QrImageError).code).toBe('invalid-otpauth')
  expect((caught as Error).message).not.toContain(SECRET)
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

  // --- U24 correctifs d’audit : otpauth strict et normalisé ---

  it('refuse un paramètre inconnu dans le lien otpauth lu', () => {
    expectInvalidOtpauth(`${URI}&mode=rapide`)
  })

  it('refuse un secret dupliqué dans le lien otpauth lu', () => {
    expectInvalidOtpauth(
      `otpauth://totp/ACME%20Co:ada%40example.com?secret=${SECRET}&secret=${SECRET}&issuer=ACME%20Co`,
    )
  })

  it('refuse un doublon de paramètre quelconque', () => {
    expectInvalidOtpauth(`${URI}&issuer=ACME%20Co`)
  })

  it('refuse un fragment dans le lien otpauth lu', () => {
    expectInvalidOtpauth(`${URI}#fragment`)
  })

  it('refuse un émetteur du paramètre différent de celui du label', () => {
    expectInvalidOtpauth(
      `otpauth://totp/ACME%20Co:ada%40example.com?secret=${SECRET}&issuer=Autre%20Service`,
    )
  })

  it('refuse des chiffres laxistes (6abc, 6.5, vide, bornes)', () => {
    expectInvalidOtpauth(`${URI}&digits=6abc`)
    expectInvalidOtpauth(`${URI}&digits=6.5`)
    expectInvalidOtpauth(`${URI}&digits=`)
    expectInvalidOtpauth(`${URI}&digits=5`)
    expectInvalidOtpauth(`${URI}&digits=9`)
    expectInvalidOtpauth(`${URI}&period=30s`)
    expectInvalidOtpauth(`${URI}&period=0`)
    expectInvalidOtpauth(`${URI}&period=301`)
  })

  it('stocke l’URI reconstruite et normalisée, jamais le texte brut du QR', () => {
    // Paramètres désordonnés, secret en minuscules : l’URI stockée est
    // reconstruite dans un ordre canonique depuis les champs validés.
    const raw =
      'otpauth://totp/ACME%20Co:ada%40example.com?period=60&digits=8&algorithm=SHA256&issuer=ACME%20Co&secret=jbswy3dpehpk3pxp'
    expect(parseQrTotpUri(raw).uri).toBe(
      `otpauth://totp/ACME%20Co:ada%40example.com?secret=${SECRET}&issuer=ACME%20Co&algorithm=SHA256&digits=8&period=60`,
    )
    // Émetteur seulement dans le label : il est reporté dans le paramètre.
    const labelOnly =
      `otpauth://totp/ACME%20Co:ada%40example.com?secret=${SECRET}`
    expect(parseQrTotpUri(labelOnly).uri).toBe(URI)
    // Sans émetteur nulle part : aucun paramètre issuer inventé, et les
    // réglages par défaut absents ne sont pas ajoutés.
    const bare = `otpauth://totp/ada%40example.com?secret=${SECRET}`
    const preview = parseQrTotpUri(bare)
    expect(preview.uri).toBe(bare)
    expect(preview.issuer).toBe('')
    expect(preview.account).toBe('ada@example.com')
  })

  // --- U24 correctifs d’audit : dimensions lues dans l’en-tête ---

  it('lit les dimensions déclarées PNG, JPEG, GIF et WebP sans décoder', () => {
    expect(readDeclaredImageDimensions(pngHeader(800, 600))).toEqual({
      width: 800,
      height: 600,
    })
    expect(readDeclaredImageDimensions(jpegHeader(1024, 768))).toEqual({
      width: 1024,
      height: 768,
    })
    expect(readDeclaredImageDimensions(gifHeader(320, 200))).toEqual({
      width: 320,
      height: 200,
    })
    expect(readDeclaredImageDimensions(webpVp8xHeader(640, 480))).toEqual({
      width: 640,
      height: 480,
    })
    expect(readDeclaredImageDimensions(webpVp8lHeader(640, 480))).toEqual({
      width: 640,
      height: 480,
    })
    // Format non sniffable : repli explicite (contrôle après bitmap).
    expect(readDeclaredImageDimensions(new Uint8Array([1, 2, 3, 4]))).toBeNull()
  })

  it('refuse un en-tête aux dimensions démesurées avant tout bitmap', async () => {
    const createBitmap = vi.fn(async () => {
      throw new Error('createImageBitmap ne doit pas être appelé')
    })
    vi.stubGlobal('createImageBitmap', createBitmap)
    try {
      const tooWide = new Blob([pngHeader(MAX_QR_IMAGE_DIMENSION + 1, 10)], {
        type: 'image/png',
      })
      await expectQrError(
        decodeTotpFromImageFile(tooWide),
        'image-dimensions-too-large',
      )
      const tooManyPixels = new Blob([pngHeader(5000, 5000)], {
        type: 'image/png',
      })
      await expectQrError(
        decodeTotpFromImageFile(tooManyPixels),
        'image-dimensions-too-large',
      )
      const jpegHuge = new Blob([jpegHeader(5000, 5000)], {
        type: 'image/jpeg',
      })
      await expectQrError(
        decodeTotpFromImageFile(jpegHuge),
        'image-dimensions-too-large',
      )
    } finally {
      vi.unstubAllGlobals()
    }
    expect(createBitmap).not.toHaveBeenCalled()
  })
})
