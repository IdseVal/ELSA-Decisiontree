import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { contrast } from '../../src/contrast.ts'
import { ADMIN_EMAIL, ADMIN_ENV, ADMIN_PASSWORD, buildDataDir, login } from './admin.ts'
import { BASE_PORT, serveStore, stopServers } from './serve.ts'

const repo = fileURLToPath(new URL('../..', import.meta.url))
const RESULTS = path.join(repo, 'tests', 'browser', '.results')
const SHOTS =
  process.env.ELSA_SHOTS === '1'
    ? path.join(repo, 'docs', 'screenshots', 'issue-310')
    : path.join(RESULTS, 'shots-310')
const PORT = BASE_PORT + 310

const ANNA = { email: 'anna@example.org', name: 'Anna de Vries', password: 'annas first password' }

let origin: string
const sampledRows: string[] = []

test.beforeAll(async () => {
  await mkdir(SHOTS, { recursive: true })
  await mkdir(RESULTS, { recursive: true })
  const dir = await buildDataDir({
    trees: [
      { folder: path.join(repo, 'trees', 'ai-act-applicability-agrifood'), creator: ANNA.email },
      { folder: path.join(repo, 'trees', 'ai-act-example'), creator: ANNA.email },
      { folder: path.join(repo, 'tests', 'fixtures', 'full-node'), id: 'hidden-draft', hidden: true, creator: ANNA.email },
    ],
    accounts: [ANNA],
  })
  origin = await serveStore(dir, PORT, ADMIN_ENV)
})

test.afterAll(async () => {
  await stopServers()
  await writeFile(
    path.join(RESULTS, 'header-navigation.md'),
    [
      '| route | viewport | header height | brand href | back href | logout outer-right | overflow (doc/body/win) |',
      '|---|---|---:|---|---|---|---|',
      ...sampledRows,
      '',
    ].join('\n'),
  )
})

async function loggedIn(
  browser: Browser,
  email: string,
  password: string,
  viewport = { width: 1280, height: 720 },
): Promise<Page> {
  const page = await (await browser.newContext({ viewport })).newPage()
  expect((await login(page, origin, email, password)).status).toBe(204)
  return page
}

function cssColorToHex(value: string): string {
  const rgbMatch = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(value)
  if (rgbMatch) {
    return (
      '#' +
      [rgbMatch[1]!, rgbMatch[2]!, rgbMatch[3]!]
        .map((channel) => Number(channel).toString(16).padStart(2, '0'))
        .join('')
    )
  }
  const srgbMatch = /color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/.exec(value)
  if (srgbMatch) {
    return (
      '#' +
      [srgbMatch[1]!, srgbMatch[2]!, srgbMatch[3]!]
        .map((channel) => Math.round(Number(channel) * 255).toString(16).padStart(2, '0'))
        .join('')
    )
  }
  throw new Error(`Expected rgb() or color(srgb), got "${value}"`)
}

async function shoot(page: Page, name: string): Promise<void> {
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(200)
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) })
}

