import { headers } from 'next/headers'
import type { ReactNode } from 'react'
import { draftLang } from '../../admin/draft-lang.ts'
import { chromeLanguage } from '../../chrome.ts'
import { MotionProvider } from '../../components/ui/MotionPrimitives.tsx'
import { store } from '../../config.ts'
import { contentLanguage, parseUrl, REQUEST_PATH_HEADER, requested } from '../../url.ts'
import './globals.css'

export default async function RootLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ lang: string }>
}) {
  const [{ lang }, request] = await Promise.all([params, headers()])
  return (
    <html lang={await htmlLang(requested(request.get(REQUEST_PATH_HEADER)).path, lang)}>
      <body>
        <MotionProvider>{children}</MotionProvider>
      </body>
    </html>
  )
}

async function htmlLang(path: string, lang: string): Promise<string> {
  const segments = path.split('/').filter((segment) => segment !== '')
  const [first, second, ...rest] = segments
  if (first === 'admin' && (second === 'trees' || second === 'preview')) return draftLang(`/${rest.join('/')}`, lang)
  const treeId = first
  const tree = treeId ? (await store()).published(treeId) : null
  if (!tree) return chromeLanguage(lang)
  if (segments.length === 1 && tree.manifest.startPage) return contentLanguage(tree, lang)
  const address = parseUrl(path, lang, tree)
  return address ? address.lang : chromeLanguage(lang)
}
