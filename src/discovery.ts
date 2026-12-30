import { CHROME_LANGUAGES, chromeLanguage } from './chrome.ts'
import { matchesSearch, searchText } from './search.ts'
import { treeTagKeys, treeTags } from './tags.ts'
import { tagKey } from './tree/grammar.ts'
import type { LocalisedText, Manifest } from './tree/types.ts'

export const DISCOVERY_PARAMS = {
  query: 'q',
  creator: 'creator',
  lab: 'lab',
  contentLang: 'contentLang',
  tag: 'tag',
} as const

export interface FacetOption {
  readonly key: string
  readonly label: string
  readonly imageHref?: string | null
  readonly count: number
}

export interface DiscoveryFacets {
  readonly creators: readonly FacetOption[]
  readonly labs: readonly FacetOption[]
  readonly contentLangs: readonly FacetOption[]
  readonly tags: readonly FacetOption[]
}

export interface DiscoveryQuery {
  readonly q: string
  readonly creators: readonly string[]
  readonly labs: readonly string[]
  readonly contentLangs: readonly string[]
  readonly tags: readonly string[]
}

export interface DiscoveryItem {
  readonly treeId: string
  readonly searchText: string
  readonly creatorKeys: readonly string[]
  readonly labIds: readonly string[]
  readonly contentLangs: readonly string[]
  readonly tagKeys: readonly string[]
}

export interface DiscoveryFacetSource {
  readonly authors: readonly { readonly name: string }[]
  readonly labs: readonly { readonly id: string; readonly name: string; readonly imageHref?: string | null }[]
  readonly languages: readonly string[]
  readonly tags: readonly LocalisedText[] | undefined
  readonly shown: string
}

export interface DiscoveryItemSource {
  readonly treeId: string
  readonly manifest: Pick<Manifest, 'title' | 'description' | 'tags'> & { readonly languages: readonly string[] }
  readonly shown: string
  readonly authors: readonly { readonly name: string }[]
  readonly labs: readonly { readonly id: string; readonly name: string }[]
}

export const EMPTY_DISCOVERY_QUERY: DiscoveryQuery = {
  q: '',
  creators: [],
  labs: [],
  contentLangs: [],
  tags: [],
}

export function creatorKey(name: string): string {
  return name.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase()
}

export function contentLangKey(tag: string): string {
  return tag.trim().toLowerCase()
}

export function buildDiscoveryFacets(trees: readonly DiscoveryFacetSource[], lang: string): DiscoveryFacets {
  const creators = new Map<string, { label: string; count: number }>()
  const labs = new Map<string, { label: string; imageHref: string | null; count: number }>()
  const contentLangs = new Map<string, { label: string; count: number }>()
  const tags = new Map<string, { label: string; count: number }>()

  for (const tree of trees) {
    const seenCreators = new Set<string>()
    for (const author of tree.authors) {
      const label = author.name.trim()
      if (label === '') continue
      const key = creatorKey(label)
      if (seenCreators.has(key)) continue
      seenCreators.add(key)
      const existing = creators.get(key)
      if (existing) existing.count += 1
      else creators.set(key, { label, count: 1 })
    }

    const seenLabs = new Set<string>()
    for (const lab of tree.labs) {
      if (seenLabs.has(lab.id)) continue
      seenLabs.add(lab.id)
      const existing = labs.get(lab.id)
      if (existing) existing.count += 1
      else labs.set(lab.id, { label: lab.name, imageHref: lab.imageHref ?? null, count: 1 })
    }

    const seenLangs = new Set<string>()
    for (const language of tree.languages) {
      const key = contentLangKey(language)
      if (key === '' || seenLangs.has(key)) continue
      seenLangs.add(key)
      const existing = contentLangs.get(key)
      if (existing) existing.count += 1
      else contentLangs.set(key, { label: key.toUpperCase(), count: 1 })
    }

    for (const tag of treeTags(tree.tags, tree.shown)) {
      const existing = tags.get(tag.key)
      if (existing) existing.count += 1
      else tags.set(tag.key, { label: tag.label, count: 1 })
    }
  }

  const byLabel = (a: FacetOption, b: FacetOption) => a.label.localeCompare(b.label, lang, { sensitivity: 'base' })

  return {
    creators: [...creators].map(([key, { label, count }]) => ({ key, label, count })).sort(byLabel),
    labs: [...labs].map(([key, { label, imageHref, count }]) => ({ key, label, imageHref, count })).sort(byLabel),
    contentLangs: [...contentLangs].map(([key, { label, count }]) => ({ key, label, count })).sort(byLabel),
    tags: [...tags].map(([key, { label, count }]) => ({ key, label, count })).sort(byLabel),
  }
}

