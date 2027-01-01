import { chrome } from '../chrome.ts'
import { adminHref } from '../url.ts'
import { AdminChrome } from './AdminChrome.tsx'
import { Disclaimer } from './Disclaimer.tsx'
import { ThemeStyle } from './ThemeStyle.tsx'

export function Uneditable({ lang, messages }: { lang: 'en' | 'nl'; messages: string[] }) {
  const ui = chrome(lang)
  return (
    <>
      <ThemeStyle tree={null} />
      <AdminChrome lang={lang} account={null} website />
      <main className="admin-page admin-page--centred" lang={lang}>
        <noscript>
          <p className="admin-note">{ui.needsJavaScript}</p>
        </noscript>
        <section className="admin-card" aria-labelledby="uneditable">
          <h1 id="uneditable">{ui.notEditable}</h1>
          <ul className="admin-note">
            {messages.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
          <a className="admin-submit admin-submit--link" href={adminHref('/admin', lang)}>
            {ui.toOverview}
          </a>
        </section>
      </main>
      <Disclaimer lang={lang} />
    </>
  )
}
