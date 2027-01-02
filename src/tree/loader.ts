/**
 * `elsa-graph/1` filesystem loader, draft indexer, and GraphTopology projector
 * (docs/specs/application.md 5.2–5.3).
 */
import { readdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { isId, isImageFile, isThemeFile, parseRelationTarget } from './grammar.ts'
import type {
  CanvasPosition,
  CrossTreeResolution,
  DraftNode,
  Explainer,
  ExplanationNode,
  GraphTopology,
  GraphTopologyEdge,
  GraphTopologyNode,
  GraphTopologyOption,
  Image,
  LanguageTag,
  LocalisedText,
  Manifest,
  Node,
  NodeDetailPayload,
  NodeId,
  NodeKind,
  Option,
  Relation,
  Source,
  StartPage,
  Theme,
  TreeId,
  Violation,
} from './types.ts'
import { isMapping, nodeKind, validateTree, type Mapping, type Mode, type RawTree } from './validate.ts'

export class TreeInvalid extends Error {
  readonly treeId: string
  readonly violations: Violation[]

  constructor(treeId: string, violations: Violation[]) {
    super(`Tree "${treeId}" is invalid:\n` + violations.map((v) => formatViolation(treeId, v)).join('\n'))
    this.name = 'TreeInvalid'
    this.treeId = treeId
    this.violations = violations
  }
}

export function formatViolation(treeId: string, v: Violation): string {
  const message = v.message.replace(/\s+/g, ' ').trim()
  return `${treeId}  ${v.file}  ${v.keyPath || '-'}  ${v.rule}  ${message}`
}

export interface Tree<N extends DraftNode = DraftNode> {
  readonly id: TreeId
  readonly manifest: Manifest
  getNode(id: string): Promise<N | null>
  getTitle(id: string): LocalisedText | null
  getNodeKind(id: string): NodeKind | null
  nodeIds(): NodeId[]
  readonly lastModified: Date | null
  readonly filePath: string
  imagePath(file: string): string | null
  themePath(file: string): string | null
}

export interface Draft extends Omit<Tree<DraftNode>, 'filePath' | 'lastModified'> {
  referrers(id: string): NodeId[]
  readonly advisory: Violation[]
  readonly filePath: string
}

export interface Readable<N extends DraftNode = DraftNode> {
  readonly id: TreeId
  readonly manifest: Manifest
  getNode(id: string): Promise<N | null>
  getTitle(id: string): LocalisedText | null
}

const NODE_INDEX = new WeakMap<object, ReadonlyMap<NodeId, DraftNode>>()

export async function openTree(dir: string): Promise<Tree<Node>>
export async function openTree(dir: string, options: { draft: true }): Promise<Draft>
export async function openTree(dir: string, options: { served: true }): Promise<Tree<DraftNode>>
export async function openTree(dir: string, options?: { draft?: true; served?: true }): Promise<Tree<DraftNode> | Draft> {
  const root = path.resolve(dir)
  const id = path.basename(root)
  const violations: Violation[] = []
  if (options?.draft) {
    const raw = await readTree(root, id, violations, 'draft.json', await readText(path.join(root, 'draft.json')))
    if (raw) violations.push(...validateTree(raw, 'draft'))
    const blocking = violations.filter((violation) => !violation.advisory)
    if (!raw || blocking.length > 0) throw new TreeInvalid(id, blocking)
    return draftOf(raw, root, violations)
  }

  const raw = await readTree(root, id, violations, 'tree.json', await readText(path.join(root, 'tree.json')))
  if (raw) violations.push(...validateTree(raw, options?.served ? 'draft' : 'published'))
  const stopping = options?.served ? violations.filter((violation) => !violation.advisory) : violations
  if (!raw || stopping.length > 0) throw new TreeInvalid(id, stopping)

  const manifest = servedManifest(toManifest(raw.tree))
  const optionTargets = collectOptionTargets(raw.tree.nodes as Mapping[])
  const nodes = new Map<NodeId, DraftNode>()
  for (const rawNode of raw.tree.nodes as Mapping[]) {
    const built = toNode(rawNode, manifest.languages, optionTargets.has(rawNode.id as string))
    nodes.set(built.id, built)
  }
  const themeReferences = referencedThemeFiles(manifest.theme)
  const imageReferences = referencedImageFiles(manifest, nodes.values())

  const tree: Tree<DraftNode> = {
    id: id as TreeId,
    manifest,
    lastModified: await lastModified(path.join(root, 'tree.json')),
    filePath: path.join(root, 'tree.json'),
    getNode: async (nodeId) => (isId(nodeId) ? (nodes.get(nodeId as NodeId) ?? null) : null),
    getTitle: (nodeId) => (isId(nodeId) ? (nodes.get(nodeId as NodeId)?.title ?? null) : null),
    getNodeKind: (nodeId) => (isId(nodeId) ? (nodes.get(nodeId as NodeId)?.kind ?? null) : null),
    nodeIds: () => [...nodes.keys()],
    imagePath: (file) =>
      isImageFile(file) && imageReferences.has(file) && raw.images.has(file) ? path.join(root, 'images', file) : null,
    themePath: (file) =>
      isThemeFile(file) && themeReferences.has(file) && raw.themeFiles.has(file) ? path.join(root, 'theme', file) : null,
  }
  NODE_INDEX.set(tree, nodes)
  return tree
}

export async function violationsOf(dir: string, text: string, mode: Mode): Promise<Violation[]> {
  const root = path.resolve(dir)
  const violations: Violation[] = []
  const raw = await readTree(root, path.basename(root), violations, mode === 'draft' ? 'draft.json' : 'tree.json', text)
  if (raw) violations.push(...validateTree(raw, mode))
  return violations
}

export function draftOf(raw: RawTree, root: string, advisory: Violation[]): Draft {
  const manifest = toManifest(raw.tree)
  const optionTargets = collectOptionTargets(raw.tree.nodes as Mapping[])
  const nodes = new Map<NodeId, DraftNode>()
  const referrers = new Map<NodeId, Set<NodeId>>()
  for (const rawNode of raw.tree.nodes as Mapping[]) {
    const drafted = toDraftNode(rawNode, optionTargets.has(rawNode.id as string))
    nodes.set(drafted.id, drafted)
    const localTargets: NodeId[] = []
    if (drafted.kind === 'step') {
      for (const relation of drafted.relations) {
        if (relation.target.kind === 'local') localTargets.push(relation.target.nodeId)
      }
    }
    for (const option of drafted.options) localTargets.push(option.target)
    for (const target of localTargets) {
      let set = referrers.get(target)
      if (!set) {
        set = new Set()
        referrers.set(target, set)
      }
      set.add(drafted.id)
    }
  }
  const themeReferences = referencedThemeFiles(manifest.theme)
  const draft: Draft = {
    id: raw.id as TreeId,
    manifest,
    advisory,
    filePath: path.join(root, 'draft.json'),
    getNode: async (nodeId) => (isId(nodeId) ? (nodes.get(nodeId as NodeId) ?? null) : null),
    getTitle: (nodeId) => (isId(nodeId) ? (nodes.get(nodeId as NodeId)?.title ?? null) : null),
    getNodeKind: (nodeId) => (isId(nodeId) ? (nodes.get(nodeId as NodeId)?.kind ?? null) : null),
    nodeIds: () => [...nodes.keys()],
    referrers: (nodeId) => (isId(nodeId) ? [...(referrers.get(nodeId as NodeId) ?? [])] : []),
    imagePath: (file) => (isImageFile(file) && raw.images.has(file) ? path.join(root, 'images', file) : null),
    themePath: (file) =>
      isThemeFile(file) && themeReferences.has(file) && raw.themeFiles.has(file) ? path.join(root, 'theme', file) : null,
  }
  NODE_INDEX.set(draft, nodes)
  return draft
}

/**
 * Projects a loaded `Tree` or `Draft` into the lightweight `GraphTopology` payload
 * (docs/specs/application.md 5.3), resolving external cross-tree portals live without
 * including descriptions, sources, explainers, image blobs, or explanation side-bubbles.
 */
export function projectGraphTopology(
  source: Tree<DraftNode> | Draft,
  resolveExternal: (ref: { treeId: TreeId; nodeId: NodeId }) => CrossTreeResolution,
): GraphTopology {
  const index = NODE_INDEX.get(source)
  if (!index) throw new Error(`Cannot project topology for unregistered Tree "${source.id}"`)

  const nodes: GraphTopologyNode[] = []
  const edges: GraphTopologyEdge[] = []

  for (const node of index.values()) {
    if (node.kind === 'explanation') continue
    const options: GraphTopologyOption[] = node.options.map((option, optIndex) => {
      const targetMainImage = index.get(option.target)?.images[0]?.file
      return {
        index: optIndex,
        target: option.target,
        title: option.title,
        ...(targetMainImage ? { mainImageFile: targetMainImage } : {}),
      }
    })
    const mainImage = node.images[0]
    nodes.push({
      id: node.id,
      kind: node.kind,
      title: node.title,
      ...(node.position ? { position: node.position } : {}),
      ...(node.kind === 'terminal' ? { terminalLabel: node.terminal.label } : {}),
      optionCount: options.length,
      options,
      hasMainImage: mainImage !== undefined,
      ...(mainImage
        ? {
            mainImageFile: mainImage.file,
            mainImageDescription: mainImage.description,
          }
        : {}),
    })

    if (node.kind !== 'step') continue
    node.relations.forEach((relation, idx) => {
      if (relation.target.kind === 'local') {
        edges.push({
          id: `${node.id}:${idx}`,
          source: node.id,
          index: idx,
          label: relation.label,
          target: { kind: 'local', nodeId: relation.target.nodeId },
        })
        return
      }
      const resolved = resolveExternal({ treeId: relation.target.treeId, nodeId: relation.target.nodeId })
      edges.push({
        id: `${node.id}:${idx}`,
        source: node.id,
        index: idx,
        label: relation.label,
        target:
          resolved.status === 'available'
            ? {
                kind: 'external',
                treeId: resolved.treeId,
                nodeId: resolved.nodeId,
                ref: relation.target.ref,
                status: 'available',
                treeTitle: resolved.treeTitle,
                nodeTitle: resolved.nodeTitle,
                languages: resolved.languages,
                defaultLanguage: resolved.defaultLanguage,
                themeColours: resolved.themeColours,
              }
            : {
                kind: 'external',
                treeId: relation.target.treeId,
                nodeId: relation.target.nodeId,
                ref: relation.target.ref,
                status: 'unavailable',
              },
      })
    })
  }

  return {
    format: 'elsa-graph-topology/1',
    treeId: source.id,
    languages: source.manifest.languages,
    defaultLanguage: source.manifest.defaultLanguage,
    root: source.manifest.root,
    hasStartPage: source.manifest.startPage !== undefined,
    title: source.manifest.title,
    ...(source.manifest.theme?.bubbleShape ? { bubbleShape: source.manifest.theme.bubbleShape } : {}),
    nodes,
    edges,
  }
}

export async function projectNodeDetail(
  source: Readable<DraftNode>,
  nodeId: string,
  resolveExternal: (ref: { treeId: TreeId; nodeId: NodeId }) => CrossTreeResolution,
  options: { allowExplanation?: boolean } = {},
): Promise<NodeDetailPayload | null> {
  const node = await source.getNode(nodeId)
  if (!node) return null
  if (!options.allowExplanation && node.kind === 'explanation') return null

  const asides: Record<NodeId, ExplanationNode> = {}
  for (const option of node.options) {
    if (option.target in asides) continue
    const aside = await source.getNode(option.target)
    if (aside && aside.kind === 'explanation') {
      asides[aside.id] = aside
    }
  }

  const externalTargets: Record<string, CrossTreeResolution> = {}
  if (node.kind === 'step') {
    for (const relation of node.relations) {
      if (relation.target.kind !== 'external') continue
      const key = relation.target.ref
      if (key in externalTargets) continue
      externalTargets[key] = resolveExternal({
        treeId: relation.target.treeId,
        nodeId: relation.target.nodeId,
      })
    }
  }

  return {
    format: 'elsa-graph-node/1',
    treeId: source.id,
    node,
    asides,
    externalTargets,
  }
}

export type TreeText = { value: unknown; problem: null } | { value: null; problem: string }

export function readTreeText(text: string): TreeText {
  if (text.startsWith('\uFEFF')) {
    return { value: null, problem: 'tree.json begins with a byte-order mark; write it as UTF-8 without one' }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    return { value: null, problem: (error as SyntaxError).message }
  }
  const duplicate = duplicateKey(text)
  if (duplicate) {
    const { key, line, column } = duplicate
    return { value: null, problem: `the key "${key}" appears twice in one object, at line ${line} column ${column}` }
  }
  return { value: parsed, problem: null }
}

async function readTree(
  root: string,
  id: string,
  violations: Violation[],
  name: 'tree.json' | 'draft.json',
  text: string | null,
): Promise<RawTree | null> {
  const fail = (where: string, rule: string, message: string): void => {
    violations.push({ file: where, keyPath: '', rule, message })
  }
  if (!isId(id)) fail('', 'V-DIR', `folder name "${id}" is not an id: lowercase letters, digits and single hyphens`)
  if (text === null) fail(name, 'V-DIR', `${name} is missing`)
  if (await isFile(path.join(root, 'images'))) fail('images', 'V-DIR', 'images must be a folder, not a file')
  if (await isFile(path.join(root, 'theme'))) fail('theme', 'V-DIR', 'theme must be a folder, not a file')
  if (violations.length > 0) return null

  const tree = parseTree(text!, violations)
  if (!tree) return null
  return {
    id,
    tree,
    images: new Set(await listFiles(path.join(root, 'images'))),
    themeFiles: new Set(await listFiles(path.join(root, 'theme'))),
  }
}

function parseTree(text: string, violations: Violation[]): Mapping | null {
  const fail = (message: string): null => {
    violations.push({ file: 'tree.json', keyPath: '', rule: 'V-JSON', message })
    return null
  }
  const { value, problem } = readTreeText(text)
  if (problem !== null) return fail(problem)
  if (!isMapping(value)) return fail('the whole file must be one JSON object, not an array or a bare value')
  return value
}

function duplicateKey(text: string): { key: string; line: number; column: number } | null {
  const open: Array<Set<string> | null> = []
  let name: string | null = null
  let at = 0
  for (let i = 0; i < text.length; i += 1) {
    const character = text[i]
    if (character === '"') {
      const start = i
      for (i += 1; text[i] !== '"'; i += 1) if (text[i] === '\\') i += 1
      name = JSON.parse(`"${text.slice(start + 1, i)}"`) as string
      at = start
    } else if (character === '{' || character === '[') {
      open.push(character === '{' ? new Set() : null)
      name = null
    } else if (character === '}' || character === ']') {
      open.pop()
      name = null
    } else if (character === ':') {
      const keys = open[open.length - 1]
      if (keys && name !== null) {
        if (keys.has(name)) return { key: name, ...lineColumn(text, at) }
        keys.add(name)
      }
      name = null
    }
  }
  return null
}

function lineColumn(text: string, offset: number): { line: number; column: number } {
  const before = text.slice(0, offset)
  const lineStart = before.lastIndexOf('\n') + 1
  return { line: before.split('\n').length, column: offset - lineStart + 1 }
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
    const entries = await readdir(dir, { withFileTypes: true })
    return entries.filter((entry) => entry.isFile()).map((entry) => entry.name)
  } catch {
    return []
  }
}

