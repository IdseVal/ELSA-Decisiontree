import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { generateBubbleShape } from '../../src/tree/bubble-shape.ts'
import { ADMIN_ENV, buildDataDir, login } from './admin.ts'
import { BASE_PORT, serveStore, stopServers } from './serve.ts'

const repo = fileURLToPath(new URL('../..', import.meta.url))
const RESULTS = path.join(repo, 'tests', 'browser', '.results')
const SHOTS = process.env.ELSA_SHOTS === '1' ? path.join(repo, 'docs', 'screenshots', 'issue-286') : path.join(RESULTS, 'shots', 'issue-286')
const PORT = BASE_PORT + 286

const ANNA = { email: 'anna@example.org', name: 'Anna', password: 'annas first password' }

let origin: string

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  await mkdir(SHOTS, { recursive: true })
  const dir = await buildDataDir({
    trees: [
      { folder: path.join(repo, 'trees', 'ai-act-applicability-agrifood'), id: 'classic', creator: ANNA.email },
      { folder: path.join(repo, 'trees', 'ethics-data-governance'), id: 'organic', creator: ANNA.email },
      { folder: path.join(repo, 'tests', 'fixtures', 'full-node'), id: 'editable', hidden: true, creator: ANNA.email },
    ],
    accounts: [ANNA],
  })
  origin = await serveStore(dir, PORT, ADMIN_ENV)
})

test.afterAll(async () => {
  await stopServers()
})

async function newPage(browser: Browser, viewport = { width: 1280, height: 720 }): Promise<{ page: Page; errors: string[] }> {
  const context = await browser.newContext({ viewport })
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  return { page, errors }
}

async function loggedIn(browser: Browser): Promise<{ page: Page; errors: string[] }> {
  const { page, errors } = await newPage(browser)
  const { status } = await login(page, origin, ANNA.email, ANNA.password)
  expect(status).toBe(204)
  return { page, errors }
}

async function shoot(page: Page, name: string): Promise<void> {
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) })
}

const settingsButton = (page: Page) => page.locator('.panel-sheet > .sheet-open')
const settingsPanel = (page: Page) => page.locator('.panel-sheet > .sheet-panel')
const shapeSection = (page: Page) => settingsPanel(page).locator('[data-theme-panel] [data-part="bubble-shape"]')

async function openSettings(page: Page): Promise<void> {
  const accounts = page.waitForResponse((res) => res.url().endsWith('/admin/api/accounts'))
  await settingsButton(page).click()
  await expect(settingsPanel(page)).toBeVisible()
  await accounts
}

function themeWrite(page: Page, tree = 'editable') {
  return page.waitForResponse((res) => res.request().method() === 'PATCH' && res.url().endsWith(`/admin/api/trees/${tree}`))
}

async function expectNoContentClipping(page: Page): Promise<void> {
  const metrics = await page.evaluate(() => {
    const bubble = document.querySelector('.tree-frame:not([aria-hidden]) .bubble--shaped') as HTMLElement | null
    const svg = bubble?.querySelector('svg.bubble-shape-svg') as SVGSVGElement | null
    const safeBox = bubble?.querySelector('[data-safe-box]') as HTMLElement | null
    const text = bubble?.querySelector('.bubble-text') as HTMLElement | null
    const h1 = bubble?.querySelector('h1') as HTMLElement | null
    if (!bubble || !svg || !safeBox || !text || !h1) return null
    const svgRect = svg.getBoundingClientRect()
    const safeRect = safeBox.getBoundingClientRect()
    const h1Rect = h1.getBoundingClientRect()
    return {
      docOverflowX: document.documentElement.scrollWidth - window.innerWidth,
      textOverflowX: text.scrollWidth - text.clientWidth,
      safeInsideSvg:
        safeRect.left >= svgRect.left - 1 &&
        safeRect.top >= svgRect.top - 1 &&
        safeRect.right <= svgRect.right + 1 &&
        safeRect.bottom <= svgRect.bottom + 1,
      h1InsideSafeX: h1Rect.left >= safeRect.left - 1 && h1Rect.right <= safeRect.right + 1,
      safeWidth: Math.round(safeRect.width),
      safeHeight: Math.round(safeRect.height),
    }
  })

  expect(metrics).not.toBeNull()
  expect(metrics!.docOverflowX).toBeLessThanOrEqual(0)
  expect(metrics!.textOverflowX).toBeLessThanOrEqual(1)
  expect(metrics!.safeInsideSvg).toBe(true)
  expect(metrics!.h1InsideSafeX).toBe(true)
  expect(metrics!.safeWidth).toBeGreaterThan(140)
  expect(metrics!.safeHeight).toBeGreaterThan(120)
}

