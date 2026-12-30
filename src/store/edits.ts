/**
 * Pure field and structural write reducers for `elsa-graph/1` drafts
 * (docs/specs/application.md 13.2).
 */
import { randomBytes } from 'node:crypto'
import { isLanguageTag } from '../tree/grammar.ts'
import type { FontFamily } from '../tree/types.ts'
import { isId, MAX, type Mapping } from '../tree/validate.ts'
import { malformed, StoreError } from './errors.ts'

export interface Field {
  path: string
  value: unknown
}

export interface Operation {
  op: string
  [argument: string]: unknown
}

const MANIFEST_STRING_FIELDS: RegExp[] = [
  /^(title|description)\.([^.[\]]+)$/,
  /^(root)$/,
  /^(startPage)\.(title|description|buttonLabel)\.([^.[\]]+)$/,
  /^(startPage)\.(image)\.(description)\.([^.[\]]+)$/,
  /^(startPage)\.(image)\.(credit)$/,
  /^(startPage)\.(explainers)\[(\d+)\]\.(term|text)\.([^.[\]]+)$/,
]

const THEME_PART = /^theme\.(logo|fonts|colours|background-image|bubbleShape)$/

const NODE_FIELDS: RegExp[] = [
  /^(title|description)\.([^.[\]]+)$/,
  /^(sources)\[(\d+)\]\.(label)\.([^.[\]]+)$/,
  /^(sources)\[(\d+)\]\.(url|kind)$/,
  /^(images)\[(\d+)\]\.(description)\.([^.[\]]+)$/,
  /^(images)\[(\d+)\]\.(credit|source)$/,
  /^(explainers)\[(\d+)\]\.(term|text)\.([^.[\]]+)$/,
  /^(options)\[(\d+)\]\.(title)\.([^.[\]]+)$/,
  /^(relations)\[(\d+)\]\.(label)\.([^.[\]]+)$/,
  /^(terminal)\.(label)\.([^.[\]]+)$/,
]

const LOCALISED = new Set(['title', 'description', 'buttonLabel', 'label', 'term', 'text'])

export function newDraft(languages: string[], title: Mapping): Mapping {
  return {
    $schema: '/schemas/elsa-graph-1.json',
    format: 'elsa-graph/1',
    languages,
    root: 'start',
    title: localisedInput(title, languages, 'manifest', 'title'),
    metadata: { version: '0' },
    nodes: [{ id: 'start', metadata: { version: '1' } }],
  }
}

export function nodeOf(tree: Mapping, id: string): Mapping {
  const node = (tree.nodes as Mapping[]).find((candidate) => candidate.id === id)
  if (!node) throw new StoreError(404, 'no-node')
  return node
}

export function applyField(tree: Mapping, nodeId: string | null, field: Field): void {
  const where = nodeId ?? 'manifest'
  const { path, value } = field
  if (typeof path !== 'string') throw malformed(where, '', 'V-KEYS', 'a field write names a path')

  if (nodeId === null) {
    const part = THEME_PART.exec(path)?.[1]
    if (part) return setThemePart(tree, part, value)
    if (path === 'tags') return setTags(tree, value)
    if (path === 'startPage.image') return setStartPageImage(tree, value)
    if (path === 'startPage.buttonLabel' && value === null) {
      const startPage = requireStartPage(tree, path)
      delete startPage.buttonLabel
      return
    }
    if (path === 'startPage.explainers') return setStartPageExplainers(tree, value)
  } else if (path === 'position') {
    const node = nodeOf(tree, nodeId)
    if (value === null) delete node.position
    else node.position = value
    return
  }

  if (typeof value !== 'string') throw malformed(where, path, 'schema', 'a field holds a string')
  const segments = nodeId === null ? manifestSegments(path) : nodeSegments(path)
  if (!segments) throw malformed(where, path, 'V-KEYS', `"${path}" is not a field the editor writes`)
  const languages = tree.languages as string[]

  let holder: Mapping = nodeId === null ? tree : nodeOf(tree, nodeId)
  for (let i = 0; i < segments.length - 1; i += 1) {
    const key = segments[i]!
    const next = segments[i + 1]!
    if (typeof next === 'number') {
      const list = holder[key as string]
      if (!Array.isArray(list) || next >= list.length) throw malformed(where, path, 'V-KEYS', `there is no ${key}[${next}]`)
      holder = list[next] as Mapping
      i += 1
      continue
    }
    if (key === 'startPage' && !('startPage' in holder)) {
      throw malformed(where, path, 'V-START-PAGE', 'startPage is not enabled')
    }
    if (key === 'image' && holder === tree.startPage && !('image' in holder)) {
      throw malformed(where, path, 'V-START-PAGE', 'startPage has no cover image')
    }
    if (LOCALISED.has(key as string) && i + 1 === segments.length - 1 && !languages.includes(next)) {
      throw malformed(where, path, 'V-L10N', `"${next}" is not a language the manifest declares`)
    }
    if (key === 'terminal' && !('terminal' in holder)) throw malformed(where, path, 'V-TERMINAL', 'this Node is not a Terminal')
    if (key === 'buttonLabel' && holder === tree.startPage && !(key in holder)) {
      holder[key] = Object.fromEntries(languages.map((lang) => [lang, '']))
    } else {
      holder[key as string] ??= {}
    }
    holder = holder[key as string] as Mapping
  }
  const last = segments[segments.length - 1] as string
  if (last === 'source' && value === '') delete holder.source
  else holder[last] = value
  if (nodeId === null && segments[0] === 'startPage' && segments[1] === 'buttonLabel') {
    const startPage = tree.startPage as Mapping
    const buttonLabel = startPage.buttonLabel as Mapping
    if (Object.values(buttonLabel).every((entry) => typeof entry === 'string' && entry.trim() === '')) {
      delete startPage.buttonLabel
    }
  }
}

