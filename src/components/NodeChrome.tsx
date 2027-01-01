import type { ReactNode } from 'react'
import { chrome, chromeLang } from '../chrome.ts'
import type { EditMode } from '../editor/mode.ts'
import type { ThemeHref } from '../theme.ts'
import type { Readable } from '../tree/loader.ts'
import { canonicalHref, type PageAddress } from '../url.ts'
import { Authors } from './Authors.tsx'
import { LanguageSwitch } from './LanguageSwitch.tsx'
import { Logo } from './Logo.tsx'
import { PreviewBackLink } from './PreviewBackLink.tsx'
import { ShareButton, type ShareWords } from './ShareButton.tsx'
import { SiteHeader } from './SiteHeader.tsx'
import { ToEditor } from './ToEditor.tsx'

export function NodeChrome({
  tree,
  address,
  authors,
  shareAndEditor,
  edit,
  themeHref,
  previewBackHref,
  logout,
}: {
  tree: Pick<Readable, 'id' | 'manifest'>
  address: PageAddress
  authors: string[]
  shareAndEditor: boolean
  edit?: EditMode
  themeHref?: ThemeHref
  previewBackHref?: string
  logout?: ReactNode
}) {
  const lang = address.lang
  const ui = chrome(lang)
  const uiLang = chromeLang(lang)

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
          <LanguageSwitch address={address} languages={tree.manifest.languages} edit={edit} />
          {shareAndEditor && (
            <>
              <ShareButton ui={shareWords(lang)} uiLang={uiLang} canonicalHref={canonicalHref(address)} />
              <ToEditor lang={lang} />
            </>
          )}
          {previewBackHref && (
            <PreviewBackLink
              fallbackHref={previewBackHref}
              label={ui.backToEditor}
              uiLang={uiLang}
            />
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
