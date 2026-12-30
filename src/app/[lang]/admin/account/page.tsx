import { pageSession } from '../../../../admin/authenticated.ts'
import { accountWords } from '../../../../admin/words.ts'
import { chrome, chromeLanguage } from '../../../../chrome.ts'
import { AdminChrome } from '../../../../components/AdminChrome.tsx'
import { Disclaimer } from '../../../../components/Disclaimer.tsx'
import { LoginPage } from '../../../../components/LoginPage.tsx'
import { ThemeStyle } from '../../../../components/ThemeStyle.tsx'
import { store } from '../../../../config.ts'
import { AccountForms } from '../../../../editor/AccountForms.tsx'

export const dynamic = 'force-dynamic'

export default async function AccountPage({ params }: { params: Promise<{ lang: string }> }) {
  const lang = chromeLanguage((await params).lang)
  const session = await pageSession()
  if (!session) return <LoginPage lang={lang} />
  const { id, name, email, administrator, labId } = session.account
  const ui = chrome(lang)
  const labName = labId ? ((await store()).labs.get(labId)?.name ?? null) : null
  return (
    <>
      <ThemeStyle tree={null} />
      <AdminChrome lang={lang} account={session.account} back />
      <main className="admin-page admin-page--centred">
        <noscript>
          <p className="admin-note">{ui.needsJavaScript}</p>
        </noscript>
        <AccountForms
          id={id}
          name={name}
          email={email}
          emailLine={email === null ? ui.noEmail : ui.signedInWith(email)}
          labLine={labName === null ? ui.yourLabNone : ui.yourLab(labName)}
          administrator={administrator}
          words={accountWords(lang)}
        />
      </main>
      <Disclaimer lang={lang} />
    </>
  )
}
