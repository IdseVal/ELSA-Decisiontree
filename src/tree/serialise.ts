/**
 * Canonical `elsa-graph/1` JSON byte-form writer (docs/specs/tree-format.md 3.7).
 */

const ORDER = {
  tree: ['$schema', 'format', 'languages', 'root', 'startPage', 'title', 'description', 'tags', 'metadata', 'theme', 'nodes'],
  startPage: ['title', 'description', 'buttonLabel', 'image', 'explainers'],
  startPageImage: ['file', 'description', 'credit'],
  theme: ['logo', 'fonts', 'colours', 'background-image', 'bubbleShape'],
  logo: ['light', 'dark', 'icon', 'alt', 'url'],
  fontFamily: ['family', 'role', 'files', 'licence'],
  fontFile: ['file', 'weight', 'style'],
  colours: ['background', 'surface', 'text', 'text-muted', 'accent', 'accent-secondary', 'danger'],
  backgroundImage: ['file', 'opacity'],
  bubbleShape: ['seed', 'style'],
  node: ['id', 'title', 'description', 'metadata', 'position', 'sources', 'images', 'relations', 'options', 'explainers', 'terminal'],
  position: ['x', 'y'],
  source: ['id', 'kind', 'label', 'url'],
  image: ['file', 'description', 'credit', 'source'],
  relation: ['label', 'target'],
  option: ['title', 'target'],
  explainer: ['id', 'term', 'text'],
  terminal: ['label'],
} as const satisfies Record<string, readonly string[]>

export type ObjectName = keyof typeof ORDER

export const VALUE: Record<string, 'text' | 'texts' | 'metadata' | 'position' | ObjectName | { each: ObjectName }> = {
  title: 'text',
  description: 'text',
  buttonLabel: 'text',
  label: 'text',
  alt: 'text',
  term: 'text',
  text: 'text',
  tags: 'texts',
  metadata: 'metadata',
  startPage: 'startPage',
  image: 'startPageImage',
  theme: 'theme',
  logo: 'logo',
  colours: 'colours',
  'background-image': 'backgroundImage',
  bubbleShape: 'bubbleShape',
  position: 'position',
  relations: { each: 'relation' },
  terminal: 'terminal',
  nodes: { each: 'node' },
  sources: { each: 'source' },
  images: { each: 'image' },
  options: { each: 'option' },
  explainers: { each: 'explainer' },
  fonts: { each: 'fontFamily' },
  files: { each: 'fontFile' },
}

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json }

export function bytes(tree: Record<string, Json>): string {
  return `${JSON.stringify(tree, null, 2)}\n`
}

export function treeBytes(tree: Record<string, unknown>): string {
  const languages = Array.isArray(tree.languages) ? (tree.languages as string[]) : []
  return bytes(canonical(tree, 'tree', languages))
}

export function canonical(value: Record<string, unknown>, name: ObjectName, languages: string[]): Record<string, Json> {
  const out: Record<string, Json> = {}
  const keys = ORDER[name] as readonly string[]
  const own = Object.keys(value)
  for (const key of [...keys.filter((k) => own.includes(k)), ...own.filter((k) => !keys.includes(k))]) {
    out[key] = canonicalValue(key, value[key], languages)
  }
  return out
}

function canonicalValue(key: string, value: unknown, languages: string[]): Json {
  const kind = VALUE[key]
  if (kind === undefined || value === null || typeof value !== 'object') return value as Json
  if (kind === 'text') return localised(value as Record<string, unknown>, languages)
  if (kind === 'texts') return (value as Array<Record<string, unknown>>).map((text) => localised(text, languages))
  if (kind === 'metadata') return metadata(value as Record<string, unknown>)
  if (kind === 'position') return canonicalPosition(value as Record<string, unknown>)
  if (typeof kind === 'object') {
    return (value as Array<Record<string, unknown>>).map((entry) => canonical(entry, kind.each, languages))
  }
  return canonical(value as Record<string, unknown>, kind, languages)
}

function roundCoord(value: unknown): Json {
  if (typeof value !== 'number' || !Number.isFinite(value)) return value as Json
  const rounded = Math.round(value * 100) / 100
  return rounded === 0 ? 0 : rounded
}

function canonicalPosition(value: Record<string, unknown>): Record<string, Json> {
  const out: Record<string, Json> = {}
  const keys = ORDER.position as readonly string[]
  const own = Object.keys(value)
  for (const key of [...keys.filter((k) => own.includes(k)), ...own.filter((k) => !keys.includes(k))]) {
    out[key] = key === 'x' || key === 'y' ? roundCoord(value[key]) : (value[key] as Json)
  }
  return out
}

function localised(value: Record<string, unknown>, languages: string[]): Record<string, Json> {
  const own = Object.keys(value)
  const order = [...languages.filter((lang) => own.includes(lang)), ...own.filter((lang) => !languages.includes(lang))]
  return Object.fromEntries(order.map((lang) => [lang, value[lang] as Json]))
}

function metadata(value: Record<string, unknown>): Record<string, Json> {
  const keys = Object.keys(value)
  const order = keys.includes('version') ? ['version', ...keys.filter((key) => key !== 'version')] : keys
  return Object.fromEntries(order.map((key) => [key, value[key] as Json]))
}
