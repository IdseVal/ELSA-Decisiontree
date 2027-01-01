import { chrome, chromeLang } from '../chrome.ts'
import type { EditMode } from '../editor/mode.ts'
import type { ThemeHref } from '../theme.ts'
import type { Readable } from '../tree/loader.ts'
import { canonicalHref, type PageAddress } from '../url.ts'
import { Authors } from './Authors.tsx'
import { BackToOverview } from './BackToOverview.tsx'
import { LanguageSwitch } from './LanguageSwitch.tsx'
import { Logo } from './Logo.tsx'
import { ShareButton, type ShareWords } from './ShareButton.tsx'
import { ToEditor } from './ToEditor.tsx'

export function NodeChrome({
  tree,
  address,
  authors,
  overview,
  shareAndEditor,
  edit,
  themeHref,
}: {
  tree: Pick<Readable, 'id' | 'manifest'>
  address: PageAddress
  authors: string[]
  overview: string
  shareAndEditor: boolean
  edit?: EditMode
  themeHref?: ThemeHref
}) {
  const lang = address.lang
  return (
    <header className="page-chrome node-chrome">
      <div className="page-brand">
        <BackToOverview href={overview} lang={lang} />
        <Logo
          treeId={tree.id}
          theme={tree.manifest.theme}
          title={tree.manifest.title}
          lang={lang}
          href={themeHref}
          draft={edit !== undefined}
        />
      </div>
      <Authors names={authors} lang={lang} />
      <div className="page-controls">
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
