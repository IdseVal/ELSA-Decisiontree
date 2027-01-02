/**
 * URL grammar, shareable links, address sets, and bounded cross-tree `?trail=` helpers
 * (docs/specs/application.md 4, 10.2, 16.3).
 */
import { CHROME_LANGUAGES, type ChromeLanguage } from './chrome.ts'
import { serializeDiscoveryQuery, type DiscoveryFacets, type DiscoveryQuery } from './discovery.ts'
import { parseRelationTarget } from './tree/grammar.ts'
import type { Readable, Tree } from './tree/loader.ts'
import type { CrossTreeResolution, DraftNode, Manifest, Node, NodeId, TreeId } from './tree/types.ts'

export const MAX_PATH_IDS = 50
export const MAX_TRAIL_ENTRIES = 50

export interface PageAddress {
  treeId: string
  trail: string[]
  nodeId: string
  lang: string
  defaultLang: string
  crossTrail?: readonly TrailEntry[]
}

export interface TrailEntry {
  readonly treeId: TreeId
  readonly nodeId: NodeId
}

export type NotFound = null

export function parseUrl(path: string, lang: string, tree: Readable<Node | DraftNode>): PageAddress | NotFound {
  const segments = path.split('/').filter((segment) => segment !== '')
  const [treeId, ...ids] = segments
  if (treeId !== tree.id) return null
  if (ids.length < 1 || ids.length > MAX_PATH_IDS) return null
  if (ids.some((id) => tree.getTitle(id) === null)) return null

  return {
    treeId,
    trail: ids.slice(0, -1),
    nodeId: ids[ids.length - 1]!,
    lang: contentLanguage(tree, lang),
    defaultLang: tree.manifest.defaultLanguage,
  }
}

export function contentLanguage(tree: { manifest: Manifest }, lang: string): string {
  return (tree.manifest.languages as readonly string[]).includes(lang) ? lang : tree.manifest.defaultLanguage
}

export function startPageHref(tree: { id: string; manifest: Manifest }, lang: string): string {
  const resolved = contentLanguage(tree, lang)
  return resolved === tree.manifest.defaultLanguage
    ? `/${tree.id}`
    : `/${tree.id}?lang=${encodeURIComponent(resolved)}`
}

export function rootHref(tree: { id: string; manifest: Manifest }, lang: string): string {
  return nodeHref({
    treeId: tree.id,
    trail: [],
    nodeId: tree.manifest.root,
    lang: contentLanguage(tree, lang),
    defaultLang: tree.manifest.defaultLanguage,
  })
}

export function entryHref(tree: { id: string; manifest: Manifest }, lang: string): string {
  return tree.manifest.startPage ? startPageHref(tree, lang) : rootHref(tree, lang)
}

export function editorRootHref(tree: { id: string; manifest: Manifest }, lang: string): string {
  return `/admin/trees${rootHref(tree, lang)}`
}

export function nodeHref(a: PageAddress): string {
  return href(a, [...a.trail, a.nodeId])
}

export function followAddress(a: PageAddress, targetId: string): PageAddress {
  const trail = [...a.trail, a.nodeId]
  return {
    ...a,
    trail: trail.slice(Math.max(0, trail.length - (MAX_PATH_IDS - 1))),
    nodeId: targetId,
  }
}

export function followHref(a: PageAddress, targetId: string): string {
  return nodeHref(followAddress(a, targetId))
}

export function trailHref(a: PageAddress, index: number): string {
  return href(a, a.trail.slice(0, index + 1))
}

export function withLang(a: PageAddress, lang: string): string {
  return nodeHref({ ...a, lang })
}

export function parseTrailParam(raw: string | null | undefined): TrailEntry[] {
  if (!raw) return []
  const valid: TrailEntry[] = []
  for (const token of raw.split(',')) {
    const parsed = parseRelationTarget(token.trim())
    if (parsed && parsed.kind === 'external') {
      valid.push({ treeId: parsed.treeId, nodeId: parsed.nodeId })
    }
  }
  return valid.slice(Math.max(0, valid.length - MAX_TRAIL_ENTRIES))
}

