import { headers } from 'next/headers'
import { chrome, chromeLanguage, CHROME_LANGUAGES, type ChromeLanguage } from '../../chrome.ts'
import { Branch } from '../../components/Branch.tsx'
import { Disclaimer } from '../../components/Disclaimer.tsx'
import { ChromeLanguageSwitch } from '../../components/LanguageSwitch.tsx'
import { SiteHeader } from '../../components/SiteHeader.tsx'
import { ThemeStyle } from '../../components/ThemeStyle.tsx'
import { ToEditor } from '../../components/ToEditor.tsx'
import { overviewHref, REQUEST_PATH_HEADER, requested } from '../../url.ts'

export const dynamic = 'force-dynamic'

export default async function NotFound() {
  const asked = requested((await headers()).get(REQUEST_PATH_HEADER))
  const lang = chromeLanguage(asked.lang ?? CHROME_LANGUAGES[0])
  const ui = chrome(lang)
  const inLang = (language: ChromeLanguage): string =>
    language === CHROME_LANGUAGES[0] ? asked.path : `${asked.path}?lang=${language}`
  return (
    <>
      <ThemeStyle tree={null} />
      <SiteHeader
        lang={lang}
        controls={
          <>
            <ChromeLanguageSwitch lang={lang} href={inLang} />
            <ToEditor lang={lang} />
          </>
        }
      />
      <main lang={lang}>
        <article className="bubble bubble--notice">
          <div className="bubble-text">
            <h1>{ui.notFoundTitle}</h1>
            <p className="prose">{ui.notFoundText}</p>
          </div>
        </article>
        <div className="answers">
          <Branch className="answer answer--start-again" href={overviewHref(lang)} title={ui.toOverview} />
        </div>
      </main>
      <Disclaimer lang={lang} />
    </>
  )
}
