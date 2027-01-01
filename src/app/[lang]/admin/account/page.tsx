import { pageSession } from '../../../../admin/authenticated.ts'
import { accountWords } from '../../../../admin/words.ts'
import { chrome, chromeLanguage } from '../../../../chrome.ts'
import { AdminChrome } from '../../../../components/AdminChrome.tsx'
import { Disclaimer } from '../../../../components/Disclaimer.tsx'
import { LoginPage } from '../../../../components/LoginPage.tsx'
import { PageBackButton } from '../../../../components/PageBackButton.tsx'
import { ThemeStyle } from '../../../../components/ThemeStyle.tsx'
import { store } from '../../../../config.ts'
import { AccountForms } from '../../../../editor/AccountForms.tsx'
import { resolvePageBackTarget } from '../../../../navigation/back-context.ts'
import { requestBackContext } from '../../../../navigation/request-back.ts'
import { adminHref } from '../../../../url.ts'

export const dynamic = 'force-dynamic'

export default async function AccountPage({
  params,
  searchParams,
}: {
  params: Promise<{ lang: string }>
  searchParams?: Promise<{ from?: string | string[] }>
}) {
  const lang = chromeLanguage((await params).lang)
  const session = await pageSession()
  if (!session) return <LoginPage lang={lang} />
  const { id, name, email, administrator, labId } = session.account
  const ui = chrome(lang)
  const labName = labId ? ((await store()).labs.get(labId)?.name ?? null) : null
  const search = searchParams ? await searchParams : {}
  const backContext = await requestBackContext(search.from)
  const backTarget = resolvePageBackTarget({
    ...backContext,
    fallbackHref: adminHref('/admin', lang),
    fallbackLabel: ui.backTo(ui.editor),
    returnLabel: ui.backTo(ui.editor),
    context: 'admin',
  })

  return (
    <>
      <ThemeStyle tree={null} />
      <AdminChrome lang={lang} account={session.account} activeNav="account" website />
      <main className="admin-page admin-page--centred">
        <div className="page-back-bar">
          <PageBackButton href={backTarget.href} lang={lang} ariaLabel={backTarget.ariaLabel} editorUi />
        </div>
        <div className="admin-centred-body">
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
        </div>
      </main>
      <Disclaimer lang={lang} />
    </>
  )
}
