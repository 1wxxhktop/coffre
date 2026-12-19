/**
 * Import de l’export JSON déchiffré Dashlane.
 *
 * Deux niveaux de certitude (voir la fiche E07 de docs/TACHES.md) :
 *  - attesté par un export réel anonymisé du dépôt : la liste
 *    `AUTHENTIFIANT` (`title, domain, login, password, email,
 *    secondaryLogin, note`) ;
 *  - chemins documentés par les convertisseurs publics de l’export
 *    déchiffré Dashlane (pass-import et convertisseurs communautaires) :
 *    listes de notes sécurisées et de cartes de paiement aux noms de tables
 *    internes variables selon la version de l’export. Dashlane ne publie
 *    pas de schéma stable : les clés de listes sont donc rapprochées
 *    insensiblement à la casse et aux séparateurs, et les champs cherchés
 *    sous leurs alias documentés. Rien ici ne prétend couvrir un schéma
 *    officiel.
 *
 * Seul un JSON déjà déchiffré (en clair chez l’utilisateur) est lu :
 * aucun export chiffré Dashlane n’est déchiffré. Les entrées malformées
 * sont sautées et comptées ; aucun message ne reprend de valeur du fichier.
 */

import { randomId } from './crypto'
import { isTotpUri, normalizeTotpUri } from './totp'
import {
  emptyDraft,
  MAX_CUSTOM_FIELDS,
  type CustomField,
  type ItemDraft,
} from './types'

const DEFAULT_MAX_ITEMS = 5_000

type ListKind = 'credentials' | 'notes' | 'cards'

const LIST_KINDS: Record<string, ListKind> = {
  authentifiant: 'credentials',
  credentials: 'credentials',
  credential: 'credentials',
  logins: 'credentials',
  notesecur: 'notes',
  securenote: 'notes',
  notessecure: 'notes',
  securenotes: 'notes',
  notesecure: 'notes',
  paymentccclient: 'cards',
  paymentcreditcard: 'cards',
  creditcards: 'cards',
  creditcard: 'cards',
  paymentmeans: 'cards',
  paymentcard: 'cards',
  cards: 'cards',
  paymentcc: 'cards',
}

const METADATA_KEYS = new Set([
  'id',
  'guid',
  'uuid',
  'created',
  'createdat',
  'creationdate',
  'modified',
  'modifiedat',
  'updated',
  'updatedat',
  'lastmodified',
  'timestamp',
  'date',
  'order',
  'sortorder',
  'archived',
  'deleted',
  'trash',
  'categoryid',
  'spaceid',
  'userid',
  'groupid',
])

const CREDENTIAL_KEYS = new Set([
  'title',
  'name',
  'domain',
  'url',
  'website',
  'login',
  'email',
  'password',
  'note',
  'secondarylogin',
  'username2',
  'otpsecret',
  'totp',
  'otp',
  'username',
  'useridlogin',
])

const NOTE_KEYS = new Set([
  'title',
  'name',
  'content',
  'note',
  'text',
  'body',
  'value',
  'category',
])

const CARD_KEYS = new Set([
  'title',
  'name',
  'cardholder',
  'cardholdername',
  'nameoncard',
  'owner',
  'titulaire',
  'holder',
  'cardnumber',
  'number',
  'num',
  'numero',
  'expdate',
  'expiry',
  'expirydate',
  'expiration',
  'expirationdate',
  'expmonth',
  'expyear',
  'cvc',
  'cvv',
  'cvv2',
  'securitycode',
  'code',
  'pin',
  'pincode',
  'brand',
  'cardbrand',
  'network',
  'type',
  'note',
])

/**
 * Champs réellement caractéristiques d’un type de liste (hors titre/nom,
 * trop génériques) : une liste unique ne suffit à détecter un export
 * Dashlane que si l’une de ses entrées en porte au moins un.
 */
const CHARACTERISTIC_KEYS: Record<ListKind, ReadonlySet<string>> = {
  credentials: new Set(['domain', 'login', 'password', 'secondarylogin', 'otpsecret']),
  notes: new Set(['content', 'note', 'text', 'body']),
  cards: new Set([
    'cardnumber',
    'cardholder',
    'cardholdername',
    'nameoncard',
    'expdate',
    'expmonth',
    'expyear',
    'cvc',
    'cvv',
    'pin',
    'brand',
    'cardbrand',
    'network',
  ]),
}

/** Entrées examinées au plus pour la détection par champs caractéristiques. */
const DETECTION_SCAN_LIMIT = 50
const TITLE_MAX_LENGTH = 200
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '')
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function asString(value: unknown, max = 100_000): string {
  if (typeof value === 'string') return value.slice(0, max)
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value).slice(0, max)
  }
  return ''
}