export function formatTrailParam(entries: readonly TrailEntry[]): string {
  const bounded = entries.slice(Math.max(0, entries.length - MAX_TRAIL_ENTRIES))
  return bounded.map((entry) => `${entry.treeId}:${entry.nodeId}`).join(',')
}

export function pushTrailEntry(entries: readonly TrailEntry[], next: TrailEntry): TrailEntry[] {
  const combined = [...entries, next]
  return combined.slice(Math.max(0, combined.length - MAX_TRAIL_ENTRIES))
}

export function resolveBackTarget(
  entries: readonly TrailEntry[],
  resolve: (ref: { treeId: TreeId; nodeId: NodeId }) => CrossTreeResolution,
): {
  target: TrailEntry
  remainingTrail: TrailEntry[]
  resolution: Extract<CrossTreeResolution, { status: 'available' }>
} | null {
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const entry = entries[i]!
    const resolution = resolve({ treeId: entry.treeId, nodeId: entry.nodeId })
    if (resolution.status === 'available') {
      return {
        target: entry,
        remainingTrail: entries.slice(0, i),
        resolution,
      }
    }
  }
  return null
}

export interface Links {
  node(a: PageAddress): string
  follow(a: PageAddress, targetId: string): string
  trail(a: PageAddress, index: number): string
  withLang(a: PageAddress, lang: string): string
  image(treeId: string, file: string): string
}

export const PUBLIC_LINKS: Links = { node: nodeHref, follow: followHref, trail: trailHref, withLang, image: imageHref }

export function canonicalHref(a: PageAddress): string {
  const path = [a.treeId, a.nodeId].join('/')
  return a.lang === a.defaultLang ? `/${path}` : `/${path}?lang=${encodeURIComponent(a.lang)}`
}

export function trailEntriesOf(a: PageAddress): TrailEntry[] {
  const combined: TrailEntry[] = [
    ...(a.crossTrail ?? []),
    ...a.trail.map((nodeId) => ({ treeId: a.treeId as TreeId, nodeId: nodeId as NodeId })),
    { treeId: a.treeId as TreeId, nodeId: a.nodeId as NodeId },
  ]
  return combined.slice(Math.max(0, combined.length - MAX_TRAIL_ENTRIES))
}

export function crossTreeNodeHref({
  treeId,
  nodeId,
  targetLanguages,
  targetDefaultLang,
  currentLang,
  trail,
}: {
  treeId: TreeId
  nodeId: NodeId
  targetLanguages: readonly string[]
  targetDefaultLang: string
  currentLang: string
  trail?: readonly TrailEntry[]
}): string {
  const params = new URLSearchParams()
  const resolvedLang = targetLanguages.includes(currentLang) ? currentLang : targetDefaultLang
  if (resolvedLang !== targetDefaultLang) params.set('lang', resolvedLang)
  if (trail && trail.length > 0) params.set('trail', formatTrailParam(trail))
  const query = params.toString()
  return query === '' ? `/${treeId}/${nodeId}` : `/${treeId}/${nodeId}?${query}`
}

export function imageHref(treeId: string, file: string): string {
  return `/${treeId}/images/${encodeURIComponent(file)}`
}

export function adminImageHref(treeId: string, file: string): string {
  return `/admin/api/trees/${treeId}/images/${encodeURIComponent(file)}`
}

export function themeHref(treeId: string, file: string): string {
  return `/${treeId}/theme/${encodeURIComponent(file)}`
}

export function adminThemeHref(treeId: string, file: string): string {
  return `/admin/api/trees/${treeId}/theme/${encodeURIComponent(file)}`
}

export function labImageHref(labId: string, file: string): string {
  return `/labs/${encodeURIComponent(labId)}/${encodeURIComponent(file)}`
}

export function panelLogoHref(treeId: string, file: string): string {
  return `/${encodeURIComponent(treeId)}/panel-logo/${encodeURIComponent(file)}`
}

export function adminPanelLogoHref(treeId: string, file: string): string {
  return `/admin/api/trees/${encodeURIComponent(treeId)}/panel-logo/${encodeURIComponent(file)}`
}

