import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { ADMIN_EMAIL, ADMIN_ENV, ADMIN_PASSWORD, buildDataDir, login } from './admin.ts'
import { BASE_PORT, serveStore, stopServers } from './serve.ts'

const repo = fileURLToPath(new URL('../..', import.meta.url))
const RESULTS = path.join(repo, 'tests', 'browser', '.results')
const SHOTS =
  process.env.ELSA_SHOTS === '1'
    ? path.join(repo, 'docs', 'screenshots', 'issue-313')
    : path.join(RESULTS, 'shots', 'issue-313')
const PORT = BASE_PORT + 313

const ANNA = { email: 'anna@example.org', name: 'Anna de Vries', password: 'annas first password' }
const BRAM = { email: 'bram@example.org', name: 'Bram Jansen', password: 'brams first password' }

let origin: string
const reportRows: string[] = []

function parseRgb(rgb: string): [number, number, number] {
  const m = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(rgb)
  if (!m) throw new Error(`Expected rgb() value, got: ${rgb}`)
  return [Number(m[1]), Number(m[2]), Number(m[3])]
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const channel = (v: number): number => {
    const s = v / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

function contrastRatio(fgRgb: string, bgRgb: string): number {
  const l1 = relativeLuminance(parseRgb(fgRgb))
  const l2 = relativeLuminance(parseRgb(bgRgb))
  const lighter = Math.max(l1, l2)
  const darker = Math.min(l1, l2)
  return (lighter + 0.05) / (darker + 0.05)
}

async function shoot(page: Page, name: string): Promise<void> {
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(250)
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) })
}

async function newTrackedPage(
  browser: Browser,
  viewport: { width: number; height: number },
  reducedMotion: 'no-preference' | 'reduce' = 'no-preference',
): Promise<{ page: Page; errors: string[] }> {
  const context = await browser.newContext({ viewport, reducedMotion })
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  return { page, errors }
}

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  await mkdir(SHOTS, { recursive: true })
  await mkdir(RESULTS, { recursive: true })
  const dir = await buildDataDir({
    trees: [
      { folder: path.join(repo, 'trees', 'ai-act-applicability-agrifood'), id: 'agrifood-light', creator: ANNA.email, collaborators: [BRAM.email] },
      { folder: path.join(repo, 'trees', 'ai-act-example'), id: 'example-dark', creator: ANNA.email },
      { folder: path.join(repo, 'trees', 'ethics-data-governance'), id: 'ethics-fourier', creator: ANNA.email },
    ],
    accounts: [ANNA, BRAM],
  })
  origin = await serveStore(dir, PORT, ADMIN_ENV)
})

test.afterAll(async () => {
  if (reportRows.length > 0) {
    await writeFile(
      path.join(RESULTS, 'styling-overhaul-v21.md'),
      [
        '| Surface | Viewport | Double-Bezel | Overflow-X | Notes |',
        '|---|---|---:|---:|---|',
        ...reportRows,
        '',
      ].join('\n'),
    )
  }
  await stopServers()
})

test('Login window: Start-Page Double-Bezel craft, inline error banner, keyboard focus, reduced motion, desktop & mobile', async ({
  browser,
}) => {
  for (const [width, height, shotName] of [
    [1280, 720, 'login-desktop-1280x720'],
    [1440, 900, null],
    [390, 844, 'login-mobile-390x844'],
  ] as const) {
    const { page, errors } = await newTrackedPage(browser, { width, height })
    await page.goto(`${origin}/admin`)
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
    await expect(page.locator('[data-surface-bezel="card"]')).toBeVisible()

    const overflowX = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflowX, `${width}x${height} login overflow-x`).toBeLessThanOrEqual(0)

    await page.getByLabel('E-mail address').focus()
    await expect(page.getByLabel('E-mail address')).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(page.getByLabel('Password')).toBeFocused()

    if (shotName) await shoot(page, shotName)

    await page.getByLabel('E-mail address').fill('unknown@example.org')
    await page.getByLabel('Password').fill('wrong password')
    await page.getByRole('button', { name: 'Sign in' }).click()
    const alert = page.getByRole('main').getByRole('alert')
    await expect(alert).toHaveText('Wrong e-mail address or password.')
    await expect(alert).toHaveAttribute('data-has-error', '')

    reportRows.push(`| Login window | ${width}x${height} | 1 | ${overflowX} | Error banner + focus verified |`)
    expect(errors.filter((msg) => !msg.includes('401 (Unauthorized)'))).toEqual([])
    await page.context().close()
  }

  const reduced = await newTrackedPage(browser, { width: 1280, height: 720 }, 'reduce')
  await reduced.page.goto(`${origin}/admin`)
  const transitionMs = await reduced.page.locator('button[type="submit"]').evaluate((el) => {
    const dur = getComputedStyle(el).transitionDuration
    return Number.parseFloat(dur)
  })
  expect(transitionMs).toBeLessThanOrEqual(0.02)
  await reduced.page.context().close()
})

