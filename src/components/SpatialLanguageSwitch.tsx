'use client'

import { chrome, chromeLang } from '../chrome.ts'
import { PUBLIC_LINKS, type PageAddress } from '../url.ts'
import { endonym } from './language-display.ts'
import { useSpatialNavigation } from './SpatialContext.tsx'

export function SpatialLanguageSwitch({
  address,
  languages,
  hrefPrefix = '',
}: {
  address: PageAddress
  languages: readonly string[]
  hrefPrefix?: string
}) {
  const spatial = useSpatialNavigation()
  const activeAddress = spatial?.address ?? address
  const current = activeAddress.lang
  const ui = chrome(current)

  return (
    <nav className="language-switch" aria-labelledby="language-label">
      <span hidden id="language-label" lang={chromeLang(current)}>
        {ui.language}
      </span>
      <ul>
        {languages.map((language) => (
          <li key={language}>
            {language === current ? (
              <span className="language language--current" lang={language} aria-current="true">
                {endonym(language)}
              </span>
            ) : (
              <a
                className="language"
                href={`${hrefPrefix}${PUBLIC_LINKS.withLang(activeAddress, language)}`}
                lang={language}
              >
                {endonym(language)}
              </a>
            )}
          </li>
        ))}
      </ul>
    </nav>
  )
}