test('a Tree without theme.bubbleShape renders the classic round circle on public pages', async ({ browser }) => {
  const { page, errors } = await newPage(browser)
  await page.goto(`${origin}/classic/start`)
  await page.waitForLoadState('networkidle')

  const bubble = page.locator('.tree-frame:not([aria-hidden]) .bubble').first()
  await expect(bubble).toBeVisible()
  await expect(bubble).not.toHaveClass(/bubble--shaped/)
  await expect(bubble.locator('svg.bubble-shape-svg')).toHaveCount(0)
  const radius = await bubble.evaluate((el) => getComputedStyle(el).borderRadius)
  expect(radius).not.toBe('0px')
  expect(errors).toEqual([])

  await shoot(page, 'classic-circle')
})

test('a Tree with an organic seed renders the deterministic SVG Fourier bubble cleanly without clipping on desktop and mobile', async ({ browser }) => {
  const { page, errors } = await newPage(browser, { width: 1280, height: 720 })
  await page.goto(`${origin}/organic/start`)
  await page.waitForLoadState('networkidle')

  const expected = generateBubbleShape({ seed: 42, style: 'organic' })
  const bubble = page.locator('.tree-frame:not([aria-hidden]) .bubble--shaped').first()
  await expect(bubble).toBeVisible()
  await expect(bubble).toHaveAttribute('data-bubble-shape', 'organic')
  await expect(bubble).toHaveAttribute('data-bubble-seed', '42')
  await expect(bubble.locator('svg.bubble-shape-svg')).toHaveAttribute('viewBox', expected.viewBox)
  await expect(bubble.locator('path.bubble-shape-path')).toHaveAttribute('d', expected.path)

  await expectNoContentClipping(page)
  expect(errors).toEqual([])
  await shoot(page, 'organic-seed-42')

  await page.setViewportSize({ width: 390, height: 844 })
  await expectNoContentClipping(page)
})

