import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { chrome, chromeLanguage, shown } from '../../../chrome.ts'
import { PageBackButton } from '../../../components/PageBackButton.tsx'
import { StartPage } from '../../../components/StartPage.tsx'
import { ThemeStyle } from '../../../components/ThemeStyle.tsx'
import { baseUrl, store } from '../../../config.ts'
import { graphScript, startPageGraph } from '../../../findability/jsonld.ts'
import { plainDescription } from '../../../markdown.ts'
import { resolvePageBackTarget } from '../../../navigation/back-context.ts'
import { requestBackContext } from '../../../navigation/request-back.ts'
import {
  absolute,
  contentLanguage,
  datasetHref,
  overviewHref,
  rootHref,
  startPageAddressSet,
  startPageHref,
} from '../../../url.ts'

export const dynamic = 'force-dynamic'

interface Props {
  params: Promise<{ lang: string; tree: string }>
}

export default async function TreeRoot({ params }: Props) {
  const { lang: segment, tree: treeId } = await params
  const currentStore = await store()
  const tree = currentStore.published(treeId)
  if (!tree) notFound()
  if (!tree.manifest.startPage) redirect(rootHref(tree, segment))

  const lang = contentLanguage(tree, segment)
  const root = await tree.getNode(tree.manifest.root)
  if (!root) notFound()
  const script = graphScript(await startPageGraph(tree, root, lang, baseUrl(await headers())))
  const authors = currentStore.authors(tree.id)
  const labs = currentStore.labsOfTree(tree.id)
  const ui = chrome(lang)
  const uiLang = chromeLanguage(lang)
  const backContext = await requestBackContext()
  const backTarget = resolvePageBackTarget({
    ...backContext,
    fallbackHref: overviewHref(uiLang),
    fallbackLabel: ui.backTo(ui.toOverview),
    returnLabel: ui.back,
    context: 'public',
  })

  return (
    <>
      {script !== null && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: script }} />}
      <ThemeStyle tree={tree} />
      <StartPage
        tree={tree}
        lang={lang}
        authors={authors}
        labs={labs}
        overviewHref={overviewHref(uiLang)}
        startHref={rootHref(tree, lang)}
        langHref={(language) => startPageHref(tree, language)}
        shareAndEditor
        pageBack={<PageBackButton href={backTarget.href} lang={lang} ariaLabel={backTarget.ariaLabel} />}
      />
    </>
  )
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang: segment, tree: treeId } = await params
  const tree = (await store()).published(treeId)
  if (!tree || !tree.manifest.startPage) return {}

  const lang = contentLanguage(tree, segment)
  const base = baseUrl(await headers())
  const { addresses, alternates } = startPageAddressSet(tree, base)
  const startPage = tree.manifest.startPage
  const title = shown(startPage.title, lang, 'startPage.title').value || shown(tree.manifest.title, lang, 'tree.title').value || tree.id
  const description =
    shown(startPage.description, lang, 'startPage.description').value ||
    shown(tree.manifest.description ?? {}, lang, 'tree.description').value

  return {
    metadataBase: base,
    title,
    description: description ? plainDescription(description).cut : undefined,
    alternates: {
      canonical: addresses.find((entry) => entry.lang === lang)?.url,
      languages: Object.fromEntries(alternates.map(({ hreflang, url }) => [hreflang, url])),
      types: { 'application/json': absolute(datasetHref(tree.id), base) },
    },
  }
}
