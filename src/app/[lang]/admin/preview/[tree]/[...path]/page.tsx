import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { forbidden, notFound, redirect } from 'next/navigation'
import { pageSession } from '../../../../../../admin/authenticated.ts'
import { previewDraft, previewMode, previewPage } from '../../../../../../admin/preview.ts'
import { chrome, chromeLang, chromeLanguage } from '../../../../../../chrome.ts'
import { Disclaimer } from '../../../../../../components/Disclaimer.tsx'
import { LoginPage } from '../../../../../../components/LoginPage.tsx'
import { NodeChrome } from '../../../../../../components/NodeChrome.tsx'
import { SpatialNodeProvider, SpatialNodeStage } from '../../../../../../components/NodeViewShell.tsx'
import type { CameraMode } from '../../../../../../components/spatial-wheel.ts'
import { ThemeStyle } from '../../../../../../components/ThemeStyle.tsx'
import { TreeView } from '../../../../../../components/TreeView.tsx'
import { Uneditable } from '../../../../../../components/Uneditable.tsx'
import { store } from '../../../../../../config.ts'
import { editorLinks } from '../../../../../../editor/links.ts'
import { authorsOf } from '../../../../../../store/authors.ts'
import { isStoreError } from '../../../../../../store/errors.ts'
import type { Draft } from '../../../../../../tree/loader.ts'
import {
  linksOf,
  type CrossTreeResolution,
  type ExplanationNode,
  type NodeDetailPayload,
  type NodeId,
} from '../../../../../../tree/types.ts'
import { adminHref, adminThemeHref, parseUrl, REQUEST_PATH_HEADER } from '../../../../../../url.ts'

export const dynamic = 'force-dynamic'

interface Props {
  params: Promise<{ lang: string; tree: string; path: string[] }>
  searchParams?: Promise<{ view?: string | string[] }>
}

export default async function PreviewPage({ params, searchParams }: Props) {
  const { lang: segment, tree: treeId, path } = await params
  const session = await pageSession()
  if (!session) return <LoginPage lang={chromeLanguage(segment)} />
  const currentStore = await store()
  const { drafts, accounts, resolveCrossTreeTarget } = currentStore
  let draft: Draft
  try {
    drafts.permitted(session.account, treeId, 'read')
    draft = drafts.draft(session.account, treeId)
  } catch (error) {
    if (!isStoreError(error)) throw error
    if (error.status === 403) forbidden()
    if (error.status === 404) notFound()
    return <Uneditable lang={chromeLanguage(segment)} messages={error.violations.map((v) => `${v.file} ${v.keyPath} ${v.rule}: ${v.message}`)} />
  }
  const address = parseUrl(`/${[treeId, ...path].join('/')}`, segment, draft)
  if (!address) notFound()
  const entry = drafts.entry(session.account, treeId)
  if (entry.published) redirect(editorLinks().node(address))

  const shownDraft = previewDraft(draft, address.lang)
  const requestPath = (await headers()).get(REQUEST_PATH_HEADER) ?? ''
  const queryStart = requestPath.indexOf('?')
  const headerView = new URLSearchParams(queryStart >= 0 ? requestPath.slice(queryStart + 1) : '').get('view')
  const search = searchParams ? await searchParams : {}
  const rawView = (Array.isArray(search.view) ? search.view[0] : search.view) ?? headerView
  const initialCameraMode: CameraMode = rawView === 'graph' ? 'overview' : 'focused'

  const page = await previewPage(shownDraft, address)
  if (!page) notFound()
  const topology = currentStore.draftGraphTopology(session.account, treeId)
  const edit = previewMode(address, draft.manifest.languages)
  const ui = chrome(address.lang)

  const externalTargets: Record<string, CrossTreeResolution> = {}
  for (const relation of linksOf(page.centre.node).relations) {
    if (relation.target.kind === 'external') {
      const key = `${relation.target.treeId}:${relation.target.nodeId}`
      if (!(key in externalTargets)) externalTargets[key] = resolveCrossTreeTarget(relation.target)
    }
  }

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
    treeId: shownDraft.id,
    node: page.centre.node,
    asides,
    externalTargets,
  }

  return (
    <>
      <ThemeStyle tree={shownDraft} href={adminThemeHref} editor />
      <SpatialNodeProvider initialAddress={page.centre.address} initialCameraMode={initialCameraMode}>
        <NodeChrome
          tree={shownDraft}
          address={page.centre.address}
          authors={authorsOf(entry.meta, accounts)}
          overview={adminHref('/admin', chromeLanguage(address.lang))}
          shareAndEditor={false}
          edit={edit}
          themeHref={adminThemeHref}
        />
        <a
          className="preview-back"
          href={editorLinks().node(address)}
          aria-label={ui.backToEditor}
          title={ui.backToEditor}
          lang={chromeLang(address.lang)}
          data-editor-ui=""
        >
          <svg className="float-icon" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M2.5 13.5l.7-3.1 7.6-7.6a1.4 1.4 0 0 1 2 0l.4.4a1.4 1.4 0 0 1 0 2l-7.6 7.6-3.1.7Z" />
            <path d="M9.6 4l2.4 2.4" />
          </svg>
          <span className="float-words">{ui.backToEditor}</span>
        </a>
        <main>
          <SpatialNodeStage
            topology={topology}
            initialNodePayload={initialNodePayload}
            initialAddress={page.centre.address}
            initialCameraMode={initialCameraMode}
            initialOpenAside={initialOpenAside}
            preview
            previewEditMode={edit}
            nodeHrefBase="/admin/preview"
            includeTrail={false}
          >
            <TreeView page={page} tree={shownDraft} edit={edit} externalTargets={externalTargets} />
          </SpatialNodeStage>
        </main>
      </SpatialNodeProvider>
      <Disclaimer lang={address.lang} />
    </>
  )
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang: segment, tree: treeId, path } = await params
  const session = await pageSession()
  if (!session) return {}
  const { drafts } = await store()
  let draft: Draft
  try {
    drafts.permitted(session.account, treeId, 'read')
    draft = drafts.draft(session.account, treeId)
  } catch {
    return {}
  }
  const address = parseUrl(`/${[treeId, ...path].join('/')}`, segment, draft)
  if (!address) return {}
  const shown = previewDraft(draft, address.lang)
  return { title: `${shown.getTitle(address.nodeId)![address.lang]} - ${shown.manifest.title[address.lang]}` }
}