test('editor Theme Panel toggles custom seed shape, edits and randomizes seeds, switches Organic/Puffy, previews live, and persists to public page', async ({ browser }) => {
  const { page, errors } = await loggedIn(browser)
  await page.goto(`${origin}/admin/trees/editable/full`)
  await page.waitForLoadState('networkidle')

  const editedBubble = page.locator('.tree-frame:not([aria-hidden]) .bubble').first()
  await expect(editedBubble.locator('svg.bubble-shape-svg')).toHaveCount(0)

  await openSettings(page)
  const section = shapeSection(page)
  await section.scrollIntoViewIfNeeded()
  await expect(section).toBeVisible()

  const preview = section.locator('[data-bubble-shape-preview]')
  await expect(preview).toHaveAttribute('data-bubble-shape-preview', 'circle')

  const toggle = section.getByRole('switch', { name: 'Custom seed shape' })
  await expect(toggle).toHaveAttribute('aria-checked', 'false')

  const enabledWrite = themeWrite(page)
  await toggle.click()
  expect((await enabledWrite).status()).toBe(200)

  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  await expect(preview).toHaveAttribute('data-bubble-shape-preview', 'organic')
  await expect(preview).toHaveAttribute('data-bubble-shape-seed', '42')
  await expect(editedBubble).toHaveAttribute('data-bubble-shape', 'organic')
  await expect(editedBubble).toHaveAttribute('data-bubble-seed', '42')

  const seedInput = section.getByLabel('Shape seed')
  const negWrite = themeWrite(page)
  await seedInput.fill('-77')
  await expect(preview).toHaveAttribute('data-bubble-shape-seed', '-77')
  await expect(editedBubble).toHaveAttribute('data-bubble-seed', '-77')
  expect((await negWrite).status()).toBe(200)

  const zeroWrite = themeWrite(page)
  await seedInput.fill('0')
  await expect(preview).toHaveAttribute('data-bubble-shape-seed', '0')
  await expect(editedBubble).toHaveAttribute('data-bubble-seed', '0')
  expect((await zeroWrite).status()).toBe(200)

  const randomWrite = themeWrite(page)
  await section.getByRole('button', { name: 'Randomize seed' }).click()
  expect((await randomWrite).status()).toBe(200)
  const randomSeed = Number(await seedInput.inputValue())
  expect(Number.isInteger(randomSeed)).toBe(true)
  expect(randomSeed).not.toBe(0)
  await expect(preview).toHaveAttribute('data-bubble-shape-seed', String(randomSeed))
  await expect(editedBubble).toHaveAttribute('data-bubble-seed', String(randomSeed))

  const puffyWrite = themeWrite(page)
  await section.getByRole('radio', { name: 'Puffy cloud' }).click()
  expect((await puffyWrite).status()).toBe(200)
  await expect(preview).toHaveAttribute('data-bubble-shape-preview', 'puffy')
  await expect(editedBubble).toHaveAttribute('data-bubble-shape', 'puffy')

  const expectedPuffy = generateBubbleShape({ seed: randomSeed, style: 'puffy' })
  await expect(preview.locator('path.bubble-miniature-path')).toHaveAttribute('d', expectedPuffy.path)
  await expect(editedBubble.locator('path.bubble-shape-path')).toHaveAttribute('d', expectedPuffy.path)
  await shoot(page, 'theme-panel-bubble-shape')

  // Verify persistence across full page reload and Dutch chrome labels.
  await page.goto(`${origin}/admin/trees/editable/full?lang=nl`)
  await openSettings(page)
  const nlSection = shapeSection(page)
  await nlSection.scrollIntoViewIfNeeded()
  await expect(nlSection).toContainText('Bubbelvorm')
  await expect(nlSection).toContainText('Aangepaste vorm op basis van seed')
  await expect(nlSection.getByLabel('Vorm-seed')).toHaveValue(String(randomSeed))
  await expect(nlSection.getByRole('button', { name: 'Willekeurige seed' })).toBeVisible()
  await expect(nlSection.getByRole('radio', { name: 'Organisch' })).toBeVisible()
  await expect(nlSection.getByRole('radio', { name: 'Wolkachtig' })).toHaveAttribute('aria-checked', 'true')

  // Publish and verify the public page renders the exact puffy Fourier bubble cleanly.
  await settingsPanel(page).getByRole('switch', { name: 'Publiceren' }).click()
  await expect(settingsPanel(page).getByRole('switch', { name: 'Publiceren' })).toHaveAttribute('aria-checked', 'true')

  const reader = await newPage(browser, { width: 1280, height: 720 })
  await reader.page.goto(`${origin}/editable/full`)
  await reader.page.waitForLoadState('networkidle')
  const publicBubble = reader.page.locator('.tree-frame:not([aria-hidden]) .bubble--shaped').first()
  await expect(publicBubble).toHaveAttribute('data-bubble-shape', 'puffy')
  await expect(publicBubble).toHaveAttribute('data-bubble-seed', String(randomSeed))
  await expect(publicBubble.locator('path.bubble-shape-path')).toHaveAttribute('d', expectedPuffy.path)
  await expectNoContentClipping(reader.page)
  expect(reader.errors).toEqual([])
  await shoot(reader.page, 'puffy-seed')

  // Switch back to classic circle and confirm persistence.
  await page.goto(`${origin}/admin/trees/editable/full`)
  await openSettings(page)
  const resetSection = shapeSection(page)
  await resetSection.scrollIntoViewIfNeeded()
  const resetWrite = themeWrite(page)
  await resetSection.getByRole('switch', { name: 'Custom seed shape' }).click()
  expect((await resetWrite).status()).toBe(200)
  await expect(page.locator('.tree-frame:not([aria-hidden]) .bubble svg.bubble-shape-svg')).toHaveCount(0)

  await reader.page.goto(`${origin}/editable/full`)
  await reader.page.waitForLoadState('networkidle')
  await expect(reader.page.locator('.tree-frame:not([aria-hidden]) .bubble svg.bubble-shape-svg')).toHaveCount(0)
  expect(errors).toEqual([])
})