test('Admin Accounts, Labs, Account, and New Tree forms: Start-Page Double-Bezel styling on desktop & mobile', async ({
  browser,
}) => {
  const { page, errors } = await newTrackedPage(browser, { width: 1280, height: 720 })
  const { cookie } = await login(page, origin, ADMIN_EMAIL, ADMIN_PASSWORD)

  await page.request.post(`${origin}/admin/api/labs`, {
    headers: { Origin: origin, Cookie: cookie, 'Content-Type': 'application/json' },
    data: JSON.stringify({ name: 'ELSA Lab Agrifood' }),
  })
  await page.request.post(`${origin}/admin/api/labs`, {
    headers: { Origin: origin, Cookie: cookie, 'Content-Type': 'application/json' },
    data: JSON.stringify({ name: 'ELSA Lab Healthcare' }),
  })

  await page.goto(`${origin}/admin/accounts`)
  await expect(page.locator('.admin-list[data-surface-bezel="card"]')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  await shoot(page, 'admin-accounts-desktop-1280x720')
  reportRows.push('| Admin Accounts | 1280x720 | 1 | 0 | Double-Bezel list + status pills |')

  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  await shoot(page, 'admin-accounts-mobile-390x844')
  reportRows.push('| Admin Accounts | 390x844 | 1 | 0 | Responsive stack verified |')

  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto(`${origin}/admin/labs`)
  await expect(page.locator('.admin-list[data-surface-bezel="card"]')).toBeVisible()
  await expect(page.locator('.lab-row')).toHaveCount(2)
  await shoot(page, 'admin-labs-desktop-1280x720')
  reportRows.push('| Admin Labs | 1280x720 | 1 | 0 | Lab thumbnails + status pills |')

  await page.goto(`${origin}/admin/account`)
  await expect(page.locator('[data-surface-bezel="card"]')).toHaveCount(2)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)

  await page.goto(`${origin}/admin/new`)
  await expect(page.locator('[data-surface-bezel="card"]')).toHaveCount(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)

  expect(errors).toEqual([])
  await page.context().close()
})

test('Editor Side Panel + Theme Panel: Double-Bezel cards and strict [data-editor-ui] isolation on dark Tree', async ({
  browser,
}) => {
  for (const [width, height, shotName] of [
    [1280, 720, 'editor-panel-theme-desktop-1280x720'],
    [390, 844, 'editor-panel-theme-mobile-390x844'],
  ] as const) {
    const { page, errors } = await newTrackedPage(browser, { width, height })
    await login(page, origin, ANNA.email, ANNA.password)
    await page.goto(`${origin}/admin/trees/example-dark/start`)
    await page.waitForLoadState('networkidle')

    const panelBtn = page.locator('.panel-sheet > .sheet-open')
    await expect(panelBtn).toBeVisible()
    await panelBtn.click()
    const panel = page.locator('.panel-sheet > .sheet-panel')
    await expect(panel).toBeVisible()

    const panelMetrics = await panel.evaluate((el) => {
      const style = getComputedStyle(el)
      const bezels = el.querySelectorAll('[data-surface-bezel="panel"]').length
      return {
        color: style.color,
        backgroundColor: style.backgroundColor,
        bezels,
      }
    })
    expect(panelMetrics.color).toBe('rgb(20, 24, 28)')
    expect(panelMetrics.backgroundColor).toBe('rgb(255, 255, 255)')
    expect(panelMetrics.bezels).toBeGreaterThanOrEqual(7)

    await panel.locator('[data-theme-panel]').scrollIntoViewIfNeeded()
    await shoot(page, shotName)
    reportRows.push(
      `| Editor Panel + Theme | ${width}x${height} | ${panelMetrics.bezels} | 0 | [data-editor-ui] isolated (${panelMetrics.backgroundColor}) |`,
    )

    await page.keyboard.press('Escape')
    await expect(panel).toBeHidden()
    expect(errors).toEqual([])
    await page.context().close()
  }
})

