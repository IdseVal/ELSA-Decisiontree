import { headers } from 'next/headers'
import { chrome, chromeLanguage, CHROME_LANGUAGES } from '../../chrome.ts'
import { Disclaimer } from '../../components/Disclaimer.tsx'
import { ChromeLanguageSwitch } from '../../components/LanguageSwitch.tsx'
import { SiteHeader } from '../../components/SiteHeader.tsx'
import { ThemeStyle } from '../../components/ThemeStyle.tsx'
import { adminHref, overviewHref, REQUEST_PATH_HEADER, requested } from '../../url.ts'

export default async function Forbidden() {
  const asked = requested((await headers()).get(REQUEST_PATH_HEADER))
  const lang = chromeLanguage(asked.lang ?? CHROME_LANGUAGES[0])
  const ui = chrome(lang)
  return (
    <>
      <ThemeStyle tree={null} />
      <SiteHeader
        lang={lang}
        editorUi
        className="admin-chrome"
        controls={
          <>
            <ChromeLanguageSwitch lang={lang} href={(language) => adminHref(asked.path, language)} />
            <a className="admin-link" href={overviewHref(lang)}>
              {ui.website}
            </a>
          </>
        }
      />
      <main className="admin-page admin-page--centred" lang={lang}>
        <section className="admin-card" aria-labelledby="forbidden">
          <h1 id="forbidden">{ui.forbiddenTitle}</h1>
          <p className="admin-note">{ui.forbiddenText}</p>
          <a className="admin-submit admin-submit--link" href={adminHref('/admin', lang)}>
            {ui.toOverview}
          </a>
        </section>
      </main>
      <Disclaimer lang={lang} />
    </>
  )
}