function requireStartPage(tree: Mapping, path: string): Mapping {
  const startPage = tree.startPage as Mapping | undefined
  if (!startPage) throw malformed('manifest', path, 'V-START-PAGE', 'startPage is not enabled')
  return startPage
}

function setStartPageImage(tree: Mapping, value: unknown): void {
  const startPage = requireStartPage(tree, 'startPage.image')
  if (value === null) {
    delete startPage.image
    return
  }
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw malformed('manifest', 'startPage.image', 'schema', 'startPage.image must be an object or null')
  }
  const input = value as Mapping
  const languages = tree.languages as string[]
  startPage.image = {
    file: input.file,
    description: localisedInput(input.description ?? {}, languages, 'manifest', 'startPage.image.description'),
    credit: input.credit ?? '',
  }
}

function setStartPageExplainers(tree: Mapping, value: unknown): void {
  const startPage = requireStartPage(tree, 'startPage.explainers')
  if (value === null) {
    delete startPage.explainers
    return
  }
  if (!Array.isArray(value)) {
    throw malformed('manifest', 'startPage.explainers', 'schema', 'startPage.explainers must be a list')
  }
  if (value.length === 0) {
    delete startPage.explainers
    return
  }
  const languages = tree.languages as string[]
  startPage.explainers = value.map((entry, idx) => {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      throw malformed('manifest', `startPage.explainers[${idx}]`, 'schema', 'an explainer must be an object')
    }
    const item = entry as Mapping
    return {
      id: item.id,
      term: localisedInput(item.term ?? {}, languages, 'manifest', `startPage.explainers[${idx}].term`),
      text: localisedInput(item.text ?? {}, languages, 'manifest', `startPage.explainers[${idx}].text`),
    }
  })
}

function setThemePart(tree: Mapping, part: string, value: unknown): void {
  const theme = { ...((tree.theme as Mapping | undefined) ?? {}) }
  if (value === null) delete theme[part]
  else theme[part] = value
  if (Object.keys(theme).length > 0) tree.theme = theme
  else delete tree.theme
}

function setTags(tree: Mapping, value: unknown): void {
  if (value !== null && !Array.isArray(value)) throw malformed('manifest', 'tags', 'schema', 'tags are a list of localised texts')
  const languages = tree.languages as string[]
  const tags = (value ?? []).map((tag, i) => localisedInput(tag, languages, 'manifest', `tags[${i}]`))
  if (tags.length > 0) tree.tags = tags
  else delete tree.tags
}

export function setFontFamily(tree: Mapping, family: FontFamily): void {
  const theme = { ...((tree.theme as Mapping | undefined) ?? {}) }
  const others = ((theme.fonts as Mapping[] | undefined) ?? []).filter((entry) => entry.role !== family.role)
  theme.fonts = family.role === 'body' ? [family, ...others] : [...others, family]
  tree.theme = theme
}

function manifestSegments(path: string): Array<string | number> | null {
  for (const pattern of MANIFEST_STRING_FIELDS) {
    const match = pattern.exec(path)
    if (match) return match.slice(1).map((segment) => (/^\d+$/.test(segment) ? Number(segment) : segment))
  }
  return null
}

function nodeSegments(path: string): Array<string | number> | null {
  for (const pattern of NODE_FIELDS) {
    const match = pattern.exec(path)
    if (match) return match.slice(1).map((segment) => (/^\d+$/.test(segment) ? Number(segment) : segment))
  }
  return null
}

