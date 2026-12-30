import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, test } from 'vitest'
import type { Account } from '../../src/store/accounts.ts'
import { MAX_IMAGE_BYTES } from '../../src/store/images.ts'
import { isLabError, labNameKey, openLabs, slugifyLabId, type LabReferences } from '../../src/store/labs.ts'
import { GIF, JPEG, PNG, SVG, TEXT, WEBP } from './pictures.ts'

const dirs: string[] = []

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), 'elsa-labs-'))
  dirs.push(dir)
  return dir
}

afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true })
})

const ADMIN: Account = {
  id: 'admin000000000000000000000000000',
  name: 'Administrator',
  email: 'admin@example.org',
  passwordHash: '',
  active: true,
  administrator: true,
  labId: null,
  createdAt: '2026-12-29T00:00:00.000Z',
}

const CREATOR: Account = {
  id: 'creator0000000000000000000000000',
  name: 'Anna',
  email: 'anna@example.org',
  passwordHash: '',
  active: true,
  administrator: false,
  labId: null,
  createdAt: '2026-12-29T00:00:00.000Z',
}

function pngWithSize(width: number, height: number): Uint8Array {
  const bytes = Uint8Array.from(PNG)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  view.setUint32(16, width)
  view.setUint32(20, height)
  return bytes
}

describe('labNameKey and slugifyLabId', () => {
  test('normalizes whitespace, case, and NFC equivalence', () => {
    expect(labNameKey('  ELSA   Lab\tCafé ')).toBe(labNameKey('elsa lab cafe\u0301'))
  })

  test('generates immutable isId slugs with collision suffixes and fallback', () => {
    const existing = new Set<string>()
    const first = slugifyLabId('ELSA Lab Agrifood & Food!', existing)
    expect(first).toBe('elsa-lab-agrifood-food')
    existing.add(first)
    expect(slugifyLabId('ELSA Lab Agrifood & Food!', existing)).toBe('elsa-lab-agrifood-food-2')
    existing.add('elsa-lab-agrifood-food-2')
    expect(slugifyLabId('ELSA Lab Agrifood & Food!', existing)).toBe('elsa-lab-agrifood-food-3')
    expect(slugifyLabId('!!!', existing)).toBe('lab')
    expect(slugifyLabId('a'.repeat(80), existing)).toHaveLength(56)
  })
})