export function buildDiscoveryItem({ treeId, manifest, shown, authors, labs }: DiscoveryItemSource): DiscoveryItem {
  const authorNames = authors.map((author) => author.name)
  const labNames = labs.map((lab) => lab.name)
  return {
    treeId,
    searchText: searchText(manifest, { authors: authorNames, labs: labNames }),
    creatorKeys: [...new Set(authorNames.map(creatorKey).filter((key) => key !== ''))],
    labIds: [...new Set(labs.map((lab) => lab.id))],
    contentLangs: [...new Set(manifest.languages.map(contentLangKey).filter((key) => key !== ''))],
    tagKeys: [...new Set(treeTagKeys(manifest.tags, shown))],
  }
}

function rawValues(
  raw: Record<string, string | string[] | undefined> | URLSearchParams,
  key: string,
): string[] {
  if (raw instanceof URLSearchParams) return raw.getAll(key)
  const value = raw[key]
  if (value === undefined) return []
  return Array.isArray(value) ? value : [value]
}

function canonicalSelected(
  requested: readonly string[],
  options: readonly FacetOption[],
  normalize: (value: string) => string,
): string[] {
  if (requested.length === 0 || options.length === 0) return []
  const asked = new Set(requested.map(normalize).filter((key) => key !== ''))
  return options.filter((option) => asked.has(option.key)).map((option) => option.key)
}

export function parseDiscoveryQuery(
  rawSearchParams: Record<string, string | string[] | undefined> | URLSearchParams,
  facets: DiscoveryFacets,
): DiscoveryQuery {
  const qValues = rawValues(rawSearchParams, DISCOVERY_PARAMS.query)
  const q = (qValues[0] ?? '').trim()
  return {
    q,
    creators: canonicalSelected(rawValues(rawSearchParams, DISCOVERY_PARAMS.creator), facets.creators, creatorKey),
    labs: canonicalSelected(rawValues(rawSearchParams, DISCOVERY_PARAMS.lab), facets.labs, (v) => v.trim().toLowerCase()),
    contentLangs: canonicalSelected(rawValues(rawSearchParams, DISCOVERY_PARAMS.contentLang), facets.contentLangs, contentLangKey),
    tags: canonicalSelected(rawValues(rawSearchParams, DISCOVERY_PARAMS.tag), facets.tags, tagKey),
  }
}

export function matchesDiscovery(item: DiscoveryItem, query: DiscoveryQuery): boolean {
  if (!matchesSearch(item.searchText, query.q)) return false
  if (query.creators.length > 0 && !item.creatorKeys.some((k) => query.creators.includes(k))) return false
  if (query.labs.length > 0 && !item.labIds.some((id) => query.labs.includes(id))) return false
  if (query.contentLangs.length > 0 && !item.contentLangs.some((l) => query.contentLangs.includes(l))) return false
  if (query.tags.length > 0 && !item.tagKeys.some((k) => query.tags.includes(k))) return false
  return true
}

export function filterDiscoveryItems<T extends DiscoveryItem>(items: readonly T[], query: DiscoveryQuery): T[] {
  return items.filter((item) => matchesDiscovery(item, query))
}

export function hasActiveFilters(query: DiscoveryQuery): boolean {
  return (
    query.q.trim() !== '' ||
    query.creators.length > 0 ||
    query.labs.length > 0 ||
    query.contentLangs.length > 0 ||
    query.tags.length > 0
  )
}

export function serializeDiscoveryQuery(
  basePath: string,
  lang: string,
  query: DiscoveryQuery,
  facets: DiscoveryFacets,
): string {
  const params = new URLSearchParams()
  const chromeLang = chromeLanguage(lang)
  if (chromeLang !== CHROME_LANGUAGES[0]) params.set('lang', chromeLang)

  const trimmedQuery = query.q.trim()
  if (trimmedQuery !== '') params.set(DISCOVERY_PARAMS.query, trimmedQuery)

  for (const option of facets.creators) {
    if (query.creators.includes(option.key)) params.append(DISCOVERY_PARAMS.creator, option.label)
  }
  for (const option of facets.labs) {
    if (query.labs.includes(option.key)) params.append(DISCOVERY_PARAMS.lab, option.key)
  }
  for (const option of facets.contentLangs) {
    if (query.contentLangs.includes(option.key)) params.append(DISCOVERY_PARAMS.contentLang, option.key)
  }
  for (const option of facets.tags) {
    if (query.tags.includes(option.key)) params.append(DISCOVERY_PARAMS.tag, option.label)
  }

  const serialized = params.toString()
  return serialized === '' ? basePath : `${basePath}?${serialized}`
}