export function applyOperation(tree: Mapping, nodeId: string, operation: Operation, newId: () => string): string[] {
  const node = nodeOf(tree, nodeId)
  const languages = tree.languages as string[]
  const fail = (keyPath: string, message: string): StoreError => malformed(nodeId, keyPath, 'V-KEYS', message)

  switch (operation.op) {
    case 'add-source': {
      const source: Mapping = {}
      if (operation.id !== undefined) source.id = operation.id
      source.kind = operation.kind
      source.label = localisedInput(operation.label, languages, nodeId, 'sources')
      source.url = operation.url
      append(node, 'sources', source)
      return []
    }
    case 'remove-source': {
      const [removed] = removeAt(node, 'sources', index(node, 'sources', operation.index, fail))
      for (const image of (node.images as Mapping[] | undefined) ?? []) {
        if (removed?.id !== undefined && image.source === removed.id) delete image.source
      }
      return []
    }
    case 'add-image':
    case 'attach-image': {
      const image: Mapping = {
        file: operation.file,
        description: localisedInput(operation.description ?? {}, languages, nodeId, 'images'),
        credit: operation.credit ?? '',
      }
      append(node, 'images', image)
      return []
    }
    case 'remove-image':
      removeAt(node, 'images', index(node, 'images', operation.index, fail))
      return []
    case 'move-image':
    case 'reorder-images': {
      const images = node.images as Mapping[]
      const from = index(node, 'images', operation.from ?? operation.index, fail)
      const to = index(node, 'images', operation.to, fail)
      images.splice(to, 0, images.splice(from, 1)[0]!)
      return []
    }
    case 'add-explainer':
      append(node, 'explainers', {
        id: operation.id,
        term: localisedInput(operation.term ?? {}, languages, nodeId, 'explainers'),
        text: localisedInput(operation.text ?? {}, languages, nodeId, 'explainers'),
      })
      return []
    case 'remove-explainer': {
      const explainers = (node.explainers as Mapping[] | undefined) ?? []
      const at = explainers.findIndex((explainer) => explainer.id === operation.id)
      if (at < 0) throw fail('explainers', `no explainer "${String(operation.id)}" on this Node`)
      removeAt(node, 'explainers', at)
      return []
    }
    case 'add-option': {
      roomForOption(node, nodeId)
      const title = localisedInput(operation.title ?? {}, languages, nodeId, 'options')
      if (operation.target !== undefined) {
        append(node, 'options', { title, target: operation.target })
        return []
      }
      const aside = createEmptyNode(tree, newId())
      append(node, 'options', { title, target: aside.id })
      return [aside.id as string]
    }
    case 'remove-option': {
      const options = (node.options as Mapping[] | undefined) ?? []
      const at = options.findIndex((option) => option.target === operation.target)
      if (at < 0) throw fail('options', `no Option to "${String(operation.target)}" on this Node`)
      removeAt(node, 'options', at)
      return []
    }
    case 'add-relation': {
      const label = localisedInput(operation.label ?? {}, languages, nodeId, 'relations.label')
      append(node, 'relations', { label, target: operation.target })
      return []
    }
    case 'repoint-relation': {
      const relations = node.relations as Mapping[] | undefined
      const at = index(node, 'relations', operation.index, fail)
      relations![at]!.target = operation.target
      return []
    }
    case 'reorder-relations': {
      const relations = node.relations as Mapping[]
      const from = index(node, 'relations', operation.index ?? operation.from, fail)
      const to = index(node, 'relations', operation.to, fail)
      relations.splice(to, 0, relations.splice(from, 1)[0]!)
      return []
    }
    case 'remove-relation':
      removeAt(node, 'relations', index(node, 'relations', operation.index, fail))
      return []
    case 'set-terminal':
      node.terminal = { label: localisedInput(operation.label, languages, nodeId, 'terminal.label') }
      return []
    case 'remove-terminal':
    case 'clear-terminal':
      if (!('terminal' in node)) throw fail('terminal', 'this Node is not a Terminal')
      delete node.terminal
      return []
    default:
      throw fail('', `"${String(operation.op)}" is not an operation of the editor's interface`)
  }
}

