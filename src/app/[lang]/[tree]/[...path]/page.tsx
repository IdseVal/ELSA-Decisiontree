import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { chrome, chromeLang, chromeLanguage, shown } from '../../../../chrome.ts'
import { Disclaimer } from '../../../../components/Disclaimer.tsx'
import { NodeChrome } from '../../../../components/NodeChrome.tsx'
import { NodeViewMain, NodeViewProvider, type ReaderViewMode } from '../../../../components/NodeViewShell.tsx'
import { ThemeStyle } from '../../../../components/ThemeStyle.tsx'
import { TreeView } from '../../../../components/TreeView.tsx'
import { baseUrl, store } from '../../../../config.ts'
import { graphScript, pageGraph } from '../../../../findability/jsonld.ts'
import { plainDescription } from '../../../../markdown.ts'
import { loadPage } from '../../../../neighbourhood.ts'
import type { Tree } from '../../../../tree/loader.ts'
import type { NodeId } from '../../../../tree/types.ts'
import {
  absolute,
  addressSet,
  datasetHref,
  formatTrailParam,
  graphHref,
  overviewHref,
  parseTrailParam,
  parseUrl,
  REQUEST_PATH_HEADER,
  resolveBackTarget,
  type PageAddress,
} from '../../../../url.ts'

interface Props {
  params: Promise<{ lang: string; tree: string; path: string[] }>
  searchParams?: Promise<{ view?: string | string[]; trail?: string | string[] }>
}

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

function queryFromHeader(header: string | null): URLSearchParams {
  const raw = header ?? ''
  const idx = raw.indexOf('?')
  return new URLSearchParams(idx >= 0 ? raw.slice(idx + 1) : '')
}

export default async function NodePage(props: Props) {
  const found = await addressOf(props)
  if (!found) notFound()
  const requestHeaders = await headers()
  const headerQuery = queryFromHeader(requestHeaders.get(REQUEST_PATH_HEADER))
  const search = props.searchParams ? await props.searchParams : {}
  const viewParam = firstParam(search.view) ?? headerQuery.get('view') ?? undefined
  const trailParam = firstParam(search.trail) ?? headerQuery.get('trail') ?? undefined
  const initialView: ReaderViewMode = viewParam === 'graph' ? 'graph' : 'bubble'

  const page = initialView === 'graph' ? null : await loadPage(found.tree, found.address)
  if (initialView !== 'graph' && !page) notFound()
  if (initialView === 'graph' && !(await found.tree.getNode(found.address.nodeId))) notFound()

  const script = await jsonLd(found.tree, found.address)
  const currentStore = await store()
  const authors = currentStore.authors(found.tree.id)

  let crossTreeBack: { href: string; title: string } | undefined
  if (found.address.trail.length === 0) {
    const trailEntries = parseTrailParam(trailParam)
    const resolved = resolveBackTarget(trailEntries, currentStore.resolveCrossTreeTarget)
    if (resolved) {
      const backParams = new URLSearchParams()
      const keepsLang = (resolved.resolution.languages as readonly string[]).includes(found.address.lang)
      if (keepsLang && found.address.lang !== resolved.resolution.defaultLanguage) {
        backParams.set('lang', found.address.lang)
      }
      const remaining = formatTrailParam(resolved.remainingTrail)
      if (remaining) backParams.set('trail', remaining)
      const query = backParams.toString()
      const backHref = query
        ? `/${resolved.target.treeId}/${resolved.target.nodeId}?${query}`
        : `/${resolved.target.treeId}/${resolved.target.nodeId}`
      const backTitle =
        shown(resolved.resolution.nodeTitle, found.address.lang, `${resolved.target.nodeId}.title`).value ||
        resolved.target.nodeId
      crossTreeBack = { href: backHref, title: backTitle }
    }
  }

  return (
    <>
      {script !== null && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: script }} />}
      <ThemeStyle tree={found.tree} />
      <NodeViewProvider
        treeId={found.tree.id}
        nodeId={found.address.nodeId as NodeId}
        lang={found.address.lang}
        defaultLang={found.address.defaultLang}
        uiLang={chromeLang(found.address.lang)}
        loadingLabel={chrome(found.address.lang).graphLoading}
        initialView={initialView}
        hasBubble={page !== null}
        graphUrl={graphHref(found.tree.id)}
      >
        <NodeChrome
          tree={found.tree}
          address={found.address}
          authors={authors}
          overview={overviewHref(chromeLanguage(found.address.lang))}
          shareAndEditor
          showViewToggle
        />
        <main>
          <NodeViewMain>
            {page ? <TreeView page={page} tree={found.tree} crossTreeBack={crossTreeBack} /> : null}
          </NodeViewMain>
        </main>
      </NodeViewProvider>
      <Disclaimer lang={found.address.lang} />
    </>
  )
}

