import { describe, expect, it } from 'vitest'
import {
  MergeRefusedError,
  assertMergeableItems,
  attachmentDedupKey,
  defaultMergeSurvivorId,
  mergeDuplicateGroup,
  mergeDuplicateItems,
} from './mergeItems'
import { emptyDraft, type AttachmentMeta, type ItemDraft, type LoginItem, type PasskeyItem, type VaultItem } from './types'
import {
  addAttachment,
  addVault,
  createItem,
  createVaultFile,
  listItemVersions,
  mergeDuplicateItem,
  openAttachment,
  restoreItem,
  restoreItemVersion,
  signVaultFile,
  unlockVaultFile,
  updateItem,
  VaultValidationError,
  type OpenedVault,
} from './vault'

function login(overrides: Partial<LoginItem> = {}): LoginItem {
  return {
    ...(emptyDraft('login', 'vault-1') as LoginItem),
    id: 'item-survivor',
    title: 'GitHub',
    username: 'studio26',
    password: 'mot-de-passe-survivant',
    urls: ['https://github.com'],
    totp: '',
    notes: '',
    tags: ['dev'],
    customFields: [],
    attachments: [],
    relatedIds: [],
    deletedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    ...overrides,
  }
}

function passkey(overrides: Partial<PasskeyItem> = {}): PasskeyItem {
  return {
    ...(emptyDraft('passkey', 'vault-1') as PasskeyItem),
    id: 'item-passkey',
    title: 'Passkey GitHub',
    rpId: 'github.com',
    userHandle: 'dGVzdA',
    userName: 'studio26',
    credentialId: 'Y3JlZA',
    privateKey: 'cle-privee-test',
    publicKeyCose: 'Y2VzdA',
    signCount: 0,
    deletedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    ...overrides,
  }
}