async function lastModified(file: string): Promise<Date | null> {
  try {
    return (await stat(file)).mtime
  } catch {
    return null
  }
}

async function isFile(file: string): Promise<boolean> {
  try {
    return (await stat(file)).isFile()
  } catch {
    return false
  }
}

function collectOptionTargets(nodes: Mapping[]): Set<string> {
  const targets = new Set<string>()
  for (const node of nodes) {
    for (const option of (node.options as Mapping[] | undefined) ?? []) {
      if (typeof option.target === 'string') targets.add(option.target)
    }
  }
  return targets
}

function referencedThemeFiles(theme: Theme | undefined): Set<string> {
  const files = new Set<string>()
  if (!theme) return files
  for (const file of [theme.logo?.light, theme.logo?.dark, theme.logo?.icon, theme['background-image']?.file]) {
    if (file) files.add(file)
  }
  for (const family of theme.fonts ?? []) {
    for (const face of family.files) files.add(face.file)
  }
  return files
}

function referencedImageFiles(manifest: Manifest, nodes: Iterable<DraftNode>): Set<string> {
  const files = new Set<string>()
  if (manifest.startPage?.image?.file) files.add(manifest.startPage.image.file)
  for (const node of nodes) {
    for (const image of node.images) files.add(image.file)
  }
  return files
}