/**
 * The page's JSON-LD (**[#122]** 16.4), or null when it must not be emitted. The Node is
 * the one the **address** names -- the same Node `generateMetadata` describes -- so the
 * graph's `@id`, the canonical link and the meta description cannot describe two pages.
 */
async function jsonLd(tree: Tree, address: PageAddress): Promise<string | null> {
  const node = await tree.getNode(address.nodeId)
  if (!node) return null
  const currentStore = await store()
  return graphScript(await pageGraph(tree, node, address.lang, baseUrl(await headers()), currentStore.resolveCrossTreeTarget))
}

/**
 * The head of a Node page: the title, the canonical link (4.1), the `hreflang` links, the
 * description meta tag (**[#118]** 16.3) and -- **[#121]** -- the one link to the dataset
 * the walk is drawn from (15.3), so that a crawler which landed anywhere in the walk finds
 * the data. The Node's title comes from the loader's in-memory index and its description
 * from the Node itself, so describing the page reads no file.
 *
 * All four addresses come from one call to `addressSet`, which is the decision of 16.3:
 * the sitemap renders the same call, and a page's `hreflang` set and the sitemap's entries
 * are read as one graph that a search engine drops entirely when the two disagree.
 *
 * The base is read here, per request, rather than baked into the build, because where the
 * app is reached is a run-time setting like the Tree it serves: `ELSA_BASE_URL` when the
 * deployment names one, and otherwise this request's own origin (16).
 */
export async function generateMetadata(props: Props): Promise<Metadata> {
  const found = await addressOf(props)
  if (!found) return {}
  const { tree, address } = found
  const base = baseUrl(await headers())
  const { addresses, alternates } = addressSet(tree, address.nodeId, base)
  const title = tree.getTitle(address.nodeId)
  const node = await tree.getNode(address.nodeId)
  // **[#279]** As the page shows them (19.4): a text the Tree lacks in this language in the first
  // that has it; a step no language titles yet leaves the Tree's title alone, and a Tree none
  // titles is named by its id, as its tile is (27.1).
  const description = node && shown(node.description, address.lang, `${address.nodeId}.description`).value
  const names = [title && shown(title, address.lang, `${address.nodeId}.title`).value, shown(tree.manifest.title, address.lang, 'tree.title').value || tree.id]
  return {
    metadataBase: base,
    title: title ? names.filter(Boolean).join(' - ') : undefined,
    description: description ? plainDescription(description).cut : undefined,
    alternates: {
      canonical: addresses.find((entry) => entry.lang === address.lang)?.url,
      languages: Object.fromEntries(alternates.map(({ hreflang, url }) => [hreflang, url])),
      // `<link rel="alternate" type="application/json">`, the same on every page and in
      // every language: there is one dataset. The head link and the route it resolves to
      // are one deliverable of one issue (ADR-118-dataset-endpoint decision 6) -- a page
      // that advertises data the deployment does not serve is worse than one that is
      // silent -- and `findability.spec.ts` fetches this href to hold the two together.
      types: { 'application/json': absolute(datasetHref(tree.id), base) },
    },
  }
}

/**
 * The served Tree and the address the request names, or null for every 404 case of 4.3 --
 * **[#134]** a hidden, unservable or unknown Tree id among them, one case (23.1). The
 * language is the `[lang]` segment, the one place it is read from (4.4, section 6).
 */
async function addressOf(props: Props): Promise<{ tree: Tree; address: PageAddress } | null> {
  const { lang, tree: treeId, path } = await props.params
  const tree = (await store()).published(treeId)
  if (!tree) return null
  const address = parseUrl(`/${[treeId, ...path].join('/')}`, lang, tree)
  return address && { tree, address }
}
