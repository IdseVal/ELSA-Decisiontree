/**
 * Single filesystem seam for `ELSA_DATA_DIR` (docs/specs/application.md 2.1–2.3, 5.3–5.4).
 * Reads `elsa-graph/1` directly; exposes cross-tree resolution, GraphTopology projection,
 * and read-only external target picker queries over servable published Trees only.
 */
import { access, constants, cp, mkdir, readdir, readFile, rename, rm, stat } from 'node:fs/promises'
import path from 'node:path'
import type { Environment } from '../config.ts'
import { externalThemePreview } from '../theme.ts'
import { openTree, projectGraphTopology, projectNodeDetail, type Tree } from '../tree/loader.ts'
import type {
  CrossTreeResolution,
  ExternalTargetNode,
  ExternalTargetNodesResponse,
  ExternalTargetTree,
  GraphTopology,
  NodeDetailPayload,
  NodeId,
  TreeId,
} from '../tree/types.ts'
import { isMapping } from '../tree/validate.ts'
import { openAccounts, type Account, type Accounts } from './accounts.ts'
import { publicAuthorsOf, type PublicAuthor } from './authors.ts'
import { isReservedTreeId, openDrafts, RESERVED_TREE_IDS, type Drafts } from './drafts.ts'
import { openLabs, type LabReferences, type Labs, type PublicLab } from './labs.ts'
import { loginLimit, type LoginLimit } from './login-limit.ts'
import { labsOf, normalizePanelLogo, panelLogoFilePath, resolvePanelLogo, themeLogoOf, type ResolvedPanelLogo } from './panel-logo.ts'
import { openRealtimeBroker, type RealtimeBroker } from './realtime.ts'
import { openSessions, type Sessions } from './sessions.ts'
import { writeAtomic } from './write.ts'

export { RESERVED_TREE_IDS }
export type { PublicAuthor, PublicLab, ResolvedPanelLogo }

const RETIRED: Readonly<Record<string, string>> = {
  ELSA_TREE:
    'a deployment now serves every published Tree of ELSA_DATA_DIR, with an overview at / (docs/deployment.md)',
  ELSA_TREES_DIR:
    'it is now ELSA_SEED_DIR, read at the first start only to fill ELSA_DATA_DIR (docs/deployment.md)',
  ELSA_TREE_LASTMOD:
    "the sitemap's lastmod is each Tree's published file's own time, which the store writes (docs/deployment.md)",
}

export interface Refused {
  id: string
  reason: string
}

export interface PublicStoreSurface {
  published(id: string): Tree | null
  publishedIds(): TreeId[]
  publicLab(id: string): PublicLab | null
  authorsOfTree(id: string): PublicAuthor[]
  authors(id: string): string[]
  labsOfTree(id: string): PublicLab[]
  panelLogoOfTree(id: string): ResolvedPanelLogo | null
  labImagePath(labId: string, file: string): string | null
  panelLogoImagePath(treeId: string, file: string): string | null
  resolveCrossTreeTarget(ref: { treeId: TreeId; nodeId: NodeId }): CrossTreeResolution
  graphTopology(id: string): GraphTopology | null
  nodeDetail(treeId: string, nodeId: string): Promise<NodeDetailPayload | null>
}

export interface Store extends PublicStoreSurface {
  draftGraphTopology(by: Account, id: string): GraphTopology
  draftNodeDetail(by: Account, id: string, nodeId: string): Promise<NodeDetailPayload | null>
  externalTargetTrees(excludeTreeId?: string): ExternalTargetTree[]
  externalTargetNodes(treeId: string): ExternalTargetNodesResponse | null
  refused(): Refused[]
  swap(id: string, tree: Tree | null): void
  labs: Labs
  accounts: Accounts
  sessions: Sessions
  loginLimit: LoginLimit
  drafts: Drafts
  realtime: RealtimeBroker
}

