/**
 * Store write path for `elsa-graph/1` drafts, publishing, roles, and uploaded assets
 * (docs/specs/application.md 2.2, 13.1–13.2).
 */
import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, rename, rm } from 'node:fs/promises'
import path from 'node:path'
import { copyName, FONT_LIBRARY, libraryEntry } from '../fonts.ts'
import { draftOf, openTree, type Draft, type Tree } from '../tree/loader.ts'
import { treeBytes } from '../tree/serialise.ts'
import type { DraftNode, LocalisedText, Manifest, Violation } from '../tree/types.ts'
import { isId, isImageFile, isThemeFile, validateTree, type Mapping, type RawTree } from '../tree/validate.ts'
import type { Account, Accounts } from './accounts.ts'
import {
  applyField,
  applyManifestOperation,
  applyOperation,
  createNode,
  deleteNode,
  eachText,
  freshNodeId,
  newDraft,
  setFontFamily,
  type Field,
  type Operation,
} from './edits.ts'
import { malformed, StoreError } from './errors.ts'
import { imageName, MAX_IMAGE_BYTES, sniff, sniffTheme, themeName, validateLogoUpload } from './images.ts'
import type { Labs } from './labs.ts'
import {
  isActiveLabLogoReference,
  labsOf,
  normalizePanelLogo,
  panelLogoFilePath,
  resolvePanelLogo,
  themeLogoOf,
  validatePanelLogoAlt,
  type PanelLogoChoice,
  type PanelLogoState,
} from './panel-logo.ts'
import { mayCreate, permit, type Action, type TreeMeta } from './permissions.ts'
import { toActorSummary, type ClientId, type DraftUpdateScope, type RealtimeBroker } from './realtime.ts'
import { woff2FamilyName } from './woff2.ts'
import { writeAtomic } from './write.ts'

export interface TreeEntry {
  id: string
  meta: TreeMeta
  manifest: Manifest | null
  published: boolean
  servable: boolean
  advisory: Violation[]
  blocking: Violation[]
  written: Record<string, number>
}

export interface WriteResponse {
  revision: number
  node: DraftNode | null
  manifest?: Manifest
  violations: Violation[]
  tree: { advisory: number; published: boolean }
  also?: WriteResponse[]
}

export interface NodeView {
  node: DraftNode
  violations: Violation[]
  titles: Record<string, LocalisedText>
}

export interface Drafts {
  permitted(by: Account, id: string, action: Action): void
  create(by: Account, id: unknown, languages: unknown, title: unknown): Promise<TreeEntry>
  entry(by: Account, id: string): TreeEntry
  list(by: Account): TreeEntry[]
  draft(by: Account, id: string): Draft
  node(by: Account, id: string, nodeId: string): Promise<NodeView>
  write(by: Account, id: string, nodeId: string | null, change: Field | Operation, originClientId?: ClientId | null): Promise<WriteResponse>
  createNode(
    by: Account,
    id: string,
    from: { node: unknown; link: unknown; label?: unknown },
    title?: unknown,
    nodeId?: unknown,
    originClientId?: ClientId | null,
  ): Promise<WriteResponse>
  deleteNode(by: Account, id: string, nodeId: string, originClientId?: ClientId | null): Promise<WriteResponse>
  publish(by: Account, id: string, published: boolean, originClientId?: ClientId | null): Promise<TreeEntry>
  delete(by: Account, id: string): Promise<void>
  handOver(by: Account, id: string, to: string): Promise<TreeEntry>
  addCollaborator(by: Account, id: string, accountId: string): Promise<TreeEntry>
  removeCollaborator(by: Account, id: string, accountId: string): Promise<TreeEntry>
  uploadImage(by: Account, id: string, bytes: Uint8Array, clientName: string): Promise<{ file: string; width: number; height: number }>
  removeImage(by: Account, id: string, file: string): Promise<void>
  draftImagePath(by: Account, id: string, file: string): string
  uploadThemeFile(by: Account, id: string, bytes: Uint8Array, clientName: string): Promise<{ file: string; family?: string }>
  panelLogoState(by: Account, id: string): PanelLogoState
  setPanelLogo(by: Account, id: string, input: unknown): Promise<PanelLogoState>
  uploadPanelLogo(by: Account, id: string, bytes: Uint8Array, clientName: string, alt?: unknown): Promise<PanelLogoState>
  draftPanelLogoPath(by: Account, id: string, file: string): string | null
  adopt(id: string): Promise<void>
}

export type Swap = (id: string, tree: Tree | null) => void

