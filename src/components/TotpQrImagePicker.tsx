import {
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type ReactNode,
} from 'react'
import { QrCode } from 'lucide-react'
import { useI18n } from '../state/I18nProvider'
import {
  decodeTotpFromImageFile,
  QrImageError,
  type QrImageErrorCode,
  type QrTotpPreview,
} from '../lib/qrDecode'

interface TotpQrImagePickerProps {
  /** Aperçu émetteur/compte du dernier QR lu, tenu par le formulaire. */
  preview: Pick<QrTotpPreview, 'issuer' | 'account'> | null
  /** Appelé quand une image donne un lien otpauth valide. */
  onExtracted: (preview: QrTotpPreview) => void
  children: ReactNode
}

const ERROR_TEXT: Record<QrImageErrorCode, string> = {
  'image-too-large': 'Image trop volumineuse : 10 Mio maximum.',
  'image-dimensions-too-large':
    'Image trop grande à lire : réduisez sa taille puis réessayez.',
  'not-an-image': 'Le fichier choisi n’est pas une image.',
  'image-unreadable': 'Image illisible : choisissez une autre image.',
  'no-qr-code': 'Aucun QR code lisible dans cette image.',
  'not-otpauth': 'Ce QR code ne contient pas un lien otpauth:// de 2FA.',
  'invalid-otpauth': 'Le QR code contient un lien otpauth:// invalide.',
}

function firstImageFile(files: FileList | null): File | null {
  if (!files) return null
  for (const file of files) {
    if (file.type.startsWith('image/')) return file
  }
  return files[0] ?? null
}

/**
 * Zone TOTP de l’édition : choisir, coller ou déposer une image de QR
 * code la lit sur l’appareil et remplit le champ. L’aperçu n’affiche que
 * l’émetteur et le compte ; annuler l’édition ne laisse aucune trace.
 */
export function TotpQrImagePicker({
  preview,
  onExtracted,
  children,
}: TotpQrImagePickerProps) {
  const { tt } = useI18n()
  const inputRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [errorCode, setErrorCode] = useState<QrImageErrorCode | null>(null)

  const readFile = async (file: File | null) => {
    if (!file || busy) return
    setBusy(true)
    setErrorCode(null)
    try {
      const decoded = await decodeTotpFromImageFile(file)
      onExtracted(decoded)
    } catch (error) {
      setErrorCode(
        error instanceof QrImageError ? error.code : 'image-unreadable',
      )
    } finally {
      setBusy(false)
    }
  }

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragging(false)
    void readFile(firstImageFile(event.dataTransfer.files))
  }

  const onPaste = (event: ClipboardEvent<HTMLDivElement>) => {
    const file = firstImageFile(event.clipboardData.files)
    if (!file) return
    event.preventDefault()
    void readFile(file)
  }

  const previewLabel = preview
    ? [preview.issuer, preview.account].filter(Boolean).join(' · ') ||
      tt('compte 2FA')
    : null

  return (
    <div
      className={`field field--full totp-qr-zone${dragging ? ' totp-qr-zone--dragging' : ''}`}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes('Files')) {
          event.preventDefault()
          setDragging(true)
        }
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      onPaste={onPaste}
    >
      {children}
      <div className="totp-qr-zone__controls">
        <button
          type="button"
          className="button button--secondary button--sm"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
        >
          <QrCode size={16} aria-hidden="true" />
          {busy
            ? tt('Lecture du QR code…')
            : tt('Lire un QR code depuis une image')}
        </button>
        <span className="field__hint">
          {tt('ou collez ou déposez une image du QR code ici.')}
        </span>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          aria-label={tt('Image du QR code à lire')}
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0] ?? null
            event.target.value = ''
            void readFile(file)
          }}
        />
      </div>
      {previewLabel && !errorCode ? (
        <span className="field__hint" role="status">
          {tt('QR code lu')} : {previewLabel}.{' '}
          {tt('Vérifiez avant d’enregistrer.')}
        </span>
      ) : null}
      {errorCode ? (
        <span className="field__hint field__hint--error" role="alert">
          {tt(ERROR_TEXT[errorCode])}
        </span>
      ) : null}
    </div>
  )
}