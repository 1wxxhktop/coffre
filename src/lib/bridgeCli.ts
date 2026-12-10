/**
 * Requêtes du CLI (`coffre-cli`) servies par le pont natif desktop (lot X11,
 * phase Unix).
 *
 * Le CLI ne reçoit jamais la clé maîtresse ni le mot de passe : il demande à
 * l'application déverrouillée des opérations bornées (cli-list, cli-get,
 * cli-totp), échangées sur le même canal chiffré que l'extension (mêmes
 * directions AAD, compteurs et session), mais avec une clé d'appairage
 * distincte. Les réponses sont additives au protocole v2 : un ancien desktop
 * répond unknown-type aux requêtes inconnues et le CLI retombe alors sur la
 * saisie du mot de passe dans le terminal.
 *
 * Minimisation : cli-list ne renvoie que id/type/titre/nom d'utilisateur (ce
 * que la commande list affiche déjà, plus l'id qui sert à cibler cli-get) ;
 * cli-get ne renvoie que le champ
 * demandé ; cli-totp renvoie le code calculé côté application, jamais le
 * secret TOTP. Chaque révélation est journalisée (cli-access) avant l'envoi
 * de la valeur.
 */

import { generateTotp, isTotpUri, parseTotpUri } from './totp'
import type { ActivityKind, VaultItem, VaultSummary } from './types'

export interface CliBridgeContext {
  items: ReadonlyArray<VaultItem>
  vaults: ReadonlyArray<VaultSummary>
  recordActivity: (
    kind: ActivityKind,
    detail: string,
    host?: string,
  ) => Promise<void>
}

type CliPayload = Record<string, unknown>

/** Type de client d'une session du pont natif (extension ou CLI). */
export type BridgeSessionKind = 'extension' | 'cli'

/** Types réservés aux sessions CLI (appairées avec la clé CLI distincte). */
export const CLI_BRIDGE_TYPES = new Set(['cli-list', 'cli-get', 'cli-totp'])

/**
 * Types du protocole extension traités par handlePayload (NativeBridge).
 * Le type status chiffré y figure : l'extension l'utilise après appairage ;
 * le status en clair des trames de navigation ne passe pas par handlePayload
 * et reste disponible dans les deux sens.
 */
export const EXTENSION_BRIDGE_TYPES = new Set([
  'search',
  'assess-host',
  'phishing-choice',
  'fill',
  'record-generated-password',
  'save-card',
  'save-identity',
  'check-login',
  'save-login',
  'passkey-create',
  'passkey-get',
  'status',
])

/**
 * Cloisonnement par kind de session : une session extension ne peut pas
 * invoquer les types cli-* et une session CLI ne peut pas invoquer les
 * types extension (écriture dans le coffre, passkeys, remplissage…).
 * Tout type inconnu des deux listes est refusé dans les deux sens.
 */
