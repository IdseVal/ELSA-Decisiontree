import { forbidden, notFound, redirect } from 'next/navigation'
import { pageSession } from '../../../../../admin/authenticated.ts'
import { TodoSheet, TopPanel } from '../../../../../admin/editor-chrome.tsx'
import { editorWords } from '../../../../../admin/slots.tsx'
import { loginWords } from '../../../../../admin/words.ts'
import { chrome, chromeLang, chromeLanguage, shown } from '../../../../../chrome.ts'
import { Disclaimer } from '../../../../../components/Disclaimer.tsx'
import { endonym } from '../../../../../components/LanguageSwitch.tsx'
import { LoginPage } from '../../../../../components/LoginPage.tsx'
import { Logo } from '../../../../../components/Logo.tsx'
import { SiteHeader } from '../../../../../components/SiteHeader.tsx'
import { ThemeStyle } from '../../../../../components/ThemeStyle.tsx'
import { Uneditable } from '../../../../../components/Uneditable.tsx'
import { store } from '../../../../../config.ts'
import { Editor, SaveIndicator } from '../../../../../editor/Editor.tsx'
import { EditorBackButton } from '../../../../../editor/EditorBackButton.tsx'
import { editorLinks, editorStartPageHref, previewStartPageHref } from '../../../../../editor/links.ts'
import { LogoutButton } from '../../../../../editor/LogoutButton.tsx'
import type { PanelRole } from '../../../../../editor/Panel.tsx'
import { PresenceBar } from '../../../../../editor/PresenceBar.tsx'
import { PreviewButton } from '../../../../../editor/PreviewButton.tsx'
import { StartPageEditor } from '../../../../../editor/StartPageEditor.tsx'
import { StartPageLangSwitch } from '../../../../../editor/StartPageLangSwitch.tsx'
import { resolvePageBackTarget, withFromParam } from '../../../../../navigation/back-context.ts'
import { requestBackContext } from '../../../../../navigation/request-back.ts'
import { authorsOf } from '../../../../../store/authors.ts'
import { isStoreError } from '../../../../../store/errors.ts'
import type { Draft } from '../../../../../tree/loader.ts'
import { adminHref, adminImageHref, adminThemeHref, contentLanguage } from '../../../../../url.ts'

export const dynamic = 'force-dynamic'