test('consistent thicker Start-Page-grade header, clickable brand home, zero back arrow in header, and responsive fit across 390x844, 1280x720, and 1440x900', async ({
  browser,
}) => {
  const publicContext = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  const publicPage = await publicContext.newPage()

  const publicRoutes = [
    { path: '/', hasPageBack: false, label: 'Public Overview' },
    { path: '/ai-act-applicability-agrifood', hasPageBack: true, label: 'Starting Page' },
    { path: '/ai-act-example/start', hasPageBack: true, label: 'Public Node' },
    { path: '/admin', hasPageBack: false, label: 'Login Page' },
  ] as const

  for (const route of publicRoutes) {
    for (const [width, height] of [
      [390, 844],
      [1280, 720],
      [1440, 900],
    ] as const) {
      await publicPage.setViewportSize({ width, height })
      expect((await publicPage.goto(`${origin}${route.path}`))?.status(), `${route.label} ${width}x${height}`).toBe(200)

      const header = publicPage.locator('header.page-chrome')
      await expect(header).toBeVisible()
      await expect(header.locator('.back-to-overview')).toHaveCount(0)
      await expect(header.locator('[data-page-back]')).toHaveCount(0)

      const brand = header.locator('[data-brand-home]')
      await expect(brand).toBeVisible()
      await expect(brand).toHaveText('ELSA Decisiontree')
      await expect(brand).toHaveAttribute('href', '/')

      const headerHeight = (await header.boundingBox())!.height
      expect(headerHeight, `${route.label} at ${width}x${height} header height`).toBeGreaterThanOrEqual(
        width >= 640 ? 64 : 56,
      )

      const overflow = await publicPage.evaluate(() => ({
        docSw: document.documentElement.scrollWidth,
        bodySw: document.body.scrollWidth,
        innerW: window.innerWidth,
      }))
      expect(
        overflow.docSw > overflow.innerW + 1 || overflow.bodySw > overflow.innerW + 1,
        `${route.label} at ${width}x${height} horizontal overflow (${overflow.docSw}/${overflow.bodySw} > ${overflow.innerW})`,
      ).toBe(false)

      let backHref = 'none'
      if (route.hasPageBack) {
        const pageBack = publicPage.locator('[data-page-back]')
        await expect(pageBack, `${route.label} page back`).toBeVisible()
        backHref = (await pageBack.getAttribute('href')) ?? 'none'
        const backBox = (await pageBack.boundingBox())!
        const headerBox = (await header.boundingBox())!
        expect(backBox.y, `${route.label} page back below header`).toBeGreaterThanOrEqual(headerBox.y + headerBox.height - 1)
      } else {
        await expect(publicPage.locator('[data-page-back]')).toHaveCount(0)
      }

      sampledRows.push(
        `| ${route.label} (\`${route.path}\`) | ${width}x${height} | ${Math.round(headerHeight)}px | \`/\` | \`${backHref}\` | n/a (anon) | ${overflow.docSw}/${overflow.bodySw}/${overflow.innerW} |`,
      )
    }
  }

  expect(await publicContext.cookies()).toEqual([])

  await publicPage.setViewportSize({ width: 1280, height: 720 })
  await publicPage.goto(`${origin}/`)
  await shoot(publicPage, 'public-overview-desktop-1280x720')

  await publicPage.setViewportSize({ width: 390, height: 844 })
  await publicPage.goto(`${origin}/`)
  await shoot(publicPage, 'public-overview-mobile-390x844')

  await publicPage.setViewportSize({ width: 1280, height: 720 })
  await publicPage.goto(`${origin}/ai-act-example/start`)
  await shoot(publicPage, 'public-node-desktop-1280x720')

  await publicContext.close()
})

test('non-admin creator navigating Editor -> Account -> language toggle -> Back returns straight to exact Editor step and never gets kicked to public website', async ({
  browser,
}) => {
  const page = await loggedIn(browser, ANNA.email, ANNA.password, { width: 1280, height: 720 })

  await page.goto(`${origin}/admin/trees/ai-act-example/start`)
  await expect(page.locator('header.page-chrome [data-brand-home]')).toHaveText('ELSA Decisiontree')
  await expect(page.locator('header.page-chrome [data-logout-button]')).toBeVisible()
  await shoot(page, 'editor-desktop-1280x720')

  await page.locator('header.page-chrome .admin-nav').getByRole('link', { name: 'Account', exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`${origin}/admin/account\\?from=%2Fadmin%2Ftrees%2Fai-act-example%2Fstart`))

  const bar = page.locator('header.page-chrome')
  await expect(bar.locator('.back-to-overview')).toHaveCount(0)
  await expect(bar.locator('.admin-nav').getByRole('link', { name: 'Editor', exact: true })).toHaveAttribute('href', '/admin')
  await expect(bar.locator('.admin-nav').getByRole('link', { name: 'Accounts', exact: true })).toHaveCount(0)
  await expect(bar.locator('.admin-nav').getByRole('link', { name: 'Labs', exact: true })).toHaveCount(0)

  const logout = bar.locator('[data-logout-button]')
  await expect(bar.locator('a, button').last()).toHaveAttribute('data-logout-button', '')
  const logoutColors = await logout.evaluate((el) => {
    const style = getComputedStyle(el)
    return { fg: style.color, bg: style.backgroundColor }
  })
  expect(contrast(cssColorToHex(logoutColors.fg), cssColorToHex(logoutColors.bg))).toBeGreaterThanOrEqual(4.5)

  await shoot(page, 'non-admin-account-desktop-1280x720')
  await page.setViewportSize({ width: 390, height: 844 })
  const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
  expect(mobileOverflow).toBe(false)
  await shoot(page, 'non-admin-account-mobile-390x844')
  await page.setViewportSize({ width: 1280, height: 720 })

  await bar.locator('.language-switch').getByRole('link', { name: 'Nederlands' }).click()
  await expect(page).toHaveURL(new RegExp('/admin/account\\?lang=nl&from=%2Fadmin%2Ftrees%2Fai-act-example%2Fstart'))
  await expect(bar.locator('[data-logout-button]')).toContainText('Uitloggen')

  const back = page.locator('main [data-page-back]')
  await expect(back).toContainText('Terug')
  await expect(back).toHaveAttribute('href', '/admin/trees/ai-act-example/start')
  await back.click()
  await expect(page).toHaveURL(`${origin}/admin/trees/ai-act-example/start`)

  await page.goto(`${origin}/admin/account?from=https%3A%2F%2Fevil.example%2Fphish`)
  await expect(page.locator('main [data-page-back]')).toHaveAttribute('href', '/admin')

  await page.goto(`${origin}/admin/account?from=%2Fai-act-example%2Fstart`)
  await expect(page.locator('main [data-page-back]')).toHaveAttribute('href', '/admin')

  await page.locator('header.page-chrome .admin-nav').getByRole('link', { name: 'Editor', exact: true }).click()
  await expect(page).toHaveURL(`${origin}/admin`)

  await page.context().close()
})