export const RESERVED_TREE_IDS = ['admin', 'api', 'images', 'labs', 'login', 'schemas', 'theme'] as const

export function isReservedTreeId(id: string): boolean {
  return (RESERVED_TREE_IDS as readonly string[]).includes(id)
}

interface Held {
  id: string
  dir: string
  meta: TreeMeta
  raw: Mapping | null
  advisory: Violation[]
  blocking: Violation[]
  images: Set<string>
  themeFiles: Set<string>
  panelLogoFiles: Set<string>
  published: boolean
  publishedImages: Set<string>
  queue: Promise<unknown>
}

export interface DraftsInternal {
  drafts: Drafts
  roles: (id: string) => Readonly<Pick<TreeMeta, 'creator' | 'collaborators' | 'joined'>> | null
  panelLogoContext: (id: string) => { meta: Readonly<TreeMeta>; dir: string; panelLogoFiles: ReadonlySet<string> } | null
  countActiveLabTrees: (labId: string) => number
  clearStaleLabReferences: (labId: string) => Promise<void>
}

const EMPTY_LABS: Pick<Labs, 'get'> = { get: () => null }
const STRUCTURAL_MANIFEST_FIELDS = new Set([
  'root',
  'theme.logo',
  'theme.fonts',
  'theme.colours',
  'theme.background-image',
])