/** Première valeur non vide parmi des alias, comparés sans casse ni séparateur. */
function pick(
  source: Record<string, unknown>,
  aliases: string[],
  maxLength = 100_000,
): string {
  const byNormalized = new Map<string, unknown>()
  for (const [key, value] of Object.entries(source)) {
    const normalized = normalizeKey(key)
    if (!byNormalized.has(normalized)) byNormalized.set(normalized, value)
  }
  for (const alias of aliases) {
    const value = byNormalized.get(normalizeKey(alias))
    const text = asString(value, maxLength).trim()
    if (text) return text
  }
  return ''
}

function titleFromUrl(value: string): string {
  const raw = value.trim()
  if (!raw) return ''
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`)
    return url.hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

function formatCardExpiry(raw: string, month: string, year: string): string {
  const value = raw.trim()
  if (value) {
    const iso = /^(\d{4})-(\d{1,2})$/.exec(value)
    if (iso) return `${iso[2].padStart(2, '0')}/${iso[1].slice(-2)}`
    const slash = /^(\d{1,2})[/-](\d{2,4})$/.exec(value)
    if (slash) {
      const first = Number.parseInt(slash[1], 10)
      // Premier segment > 12 : AA/MM ; sinon MM/AA (second segment = année).
      if (first > 12) return `${slash[2].padStart(2, '0')}/${slash[1].slice(-2)}`
      return `${slash[1].padStart(2, '0')}/${slash[2].slice(-2)}`
    }
    return value.slice(0, 10)
  }
  const m = month.trim()
  const y = year.trim()
  // Sans mois, pas d’expiration émise (« 00/AA » serait une date inventée).
  if (!m || !y) return ''
  return `${m.padStart(2, '0')}/${y.slice(-2)}`
}

/**
 * TOTP normalisé seulement s'il est valide : un secret présent mais
 * invalide (otpauth sans secret, secret non base32) n'est jamais stocké
 * brut — l'appelant omet le champ et compte un avertissement sans valeur.
 * La validation reprend celle de totp.ts (isTotpUri), plus l'encodage
 * base32 canonique du secret (longueur et bits de bourrage à zéro).
 */
function validTotp(raw: string, title: string, account: string): string {
  if (!raw.trim()) return ''
  const normalized = normalizeTotpUri(raw.slice(0, 4_096), title, account)
  if (!normalized || !isTotpUri(normalized)) return ''
  let secretParam = ''
  try {
    secretParam = new URL(normalized).searchParams.get('secret') ?? ''
  } catch {
    return ''
  }
  const secret = secretParam
    .replace(/[\s-]/g, '')
    .replace(/=+$/g, '')
    .toUpperCase()
  if (!/^[A-Z2-7]+$/.test(secret)) return ''
  if (![0, 2, 4, 5, 7].includes(secret.length % 8)) return ''
  const unusedBits = (secret.length * 5) % 8
  if (unusedBits > 0) {
    const last = BASE32_ALPHABET.indexOf(secret[secret.length - 1] ?? '')
    if (last < 0 || (last & ((1 << unusedBits) - 1)) !== 0) return ''
  }
  return normalized.slice(0, 4_096)
}

export interface DashlaneParsed {
  items: ItemDraft[]
  warnings: string[]
}

/** Listes reconnues à la racine (clés présentes, quel que soit le type). */
function dashlaneLists(root: Record<string, unknown>): Array<{
  kind: ListKind
  key: string
  value: unknown
}> {
  const lists: Array<{ kind: ListKind; key: string; value: unknown }> = []
  for (const [key, value] of Object.entries(root)) {
    const normalized = normalizeKey(key)
    const kind = LIST_KINDS[normalized]
    if (kind) lists.push({ kind, key: normalized, value })
  }
  return lists
}

/**
 * Détection sans détournement d'un JSON quelconque à clé générique :
 * les listes doivent être des tableaux, et il faut soit le marqueur
 * historique AUTHENTIFIANT en tableau, soit au moins deux listes
 * connues en tableaux, soit une liste dont une entrée (parmi les
 * premières) porte un champ caractéristique de son type.
 */
export function isDashlaneExport(raw: unknown): boolean {
  const root = asRecord(raw)
  if (!root) return false
  const arrayLists = dashlaneLists(root).filter((list) =>
    Array.isArray(list.value),
  )
  if (arrayLists.length === 0) return false
  if (arrayLists.some((list) => list.key === 'authentifiant')) return true
  if (arrayLists.length >= 2) return true
  const single = arrayLists[0]
  const characteristic = CHARACTERISTIC_KEYS[single.kind]
  for (const entry of (single.value as unknown[]).slice(
    0,
    DETECTION_SCAN_LIMIT,
  )) {
    const source = asRecord(entry)
    if (!source) continue
    if (
      Object.keys(source).some((key) => characteristic.has(normalizeKey(key)))
    ) {
      return true
    }
  }
  return false
}

export function parseDashlaneExport(
  raw: unknown,
  vaultId: string,
  maxItems: number = DEFAULT_MAX_ITEMS,
): DashlaneParsed {
  const root = asRecord(raw)
  if (!root) throw new Error('Fichier JSON illisible')
  if (!isDashlaneExport(root)) {
    throw new Error(
      'Ce JSON ne ressemble pas à un export Dashlane JSON déchiffré (listes « AUTHENTIFIANT », notes sécurisées ou cartes absentes).',
    )
  }
  const lists = dashlaneLists(root)

  const items: ItemDraft[] = []
  const ignoredFields = new Set<string>()
  let skippedEmpty = 0
  let skippedMalformed = 0
  let secondaryLogins = 0
  let invalidTotp = 0
  let examined = 0
  let truncated = false

  // Listes tableaux inconnues à la racine : nommées, jamais leur contenu.
  for (const [key, value] of Object.entries(root)) {
    if (Array.isArray(value) && !(normalizeKey(key) in LIST_KINDS)) {
      ignoredFields.add(key.slice(0, 60))
    }
  }

  const noteIgnored = (
    source: Record<string, unknown>,
    known: Set<string>,
  ) => {
    for (const [key, value] of Object.entries(source)) {
      const normalized = normalizeKey(key)
      if (known.has(normalized) || METADATA_KEYS.has(normalized)) continue
      const objectValue = value !== null && typeof value === 'object'
      if (asString(value).trim() || objectValue) {
        ignoredFields.add(key.slice(0, 60))
      }
    }
  }

  // Ordre stable : credentials, notes, cartes — quel que soit l’ordre du fichier.
  const ordered = [...lists].sort((a, b) => {
    const rank = (k: ListKind) =>
      k === 'credentials' ? 0 : k === 'notes' ? 1 : 2
    return rank(a.kind) - rank(b.kind)
  })

  for (const list of ordered) {
    if (!Array.isArray(list.value)) {
      skippedMalformed += 1
      continue
    }
    const known =
      list.kind === 'credentials'
        ? CREDENTIAL_KEYS
        : list.kind === 'notes'
          ? NOTE_KEYS
          : CARD_KEYS

    for (const entry of list.value) {
      // Scan borné : au plus maxItems entrées examinées, toutes listes
      // confondues, vides ou malformées comprises.
      if (examined >= maxItems) {
        truncated = true
        break
      }
      examined += 1
      const source = asRecord(entry)
      if (!source) {
        skippedMalformed += 1
        continue
      }
      try {
        noteIgnored(source, known)

        if (list.kind === 'credentials') {
          const title = pick(source, ['title', 'name'], TITLE_MAX_LENGTH)
          const username = pick(source, ['login', 'email', 'username'])
          const password = asString(
            source[
              Object.keys(source).find(
                (k) => normalizeKey(k) === 'password',
              ) ?? ''
            ],
            2_000,
          )
          const url = pick(source, ['domain', 'url', 'website'])
          const note = asString(
            source[Object.keys(source).find((k) => normalizeKey(k) === 'note') ?? ''],
          )
          const secondary = pick(source, ['secondaryLogin', 'username2'])
          const totpRaw = pick(source, ['otpSecret', 'totp', 'otp'])
          if (secondary) secondaryLogins += 1

          if (
            !title &&
            !username &&
            !password &&
            !url &&
            !note &&
            !totpRaw &&
            !secondary
          ) {
            skippedEmpty += 1
            continue
          }

          const resolvedTitle = (
            title || titleFromUrl(url) || 'Sans titre'
          ).slice(0, TITLE_MAX_LENGTH)
          if (!username && !password && !url && !totpRaw && !secondary && note) {
            items.push({
              ...emptyDraft('note', vaultId),
              type: 'note',
              title: resolvedTitle,
              notes: note,
            })
            continue
          }

          const totp = validTotp(totpRaw, resolvedTitle, username)
          if (totpRaw && !totp) invalidTotp += 1
          const customFields: CustomField[] = secondary
            ? [
                {
                  id: randomId('f'),
                  label: 'Identifiant secondaire',
                  value: secondary.slice(0, 500),
                  type: 'text' as const,
                },
              ].slice(0, MAX_CUSTOM_FIELDS)
            : []
          items.push({
            ...emptyDraft('login', vaultId),
            type: 'login',
            title: resolvedTitle,
            notes: note,
            customFields,
            username: username.slice(0, 500),
            password,
            urls: url ? [url.slice(0, 2_000)] : [''],
            totp,
          })
        } else if (list.kind === 'notes') {
          const title = pick(source, ['title', 'name'], TITLE_MAX_LENGTH)
          const content = asString(
            source[
              Object.keys(source).find((k) =>
                ['content', 'note', 'text', 'body', 'value'].includes(
                  normalizeKey(k),
                ),
              ) ?? ''
            ],
          )
          const category = pick(source, ['category'])
          if (!title && !content) {
            skippedEmpty += 1
            continue
          }
          items.push({
            ...emptyDraft('note', vaultId),
            type: 'note',
            title: title || 'Sans titre',
            notes: content,
            tags: category ? [category.slice(0, 40)] : [],
          })
        } else {
          const title = pick(source, ['title', 'name'], TITLE_MAX_LENGTH)
          const cardholder = pick(source, [
            'cardHolder',
            'cardholderName',
            'cardholder',
            'nameOnCard',
            'owner',
            'titulaire',
            'holder',
          ])
          const number = pick(source, ['cardNumber', 'number', 'num', 'numero'])
          const expiry = formatCardExpiry(
            pick(source, [
              'expDate',
              'expiry',
              'expiryDate',
              'expiration',
              'expirationDate',
              'exp',
            ]),
            pick(source, ['expMonth', 'expiryMonth', 'month']),
            pick(source, ['expYear', 'expiryYear', 'year']),
          )
          const cvc = pick(source, ['cvc', 'cvv', 'cvv2', 'securityCode', 'code'])
          const pin = pick(source, ['pin', 'pinCode'])
          const brand = pick(source, ['brand', 'cardBrand', 'network', 'type'])
          const note = pick(source, ['note'])
          if (!title && !cardholder && !number) {
            skippedEmpty += 1
            continue
          }
          items.push({
            ...emptyDraft('card', vaultId),
            type: 'card',
            title: (title || cardholder || 'Carte').slice(0, TITLE_MAX_LENGTH),
            notes: note,
            cardholder: cardholder.slice(0, 200),
            number: number.slice(0, 40),
            expiry: expiry.slice(0, 10),
            cvc: cvc.slice(0, 8),
            pin: pin.slice(0, 16),
            brand: brand.slice(0, 40),
          })
        }
      } catch {
        // Une entrée illisible ne doit jamais arrêter tout l’import,
        // ni apparaître dans un message.
        skippedMalformed += 1
      }
    }
    if (truncated) break
  }

  const warnings: string[] = []
  if (truncated) {
    warnings.push(
      `Seuls les ${maxItems} premiers éléments ont été importés.`,
    )
  }
  if (skippedEmpty > 0) {
    warnings.push(
      `${skippedEmpty} entrée${skippedEmpty > 1 ? 's' : ''} vide${skippedEmpty > 1 ? 's' : ''} Dashlane ignorée${skippedEmpty > 1 ? 's' : ''}.`,
    )
  }
  if (skippedMalformed > 0) {
    warnings.push(
      `${skippedMalformed} entrée${skippedMalformed > 1 ? 's malformée' : ' malformée'} Dashlane ignorée${skippedMalformed > 1 ? 's' : ''}.`,
    )
  }
  if (secondaryLogins > 0) {
    warnings.push(
      `${secondaryLogins} identifiant${secondaryLogins > 1 ? 's' : ''} secondaire${secondaryLogins > 1 ? 's' : ''} conservé${secondaryLogins > 1 ? 's' : ''} en champ personnalisé.`,
    )
  }
  if (invalidTotp > 0) {
    warnings.push(
      `${invalidTotp} secret${invalidTotp > 1 ? 's' : ''} TOTP invalide${invalidTotp > 1 ? 's' : ''} ignoré${invalidTotp > 1 ? 's' : ''} (champ TOTP omis, sans sa valeur).`,
    )
  }
  if (ignoredFields.size > 0) {
    warnings.push(
      `Champs Dashlane ignorés : ${Array.from(ignoredFields).slice(0, 8).join(', ')}.`,
    )
  }
  if (items.length === 0) warnings.push('Aucun élément importable trouvé.')

  return { items, warnings }
}