function toStartPage(raw: Mapping | undefined): StartPage | undefined {
  if (!raw) return undefined
  const image = raw.image as StartPage['image'] | undefined
  return {
    title: (raw.title as LocalisedText | undefined) ?? {},
    description: (raw.description as LocalisedText | undefined) ?? {},
    ...(raw.buttonLabel !== undefined ? { buttonLabel: raw.buttonLabel as LocalisedText } : {}),
    ...(image !== undefined ? { image } : {}),
    explainers: (raw.explainers as Explainer[] | undefined) ?? [],
  }
}

function toManifest(raw: Mapping): Manifest {
  const languages = raw.languages as LanguageTag[]
  const startPage = toStartPage(raw.startPage as Mapping | undefined)
  return {
    format: 'elsa-graph/1',
    languages,
    defaultLanguage: languages[0]!,
    root: raw.root as NodeId,
    ...(startPage ? { startPage } : {}),
    title: raw.title as LocalisedText,
    ...(raw.description !== undefined ? { description: raw.description as LocalisedText } : {}),
    ...(raw.tags !== undefined ? { tags: raw.tags as LocalisedText[] } : {}),
    metadata: raw.metadata as Manifest['metadata'],
    ...(raw.theme !== undefined ? { theme: raw.theme as Theme } : {}),
  }
}

