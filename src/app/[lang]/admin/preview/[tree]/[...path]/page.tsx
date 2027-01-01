import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { forbidden, notFound, redirect } from 'next/navigation'
import { pageSession } from '../../../../../../admin/authenticated.ts'
import { previewDraft, previewMode, previewPage } from '../../../../../../admin/preview.ts'
import { chrome, chromeLang, chromeLanguage } from '../../../../../../chrome.ts'
import { Disclaimer } from '../../../../../../components/Disclaimer.tsx'
import { LoginPage } from '../../../../../../components/LoginPage.tsx'
import { NodeChrome } from '../../../../../../components/NodeChrome.tsx'
import { NodeViewMain, NodeViewProvider, type ReaderViewMode } from '../../../../../../components/NodeViewShell.tsx'
import { PageBackButton } from '../../../../../../components/PageBackButton.tsx'
import { ThemeStyle } from '../../../../../../components/ThemeStyle.tsx'
import { TreeView } from '../../../../../../components/TreeView.tsx'
import { Uneditable } from '../../../../../../components/Uneditable.tsx'
import { store } from '../../../../../../config.ts'
import { editorLinks } from '../../../../../../editor/links.ts'
import { LogoutButton } from '../../../../../../editor/LogoutButton.tsx'
import { resolvePageBackTarget } from '../../../../../../navigation/back-context.ts'
import { requestBackContext } from '../../../../../../navigation/request-back.ts'
import { authorsOf } from '../../../../../../store/authors.ts'
import { isStoreError } from '../../../../../../store/errors.ts'
import type { Draft } from '../../../../../../tree/loader.ts'
import { linksOf, type CrossTreeResolution, type NodeId } from '../../../../../../tree/types.ts'
import { adminHref, adminThemeHref, parseUrl, REQUEST_PATH_HEADER } from '../../../../../../url.ts'

export const dynamic = 'force-dynamic'

interface Props {
  params: Promise<{ lang: string; tree: string; path: string[] }>
  searchParams?: Promise<{ view?: string | string[]; from?: string | string[] }>
}

export default async function PreviewPage({ params, searchParams }: Props) {
  const { lang: segment, tree: treeId, path } = await params
  const session = await pageSession()
  if (!session) return <LoginPage lang={chromeLanguage(segment)} />
  const { drafts, accounts, resolveCrossTreeTarget } = await store()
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

  const shown = previewDraft(draft, address.lang)
  const requestPath = (await headers()).get(REQUEST_PATH_HEADER) ?? ''
  const queryStart = requestPath.indexOf('?')
  const headerView = new URLSearchParams(queryStart >= 0 ? requestPath.slice(queryStart + 1) : '').get('view')
  const search = searchParams ? await searchParams : {}
  const rawView = (Array.isArray(search.view) ? search.view[0] : search.view) ?? headerView
  const initialView: ReaderViewMode = rawView === 'graph' ? 'graph' : 'bubble'

  const page = initialView === 'graph' ? null : await previewPage(shown, address)
  if (initialView !== 'graph' && !page) notFound()
  const edit = previewMode(address, draft.manifest.languages)
  const ui = chrome(address.lang)
  const uiLang = chromeLanguage(address.lang)
  const uiLangAttr = chromeLang(address.lang)
  const editorHref = editorLinks().node(address)

  const backContext = await requestBackContext(search.from)
  const backTarget = resolvePageBackTarget({
    ...backContext,
    fallbackHref: editorHref,
    fallbackLabel: ui.backTo(ui.editor),
    returnLabel: ui.backTo(ui.editor),
    context: 'preview',
  })

  const externalTargets: Record<string, CrossTreeResolution> = {}
  if (page) {
    for (const relation of linksOf(page.centre.node).relations) {
      if (relation.target.kind === 'external') {
        const key = `${relation.target.treeId}:${relation.target.nodeId}`
        if (!(key in externalTargets)) externalTargets[key] = resolveCrossTreeTarget(relation.target)
      }
    }
  }

  return (
    <>
      <ThemeStyle tree={shown} href={adminThemeHref} editor />
      <NodeViewProvider
        treeId={shown.id}
        nodeId={address.nodeId as NodeId}
        lang={address.lang}
        defaultLang={address.defaultLang}
        uiLang={uiLangAttr}
        loadingLabel={ui.graphLoading}
        initialView={initialView}
        hasBubble={page !== null}
        graphUrl={`/admin/api/trees/${encodeURIComponent(shown.id)}/graph`}
        nodeHrefBase="/admin/preview"
        includeTrail={false}
      >
        <NodeChrome
          tree={shown}
          address={address}
          authors={authorsOf(entry.meta, accounts)}
          shareAndEditor={false}
          showViewToggle
          edit={edit}
          themeHref={adminThemeHref}
          previewBackHref={editorHref}
          logout={<LogoutButton label={ui.logout} to={adminHref('/admin', uiLang)} uiLang={uiLangAttr} editorUi />}
        />
        <div className="page-top-left-float" data-editor-ui="">
          <PageBackButton
            href={backTarget.href}
            lang={address.lang}
            ariaLabel={backTarget.ariaLabel}
            className="preview-back"
            editorUi
          />
        </div>
        <main>
          <NodeViewMain>
            {page ? <TreeView page={page} tree={shown} edit={edit} externalTargets={externalTargets} /> : null}
          </NodeViewMain>
        </main>
      </NodeViewProvider>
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
