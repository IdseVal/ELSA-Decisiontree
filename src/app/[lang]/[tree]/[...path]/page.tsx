import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { chrome, chromeLanguage, shown } from '../../../../chrome.ts'
import { Disclaimer } from '../../../../components/Disclaimer.tsx'
import { NodeChrome } from '../../../../components/NodeChrome.tsx'
import { SpatialNodeProvider, SpatialNodeStage } from '../../../../components/NodeViewShell.tsx'
import { PageBackButton } from '../../../../components/PageBackButton.tsx'
import type { CameraMode } from '../../../../components/spatial-wheel.ts'
import { ThemeStyle } from '../../../../components/ThemeStyle.tsx'
import { TreeView, type CrossTreeBackTarget } from '../../../../components/TreeView.tsx'
import { baseUrl, store } from '../../../../config.ts'
import { graphScript, pageGraph } from '../../../../findability/jsonld.ts'
import { plainDescription } from '../../../../markdown.ts'
import { resolvePageBackTarget } from '../../../../navigation/back-context.ts'
import { requestBackContext } from '../../../../navigation/request-back.ts'
import { loadPage } from '../../../../neighbourhood.ts'
import type { Tree } from '../../../../tree/loader.ts'
import {
  linksOf,
  type CrossTreeResolution,
  type ExplanationNode,
  type NodeDetailPayload,
  type NodeId,
} from '../../../../tree/types.ts'
import {
  absolute,
  addressSet,
  crossTreeNodeHref,
  datasetHref,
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
  const initialCameraMode: CameraMode = viewParam === 'graph' ? 'overview' : 'focused'

  const crossTrail = parseTrailParam(trailParam)
  const address: PageAddress = crossTrail.length > 0 ? { ...found.address, crossTrail } : found.address

  const page = await loadPage(found.tree, address)
  if (!page) notFound()

  const currentStore = await store()
  const topology = currentStore.graphTopology(found.tree.id)
  if (!topology) notFound()

  const script = await jsonLd(found.tree, address)
  const authors = currentStore.authors(found.tree.id)

  const externalTargets: Record<string, CrossTreeResolution> = {}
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

  let backTarget: CrossTreeBackTarget | null = null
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

  const startAgainTarget = found.tree.manifest.startPage
    ? {
        href: startPageHref(found.tree, address.lang),
        title:
          shown(found.tree.manifest.startPage.title, address.lang, 'startPage.title', false).value ||
          shown(found.tree.manifest.title, address.lang, 'tree.title', false).value ||
          found.tree.id,
      }
    : null

  const asides: Record<NodeId, ExplanationNode> = {}
  for (const aside of page.neighbours.asides) {
    if (aside.node.kind === 'explanation') {
      asides[aside.node.id] = aside.node
    }
  }
  const openChainTail = page.centre.chain[page.centre.chain.length - 1]?.node
  const initialOpenAside = openChainTail?.kind === 'explanation' ? openChainTail : null

  const initialNodePayload: NodeDetailPayload = {
    format: 'elsa-graph-node/1',
    treeId: found.tree.id,
    node: page.centre.node,
    asides,
    externalTargets,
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
      <SpatialNodeProvider initialAddress={page.centre.address} initialCameraMode={initialCameraMode}>
        <NodeChrome
          tree={found.tree}
          address={page.centre.address}
          authors={authors}
          shareAndEditor
        />
        <div className="page-top-left-float">
          <PageBackButton href={pageBack.href} lang={address.lang} ariaLabel={pageBack.ariaLabel} />
        </div>
        <main>
          <SpatialNodeStage
            topology={topology}
            initialNodePayload={initialNodePayload}
            initialAddress={page.centre.address}
            initialCameraMode={initialCameraMode}
            initialOpenAside={initialOpenAside}
            initialOpenAsideUnbuttoned={page.centre.chain.length > 1}
            initialBackTarget={backTarget}
            startAgainTarget={startAgainTarget}
          >
            <TreeView
              page={page}
              tree={found.tree}
              externalTargets={externalTargets}
              backTarget={backTarget}
            />
          </SpatialNodeStage>
        </main>
      </SpatialNodeProvider>
      <Disclaimer lang={address.lang} />
    </>
  )
}

async function jsonLd(tree: Tree, address: PageAddress): Promise<string | null> {
  const node = await tree.getNode(address.nodeId)
  if (!node) return null
  const currentStore = await store()
  return graphScript(await pageGraph(tree, node, address.lang, baseUrl(await headers()), currentStore.resolveCrossTreeTarget))
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const found = await addressOf(props)
  if (!found) return {}
  const { tree, address } = found
  const base = baseUrl(await headers())
  const { addresses, alternates } = addressSet(tree, address.nodeId, base)
  const title = tree.getTitle(address.nodeId)
  const node = await tree.getNode(address.nodeId)
  const description = node && shown(node.description, address.lang, `${address.nodeId}.description`).value
  const names = [title && shown(title, address.lang, `${address.nodeId}.title`).value, shown(tree.manifest.title, address.lang, 'tree.title').value || tree.id]
  return {
    metadataBase: base,
    title: title ? names.filter(Boolean).join(' - ') : undefined,
    description: description ? plainDescription(description).cut : undefined,
    alternates: {
      canonical: addresses.find((entry) => entry.lang === address.lang)?.url,
      languages: Object.fromEntries(alternates.map(({ hreflang, url }) => [hreflang, url])),
      types: { 'application/json': absolute(datasetHref(tree.id), base) },
    },
  }
}

async function addressOf(props: Props): Promise<{ tree: Tree; address: PageAddress } | null> {
  const { lang, tree: treeId, path } = await props.params
  const tree = (await store()).published(treeId)
  if (!tree) return null
  const address = parseUrl(`/${[treeId, ...path].join('/')}`, lang, tree)
  return address && { tree, address }
}
