import { pageSession } from '../../../../admin/authenticated.ts'
import { newTreeWords } from '../../../../admin/words.ts'
import { chrome, chromeLanguage } from '../../../../chrome.ts'
import { AdminChrome } from '../../../../components/AdminChrome.tsx'
import { Disclaimer } from '../../../../components/Disclaimer.tsx'
import { LoginPage } from '../../../../components/LoginPage.tsx'
import { PageBackButton } from '../../../../components/PageBackButton.tsx'
import { ThemeStyle } from '../../../../components/ThemeStyle.tsx'
import { NewTreeForm } from '../../../../editor/NewTreeForm.tsx'
import { resolvePageBackTarget } from '../../../../navigation/back-context.ts'
import { requestBackContext } from '../../../../navigation/request-back.ts'
import { adminHref } from '../../../../url.ts'

export const dynamic = 'force-dynamic'

export default async function NewTreePage({
  params,
  searchParams,
}: {
  params: Promise<{ lang: string }>
  searchParams?: Promise<{ from?: string | string[] }>
}) {
  const lang = chromeLanguage((await params).lang)
  const session = await pageSession()
  if (!session) return <LoginPage lang={lang} />
  const ui = chrome(lang)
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
      <AdminChrome lang={lang} account={session.account} website />
      <main className="admin-page">
        <div className="page-back-bar">
          <PageBackButton href={backTarget.href} lang={lang} ariaLabel={backTarget.ariaLabel} editorUi />
        </div>
        <noscript>
          <p className="admin-note">{ui.needsJavaScript}</p>
        </noscript>
        <div className="admin-scroll" data-scroll-box="" tabIndex={0} aria-labelledby="new-tree">
          <NewTreeForm lang={lang} words={newTreeWords(lang)} />
        </div>
      </main>
      <Disclaimer lang={lang} />
    </>
  )
}