export default async function EditorRoot({
  params,
  searchParams,
}: {
  params: Promise<{ lang: string; tree: string }>
  searchParams?: Promise<{ from?: string | string[] }>
}) {
  const { lang: segment, tree: treeId } = await params
  const session = await pageSession()
  if (!session) return <LoginPage lang={chromeLanguage(segment)} />
  const { drafts, accounts, labs } = await store()
  let draft: Draft
  try {
    drafts.permitted(session.account, treeId, 'read')
    draft = drafts.draft(session.account, treeId)
  } catch (error) {
    if (!isStoreError(error)) throw error
    if (error.status === 404) notFound()
    if (error.status === 403) forbidden()
    return <Uneditable lang={chromeLanguage(segment)} messages={error.violations.map((v) => `${v.file} ${v.keyPath} ${v.rule}: ${v.message}`)} />
  }

  const lang = contentLanguage(draft, segment)
  const rootEditorHref = editorLinks().node({
    treeId,
    trail: [],
    nodeId: draft.manifest.root,
    lang,
    defaultLang: draft.manifest.defaultLanguage,
  })

  if (!draft.manifest.startPage) {
    redirect(rootEditorHref)
  }

  const entry = drafts.entry(session.account, treeId)
  const panelLogo = drafts.panelLogoState(session.account, treeId)
  const ui = chrome(lang)
  const uiLang = chromeLanguage(lang)
  const uiLangAttr = chromeLang(lang)
  const words = editorWords(ui)
  const role: PanelRole = session.account.administrator ? 'administrator' : entry.meta.creator === session.account.id ? 'creator' : 'collaborator'
  const authors = authorsOf(entry.meta, accounts)
  const logoAlt = draft.manifest.theme?.logo ? shown(draft.manifest.theme.logo.alt, lang, 'theme.logo.alt', true) : null
  const version = draft.manifest.metadata.version
  const versionLabel = version && version !== '0' ? `${ui.version} ${version}` : undefined

  const search = searchParams ? await searchParams : {}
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
      lang={lang}
      languages={draft.manifest.languages}
      words={words}
      loginWords={loginWords(lang)}
      adminHref={adminHref('/admin', uiLang)}
      nodes={{}}
      revision={entry.meta.revision}
      violations={draft.advisory.filter((violation) => violation.file === 'manifest')}
      tree={{ advisory: entry.advisory.length, published: entry.published, servable: entry.servable }}
      initialBubbleShape={draft.manifest.theme?.bubbleShape}
      initialManifest={draft.manifest}
      currentAccountId={session.account.id}
    >
      <ThemeStyle tree={draft} href={adminThemeHref} revision={entry.meta.revision} editor />
      <SiteHeader
        lang={lang}
        editorUi
        className="admin-chrome editor-chrome"
        treeMark={
          <Logo
            treeId={draft.id}
            theme={draft.manifest.theme && { ...draft.manifest.theme, colours: undefined }}
            title={draft.manifest.title}
            lang={lang}
            href={adminThemeHref}
            draft
          />
        }
        controls={
          <>
            <StartPageLangSwitch
              current={lang}
              label={ui.language}
              uiLang={uiLangAttr}
              options={draft.manifest.languages.map((language) => ({
                tag: language,
                label: endonym(language),
                href: editorStartPageHref(draft, language),
              }))}
            />
            <PresenceBar />
            <SaveIndicator words={words} />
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
        <PreviewButton href={previewStartPageHref(draft, lang)} word={ui.preview} uiLang={uiLangAttr} />
      </div>
      <div className="editor-float" data-editor-ui="">
        <TodoSheet entry={entry} draft={draft} lang={lang} role={role} ui={ui} />
        <TopPanel entry={entry} draft={draft} lang={lang} role={role} accounts={accounts} labs={labs} ui={ui} panelLogo={panelLogo} onStartPagePage />
      </div>
      <main className="start-page-main flex-1 pt-8" data-start-page="">
        <noscript>
          <p className="admin-note">{ui.needsJavaScript}</p>
        </noscript>
        <StartPageEditor
          treeId={treeId}
          lang={lang}
          startPage={draft.manifest.startPage}
          rootEditorHref={rootEditorHref}
          imagesPrefix={adminImageHref(treeId, '')}
          authorsLine={authors.length > 0 ? ui.byAuthors(authors) : undefined}
          labName={logoAlt?.value || undefined}
          versionLabel={versionLabel}
          uiLang={uiLangAttr}
          words={{
            startPage: ui.startPage,
            startTree: ui.startTree,
            enableStartPage: ui.enableStartPage,
            disableStartPage: ui.disableStartPage,
            startPageButtonLabel: ui.startPageButtonLabel,
            startPageCoverImage: ui.startPageCoverImage,
            editSteps: ui.editSteps,
            uploadCoverImage: ui.uploadCoverImage,
            replaceCoverImage: ui.replaceCoverImage,
            removeCoverImage: ui.removeCoverImage,
            startPageHint: ui.startPageHint,
            title: ui.title,
            placeholderTitle: ui.placeholderTitle,
            placeholderText: ui.placeholderText,
            imageDescription: ui.imageDescription,
            placeholderImageDescription: ui.placeholderImageDescription,
            credit: ui.credit,
            placeholderCredit: ui.placeholderCredit,
            characters: ui.characters,
            fileTooLarge: ui.fileTooLarge,
            fileTypeRefused: ui.fileTypeRefused,
            requestFailed: ui.requestFailed,
            preview: ui.preview,
          }}
        />
      </main>
      <Disclaimer lang={lang} />
    </Editor>
  )
}