test('administrator routes share consistent thicker header, outer-right danger Logout, context-aware Back on sub-pages, and zero overflow across viewports', async ({
  browser,
}) => {
  const page = await loggedIn(browser, ADMIN_EMAIL, ADMIN_PASSWORD, { width: 1280, height: 720 })

  await page.goto(`${origin}/admin`)
  await expect(page.locator('header.page-chrome [data-brand-home]')).toHaveText('ELSA Decisiontree')
  await expect(page.locator('header.page-chrome [data-logout-button]')).toBeVisible()
  await expect(page.locator('header.page-chrome a, header.page-chrome button').last()).toHaveAttribute('data-logout-button', '')
  await expect(page.locator('[data-page-back]')).toHaveCount(0)
  await shoot(page, 'admin-dashboard-desktop-1280x720')

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`${origin}/admin`)
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)).toBe(false)
  await shoot(page, 'admin-dashboard-mobile-390x844')

  for (const [width, height] of [
    [390, 844],
    [1280, 720],
    [1440, 900],
  ] as const) {
    await page.setViewportSize({ width, height })
    for (const subPath of ['/admin/account', '/admin/accounts', '/admin/labs', '/admin/new', '/admin/preview/hidden-draft/full']) {
      await page.goto(`${origin}${subPath}`)
      const header = page.locator('header.page-chrome')
      await expect(header.locator('.back-to-overview'), `${subPath} ${width}x${height}`).toHaveCount(0)
      await expect(header.locator('[data-brand-home]'), `${subPath} ${width}x${height}`).toBeVisible()
      await expect(header.locator('[data-logout-button]'), `${subPath} ${width}x${height}`).toBeVisible()
      await expect(header.locator('a, button').last(), `${subPath} ${width}x${height}`).toHaveAttribute('data-logout-button', '')
      await expect(page.locator('[data-page-back]'), `${subPath} ${width}x${height}`).toBeVisible()
      const headerHeight = (await header.boundingBox())!.height
      const backHref = (await page.locator('[data-page-back]').getAttribute('href')) ?? 'none'
      const overflow = await page.evaluate(() => ({
        docSw: document.documentElement.scrollWidth,
        bodySw: document.body.scrollWidth,
        innerW: window.innerWidth,
      }))
      expect(
        overflow.docSw > overflow.innerW + 1 || overflow.bodySw > overflow.innerW + 1,
        `${subPath} ${width}x${height} horizontal overflow (${overflow.docSw}/${overflow.bodySw} > ${overflow.innerW})`,
      ).toBe(false)
      sampledRows.push(
        `| Admin (\`${subPath}\`) | ${width}x${height} | ${Math.round(headerHeight)}px | \`/\` | \`${backHref}\` | yes (last control) | ${overflow.docSw}/${overflow.bodySw}/${overflow.innerW} |`,
      )
    }
  }

  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto(`${origin}/admin/preview/hidden-draft/full`)
  await page.locator('[data-page-back]').click()
  await expect(page).toHaveURL(`${origin}/admin/trees/hidden-draft/full`)

  await page.context().close()
})

test('public filtered Overview -> Starting Page -> Back preserves query params and sets zero cookies', async ({
  browser,
}) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  const page = await context.newPage()

  await page.goto(`${origin}/?q=Agrifood`)
  await page.locator('[data-tree="ai-act-applicability-agrifood"]').click()
  await expect(page).toHaveURL(`${origin}/ai-act-applicability-agrifood`)

  const back = page.locator('[data-page-back]')
  await expect(back).toBeVisible()
  await expect(back).toHaveAttribute('href', '/?q=Agrifood')
  await back.click()
  await expect(page).toHaveURL(`${origin}/?q=Agrifood`)

  expect(await context.cookies()).toEqual([])
  await context.close()
})