function whole(text: LocalisedText | undefined, languages: readonly LanguageTag[]): LocalisedText {
  return Object.fromEntries(languages.map((language) => [language, text?.[language] ?? '']))
}

function servedManifest(manifest: Manifest): Manifest {
  const { languages, theme, startPage } = manifest
  return {
    ...manifest,
    title: whole(manifest.title, languages),
    ...(manifest.description ? { description: whole(manifest.description, languages) } : {}),
    ...(manifest.tags ? { tags: manifest.tags.map((tag) => whole(tag, languages)) } : {}),
    ...(startPage
      ? {
          startPage: {
            ...startPage,
            title: whole(startPage.title, languages),
            description: whole(startPage.description, languages),
            ...(startPage.buttonLabel ? { buttonLabel: whole(startPage.buttonLabel, languages) } : {}),
            ...(startPage.image ? { image: { ...startPage.image, description: whole(startPage.image.description, languages) } } : {}),
            explainers: startPage.explainers.map((explainer) => ({
              ...explainer,
              term: whole(explainer.term, languages),
              text: whole(explainer.text, languages),
            })),
          },
        }
      : {}),
    ...(theme?.logo ? { theme: { ...theme, logo: { ...theme.logo, alt: whole(theme.logo.alt, languages) } } } : {}),
  }
}

