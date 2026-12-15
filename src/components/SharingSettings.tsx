import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Camera,
  Copy,
  Fingerprint,
  FolderOpen,
  LoaderCircle,
  Package,
  QrCode,
  RefreshCw,
  Users,
  X,
} from 'lucide-react'
import { open } from '@tauri-apps/plugin-dialog'
import { copyToClipboard } from '../lib/clipboard'
import { downloadFile, formatDateTime } from '../lib/settings'
import { isTauriRuntime } from '../lib/external'
import {
  pickWebSharedDirectory,
  webSyncAvailable,
} from '../lib/syncWebStorage'
import {
  publicSharingIdentity,
  type ShareRole,
  type SharingIdentity,
} from '../lib/sharing'
import { qrDataUrl } from '../lib/qr'
import { decodeQrTextFromPixels, QrImageError } from '../lib/qrDecode'
import {
  createFamilyInvitePayload,
  familyInviteFilename,
  parseFamilyInvitePayload,
} from '../lib/familyInvite'
import {
  FAMILY_REVOCATION_LIMITS,
  familyRemovalGuidance,
  type FamilyCategory,
  type FamilyLink,
  type FamilyRemovalKind,
} from '../lib/familySharing'
import { useI18n } from '../state/I18nProvider'
import { useToast } from '../state/ToastProvider'
import { useVault } from '../state/VaultProvider'

