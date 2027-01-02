import { headers } from 'next/headers'
import { forbidden, notFound } from 'next/navigation'
import { pageSession } from '../../../../../../admin/authenticated.ts'
import { TodoSheet, TopPanel } from '../../../../../../admin/editor-chrome.tsx'
import { editorPage } from '../../../../../../admin/editor-page.ts'
import { EditorSpatialProvider, EditorSpatialStage } from '../../../../../../admin/EditorSpatialCanvas.tsx'
import { editMode } from '../../../../../../admin/slots.tsx'
import { loginWords } from '../../../../../../admin/words.ts'
import { chrome, chromeLang, chromeLanguage } from '../../../../../../chrome.ts'
import { Disclaimer } from '../../../../../../components/Disclaimer.tsx'
import { LanguageSwitch } from '../../../../../../components/LanguageSwitch.tsx'
import { LoginPage } from '../../../../../../components/LoginPage.tsx'
import { Logo } from '../../../../../../components/Logo.tsx'
import { SiteHeader } from '../../../../../../components/SiteHeader.tsx'
import type { CameraMode } from '../../../../../../components/spatial-wheel.ts'
import { ThemeStyle } from '../../../../../../components/ThemeStyle.tsx'
import { TreeView } from '../../../../../../components/TreeView.tsx'
import { Uneditable } from '../../../../../../components/Uneditable.tsx'
import { store } from '../../../../../../config.ts'
import { Editor, SaveIndicator } from '../../../../../../editor/Editor.tsx'
import { EditorBackButton } from '../../../../../../editor/EditorBackButton.tsx'
import { previewLinks } from '../../../../../../editor/links.ts'
import { LogoutButton } from '../../../../../../editor/LogoutButton.tsx'
import type { PanelRole } from '../../../../../../editor/Panel.tsx'
import { PresenceBar } from '../../../../../../editor/PresenceBar.tsx'
import { PreviewButton } from '../../../../../../editor/PreviewButton.tsx'
import type { LocalNodeSummary } from '../../../../../../editor/RelationChooserSheet.tsx'
import { resolvePageBackTarget, withFromParam } from '../../../../../../navigation/back-context.ts'
import { requestBackContext } from '../../../../../../navigation/request-back.ts'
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
  searchParams?: Promise<{ view?: string | string[]; from?: string | string[] }>
}

