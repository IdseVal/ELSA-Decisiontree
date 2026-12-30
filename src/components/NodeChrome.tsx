import type { ReactNode } from 'react'
import { chrome, chromeLang } from '../chrome.ts'
import type { EditMode } from '../editor/mode.ts'
import type { ThemeHref } from '../theme.ts'
import type { Readable } from '../tree/loader.ts'
import { canonicalHref, PUBLIC_LINKS, type PageAddress } from '../url.ts'
import { Authors } from './Authors.tsx'
import { BackToOverview } from './BackToOverview.tsx'
import { LanguageSwitch } from './LanguageSwitch.tsx'
import { Logo } from './Logo.tsx'
import { ViewModeToggle, type ViewToggleWords } from './NodeViewShell.tsx'
import { ShareButton, type ShareWords } from './ShareButton.tsx'
import { ToEditor } from './ToEditor.tsx'

export function NodeChrome({
  tree,
  address,
  authors,
  overview,
  shareAndEditor,
  showViewToggle = false,
  edit,
  themeHref,
  viewToggle,
}: {
  tree: Pick<Readable, 'id' | 'manifest'>
  address: PageAddress
  authors: string[]
  overview: string
  shareAndEditor: boolean
  showViewToggle?: boolean
  edit?: EditMode
  themeHref?: ThemeHref
  viewToggle?: ReactNode
}) {
  const lang = address.lang
  const links = edit?.links ?? PUBLIC_LINKS
  const toggle =
    viewToggle ??
    (showViewToggle ? (
      <ViewModeToggle baseHref={links.node(address)} words={viewToggleWords(lang)} uiLang={chromeLang(lang)} />
    ) : null)
  return (
    <header className="page-chrome node-chrome">
      <div className="page-brand">
        <BackToOverview href={overview} lang={lang} />
        <Logo treeId={tree.id} theme={tree.manifest.theme} title={tree.manifest.title} lang={lang} href={themeHref} draft={edit !== undefined} />
      </div>
      <Authors names={authors} lang={lang} />
      <div className="page-controls">
        <div className="view-toggle-slot" data-view-toggle-slot="">
          {toggle}
        </div>
        <LanguageSwitch address={address} languages={tree.manifest.languages} edit={edit} />
        {shareAndEditor && (
          <>
            <ShareButton
              ui={shareWords(lang)}
              uiLang={chromeLang(lang)}
              canonicalHref={canonicalHref(address)}
            />
            <ToEditor lang={lang} />
          </>
        )}
      </div>
    </header>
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