export async function openDrafts(
  treesDir: string,
  accounts: Accounts,
  swap: Swap,
  servable: (id: string) => boolean,
  labs: Pick<Labs, 'get'> = EMPTY_LABS,
  realtime?: RealtimeBroker,
): Promise<DraftsInternal> {
  const held = new Map<string, Held>()
  const admin = (): Account => accounts.all().find((account) => account.administrator)!
  for (const id of await listFolders(treesDir)) {
    if (isId(id)) held.set(id, await load(treesDir, id, admin().id))
  }

  function allowed(by: Account, id: string, action: Action): Held {
    const tree = held.get(id)
    if (!tree) throw by.administrator && by.active ? new StoreError(404, 'no-tree') : new StoreError(403, 'forbidden')
    if (!permit(by, tree.meta, action)) throw new StoreError(403, 'forbidden')
    return tree
  }

  function editable(tree: Held): Mapping {
    if (!tree.raw) throw new StoreError(409, 'uneditable', tree.blocking)
    return tree.raw
  }

  function serial<T>(tree: Held, work: () => Promise<T>): Promise<T> {
    const next = tree.queue.catch(() => undefined).then(work)
    tree.queue = next
    return next
  }

  function draftFor(by: Account, id: string): Draft {
    const tree = allowed(by, id, 'read')
    return draftOf(rawOf(tree, editable(tree)), tree.dir, tree.advisory)
  }

  function entryOf(tree: Held): TreeEntry {
    return {
      id: tree.id,
      meta: structuredClone(tree.meta),
      manifest: tree.raw ? draftOf(rawOf(tree, tree.raw), tree.dir, []).manifest : null,
      published: tree.published,
      servable: tree.published && servable(tree.id),
      advisory: tree.advisory,
      blocking: tree.blocking,
      written: tree.raw ? writtenTexts(tree.raw) : {},
    }
  }

  async function commit(by: Account, tree: Held, change: (draft: Mapping) => void): Promise<Draft> {
    const next = structuredClone(editable(tree))
    change(next)
    const found = validateTree(rawOf(tree, next), 'draft')
    const blocking = found.filter((violation) => !violation.advisory)
    if (blocking.length > 0) throw new StoreError(422, 'blocking', blocking)

    const bytes = treeBytes(next)
    await writeAtomic(path.join(tree.dir, 'draft.json'), bytes)
    tree.raw = next
    tree.advisory = found
    tree.meta = { ...tree.meta, revision: tree.meta.revision + 1, updatedAt: new Date().toISOString(), updatedBy: by.id }
    await writeMeta(tree)
    if (tree.published) await copyToPublic(tree, bytes)
    return draftOf(rawOf(tree, next), tree.dir, found)
  }

  async function copyToPublic(tree: Held, bytes: string): Promise<void> {
    await writeAtomic(path.join(tree.dir, 'tree.json'), bytes)
    const opened = await openTree(tree.dir, { served: true })
    tree.publishedImages = namedImages(tree.raw!)
    swap(tree.id, opened)
  }

  async function writeMeta(tree: Held): Promise<void> {
    await writeAtomic(path.join(tree.dir, 'meta.json'), `${JSON.stringify(tree.meta, null, 2)}\n`)
  }

  function panelLogoStateOf(tree: Held): PanelLogoState {
    const participatingLabs = labsOf(tree.meta, accounts, labs)
    const panelLogo = normalizePanelLogo(tree.meta.panelLogo)
    const manifest = tree.raw ? draftOf(rawOf(tree, tree.raw), tree.dir, []).manifest : null
    const resolved = resolvePanelLogo({
      treeId: tree.id,
      participatingLabs,
      choice: panelLogo,
      hasCustomFile: (file) => tree.panelLogoFiles.has(file),
      themeLogo: themeLogoOf(tree.id, manifest, 'admin'),
      hrefMode: 'admin',
    })
    return { panelLogo, resolved, participatingLabs }
  }
  async function respond(tree: Held, draft: Draft, nodeId: string | null, also: string[] = []): Promise<WriteResponse> {
    const where = nodeId ?? 'manifest'
    const response: WriteResponse = {
      revision: tree.meta.revision,
      node: nodeId === null ? null : await draft.getNode(nodeId),
      violations: draft.advisory.filter((violation) => violation.file === where),
      tree: { advisory: draft.advisory.length, published: tree.published },
    }
    if (nodeId === null) response.manifest = draft.manifest
    if (also.length > 0) response.also = await Promise.all(also.map((other) => respond(tree, draft, other)))
    return response
  }

  async function broadcastDraftUpdate(
    by: Account,
    tree: Held,
    draft: Draft | null,
    opts: {
      scope: Exclude<DraftUpdateScope, 'snapshot'>
      originClientId?: ClientId | null
      changedNodeIds: readonly string[]
      deletedNodeIds: readonly string[]
      includeManifest: boolean
      structural: boolean
    },
  ): Promise<void> {
    if (!realtime) return
    const changed = [...new Set(opts.changedNodeIds)]
    const nodes: Record<string, DraftNode> = {}
    const violationsByNode: Record<string, Violation[]> = {}
    const advisory = draft ? draft.advisory : tree.advisory
    if (draft) {
      for (const id of changed) {
        const loaded = await draft.getNode(id)
        if (loaded) nodes[id] = loaded
        violationsByNode[id] = advisory.filter((violation) => violation.file === id)
      }
    }
    const manifest = opts.includeManifest && draft ? draft.manifest : undefined
    if (manifest !== undefined) {
      violationsByNode.manifest = advisory.filter((violation) => violation.file === 'manifest')
    }
    realtime.publishDraftUpdate({
      treeId: tree.id,
      revision: tree.meta.revision,
      scope: opts.scope,
      actor: toActorSummary(by),
      originClientId: opts.originClientId ?? null,
      changedNodeIds: changed,
      deletedNodeIds: opts.deletedNodeIds,
      nodes,
      violationsByNode,
      ...(manifest === undefined ? {} : { manifest }),
      tree: {
        advisory: advisory.length,
        published: tree.published,
        servable: tree.published && servable(tree.id),
      },
      structural: opts.structural,
    })
  }

  function log(by: Account, what: string, id: string): void {
    console.log(`${new Date().toISOString()} account ${by.id} ${what} Tree "${id}"`)
  }

  const drafts: Drafts = {
    permitted(by, id, action) {
      allowed(by, id, action)
    },

    async create(by, id, languages, title) {
      if (!mayCreate(by)) throw new StoreError(403, 'forbidden')
      if (!isId(id)) throw malformed('manifest', 'id', 'V-DIR', 'an id is lowercase letters, digits and single hyphens, at most 64 (tree-format.md 3.1)')
      if (isReservedTreeId(id)) throw malformed('manifest', 'id', 'V-DIR', `"${id}" is a reserved word (application.md 4.2)`)
      if (held.has(id)) throw new StoreError(409, 'tree-id-taken')
      if (!Array.isArray(languages) || languages.length === 0) throw malformed('manifest', 'languages', 'V-LANG', 'languages is a non-empty list of language tags')
      const raw = newDraft(languages as string[], (title ?? {}) as Mapping)
      const dir = path.join(treesDir, id)
      const found = validateTree({ id, tree: raw, images: new Set(), themeFiles: new Set() }, 'draft')
      const blocking = found.filter((violation) => !violation.advisory)
      if (blocking.length > 0) throw new StoreError(422, 'blocking', blocking)

      const now = new Date().toISOString()
      const tree: Held = {
        id,
        dir,
        meta: { creator: by.id, collaborators: [], joined: [by.id], createdAt: now, updatedAt: now, updatedBy: by.id, publishCount: 0, revision: 0 },
        raw,
        advisory: found,
        blocking: [],
        images: new Set(),
        themeFiles: new Set(),
        panelLogoFiles: new Set(),
        published: false,
        publishedImages: new Set(),
        queue: Promise.resolve(),
      }
      held.set(id, tree)
      try {
        const staging = `${dir}.tmp`
        await rm(staging, { recursive: true, force: true })
        await mkdir(staging, { recursive: true })
        await writeAtomic(path.join(staging, 'draft.json'), treeBytes(raw))
        await writeAtomic(path.join(staging, 'meta.json'), `${JSON.stringify(tree.meta, null, 2)}\n`)
        await rename(staging, dir)
      } catch (error) {
        held.delete(id)
        throw error
      }
      log(by, 'created', id)
      return entryOf(tree)
    },

    entry(by, id) {
      return entryOf(allowed(by, id, 'read'))
    },

    list(by) {
      return [...held.values()].filter((tree) => by.active && permit(by, tree.meta, 'read')).map(entryOf)
    },

    draft: draftFor,

    async node(by, id, nodeId) {
      const draft = draftFor(by, id)
      const node = await draft.getNode(nodeId)
      if (!node) throw new StoreError(404, 'no-node')
      const localTargets: string[] = [
        ...(node.kind === 'step'
          ? node.relations.flatMap((relation) => (relation.target.kind === 'local' ? [relation.target.nodeId] : []))
          : []),
        ...node.options.map((option) => option.target),
      ]
      const titles: Record<string, LocalisedText> = {}
      for (const target of localTargets) {
        const title = draft.getTitle(target)
        if (title) titles[target] = title
      }
      return { node, violations: draft.advisory.filter((violation) => violation.file === nodeId), titles }
    },

    async write(by, id, nodeId, change, originClientId = null) {
      const tree = allowed(by, id, 'edit')
      if (nodeId === null && 'op' in change && change.op === 'use-library-font') {
        return useLibraryFont(by, tree, change as Operation, originClientId)
      }
      return serial(tree, async () => {
        let also: string[] = []
        const isOp = 'op' in change
        const draft = await commit(by, tree, (next) => {
          if (isOp) {
            if (nodeId === null) also = applyManifestOperation(next, change as Operation)
            else also = applyOperation(next, nodeId, change as Operation, () => freshNodeId(next))
          } else {
            applyField(next, nodeId, change as Field)
          }
        })
        const scope: Exclude<DraftUpdateScope, 'snapshot'> =
          nodeId === null ? 'manifest' : isOp ? 'node-op' : 'node-field'
        const structural =
          nodeId === null
            ? isOp || STRUCTURAL_MANIFEST_FIELDS.has((change as Field).path)
            : isOp
        const changedNodeIds = nodeId === null ? also : [nodeId, ...also]
        await broadcastDraftUpdate(by, tree, draft, {
          scope,
          originClientId,
          changedNodeIds,
          deletedNodeIds: [],
          includeManifest: nodeId === null,
          structural,
        })
        return respond(tree, draft, nodeId, also)
      })
    },

    async createNode(by, id, from, title, nodeId, originClientId = null) {
      const tree = allowed(by, id, 'edit')
      return serial(tree, async () => {
        let created = ''
        const draft = await commit(by, tree, (next) => {
          created = createNode(next, from, title, from.link === 'end' ? '' : freshNodeId(next, nodeId))
        })
        const parent = from.node as string
        const also = created === parent ? [] : [parent]
        await broadcastDraftUpdate(by, tree, draft, {
          scope: 'node-create',
          originClientId,
          changedNodeIds: [created, ...also],
          deletedNodeIds: [],
          includeManifest: false,
          structural: true,
        })
        return respond(tree, draft, created, also)
      })
    },

    async deleteNode(by, id, nodeId, originClientId = null) {
      const tree = allowed(by, id, 'edit')
      return serial(tree, async () => {
        let referrers: string[] = []
        const draft = await commit(by, tree, (next) => {
          referrers = deleteNode(next, nodeId)
        })
        await broadcastDraftUpdate(by, tree, draft, {
          scope: 'node-delete',
          originClientId,
          changedNodeIds: referrers,
          deletedNodeIds: [nodeId],
          includeManifest: false,
          structural: true,
        })
        return respond(tree, draft, nodeId, referrers).then((response) => ({ ...response, node: null }))
      })
    },

    async publish(by, id, published, originClientId = null) {
      const tree = allowed(by, id, 'publish')
      return serial(tree, async () => {
        editable(tree)
        if (!published) {
          if (tree.published) {
            await rm(path.join(tree.dir, 'tree.json'), { force: true })
            tree.published = false
            tree.publishedImages = new Set()
            swap(id, null)
            tree.meta = {
              ...tree.meta,
              revision: tree.meta.revision + 1,
              updatedAt: new Date().toISOString(),
              updatedBy: by.id,
            }
            await writeMeta(tree)
            await broadcastDraftUpdate(by, tree, null, {
              scope: 'publish',
              originClientId,
              changedNodeIds: [],
              deletedNodeIds: [],
              includeManifest: false,
              structural: false,
            })
            log(by, 'unpublished', id)
          }
          return entryOf(tree)
        }
        const publishCount = tree.meta.publishCount + 1
        const draft = await commit(by, tree, (next) => {
          next.metadata = { ...(next.metadata as Mapping), version: String(publishCount) }
        })
        tree.meta = { ...tree.meta, publishCount, publishedAt: new Date().toISOString() }
        await writeMeta(tree)
        tree.published = true
        await copyToPublic(tree, treeBytes(tree.raw!))
        await sweepImages(tree)
        await broadcastDraftUpdate(by, tree, draft, {
          scope: 'publish',
          originClientId,
          changedNodeIds: [],
          deletedNodeIds: [],
          includeManifest: true,
          structural: false,
        })
        log(by, 'published', id)
        return entryOf(tree)
      })
    },

    async delete(by, id) {
      const tree = allowed(by, id, 'delete')
      await serial(tree, async () => {
        if (tree.published) throw new StoreError(409, 'published')
        const doomed = `${tree.dir}.tmp`
        await rename(tree.dir, doomed)
        held.delete(id)
        await rm(doomed, { recursive: true, force: true })
        realtime?.revokeTree(id, 'tree-deleted')
        log(by, 'deleted', id)
      })
    },

    async handOver(by, id, to) {
      const tree = allowed(by, id, 'hand-over')
      return serial(tree, async () => {
        const next = accounts.get(to)
        if (!next || !next.active) throw malformed('meta', 'creator', 'account', 'not an active account')
        const old = tree.meta.creator
        const collaborators = tree.meta.collaborators.filter((account) => account !== to)
        if (old !== to && !collaborators.includes(old)) collaborators.push(old)
        tree.meta = { ...tree.meta, creator: to, collaborators, joined: joining(tree.meta.joined, to) }
        await writeMeta(tree)
        log(by, `handed to account ${to}`, id)
        return entryOf(tree)
      })
    },

    async addCollaborator(by, id, accountId) {
      const tree = allowed(by, id, 'invite')
      return serial(tree, async () => {
        const invited = accounts.get(accountId)
        if (!invited || !invited.active || invited.administrator || invited.id === tree.meta.creator) {
          throw malformed('meta', 'collaborators', 'account', 'not an account that can be invited')
        }
        if (!tree.meta.collaborators.includes(accountId)) {
          tree.meta = { ...tree.meta, collaborators: [...tree.meta.collaborators, accountId], joined: joining(tree.meta.joined, accountId) }
          await writeMeta(tree)
          log(by, `invited account ${accountId} to`, id)
        }
        return entryOf(tree)
      })
    },

    async removeCollaborator(by, id, accountId) {
      const tree = allowed(by, id, 'invite')
      return serial(tree, async () => {
        const target = accounts.get(accountId)
        if (!target) throw malformed('meta', 'collaborators', 'account', 'not an account')
        if (tree.meta.collaborators.includes(accountId)) {
          tree.meta = { ...tree.meta, collaborators: tree.meta.collaborators.filter((account) => account !== accountId) }
          await writeMeta(tree)
          if (!permit(target, tree.meta, 'edit')) {
            realtime?.revokeAccountOnTree(id, accountId, 'collaborator-removed')
          }
          log(by, `removed account ${accountId} from`, id)
        }
        return entryOf(tree)
      })
    },

    async uploadImage(by, id, bytes, clientName) {
      const tree = allowed(by, id, 'upload')
      editable(tree)
      if (bytes.length > MAX_IMAGE_BYTES) throw new StoreError(413, 'too-large')
      const sniffed = sniff(bytes)
      if (!sniffed) throw new StoreError(415, 'type')
      const file = imageName(clientName, bytes, sniffed.extension)
      const folder = path.join(tree.dir, 'images')
      const target = path.resolve(folder, file)
      if (path.dirname(target) !== path.resolve(folder)) throw malformed(id, 'file', 'V-IMAGE', 'not a file of images/')
      await serial(tree, async () => {
        if (tree.images.has(file)) return
        await mkdir(folder, { recursive: true })
        await writeAtomic(target, bytes)
        tree.images.add(file)
      })
      return { file, width: sniffed.width, height: sniffed.height }
    },

    async removeImage(by, id, file) {
      const tree = allowed(by, id, 'upload')
      await serial(tree, async () => {
        if (!isImageFile(file) || !tree.images.has(file)) throw new StoreError(404, 'no-image')
        if (namedImages(editable(tree)).has(file) || tree.publishedImages.has(file)) throw new StoreError(409, 'referenced')
        await rm(path.join(tree.dir, 'images', file), { force: true })
        tree.images.delete(file)
      })
    },

    async uploadThemeFile(by, id, bytes, clientName) {
      const tree = allowed(by, id, 'upload')
      editable(tree)
      if (bytes.length > MAX_IMAGE_BYTES) throw new StoreError(413, 'too-large')
      const kind = sniffTheme(bytes)
      if (!kind) throw new StoreError(415, 'type')
      const file = themeName(clientName, bytes, kind)
      const folder = path.join(tree.dir, 'theme')
      const target = path.resolve(folder, file)
      if (path.dirname(target) !== path.resolve(folder)) throw malformed(id, 'file', 'V-THEME', 'not a file of theme/')
      await serial(tree, async () => {
        if (tree.themeFiles.has(file)) return
        await mkdir(folder, { recursive: true })
        await writeAtomic(target, bytes)
        tree.themeFiles.add(file)
      })
      const family = kind === 'woff2' ? woff2FamilyName(bytes) : null
      return family === null ? { file } : { file, family }
    },

    draftImagePath(by, id, file) {
      const tree = allowed(by, id, 'read')
      if (!isImageFile(file) || !tree.images.has(file)) throw new StoreError(404, 'no-image')
      return path.join(tree.dir, 'images', file)
    },

    panelLogoState(by, id) {
      return panelLogoStateOf(allowed(by, id, 'read'))
    },

    async setPanelLogo(by, id, input) {
      const tree = allowed(by, id, 'edit')
      return serial(tree, async () => {
        if (typeof input !== 'object' || input === null || Array.isArray(input)) {
          throw new StoreError(422, 'malformed')
        }
        const body = input as Record<string, unknown>
        const participating = labsOf(tree.meta, accounts, labs)
        const previous = normalizePanelLogo(tree.meta.panelLogo)
        let nextChoice: PanelLogoChoice

        if (body.kind === 'auto') {
          nextChoice = { kind: 'auto' }
        } else if (body.kind === 'lab') {
          if (typeof body.labId !== 'string' || body.labId.length === 0) {
            throw new StoreError(422, 'malformed')
          }
          if (participating.length < 2) {
            throw new StoreError(422, 'multi-lab-required')
          }
          const chosen = participating.find((lab) => lab.id === body.labId)
          if (!chosen) {
            throw new StoreError(422, 'lab-not-participating')
          }
          if (chosen.imageHref === null) {
            throw new StoreError(422, 'lab-has-no-logo')
          }
          nextChoice = { kind: 'lab', labId: chosen.id }
        } else if (body.kind === 'custom') {
          if (previous.kind !== 'custom') {
            throw new StoreError(422, 'malformed')
          }
          const checkedAlt = validatePanelLogoAlt(body.alt)
          if (!checkedAlt.ok) {
            throw new StoreError(422, 'malformed')
          }
          nextChoice = checkedAlt.value ? { kind: 'custom', file: previous.file, alt: checkedAlt.value } : { kind: 'custom', file: previous.file }
        } else {
          throw new StoreError(422, 'malformed')
        }

        tree.meta = { ...tree.meta, panelLogo: nextChoice }
        await writeMeta(tree)
        if (previous.kind === 'custom' && nextChoice.kind !== 'custom') {
          await rm(path.join(tree.dir, 'panel-logo', previous.file), { force: true }).catch(() => undefined)
          tree.panelLogoFiles.delete(previous.file)
        }
        return panelLogoStateOf(tree)
      })
    },

    async uploadPanelLogo(by, id, bytes, clientName, alt) {
      const tree = allowed(by, id, 'upload')
      return serial(tree, async () => {
        const participating = labsOf(tree.meta, accounts, labs)
        if (participating.length < 2) {
          throw new StoreError(422, 'multi-lab-required')
        }
        const checkedAlt = validatePanelLogoAlt(alt)
        if (!checkedAlt.ok) {
          throw new StoreError(422, 'malformed')
        }
        const validated = validateLogoUpload(bytes, clientName)
        if (!validated.ok) {
          throw new StoreError(validated.status, validated.error)
        }
        const nextFile = validated.value.file
        const folder = path.resolve(tree.dir, 'panel-logo')
        const target = path.resolve(folder, nextFile)
        if (!target.startsWith(`${folder}${path.sep}`)) {
          throw new StoreError(422, 'malformed')
        }
        await mkdir(folder, { recursive: true })
        await writeAtomic(target, bytes)
        tree.panelLogoFiles.add(nextFile)

        const previous = normalizePanelLogo(tree.meta.panelLogo)
        const nextChoice: PanelLogoChoice = checkedAlt.value
          ? { kind: 'custom', file: nextFile, alt: checkedAlt.value }
          : { kind: 'custom', file: nextFile }
        tree.meta = { ...tree.meta, panelLogo: nextChoice }
        await writeMeta(tree)

        if (previous.kind === 'custom' && previous.file !== nextFile) {
          await rm(path.join(folder, previous.file), { force: true }).catch(() => undefined)
          tree.panelLogoFiles.delete(previous.file)
        }
        return panelLogoStateOf(tree)
      })
    },

    draftPanelLogoPath(by, id, file) {
      const tree = allowed(by, id, 'read')
      return panelLogoFilePath(tree.dir, normalizePanelLogo(tree.meta.panelLogo), file, tree.panelLogoFiles)
    },

    async adopt(id) {
      const tree = await load(treesDir, id, admin().id)
      held.set(id, tree)
      if (tree.published) swap(id, await openTree(tree.dir, { served: true }))
    },
  }

  return {
    drafts,
    roles: (id) => held.get(id)?.meta ?? null,
    panelLogoContext: (id) => {
      const tree = held.get(id)
      return tree ? { meta: tree.meta, dir: tree.dir, panelLogoFiles: tree.panelLogoFiles } : null
    },
    countActiveLabTrees: (labId) => {
      let count = 0
      for (const tree of held.values()) {
        if (isActiveLabLogoReference(tree.meta, labId, accounts, labs)) count += 1
      }
      return count
    },
    clearStaleLabReferences: async (labId) => {
      for (const tree of held.values()) {
        const current = normalizePanelLogo(tree.meta.panelLogo)
        if (current.kind === 'lab' && current.labId === labId && !isActiveLabLogoReference(tree.meta, labId, accounts, labs)) {
          await serial(tree, async () => {
            const latest = normalizePanelLogo(tree.meta.panelLogo)
            if (latest.kind === 'lab' && latest.labId === labId && !isActiveLabLogoReference(tree.meta, labId, accounts, labs)) {
              tree.meta = { ...tree.meta, panelLogo: { kind: 'auto' } }
              await writeMeta(tree)
            }
          })
        }
      }
    },
  }

  async function useLibraryFont(
    by: Account,
    tree: Held,
    operation: Operation,
    originClientId: ClientId | null = null,
  ): Promise<WriteResponse> {
    const library = FONT_LIBRARY.find((family) => family.id === operation.family)
    const { role } = operation
    if (!library) throw malformed('manifest', 'theme.fonts', 'V-THEME', `"${String(operation.family)}" is not a family of the font library`)
    if (role !== 'body' && role !== 'heading') throw malformed('manifest', 'theme.fonts', 'V-THEME', "role is 'body' or 'heading'")
    editable(tree)
    return serial(tree, async () => {
      const folder = path.resolve(tree.dir, 'theme')
      const shipped = path.join(process.cwd(), 'fonts', library.id)
      await mkdir(folder, { recursive: true })
      for (const face of library.files) {
        const file = copyName(face)
        const target = path.resolve(folder, file)
        if (!isThemeFile(file) || path.dirname(target) !== folder) throw malformed(tree.id, 'file', 'V-THEME', 'not a file of theme/')
        if (tree.themeFiles.has(file)) continue
        const bytes = await readFile(path.join(shipped, face.file))
        if (createHash('sha256').update(bytes).digest('hex') !== face.sha256) throw new Error(`fonts/${library.id}/${face.file} is not the file src/fonts.ts lists`)
        await writeAtomic(target, bytes)
        tree.themeFiles.add(file)
      }
      const licence = `${library.id}-licence.txt`
      await writeAtomic(path.join(folder, licence), await readFile(path.join(shipped, 'OFL.txt')))
      tree.themeFiles.add(licence)
      const draft = await commit(by, tree, (next) => setFontFamily(next, libraryEntry(library, role)))
      await broadcastDraftUpdate(by, tree, draft, {
        scope: 'manifest',
        originClientId,
        changedNodeIds: [],
        deletedNodeIds: [],
        includeManifest: true,
        structural: true,
      })
      return respond(tree, draft, null)
    })
  }

  async function sweepImages(tree: Held): Promise<void> {
    const named = namedImages(tree.raw!)
    for (const file of [...tree.images]) {
      if (named.has(file)) continue
      await rm(path.join(tree.dir, 'images', file), { force: true })
      tree.images.delete(file)
    }
  }
}

