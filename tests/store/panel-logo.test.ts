import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, test, vi } from 'vitest'
import type { Account } from '../../src/store/accounts.ts'
import { openStore, RESERVED_TREE_IDS } from '../../src/store/index.ts'
import type { Lab, PublicLab } from '../../src/store/labs.ts'
import { labsOf, resolvePanelLogo } from '../../src/store/panel-logo.ts'
import { ADMIN } from './admin.ts'
import { GIF, JPEG, PNG, SVG, WEBP } from './pictures.ts'

vi.setConfig({ testTimeout: 30_000 })

const dirs: string[] = []

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), 'elsa-panel-logo-'))
  dirs.push(dir)
  return dir
}

afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true })
})

function makeAccount(id: string, name: string, labId: string | null, extra: Partial<Account> = {}): Account {
  return {
    id,
    name,
    email: `${id}@example.org`,
    passwordHash: '',
    active: true,
    administrator: false,
    labId,
    createdAt: '2026-12-29T00:00:00.000Z',
    ...extra,
  }
}

describe('labsOf participating Labs derivation', () => {
  const labRecords = new Map<string, Lab>([
    ['lab-agri', { id: 'lab-agri', name: 'ELSA Lab Agrifood', image: 'agri-12345678.png', active: true, createdAt: '2026-12-29T00:00:00.000Z' }],
    ['lab-health', { id: 'lab-health', name: 'ELSA Lab Health', image: 'health-12345678.png', active: true, createdAt: '2026-12-29T00:00:00.000Z' }],
    ['lab-old', { id: 'lab-old', name: 'ELSA Lab Archived', image: null, active: false, createdAt: '2026-12-29T00:00:00.000Z' }],
  ])
  const accountList = [
    makeAccount('admin', 'Administrator', 'lab-agri', { administrator: true }),
    makeAccount('anna', 'Anna', 'lab-agri'),
    makeAccount('bram', 'Bram', 'lab-agri'),
    makeAccount('cees', 'Cees', 'lab-health'),
    makeAccount('dirk', 'Dirk', 'lab-old', { active: false }),
    makeAccount('eva', 'Eva', null),
  ]
  const accounts = { get: (id: string) => accountList.find((a) => a.id === id) ?? null }
  const labs = { get: (id: string) => labRecords.get(id) ?? null }

  test('deduplicates in join order, excludes admin and unaffiliated accounts, retains archived/deactivated role-holders', () => {
    const result = labsOf(
      {
        creator: 'anna',
        collaborators: ['admin', 'bram', 'cees', 'dirk', 'eva'],
        joined: ['admin', 'anna', 'bram', 'cees', 'dirk', 'eva', 'anna'],
      },
      accounts,
      labs,
    )
    expect(result).toEqual([
      { id: 'lab-agri', name: 'ELSA Lab Agrifood', imageHref: '/labs/lab-agri/agri-12345678.png' },
      { id: 'lab-health', name: 'ELSA Lab Health', imageHref: '/labs/lab-health/health-12345678.png' },
      { id: 'lab-old', name: 'ELSA Lab Archived', imageHref: null },
    ])
  })

  test('drops a Lab when its last collaborator leaves the Tree', () => {
    const result = labsOf(
      { creator: 'anna', collaborators: ['bram'], joined: ['anna', 'cees', 'bram'] },
      accounts,
      labs,
    )
    expect(result).toEqual([{ id: 'lab-agri', name: 'ELSA Lab Agrifood', imageHref: '/labs/lab-agri/agri-12345678.png' }])
  })
})