export function applyManifestOperation(tree: Mapping, operation: Operation): string[] {
  const languages = tree.languages as string[]

  switch (operation.op) {
    case 'enable-start-page': {
      const startPage: Mapping = {
        title: localisedInput(operation.title ?? (tree.title as Mapping | undefined) ?? {}, languages, 'manifest', 'startPage.title'),
        description: localisedInput(
          operation.description ?? (tree.description as Mapping | undefined) ?? {},
          languages,
          'manifest',
          'startPage.description',
        ),
      }
      if (operation.buttonLabel !== undefined) {
        startPage.buttonLabel = localisedInput(operation.buttonLabel, languages, 'manifest', 'startPage.buttonLabel')
      }
      tree.startPage = startPage
      return []
    }
    case 'disable-start-page': {
      delete tree.startPage
      return []
    }
    case 'add-start-page-explainer': {
      const startPage = requireStartPage(tree, 'startPage.explainers')
      append(startPage, 'explainers', {
        id: operation.id,
        term: localisedInput(operation.term ?? {}, languages, 'manifest', 'startPage.explainers'),
        text: localisedInput(operation.text ?? {}, languages, 'manifest', 'startPage.explainers'),
      })
      return []
    }
    case 'remove-start-page-explainer': {
      const startPage = requireStartPage(tree, 'startPage.explainers')
      const explainers = (startPage.explainers as Mapping[] | undefined) ?? []
      const at = explainers.findIndex((explainer) => explainer.id === operation.id)
      if (at < 0) throw malformed('manifest', 'startPage.explainers', 'V-KEYS', `no explainer "${String(operation.id)}" on startPage`)
      removeAt(startPage, 'explainers', at)
      return []
    }
    case 'add-language':
    case 'remove-language':
    case 'set-default-language':
    case 'default-language':
      return applyLanguageOperation(tree, operation)
    default:
      throw malformed('manifest', '', 'V-KEYS', `"${String(operation.op)}" is not an operation on the manifest`)
  }
}

const LANGUAGE_OPERATIONS = new Set(['add-language', 'remove-language', 'set-default-language', 'default-language'])

export function applyLanguageOperation(tree: Mapping, operation: Operation): string[] {
  const languages = tree.languages as string[]
  const { tag } = operation
  const fail = (message: string): StoreError => malformed('manifest', 'languages', 'V-LANG', message)
  if (!LANGUAGE_OPERATIONS.has(operation.op)) {
    throw malformed('manifest', '', 'V-KEYS', `"${String(operation.op)}" is not an operation on the manifest`)
  }
  if (!isLanguageTag(tag)) throw fail('a language is a lowercase BCP 47 tag such as "en" or "pt-br" (tree-format.md 3.3)')
  switch (operation.op) {
    case 'add-language':
      if (languages.includes(tag)) throw fail(`"${tag}" is declared already`)
      tree.languages = [...languages, tag]
      return eachText(tree, (text) => {
        text[tag] = ''
        return true
      })
    case 'remove-language': {
      if (!languages.includes(tag)) throw fail(`"${tag}" is not a language the manifest declares`)
      if (languages[0] === tag) throw new StoreError(409, 'default-language')
      const rest = languages.filter((other) => other !== tag)
      tree.languages = rest
      return eachText(tree, (text) => {
        if (!(tag in text)) return false
        delete text[tag]
        if (Object.keys(text).length === 0) for (const other of rest) text[other] = ''
        return true
      })
    }
    default:
      if (!languages.includes(tag)) throw fail(`"${tag}" is not a language the manifest declares`)
      tree.languages = [tag, ...languages.filter((other) => other !== tag)]
      return []
  }
}

export function eachText(tree: Mapping, visit: (text: Mapping) => boolean): string[] {
  const logo = (tree.theme as Mapping | undefined)?.logo as Mapping | undefined
  const tags = (tree.tags as Mapping[] | undefined) ?? []
  const startPage = tree.startPage as Mapping | undefined
  const startPageExplainers = (startPage?.explainers as Mapping[] | undefined) ?? []
  const startPageImage = startPage?.image as Mapping | undefined
  const manifestTexts = [
    tree.title,
    tree.description,
    ...tags,
    logo?.alt,
    startPage?.title,
    startPage?.description,
    startPage?.buttonLabel,
    startPageImage?.description,
    ...startPageExplainers.flatMap((explainer) => [explainer.term, explainer.text]),
  ]
  for (const text of manifestTexts) if (text) visit(text as Mapping)

  const changed: string[] = []
  for (const node of tree.nodes as Mapping[]) {
    const list = (key: string): Mapping[] => (node[key] as Mapping[] | undefined) ?? []
    const texts = [
      node.title,
      node.description,
      ...list('sources').map((source) => source.label),
      ...list('images').map((image) => image.description),
      ...list('options').map((option) => option.title),
      ...list('relations').map((relation) => relation.label),
      ...list('explainers').flatMap((explainer) => [explainer.term, explainer.text]),
      (node.terminal as Mapping | undefined)?.label,
    ]
    let touched = false
    for (const text of texts) if (text && visit(text as Mapping)) touched = true
    if (touched) changed.push(node.id as string)
  }
  return changed
}