export async function openStore(dataDir: string, env: Environment): Promise<Store> {
  refuseRetired(env)
  const root = path.resolve(/* turbopackIgnore: true */ dataDir)
  await checkUsable(root)
  await takeLock(root)
  const treesDir = path.join(/* turbopackIgnore: true */ root, 'trees')
  await removeTemporaries(root, treesDir)
  let boundRefs: LabReferences = {
    countAccounts: () => 0,
    countActiveTrees: () => 0,
    clearStaleTreeReferences: async () => undefined,
  }
  const labs = await openLabs(root, {
    countAccounts: (labId) => boundRefs.countAccounts(labId),
    countActiveTrees: (labId) => boundRefs.countActiveTrees(labId),
    clearStaleTreeReferences: (labId) => boundRefs.clearStaleTreeReferences(labId),
  })
  const realtime = openRealtimeBroker()
  const accounts = await openAccounts(root, env, labs, {
    onDeactivate: (accountId) => realtime.revokeAccount(accountId, 'account-deactivated'),
  })
  const admin = accounts.all().find((account) => account.administrator)!
  const sessions = await openSessions(root, accounts, Date.now, {
    onEnd: (tokenHash) => realtime.revokeSession(tokenHash, 'session-ended'),
    onEndAll: (accountId, keepTokenHash) => {
      const reason = accounts.get(accountId)?.active === false ? 'account-deactivated' : 'session-ended'
      realtime.revokeAccount(accountId, reason, keepTokenHash)
    },
  })
  if (accounts.adminPasswordReplaced) await sessions.endAll(admin.id)
  if (!(await isFolder(treesDir))) await seed(seedDirectory(env), treesDir, admin.id)
  const refused: Refused[] = await nameCreator(treesDir, admin.id)
  await recordJoining(treesDir)

  const served = new Map<TreeId, Tree>()
  for (const id of await listFolders(treesDir)) {
    const dir = path.join(/* turbopackIgnore: true */ treesDir, id)
    if (!(await isFile(path.join(/* turbopackIgnore: true */ dir, 'tree.json')))) continue
    if (refused.some((tree) => tree.id === id)) continue
    if (isReservedTreeId(id)) {
      refused.push({ id, reason: `Tree "${id}": "${id}" is a reserved word (application.md 4.2)` })
      continue
    }
    try {
      const opened = await openTree(dir, { served: true })
      served.set(opened.id, opened)
    } catch (error) {
      refused.push({ id, reason: messageOf(error) })
    }
  }

  const swap = (id: string, tree: Tree | null): void => {
    if (tree) served.set(tree.id, tree)
    else served.delete(id as TreeId)
    const at = refused.findIndex((entry) => entry.id === id)
    if (at >= 0) refused.splice(at, 1)
  }
  const { drafts, roles, panelLogoContext, countActiveLabTrees, clearStaleLabReferences } = await openDrafts(
    treesDir,
    accounts,
    swap,
    (id) => served.has(id as TreeId),
    labs,
    realtime,
  )
  boundRefs = {
    countAccounts: (labId) => accounts.all().filter((account) => account.labId === labId).length,
    countActiveTrees: countActiveLabTrees,
    clearStaleTreeReferences: clearStaleLabReferences,
  }

  const publishedIds = (): TreeId[] => [...served.keys()].sort()

  const authorsOfTree = (id: string): PublicAuthor[] => {
    const held = served.has(id as TreeId) ? roles(id) : null
    return held ? publicAuthorsOf(held, accounts, labs) : []
  }

  const authors = (id: string): string[] => authorsOfTree(id).map((author) => author.name)

  const labsOfTree = (id: string): PublicLab[] => {
    const held = served.has(id as TreeId) ? roles(id) : null
    return held ? labsOf(held, accounts, labs) : []
  }

  const panelLogoOfTree = (id: string): ResolvedPanelLogo | null => {
    const tree = served.get(id as TreeId)
    const ctx = tree ? panelLogoContext(id) : null
    if (!tree || !ctx) return null
    return resolvePanelLogo({
      treeId: id,
      participatingLabs: labsOf(ctx.meta, accounts, labs),
      choice: normalizePanelLogo(ctx.meta.panelLogo),
      hasCustomFile: (file) => ctx.panelLogoFiles.has(file),
      themeLogo: themeLogoOf(id, tree.manifest, 'public'),
      hrefMode: 'public',
    })
  }

  const resolveCrossTreeTarget = ({ treeId, nodeId }: { treeId: TreeId; nodeId: NodeId }): CrossTreeResolution => {
    const tree = served.get(treeId)
    if (!tree) {
      return { status: 'unavailable', treeId, nodeId, reason: 'tree-not-found' }
    }
    const kind = tree.getNodeKind(nodeId)
    const nodeTitle = tree.getTitle(nodeId)
    if (kind === null || kind === 'explanation' || nodeTitle === null) {
      return { status: 'unavailable', treeId, nodeId, reason: 'node-not-found' }
    }
    return {
      status: 'available',
      treeId: tree.id,
      nodeId,
      treeTitle: tree.manifest.title,
      nodeTitle,
      languages: tree.manifest.languages,
      defaultLanguage: tree.manifest.defaultLanguage,
      themeColours: externalThemePreview(tree.manifest.theme),
    }
  }

  const graphTopology = (id: string): GraphTopology | null => {
    const tree = served.get(id as TreeId)
    if (!tree) return null
    return projectGraphTopology(tree, resolveCrossTreeTarget)
  }

  const nodeDetail = async (treeId: string, nodeId: string): Promise<NodeDetailPayload | null> => {
    const tree = served.get(treeId as TreeId)
    if (!tree) return null
    return projectNodeDetail(tree, nodeId, resolveCrossTreeTarget, { allowExplanation: false })
  }

  const draftGraphTopology = (by: Account, id: string): GraphTopology => {
    const draft = drafts.draft(by, id)
    return projectGraphTopology(draft, resolveCrossTreeTarget)
  }

  const draftNodeDetail = async (by: Account, id: string, nodeId: string): Promise<NodeDetailPayload | null> => {
    const draft = drafts.draft(by, id)
    return projectNodeDetail(draft, nodeId, resolveCrossTreeTarget, { allowExplanation: true })
  }

  const externalTargetTrees = (excludeTreeId?: string): ExternalTargetTree[] => {
    const result: ExternalTargetTree[] = []
    for (const id of publishedIds()) {
      if (excludeTreeId && id === excludeTreeId) continue
      const tree = served.get(id)!
      let nodeCount = 0
      for (const nodeId of tree.nodeIds()) {
        const kind = tree.getNodeKind(nodeId)
        if (kind === 'step' || kind === 'terminal') nodeCount += 1
      }
      result.push({
        treeId: tree.id,
        title: tree.manifest.title,
        languages: tree.manifest.languages,
        defaultLanguage: tree.manifest.defaultLanguage,
        authors: authors(tree.id),
        labs: labsOfTree(tree.id).map(({ id: labId, name }) => ({ id: labId, name })),
        nodeCount,
      })
    }
    return result
  }

  const externalTargetNodes = (treeId: string): ExternalTargetNodesResponse | null => {
    const tree = served.get(treeId as TreeId)
    if (!tree) return null
    const nodes: ExternalTargetNode[] = []
    for (const nodeId of tree.nodeIds()) {
      const kind = tree.getNodeKind(nodeId)
      if (kind !== 'step' && kind !== 'terminal') continue
      const title = tree.getTitle(nodeId)
      if (!title) continue
      nodes.push({ nodeId, kind, title })
    }
    return {
      treeId: tree.id,
      title: tree.manifest.title,
      languages: tree.manifest.languages,
      defaultLanguage: tree.manifest.defaultLanguage,
      nodes,
    }
  }

  return {
    published: (id) => served.get(id as TreeId) ?? null,
    publishedIds,
    publicLab: (id) => labs.publicLab(id),
    authorsOfTree,
    authors,
    labsOfTree,
    panelLogoOfTree,
    labImagePath: (labId, file) => labs.imagePath(labId, file),
    panelLogoImagePath: (treeId, file) => {
      if (!served.has(treeId as TreeId)) return null
      const ctx = panelLogoContext(treeId)
      if (!ctx) return null
      return panelLogoFilePath(ctx.dir, normalizePanelLogo(ctx.meta.panelLogo), file, ctx.panelLogoFiles)
    },
    resolveCrossTreeTarget,
    graphTopology,
    nodeDetail,
    draftGraphTopology,
    draftNodeDetail,
    externalTargetTrees,
    externalTargetNodes,
    refused: () => [...refused],
    swap,
    labs,
    accounts,
    sessions,
    loginLimit: loginLimit(),
    drafts,
    realtime,
  }
}

