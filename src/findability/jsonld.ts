/**
 * JSON-LD `@graph` generator (docs/specs/application.md 16.4):
 * emits `Dataset` on the Tree's entry page (Starting Page when enabled, else root Node),
 * `WebPage` on every page, and `Question` with `suggestedAnswer` on `StepNode` pages
 * (including available cross-tree relations while omitting unavailable portals).
 */
import { CONTENT_LICENCE_URL } from '../assets.ts'
import { shown } from '../chrome.ts'
import { plainDescription } from '../markdown.ts'
import type { Tree } from '../tree/loader.ts'
import type { CrossTreeResolution, DraftNode, LanguageTag, LocalisedText, NodeId, Relation, TreeId } from '../tree/types.ts'
import { absolute, addressSet, canonicalHref, datasetHref, startPageAddressSet } from '../url.ts'
import { CONTENT_HOLDER } from './llms.ts'

interface DataDownload {
  '@type': 'DataDownload'
  contentUrl: string
  encodingFormat: string
}

interface Organization {
  '@type': 'Organization'
  name: string
}

interface Answer {
  '@type': 'Answer'
  text: string
  url: string
}

export interface Question {
  '@type': 'Question'
  '@id': string
  name: string
  text: string
  inLanguage: string
  suggestedAnswer: Answer[]
}

export interface WebPage {
  '@type': 'WebPage'
  '@id': string
  url: string
  name: string
  description?: string
  inLanguage: string
  isPartOf: { '@id': string }
  mainEntity?: Question
}

export interface Dataset {
  '@type': 'Dataset'
  '@id': string
  name: string
  description: string
  url: string
  license: string
  creator: Organization
  version: string
  inLanguage: string[]
  isAccessibleForFree: true
  distribution: DataDownload[]
  isBasedOn?: string
}

export interface Graph {
  '@context': 'https://schema.org'
  '@graph': Array<Dataset | WebPage>
}

export type CrossTreeLookup = (ref: { treeId: TreeId; nodeId: NodeId }) => CrossTreeResolution

export async function startPageGraph(tree: Tree, root: DraftNode, lang: string, base: URL): Promise<Graph> {
  const startPage = tree.manifest.startPage
  const url = startPageAddressOf(tree, lang, base)
  const title = said(startPage?.title ?? tree.manifest.title, lang) || tree.id
  const description = said(startPage?.description ?? tree.manifest.description ?? {}, lang)
  const page: WebPage = {
    '@type': 'WebPage',
    '@id': url,
    url,
    name: title,
    ...(description === '' ? {} : { description: plainDescription(description).cut }),
    inLanguage: lang,
    isPartOf: { '@id': datasetId(tree, base) },
  }
  return {
    '@context': 'https://schema.org',
    '@graph': [await dataset(tree, root, lang, base, url), page],
  }
}

export async function pageGraph(
  tree: Tree,
  node: DraftNode,
  lang: string,
  base: URL,
  resolveCrossTree?: CrossTreeLookup,
): Promise<Graph> {
  const page = webPage(tree, node, lang, base, resolveCrossTree)
  const includeDataset = tree.manifest.startPage === undefined && node.id === tree.manifest.root
  return {
    '@context': 'https://schema.org',
    '@graph': includeDataset ? [await dataset(tree, node, lang, base, addressOf(tree, tree.manifest.root, lang, base)), page] : [page],
  }
}

export function datasetId(tree: Tree, base: URL): string {
  return `${absolute(`/${tree.id}`, base)}#dataset`
}

export function graphScript(graph: Graph): string | null {
  const payload = JSON.stringify(graph).replaceAll('<', LESS_THAN)
  return closesTheElement(payload) ? null : payload
}

export function closesTheElement(payload: string): boolean {
  return /<\/script|<!--/i.test(payload)
}

const LESS_THAN = '\\u003c'

export async function mostCitedLegalSource(tree: Tree): Promise<string | null> {
  const cited = new Map<string, { url: string; count: number }>()
  for (const id of tree.nodeIds()) {
    const node = await tree.getNode(id)
    for (const source of node?.sources ?? []) {
      if (source.kind !== 'legal') continue
      const seen = cited.get(instrument(source.url))
      if (seen) seen.count += 1
      else cited.set(instrument(source.url), { url: source.url, count: 1 })
    }
  }

  let most: { url: string; count: number } | null = null
  for (const entry of cited.values()) if (!most || entry.count > most.count) most = entry
  return most?.url ?? null
}