export function createNode(
  tree: Mapping,
  from: { node: unknown; link: unknown; label?: unknown },
  title: unknown,
  id: string,
): string {
  if (typeof from.node !== 'string') throw malformed('', 'from.node', 'V-KEYS', 'from names the Node the Link starts at')
  const parent = nodeOf(tree, from.node)
  const languages = tree.languages as string[]
  switch (from.link) {
    case 'end':
      parent.terminal = { label: localisedInput(from.label, languages, from.node, 'terminal.label') }
      return from.node
    case 'relation': {
      const label = localisedInput(from.label ?? {}, languages, from.node, 'relations.label')
      createEmptyNode(tree, id, title === undefined ? undefined : localisedInput(title, languages, id, 'title'))
      append(parent, 'relations', { label, target: id })
      return id
    }
    case 'option': {
      roomForOption(parent, from.node)
      const text = localisedInput(title ?? {}, languages, id, 'title')
      createEmptyNode(tree, id, text)
      append(parent, 'options', { title: structuredClone(text), target: id })
      return id
    }
    default:
      throw malformed(from.node, 'from.link', 'V-KEYS', "link is 'relation', 'option' or 'end'")
  }
}

export function deleteNode(tree: Mapping, id: string): string[] {
  nodeOf(tree, id)
  if (tree.root === id) throw new StoreError(409, 'root')
  tree.nodes = (tree.nodes as Mapping[]).filter((node) => node.id !== id)
  const referrers: string[] = []
  for (const node of tree.nodes as Mapping[]) {
    let lost = false
    for (const key of ['relations', 'options']) {
      const links = node[key] as Mapping[] | undefined
      if (!links?.some((link) => link.target === id)) continue
      const kept = links.filter((link) => link.target !== id)
      if (kept.length > 0) node[key] = kept
      else delete node[key]
      lost = true
    }
    if (lost) referrers.push(node.id as string)
  }
  return referrers
}

export function freshNodeId(tree: Mapping, requested?: unknown): string {
  const taken = new Set((tree.nodes as Mapping[]).map((node) => node.id))
  if (requested !== undefined) {
    if (!isId(requested)) throw malformed('', 'id', 'V-NODE', `"${String(requested)}" is not an id (tree-format.md 3.1)`)
    if (taken.has(requested)) throw new StoreError(409, 'node-id-taken')
    return requested
  }
  const alphabet = 'abcdefghijklmnopqrstuvwxyz234567'
  for (;;) {
    const id = `n-${[...randomBytes(6)].map((byte) => alphabet[byte % 32]).join('')}`
    if (!taken.has(id)) return id
  }
}

function roomForOption(node: Mapping, nodeId: string): void {
  const count = ((node.options as Mapping[] | undefined) ?? []).length
  if (count < MAX.options) return
  throw new StoreError(422, 'blocking', [
    { file: nodeId, keyPath: 'options', rule: 'V-COUNT', message: `${count + 1} entries; at most ${MAX.options}`, advisory: false },
  ])
}

function createEmptyNode(tree: Mapping, id: string, title?: Mapping): Mapping {
  const node: Mapping = { id }
  if (title) node.title = title
  node.metadata = { version: '1' }
  ;(tree.nodes as Mapping[]).push(node)
  return node
}

function localisedInput(value: unknown, languages: string[], where: string, keyPath: string): Mapping {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw malformed(where, keyPath, 'schema', 'a localised text is an object of language tags to strings')
  }
  const given = Object.entries(value as Mapping)
  return Object.fromEntries([...given, ...languages.filter((lang) => !(lang in value)).map((lang) => [lang, ''])])
}

function append(node: Mapping, key: string, entry: Mapping): void {
  node[key] = [...((node[key] as Mapping[] | undefined) ?? []), entry]
}

function removeAt(node: Mapping, key: string, at: number): Mapping[] {
  const list = node[key] as Mapping[]
  const removed = list.splice(at, 1)
  if (list.length === 0) delete node[key]
  return removed
}

function index(node: Mapping, key: string, value: unknown, fail: (keyPath: string, message: string) => StoreError): number {
  const list = node[key] as unknown[] | undefined
  if (typeof value !== 'number' || !Number.isInteger(value) || !list || value < 0 || value >= list.length) {
    throw fail(key, `there is no ${key}[${String(value)}]`)
  }
  return value
}