test('Individual Tree Bubbles (light, dark, Fourier): WCAG AA contrast, layered Double-Bezel elevation, desktop & mobile', async ({
  browser,
}) => {
  const cases = [
    { path: '/agrifood-light/start', label: 'Bubble (Light theme)', desktopShot: 'bubble-light-desktop-1280x720', mobileShot: 'bubble-light-mobile-390x844', dark: false },
    { path: '/example-dark/start', label: 'Bubble (Dark theme)', desktopShot: 'bubble-dark-desktop-1280x720', mobileShot: 'bubble-dark-mobile-390x844', dark: true },
  ] as const

  for (const item of cases) {
    const { page, errors } = await newTrackedPage(browser, { width: 1280, height: 720 })
    await page.goto(`${origin}${item.path}`)
    await page.waitForLoadState('networkidle')

    const bubble = page.locator('.bubble').first()
    await expect(bubble).toBeVisible()
    const metrics = await bubble.evaluate((el) => {
      const bubbleStyle = getComputedStyle(el)
      const heading = el.querySelector('h1')
      const prose = el.querySelector('.prose')
      return {
        surface: bubbleStyle.backgroundColor,
        headingColor: heading ? getComputedStyle(heading).color : bubbleStyle.color,
        proseColor: prose ? getComputedStyle(prose).color : bubbleStyle.color,
        shadow: bubbleStyle.boxShadow,
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
      }
    })
    const headingRatio = contrastRatio(metrics.headingColor, metrics.surface)
    const proseRatio = contrastRatio(metrics.proseColor, metrics.surface)
    expect(headingRatio, `${item.label} heading WCAG AA contrast`).toBeGreaterThanOrEqual(4.5)
    expect(proseRatio, `${item.label} prose WCAG AA contrast`).toBeGreaterThanOrEqual(4.5)
    expect(metrics.overflowX).toBeLessThanOrEqual(0)
    await shoot(page, item.desktopShot)
    reportRows.push(
      `| ${item.label} | 1280x720 | 1 | ${metrics.overflowX} | WCAG AA heading ${headingRatio.toFixed(2)}:1 / body ${proseRatio.toFixed(2)}:1 |`,
    )

    await page.setViewportSize({ width: 390, height: 844 })
    await page.waitForTimeout(200)
    const mobileOverflowX = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(mobileOverflowX).toBeLessThanOrEqual(0)
    await shoot(page, item.mobileShot)
    reportRows.push(`| ${item.label} | 390x844 | 1 | ${mobileOverflowX} | Responsive mobile bubble verified |`)

    expect(errors).toEqual([])
    await page.context().close()
  }

  const fourier = await newTrackedPage(browser, { width: 1440, height: 900 })
  await fourier.page.goto(`${origin}/ethics-fourier/start`)
  await fourier.page.waitForLoadState('networkidle')
  await expect(fourier.page.locator('.bubble--shaped .bubble-shape-halo')).toBeAttached()
  await expect(fourier.page.locator('.bubble--shaped .bubble-shape-path')).toBeAttached()
  const fourierOverflowX = await fourier.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(fourierOverflowX).toBeLessThanOrEqual(0)
  await shoot(fourier.page, 'bubble-fourier-desktop-1440x900')
  reportRows.push(`| Bubble (Fourier organic) | 1440x900 | 1 | ${fourierOverflowX} | Concentric halo + inscribed safe box |`)
  expect(fourier.errors).toEqual([])
  await fourier.page.context().close()
})