export function cliKindAllows(kind: BridgeSessionKind, type: unknown): boolean {
  if (typeof type !== 'string') return false
  if (CLI_BRIDGE_TYPES.has(type)) return kind === 'cli'
  if (EXTENSION_BRIDGE_TYPES.has(type)) return kind === 'extension'
  return false
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function recordOf(item: VaultItem): Record<string, unknown> {
  return item as unknown as Record<string, unknown>
}

function urlsOf(item: VaultItem): string[] {
  const urls = recordOf(item).urls
  return Array.isArray(urls)
    ? urls.filter((url): url is string => typeof url === 'string')
    : []
}

/** Recherche alignée sur coffre-cli : id exact, sinon titre/nom/URL. */
function findActiveItem(
  items: ReadonlyArray<VaultItem>,
  query: string,
  vaultId?: string,
): VaultItem | null {
  const needle = query.trim().toLowerCase()
  if (!needle) return null
  for (const item of items) {
    if (item.deletedAt) continue
    if (vaultId && item.vaultId !== vaultId) continue
    if (item.id === query) return item
    const searchable = [
      item.id,
      item.title,
      text(recordOf(item).username),
      urlsOf(item).join(' '),
    ]
      .join(' ')
      .toLowerCase()
    if (searchable.includes(needle)) return item
  }
  return null
}

/**
 * Résout le coffre demandé par le CLI. vaultIds vient de l'en-tête (non
 * chiffré) du fichier .coffre passé au CLI : sans intersection avec les
 * coffres déverrouillés dans l'application, on refuse — le CLI retombe alors
 * sur son fichier plutôt que de servir silencieusement un autre coffre.
 */
function vaultMismatch(
  payload: CliPayload,
  vaults: ReadonlyArray<VaultSummary>,
): boolean {
  const ids = payload.vaultIds
  if (!Array.isArray(ids) || ids.length === 0) return false
  const known = new Set(vaults.map((vault) => vault.id))
  return !ids.some((id) => typeof id === 'string' && known.has(id))
}

function resolveVault(
  payload: CliPayload,
  vaults: ReadonlyArray<VaultSummary>,
): { vaultId?: string } | { error: string } {
  const vault = text(payload.vault).trim()
  if (!vault || vault === '*') return {}
  const found = vaults.find(
    (entry) => entry.id === vault || entry.name.toLowerCase() === vault.toLowerCase(),
  )
  return found ? { vaultId: found.id } : { error: 'vault-not-found' }
}

/**
 * Champ demandé par cli-get. Liste fermée (password/username/notes/URL)
 * plus les champs personnalisés par étiquette, comme coffre:// côté CLI.
 * Aucun autre champ du contenu n'est exposé par le pont.
 *
 * Sémantique alignée sur le chemin local du CLI (field_value dans
 * coffre-cli) : un champ connu absent ou non chaîne vaut la chaîne vide,
 * retournée avec succès (et journalisée par l'appelant) — jamais un
 * field-not-found qui ferait retomber le CLI sur la saisie terminal pour
 * ensuite réussir en local. Seul un champ hors liste fermée sans champ
 * personnalisé correspondant reste introuvable (named_field_value).
 */
function fieldValue(item: VaultItem, fieldRaw: string): string | null {
  const field = fieldRaw.trim().toLowerCase()
  if (!field) return null
  if (field === 'url' || field === 'urls' || field === 'website') {
    return urlsOf(item)[0] ?? ''
  }
  if (field === 'customfields') return ''
  if (field === 'password' || field === 'username' || field === 'notes') {
    const value = recordOf(item)[field]
    return typeof value === 'string' ? value : ''
  }
  const custom = item.customFields.find(
    (entry) => entry.label.toLowerCase() === fieldRaw.trim().toLowerCase(),
  )
  return custom ? custom.value : null
}

function failure(error: string): unknown {
  return { type: 'cli-result', ok: false, error }
}

export async function handleCliBridgePayload(
  payload: CliPayload,
  context: CliBridgeContext,
): Promise<unknown> {
  if (vaultMismatch(payload, context.vaults)) {
    return failure('vault-mismatch')
  }
  const resolved = resolveVault(payload, context.vaults)
  if ('error' in resolved) return failure(resolved.error)
  const vaultId = resolved.vaultId

  switch (payload.type) {
    case 'cli-list': {
      const items = context.items
        .filter((item) => !item.deletedAt)
        .filter((item) => !vaultId || item.vaultId === vaultId)
        .map((item) => ({
          id: item.id,
          type: item.type,
          title: item.title,
          username: text(recordOf(item).username),
        }))
      await context.recordActivity('cli-access', 'list', 'cli')
      return { type: 'cli-list-result', ok: true, items }
    }
    case 'cli-get': {
      const item = findActiveItem(context.items, text(payload.query), vaultId)
      if (!item) return failure('not-found')
      const value = fieldValue(item, text(payload.field) || 'password')
      if (value === null) return failure('field-not-found')
      await context.recordActivity('cli-access', `get:${item.title}`, 'cli')
      return { type: 'cli-result', ok: true, value }
    }
    case 'cli-totp': {
      const item = findActiveItem(context.items, text(payload.query), vaultId)
      if (!item) return failure('not-found')
      const uri = text(recordOf(item).totp)
      if (!uri || !isTotpUri(uri)) return failure('no-totp')
      let code: string
      try {
        code = await generateTotp(parseTotpUri(uri))
      } catch {
        return failure('no-totp')
      }
      await context.recordActivity('cli-access', `totp:${item.title}`, 'cli')
      return { type: 'cli-result', ok: true, value: code }
    }
    default:
      return { type: 'protocol-error', error: 'unknown-type' }
  }
}