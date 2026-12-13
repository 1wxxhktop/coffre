/**
 * Client Tauri du coffre de fichiers chiffrés en flux (F8).
 *
 * Les documents sont chiffrés par Rust dans `vault/blobs/<id>`. La clé de 32
 * octets doit être fournie par l’appelant ; son enveloppe par la clé d’élément
 * et le rattachement à l’interface restent à raccorder.
 */

import { invoke } from './invoke'
import { isTauriRuntime } from './external'
import { sha256 } from './crypto'
import type { AttachmentMeta, VaultItem } from './types'

export interface BlobInfo {
  size: number
  sha256: string
  path: string
  name: string
}

export function blobStoreAvailable(): boolean {
  return isTauriRuntime()
}

function requireTauri(): void {
  if (!isTauriRuntime()) {
    throw new Error('Le coffre de fichiers en flux est réservé au desktop.')
  }
}

/**
 * Identifiants de blobs référencés par des pièces jointes déchiffrées.
 * Le paramètre historique ajoute les pièces des versions archivées
 * déchiffrées : une version perdante d'un conflit peut être le seul
 * endroit où une pièce jointe subsiste (restauration possible), son blob
 * doit donc aussi être téléversé/récupéré, jamais perdu.
 */
export function referencedBlobIds(
  items: VaultItem[],
  historicalAttachments: AttachmentMeta[] = [],
): string[] {
  const ids = new Set<string>()
  const collect = (attachment: AttachmentMeta) => {
    if (attachment.storage === 'blob' && attachment.blobId) {
      ids.add(attachment.blobId)
    }
  }
  for (const item of items) {
    for (const attachment of item.attachments) collect(attachment)
  }
  for (const attachment of historicalAttachments) collect(attachment)
  return [...ids]
}

/**
 * Résultat de la collecte des identifiants de blobs pour un passage de
 * synchronisation WebDAV : les références des éléments courants ET des
 * versions archivées déchiffrées, plus les éléments dont les versions
 * n'ont pas pu être lues (leurs références historiques sont alors
 * absentes du résultat et l'appelant doit le signaler, jamais les
 * écarter en silence).
 */
export interface DavBlobIdsResult {
  ids: string[]
  unreadableItemIds: string[]
}

/**
 * Identifiants de blobs à téléverser/récupérer pour un état donné.
 * listHistoricalAttachments fournit, par élément, les pièces des
 * versions archivées déchiffrées (conflit perdu restaurable, historique).
 * Un échec de lecture pour un élément ne perd pas les autres références :
 * il est rapporté dans unreadableItemIds.
 */
export async function davBlobIds(
  items: VaultItem[],
  listHistoricalAttachments: (
    itemId: string,
  ) => Promise<AttachmentMeta[]>,
): Promise<DavBlobIdsResult> {
  const historical: AttachmentMeta[] = []
  const unreadableItemIds: string[] = []
  for (const item of items) {
    try {
      historical.push(...(await listHistoricalAttachments(item.id)))
    } catch {
      unreadableItemIds.push(item.id)
    }
  }
  return { ids: referencedBlobIds(items, historical), unreadableItemIds }
}

/**
 * Vérifie les octets déchiffrés d'une pièce jointe blob contre ses
 * métadonnées (même refus que openAttachment dans vault.ts) : taille
 * exacte, et empreinte SHA-256 quand les métadonnées en portent une.
 * Détecte notamment un même blobId présent avec des octets différents,
 * que la synchronisation ne remplace jamais silencieusement.
 */
export async function verifyBlobPlaintext(
  bytes: Uint8Array,
  attachment: Pick<AttachmentMeta, 'size' | 'sha256'>,
): Promise<void> {
  if (bytes.length !== attachment.size) {
    throw new Error('La pièce jointe déchiffrée est incohérente')
  }
  if (attachment.sha256) {
    const digest = await sha256(bytes)
    const hex = Array.from(digest, (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('')
    if (hex !== attachment.sha256.trim().toLowerCase()) {
      throw new Error('La pièce jointe déchiffrée est incohérente')
    }
  }
}

export function newBlobKey(): string {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

/**
 * Ouvre le dialogue natif de sélection puis chiffre le fichier choisi. Le
 * chemin ne transite jamais par la WebView : seul l’identifiant du blob et sa
 * clé sont fournis par l’interface.
 */
export async function encryptBlob(input: {
  id: string
  key: string
}): Promise<BlobInfo> {
  requireTauri()
  return invoke<BlobInfo>('blob_encrypt', input)
}

/** Ouvre le dialogue natif d’enregistrement puis déchiffre le blob. */
export async function decryptBlob(input: {
  id: string
  key: string
  suggestedName?: string
}): Promise<BlobInfo> {
  requireTauri()
  return invoke<BlobInfo>('blob_decrypt', {
    id: input.id,
    key: input.key,
    suggestedName: input.suggestedName,
  })
}

export async function previewBlob(input: {
  id: string
  key: string
  maxBytes?: number
}): Promise<string> {
  requireTauri()
  return invoke<string>('blob_preview', {
    id: input.id,
    key: input.key,
    maxBytes: input.maxBytes ?? 4 * 1024 * 1024,
  })
}

export async function exportBlobsToDirectory(
  dir: string,
  ids: string[],
): Promise<number> {
  requireTauri()
  return invoke<number>('blob_export_to', { dir, ids })
}

export async function importBlobsFromDirectory(dir: string): Promise<number> {
  requireTauri()
  return invoke<number>('blob_import_from', { dir })
}

export interface BlobEntry {
  id: string
  size: number
}

export async function listBlobs(): Promise<BlobEntry[]> {
  requireTauri()
  return invoke<BlobEntry[]>('blob_list')
}

export async function removeBlob(id: string): Promise<void> {
  requireTauri()
  await invoke('blob_remove', { id })
}
