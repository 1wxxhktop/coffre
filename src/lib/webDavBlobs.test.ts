import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./invoke', () => ({ invoke: vi.fn() }))

import { invoke } from './invoke'
import {
  downloadWebDavBlobs,
  uploadWebDavBlobs,
  SyncServiceError,
} from './syncService'

const invokeMock = vi.mocked(invoke)
const creds = {
  url: 'https://dav.example.com///',
  username: 'alice',
  password: 'secret-serveur',
}

beforeEach(() => {
  invokeMock.mockReset()
})

describe('S01 phase 2 — blobs WebDAV (orchestration TS)', () => {
  it('téléverse les pièces jointes référencées vers la collection du coffre', async () => {
    invokeMock.mockResolvedValue({
      uploaded: 1,
      present: 1,
      missingLocal: ['b_absent'],
      failed: [],
      listingFailed: false,
    })

    const report = await uploadWebDavBlobs(creds, 'vf_test', [
      'b_un',
      'b_deux',
      'b_absent',
    ])

    expect(invokeMock).toHaveBeenCalledWith('webdav_blobs_upload', {
      url: 'https://dav.example.com',
      username: 'alice',
      password: 'secret-serveur',
      fileId: 'vf_test',
      ids: ['b_un', 'b_deux', 'b_absent'],
    })
    expect(report).toEqual({
      uploaded: 1,
      present: 1,
      missingLocal: ['b_absent'],
      failed: [],
      listingFailed: false,
    })
  })

  it('récupère les pièces jointes manquantes et signale les absentes sans échouer', async () => {
    invokeMock.mockResolvedValue({
      downloaded: 2,
      presentLocal: 0,
      missingRemote: ['b_ancien_phase1'],
      failed: [],
    })

    const report = await downloadWebDavBlobs(creds, 'vf_test', [
      'b_un',
      'b_deux',
      'b_ancien_phase1',
    ])

    expect(invokeMock).toHaveBeenCalledWith('webdav_blobs_download', {
      url: 'https://dav.example.com',
      username: 'alice',
      password: 'secret-serveur',
      fileId: 'vf_test',
      ids: ['b_un', 'b_deux', 'b_ancien_phase1'],
    })
    expect(report.missingRemote).toEqual(['b_ancien_phase1'])
  })

  it('ne contacte pas le serveur quand aucune pièce jointe n’est référencée', async () => {
    await expect(uploadWebDavBlobs(creds, 'vf_test', [])).resolves.toEqual({
      uploaded: 0,
      present: 0,
      missingLocal: [],
      failed: [],
      listingFailed: false,
    })
    await expect(downloadWebDavBlobs(creds, 'vf_test', [])).resolves.toEqual({
      downloaded: 0,
      presentLocal: 0,
      missingRemote: [],
      failed: [],
    })
    expect(invokeMock).not.toHaveBeenCalled()
  })

  it('propage listingFailed quand le listing serveur a échoué', async () => {
    invokeMock.mockResolvedValue({
      uploaded: 1,
      present: 0,
      missingLocal: [],
      failed: [],
      listingFailed: true,
    })
    const report = await uploadWebDavBlobs(creds, 'vf_test', ['b_un'])
    expect(report.listingFailed).toBe(true)
    expect(report.uploaded).toBe(1)
  })

  it('convertit une erreur du transport en erreur de synchronisation', async () => {
    invokeMock.mockRejectedValue(new Error('Serveur WebDAV injoignable'))
    await expect(
      uploadWebDavBlobs(creds, 'vf_test', ['b_un']),
    ).rejects.toBeInstanceOf(SyncServiceError)
  })
})
