import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { chrome, chromeLang, chromeLanguage, shown } from '../../../../chrome.ts'
import { Disclaimer } from '../../../../components/Disclaimer.tsx'
import { NodeChrome } from '../../../../components/NodeChrome.tsx'
import { NodeViewMain, NodeViewProvider, type ReaderViewMode } from '../../../../components/NodeViewShell.tsx'
import { PageBackButton } from '../../../../components/PageBackButton.tsx'
import { ThemeStyle } from '../../../../components/ThemeStyle.tsx'
import { TreeView, type CrossTreeBackTarget } from '../../../../components/TreeView.tsx'
import { baseUrl, store } from '../../../../config.ts'
import { graphScript, pageGraph } from '../../../../findability/jsonld.ts'
import { plainDescription } from '../../../../markdown.ts'
import { resolvePageBackTarget } from '../../../../navigation/back-context.ts'
import { requestBackContext } from '../../../../navigation/request-back.ts'
import { loadPage } from '../../../../neighbourhood.ts'
import type { Tree } from '../../../../tree/loader.ts'
import { linksOf, type CrossTreeResolution, type NodeId } from '../../../../tree/types.ts'
import {
  absolute,
  addressSet,
  crossTreeNodeHref,
  datasetHref,
  graphHref,
  overviewHref,
  parseTrailParam,
  parseUrl,
  REQUEST_PATH_HEADER,
  resolveBackTarget,
  startPageHref,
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

  const crossTrail = parseTrailParam(trailParam)
  const address: PageAddress = crossTrail.length > 0 ? { ...found.address, crossTrail } : found.address

  const page = initialView === 'graph' ? null : await loadPage(found.tree, address)
  if (initialView !== 'graph' && !page) notFound()
  if (initialView === 'graph' && !(await found.tree.getNode(address.nodeId))) notFound()

  const currentStore = await store()
  const script = await jsonLd(found.tree, address)
  const authors = currentStore.authors(found.tree.id)

  const externalTargets: Record<string, CrossTreeResolution> = {}
  let backTarget: CrossTreeBackTarget | null = null
  if (page) {
    for (const node of [page.centre.node, ...page.neighbours.placed.map((placed) => placed.node)]) {
      for (const relation of linksOf(node).relations) {
        if (relation.target.kind === 'external') {
          const key = `${relation.target.treeId}:${relation.target.nodeId}`
          if (!(key in externalTargets)) {
            externalTargets[key] = currentStore.resolveCrossTreeTarget(relation.target)
          }
        }
      }
    }

    if (page.centre.address.trail.length === 0) {
      const resolved = resolveBackTarget(crossTrail, currentStore.resolveCrossTreeTarget)
      if (resolved) {
        const ancestorTitle =
          shown(resolved.resolution.nodeTitle, address.lang, `${resolved.target.treeId}:${resolved.target.nodeId}.title`).value ||
          resolved.target.nodeId
        backTarget = {
          href: crossTreeNodeHref({
            treeId: resolved.target.treeId,
            nodeId: resolved.target.nodeId,
            targetLanguages: resolved.resolution.languages,
            targetDefaultLang: resolved.resolution.defaultLanguage,
            currentLang: address.lang,
            trail: resolved.remainingTrail,
          }),
          title: ancestorTitle,
        }
      } else if (page.centre.node.id === found.tree.manifest.root && found.tree.manifest.startPage) {
        const coverTitle =
          shown(found.tree.manifest.startPage.title, address.lang, 'startPage.title').value ||
          shown(found.tree.manifest.title, address.lang, 'tree.title').value ||
          found.tree.id
        backTarget = {
          href: startPageHref(found.tree, address.lang),
          title: coverTitle,
        }
      }
    }
  }

  const ui = chrome(address.lang)
  const uiLang = chromeLanguage(address.lang)
  const backContext = await requestBackContext()
  const pageBack = (() => {
    const resolvedCross = resolveBackTarget(crossTrail, currentStore.resolveCrossTreeTarget)
    if (resolvedCross) {
      const ancestorTitle =
        shown(
          resolvedCross.resolution.nodeTitle,
          address.lang,
          `${resolvedCross.target.treeId}:${resolvedCross.target.nodeId}.title`,
        ).value || resolvedCross.target.nodeId
      return {
        href: crossTreeNodeHref({
          treeId: resolvedCross.target.treeId,
          nodeId: resolvedCross.target.nodeId,
          targetLanguages: resolvedCross.resolution.languages,
          targetDefaultLang: resolvedCross.resolution.defaultLanguage,
          currentLang: address.lang,
          trail: resolvedCross.remainingTrail,
        }),
        ariaLabel: ui.up(ancestorTitle),
      }
    }
    if (address.nodeId === found.tree.manifest.root && found.tree.manifest.startPage) {
      const coverTitle =
        shown(found.tree.manifest.startPage.title, address.lang, 'startPage.title').value ||
        shown(found.tree.manifest.title, address.lang, 'tree.title').value ||
        found.tree.id
      return {
        href: startPageHref(found.tree, address.lang),
        ariaLabel: ui.up(coverTitle),
      }
    }
    return resolvePageBackTarget({
      ...backContext,
      fallbackHref: overviewHref(uiLang),
      fallbackLabel: ui.backTo(ui.toOverview),
      returnLabel: ui.back,
      context: 'public',
    })
  })()

  return (
    <>
      {script !== null && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: script }} />}
      <ThemeStyle tree={found.tree} />
      <NodeViewProvider
        treeId={found.tree.id}
        nodeId={address.nodeId as NodeId}
        lang={address.lang}
        defaultLang={address.defaultLang}
        uiLang={chromeLang(address.lang)}
        loadingLabel={ui.graphLoading}
        initialView={initialView}
        hasBubble={page !== null}
        graphUrl={graphHref(found.tree.id)}
      >
        <NodeChrome
          tree={found.tree}
          address={address}
          authors={authors}
          shareAndEditor
          showViewToggle
        />
        <div className="page-top-left-float">
          <PageBackButton href={pageBack.href} lang={address.lang} ariaLabel={pageBack.ariaLabel} />
        </div>
        <main>
          <NodeViewMain>
            {page ? (
              <TreeView
                page={page}
                tree={found.tree}
                externalTargets={externalTargets}
                backTarget={backTarget}
              />
            ) : null}
          </NodeViewMain>
        </main>
      </NodeViewProvider>
      <Disclaimer lang={address.lang} />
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