function parseRelations(raw: Mapping[], mapLabel: (label: LocalisedText) => LocalisedText): [Relation, ...Relation[]] {
  const parsed = raw.map((entry) => {
    const target = parseRelationTarget(entry.target)
    if (!target) throw new Error(`Invalid relation target: "${String(entry.target)}"`)
    return { label: mapLabel(entry.label as LocalisedText), target }
  })
  return parsed as [Relation, ...Relation[]]
}

function toDraftNode(raw: Mapping, targetedByOption: boolean): DraftNode {
  const common = {
    id: raw.id as NodeId,
    title: (raw.title as LocalisedText | undefined) ?? {},
    description: (raw.description as LocalisedText | undefined) ?? {},
    metadata: raw.metadata as Node['metadata'],
    ...(raw.position !== undefined ? { position: raw.position as CanvasPosition } : {}),
    sources: (raw.sources as Source[] | undefined) ?? [],
    images: (raw.images as Image[] | undefined) ?? [],
    options: (raw.options as Option[] | undefined) ?? [],
    explainers: (raw.explainers as Explainer[] | undefined) ?? [],
  }
  switch (nodeKind(raw, targetedByOption)) {
    case 'step':
      return { ...common, kind: 'step', relations: parseRelations(raw.relations as Mapping[], (label) => label) }
    case 'terminal':
      return { ...common, kind: 'terminal', options: [], terminal: raw.terminal as { label: LocalisedText } }
    case 'explanation':
      return { ...common, kind: 'explanation' }
    case 'draft-empty':
      return { ...common, kind: 'draft-empty', relations: [] }
  }
}

function toNode(raw: Mapping, languages: readonly LanguageTag[], targetedByOption: boolean): DraftNode {
  const text = (value: unknown): LocalisedText => whole(value as LocalisedText | undefined, languages)
  const common = {
    id: raw.id as NodeId,
    title: text(raw.title),
    description: text(raw.description),
    metadata: raw.metadata as Node['metadata'],
    ...(raw.position !== undefined ? { position: raw.position as CanvasPosition } : {}),
    sources: ((raw.sources as Source[] | undefined) ?? []).map((source) => ({ ...source, label: text(source.label) })),
    images: ((raw.images as Image[] | undefined) ?? []).map((image) => ({ ...image, description: text(image.description) })),
    options: ((raw.options as Option[] | undefined) ?? []).map((option) => ({ ...option, title: text(option.title) })),
    explainers: ((raw.explainers as Explainer[] | undefined) ?? []).map((explainer) => ({
      ...explainer,
      term: text(explainer.term),
      text: text(explainer.text),
    })),
  }
  switch (nodeKind(raw, targetedByOption)) {
    case 'step':
      return { ...common, kind: 'step', relations: parseRelations(raw.relations as Mapping[], text) }
    case 'terminal':
      return { ...common, kind: 'terminal', options: [], terminal: { label: text((raw.terminal as { label: LocalisedText }).label) } }
    case 'explanation':
      return { ...common, kind: 'explanation' }
    case 'draft-empty':
      return { ...common, kind: 'draft-empty', relations: [] }
  }
}
