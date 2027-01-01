import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test'
import { ADMIN_EMAIL, ADMIN_ENV, ADMIN_PASSWORD, buildDataDir, login } from './admin.ts'
import { BASE_PORT, serveStore, stopServers } from './serve.ts'

const repo = fileURLToPath(new URL('../..', import.meta.url))
const fixtures = path.join(repo, 'tests', 'fixtures')
const SHOTS = process.env.ELSA_SHOTS === '1' ? path.join(repo, 'docs', 'screenshots', 'issue-204') : path.join(repo, 'tests', 'browser', '.results', 'shots')
const PORT = BASE_PORT + 200

const LANGUAGES = [
  { lang: 'en', query: '', signIn: 'Sign in', logout: 'Log out' },
  { lang: 'nl', query: '?lang=nl', signIn: 'Inloggen', logout: 'Uitloggen' },
] as const

const PUBLIC_PAGES = (query: string) => [`/${query}`, `/ai-act-example/start${query}`] as const

let origin: string

test.beforeAll(async () => {
  await mkdir(SHOTS, { recursive: true })
  const dir = await buildDataDir({
    trees: [
      { folder: path.join(repo, 'trees', 'ai-act-example') },
      { folder: path.join(fixtures, 'single-language') },
      { folder: path.join(fixtures, 'german-only') },
      { folder: path.join(fixtures, 'full-node'), id: 'hidden-draft', hidden: true },
    ],
    accounts: [],
  })
  origin = await serveStore(dir, PORT, ADMIN_ENV)
})

test.afterAll(async () => {
  await stopServers()
})

async function opened(browser: Browser, session: boolean, width = 1280, height = 640): Promise<Page> {
  const page = await (await browser.newContext({ viewport: { width, height } })).newPage()
  if (session) expect((await login(page, origin, ADMIN_EMAIL, ADMIN_PASSWORD)).status).toBe(204)
  return page
}

async function expectLastAtTheRight(control: Locator, where: string): Promise<void> {
  const [at, others, end] = await control.evaluate((element) => {
    const bar = element.closest('header.page-chrome')!
    const box = element.getBoundingClientRect()
    const sameRowControls = [...bar.querySelectorAll('a, button, .language--current, .tree-title')].filter((other) => {
      if (other === element || other.getClientRects().length === 0) return false
      const ob = other.getBoundingClientRect()
      return Math.abs(ob.top - box.top) < box.height
    })
    return [
      { left: box.left, right: box.right },
      sameRowControls.map((other) => other.getBoundingClientRect().right),
      bar.getBoundingClientRect().right - parseFloat(getComputedStyle(bar).paddingRight),
    ] as const
  })
  expect(Math.abs(at.right - end), `${where}: right edge ${at.right} at bar right ${end}`).toBeLessThanOrEqual(2)
  for (const right of others) expect(right, `${where}: a control after the outermost control`).toBeLessThanOrEqual(at.left + 1)
}