export function datasetHref(treeId: string): string {
  return `/${treeId}/tree.json`
}

export function graphHref(treeId: string): string {
  return `/${treeId}/graph.json`
}

export function nodeDetailHref(treeId: string, nodeId: string): string {
  return `/${treeId}/node.json?id=${encodeURIComponent(nodeId)}`
}

export const SCHEMA_HREF = '/schemas/elsa-graph-1.json'

function href(a: PageAddress, ids: string[]): string {
  const path = [a.treeId, ...ids].join('/')
  const params = new URLSearchParams()
  if (a.lang !== a.defaultLang) params.set('lang', a.lang)
  if (a.crossTrail && a.crossTrail.length > 0) params.set('trail', formatTrailParam(a.crossTrail))
  const query = params.toString()
  return query === '' ? `/${path}` : `/${path}?${query}`
}

export interface Address {
  lang: string
  url: string
}

export interface Alternate {
  hreflang: string
  url: string
}

export interface AddressSet {
  addresses: Address[]
  alternates: Alternate[]
}

export function absolute(href: string, base: URL): string {
  return new URL(href, base).href
}

export function startPageAddressSet(tree: { id: string; manifest: Manifest }, base: URL): AddressSet {
  const { languages, defaultLanguage } = tree.manifest
  const addresses = languages.map((lang) => ({
    lang,
    url: absolute(startPageHref(tree, lang), base),
  }))
  const byDefault = addresses.find((address) => address.lang === defaultLanguage)
  const alternates =
    addresses.length < 2 || !byDefault
      ? []
      : [
          ...addresses.map(({ lang, url }) => ({ hreflang: lang, url })),
          { hreflang: 'x-default', url: byDefault.url },
        ]
  return { addresses, alternates }
}

export function addressSet(tree: { id: string; manifest: Manifest }, nodeId: string, base: URL): AddressSet {
  const { languages, defaultLanguage } = tree.manifest
  const addresses = languages.map((lang) => ({
    lang,
    url: absolute(canonicalHref({ treeId: tree.id, trail: [], nodeId, lang, defaultLang: defaultLanguage }), base),
  }))
  const byDefault = addresses.find((address) => address.lang === defaultLanguage)
  const alternates =
    addresses.length < 2 || !byDefault
      ? []
      : [
          ...addresses.map(({ lang, url }) => ({ hreflang: lang, url })),
          { hreflang: 'x-default', url: byDefault.url },
        ]
  return { addresses, alternates }
}

export function overviewHref(lang: ChromeLanguage): string {
  return lang === CHROME_LANGUAGES[0] ? '/' : `/?lang=${lang}`
}

export function discoveryHref(lang: string, query: DiscoveryQuery, facets: DiscoveryFacets): string {
  return serializeDiscoveryQuery('/', lang, query, facets)
}

export function adminHref(path: string, lang: ChromeLanguage): string {
  return lang === CHROME_LANGUAGES[0] ? path : `${path}?lang=${lang}`
}

export function overviewAddressSet(base: URL): AddressSet {
  const at = (lang: ChromeLanguage): string => (lang === CHROME_LANGUAGES[0] ? base.origin : absolute(overviewHref(lang), base))
  const addresses = CHROME_LANGUAGES.map((lang) => ({ lang, url: at(lang) }))
  return {
    addresses,
    alternates: [
      ...addresses.map(({ lang, url }) => ({ hreflang: lang, url })),
      { hreflang: 'x-default', url: addresses[0]!.url },
    ],
  }
}

export const REQUEST_PATH_HEADER = 'x-elsa-request-path'

export interface Requested {
  path: string
  lang: string | null
}

export function requested(header: string | null): Requested {
  const value = header ?? '/'
  const query = value.indexOf('?')
  const path = query < 0 ? value : value.slice(0, query)
  const search = query < 0 ? '' : value.slice(query)
  return { path: `/${path.replace(/^\/+/, '')}`, lang: new URLSearchParams(search).get('lang') }
}
