import { mkdir, readFile, rm } from 'node:fs/promises'
import path from 'node:path'
import { isId } from '../tree/grammar.ts'
import { labImageHref } from '../url.ts'
import type { Account } from './accounts.ts'
import { LAB_IMAGE_FILE, validateLogoUpload } from './images.ts'
import { writeAtomic } from './write.ts'

export const LAB_NAME_MAX = 80

export interface Lab {
  readonly id: string
  name: string
  image: string | null
  active: boolean
  readonly createdAt: string
}

export interface AdminLab extends Lab {
  readonly imageHref: string | null
  readonly accountCount: number
  readonly treeCount: number
}

export interface PublicLab {
  readonly id: string
  readonly name: string
  readonly imageHref: string | null
}

export interface LabChange {
  name?: unknown
  active?: unknown
  image?: unknown
}

export interface LabReferences {
  countAccounts(labId: string): number
  countActiveTrees(labId: string): number
  clearStaleTreeReferences(labId: string): Promise<void>
}

export interface LabInUseDetails {
  readonly accounts: number
  readonly trees: number
}

export class LabError extends Error {
  readonly status: 403 | 404 | 409 | 413 | 415 | 422
  readonly field: 'name' | 'active' | 'image' | 'file' | null
  readonly details?: LabInUseDetails

  constructor(
    status: LabError['status'],
    field: LabError['field'],
    code: string,
    details?: LabInUseDetails,
  ) {
    super(code)
    this.name = 'LabError'
    this.status = status
    this.field = field
    if (details) this.details = details
  }
}

export function isLabError(error: unknown): error is LabError {
  return error instanceof Error && error.name === 'LabError'
}

export interface Labs {
  get(id: string): Lab | null
  all(): Lab[]
  publicLab(id: string): PublicLab | null
  adminAll(): AdminLab[]
  create(by: Account, name: unknown): Promise<AdminLab>
  update(by: Account, id: string, change: LabChange): Promise<AdminLab>
  uploadImage(by: Account, id: string, bytes: Uint8Array, clientName: string): Promise<AdminLab>
  delete(by: Account, id: string): Promise<void>
  imagePath(labId: string, file: string): string | null
}

export function labNameKey(name: string): string {
  return name.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase()
}

export function slugifyLabId(name: string, existingIds: ReadonlySet<string>): string {
  const base =
    name
      .normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 56)
      .replace(/-+$/, '') || 'lab'

  let candidate = base
  let suffix = 2
  while (existingIds.has(candidate)) {
    candidate = `${base}-${suffix}`
    suffix += 1
  }
  if (!isId(candidate)) {
    throw new Error(`Generated lab id "${candidate}" violates isId`)
  }
  return candidate
}

export function publicLabOf(lab: Lab): PublicLab {
  return {
    id: lab.id,
    name: lab.name,
    imageHref: lab.image ? labImageHref(lab.id, lab.image) : null,
  }
}

function checkLabName(input: unknown): string {
  if (typeof input !== 'string') throw new LabError(422, 'name', 'malformed')
  const trimmed = input.trim()
  const length = [...trimmed].length
  if (length < 1 || length > LAB_NAME_MAX || /[\x00-\x1f\x7f]/.test(trimmed)) {
    throw new LabError(422, 'name', 'name-length')
  }
  return trimmed
}

function requireAdmin(by: Account): void {
  if (!by.administrator || !by.active) throw new LabError(403, null, 'forbidden')
}

const EMPTY_REFERENCES: LabReferences = {
  countAccounts: () => 0,
  countActiveTrees: () => 0,
  clearStaleTreeReferences: async () => undefined,
}