for (const { lang, query, signIn, logout } of LANGUAGES) {
  test(`"Editor" ends the bar of the overview and of a Node page, leading to /admin${query}`, async ({ browser }) => {
    const page = await opened(browser, false)
    for (const address of PUBLIC_PAGES(query)) {
      await page.goto(`${origin}${address}`)
      const editor = page.locator('header.page-chrome').getByRole('link', { name: 'Editor', exact: true })
      await expect(editor, address).toHaveAttribute('href', `/admin${query}`)
      await expect(editor, address).not.toHaveAttribute('lang')
      await expectLastAtTheRight(editor, address)
    }
  })

  test(`"Editor" without a session opens the login page at /admin, in ${lang}`, async ({ browser }) => {
    for (const address of PUBLIC_PAGES(query)) {
      const page = await opened(browser, false)
      await page.goto(`${origin}${address}`)
      await page.locator('header.page-chrome').getByRole('link', { name: 'Editor', exact: true }).click()
      await expect(page).toHaveURL(`${origin}/admin${query}`)
      await expect(page.locator('html')).toHaveAttribute('lang', lang)
      await expect(page.getByRole('heading', { name: signIn, exact: true })).toBeVisible()
      await page.context().close()
    }
  })

  test(`"Editor" with a session opens the creators' overview with its + tile, in ${lang}`, async ({ browser }) => {
    for (const address of PUBLIC_PAGES(query)) {
      const page = await opened(browser, true)
      await page.goto(`${origin}${address}`)
      await page.locator('header.page-chrome').getByRole('link', { name: 'Editor', exact: true }).click()
      await expect(page).toHaveURL(`${origin}/admin${query}`)
      await expect(page.locator('.tile--new')).toHaveAttribute('href', new RegExp(`^/admin/new`))
      await expect(page.locator('.tile[data-tree="hidden-draft"]')).toBeVisible()
      await page.context().close()
    }
  })

  for (const session of [false, true]) {
    const state = session ? "the creators' overview" : 'the login page'
    test(`"Website" links back to public overview and Logout sits at outer right edge when signed in on ${state}, in ${lang}`, async ({ browser }) => {
      const page = await opened(browser, session)
      await page.goto(`${origin}/admin${query}`)
      await expect(page.locator(session ? '.tile--new' : '#sign-in')).toBeVisible()
      const website = page.locator('header.page-chrome').getByRole('link', { name: 'Website', exact: true })
      await expect(website).toHaveAttribute('href', `/${query}`)
      if (session) {
        const logoutBtn = page.locator('header.page-chrome [data-logout-button]')
        await expect(logoutBtn).toContainText(logout)
        await expectLastAtTheRight(logoutBtn, state)
      } else {
        await expectLastAtTheRight(website, state)
      }
      await website.click()
      await expect(page).toHaveURL(`${origin}/${query}`)
      await expect(page.locator('html')).toHaveAttribute('lang', lang)
      await expect(page.locator('header.page-chrome [data-brand-home]')).toHaveText('ELSA Decisiontree')
      await expect(page.locator('a.tile[data-tree="ai-act-example"]')).toBeVisible()
    })
  }
}

test('"Editor" on a Tree in a language the chrome does not speak says it in English, and leads to /admin', async ({ page }) => {
  await page.goto(`${origin}/german-only/start`)
  await expect(page.locator('html')).toHaveAttribute('lang', 'de')
  const editor = page.locator('header.page-chrome').getByRole('link', { name: 'Editor', exact: true })
  await expect(editor).toHaveAttribute('href', '/admin')
  await expect(editor).toHaveAttribute('lang', 'en')
})

test('"Editor" on a Tree in Dutch alone leads to /admin in Dutch', async ({ page }) => {
  await page.goto(`${origin}/single-language/start`)
  const editor = page.locator('header.page-chrome').getByRole('link', { name: 'Editor', exact: true })
  await expect(editor).toHaveAttribute('href', '/admin?lang=nl')
  await expect(editor).not.toHaveAttribute('lang')
})

test('outer-right Logout sits last on every authenticated admin and editor header at desktop and mobile', async ({ browser }) => {
  for (const [width, height] of [
    [1280, 720],
    [390, 844],
  ] as const) {
    const page = await opened(browser, true, width, height)
    for (const address of ['/admin', '/admin/account', '/admin/accounts', '/admin/new', '/admin/trees/hidden-draft/full']) {
      await page.goto(`${origin}${address}`)
      const logoutBtn = page.locator('header.page-chrome [data-logout-button]')
      await expect(logoutBtn, `${address} at ${width}x${height}`).toBeVisible()
      await expectLastAtTheRight(logoutBtn, `${address} at ${width}x${height}`)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
      expect(overflow, `${address} at ${width}x${height} horizontal overflow`).toBe(false)
    }
    await page.context().close()
  }
})