function attachment(overrides: Partial<AttachmentMeta> = {}): AttachmentMeta {
  return {
    id: 'a-1',
    name: 'document.pdf',
    mime: 'application/pdf',
    size: 1200,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

describe('fusion de doublons : champs simples', () => {
  it('remplit les champs vides du survivant sans ecraser ses valeurs', () => {
    const survivor = login({ totp: '', notes: '  ', username: '' })
    const duplicate = login({
      id: 'item-duplicate',
      username: 'autre-identifiant',
      password: 'mot-de-passe-doublon',
      totp: 'otpauth://totp/test?secret=JBSWY3DPEHPK3PXP',
      notes: 'Note du doublon',
      urls: ['https://github.com/login'],
    })

    const { item, summary } = mergeDuplicateItems(survivor, duplicate)
    const merged = item as LoginItem

    expect(merged.id).toBe('item-survivor')
    expect(merged.username).toBe('autre-identifiant')
    expect(merged.password).toBe('mot-de-passe-survivant')
    expect(merged.totp).toContain('otpauth://')
    expect(merged.notes).toBe('Note du doublon')
    expect(merged.urls).toEqual(['https://github.com', 'https://github.com/login'])
    expect(summary.filledFields).toEqual(expect.arrayContaining(['username', 'totp', 'notes']))
    expect(summary.filledFields).not.toContain('password')
    expect(summary.urlsAdded).toBe(1)
  })

  it('ne mute ni le survivant ni le doublon', () => {
    const survivor = login()
    const duplicate = login({ id: 'item-duplicate', totp: 'otpauth://totp/x?secret=ABC', tags: ['autre'] })
    const survivorCopy = structuredClone(survivor)
    const duplicateCopy = structuredClone(duplicate)

    mergeDuplicateItems(survivor, duplicate)

    expect(survivor).toEqual(survivorCopy)
    expect(duplicate).toEqual(duplicateCopy)
  })

  it('ne recopie jamais le marqueur syncConflict du doublon sur le survivant', () => {
    const duplicate = {
      ...login({ id: 'item-duplicate' }),
      syncConflict: { column: 'notes', remote: 'marqueur-du-doublon' },
    } as unknown as LoginItem

    // Le survivant n'a pas de marqueur : celui du doublon ne doit pas apparaître.
    const bare = mergeDuplicateItems(login(), duplicate)
    expect(bare.item).not.toHaveProperty('syncConflict')
    expect(bare.summary.filledFields).not.toContain('syncConflict')

    // Le survivant garde son propre marqueur, jamais celui du doublon.
    const survivor = {
      ...login(),
      syncConflict: { column: 'password', local: 'marqueur-du-survivant' },
    } as unknown as LoginItem
    const marked = mergeDuplicateItems(survivor, duplicate)
    expect(
      (marked.item as unknown as Record<string, unknown>).syncConflict,
    ).toEqual({ column: 'password', local: 'marqueur-du-survivant' })
    expect(marked.summary.filledFields).not.toContain('syncConflict')
  })

  it('union des etiquettes, du favori et des elements lies', () => {
    const survivor = login({ tags: ['dev'], favorite: false, relatedIds: ['lien-a'] })
    const duplicate = login({
      id: 'item-duplicate',
      tags: ['dev', 'personnel'],
      favorite: true,
      relatedIds: ['lien-b', 'item-survivor', 'item-duplicate'],
    })

    const { item, summary } = mergeDuplicateItems(survivor, duplicate)

    expect(item.tags).toEqual(['dev', 'personnel'])
    expect(item.favorite).toBe(true)
    expect(item.relatedIds).toEqual(['lien-a', 'lien-b'])
    expect(summary.tagsAdded).toBe(1)
    expect(summary.favoriteAdded).toBe(true)
    expect(summary.relatedAdded).toBe(1)
  })
})

describe('fusion de doublons : champs personnalises et pieces jointes', () => {
  it('remplit un champ personnalise vide par libelle, sans ecraser une valeur', () => {
    const survivor = login({
      customFields: [
        { id: 'f-1', label: 'Code equipe', value: '', type: 'text' },
        { id: 'f-2', label: 'Deja rempli', value: 'valeur-survivant', type: 'text' },
      ],
    })
    const duplicate = login({
      id: 'item-duplicate',
      customFields: [
        { id: 'f-9', label: 'code  Equipe', value: 'valeur-doublon', type: 'text' },
        { id: 'f-10', label: 'Deja rempli', value: 'autre-valeur', type: 'text' },
        { id: 'f-11', label: 'Nouveau champ', value: 'nouvelle-valeur', type: 'pin' },
      ],
    })

    const { item, summary } = mergeDuplicateItems(survivor, duplicate)

    expect(item.customFields).toHaveLength(3)
    expect(item.customFields.find((field) => field.id === 'f-1')?.value).toBe('valeur-doublon')
    expect(item.customFields.find((field) => field.id === 'f-2')?.value).toBe('valeur-survivant')
    expect(item.customFields.find((field) => field.label === 'Nouveau champ')?.value).toBe('nouvelle-valeur')
    expect(summary.customFieldsFilled).toBe(1)
    expect(summary.customFieldsAdded).toBe(1)
  })

  it('deduplique les pieces jointes par sha256 puis par blobId', () => {
    const survivor = login({
      attachments: [
        attachment({ id: 'a-survivor', sha256: 'AABBCC' }),
        attachment({ id: 'a-blob', storage: 'blob', blobId: 'blob-1', blobKey: 'cle', sha256: 'DDEEFF' }),
      ],
    })
    const duplicate = login({
      id: 'item-duplicate',
      attachments: [
        attachment({ id: 'a-copie', name: 'copie.pdf', sha256: 'aabbcc' }),
        attachment({ id: 'a-blob-copie', storage: 'blob', blobId: 'blob-1', blobKey: 'autre-cle' }),
        attachment({ id: 'a-neuf', name: 'nouveau.pdf', sha256: '112233' }),
      ],
    })

    const { item, summary } = mergeDuplicateItems(survivor, duplicate)

    expect(item.attachments.map((entry) => entry.id)).toEqual(['a-survivor', 'a-blob', 'a-neuf'])
    expect(summary.attachmentsAdded).toBe(1)
    expect(attachmentDedupKey(attachment({ sha256: ' AABB ' }))).toBe('sha256:aabb')
  })

  it('fusionne les codes de secours par valeur', () => {
    const recoverySurvivor = {
      ...(emptyDraft('recovery-codes', 'vault-1') as Extract<VaultItem, { type: 'recovery-codes' }>),
      id: 'item-survivor',
      title: 'Secours',
      deletedAt: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
      codes: [{ id: 'rc-1', code: 'AAAA-BBBB', usedAt: null }],
    }
    const recoveryDuplicate = {
      ...recoverySurvivor,
      id: 'item-duplicate',
      codes: [
        { id: 'rc-2', code: 'AAAA-BBBB', usedAt: null },
        { id: 'rc-3', code: 'CCCC-DDDD', usedAt: null },
      ],
    }

    const { item, summary } = mergeDuplicateItems(recoverySurvivor, recoveryDuplicate)
    const codes = (item as Extract<VaultItem, { type: 'recovery-codes' }>).codes

    expect(codes.map((entry) => entry.code)).toEqual(['AAAA-BBBB', 'CCCC-DDDD'])
    expect(summary.recoveryCodesAdded).toBe(1)
  })
})

describe('fusion de doublons : refus', () => {
  it('refuse toute fusion impliquant une passkey, des deux cotes', () => {
    expect(() => mergeDuplicateItems(login(), passkey())).toThrow(MergeRefusedError)
    expect(() => mergeDuplicateItems(passkey(), login())).toThrow(MergeRefusedError)
    expect(() => mergeDuplicateItems(passkey(), passkey({ id: 'item-passkey-2' }))).toThrow(MergeRefusedError)
    try {
      mergeDuplicateItems(login(), passkey())
    } catch (error) {
      expect((error as MergeRefusedError).code).toBe('passkey')
    }
  })

  it('refuse meme type different, meme element et elements en corbeille', () => {
    const note = {
      ...emptyDraft('note', 'vault-1'),
      id: 'item-note',
      title: 'Note',
      deletedAt: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
    } as VaultItem
    expect(() => assertMergeableItems(login(), note)).toThrow(/même type/)
    expect(() => mergeDuplicateItems(login(), login())).toThrow(/lui-même/)
    expect(() => mergeDuplicateItems(login(), login({ id: 'item-duplicate', deletedAt: '2026-02-01T00:00:00.000Z' }))).toThrow(/corbeille/)
    expect(() => mergeDuplicateItems(login({ deletedAt: '2026-02-01T00:00:00.000Z' }), login({ id: 'item-duplicate' }))).toThrow(/corbeille/)
  })

  it('le resume ne contient aucune valeur secrete', () => {
    const survivor = login({ customFields: [{ id: 'f-1', label: 'Secret', value: '', type: 'password' }] })
    const duplicate = login({
      id: 'item-duplicate',
      password: 'mot-de-passe-doublon-a-ne-pas-fuir',
      customFields: [{ id: 'f-2', label: 'Secret', value: 'valeur-secrete-doublon', type: 'password' }],
    })

    const { summary } = mergeDuplicateItems(survivor, duplicate)
    const serialized = JSON.stringify(summary)

    expect(serialized).not.toContain('mot-de-passe-doublon-a-ne-pas-fuir')
    expect(serialized).not.toContain('valeur-secrete-doublon')
    expect(serialized).not.toContain('mot-de-passe-survivant')
  })
})

describe('fusion de doublons : groupes', () => {
  it('fusionne un groupe de trois en gardant le survivant choisi', () => {
    const survivor = login({ username: '' })
    const second = login({ id: 'item-2', username: 'identifiant-2', tags: ['un'] })
    const third = login({ id: 'item-3', totp: 'otpauth://totp/x?secret=ABC', tags: ['deux'] })

    const { item, summary } = mergeDuplicateGroup(survivor, [second, third])

    expect(item.id).toBe('item-survivor')
    expect((item as LoginItem).username).toBe('identifiant-2')
    expect((item as LoginItem).totp).toContain('otpauth://')
    expect(item.tags).toEqual(expect.arrayContaining(['un', 'deux']))
    expect(summary.tagsAdded).toBe(2)
  })

  it('propose le favori, puis le plus recent, comme survivant', () => {
    const older = login({ id: 'ancien', updatedAt: '2026-01-01T00:00:00.000Z' })
    const newer = login({ id: 'recent', updatedAt: '2026-03-01T00:00:00.000Z' })
    const favorite = login({ id: 'favori', favorite: true, updatedAt: '2025-01-01T00:00:00.000Z' })

    expect(defaultMergeSurvivorId([older, newer])).toBe('recent')
    expect(defaultMergeSurvivorId([older, favorite, newer])).toBe('favori')
  })
})
describe('fusion de doublons : coffre (reversible, rechiffrement)', () => {
  const PASSWORD = 'phrase de passe de test solide'
  const FAST_KDF = { memoryKiB: 8_192, iterations: 1, parallelism: 1 }

  async function freshVault(): Promise<OpenedVault> {
    return createVaultFile(PASSWORD, 'Personnel', FAST_KDF)
  }

  async function addVaultLogin(
    opened: OpenedVault,
    file: OpenedVault['file'],
    overrides: Partial<LoginItem>,
  ) {
    return createItem(file, opened.session, {
      ...(emptyDraft('login', opened.vaults[0].id) as LoginItem),
      title: 'GitHub',
      username: 'studio26',
      password: 'mot-de-passe-survivant',
      urls: ['https://github.com'],
      ...overrides,
    } as ItemDraft)
  }

  it('refuse une passkey dans le coffre sans rien modifier', async () => {
    const opened = await freshVault()
    const loginCreated = await addVaultLogin(opened, opened.file, {})
    const passkeyCreated = await createItem(loginCreated.file, opened.session, {
      ...(emptyDraft('passkey', opened.vaults[0].id) as PasskeyItem),
      title: 'Passkey',
      rpId: 'github.com',
      userName: 'studio26',
      credentialId: 'Y3JlZA',
      privateKey: 'cle-privee-test',
      publicKeyCose: 'Y2VzdA',
    } as ItemDraft)
    const before = passkeyCreated.file.items.map((record) => record.content.c)

    await expect(
      mergeDuplicateItem(passkeyCreated.file, opened.session, loginCreated.item.id, passkeyCreated.item.id),
    ).rejects.toThrow(VaultValidationError)
    await expect(
      mergeDuplicateItem(passkeyCreated.file, opened.session, loginCreated.item.id, passkeyCreated.item.id),
    ).rejects.toThrow(/passkey/)
    expect(passkeyCreated.file.items.map((record) => record.content.c)).toEqual(before)
    opened.session.lock()
  })

  it('fusionne, met le perdant en corbeille restaurable et garde ses secrets relisibles', async () => {
    const opened = await freshVault()
    const survivorCreated = await addVaultLogin(opened, opened.file, {
      password: 'mot-de-passe-survivant',
      totp: '',
      notes: '',
      tags: ['dev'],
    })
    const duplicateCreated = await addVaultLogin(opened, survivorCreated.file, {
      password: 'mot-de-passe-perdant',
      totp: 'otpauth://totp/GitHub?secret=JBSWY3DPEHPK3PXP',
      notes: 'note du perdant',
      tags: ['personnel'],
    })

    // Une ancienne version du perdant, pour verifier le transfert d'historique.
    const duplicateV2 = await updateItem(duplicateCreated.file, opened.session, {
      ...(duplicateCreated.item as LoginItem),
      notes: 'note du perdant v2',
    })

    const sharedBytes = new TextEncoder().encode('contenu partage')
    const uniqueBytes = new TextEncoder().encode('piece jointe unique du perdant')
    const survivorShared = await addAttachment(duplicateV2.file, opened.session, survivorCreated.item, {
      name: 'partage.txt',
      mime: 'text/plain',
      bytes: sharedBytes,
    })
    const duplicateShared = await addAttachment(survivorShared.file, opened.session, duplicateV2.item, {
      name: 'copie.txt',
      mime: 'text/plain',
      bytes: sharedBytes,
    })
    const duplicateUnique = await addAttachment(
      duplicateShared.file,
      opened.session,
      duplicateShared.item,
      { name: 'unique.txt', mime: 'text/plain', bytes: uniqueBytes },
    )

    const merged = await mergeDuplicateItem(
      duplicateUnique.file,
      opened.session,
      survivorCreated.item.id,
      duplicateCreated.item.id,
    )

    expect(merged.item.id).toBe(survivorCreated.item.id)
    expect(merged.item.deletedAt).toBeNull()
    expect((merged.item as LoginItem).password).toBe('mot-de-passe-survivant')
    expect((merged.item as LoginItem).totp).toContain('otpauth://')
    expect((merged.item as LoginItem).notes).toBe('note du perdant v2')
    expect(merged.item.tags).toEqual(expect.arrayContaining(['dev', 'personnel']))
    expect(merged.trashedItem.id).toBe(duplicateCreated.item.id)
    expect(merged.trashedItem.deletedAt).toBeTruthy()
    expect((merged.trashedItem as LoginItem).password).toBe('mot-de-passe-perdant')
    expect(merged.summary.attachmentsAdded).toBe(1)
    expect(merged.item.attachments).toHaveLength(2)
    expect(merged.file.tombstones ?? []).not.toContainEqual(
      expect.objectContaining({ kind: 'item', id: duplicateCreated.item.id }),
    )

    // Le contenu du perdant est archive dans l'historique du survivant,
    // rechiffre sous sa cle : il reste lisible apres signature et reouverture.
    const signed = await signVaultFile(merged.file, opened.session, duplicateUnique.file)
    const reopened = await unlockVaultFile(signed, PASSWORD)
    const reopenedSurvivor = reopened.items.find((item) => item.id === survivorCreated.item.id)
    const reopenedDuplicate = reopened.items.find((item) => item.id === duplicateCreated.item.id)
    expect(reopenedSurvivor).toBeTruthy()
    expect(reopenedDuplicate?.deletedAt).toBeTruthy()
    expect((reopenedDuplicate as LoginItem).password).toBe('mot-de-passe-perdant')

    const versions = await listItemVersions(
      reopened.file,
      reopened.session,
      survivorCreated.item.id,
    )
    const loserVersion = versions.find(
      (version) => (version.content as LoginItem).password === 'mot-de-passe-perdant',
    )
    expect(loserVersion).toBeTruthy()

    const transferred = reopenedSurvivor!.attachments.find((meta) => meta.name === 'unique.txt')
    expect(transferred).toBeTruthy()
    const read = await openAttachment(
      reopened.file,
      reopened.session,
      reopenedSurvivor!,
      transferred!.id,
    )
    expect(new TextDecoder().decode(read.bytes)).toBe('piece jointe unique du perdant')
    read.bytes.fill(0)
    expect(reopenedSurvivor!.attachments.map((meta) => meta.name)).toEqual([
      'partage.txt',
      'unique.txt',
    ])

    // Restaurer la version du perdant sur le survivant prouve le rechiffrement.
    const restoredVersion = await restoreItemVersion(
      reopened.file,
      reopened.session,
      survivorCreated.item.id,
      loserVersion!.id,
    )
    expect((restoredVersion.item as LoginItem).password).toBe('mot-de-passe-perdant')

    // Le perdant en corbeille reste restaurable avec son contenu d'origine.
    const restored = await restoreItem(
      restoredVersion.file,
      reopened.session,
      duplicateCreated.item.id,
    )
    expect(restored.item.deletedAt).toBeNull()
    expect((restored.item as LoginItem).password).toBe('mot-de-passe-perdant')

    opened.session.lock()
    reopened.session.lock()
  })
  it('fusionne entre deux coffres sans changer le coffre du survivant', async () => {
    const opened = await freshVault()
    const otherVault = await addVault(opened.file, opened.session, 'Travail')
    const survivorCreated = await addVaultLogin(opened, otherVault.file, { totp: '' })
    const duplicateCreated = await createItem(survivorCreated.file, opened.session, {
      ...(emptyDraft('login', otherVault.vault.id) as LoginItem),
      title: 'GitHub',
      username: 'studio26',
      password: 'mot-de-passe-autre-coffre',
      urls: ['https://github.com'],
      totp: 'otpauth://totp/GitHub?secret=JBSWY3DPEHPK3PXP',
    } as ItemDraft)

    const merged = await mergeDuplicateItem(
      duplicateCreated.file,
      opened.session,
      survivorCreated.item.id,
      duplicateCreated.item.id,
    )

    expect(merged.item.vaultId).toBe(opened.vaults[0].id)
    expect((merged.item as LoginItem).totp).toContain('otpauth://')
    expect(merged.trashedItem.vaultId).toBe(otherVault.vault.id)
    expect(merged.trashedItem.deletedAt).toBeTruthy()

    const signed = await signVaultFile(merged.file, opened.session, duplicateCreated.file)
    const reopened = await unlockVaultFile(signed, PASSWORD)
    const versions = await listItemVersions(
      reopened.file,
      reopened.session,
      survivorCreated.item.id,
    )
    expect(
      versions.some(
        (version) =>
          (version.content as LoginItem).password === 'mot-de-passe-autre-coffre',
      ),
    ).toBe(true)
    opened.session.lock()
    reopened.session.lock()
  })

  it('transfere une piece jointe blob par metadonnees, relue apres reouverture', async () => {
    const opened = await freshVault()
    const survivorCreated = await addVaultLogin(opened, opened.file, {})
    const duplicateCreated = await addVaultLogin(opened, survivorCreated.file, {
      password: 'mot-de-passe-perdant',
    })

    // Piece jointe blob : seuls des metadonnees chiffrees existent dans le
    // contenu de l'element ; aucun enregistrement inline, aucun backend
    // Tauri de blobs n'est requis pour la transferer pendant la fusion.
    const blobMeta: AttachmentMeta = {
      id: 'a-blob-origine',
      name: 'archive.pdf',
      mime: 'application/pdf',
      size: 4321,
      createdAt: '2026-01-01T00:00:00.000Z',
      storage: 'blob',
      blobId: 'blob-42',
      blobKey: 'cle-blob-de-test',
      sha256: 'aabbccdd',
    }
    const duplicateWithBlob = await updateItem(
      duplicateCreated.file,
      opened.session,
      { ...(duplicateCreated.item as LoginItem), attachments: [blobMeta] },
    )

    const merged = await mergeDuplicateItem(
      duplicateWithBlob.file,
      opened.session,
      survivorCreated.item.id,
      duplicateCreated.item.id,
    )

    expect(merged.summary.attachmentsAdded).toBe(1)
    const transferred = merged.item.attachments.find(
      (meta) => meta.blobId === 'blob-42',
    )
    expect(transferred).toBeTruthy()
    expect(transferred?.storage).toBe('blob')
    expect(transferred?.blobKey).toBe('cle-blob-de-test')
    // Le transfert genere un nouvel identifiant de metadonnee, sans creer
    // d'enregistrement inline dans le fichier.
    expect(transferred?.id).not.toBe('a-blob-origine')
    expect(
      merged.file.attachments.some((record) => record.id === transferred?.id),
    ).toBe(false)

    // Apres signature et reouverture, les metadonnees du blob sont relues
    // sur le survivant ; le perdant en corbeille garde les siennes d'origine.
    // Les octets du blob ne sont pas ouverts ici : ils vivent dans le
    // stockage natif, absent de l'environnement de test unitaire.
    const signed = await signVaultFile(merged.file, opened.session, duplicateWithBlob.file)
    const reopened = await unlockVaultFile(signed, PASSWORD)
    const reopenedSurvivor = reopened.items.find(
      (item) => item.id === survivorCreated.item.id,
    )
    const reopenedDuplicate = reopened.items.find(
      (item) => item.id === duplicateCreated.item.id,
    )
    const reopenedBlob = reopenedSurvivor?.attachments.find(
      (meta) => meta.blobId === 'blob-42',
    )
    expect(reopenedBlob?.storage).toBe('blob')
    expect(reopenedBlob?.blobKey).toBe('cle-blob-de-test')
    expect(reopenedBlob?.name).toBe('archive.pdf')
    expect(reopenedBlob?.id).toBe(transferred?.id)
    expect(
      reopenedDuplicate?.attachments.some((meta) => meta.id === 'a-blob-origine'),
    ).toBe(true)
    opened.session.lock()
    reopened.session.lock()
  })
})

