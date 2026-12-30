import { forbidden } from 'next/navigation'
import { pageSession } from '../../../../admin/authenticated.ts'
import { labWords } from '../../../../admin/words.ts'
import { chrome, chromeLanguage } from '../../../../chrome.ts'
import { AdminChrome } from '../../../../components/AdminChrome.tsx'
import { Disclaimer } from '../../../../components/Disclaimer.tsx'
import { LoginPage } from '../../../../components/LoginPage.tsx'
import { ThemeStyle } from '../../../../components/ThemeStyle.tsx'
import { store } from '../../../../config.ts'
import { LabsList, type LabRow } from '../../../../editor/LabsList.tsx'

export const dynamic = 'force-dynamic'

export default async function LabsPage({ params }: { params: Promise<{ lang: string }> }) {
  const lang = chromeLanguage((await params).lang)
  const session = await pageSession()
  if (!session) return <LoginPage lang={lang} />
  if (!session.account.administrator) forbidden()
  const ui = chrome(lang)
  const labs: LabRow[] = (await store()).labs.adminAll().map((lab) => ({
    id: lab.id,
    name: lab.name,
    image: lab.image,
    imageHref: lab.imageHref,
    active: lab.active,
    accountCount: lab.accountCount,
    treeCount: lab.treeCount,
    confirmDelete: ui.confirmDeleteLab(lab.name),
  }))
  return (
    <>
      <ThemeStyle tree={null} />
      <AdminChrome lang={lang} account={session.account} back />
      <main className="admin-page">
        <h1 className="admin-heading">{ui.labs}</h1>
        <noscript>
          <p className="admin-note">{ui.needsJavaScript}</p>
        </noscript>
        <LabsList labs={labs} words={labWords(lang)} />
      </main>
      <Disclaimer lang={lang} />
    </>
  )
}