export function SharingSettings() {
  const {
    vaults,
    getSharingIdentity,
    createSharingIdentity,
    createSharingPackage,
    createSharingBundle,
    importSharingPackage,
    getVaultSharing,
    declareFamilyLink,
    removeFamilyLink,
    changeFamilyMemberCategory,
    revokeSharingMember,
    syncRevision,
    configureSharedFolder,
    configureWebSharedFolder,
    disableSharedSync,
    syncSharedVault,
    getSharedSyncStatus,
  } = useVault()
  const { tt } = useI18n()
  const { toast } = useToast()
  const [identity, setIdentity] = useState<SharingIdentity | null>(null)
  const [busy, setBusy] = useState<
    | 'identity'
    | 'package'
    | 'bundle'
    | 'import'
    | 'revoke'
    | 'family'
    | 'role'
    | null
  >(null)
  const [copied, setCopied] = useState<'identity' | 'package' | null>(null)
  const [shareVaultId, setShareVaultId] = useState(vaults[0]?.id ?? '')
  const [memberText, setMemberText] = useState('')
  const [packageText, setPackageText] = useState('')
  const [importText, setImportText] = useState('')
  const [importName, setImportName] = useState('')
  const [invitePayload, setInvitePayload] = useState('')
  const [inviteText, setInviteText] = useState('')
  const [inviteError, setInviteError] = useState<string | null>(null)
  const [inviteVerified, setInviteVerified] = useState<string | null>(null)
  const [scanning, setScanning] = useState(false)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const scanRafRef = useRef<number | null>(null)
  const [members, setMembers] = useState<
    import('../lib/types').VaultSharingMember[]
  >([])
  const [adminFingerprint, setAdminFingerprint] = useState<string | undefined>()
  const [familyLinks, setFamilyLinks] = useState<FamilyLink[]>([])
  const [familyChild, setFamilyChild] = useState('')
  const [familyCategory, setFamilyCategory] = useState<FamilyCategory>('enfant')
  const [removalRequest, setRemovalRequest] = useState<{
    fingerprint: string
    kind: FamilyRemovalKind
  } | null>(null)
  const [removalAcknowledged, setRemovalAcknowledged] = useState(false)
  const [revocationResult, setRevocationResult] = useState<{
    kind: FamilyRemovalKind
    fingerprint: string
    bundleText: string
  } | null>(null)
  const [newMemberRole, setNewMemberRole] = useState<ShareRole>('read')
  const [hasPackage, setHasPackage] = useState(false)
  const [sharedStatus, setSharedStatus] = useState<
    import('../lib/sharedSyncConfig').SharedSyncConfig | null
  >(null)
  const [sharedBusy, setSharedBusy] = useState<
    'choose' | 'sync' | 'disable' | null
  >(null)

  useEffect(() => {
    let cancelled = false
    void getSharingIdentity()
      .then((next) => {
        if (!cancelled) setIdentity(next)
      })
      .catch(() => {
        if (!cancelled) setIdentity(null)
      })
    return () => {
      cancelled = true
    }
  }, [getSharingIdentity])

  useEffect(() => {
    if (!vaults.some((vault) => vault.id === shareVaultId)) {
      setShareVaultId(vaults[0]?.id ?? '')
    }
  }, [shareVaultId, vaults])

  const loadMembers = async (vaultId: string) => {
    if (!vaultId) {
      setMembers([])
      setAdminFingerprint(undefined)
      setHasPackage(false)
      setFamilyLinks([])
      return
    }
    try {
      const sharing = await getVaultSharing(vaultId)
      setMembers(sharing.members)
      setAdminFingerprint(sharing.adminFingerprint)
      setHasPackage(Boolean(sharing.package))
      setFamilyLinks(sharing.familyLinks)
    } catch {
      setMembers([])
      setAdminFingerprint(undefined)
      setHasPackage(false)
      setFamilyLinks([])
    }
  }

  useEffect(() => {
    void loadMembers(shareVaultId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shareVaultId])

  useEffect(() => {
    setSharedStatus(getSharedSyncStatus(shareVaultId))
  }, [getSharedSyncStatus, shareVaultId, syncRevision])

  const create = async () => {
    if (busy) return
    setBusy('identity')
    try {
      setIdentity(await createSharingIdentity())
      toast(tt('Identité de partage créée'), 'success')
    } catch (caught) {
      toast(
        caught instanceof Error ? caught.message : tt('Création de l’identité impossible'),
        'error',
      )
    } finally {
      setBusy(null)
    }
  }

  const publicIdentity = identity ? publicSharingIdentity(identity) : null
  const identityJson = publicIdentity ? JSON.stringify(publicIdentity) : ''
  const copyIdentity = async () => {
    if (!identityJson) return
    if (await copyToClipboard(identityJson)) {
      setCopied('identity')
      window.setTimeout(() => setCopied(null), 1_500)
    }
  }

  // S08 : payload QR de l'identité publique (clés publiques seulement).
  useEffect(() => {
    let cancelled = false
    if (!identity) {
      setInvitePayload('')
      return
    }
    void createFamilyInvitePayload(publicSharingIdentity(identity))
      .then((payload) => {
        if (!cancelled) setInvitePayload(payload)
      })
      .catch(() => {
        if (!cancelled) setInvitePayload('')
      })
    return () => {
      cancelled = true
    }
  }, [identity])

  const inviteQr = useMemo(() => {
    if (!invitePayload) return null
    try {
      return qrDataUrl(invitePayload)
    } catch {
      return null
    }
  }, [invitePayload])

  const verifyInvite = async (text: string) => {
    try {
      const parsed = await parseFamilyInvitePayload(text)
      const line = JSON.stringify(parsed)
      setMemberText((previous) => {
        const lines = previous
          .split('\n')
          .map((entry) => entry.trim())
          .filter(Boolean)
        if (lines.some((entry) => entry.includes(parsed.fingerprint))) {
          return previous
        }
        return [...lines, line].join('\n')
      })
      setInviteVerified(parsed.fingerprint)
      setInviteError(null)
    } catch (caught) {
      setInviteVerified(null)
      setInviteError(
        caught instanceof Error
          ? caught.message
          : tt('Payload d’invitation invalide'),
      )
    }
  }

  const stopScan = () => {
    if (scanRafRef.current !== null) {
      window.cancelAnimationFrame(scanRafRef.current)
      scanRafRef.current = null
    }
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    setScanning(false)
  }

  useEffect(() => {
    return () => {
      if (scanRafRef.current !== null) {
        window.cancelAnimationFrame(scanRafRef.current)
      }
      streamRef.current?.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
  }, [])

  const toggleScan = async () => {
    if (scanning) {
      stopScan()
      return
    }
    setInviteError(null)
    if (!navigator.mediaDevices?.getUserMedia) {
      setInviteError(
        tt('Caméra indisponible sur cet appareil : saisissez ou collez le payload.'),
      )
      return
    }
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      })
    } catch {
      setInviteError(
        tt('Caméra indisponible sur cet appareil : saisissez ou collez le payload.'),
      )
      return
    }
    streamRef.current = stream
    setScanning(true)
    await new Promise((resolve) => window.requestAnimationFrame(resolve))
    const video = videoRef.current
    if (!video || streamRef.current !== stream) {
      stopScan()
      return
    }
    video.srcObject = stream
    try {
      await video.play()
    } catch {
      stopScan()
      setInviteError(
        tt('Caméra indisponible sur cet appareil : saisissez ou collez le payload.'),
      )
      return
    }
    const canvas = document.createElement('canvas')
    const tick = async () => {
      const current = videoRef.current
      if (!current || !streamRef.current) return
      if (current.readyState >= 2 && current.videoWidth > 0) {
        canvas.width = current.videoWidth
        canvas.height = current.videoHeight
        const context = canvas.getContext('2d')
        if (context) {
          context.drawImage(current, 0, 0, canvas.width, canvas.height)
          try {
            const image = context.getImageData(0, 0, canvas.width, canvas.height)
            const text = await decodeQrTextFromPixels(
              image.data,
              canvas.width,
              canvas.height,
            )
            stopScan()
            setInviteText(text)
            await verifyInvite(text)
            return
          } catch (caught) {
            if (
              !(
                caught instanceof QrImageError &&
                caught.code === 'no-qr-code'
              )
            ) {
              stopScan()
              setInviteError(
                caught instanceof Error
                  ? caught.message
                  : tt('Payload d’invitation invalide'),
              )
              return
            }
          }
        }
      }
      scanRafRef.current = window.requestAnimationFrame(() => void tick())
    }
    scanRafRef.current = window.requestAnimationFrame(() => void tick())
  }

  const generatePackage = async () => {
    if (!shareVaultId || busy) return
    setBusy('package')
    try {
      const pkg = await createSharingPackage(
        shareVaultId,
        memberText.split('\n'),
        newMemberRole,
      )
      setPackageText(JSON.stringify(pkg, null, 2))
      await loadMembers(shareVaultId)
      toast(tt('Paquet de partage généré'), 'success')
    } catch (caught) {
      toast(
        caught instanceof Error ? caught.message : tt('Génération du paquet impossible'),
        'error',
      )
    } finally {
      setBusy(null)
    }
  }

  const generateBundle = async () => {
    if (!shareVaultId || busy) return
    setBusy('bundle')
    try {
      const bundle = await createSharingBundle(
        shareVaultId,
        memberText.split('\n'),
        newMemberRole,
      )
      setPackageText(JSON.stringify(bundle, null, 2))
      await loadMembers(shareVaultId)
      toast(tt('Paquet complet généré'), 'success')
    } catch (caught) {
      toast(
        caught instanceof Error ? caught.message : tt('Génération du paquet impossible'),
        'error',
      )
    } finally {
      setBusy(null)
    }
  }

  const copyPackage = async () => {
    if (!packageText) return
    if (await copyToClipboard(packageText)) {
      setCopied('package')
      window.setTimeout(() => setCopied(null), 1_500)
    }
  }

  const chooseSharedFolder = async () => {
    if (!shareVaultId || sharedBusy) return
    setSharedBusy('choose')
    try {
      if (isTauriRuntime()) {
        const selected = await open({
          directory: true,
          multiple: false,
          title: tt('Choisir un dossier de partage'),
        })
        if (typeof selected !== 'string') return
        await configureSharedFolder(shareVaultId, selected)
      } else if (webSyncAvailable()) {
        const handle = await pickWebSharedDirectory()
        await configureWebSharedFolder(shareVaultId, handle)
      } else {
        throw new Error(
          'Ce navigateur ne permet pas de choisir un dossier. Utilisez l’échange manuel.',
        )
      }
      setSharedStatus(getSharedSyncStatus(shareVaultId))
      toast(tt('Dossier de partage configuré.'), 'success')
    } catch (caught) {
      toast(
        caught instanceof Error
          ? caught.message
          : tt('Configuration du dossier impossible.'),
        'error',
      )
    } finally {
      setSharedBusy(null)
    }
  }

  const runSharedSync = async () => {
    if (!shareVaultId || sharedBusy) return
    setSharedBusy('sync')
    try {
      const report = await syncSharedVault(shareVaultId)
      setSharedStatus(getSharedSyncStatus(shareVaultId))
      if (report.warnings.length > 0) {
        toast(report.warnings.slice(0, 2).join(' '), 'info')
      } else {
        toast(tt('Synchronisation terminée.'), 'success')
      }
    } catch (caught) {
      toast(
        caught instanceof Error
          ? caught.message
          : tt('Synchronisation impossible.'),
        'error',
      )
    } finally {
      setSharedBusy(null)
    }
  }

  const disableShared = async () => {
    if (!shareVaultId || sharedBusy) return
    setSharedBusy('disable')
    try {
      await disableSharedSync(shareVaultId)
      setSharedStatus(null)
      toast(tt('Synchronisation du partage désactivée.'), 'info')
    } catch (caught) {
      toast(
        caught instanceof Error
          ? caught.message
          : tt('Désactivation impossible.'),
        'error',
      )
    } finally {
      setSharedBusy(null)
    }
  }

  const revoke = async (fingerprint: string) => {
    if (busy) return
    setBusy('revoke')
    try {
      const { bundle } = await revokeSharingMember(shareVaultId, fingerprint)
      setPackageText(JSON.stringify(bundle, null, 2))
      await loadMembers(shareVaultId)
      toast(tt('Membre révoqué, nouveau paquet généré.'), 'success')
    } catch (caught) {
      toast(
        caught instanceof Error ? caught.message : tt('Révocation impossible.'),
        'error',
      )
    } finally {
      setBusy(null)
    }
  }

  const openRemovalGuidance = (
    fingerprint: string,
    kind: FamilyRemovalKind,
  ) => {
    setRemovalRequest({ fingerprint, kind })
    setRemovalAcknowledged(false)
    setRevocationResult(null)
  }

  const closeRemovalGuidance = () => {
    setRemovalRequest(null)
    setRemovalAcknowledged(false)
  }

  const confirmRemoval = async () => {
    if (!removalRequest || !removalAcknowledged || busy) return
    const request = removalRequest
    setBusy('revoke')
    try {
      const { bundle } = await revokeSharingMember(
        shareVaultId,
        request.fingerprint,
      )
      const bundleText = JSON.stringify(bundle, null, 2)
      setPackageText(bundleText)
      setRevocationResult({
        kind: request.kind,
        fingerprint: request.fingerprint,
        bundleText,
      })
      setRemovalRequest(null)
      setRemovalAcknowledged(false)
      await loadMembers(shareVaultId)
      toast(
        tt(
          request.kind === 'lost-device'
            ? 'Appareil perdu : membre révoqué, clé tournée, nouveau paquet généré.'
            : 'Membre retiré, clé tournée, nouveau paquet généré.',
        ),
        'success',
      )
    } catch (caught) {
      toast(
        caught instanceof Error ? caught.message : tt('Révocation impossible.'),
        'error',
      )
    } finally {
      setBusy(null)
    }
  }

  const isFamilyAdmin = Boolean(
    identity && adminFingerprint && identity.fingerprint === adminFingerprint,
  )
  const familyLinkByChild = new Map(
    familyLinks.map((link) => [link.childFingerprint, link] as const),
  )
  const childCandidates = members.filter(
    (member) => member.fingerprint !== adminFingerprint,
  )

  useEffect(() => {
    if (
      familyChild &&
      childCandidates.some((member) => member.fingerprint === familyChild)
    ) {
      return
    }
    setFamilyChild(childCandidates[0]?.fingerprint ?? '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [members, adminFingerprint])

  const declareLink = async () => {
    if (!shareVaultId || !familyChild || busy) return
    setBusy('family')
    try {
      await declareFamilyLink(shareVaultId, familyChild, familyCategory)
      await loadMembers(shareVaultId)
      toast(tt('Lien familial déclaré'), 'success')
    } catch (caught) {
      toast(
        caught instanceof Error ? caught.message : tt('Déclaration du lien impossible.'),
        'error',
      )
    } finally {
      setBusy(null)
    }
  }

  const removeLink = async (childFingerprint: string) => {
    if (!shareVaultId || busy) return
    setBusy('family')
    try {
      await removeFamilyLink(shareVaultId, childFingerprint)
      await loadMembers(shareVaultId)
      toast(tt('Lien familial retiré'), 'success')
    } catch (caught) {
      toast(
        caught instanceof Error ? caught.message : tt('Retrait du lien impossible.'),
        'error',
      )
    } finally {
      setBusy(null)
    }
  }

  const changeCategory = async (
    childFingerprint: string,
    category: FamilyCategory,
  ) => {
    if (!shareVaultId || busy) return
    setBusy('role')
    try {
      const bundle = await changeFamilyMemberCategory(
        shareVaultId,
        childFingerprint,
        category,
      )
      setPackageText(JSON.stringify(bundle, null, 2))
      await loadMembers(shareVaultId)
      toast(
        tt(
          category === 'adolescent'
            ? 'Membre promu en adolescent, nouveau paquet généré.'
            : category === 'adulte'
              ? 'Membre déclaré adulte, nouveau paquet généré.'
              : 'Membre rétrogradé, nouveau paquet généré.',
        ),
        'success',
      )
    } catch (caught) {
      toast(
        caught instanceof Error ? caught.message : tt('Changement de rôle impossible.'),
        'error',
      )
    } finally {
      setBusy(null)
    }
  }

  const familyCategoryLabel = (category: FamilyCategory): string =>
    tt(category === 'enfant' ? 'Enfant' : category === 'adolescent' ? 'Adolescent' : 'Adulte')
  const familyBadge = (fingerprint: string): string => {
    const link = familyLinkByChild.get(fingerprint)
    return link ? ` · ${tt('Famille')} · ${familyCategoryLabel(link.category)}` : ''
  }

  const importPackage = async () => {
    if (!importText.trim() || !importName.trim() || busy) return
    setBusy('import')
    try {
      await importSharingPackage(importText, importName)
      setImportText('')
      setImportName('')
      await loadMembers(shareVaultId)
      toast(tt('Coffre partagé importé'), 'success')
    } catch (caught) {
      toast(
        caught instanceof Error ? caught.message : tt('Import du coffre impossible'),
        'error',
      )
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className="settings-section">
      <div className="settings-section__head">
        <span className="settings-section__icon">
          <Users size={18} />
        </span>
        <div>
          <h3>{tt('Identité de partage')}</h3>
          <p>{tt('Prépare le partage de coffres avec un contact de confiance.')}</p>
        </div>
      </div>

      {identity ? (
        <>
          <p className="settings-copy">
            <Fingerprint size={15} /> <span className="mono">{identity.fingerprint}</span>
          </p>
          <p className="settings-copy">
            {tt(
              'Transmettez cette identité publique hors bande. Elle ne contient aucune clé privée.',
            )}
          </p>
          <textarea
            className="input input--mono"
            rows={4}
            readOnly
            value={JSON.stringify(publicIdentity, null, 2)}
            aria-label={tt('Identité publique')}
          />
          <div className="settings-actions settings-actions--start">
            <button
              type="button"
              className="button button--secondary"
              onClick={() => void copyIdentity()}
            >
              <Copy size={16} />
              {copied === 'identity' ? tt('Identité copiée') : tt('Copier l’identité publique')}
            </button>
          </div>
          {inviteQr && (
            <div className="offline-share__qr">
              <img src={inviteQr} alt={tt('QR code de mon identité publique')} />
              <span>
                {tt(
                  'Scannez ce QR code avec l’appareil du parent, ou transmettez ce payload à la main.',
                )}
              </span>
            </div>
          )}
          {invitePayload && (
            <>
              <textarea
                className="input input--mono"
                rows={3}
                readOnly
                value={invitePayload}
                aria-label={tt('Payload d’invitation')}
              />
              <p className="settings-copy">
                {tt(
                  'Ce QR code ne contient que des clés publiques, aucun secret. L’empreinte reste à confronter hors bande : le parent doit la vérifier avec vous avant de générer le paquet.',
                )}
              </p>
            </>
          )}
        </>
      ) : (
        <>
          <p className="settings-copy">{tt('Aucune identité de partage pour ce coffre.')}</p>
          <div className="settings-actions settings-actions--start">
            <button
              type="button"
              className="button button--secondary"
              onClick={() => void create()}
              disabled={busy !== null}
            >
              {busy === 'identity' ? (
                <LoaderCircle size={16} className="spin" />
              ) : (
                <Users size={16} />
              )}
              {tt('Créer mon identité')}
            </button>
          </div>
        </>
      )}

      <details className="settings-help">
        <summary>{tt('Créer un paquet de partage')}</summary>
        <div className="form-grid">
          <label className="field field--full">
            <span className="field__label">{tt('Coffre à partager')}</span>
            <select
              className="input"
              value={shareVaultId}
              onChange={(event) => {
                setShareVaultId(event.target.value)
                closeRemovalGuidance()
                setRevocationResult(null)
              }}
            >
              {vaults.map((vault) => (
                <option key={vault.id} value={vault.id}>
                  {vault.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field field--full">
            <span className="field__label">
              {tt('Identités des membres (une par ligne)')}
            </span>
            <textarea
              className="input input--mono"
              rows={3}
              value={memberText}
              onChange={(event) => setMemberText(event.target.value)}
              placeholder={tt('Collez une identité publique JSON par ligne')}
              spellCheck={false}
            />
          </label>
          <label className="field field--full">
            <span className="field__label">
              {tt('QR d’identité de l’enfant (scanné ou saisi)')}
            </span>
            <textarea
              className="input input--mono"
              rows={3}
              value={inviteText}
              onChange={(event) => {
                setInviteText(event.target.value)
                setInviteVerified(null)
                setInviteError(null)
              }}
              placeholder={tt('Collez le payload lu dans le QR code')}
              spellCheck={false}
            />
            <span className="field__hint">
              {tt(
                'L’empreinte est recalculée depuis les clés publiques et doit concorder ; confrontez-la ensuite hors bande avec l’enfant.',
              )}
            </span>
          </label>
          <div className="settings-actions settings-actions--start">
            <button
              type="button"
              className="button button--secondary"
              onClick={() => void verifyInvite(inviteText)}
              disabled={busy !== null || !inviteText.trim()}
            >
              <QrCode size={16} />
              {tt('Vérifier et ajouter le membre')}
            </button>
            <button
              type="button"
              className="button button--secondary"
              onClick={() => void toggleScan()}
              disabled={busy !== null}
            >
              {scanning ? <X size={16} /> : <Camera size={16} />}
              {scanning ? tt('Arrêter le scan') : tt('Scanner avec la caméra')}
            </button>
          </div>
          <video
            ref={videoRef}
            className="input"
            muted
            playsInline
            hidden={!scanning}
            aria-label={tt('Vue de la caméra pour scanner le QR code')}
          />
          {inviteVerified && !inviteError && (
            <p className="settings-copy" role="status">
              <Fingerprint size={15} /> <span className="mono">{inviteVerified}</span>{' '}
              {tt(
                'Empreinte vérifiée : confrontez cette empreinte hors bande avec l’enfant avant de générer le paquet.',
              )}
            </p>
          )}
          {inviteError && (
            <p className="form-error" role="alert">
              {inviteError}
            </p>
          )}
          <label className="field">
            <span className="field__label">{tt('Rôle des nouveaux membres')}</span>
            <select
              className="input"
              aria-label={tt('Rôle des nouveaux membres')}
              value={newMemberRole}
              onChange={(event) =>
                setNewMemberRole(event.target.value as ShareRole)
              }
            >
              <option value="read">{tt('Lecture')}</option>
              <option value="write">{tt('Écriture')}</option>
            </select>
            <span className="field__hint">
              {tt(
                'Un enfant déclaré doit être en lecture seule ; un adolescent ou un adulte, en écriture.',
              )}
            </span>
          </label>
        </div>
        <div className="settings-actions settings-actions--start">
          <button
            type="button"
            className="button button--secondary"
            onClick={() => void generatePackage()}
            disabled={busy !== null || !shareVaultId}
          >
            {busy === 'package' ? (
              <LoaderCircle size={16} className="spin" />
            ) : (
              <Package size={16} />
            )}
            {tt('Générer le paquet')}
          </button>
          <button
            type="button"
            className="button button--secondary"
            onClick={() => void generateBundle()}
            disabled={busy !== null || !shareVaultId}
          >
            {busy === 'bundle' ? (
              <LoaderCircle size={16} className="spin" />
            ) : (
              <Package size={16} />
            )}
            {tt('Générer le paquet complet')}
          </button>
        </div>
        {packageText && (
          <>
            <textarea
              className="input input--mono"
              rows={6}
              readOnly
              value={packageText}
              aria-label={tt('Paquet de partage')}
            />
            <div className="settings-actions settings-actions--start">
              <button
                type="button"
                className="button button--secondary"
                onClick={() => void copyPackage()}
              >
                <Copy size={16} />
                {copied === 'package' ? tt('Paquet copié') : tt('Copier le paquet')}
              </button>
              <button
                type="button"
                className="button button--secondary"
                onClick={() =>
                  downloadFile(
                    packageText,
                    `partage-${shareVaultId}.coffre-shared.json`,
                    'application/json',
                  )
                }
              >
                <Package size={16} />
                {tt('Télécharger le paquet')}
              </button>
              <button
                type="button"
                className="button button--secondary"
                onClick={() =>
                  downloadFile(
                    packageText,
                    familyInviteFilename(shareVaultId),
                    'application/json',
                  )
                }
              >
                <Package size={16} />
                {tt('Télécharger l’invitation (.coffre-invite)')}
              </button>
            </div>
          </>
        )}
        <p className="settings-copy">
          {tt(
            'Le rôle signé est vérifié à l’import : un membre en lecture seule ne peut pas modifier ce coffre dans l’application.',
          )}
        </p>
      </details>

      <details className="settings-help">
        <summary>{tt('Membres du coffre')}</summary>
        {members.length === 0 ? (
          <p className="settings-copy">{tt('Aucun membre enregistré.')}</p>
        ) : (
          <div className="detail-list">
            {members.map((member) => (
              <div className="detail-row" key={member.fingerprint}>
                <span className="detail-row__label">
                  <span className="mono">{member.fingerprint}</span>
                </span>
                <span className="detail-row__value">
                  <span className="detail-row__text">
                    {member.role === 'write' ? tt('Écriture') : tt('Lecture')}
                    {member.fingerprint === adminFingerprint
                      ? ` · ${tt('Administrateur')}`
                      : ''}
                    {familyBadge(member.fingerprint)}
                  </span>
                  {member.fingerprint === adminFingerprint ||
                  adminFingerprint !== identity?.fingerprint ||
                  familyLinkByChild.has(member.fingerprint) ? null : (
                    <span className="detail-row__actions">
                      <button
                        type="button"
                        className="button button--danger-text"
                        onClick={() => void revoke(member.fingerprint)}
                        disabled={busy !== null}
                      >
                        {tt('Révoquer')}
                      </button>
                    </span>
                  )}
                </span>
              </div>
            ))}
          </div>
        )}
        <p className="settings-copy">
          {tt(
            'Un membre révoqué conserve l’ancienne clé pour les contenus déjà reçus.',
          )}
        </p>
      </details>

      {members.length > 0 && (
        <details className="settings-help">
          <summary>{tt('Liens familiaux')}</summary>
          <p className="settings-copy">
            {tt(
              'Catégorie déclarative définie par l’administrateur épinglé. Elle ne donne aucun droit : seul le rôle signé du paquet compte, et un enfant est en lecture seule.',
            )}
          </p>
          <p className="settings-copy">
            {tt(
              'Promouvoir, rétrograder ou déclarer adulte produit un nouveau paquet complet signé par l’administrateur épinglé, affiché dans « Créer un paquet de partage » : transmettez-le au membre concerné.',
            )}
          </p>
          <p className="settings-copy">
            {tt(
              'Pour un appareil perdu ou un membre à retirer, utilisez les guidages de chaque lien familial : les cinq limites s’affichent avant confirmation.',
            )}
          </p>
          <p className="settings-copy">
            {tt('Contact d’urgence familial : cette configuration se fait sur l’appareil de l’enfant, dans « Accès d’urgence » de son coffre personnel — pas sur le coffre familial. Le coffre familial n’a pas d’enveloppe d’urgence propre en v1 : l’administrateur épinglé en est le recours, et la perte de son identité se traite par recréation de l’identité puis ré-émission des paquets. Sur l’appareil de l’enfant, choisissez « Famille : un parent » ou « Famille : deux parents » avec l’identité publique du parent (payload affiché sur l’appareil du parent, collé ou saisi à la main — pas de caméra dans ce parcours d’urgence).')}
          </p>
          {familyLinks.length === 0 ? (
            <p className="settings-copy">{tt('Aucun lien familial déclaré.')}</p>
          ) : (
            <div className="detail-list">
              {familyLinks.map((link) => (
                <div key={link.childFingerprint}>
                  <div className="detail-row">
                  <span className="detail-row__label">
                    <span className="mono">{link.childFingerprint}</span>
                  </span>
                  <span className="detail-row__value">
                    <span className="detail-row__text">
                      {tt('Famille')} · {familyCategoryLabel(link.category)}
                    </span>
                    {isFamilyAdmin && (
                      <span className="detail-row__actions">
                        {link.category === 'enfant' && (
                          <button
                            type="button"
                            className="button button--secondary"
                            onClick={() =>
                              void changeCategory(link.childFingerprint, 'adolescent')
                            }
                            disabled={busy !== null}
                          >
                            {busy === 'role' ? (
                              <LoaderCircle size={16} className="spin" />
                            ) : null}
                            {tt('Promouvoir en adolescent')}
                          </button>
                        )}
                        {link.category === 'adolescent' && (
                          <>
                            <button
                              type="button"
                              className="button button--secondary"
                              onClick={() =>
                                void changeCategory(link.childFingerprint, 'enfant')
                              }
                              disabled={busy !== null}
                            >
                              {busy === 'role' ? (
                                <LoaderCircle size={16} className="spin" />
                              ) : null}
                              {tt('Rétrograder')}
                            </button>
                            <button
                              type="button"
                              className="button button--secondary"
                              onClick={() =>
                                void changeCategory(link.childFingerprint, 'adulte')
                              }
                              disabled={busy !== null}
                            >
                              {busy === 'role' ? (
                                <LoaderCircle size={16} className="spin" />
                              ) : null}
                              {tt('Déclarer adulte')}
                            </button>
                          </>
                        )}
                        {link.category === 'adulte' && (
                          <button
                            type="button"
                            className="button button--secondary"
                            onClick={() =>
                              void changeCategory(link.childFingerprint, 'enfant')
                            }
                            disabled={busy !== null}
                          >
                            {busy === 'role' ? (
                              <LoaderCircle size={16} className="spin" />
                            ) : null}
                            {tt('Rétrograder')}
                          </button>
                        )}
                        <button
                          type="button"
                          className="button button--danger-text"
                          onClick={() => void removeLink(link.childFingerprint)}
                          disabled={busy !== null}
                        >
                          {tt('Retirer')}
                        </button>
                      </span>
                    )}
                  </span>
                  </div>
                  {isFamilyAdmin && (
                    <div className="settings-actions settings-actions--start">
                      <button
                        type="button"
                        className="button button--secondary"
                        onClick={() =>
                          openRemovalGuidance(link.childFingerprint, 'lost-device')
                        }
                        disabled={busy !== null}
                      >
                        {tt('Appareil perdu')}
                      </button>
                      <button
                        type="button"
                        className="button button--secondary"
                        onClick={() =>
                          openRemovalGuidance(link.childFingerprint, 'remove-member')
                        }
                        disabled={busy !== null}
                      >
                        {tt('Retirer ce membre')}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
          {removalRequest &&
            (() => {
              const guidance = familyRemovalGuidance(removalRequest.kind)
              return (
                <div
                  className="settings-copy"
                  role="region"
                  aria-label={tt(guidance.title)}
                >
                  <p>
                    <strong>{tt(guidance.title)}</strong> ·{' '}
                    <span className="mono">{removalRequest.fingerprint}</span>
                  </p>
                  <p>{tt(guidance.intro)}</p>
                  <p>
                    {tt(
                      'Avant de confirmer, lisez ces cinq limites : le retrait ne peut pas les reprendre.',
                    )}
                  </p>
                  <ol>
                    {FAMILY_REVOCATION_LIMITS.map((limit) => (
                      <li key={limit}>{tt(limit)}</li>
                    ))}
                  </ol>
                  <label className="checkbox">
                    <input
                      type="checkbox"
                      checked={removalAcknowledged}
                      onChange={(event) =>
                        setRemovalAcknowledged(event.target.checked)
                      }
                    />
                    <span>
                      {tt('Je confirme avoir compris ces cinq limites.')}
                    </span>
                  </label>
                  <div className="settings-actions settings-actions--start">
                    <button
                      type="button"
                      className="button button--danger-text"
                      onClick={() => void confirmRemoval()}
                      disabled={busy !== null || !removalAcknowledged}
                    >
                      {busy === 'revoke' ? (
                        <LoaderCircle size={16} className="spin" />
                      ) : null}
                      {tt(guidance.confirmLabel)}
                    </button>
                    <button
                      type="button"
                      className="button button--secondary"
                      onClick={closeRemovalGuidance}
                      disabled={busy !== null}
                    >
                      {tt('Annuler')}
                    </button>
                  </div>
                </div>
              )
            })()}
          {revocationResult && (
            <div
              className="settings-copy"
              role="region"
              aria-label={tt('Nouveau paquet pour les membres restants')}
            >
              <p>
                <strong>{tt('Nouveau paquet pour les membres restants')}</strong>
              </p>
              <p>
                {revocationResult.kind === 'lost-device'
                  ? tt(
                      'Ré-invitez le membre depuis son nouvel appareil : demandez-lui le QR code de sa nouvelle identité publique (ou la saisie de cette identité), confrontez l’empreinte hors bande dans « Créer un paquet de partage », ajoutez la nouvelle identité, générez l’invitation (.coffre-invite) et transmettez-la-lui.',
                    )
                  : tt(
                      'Aucune ré-invitation : transmettez ce nouveau paquet aux membres restants seulement.',
                    )}
              </p>
              <textarea
                className="input input--mono"
                rows={6}
                readOnly
                value={revocationResult.bundleText}
                aria-label={tt('Nouveau paquet après révocation')}
              />
              <div className="settings-actions settings-actions--start">
                <button
                  type="button"
                  className="button button--secondary"
                  onClick={() => void copyPackage()}
                >
                  <Copy size={16} />
                  {copied === 'package'
                    ? tt('Paquet copié')
                    : tt('Copier le paquet')}
                </button>
                <button
                  type="button"
                  className="button button--secondary"
                  onClick={() =>
                    downloadFile(
                      revocationResult.bundleText,
                      `partage-${shareVaultId}.coffre-shared.json`,
                      'application/json',
                    )
                  }
                >
                  <Package size={16} />
                  {tt(
                    'Télécharger le bundle pour les membres restants (.coffre-shared.json)',
                  )}
                </button>
              </div>
            </div>
          )}
          {isFamilyAdmin && childCandidates.length > 0 && (
            <>
              <div className="form-grid">
                <label className="field">
                  <span className="field__label">{tt('Membre enfant')}</span>
                  <select
                    className="input"
                    aria-label={tt('Membre enfant')}
                    value={familyChild}
                    onChange={(event) => setFamilyChild(event.target.value)}
                  >
                    {childCandidates.map((member) => (
                      <option key={member.fingerprint} value={member.fingerprint}>
                        {member.fingerprint}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span className="field__label">{tt('Catégorie familiale')}</span>
                  <select
                    className="input"
                    aria-label={tt('Catégorie familiale')}
                    value={familyCategory}
                    onChange={(event) =>
                      setFamilyCategory(event.target.value as FamilyCategory)
                    }
                  >
                    <option value="enfant">{tt('Enfant')}</option>
                    <option value="adolescent">{tt('Adolescent')}</option>
                    <option value="adulte">{tt('Adulte')}</option>
                  </select>
                </label>
              </div>
              <div className="settings-actions settings-actions--start">
                <button
                  type="button"
                  className="button button--secondary"
                  onClick={() => void declareLink()}
                  disabled={busy !== null || !familyChild}
                >
                  {busy === 'family' ? (
                    <LoaderCircle size={16} className="spin" />
                  ) : null}
                  {tt('Déclarer le lien familial')}
                </button>
              </div>
            </>
          )}
        </details>
      )}

      {(members.length > 0 || adminFingerprint) && hasPackage && (
        <details className="settings-help" open={Boolean(sharedStatus)}>
          <summary>{tt('Synchronisation par dossier')}</summary>
        <p className="settings-copy">
          {tt(
            'Chaque membre dépose un bundle signé dans un dossier commun. Les fichiers restent chiffrés ; choisissez un dossier déjà synchronisé (iCloud Drive, Dropbox, Syncthing…).',
          )}
        </p>
        {sharedStatus ? (
          <>
            <p className="settings-copy">
              <FolderOpen size={15} />{' '}
              <span className="mono">{sharedStatus.dir}</span>
            </p>
            <p className="settings-copy">
              {tt('Dernière synchronisation :')}{' '}
              {sharedStatus.lastSyncAt
                ? formatDateTime(sharedStatus.lastSyncAt)
                : tt('jamais')}
            </p>
            {sharedStatus.lastWarning && (
              <p className="form-error" role="alert">
                {sharedStatus.lastWarning}
              </p>
            )}
            <div className="settings-actions settings-actions--start">
              <button
                type="button"
                className="button button--primary"
                onClick={() => void runSharedSync()}
                disabled={sharedBusy !== null}
              >
                {sharedBusy === 'sync' ? (
                  <LoaderCircle size={16} className="spin" />
                ) : (
                  <RefreshCw size={16} />
                )}
                {tt('Synchroniser maintenant')}
              </button>
              <button
                type="button"
                className="button button--secondary"
                onClick={() => void chooseSharedFolder()}
                disabled={sharedBusy !== null}
              >
                <FolderOpen size={16} />
                {tt('Changer de dossier')}
              </button>
              <button
                type="button"
                className="button button--danger-text"
                onClick={() => void disableShared()}
                disabled={sharedBusy !== null}
              >
                {tt('Désactiver')}
              </button>
            </div>
            <p className="field__hint">
              {tt(
                'Synchronisation automatique toutes les 60 secondes lorsque le coffre est déverrouillé.',
              )}
            </p>
          </>
        ) : (
          <div className="settings-actions settings-actions--start">
            <button
              type="button"
              className="button button--secondary"
              onClick={() => void chooseSharedFolder()}
              disabled={sharedBusy !== null}
            >
              {sharedBusy === 'choose' ? (
                <LoaderCircle size={16} className="spin" />
              ) : (
                <FolderOpen size={16} />
              )}
              {tt('Choisir un dossier')}
            </button>
          </div>
        )}
        </details>
      )}

      <details className="settings-help">
        <summary>{tt('Importer un coffre partagé')}</summary>
        <label className="field field--full">
          <span className="field__label">{tt('Fichier de partage')}</span>
          <input
            className="input"
            type="file"
            accept=".json,.coffre-shared,.coffre-invite,application/json"
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (!file) return
              void file.text().then((text) => setImportText(text))
            }}
          />
        </label>
        <label className="field field--full">
          <span className="field__label">{tt('Paquet de partage')}</span>
          <textarea
            className="input input--mono"
            rows={5}
            value={importText}
            onChange={(event) => setImportText(event.target.value)}
            placeholder={tt('Collez le paquet JSON reçu')}
            spellCheck={false}
          />
        </label>
        <p className="settings-copy">
          {tt('Le paquet complet contient les éléments chiffrés du coffre. Le paquet de clé seule n’ajoute que le coffre vide.')}
        </p>
        <p className="settings-copy">
          {tt(
            'Un fichier .coffre-invite est le même paquet renommé pour l’usage familial : il s’importe ici comme un paquet de partage.',
          )}
        </p>
        <label className="field field--full">
          <span className="field__label">{tt('Nom du coffre importé')}</span>
          <input
            className="input"
            value={importName}
            onChange={(event) => setImportName(event.target.value)}
            maxLength={80}
          />
        </label>
        <div className="settings-actions settings-actions--start">
          <button
            type="button"
            className="button button--secondary"
            onClick={() => void importPackage()}
            disabled={busy !== null || !importText.trim() || !importName.trim()}
          >
            {busy === 'import' ? (
              <LoaderCircle size={16} className="spin" />
            ) : (
              <Package size={16} />
            )}
            {tt('Importer le coffre')}
          </button>
        </div>
      </details>
    </section>
  )
}
