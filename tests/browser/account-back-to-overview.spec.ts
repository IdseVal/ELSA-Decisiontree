import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { ADMIN_EMAIL, ADMIN_ENV, ADMIN_PASSWORD, buildDataDir, login } from './admin.ts'
import { BASE_PORT, serveStore, stopServers } from './serve.ts'

const repo = fileURLToPath(new URL('../..', import.meta.url))
const SHOTS = process.env.ELSA_SHOTS === '1' ? path.join(repo, 'docs', 'screenshots', 'issue-253') : path.join(repo, 'tests', 'browser', '.results', 'shots')
const PORT = BASE_PORT + 253

const ANNA = { email: 'anna@example.org', name: 'Anna', password: 'annas first password' }

const LANGUAGES = [
  { lang: 'en', query: '', backLabel: 'Back', newTree: 'New tree', logout: 'Log out' },
  { lang: 'nl', query: '?lang=nl', backLabel: 'Terug', newTree: 'Nieuwe boom', logout: 'Uitloggen' },
] as const

const PAGES = [
  { page: '/admin/account', who: 'a creator', email: ANNA.email, password: ANNA.password },
  { page: '/admin/account', who: 'the administrator', email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
  { page: '/admin/accounts', who: 'the administrator', email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
] as const

let origin: string

test.beforeAll(async () => {
  await mkdir(SHOTS, { recursive: true })
  const dir = await buildDataDir({
    trees: [{ folder: path.join(repo, 'trees', 'ai-act-example'), creator: ANNA.email }],
    accounts: [ANNA],
  })
  origin = await serveStore(dir, PORT, ADMIN_ENV)
})

test.afterAll(async () => {
  await stopServers()
})

async function loggedIn(browser: Browser, email: string, password: string, width = 1280, height = 640): Promise<Page> {
  const page = await (await browser.newContext({ viewport: { width, height } })).newPage()
  expect((await login(page, origin, email, password)).status).toBe(204)
  return page
}

for (const { lang, query, backLabel, newTree, logout } of LANGUAGES) {
  for (const { page: address, who, email, password } of PAGES) {
    test(`${address} as ${who} has zero back arrow in header, clickable brand home, Editor link, outer-right Logout, and top-left PageBackButton in ${lang}`, async ({ browser }) => {
      const page = await loggedIn(browser, email, password)
      expect((await page.goto(`${origin}${address}${query}`))?.status()).toBe(200)
      const bar = page.locator('header.page-chrome')
      await expect(bar.locator('.back-to-overview')).toHaveCount(0)
      await expect(bar.locator('[data-page-back]')).toHaveCount(0)

      const brand = bar.locator('[data-brand-home]')
      await expect(brand).toHaveText('ELSA Decisiontree')
      await expect(brand).toHaveAttribute('href', `/${query}`)

      const editorNav = bar.locator('.admin-nav').getByRole('link', { name: 'Editor', exact: true })
      await expect(editorNav).toHaveAttribute('href', `/admin${query}`)

      const logoutBtn = bar.locator('[data-logout-button]')
      await expect(logoutBtn).toContainText(logout)
      const lastControl = bar.locator('a, button').last()
      await expect(lastControl).toHaveAttribute('data-logout-button', '')

      const back = page.locator('main [data-page-back]')
      await expect(back).toBeVisible()
      await expect(back).toContainText(backLabel)
      await expect(back).toHaveAttribute('href', `/admin${query}`)
    })

    test(`top-left Back button leads from ${address} as ${who} to /admin with its + tile, in ${lang}`, async ({ browser }) => {
      const page = await loggedIn(browser, email, password)
      await page.goto(`${origin}${address}${query}`)
      await page.locator('[data-page-back]').click()

      await expect(page).toHaveURL(`${origin}/admin${query}`)
      await expect(page.locator('html')).toHaveAttribute('lang', lang)
      const plus = page.locator('.tile--new')
      await expect(plus).toHaveText(`+${newTree}`)
      await expect(plus).toHaveAttribute('href', new RegExp(`^/admin/new`))
    })
  }

  test(`no PageBackButton on login page or root /admin dashboard, but present on /admin/new, in ${lang}`, async ({ browser, page: anonymous }) => {
    await anonymous.goto(`${origin}/admin/account${query}`)
    await expect(anonymous.locator('form')).toBeVisible()
    await expect(anonymous.locator('[data-page-back]')).toHaveCount(0)

    const page = await loggedIn(browser, ANNA.email, ANNA.password)
    await page.goto(`${origin}/admin${query}`)
    await expect(page.locator('header.page-chrome .admin-nav')).toBeVisible()
    await expect(page.locator('[data-page-back]')).toHaveCount(0)

    await page.goto(`${origin}/admin/new${query}`)
    await expect(page.locator('header.page-chrome .admin-nav')).toBeVisible()
    await expect(page.locator('header.page-chrome .back-to-overview')).toHaveCount(0)
    await expect(page.locator('main [data-page-back]')).toBeVisible()
  })
}

test('admin sub-pages keep clickable brand title visible with zero horizontal overflow at 390px and 1280px', async ({ browser }) => {
  const page = await loggedIn(browser, ADMIN_EMAIL, ADMIN_PASSWORD)
  for (const [address, width, height] of [
    ['/admin/account', 390, 844],
    ['/admin/account', 1280, 720],
    ['/admin/accounts', 390, 844],
    ['/admin/accounts', 1280, 720],
    ['/admin/new', 390, 844],
  ] as const) {
    await page.setViewportSize({ width, height })
    await page.goto(`${origin}${address}`)
    await expect(page.locator('header.page-chrome [data-brand-home]')).toBeVisible()
    await expect(page.locator('header.page-chrome [data-logout-button]')).toBeVisible()
    await expect(page.locator('main [data-page-back]')).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
    expect(overflow, `${address} at ${width}x${height}`).toBe(false)
  }
})