export default async function EditorPage({ params, searchParams }: Props) {
  const { lang: segment, tree: treeId, path } = await params
  const session = await pageSession()
  if (!session) return <LoginPage lang={chromeLanguage(segment)} />
  const currentStore = await store()
  const { drafts, accounts, labs, resolveCrossTreeTarget } = currentStore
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
  const page = await editorPage(draft, address)
  if (!page) notFound()

  const initialTopology = currentStore.draftGraphTopology(session.account, treeId)
  const { centre } = page
  const { asides } = page.neighbours
  const addresses = Object.fromEntries([centre, ...centre.chain, ...asides].map((entry) => [entry.node.id, entry.address]))
  const centreId = centre.node.id
  const options = centre.node.options.map((option) => option.target)
  const shared = options.filter((target) => draft.referrers(target).some((id) => id !== centreId))
  const titles = Object.fromEntries(asides.map((aside) => [aside.node.id, aside.node.title[address.lang] ?? '']))
  const localNodes: LocalNodeSummary[] = []
  for (const id of draft.nodeIds()) {
    const kind = draft.getNodeKind(id)
    if (kind === null || kind === 'explanation') continue
    localNodes.push({
      id,
      kind,
      title: draft.getTitle(id) ?? {},
    })
  }
  const externalTargets: Record<string, CrossTreeResolution> = {}
  for (const relation of linksOf(centre.node).relations) {
    if (relation.target.kind === 'external') {
      const key = `${relation.target.treeId}:${relation.target.nodeId}`
      if (!(key in externalTargets)) externalTargets[key] = resolveCrossTreeTarget(relation.target)
    }
  }
  const edit = editMode(centre.address, draft.manifest.languages, {
    addresses,
    root: draft.manifest.root,
    centre: centreId,
    options,
    shared,
    titles,
    localNodes,
    externalTargets,
  })
  const entry = drafts.entry(session.account, treeId)
  const panelLogo = drafts.panelLogoState(session.account, treeId)
  const nodes = Object.fromEntries(
    [centre.node, ...centre.chain.map((aside) => aside.node), ...asides.map((aside) => aside.node)].map((node) => [
      node.id,
      node,
    ]),
  )
  const ui = chrome(address.lang)
  const uiLang = chromeLanguage(address.lang)
  const uiLangAttr = chromeLang(address.lang)
  const role: PanelRole = session.account.administrator
    ? 'administrator'
    : entry.meta.creator === session.account.id
      ? 'creator'
      : 'collaborator'
  const requestPath = (await headers()).get(REQUEST_PATH_HEADER) ?? ''
  const queryStart = requestPath.indexOf('?')
  const headerView = new URLSearchParams(queryStart >= 0 ? requestPath.slice(queryStart + 1) : '').get('view')
  const search = searchParams ? await searchParams : {}
  const rawView = (Array.isArray(search.view) ? search.view[0] : search.view) ?? headerView
  const initialCameraMode: CameraMode = rawView === 'graph' ? 'overview' : 'focused'
  const fallbackHref = edit.links.node({
    treeId: draft.id,
    trail: [],
    nodeId: draft.manifest.root,
    lang: address.lang,
    defaultLang: address.defaultLang,
  })

  const asidesRecord: Record<NodeId, ExplanationNode> = {}
  for (const aside of asides) {
    if (aside.node.kind === 'explanation') {
      asidesRecord[aside.node.id] = aside.node
    }
  }
  const openChainTail = centre.chain[centre.chain.length - 1]?.node
  const initialOpenAside = openChainTail?.kind === 'explanation' ? openChainTail : null

  const initialNodePayload: NodeDetailPayload = {
    format: 'elsa-graph-node/1',
    treeId: draft.id,
    node: centre.node,
    asides: asidesRecord,
    externalTargets,
  }

  const backContext = await requestBackContext(search.from)
  const backTarget = resolvePageBackTarget({
    ...backContext,
    fallbackHref: adminHref('/admin', uiLang),
    fallbackLabel: ui.backTo(ui.editor),
    returnLabel: ui.backTo(ui.editor),
    context: 'editor',
  })

  return (
    <Editor
      treeId={treeId}
      lang={address.lang}
      languages={draft.manifest.languages}
      words={edit.words}
      loginWords={loginWords(address.lang)}
      adminHref={adminHref('/admin', uiLang)}
      nodes={nodes}
      revision={entry.meta.revision}
      violations={draft.advisory.filter((violation) => violation.file in nodes)}
      tree={{ advisory: entry.advisory.length, published: entry.published, servable: entry.servable }}
      initialBubbleShape={draft.manifest.theme?.bubbleShape}
      initialManifest={draft.manifest}
      currentNodeId={centreId}
      currentAccountId={session.account.id}
      fallbackHref={fallbackHref}
    >
      <ThemeStyle tree={draft} href={adminThemeHref} revision={entry.meta.revision} editor />
      <EditorSpatialProvider initialAddress={centre.address} initialCameraMode={initialCameraMode}>
        <SiteHeader
          lang={address.lang}
          editorUi
          className="admin-chrome editor-chrome"
          treeMark={
            <Logo
              treeId={draft.id}
              theme={draft.manifest.theme && { ...draft.manifest.theme, colours: undefined }}
              title={draft.manifest.title}
              lang={address.lang}
              href={adminThemeHref}
              draft
            />
          }
          controls={
            <>
              <LanguageSwitch address={centre.address} languages={draft.manifest.languages} edit={edit} />
              <PresenceBar />
              <SaveIndicator words={edit.words} />
              <nav className="admin-nav" aria-label={ui.account} lang={uiLangAttr}>
                <a className="admin-link" href={adminHref('/admin', uiLang)}>
                  {ui.editor}
                </a>
                <a
                  className="admin-link"
                  href={withFromParam(adminHref('/admin/account', uiLang), backContext.currentPath)}
                  title={session.account.name}
                >
                  {ui.account}
                </a>
                {session.account.administrator && (
                  <>
                    <a
                      className="admin-link"
                      href={withFromParam(adminHref('/admin/accounts', uiLang), backContext.currentPath)}
                    >
                      {ui.accounts}
                    </a>
                    <a
                      className="admin-link"
                      href={withFromParam(adminHref('/admin/labs', uiLang), backContext.currentPath)}
                    >
                      {ui.labs}
                    </a>
                  </>
                )}
              </nav>
            </>
          }
          logout={<LogoutButton label={ui.logout} to={adminHref('/admin', uiLang)} uiLang={uiLangAttr} />}
        />
        <div className="page-top-left-float" data-editor-ui="">
          <EditorBackButton
            href={backTarget.href}
            label={ui.back}
            ariaLabel={backTarget.ariaLabel}
            uiLang={uiLangAttr}
          />
          <PreviewButton href={previewLinks().node(centre.address)} word={ui.preview} uiLang={uiLangAttr} />
        </div>
        <div className="editor-float" data-editor-ui="">
          <TodoSheet entry={entry} draft={draft} lang={address.lang} role={role} ui={ui} />
          <TopPanel
            entry={entry}
            draft={draft}
            lang={address.lang}
            role={role}
            accounts={accounts}
            labs={labs}
            ui={ui}
            panelLogo={panelLogo}
          />
        </div>
        <main>
          <noscript>
            <p className="admin-note">{ui.needsJavaScript}</p>
          </noscript>
          <EditorSpatialStage
            initialTopology={initialTopology}
            initialNodePayload={initialNodePayload}
            initialAddress={centre.address}
            initialCameraMode={initialCameraMode}
            initialOpenAside={initialOpenAside}
            initialOpenAsideUnbuttoned={centre.chain.length > 1}
            initialSharedTargets={shared}
          >
            <TreeView page={page} tree={draft} edit={edit} externalTargets={externalTargets} />
          </EditorSpatialStage>
        </main>
      </EditorSpatialProvider>
      <Disclaimer lang={address.lang} />
    </Editor>
  )
}