export async function openLabs(root: string, refs: LabReferences = EMPTY_REFERENCES): Promise<Labs> {
  const file = path.join(/* turbopackIgnore: true */ root, 'labs.json')
  const labsDir = path.resolve(/* turbopackIgnore: true */ root, 'labs')
  const labs = await readLabs(file)
  let queue: Promise<unknown> = Promise.resolve()

  function serial<T>(work: () => Promise<T>): Promise<T> {
    const next = queue.catch(() => undefined).then(work)
    queue = next
    return next
  }

  const save = (): Promise<void> => writeAtomic(file, `${JSON.stringify(labs, null, 2)}\n`)
  const findById = (id: string): Lab | undefined => labs.find((lab) => lab.id === id)
  const adminOf = (lab: Lab): AdminLab => ({
    ...lab,
    imageHref: lab.image ? labImageHref(lab.id, lab.image) : null,
    accountCount: refs.countAccounts(lab.id),
    treeCount: refs.countActiveTrees(lab.id),
  })

  function refuseTakenName(name: string, selfId?: string): void {
    const key = labNameKey(name)
    if (labs.some((lab) => lab.id !== selfId && labNameKey(lab.name) === key)) {
      throw new LabError(422, 'name', 'name-taken')
    }
  }

  return {
    get(id) {
      const found = findById(id)
      return found ? { ...found } : null
    },

    all: () => labs.map((lab) => ({ ...lab })),

    publicLab(id) {
      const found = findById(id)
      return found ? publicLabOf(found) : null
    },

    adminAll: () => labs.map(adminOf),

    async create(by, name) {
      requireAdmin(by)
      return serial(async () => {
        const checkedName = checkLabName(name)
        refuseTakenName(checkedName)
        const id = slugifyLabId(checkedName, new Set(labs.map((lab) => lab.id)))
        const lab: Lab = {
          id,
          name: checkedName,
          image: null,
          active: true,
          createdAt: new Date().toISOString(),
        }
        labs.push(lab)
        await save()
        return adminOf(lab)
      })
    },

    async update(by, id, change) {
      requireAdmin(by)
      return serial(async () => {
        const lab = findById(id)
        if (!lab) throw new LabError(404, null, 'not-found')

        const nextName = change.name === undefined ? undefined : checkLabName(change.name)
        if (nextName !== undefined) refuseTakenName(nextName, lab.id)

        if (change.active !== undefined && typeof change.active !== 'boolean') {
          throw new LabError(422, 'active', 'malformed')
        }
        if (change.image !== undefined && change.image !== null) {
          throw new LabError(422, 'image', 'malformed')
        }

        const previousImage = change.image === null ? lab.image : null
        if (nextName !== undefined) lab.name = nextName
        if (change.active !== undefined) lab.active = change.active
        if (change.image === null) lab.image = null
        await save()

        if (previousImage) {
          await rm(path.join(/* turbopackIgnore: true */ labsDir, lab.id, previousImage), { force: true }).catch(() => undefined)
        }
        return adminOf(lab)
      })
    },

    async uploadImage(by, id, bytes, clientName) {
      requireAdmin(by)
      return serial(async () => {
        const lab = findById(id)
        if (!lab) throw new LabError(404, null, 'not-found')

        const validated = validateLogoUpload(bytes, clientName)
        if (!validated.ok) {
          throw new LabError(validated.status, validated.field, validated.error)
        }

        const nextFile = validated.value.file
        const labDir = path.resolve(/* turbopackIgnore: true */ labsDir, lab.id)
        const target = path.resolve(/* turbopackIgnore: true */ labDir, nextFile)
        if (!target.startsWith(`${labDir}${path.sep}`)) {
          throw new LabError(422, 'file', 'malformed')
        }

        await mkdir(labDir, { recursive: true })
        await writeAtomic(target, bytes)

        const previousFile = lab.image
        lab.image = nextFile
        await save()

        if (previousFile && previousFile !== nextFile) {
          await rm(path.join(/* turbopackIgnore: true */ labDir, previousFile), { force: true }).catch(() => undefined)
        }
        return adminOf(lab)
      })
    },

    async delete(by, id) {
      requireAdmin(by)
      return serial(async () => {
        const index = labs.findIndex((lab) => lab.id === id)
        if (index < 0) throw new LabError(404, null, 'not-found')

        const accounts = refs.countAccounts(id)
        const trees = refs.countActiveTrees(id)
        if (accounts > 0 || trees > 0) {
          throw new LabError(409, null, 'lab-in-use', { accounts, trees })
        }

        await refs.clearStaleTreeReferences(id)
        labs.splice(index, 1)
        await save()
        await rm(path.join(/* turbopackIgnore: true */ labsDir, id), { recursive: true, force: true }).catch(() => undefined)
      })
    },

    imagePath(labId, file) {
      if (!isId(labId) || !LAB_IMAGE_FILE.test(file)) return null
      const lab = findById(labId)
      if (!lab || lab.image !== file) return null
      const labDir = path.resolve(/* turbopackIgnore: true */ labsDir, labId)
      const abs = path.resolve(/* turbopackIgnore: true */ labDir, file)
      if (!abs.startsWith(`${labDir}${path.sep}`)) return null
      return abs
    },
  }
}

async function readLabs(file: string): Promise<Lab[]> {
  let text: string
  try {
    text = await readFile(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    throw new Error(`${file} is not valid JSON: ${(error as Error).message}`)
  }
  if (!Array.isArray(parsed)) throw new Error(`${file} is not a list of labs`)
  const result: Lab[] = []
  for (const item of parsed) {
    if (
      typeof item !== 'object' ||
      item === null ||
      Array.isArray(item) ||
      typeof (item as Record<string, unknown>).id !== 'string' ||
      !isId((item as Record<string, unknown>).id) ||
      typeof (item as Record<string, unknown>).name !== 'string' ||
      typeof (item as Record<string, unknown>).active !== 'boolean' ||
      typeof (item as Record<string, unknown>).createdAt !== 'string' ||
      ((item as Record<string, unknown>).image !== null && typeof (item as Record<string, unknown>).image !== 'string')
    ) {
      throw new Error(`${file} holds a malformed lab record`)
    }
    const record = item as Lab
    result.push({
      id: record.id,
      name: record.name,
      image: record.image,
      active: record.active,
      createdAt: record.createdAt,
    })
  }
  return result
}
