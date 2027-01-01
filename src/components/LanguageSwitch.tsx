'use client'

import { chrome, CHROME_LANGUAGES, chromeLang, type ChromeLanguage } from '../chrome.ts'
import type { EditMode } from '../editor/mode.ts'
import { PUBLIC_LINKS, type PageAddress } from '../url.ts'
import { useSpatialNavigation } from './SpatialContext.tsx'

/**
 * The name of a language in that language itself -- `nl` reads "Nederlands", not "Dutch" --
 * so a reader recognises their own without first knowing the one on screen. The names are
 * the platform's own CLDR data; a tag the platform does not know is shown as the tag, which
 * is still something a reader of a third-party Tree can act on (core document section 9).
 */
export function endonym(tag: string): string {
  try {
    return new Intl.DisplayNames([tag], { type: 'language' }).of(tag) ?? tag
  } catch {
    return tag
  }
}

export function LanguageSwitch({
  address,
  languages,
  edit,
}: {
  address: PageAddress
  languages: readonly string[]
  edit?: EditMode
}) {
  const spatial = useSpatialNavigation()
  const activeAddress = spatial?.address ?? address
  const links = edit?.links ?? PUBLIC_LINKS
  return (
    <Switch
      current={activeAddress.lang}
      languages={languages}
      href={(language) => links.withLang(activeAddress, language)}
    />
  )
}

/**
 * **[#134]** The switch of a page whose words are all chrome -- the overview, the 404 page
 * (24.3): the chrome's own languages, each a link `href` builds for that page.
 */
export function ChromeLanguageSwitch({ lang, href }: { lang: ChromeLanguage; href: (lang: ChromeLanguage) => string }) {
  return <Switch current={lang} languages={CHROME_LANGUAGES} href={(language) => href(language as ChromeLanguage)} />
}

function Switch({
  current,
  languages,
  href,
}: {
  /** The language on screen. */
  current: string
  languages: readonly string[]
  href: (language: string) => string
}) {
  const ui = chrome(current)

  return (
    <nav className="language-switch" aria-labelledby="language-label">
      {/* The name of the region is chrome and may be in another language than the language
          names under it, each of which is in its own. Only a referenced element can say so. */}
      <span hidden id="language-label" lang={chromeLang(current)}>
        {ui.language}
      </span>
      <ul>
        {languages.map((language) => (
          <li key={language}>
            {language === current ? (
              // Where the reader already is: named, so they can see which language this is,
              // but not a link to the page they are looking at.
              <span className="language language--current" lang={language} aria-current="true">
                {endonym(language)}
              </span>
            ) : (
              <a className="language" href={href(language)} lang={language}>
                {endonym(language)}
              </a>
            )}
          </li>
        ))}
      </ul>
    </nav>
  )
}
