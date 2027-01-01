import { pageSession } from '../../../admin/authenticated.ts'
import { chrome, chromeLanguage } from '../../../chrome.ts'
import { AdminChrome } from '../../../components/AdminChrome.tsx'
import { Disclaimer } from '../../../components/Disclaimer.tsx'
import { LoginPage } from '../../../components/LoginPage.tsx'
import { Overview } from '../../../components/Overview.tsx'
import type { TileState } from '../../../components/Tile.tsx'
import { ThemeStyle } from '../../../components/ThemeStyle.tsx'
import { store } from '../../../config.ts'
import { withFromParam } from '../../../navigation/back-context.ts'
import { requestBackContext } from '../../../navigation/request-back.ts'
import { authorsOf } from '../../../store/authors.ts'
import type { TreeEntry } from '../../../store/drafts.ts'
import { adminHref, editorRootHref } from '../../../url.ts'

export const dynamic = 'force-dynamic'

export default async function AdminHome({ params }: { params: Promise<{ lang: string }> }) {
  const lang = chromeLanguage((await params).lang)
  const session = await pageSession()
  if (!session) return <LoginPage lang={lang} website />
  const served = await store()
  const own = served.drafts.list(session.account).sort((a, b) => (a.id < b.id ? -1 : 1))
  const ownIds = new Set(own.map((entry) => entry.id))
  const others = served.publishedIds().filter((id) => !ownIds.has(id))
  const tiles = [
    ...own.map((entry) => {
      const logoState = served.drafts.panelLogoState(session.account, entry.id)
      return {
        tree: entry,
        href: entry.manifest ? editorRootHref({ id: entry.id, manifest: entry.manifest }, lang) : `/admin/trees/${entry.id}`,
        state: stateOf(entry),
        authors: authorsOf(entry.meta, served.accounts),
        labs: logoState.participatingLabs,
        panelLogo: logoState.resolved,
      }
    }),
    ...others.map((id) => ({
      tree: served.published(id)!,
      state: 'published' as const,
      authors: served.authors(id),
      labs: served.labsOfTree(id),
      panelLogo: served.panelLogoOfTree(id),
    })),
  ]
  const { currentPath } = await requestBackContext()
  return (
    <>
      <ThemeStyle tree={null} />
      <AdminChrome lang={lang} account={session.account} activeNav="admin" website />
      <main className="overview-page">
        <noscript>
          <p className="admin-note">{chrome(lang).needsJavaScript}</p>
        </noscript>
        <h1 hidden id="site-title">
          {chrome(lang).siteTitle}
        </h1>
        <Overview
          tiles={tiles}
          lang={lang}
          newTreeHref={withFromParam(adminHref('/admin/new', lang), currentPath)}
        />
      </main>
      <Disclaimer lang={lang} />
    </>
  )
}

function stateOf(entry: TreeEntry): TileState {
  if (!entry.published) return 'hidden'
  return entry.servable ? 'published' : 'notServable'
}