describe('resolvePanelLogo truth table', () => {
  const labA: PublicLab = { id: 'lab-a', name: 'Lab A', imageHref: '/labs/lab-a/a-12345678.png' }
  const labB: PublicLab = { id: 'lab-b', name: 'Lab B', imageHref: '/labs/lab-b/b-12345678.png' }
  const labNoImg: PublicLab = { id: 'lab-c', name: 'Lab C', imageHref: null }
  const theme = { imageHref: '/t/theme/logo.png', alt: 'Theme Logo' }

  test('covers all 0-lab, single-lab, and multi-lab resolution branches', () => {
    expect(
      resolvePanelLogo({ treeId: 't', participatingLabs: [], choice: { kind: 'auto' }, hasCustomFile: () => false, themeLogo: theme, hrefMode: 'public' }),
    ).toEqual({ source: 'theme-logo', imageHref: theme.imageHref, alt: theme.alt, labId: null, needsSelection: false })

    expect(
      resolvePanelLogo({ treeId: 't', participatingLabs: [], choice: { kind: 'auto' }, hasCustomFile: () => false, themeLogo: null, hrefMode: 'public' }),
    ).toEqual({ source: 'none', imageHref: null, alt: '', labId: null, needsSelection: false })

    expect(
      resolvePanelLogo({ treeId: 't', participatingLabs: [labA], choice: { kind: 'auto' }, hasCustomFile: () => false, themeLogo: theme, hrefMode: 'public' }),
    ).toEqual({ source: 'single-lab', imageHref: labA.imageHref, alt: 'Lab A', labId: 'lab-a', needsSelection: false })

    expect(
      resolvePanelLogo({ treeId: 't', participatingLabs: [labNoImg], choice: { kind: 'auto' }, hasCustomFile: () => false, themeLogo: theme, hrefMode: 'public' }),
    ).toEqual({ source: 'theme-logo', imageHref: theme.imageHref, alt: theme.alt, labId: null, needsSelection: false })

    expect(
      resolvePanelLogo({ treeId: 't', participatingLabs: [labNoImg], choice: { kind: 'auto' }, hasCustomFile: () => false, themeLogo: null, hrefMode: 'public' }),
    ).toEqual({ source: 'none', imageHref: null, alt: 'Lab C', labId: null, needsSelection: false })

    expect(
      resolvePanelLogo({
        treeId: 't',
        participatingLabs: [labA, labB],
        choice: { kind: 'custom', file: 'collage-12345678.png', alt: 'Combined Labs' },
        hasCustomFile: (f) => f === 'collage-12345678.png',
        themeLogo: theme,
        hrefMode: 'public',
      }),
    ).toEqual({
      source: 'custom-collaboration',
      imageHref: '/t/panel-logo/collage-12345678.png',
      alt: 'Combined Labs',
      labId: null,
      needsSelection: false,
    })

    expect(
      resolvePanelLogo({
        treeId: 't',
        participatingLabs: [labA, labB],
        choice: { kind: 'custom', file: 'collage-12345678.png' },
        hasCustomFile: (f) => f === 'collage-12345678.png',
        themeLogo: null,
        hrefMode: 'admin',
      }),
    ).toEqual({
      source: 'custom-collaboration',
      imageHref: '/admin/api/trees/t/panel-logo/collage-12345678.png',
      alt: 'Lab A & Lab B',
      labId: null,
      needsSelection: false,
    })

    expect(
      resolvePanelLogo({
        treeId: 't',
        participatingLabs: [labA, labB],
        choice: { kind: 'lab', labId: 'lab-b' },
        hasCustomFile: () => false,
        themeLogo: theme,
        hrefMode: 'public',
      }),
    ).toEqual({ source: 'selected-lab', imageHref: labB.imageHref, alt: 'Lab B', labId: 'lab-b', needsSelection: false })

    expect(
      resolvePanelLogo({
        treeId: 't',
        participatingLabs: [labA, labB],
        choice: { kind: 'auto' },
        hasCustomFile: () => false,
        themeLogo: theme,
        hrefMode: 'public',
      }),
    ).toEqual({ source: 'multi-lab-fallback', imageHref: labA.imageHref, alt: 'Lab A', labId: 'lab-a', needsSelection: true })

    expect(
      resolvePanelLogo({
        treeId: 't',
        participatingLabs: [labNoImg, { id: 'lab-d', name: 'Lab D', imageHref: null }],
        choice: { kind: 'auto' },
        hasCustomFile: () => false,
        themeLogo: theme,
        hrefMode: 'public',
      }),
    ).toEqual({ source: 'theme-logo', imageHref: theme.imageHref, alt: theme.alt, labId: null, needsSelection: true })

    expect(
      resolvePanelLogo({
        treeId: 't',
        participatingLabs: [labNoImg, { id: 'lab-d', name: 'Lab D', imageHref: null }],
        choice: { kind: 'auto' },
        hasCustomFile: () => false,
        themeLogo: null,
        hrefMode: 'public',
      }),
    ).toEqual({ source: 'none', imageHref: null, alt: 'Lab C & Lab D', labId: null, needsSelection: true })
  })
})

