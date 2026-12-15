import { useState } from 'react'
import { LoaderCircle, ShieldCheck, Trash2 } from 'lucide-react'
import { formatDateTime } from '../lib/settings'
import { useI18n } from '../state/I18nProvider'
import { useToast } from '../state/ToastProvider'
import { useVault } from '../state/VaultProvider'
import {
  familyEmergencyPresetSpec,
  hasPersonalVault,
  parseFamilyEmergencyContacts,
  type FamilyEmergencyPreset,
} from '../lib/emergencyVault'

export function EmergencyAccessSettings() {
  const {
    vaults,
    getEmergencyAccess,
    createEmergencyAccess,
    createShamirEmergencyAccess,
    removeEmergencyAccess,
  } = useVault()
  const { tt } = useI18n()
  const { toast } = useToast()
  const [record, setRecord] = useState(() => getEmergencyAccess())
  const [mode, setMode] = useState<'immediate' | 'shamir'>('immediate')
  const [contactText, setContactText] = useState('')
  const [shamirText, setShamirText] = useState('')
  const [threshold, setThreshold] = useState(2)
  const [preset, setPreset] = useState<'free' | FamilyEmergencyPreset>('free')
  const [parentTexts, setParentTexts] = useState<[string, string]>(['', ''])
  const [busy, setBusy] = useState(false)
  // Garde S10 : préréglages familiaux réservés au coffre personnel. Sans
  // coffre personnel dans le fichier ouvert (signal VaultSummary.
  // adminFingerprint), les options de préréglage sont masquées et le mode
  // libre préexistant reste inchangé.
  const presetsAllowed = hasPersonalVault(vaults)
  const activePreset = presetsAllowed ? preset : 'free'
  const presetSpec =
    activePreset === 'free' ? null : familyEmergencyPresetSpec(activePreset)

  const create = async () => {
    if (busy) return
    if (activePreset === 'free') {
      if (mode === 'immediate' && !contactText.trim()) return
      if (mode === 'shamir' && !shamirText.trim()) return
    } else if (
      parentTexts.slice(0, presetSpec?.contacts).some((text) => !text.trim())
    ) {
      return
    }
    setBusy(true)
    try {
      if (presetSpec) {
        // Préréglage familial : validation stricte (nombre, identité JSON ou
        // payload QR S08, parents distincts), puis enveloppe existante via le
        // provider — aucun nouveau mode d’enveloppe.
        const contacts = await parseFamilyEmergencyContacts(
          activePreset as FamilyEmergencyPreset,
          parentTexts.slice(0, presetSpec.contacts),
        )
        const jsons = contacts.map((contact) => JSON.stringify(contact))
        if (activePreset === 'one-parent') {
          await createEmergencyAccess(jsons[0], { familyPreset: true })
        } else {
          await createShamirEmergencyAccess(jsons, presetSpec.threshold, {
            familyPreset: true,
          })
        }
      } else if (mode === 'immediate') {
        await createEmergencyAccess(contactText)
      } else {
        await createShamirEmergencyAccess(shamirText.split('\n'), threshold)
      }
      setRecord(getEmergencyAccess())
      setContactText('')
      setShamirText('')
      setParentTexts(['', ''])
      toast(tt('Accès d’urgence configuré'), 'success')
    } catch (caught) {
      toast(
        caught instanceof Error ? caught.message : tt('Configuration impossible'),
        'error',
      )
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (busy) return
    setBusy(true)
    try {
      await removeEmergencyAccess()
      setRecord(null)
      toast(tt('Accès d’urgence supprimé'), 'success')
    } catch (caught) {
      toast(
        caught instanceof Error ? caught.message : tt('Suppression impossible'),
        'error',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="settings-section">
      <div className="settings-section__head">
        <span className="settings-section__icon">
          <ShieldCheck size={18} />
        </span>
        <div>
          <h3>{tt('Accès d’urgence')}</h3>
          <p>{tt('Enveloppe la clé maîtresse pour un contact de confiance.')}</p>
        </div>
      </div>

      {record ? (
        <>
          <p className="settings-copy">
            {tt('Contact configuré le')} {formatDateTime(record.createdAt)}
          </p>
          {record.mode === 'immediate' ? (
            <p className="settings-copy mono">{record.contact.fingerprint}</p>
          ) : (
            <>
              <p className="settings-copy">
                {record.threshold}/{record.total}{' '}
                {tt('contacts requis pour ouvrir l’accès d’urgence')}
              </p>
              <div className="detail-list">
                {record.shares.map((share) => (
                  <div className="detail-row" key={share.contact.fingerprint}>
                    <span className="detail-row__label">
                      <span className="mono">{share.contact.fingerprint}</span>
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
          <div className="settings-actions settings-actions--start">
            <button
              type="button"
              className="button button--danger-text"
              onClick={() => void remove()}
              disabled={busy}
            >
              {busy ? (
                <LoaderCircle size={16} className="spin" />
              ) : (
                <Trash2 size={16} />
              )}
              {tt('Supprimer l’accès d’urgence')}
            </button>
          </div>
        </>
      ) : (
        <>
          <label className="field field--full">
            <span className="field__label">{tt('Configuration d’accès d’urgence')}</span>
            <select
              className="input"
              value={activePreset}
              onChange={(event) =>
                setPreset(event.target.value as 'free' | FamilyEmergencyPreset)
              }
            >
              <option value="free">{tt('Configuration libre')}</option>
              {presetsAllowed && (
                <>
                  <option value="one-parent">{tt('Famille : un parent')}</option>
                  <option value="two-parents">{tt('Famille : deux parents')}</option>
                </>
              )}
            </select>
          </label>
          {!presetsAllowed && (
            <p className="settings-copy">
              {tt('Préréglages familiaux réservés au coffre personnel : le fichier ouvert ne contient aucun coffre personnel. Le coffre familial partagé n’a pas d’enveloppe d’urgence via ces préréglages en v1 — l’administrateur épinglé en est le recours.')}
            </p>
          )}
          {activePreset === 'free' ? (
            <>
            <label className="field field--full">
              <span className="field__label">{tt('Mode d’accès d’urgence')}</span>
              <select
                className="input"
                value={mode}
                onChange={(event) =>
                  setMode(event.target.value === 'shamir' ? 'shamir' : 'immediate')
                }
              >
                <option value="immediate">{tt('Contact unique (immédiat)')}</option>
                <option value="shamir">{tt('Shamir 2/3')}</option>
              </select>
            </label>
            {mode === 'immediate' ? (
              <label className="field field--full">
                <span className="field__label">{tt('Identité du contact')}</span>
                <textarea
                  className="input input--mono"
                  rows={4}
                  value={contactText}
                  onChange={(event) => setContactText(event.target.value)}
                  placeholder={tt('Collez l’identité publique JSON du contact')}
                  spellCheck={false}
                />
              </label>
            ) : (
              <>
                <label className="field field--full">
                  <span className="field__label">
                    {tt('Identités des contacts (une par ligne)')}
                  </span>
                  <textarea
                    className="input input--mono"
                    rows={4}
                    value={shamirText}
                    onChange={(event) => setShamirText(event.target.value)}
                    placeholder={tt('Collez une identité publique JSON par ligne')}
                    spellCheck={false}
                  />
                </label>
                <label className="field">
                  <span className="field__label">{tt('Contacts requis')}</span>
                  <select
                    className="input"
                    value={threshold}
                    onChange={(event) => setThreshold(Number(event.target.value))}
                  >
                    <option value={2}>2</option>
                    <option value={3}>3</option>
                  </select>
                </label>
              </>
            )}
            </>
          ) : activePreset === 'one-parent' ? (
            <>
              <p className="settings-copy">
                {tt('Préréglage familial pour le coffre personnel de l’enfant : la clé maîtresse est enveloppée immédiatement pour ce parent. Le parent doit posséder le fichier de l’enfant et sa clé privée pour l’ouvrir — sans serveur, aucun délai ne peut lui être imposé.')}
              </p>
              <p className="settings-copy">
                {tt('Vérifiez l’empreinte du parent hors bande avant de configurer : le payload collé ou saisi doit être celui du parent.')}
              </p>
              <p className="settings-copy">
                {tt('Collez ou saisissez le payload affiché sur l’appareil du parent : aucun scan caméra dans ce parcours d’urgence — la caméra reste disponible dans l’ajout de membre familial (S08).')}
              </p>
              <label className="field field--full">
                <span className="field__label">
                  {tt('Identité publique du parent (QR S08 ou JSON)')}
                </span>
                <textarea
                  className="input input--mono"
                  rows={4}
                  value={parentTexts[0]}
                  onChange={(event) => setParentTexts((prev) => [event.target.value, prev[1]])}
                  placeholder={tt('Collez le payload QR de l’identité publique ou l’identité publique JSON')}
                  spellCheck={false}
                />
              </label>
            </>
          ) : (
            <>
              <p className="settings-copy">
                {tt('Préréglage familial pour le coffre personnel de l’enfant : la clé maîtresse est partagée en Shamir entre les deux parents (seuil de 2). Deux identités parentales distinctes sont requises.')}
              </p>
              <p className="settings-copy">
                {tt('Vérifiez l’empreinte du parent hors bande avant de configurer : le payload collé ou saisi doit être celui du parent.')}
              </p>
              <p className="settings-copy">
                {tt('Collez ou saisissez le payload affiché sur l’appareil du parent : aucun scan caméra dans ce parcours d’urgence — la caméra reste disponible dans l’ajout de membre familial (S08).')}
              </p>
              <label className="field field--full">
                <span className="field__label">
                  {tt('Identité publique du premier parent (QR S08 ou JSON)')}
                </span>
                <textarea
                  className="input input--mono"
                  rows={4}
                  value={parentTexts[0]}
                  onChange={(event) => setParentTexts((prev) => [event.target.value, prev[1]])}
                  placeholder={tt('Collez le payload QR de l’identité publique ou l’identité publique JSON')}
                  spellCheck={false}
                />
              </label>
              <label className="field field--full">
                <span className="field__label">
                  {tt('Identité publique du deuxième parent (QR S08 ou JSON)')}
                </span>
                <textarea
                  className="input input--mono"
                  rows={4}
                  value={parentTexts[1]}
                  onChange={(event) => setParentTexts((prev) => [prev[0], event.target.value])}
                  placeholder={tt('Collez le payload QR de l’identité publique ou l’identité publique JSON')}
                  spellCheck={false}
                />
              </label>
            </>
          )}
          <div className="settings-actions settings-actions--start">
            <button
              type="button"
              className="button button--secondary"
              onClick={() => void create()}
              disabled={
                busy ||
                (presetSpec
                  ? parentTexts.slice(0, presetSpec.contacts).some((text) => !text.trim())
                  : mode === 'immediate'
                    ? !contactText.trim()
                    : !shamirText.trim())
              }
            >
              {busy ? (
                <LoaderCircle size={16} className="spin" />
              ) : (
                <ShieldCheck size={16} />
              )}
              {tt('Configurer l’accès d’urgence')}
            </button>
          </div>
        </>
      )}

      <p className="settings-copy">
        {tt(
          'Sans serveur, aucun délai ne peut être imposé : un accès immédiat s’ouvre dès que le contact possède le fichier et sa clé privée. En mode Shamir, le nombre de contacts configuré est requis.',
        )}
      </p>
    </section>
  )
}