function instrument(url: string): string {
  try {
    const parsed = new URL(url)
    parsed.hash = ''
    parsed.search = ''
    return parsed.href
  } catch {
    return url
  }
}

async function dataset(tree: Tree, root: DraftNode, lang: string, base: URL, entryUrl: string): Promise<Dataset> {
  const { manifest } = tree
  const summary =
    said(manifest.description ?? {}, lang) ||
    said(manifest.startPage?.description ?? {}, lang) ||
    said(root.description, lang)
  const isBasedOn = await mostCitedLegalSource(tree)

  return {
    '@type': 'Dataset',
    '@id': datasetId(tree, base),
    name: said(manifest.title, lang) || tree.id,
    description: plainDescription(summary).reduced,
    url: entryUrl,
    license: CONTENT_LICENCE_URL,
    creator: { '@type': 'Organization', name: CONTENT_HOLDER },
    version: manifest.metadata.version,
    inLanguage: [...manifest.languages],
    isAccessibleForFree: true,
    distribution: [
      {
        '@type': 'DataDownload',
        contentUrl: absolute(datasetHref(tree.id), base),
        encodingFormat: 'application/json',
      },
    ],
    ...(isBasedOn === null ? {} : { isBasedOn }),
  }
}

function webPage(
  tree: Tree,
  node: DraftNode,
  lang: string,
  base: URL,
  resolveCrossTree?: CrossTreeLookup,
): WebPage {
  const url = addressOf(tree, node.id, lang, base)
  const description = said(node.description, lang)
  const answers = node.kind === 'step' ? buildAnswers(tree, node.relations, lang, base, resolveCrossTree) : []

  return {
    '@type': 'WebPage',
    '@id': url,
    url,
    name: said(node.title, lang),
    ...(description === '' ? {} : { description: plainDescription(description).cut }),
    inLanguage: lang,
    isPartOf: { '@id': datasetId(tree, base) },
    ...(answers.length > 0 ? { mainEntity: question(node, answers, lang, url) } : {}),
  }
}

function buildAnswers(
  tree: Tree,
  relations: readonly Relation[],
  lang: string,
  base: URL,
  resolveCrossTree?: CrossTreeLookup,
): Answer[] {
  const answers: Answer[] = []
  for (const relation of relations) {
    const label = said(relation.label, lang)
    if (label === '') continue
    if (relation.target.kind === 'local') {
      const title = said(tree.getTitle(relation.target.nodeId) ?? {}, lang)
      answers.push({
        '@type': 'Answer',
        text: title === '' ? label : `${label}: ${title}`,
        url: addressOf(tree, relation.target.nodeId, lang, base),
      })
      continue
    }
    const resolved = resolveCrossTree?.({ treeId: relation.target.treeId, nodeId: relation.target.nodeId })
    if (!resolved || resolved.status !== 'available') continue
    const targetLang = resolved.languages.includes(lang as LanguageTag) ? lang : resolved.defaultLanguage
    const title = said(resolved.nodeTitle, targetLang)
    const targetUrl = absolute(
      canonicalHref({
        treeId: resolved.treeId,
        trail: [],
        nodeId: resolved.nodeId,
        lang: targetLang,
        defaultLang: resolved.defaultLanguage,
      }),
      base,
    )
    answers.push({
      '@type': 'Answer',
      text: title === '' ? label : `${label}: ${title}`,
      url: targetUrl,
    })
  }
  return answers
}

function question(node: DraftNode, suggestedAnswer: Answer[], lang: string, pageUrl: string): Question {
  return {
    '@type': 'Question',
    '@id': `${pageUrl}#question`,
    name: said(node.title, lang),
    text: plainDescription(said(node.description, lang)).reduced,
    inLanguage: lang,
    suggestedAnswer,
  }
}

function said(localised: LocalisedText, lang: string): string {
  return shown(localised, lang, '').value
}

function startPageAddressOf(tree: Tree, lang: string, base: URL): string {
  const { addresses } = startPageAddressSet(tree, base)
  return addresses.find((entry) => entry.lang === lang)?.url ?? addresses[0]!.url
}

function addressOf(tree: Tree, nodeId: string, lang: string, base: URL): string {
  const { addresses } = addressSet(tree, nodeId, base)
  return addresses.find((entry) => entry.lang === lang)?.url ?? addresses[0]!.url
}
