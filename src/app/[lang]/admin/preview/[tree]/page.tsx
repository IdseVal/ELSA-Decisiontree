import type { Metadata } from 'next'
import { forbidden, notFound, redirect } from 'next/navigation'
import { pageSession } from '../../../../../admin/authenticated.ts'
import { previewDraft } from '../../../../../admin/preview.ts'
import { chrome, chromeLang, chromeLanguage } from '../../../../../chrome.ts'
import { LoginPage } from '../../../../../components/LoginPage.tsx'
import { StartPage } from '../../../../../components/StartPage.tsx'
import { ThemeStyle } from '../../../../../components/ThemeStyle.tsx'
import { Uneditable } from '../../../../../components/Uneditable.tsx'
import { store } from '../../../../../config.ts'
import { editorLinks, editorStartPageHref, previewLinks, previewStartPageHref } from '../../../../../editor/links.ts'
import { authorsOf } from '../../../../../store/authors.ts'
import { isStoreError } from '../../../../../store/errors.ts'
import type { Draft } from '../../../../../tree/loader.ts'
import { adminHref, adminImageHref, adminThemeHref, contentLanguage } from '../../../../../url.ts'

export const dynamic = 'force-dynamic'

interface Props {
  params: Promise<{ lang: string; tree: string }>
}

export default async function PreviewRoot({ params }: Props) {
  const { lang: segment, tree: treeId } = await params
  const session = await pageSession()
  if (!session) return <LoginPage lang={chromeLanguage(segment)} />
  const { drafts, accounts } = await store()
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
  const entry = drafts.entry(session.account, treeId)
  const rootPreviewHref = previewLinks().node({
    treeId,
    trail: [],
    nodeId: draft.manifest.root,
    lang,
    defaultLang: draft.manifest.defaultLanguage,
  })
  const rootEditorHref = editorLinks().node({
    treeId,
    trail: [],
    nodeId: draft.manifest.root,
    lang,
    defaultLang: draft.manifest.defaultLanguage,
  })

  if (entry.published) {
    redirect(draft.manifest.startPage ? editorStartPageHref(draft, lang) : rootEditorHref)
  }

  if (!draft.manifest.startPage) {
    redirect(rootPreviewHref)
  }

  const shown = previewDraft(draft, lang)
  const ui = chrome(lang)

  return (
    <>
      <ThemeStyle tree={shown} href={adminThemeHref} editor />
      <StartPage
        tree={shown}
        lang={lang}
        authors={authorsOf(entry.meta, accounts)}
        overviewHref={adminHref('/admin', chromeLanguage(lang))}
        startHref={rootPreviewHref}
        langHref={(language) => previewStartPageHref(draft, language)}
        shareAndEditor={false}
        imageUrl={adminImageHref}
        themeUrl={adminThemeHref}
        draft
        floatingAction={
          <a
            className="preview-back"
            href={editorStartPageHref(draft, lang)}
            aria-label={ui.backToEditor}
            title={ui.backToEditor}
            lang={chromeLang(lang)}
            data-editor-ui=""
          >
            <svg className="float-icon" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M2.5 13.5l.7-3.1 7.6-7.6a1.4 1.4 0 0 1 2 0l.4.4a1.4 1.4 0 0 1 0 2l-7.6 7.6-3.1.7Z" />
              <path d="M9.6 4l2.4 2.4" />
            </svg>
            <span className="float-words">{ui.backToEditor}</span>
          </a>
        }
      />
    </>
  )
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang: segment, tree: treeId } = await params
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
  if (!draft.manifest.startPage) return {}
  const lang = contentLanguage(draft, segment)
  const shown = previewDraft(draft, lang)
  const title = shown.manifest.startPage?.title[lang] || shown.manifest.title[lang]
  return title ? { title } : {}
}
