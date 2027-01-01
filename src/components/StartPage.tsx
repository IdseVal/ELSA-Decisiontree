import type { ReactNode } from 'react'
import { chrome, chromeLang, shown } from '../chrome.ts'
import { richTextToHtml } from '../markdown.ts'
import type { ThemeHref } from '../theme.ts'
import type { Readable } from '../tree/loader.ts'
import { imageHref, startPageHref, themeHref as publicThemeHref } from '../url.ts'
import { Authors } from './Authors.tsx'
import { Disclaimer } from './Disclaimer.tsx'
import { endonym } from './LanguageSwitch.tsx'
import { Logo } from './Logo.tsx'
import { PageBackButton } from './PageBackButton.tsx'
import { ShareButton } from './ShareButton.tsx'
import { SiteHeader } from './SiteHeader.tsx'
import { StartPageCover, type StartPageCoverImage } from './StartPageCover.tsx'
import { ToEditor } from './ToEditor.tsx'

export interface StartPageProps {
  tree: Pick<Readable, 'id' | 'manifest'>
  lang: string
  authors: string[]
  labs?: Array<{ name: string }>
  overviewHref: string
  startHref: string
  langHref: (language: string) => string
  shareAndEditor: boolean
  imageUrl?: (treeId: string, file: string) => string
  themeUrl?: ThemeHref
  draft?: boolean
  floatingAction?: ReactNode
  pageBack?: ReactNode
  previewBackHref?: string
  logout?: ReactNode
}

export function StartPage({
  tree,
  lang,
  authors,
  labs = [],
  overviewHref,
  startHref,
  langHref,
  shareAndEditor,
  imageUrl = imageHref,
  themeUrl = publicThemeHref,
  draft = false,
  floatingAction,
  pageBack,
  previewBackHref,
  logout,
}: StartPageProps) {
  const startPage = tree.manifest.startPage
  if (!startPage) return null

  const ui = chrome(lang)
  const uiLang = chromeLang(lang)

  const titleShown = shown(startPage.title, lang, 'startPage.title', draft)
  const fallbackTreeTitle = shown(tree.manifest.title, lang, 'tree.title', draft)
  const titleValue = titleShown.value || fallbackTreeTitle.value || tree.id
  const titleLang = titleShown.value ? titleShown.lang : fallbackTreeTitle.lang

  const descriptionShown = shown(startPage.description, lang, 'startPage.description', draft)
  const descriptionHtml = descriptionShown.value
    ? richTextToHtml(descriptionShown.value, {
        explainers: startPage.explainers,
        lang: descriptionShown.lang ?? lang,
        idPrefix: 'sp-',
        served: !draft,
      })
    : ''

  const customButton = startPage.buttonLabel
    ? shown(startPage.buttonLabel, lang, 'startPage.buttonLabel', false)
    : { value: '', lang: undefined }
  const buttonLabel = customButton.value !== '' ? customButton.value : ui.startTree
  const buttonLabelLang = customButton.value !== '' ? customButton.lang : uiLang

  const logoAlt = tree.manifest.theme?.logo
    ? shown(tree.manifest.theme.logo.alt, lang, 'theme.logo.alt', draft)
    : null
  const labBadges =
    labs.length > 0
      ? labs.map((lab) => ({ name: lab.name }))
      : logoAlt?.value
        ? [{ name: logoAlt.value, lang: logoAlt.lang }]
        : []

  const tags = (tree.manifest.tags ?? [])
    .map((tag, index) => shown(tag, lang, `tags[${index}]`, draft))
    .filter((entry) => entry.value !== '')

  let coverImage: StartPageCoverImage | undefined
  if (startPage.image) {
    const imgDesc = shown(startPage.image.description, lang, 'startPage.image.description', draft)
    coverImage = {
      href: imageUrl(tree.id, startPage.image.file),
      description: imgDesc.value,
      descriptionLang: imgDesc.lang,
      credit: startPage.image.credit,
    }
  }

  const version = tree.manifest.metadata.version
  const versionLabel = version && version !== '0' ? `${ui.version} ${version}` : undefined

  const resolvedPageBack =
    pageBack !== undefined ? (
      pageBack
    ) : (
      <PageBackButton href={overviewHref} lang={lang} ariaLabel={ui.backTo(ui.toOverview)} />
    )

  return (
    <>
      <SiteHeader
        lang={lang}
        className={logout ? 'node-chrome start-page-chrome preview-chrome' : 'node-chrome start-page-chrome'}
        treeMark={
          <Logo
            treeId={tree.id}
            theme={tree.manifest.theme}
            title={tree.manifest.title}
            lang={lang}
            href={themeUrl}
            draft={draft}
          />
        }
        authors={<Authors names={authors} lang={lang} />}
        controls={
          <>
            <nav className="language-switch" aria-labelledby="language-label">
              <span hidden id="language-label" lang={uiLang}>
                {ui.language}
              </span>
              <ul>
                {tree.manifest.languages.map((language) => (
                  <li key={language}>
                    {language === lang ? (
                      <span className="language language--current" lang={language} aria-current="true">
                        {endonym(language)}
                      </span>
                    ) : (
                      <a className="language" href={langHref(language)} lang={language}>
                        {endonym(language)}
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </nav>
            {shareAndEditor && (
              <>
                <ShareButton
                  ui={{ share: ui.share, copied: ui.copied, copyFailed: ui.copyFailed }}
                  uiLang={uiLang}
                  canonicalHref={startPageHref(tree, lang)}
                  variant="pill"
                />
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
      {floatingAction}
      <main className={floatingAction ? 'start-page-main flex-1 pt-6' : 'start-page-main flex-1'} data-start-page="">
        {resolvedPageBack && (
          <div className="page-back-bar mx-auto flex w-full max-w-[1200px] items-center justify-start px-5 pt-4 sm:px-8 lg:px-10">
            {resolvedPageBack}
          </div>
        )}
        <StartPageCover
          title={titleValue}
          titleLang={titleLang}
          descriptionHtml={descriptionHtml}
          descriptionLang={descriptionShown.lang}
          buttonLabel={buttonLabel}
          buttonLabelLang={buttonLabelLang}
          startHref={startHref}
          authorsLine={authors.length > 0 ? ui.byAuthors(authors) : undefined}
          authorsLang={uiLang}
          labs={labBadges}
          versionLabel={versionLabel}
          versionLang={uiLang}
          tags={tags}
          coverImage={coverImage}
          creditWord={ui.credit}
          enlargeWord={ui.enlarge}
          closeWord={ui.close}
          uiLang={uiLang}
        />
      </main>
      <Disclaimer lang={lang} />
    </>
  )
}
