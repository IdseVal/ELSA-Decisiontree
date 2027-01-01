import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { ADMIN_ENV, buildDataDir, login } from './admin.ts'
import { BASE_PORT, serveStore, stopServers } from './serve.ts'

const repo = fileURLToPath(new URL('../..', import.meta.url))
const SHOTS = process.env.ELSA_SHOTS === '1' ? path.join(repo, 'docs', 'screenshots', 'issue-203') : path.join(repo, 'tests', 'browser', '.results', 'shots')
const PORT = BASE_PORT + 195

const ANNA = { email: 'anna@example.org', name: 'Anna', password: 'annas first password' }

const LANGUAGES = [
  { lang: 'en', query: '', backLabel: 'Back', newTree: 'New tree' },
  { lang: 'nl', query: '?lang=nl', backLabel: 'Terug', newTree: 'Nieuwe boom' },
] as const

const TREES = [
  { editor: '/admin/trees/hidden-draft/full', mark: '.tree-title' },
  { editor: '/admin/trees/ai-act-example/start', mark: 'img.logo' },
] as const

let origin: string

test.beforeAll(async () => {
  await mkdir(SHOTS, { recursive: true })
  const dir = await buildDataDir({
    trees: [
      { folder: path.join(repo, 'tests', 'fixtures', 'full-node'), id: 'hidden-draft', hidden: true, creator: ANNA.email },
      { folder: path.join(repo, 'trees', 'ai-act-example'), creator: ANNA.email },
    ],
    accounts: [ANNA],
  })
  origin = await serveStore(dir, PORT, ADMIN_ENV)
})

test.afterAll(async () => {
  await stopServers()
})

async function loggedIn(browser: Browser, width = 1280, height = 640): Promise<Page> {
  const page = await (await browser.newContext({ viewport: { width, height } })).newPage()
  expect((await login(page, origin, ANNA.email, ANNA.password)).status).toBe(204)
  return page
}

for (const { lang, query, backLabel, newTree } of LANGUAGES) {
  test(`the editor header starts with clickable ELSA Decisiontree brand before the Tree mark, with separate top-left Back button in ${lang}`, async ({ browser }) => {
    const page = await loggedIn(browser)
    for (const { editor, mark } of TREES) {
      await page.goto(`${origin}${editor}${query}`)
      const bar = page.locator('header.editor-chrome')
      await expect(bar.locator('.back-to-overview')).toHaveCount(0)
      await expect(bar.locator('[data-page-back]')).toHaveCount(0)

      const brand = bar.locator('[data-brand-home]')
      await expect(brand).toHaveText('ELSA Decisiontree')
      await expect(brand).toHaveAttribute('href', `/${query}`)

      const [at, tree] = [(await brand.boundingBox())!, (await bar.locator(mark).boundingBox())!]
      expect(at.x + at.width, `${editor}: brand ends before Tree mark starts`).toBeLessThan(tree.x)

      const back = page.locator('[data-page-back]')
      await expect(back).toBeVisible()
      await expect(back).toContainText(backLabel)
      await expect(back).toHaveAttribute('href', `/admin${query}`)
    }
  })

  test(`the top-left Back button leads from the editor to /admin with its + tile, in ${lang}`, async ({ browser }) => {
    const page = await loggedIn(browser)
    await page.goto(`${origin}/admin/trees/hidden-draft/full/does-not-apply${query}`)
    await page.locator('[data-page-back]').click()

    await expect(page).toHaveURL(`${origin}/admin${query}`)
    await expect(page.locator('html')).toHaveAttribute('lang', lang)
    const plus = page.locator('.tile--new')
    await expect(plus).toHaveText(`+${newTree}`)
    await expect(plus).toHaveAttribute('href', new RegExp(`^/admin/new`))
    await expect(page.locator('.tile[data-tree="hidden-draft"]')).toBeVisible()
  })
}
