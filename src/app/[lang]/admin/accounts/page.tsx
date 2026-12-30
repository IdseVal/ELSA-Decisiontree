import { forbidden } from 'next/navigation'
import { pageSession } from '../../../../admin/authenticated.ts'
import { accountWords } from '../../../../admin/words.ts'
import { chrome, chromeLanguage } from '../../../../chrome.ts'
import { AdminChrome } from '../../../../components/AdminChrome.tsx'
import { Disclaimer } from '../../../../components/Disclaimer.tsx'
import { LoginPage } from '../../../../components/LoginPage.tsx'
import { ThemeStyle } from '../../../../components/ThemeStyle.tsx'
import { store } from '../../../../config.ts'
import { AccountsList, type AccountRow, type LabOption } from '../../../../editor/AccountsList.tsx'

export const dynamic = 'force-dynamic'

export default async function AccountsPage({ params }: { params: Promise<{ lang: string }> }) {
  const lang = chromeLanguage((await params).lang)
  const session = await pageSession()
  if (!session) return <LoginPage lang={lang} />
  if (!session.account.administrator) forbidden()
  const ui = chrome(lang)
  const { accounts: accountStore, labs: labStore } = await store()
  const allLabs = labStore.all()
  const labNameById = new Map(allLabs.map((lab) => [lab.id, lab.name]))
  const labs: LabOption[] = allLabs.map(({ id, name, active }) => ({ id, name, active }))
  const accounts: AccountRow[] = accountStore.all().map(({ id, name, email, active, administrator, labId }) => ({
    id,
    name,
    email,
    active,
    administrator,
    labId,
    labName: labId ? (labNameById.get(labId) ?? null) : null,
  }))
  return (
    <>
      <ThemeStyle tree={null} />
      <AdminChrome lang={lang} account={session.account} back />
      <main className="admin-page">
        <h1 className="admin-heading">{ui.accounts}</h1>
        <noscript>
          <p className="admin-note">{ui.needsJavaScript}</p>
        </noscript>
        <AccountsList accounts={accounts} labs={labs} words={accountWords(lang)} />
      </main>
      <Disclaimer lang={lang} />
    </>
  )
}