function rawOf(tree: Held, raw: Mapping): RawTree {
  return { id: tree.id, tree: raw, images: tree.images, themeFiles: tree.themeFiles }
}

function writtenTexts(raw: Mapping): Record<string, number> {
  const written: Record<string, number> = Object.fromEntries((raw.languages as string[]).map((lang) => [lang, 0]))
  eachText(raw, (text) => {
    for (const lang of Object.keys(written)) if (typeof text[lang] === 'string' && text[lang] !== '') written[lang]! += 1
    return false
  })
  return written
}

function namedImages(raw: Mapping): Set<string> {
  const files = new Set<string>()
  const startImage = (raw.startPage as Mapping | undefined)?.image as Mapping | undefined
  if (typeof startImage?.file === 'string') files.add(startImage.file)
  const nodes = (raw.nodes as Mapping[] | undefined) ?? []
  for (const node of nodes) {
    for (const image of (node.images as Mapping[] | undefined) ?? []) {
      if (typeof image.file === 'string') files.add(image.file)
    }
  }
  return files
}

function joining(joined: string[], id: string): string[] {
  return joined.includes(id) ? joined : [...joined, id]
}

async function load(treesDir: string, id: string, administrator: string): Promise<Held> {
  const dir = path.join(treesDir, id)
  const metaText = await readText(path.join(dir, 'meta.json'))
  const now = new Date().toISOString()
  let stored: Partial<TreeMeta> | null = {}
  try {
    if (metaText !== null) stored = JSON.parse(metaText) as Partial<TreeMeta>
  } catch {
    stored = null
  }
  const meta: TreeMeta = {
    creator: administrator,
    collaborators: [],
    joined: [administrator],
    createdAt: now,
    updatedAt: now,
    updatedBy: administrator,
    publishCount: 0,
    revision: 0,
    ...stored,
  }
  const tree: Held = {
    id,
    dir,
    meta,
    raw: null,
    advisory: [],
    blocking: [],
    images: new Set(await listFiles(path.join(dir, 'images'))),
    themeFiles: new Set(await listFiles(path.join(dir, 'theme'))),
    panelLogoFiles: new Set(await listFiles(path.join(dir, 'panel-logo'))),
    published: false,
    publishedImages: new Set(),
    queue: Promise.resolve(),
  }
  const published = await readText(path.join(dir, 'tree.json'))
  const draftText = await readText(path.join(dir, 'draft.json'))
  tree.published = published !== null
  if (published !== null) {
    try {
      tree.publishedImages = namedImages(JSON.parse(published) as Mapping)
    } catch {
      tree.publishedImages = new Set()
    }
  }
  try {
    const draft = await openTree(dir, { draft: true })
    tree.raw = JSON.parse(draftText!) as Mapping
    tree.advisory = draft.advisory
  } catch (error) {
    tree.blocking = (error as { violations?: Violation[] }).violations ?? [
      { file: 'draft.json', keyPath: '', rule: 'V-DIR', message: String(error), advisory: false },
    ]
  }
  if (stored === null) {
    tree.raw = null
    tree.blocking = [...tree.blocking, { file: 'meta.json', keyPath: '', rule: 'V-JSON', message: 'meta.json is not JSON', advisory: false }]
  }
  return tree
}

async function readText(file: string): Promise<string | null> {
  try {
    return await readFile(file, 'utf8')
  } catch {
    return null
  }
}

async function listFiles(dir: string): Promise<string[]> {
  try {
    return (await readdir(dir, { withFileTypes: true })).filter((entry) => entry.isFile()).map((entry) => entry.name)
  } catch {
    return []
  }
}

async function listFolders(dir: string): Promise<string[]> {
  try {
    return (await readdir(dir, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory() && !entry.name.endsWith('.tmp'))
      .map((entry) => entry.name)
      .sort()
  } catch {
    return []
  }
}
