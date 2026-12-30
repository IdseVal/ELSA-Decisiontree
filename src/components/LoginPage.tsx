import { chrome, type ChromeLanguage } from '../chrome.ts'
import { loginWords } from '../admin/words.ts'
import { LoginForm } from '../editor/LoginForm.tsx'
import { AdminChrome } from './AdminChrome.tsx'
import { Disclaimer } from './Disclaimer.tsx'
import { ThemeStyle } from './ThemeStyle.tsx'

export function LoginPage({
  lang,
  website = false,
}: {
  lang: ChromeLanguage
  website?: boolean
}) {
  const ui = chrome(lang)
  return (
    <>
      <ThemeStyle tree={null} />
      <AdminChrome lang={lang} account={null} website={website} />
      <main className="admin-page admin-page--centred">
        <section className="admin-card" aria-labelledby="sign-in">
          <h1 id="sign-in">{ui.signIn}</h1>
          <noscript>
            <p className="admin-note">{ui.needsJavaScript}</p>
          </noscript>
          <LoginForm words={loginWords(lang)} />
        </section>
        <p className="admin-help">{ui.loginHelp}</p>
      </main>
      <Disclaimer lang={lang} />
    </>
  )
}
