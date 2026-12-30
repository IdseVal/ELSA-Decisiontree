/**
 * `sitemap.xml` generator (docs/specs/application.md 16.2):
 * lists overview addresses, Starting Pages when enabled, and every Node canonical URL
 * per declared language with matching `hreflang` alternates.
 */
import type { Tree } from '../tree/loader.ts'
import { addressSet, overviewAddressSet, startPageAddressSet, type AddressSet } from '../url.ts'

const SITEMAP_NS = 'http://www.sitemaps.org/schemas/sitemap/0.9'
const XHTML_NS = 'http://www.w3.org/1999/xhtml'
const MAX_URLS = 50_000

export function lastmodDate(tree: Tree, now: Date = new Date()): string | null {
  const modified = tree.lastModified
  if (!modified || Number.isNaN(modified.getTime()) || modified.getTime() > now.getTime()) return null
  return modified.toISOString().slice(0, 10)
}

export function sitemapXml(trees: Tree[], base: URL, now: Date = new Date()): string {
  const overview = overviewAddressSet(base)
  const count =
    overview.addresses.length +
    trees.reduce(
      (sum, tree) =>
        sum + (tree.nodeIds().length + (tree.manifest.startPage ? 1 : 0)) * tree.manifest.languages.length,
      0,
    )
  if (count > MAX_URLS) {
    throw new Error(`sitemap.xml would hold ${count} URLs; the protocol allows ${MAX_URLS} (application.md 16.2)`)
  }

  const urls = [
    ...entries(overview, null),
    ...trees.flatMap((tree) => {
      const lastmod = lastmodDate(tree, now)
      const startUrls = tree.manifest.startPage ? entries(startPageAddressSet(tree, base), lastmod) : []
      const nodeUrls = tree.nodeIds().flatMap((id) => entries(addressSet(tree, id, base), lastmod))
      return [...startUrls, ...nodeUrls]
    }),
  ]

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<urlset xmlns="${SITEMAP_NS}" xmlns:xhtml="${XHTML_NS}">`,
    ...urls,
    '</urlset>',
    '',
  ].join('\n')
}

function entries({ addresses, alternates }: AddressSet, lastmod: string | null): string[] {
  const links = alternates.map(
    ({ hreflang, url }) => `    <xhtml:link rel="alternate" hreflang="${escape(hreflang)}" href="${escape(url)}"/>`,
  )
  return addresses.map(({ url }) =>
    [`  <url>`, `    <loc>${escape(url)}</loc>`, ...(lastmod ? [`    <lastmod>${escape(lastmod)}</lastmod>`] : []), ...links, `  </url>`].join('\n'),
  )
}

function escape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}
