import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { chrome, chromeLanguage } from '../../chrome.ts'
import { Disclaimer } from '../../components/Disclaimer.tsx'
import { ChromeLanguageSwitch } from '../../components/LanguageSwitch.tsx'
import { Overview } from '../../components/Overview.tsx'
import { SiteHeader } from '../../components/SiteHeader.tsx'
import { ThemeStyle } from '../../components/ThemeStyle.tsx'
import { ToEditor } from '../../components/ToEditor.tsx'
import { baseUrl, store } from '../../config.ts'
import { buildDiscoveryFacets, buildDiscoveryItem, parseDiscoveryQuery } from '../../discovery.ts'
import { contentLanguage, overviewAddressSet, overviewHref } from '../../url.ts'

export const dynamic = 'force-dynamic'

export default async function Home({
  params,
  searchParams,
}: {
  params: Promise<{ lang: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const lang = chromeLanguage((await params).lang)
  const rawSearch = await searchParams
  const served = await store()
  const entries = served.publishedIds().map((id) => {
    const tree = served.published(id)!
    const shown = contentLanguage(tree, lang)
    const authors = served.authorsOfTree(tree.id)
    const labs = served.labsOfTree(tree.id)
    const panelLogo = served.panelLogoOfTree(tree.id)
    return { tree, shown, authors, labs, panelLogo }
  })

  const facets = buildDiscoveryFacets(
    entries.map(({ tree, shown, authors, labs }) => ({
      authors,
      labs,
      languages: tree.manifest.languages,
      tags: tree.manifest.tags,
      shown,
    })),
    lang,
  )
  const initialQuery = parseDiscoveryQuery(rawSearch, facets)

  return (
    <>
      <ThemeStyle tree={null} />
      <SiteHeader
        lang={lang}
        controls={
          <>
            <ChromeLanguageSwitch lang={lang} href={overviewHref} />
            <ToEditor lang={lang} />
          </>
        }
      />
      <main className="overview-page">
        <h1 className="sr-only" id="site-title">
          {chrome(lang).siteTitle}
        </h1>
        <Overview
          tiles={entries.map(({ tree, shown, authors, labs, panelLogo }) => ({
            tree,
            authors: authors.map((author) => author.name),
            labs,
            panelLogo,
            discovery: buildDiscoveryItem({
              treeId: tree.id,
              manifest: tree.manifest,
              shown,
              authors,
              labs,
            }),
          }))}
          lang={lang}
          discovery={{ facets, initialQuery }}
        />
      </main>
      <Disclaimer lang={lang} />
    </>
  )
}

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const lang = chromeLanguage((await params).lang)
  const ui = chrome(lang)
  const base = baseUrl(await headers())
  const { addresses, alternates } = overviewAddressSet(base)
  return {
    metadataBase: base,
    title: ui.siteTitle,
    description: ui.siteDescription,
    alternates: {
      canonical: addresses.find((address) => address.lang === lang)?.url,
      languages: Object.fromEntries(alternates.map(({ hreflang, url }) => [hreflang, url])),
    },
  }
}