export async function importTree(folder: string, treesDir: string, creator: string | null): Promise<Tree> {
  const source = path.resolve(/* turbopackIgnore: true */ folder)
  const id = path.basename(source)
  if (isReservedTreeId(id)) throw new Error(`Tree "${id}": "${id}" is a reserved word (application.md 4.2)`)
  const target = path.join(/* turbopackIgnore: true */ treesDir, id)
  if (await exists(target)) throw new Error(`Tree "${id}": the store already has a Tree with this id`)

  const staging = `${target}.tmp`
  const copy = path.join(/* turbopackIgnore: true */ staging, id)
  await rm(staging, { recursive: true, force: true })
  await mkdir(copy, { recursive: true })
  try {
    if (await isFile(path.join(/* turbopackIgnore: true */ source, 'tree.json'))) {
      await cp(path.join(/* turbopackIgnore: true */ source, 'tree.json'), path.join(/* turbopackIgnore: true */ copy, 'tree.json'), {
        preserveTimestamps: true,
      })
    }
    await copyEntry(path.join(/* turbopackIgnore: true */ source, 'images'), path.join(/* turbopackIgnore: true */ copy, 'images'))
    await copyEntry(path.join(/* turbopackIgnore: true */ source, 'theme'), path.join(/* turbopackIgnore: true */ copy, 'theme'))
    await openTree(copy, { served: true })
  } catch (error) {
    await rm(staging, { recursive: true, force: true })
    throw error
  }
  const published = await readFile(path.join(/* turbopackIgnore: true */ copy, 'tree.json'))
  await writeAtomic(path.join(/* turbopackIgnore: true */ copy, 'draft.json'), published)
  const now = new Date().toISOString()
  const meta = {
    creator,
    collaborators: [],
    joined: creator === null ? [] : [creator],
    createdAt: now,
    updatedAt: now,
    updatedBy: creator,
    publishedAt: now,
    publishCount: 1,
    revision: 0,
  }
  await writeAtomic(path.join(/* turbopackIgnore: true */ copy, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`)
  await rename(copy, target)
  await rm(staging, { recursive: true, force: true })
  return openTree(target, { served: true })
}

function refuseRetired(env: Environment): void {
  for (const [name, replacement] of Object.entries(RETIRED)) {
    if (env[name]?.trim()) throw new Error(`${name} is set, and is retired: ${replacement}. Remove it.`)
  }
}

function seedDirectory(env: Environment): string {
  return path.resolve(/* turbopackIgnore: true */ env.ELSA_SEED_DIR?.trim() || 'trees')
}

async function checkUsable(root: string): Promise<void> {
  if (!(await isFolder(root))) throw new Error(`ELSA_DATA_DIR=${root} is not a folder`)
  try {
    await access(root, constants.W_OK)
  } catch {
    throw new Error(`ELSA_DATA_DIR=${root} cannot be written`)
  }
}

async function takeLock(root: string): Promise<void> {
  const file = path.join(/* turbopackIgnore: true */ root, 'lock')
  const holder = Number((await readText(file))?.trim())
  if (Number.isInteger(holder) && holder > 0 && holder !== process.pid && isAlive(holder)) {
    throw new Error(`ELSA_DATA_DIR=${root} is in use by process ${holder}; one process per data directory`)
  }
  await writeAtomic(file, `${process.pid}\n`)
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

async function removeTemporaries(root: string, treesDir: string): Promise<void> {
  const labsDir = path.join(/* turbopackIgnore: true */ root, 'labs')
  const treeIds = await listFolders(treesDir)
  const labIds = await listFolders(labsDir)
  const folders = [
    root,
    labsDir,
    ...labIds.map((id) => path.join(/* turbopackIgnore: true */ labsDir, id)),
    treesDir,
    ...treeIds.map((id) => path.join(/* turbopackIgnore: true */ treesDir, id)),
    ...treeIds.map((id) => path.join(/* turbopackIgnore: true */ treesDir, id, 'panel-logo')),
  ]
  for (const folder of folders) {
    for (const name of await listNames(folder)) {
      if (name.endsWith('.tmp')) await rm(path.join(/* turbopackIgnore: true */ folder, name), { recursive: true, force: true })
    }
  }
}

async function seed(seedDir: string, treesDir: string, creator: string): Promise<void> {
  const staging = `${treesDir}.tmp`
  await mkdir(staging, { recursive: true })
  const ids = await listFolders(seedDir)
  if (ids.length === 0) console.warn(`No Tree to seed in ${seedDir}; the store starts empty`)
  for (const id of ids) {
    try {
      await importTree(path.join(/* turbopackIgnore: true */ seedDir, id), staging, creator)
      console.log(`Seeded Tree "${id}" from ${seedDir}`)
    } catch (error) {
      console.error(`Not seeded: ${messageOf(error)}`)
    }
  }
  await rename(staging, treesDir)
}

async function nameCreator(treesDir: string, creator: string): Promise<Refused[]> {
  const broken: Refused[] = []
  for (const id of await listFolders(treesDir)) {
    const file = path.join(/* turbopackIgnore: true */ treesDir, id, 'meta.json')
    const text = await readText(file)
    if (text === null) continue
    let meta: { creator: string | null; updatedBy: string | null }
    try {
      meta = JSON.parse(text) as typeof meta
    } catch (error) {
      broken.push({ id, reason: `Tree "${id}": meta.json is not JSON: ${messageOf(error)}` })
      continue
    }
    if (typeof meta !== 'object' || meta === null || Array.isArray(meta)) {
      broken.push({ id, reason: `Tree "${id}": meta.json is not a JSON object` })
      continue
    }
    if (meta.creator !== null) continue
    meta.creator = creator
    meta.updatedBy ??= creator
    await writeAtomic(file, `${JSON.stringify(meta, null, 2)}\n`)
  }
  return broken
}

async function recordJoining(treesDir: string): Promise<void> {
  for (const id of await listFolders(treesDir)) {
    const file = path.join(/* turbopackIgnore: true */ treesDir, id, 'meta.json')
    const text = await readText(file)
    if (text === null) continue
    let meta: unknown
    try {
      meta = JSON.parse(text)
    } catch {
      continue
    }
    if (!isMapping(meta)) continue
    const stored = meta.joined
    const joined = Array.isArray(stored) && stored.every((entry) => typeof entry === 'string') ? [...(stored as string[])] : []
    const collaborators = Array.isArray(meta.collaborators) ? (meta.collaborators as unknown[]) : []
    for (const holder of [meta.creator, ...collaborators]) {
      if (typeof holder === 'string' && !joined.includes(holder)) joined.push(holder)
    }
    if (Array.isArray(stored) && joined.length === stored.length && joined.every((entry, at) => entry === stored[at])) continue
    await writeAtomic(file, `${JSON.stringify({ ...meta, joined }, null, 2)}\n`)
    console.log(`Recorded the order of joining of Tree "${id}" from its roles: ${joined.length} accounts`)
  }
}

async function copyEntry(from: string, to: string): Promise<void> {
  if (await exists(from)) await cp(from, to, { recursive: true, preserveTimestamps: true })
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

async function listNames(dir: string): Promise<string[]> {
  try {
    return await readdir(dir)
  } catch {
    return []
  }
}

async function listFolders(dir: string): Promise<string[]> {
  try {
    const entries = await readdir(dir, { withFileTypes: true })
    return entries
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()
  } catch {
    return []
  }
}

async function readText(file: string): Promise<string | null> {
  try {
    return await readFile(file, 'utf8')
  } catch {
    return null
  }
}

async function exists(file: string): Promise<boolean> {
  try {
    await stat(file)
    return true
  } catch {
    return false
  }
}

async function isFolder(dir: string): Promise<boolean> {
  try {
    return (await stat(dir)).isDirectory()
  } catch {
    return false
  }
}

async function isFile(file: string): Promise<boolean> {
  try {
    return (await stat(file)).isFile()
  } catch {
    return false
  }
}
