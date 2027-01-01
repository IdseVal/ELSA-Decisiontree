import type { ReactNode } from 'react'
import { chrome, chromeLang } from '../chrome.ts'
import type { EditMode } from '../editor/mode.ts'
import type { ThemeHref } from '../theme.ts'
import type { Readable } from '../tree/loader.ts'
import { canonicalHref, PUBLIC_LINKS, type PageAddress } from '../url.ts'
import { Authors } from './Authors.tsx'
import { LanguageSwitch } from './LanguageSwitch.tsx'
import { Logo } from './Logo.tsx'
import { ViewModeToggle, type ViewToggleWords } from './NodeViewShell.tsx'
import { ShareButton, type ShareWords } from './ShareButton.tsx'
import { SiteHeader } from './SiteHeader.tsx'
import { ToEditor } from './ToEditor.tsx'

export function NodeChrome({
  tree,
  address,
  authors,
  shareAndEditor,
  showViewToggle = false,
  edit,
  themeHref,
  viewToggle,
  previewBackHref,
  logout,
}: {
  tree: Pick<Readable, 'id' | 'manifest'>
  address: PageAddress
  authors: string[]
  overview?: string
  shareAndEditor: boolean
  showViewToggle?: boolean
  edit?: EditMode
  themeHref?: ThemeHref
  viewToggle?: ReactNode
  previewBackHref?: string
  logout?: ReactNode
}) {
  const lang = address.lang
  const ui = chrome(lang)
  const uiLang = chromeLang(lang)
  const links = edit?.links ?? PUBLIC_LINKS
  const toggle =
    viewToggle ??
    (showViewToggle ? (
      <ViewModeToggle baseHref={links.node(address)} words={viewToggleWords(lang)} uiLang={uiLang} />
    ) : null)

  return (
    <SiteHeader
      lang={lang}
      className={logout ? 'node-chrome preview-chrome' : 'node-chrome'}
      treeMark={
        <Logo
          treeId={tree.id}
          theme={tree.manifest.theme}
          title={tree.manifest.title}
          lang={lang}
          href={themeHref}
          draft={edit !== undefined}
        />
      }
      authors={<Authors names={authors} lang={lang} />}
      controls={
        <>
          <div className="view-toggle-slot" data-view-toggle-slot="">
            {toggle}
          </div>
          <LanguageSwitch address={address} languages={tree.manifest.languages} edit={edit} />
          {shareAndEditor && (
            <>
              <ShareButton ui={shareWords(lang)} uiLang={uiLang} canonicalHref={canonicalHref(address)} />
              <ToEditor lang={lang} />
            </>
          )}
          {previewBackHref && (
            <a
              className="admin-link preview-editor-link"
              href={previewBackHref}
              lang={uiLang}
              data-editor-ui=""
            >
              {ui.backToEditor}
            </a>
          )}
        </>
      }
      logout={logout}
    />
  )
}

function shareWords(lang: string): ShareWords {
  const { share, copied, copyFailed } = chrome(lang)
  return { share, copied, copyFailed }
}

function viewToggleWords(lang: string): ViewToggleWords {
  const { bubbleView, graphView, graphViewSwitch } = chrome(lang)
  return { bubbleView, graphView, graphViewSwitch }
}