describe('Store integration: multi-lab resolution, collaboration logo lifecycle, privacy gating, and startup cleanup', () => {
  test('full end-to-end Store flow with Labs, Accounts, multi-lab Tree, custom upload, and strict hidden-Tree gating', async () => {
    const dir = await tempDir()
    const seedDir = await tempDir()
    const staleLabDir = path.join(dir, 'labs', 'orphan-lab')
    await mkdir(staleLabDir, { recursive: true })
    await writeFile(path.join(dir, 'labs', 'stale.tmp'), 'tmp')
    await writeFile(path.join(staleLabDir, 'half.tmp'), 'tmp')

    const store = await openStore(dir, { ...ADMIN, ELSA_SEED_DIR: seedDir })
    expect(await readdir(path.join(dir, 'labs'))).toEqual(['orphan-lab'])
    expect(await readdir(staleLabDir)).toEqual([])
    expect(RESERVED_TREE_IDS).toContain('labs')

    const admin = store.accounts.all().find((account) => account.administrator)!
    await expect(store.drafts.create(admin, 'labs', ['en'], { en: 'Reserved' })).rejects.toMatchObject({ status: 422 })

    const agri = await store.labs.create(admin, 'ELSA Lab Agrifood')
    const health = await store.labs.create(admin, 'ELSA Lab Health')
    const agriUploaded = await store.labs.uploadImage(admin, agri.id, PNG, 'agri.png')
    const healthUploaded = await store.labs.uploadImage(admin, health.id, JPEG, 'health.jpg')

    const anna = await store.accounts.create(admin, 'Anna de Vries', 'anna@example.org', 'annas first password', agri.id)
    const bram = await store.accounts.create(admin, 'Bram Jansen', 'bram@example.org', 'brams first password', health.id)

    await store.drafts.create(anna, 'collab-tree', ['en'], { en: 'Joint Guidance' })

    // Hidden Tree must leak NOTHING on public Store surface
    expect(store.authorsOfTree('collab-tree')).toEqual([])
    expect(store.labsOfTree('collab-tree')).toEqual([])
    expect(store.panelLogoOfTree('collab-tree')).toBeNull()

    // Single-lab Tree cannot select or upload collaboration logo
    await expect(store.drafts.setPanelLogo(anna, 'collab-tree', { kind: 'lab', labId: agri.id })).rejects.toMatchObject({
      status: 422,
      message: 'multi-lab-required',
    })
    await expect(store.drafts.uploadPanelLogo(anna, 'collab-tree', PNG, 'collage.png')).rejects.toMatchObject({
      status: 422,
      message: 'multi-lab-required',
    })

    // Add second-Lab collaborator -> becomes Multi-Lab
    await store.drafts.addCollaborator(anna, 'collab-tree', bram.id)
    const initialMulti = store.drafts.panelLogoState(anna, 'collab-tree')
    expect(initialMulti.participatingLabs.map((l) => l.id)).toEqual([agri.id, health.id])
    expect(initialMulti.resolved).toMatchObject({
      source: 'multi-lab-fallback',
      imageHref: agriUploaded.imageHref,
      labId: agri.id,
      needsSelection: true,
    })

    // Select participating Lab B logo
    const selected = await store.drafts.setPanelLogo(anna, 'collab-tree', { kind: 'lab', labId: health.id })
    expect(selected.resolved).toEqual({
      source: 'selected-lab',
      imageHref: healthUploaded.imageHref,
      alt: 'ELSA Lab Health',
      labId: health.id,
      needsSelection: false,
    })

    // Lab B is in use by 1 account and 1 active Tree -> DELETE refused with 409
    await expect(store.labs.delete(admin, health.id)).rejects.toMatchObject({
      status: 409,
      message: 'lab-in-use',
      details: { accounts: 1, trees: 1 },
    })

    // Upload custom collaboration logo (disguised SVG/GIF refused, valid WebP accepted)
    await expect(store.drafts.uploadPanelLogo(anna, 'collab-tree', SVG, 'collage.png')).rejects.toMatchObject({
      status: 415,
      message: 'unsupported-media-type',
    })
    await expect(store.drafts.uploadPanelLogo(anna, 'collab-tree', GIF, 'collage.gif')).rejects.toMatchObject({
      status: 415,
      message: 'unsupported-media-type',
    })

    const uploaded = await store.drafts.uploadPanelLogo(anna, 'collab-tree', WEBP, 'collage.webp', 'Agrifood & Health Collage')
    expect(uploaded.panelLogo.kind).toBe('custom')
    if (uploaded.panelLogo.kind !== 'custom') throw new Error('expected custom')
    const customFile = uploaded.panelLogo.file
    expect(uploaded.resolved).toEqual({
      source: 'custom-collaboration',
      imageHref: `/admin/api/trees/collab-tree/panel-logo/${customFile}`,
      alt: 'Agrifood & Health Collage',
      labId: null,
      needsSelection: false,
    })

    // Still hidden -> public custom logo path MUST be null, admin path works
    expect(store.panelLogoImagePath('collab-tree', customFile)).toBeNull()
    expect(store.drafts.draftPanelLogoPath(anna, 'collab-tree', customFile)).not.toBeNull()

    // Publish -> public surface exposes safe Authors, participating Labs, resolved custom logo, and image path
    await store.drafts.publish(anna, 'collab-tree', true)
    expect(store.authorsOfTree('collab-tree')).toEqual([
      { name: 'Anna de Vries', lab: { id: agri.id, name: 'ELSA Lab Agrifood' } },
      { name: 'Bram Jansen', lab: { id: health.id, name: 'ELSA Lab Health' } },
    ])
    expect(store.labsOfTree('collab-tree')).toEqual([
      { id: agri.id, name: 'ELSA Lab Agrifood', imageHref: agriUploaded.imageHref },
      { id: health.id, name: 'ELSA Lab Health', imageHref: healthUploaded.imageHref },
    ])
    expect(store.externalTargetTrees().find((t) => t.treeId === 'collab-tree')?.labs).toEqual([
      { id: agri.id, name: 'ELSA Lab Agrifood' },
      { id: health.id, name: 'ELSA Lab Health' },
    ])
    expect(store.panelLogoOfTree('collab-tree')).toEqual({
      source: 'custom-collaboration',
      imageHref: `/collab-tree/panel-logo/${customFile}`,
      alt: 'Agrifood & Health Collage',
      labId: null,
      needsSelection: false,
    })
    const pubPath = store.panelLogoImagePath('collab-tree', customFile)
    expect(pubPath).not.toBeNull()
    expect((await readFile(pubPath!)).equals(WEBP)).toBe(true)

    // Update alt text via PUT { kind: 'custom', alt }
    const updatedAlt = await store.drafts.setPanelLogo(bram, 'collab-tree', { kind: 'custom', alt: 'Updated Collage Alt' })
    expect(updatedAlt.resolved.alt).toBe('Updated Collage Alt')

    // Switch back to selected Lab -> old custom file cleaned up from panel-logo/
    await store.drafts.setPanelLogo(anna, 'collab-tree', { kind: 'lab', labId: health.id })
    expect(await readdir(path.join(dir, 'trees', 'collab-tree', 'panel-logo'))).toEqual([])
    expect(store.panelLogoImagePath('collab-tree', customFile)).toBeNull()

    // Remove Bram -> Tree drops back to Single-Lab (Agrifood); stale Health pin is ignored on read
    await store.drafts.removeCollaborator(anna, 'collab-tree', bram.id)
    expect(store.labsOfTree('collab-tree')).toHaveLength(1)
    expect(store.panelLogoOfTree('collab-tree')).toEqual({
      source: 'single-lab',
      imageHref: agriUploaded.imageHref,
      alt: 'ELSA Lab Agrifood',
      labId: agri.id,
      needsSelection: false,
    })

    // Unlink Bram from Health Lab -> Health Lab can now be deleted, clearing the stale Tree pin!
    await store.accounts.update(admin, bram.id, { labId: null })
    await store.labs.delete(admin, health.id)
    expect(store.labs.get(health.id)).toBeNull()
    expect(store.drafts.entry(anna, 'collab-tree').meta.panelLogo).toEqual({ kind: 'auto' })
  })
})