describe('openLabs real filesystem CRUD and image handling', () => {
  test('treats missing labs.json as empty and rejects corrupt labs.json loudly', async () => {
    const dir = await tempDir()
    const labs = await openLabs(dir)
    expect(labs.all()).toEqual([])

    const corrupt = await tempDir()
    await writeFile(path.join(corrupt, 'labs.json'), '{not json')
    await expect(openLabs(corrupt)).rejects.toThrow('not valid JSON')

    const nonArray = await tempDir()
    await writeFile(path.join(nonArray, 'labs.json'), '{}')
    await expect(openLabs(nonArray)).rejects.toThrow('not a list of labs')
  })

  test('enforces admin-only writes, unique names, immutable IDs on rename, and atomic persistence', async () => {
    const dir = await tempDir()
    const labs = await openLabs(dir)

    await expect(labs.create(CREATOR, 'ELSA Lab Agrifood')).rejects.toMatchObject({ status: 403, message: 'forbidden' })

    const created = await labs.create(ADMIN, '  ELSA Lab Agrifood  ')
    expect(created).toMatchObject({
      id: 'elsa-lab-agrifood',
      name: 'ELSA Lab Agrifood',
      image: null,
      imageHref: null,
      active: true,
      accountCount: 0,
      treeCount: 0,
    })

    await expect(labs.create(ADMIN, 'elsa   lab agrifood')).rejects.toMatchObject({
      status: 422,
      field: 'name',
      message: 'name-taken',
    })
    await expect(labs.create(ADMIN, '')).rejects.toMatchObject({ status: 422, field: 'name', message: 'name-length' })
    await expect(labs.create(ADMIN, 'a'.repeat(81))).rejects.toMatchObject({ status: 422, field: 'name', message: 'name-length' })
    await expect(labs.create(ADMIN, 'Bad\nName')).rejects.toMatchObject({ status: 422, field: 'name', message: 'name-length' })

    const renamed = await labs.update(ADMIN, created.id, { name: 'ELSA Lab Sustainable Food' })
    expect(renamed.id).toBe('elsa-lab-agrifood')
    expect(renamed.name).toBe('ELSA Lab Sustainable Food')

    const reopened = await openLabs(dir)
    expect(reopened.get('elsa-lab-agrifood')?.name).toBe('ELSA Lab Sustainable Food')
    expect(reopened.publicLab('elsa-lab-agrifood')).toEqual({
      id: 'elsa-lab-agrifood',
      name: 'ELSA Lab Sustainable Food',
      imageHref: null,
    })
  })

  test('uploads, validates, replaces, cleans up old logos, and blocks traversal on imagePath', async () => {
    const dir = await tempDir()
    const labs = await openLabs(dir)
    const lab = await labs.create(ADMIN, 'ELSA Lab Health')

    await expect(labs.uploadImage(CREATOR, lab.id, PNG, 'logo.png')).rejects.toMatchObject({ status: 403 })
    await expect(labs.uploadImage(ADMIN, 'missing', PNG, 'logo.png')).rejects.toMatchObject({ status: 404 })
    await expect(labs.uploadImage(ADMIN, lab.id, SVG, 'logo.png')).rejects.toMatchObject({ status: 415, field: 'file', message: 'unsupported-media-type' })
    await expect(labs.uploadImage(ADMIN, lab.id, GIF, 'logo.png')).rejects.toMatchObject({ status: 415, field: 'file', message: 'unsupported-media-type' })
    await expect(labs.uploadImage(ADMIN, lab.id, TEXT, 'logo.png')).rejects.toMatchObject({ status: 415, field: 'file', message: 'unsupported-media-type' })
    await expect(labs.uploadImage(ADMIN, lab.id, new Uint8Array(MAX_IMAGE_BYTES + 1), 'logo.png')).rejects.toMatchObject({ status: 413, field: 'file', message: 'too-large' })
    await expect(labs.uploadImage(ADMIN, lab.id, pngWithSize(4097, 10), 'logo.png')).rejects.toMatchObject({ status: 422, field: 'file', message: 'image-dimensions' })

    const first = await labs.uploadImage(ADMIN, lab.id, PNG, '../Brand Logo.SVG')
    expect(first.image).toMatch(/^brand-logo-[0-9a-f]{8}\.png$/)
    expect(first.imageHref).toBe(`/labs/${lab.id}/${first.image}`)

    const resolved = labs.imagePath(lab.id, first.image!)
    expect(resolved).not.toBeNull()
    expect((await readFile(resolved!)).equals(PNG)).toBe(true)

    expect(labs.imagePath('../etc', first.image!)).toBeNull()
    expect(labs.imagePath(lab.id, '../labs.json')).toBeNull()
    expect(labs.imagePath(lab.id, 'unreferenced-12345678.png')).toBeNull()
    expect(labs.imagePath('no-such-lab', first.image!)).toBeNull()

    await expect(labs.update(ADMIN, lab.id, { image: 'forged.png' })).rejects.toMatchObject({ status: 422, field: 'image', message: 'malformed' })

    const second = await labs.uploadImage(ADMIN, lab.id, JPEG, 'second.png')
    expect(second.image).toMatch(/^second-[0-9a-f]{8}\.jpg$/)
    const filesAfterReplace = await readdir(path.join(dir, 'labs', lab.id))
    expect(filesAfterReplace).toEqual([second.image])
    expect(labs.imagePath(lab.id, first.image!)).toBeNull()

    const third = await labs.uploadImage(ADMIN, lab.id, WEBP, 'third.webp')
    expect(third.image).toMatch(/^third-[0-9a-f]{8}\.webp$/)
    expect(await readdir(path.join(dir, 'labs', lab.id))).toEqual([third.image])

    const cleared = await labs.update(ADMIN, lab.id, { image: null })
    expect(cleared.image).toBeNull()
    expect(cleared.imageHref).toBeNull()
    expect(await readdir(path.join(dir, 'labs', lab.id))).toEqual([])
  })

  test('archives reversibly and blocks DELETE with 409 lab-in-use until unused', async () => {
    const dir = await tempDir()
    let accountRefs = 2
    let treeRefs = 1
    let clearedLabId: string | null = null
    const refs: LabReferences = {
      countAccounts: () => accountRefs,
      countActiveTrees: () => treeRefs,
      clearStaleTreeReferences: async (labId) => {
        clearedLabId = labId
      },
    }
    const labs = await openLabs(dir, refs)
    const lab = await labs.create(ADMIN, 'ELSA Lab Defence')
    await labs.uploadImage(ADMIN, lab.id, PNG, 'defence.png')

    const archived = await labs.update(ADMIN, lab.id, { active: false })
    expect(archived.active).toBe(false)
    expect(archived.accountCount).toBe(2)
    expect(archived.treeCount).toBe(1)

    let caught: unknown = null
    try {
      await labs.delete(ADMIN, lab.id)
    } catch (error) {
      caught = error
    }
    expect(isLabError(caught)).toBe(true)
    expect(caught).toMatchObject({ status: 409, message: 'lab-in-use', details: { accounts: 2, trees: 1 } })

    const reactivated = await labs.update(ADMIN, lab.id, { active: true })
    expect(reactivated.active).toBe(true)

    accountRefs = 0
    treeRefs = 0
    await labs.delete(ADMIN, lab.id)
    expect(clearedLabId).toBe(lab.id)
    expect(labs.get(lab.id)).toBeNull()
    await expect(stat(path.join(dir, 'labs', lab.id))).rejects.toMatchObject({ code: 'ENOENT' })
  })

  test('serializes concurrent creations with the same name so only one succeeds', async () => {
    const dir = await tempDir()
    const labs = await openLabs(dir)
    const results = await Promise.allSettled([
      labs.create(ADMIN, 'ELSA Lab Climate'),
      labs.create(ADMIN, 'elsa  lab climate'),
    ])
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1)
  })
})
