import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { addLogin, closeDialog, createVault, openSettings } from './helpers'

const TRAPS = {
  title: 'TitrePiegeO03Revealme',
  username: 'utilisateur.piege.o03',
  password: 'MotDePassePiegeO03!',
  url: 'https://piege.o03.exemple.com/compte?secret=1',
}

test('O03 : diagnostics désactivés par défaut, instantané généré sans aucun secret', async ({ page }, testInfo) => {
  await createVault(page)
  await addLogin(page, TRAPS.title, TRAPS.username, TRAPS.password, TRAPS.url)
  await closeDialog(page)

  const settings = await openSettings(page, 'Sécurité')
  const toggle = settings.getByLabel('Activer les diagnostics locaux')
  await expect(toggle).not.toBeChecked()
  await expect(
    settings.getByRole('button', { name: 'Générer l’instantané' }),
  ).toHaveCount(0)

  await toggle.check()
  await expect(toggle).toBeChecked()
  const generate = settings.getByRole('button', { name: 'Générer l’instantané' })
  await expect(generate).toBeVisible()

  const downloadPromise = page.waitForEvent('download')
  await generate.click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toMatch(/^coffre-diagnostics-\d{4}-\d{2}-\d{2}\.json$/)
  const snapshotPath = testInfo.outputPath('diagnostics.json')
  await download.saveAs(snapshotPath)

  const content = await readFile(snapshotPath, 'utf8')
  const snapshot = JSON.parse(content) as {
    appVersion: string
    diagnosticsEnabled: boolean
    platform: string
    formatVersion: number | null
    counts: Record<string, number>
    features: Record<string, boolean>
    recentErrors: unknown[]
  }
  expect(snapshot.appVersion).toMatch(/^\d+\.\d+\.\d+/)
  expect(snapshot.diagnosticsEnabled).toBe(true)
  expect(['web', 'desktop', 'android', 'ios']).toContain(snapshot.platform)
  expect(snapshot.formatVersion).toBe(4)
  expect(snapshot.counts.vaults).toBe(1)
  expect(snapshot.counts.items).toBe(1)
  expect(snapshot.counts.attachments).toBe(0)
  expect(snapshot.counts.attachmentTotalBytes).toBe(0)
  expect(snapshot.features.recoveryEnvelope).toBe(false)
  expect(snapshot.features.integrityPresent).toBe(true)
  expect(snapshot.recentErrors).toEqual([])
  for (const trap of Object.values(TRAPS)) {
    expect(content).not.toContain(trap)
  }
})
