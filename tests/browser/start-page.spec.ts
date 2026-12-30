import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { PNG } from '../store/pictures.ts'
import { ADMIN_ENV, buildDataDir, login } from './admin.ts'
import { BASE_PORT, serveStore, stopServers } from './serve.ts'

const repo = fileURLToPath(new URL('../..', import.meta.url))
const RESULTS = path.join(repo, 'tests', 'browser', '.results')
const SHOTS =
  process.env.ELSA_SHOTS === '1'
    ? path.join(repo, 'docs', 'screenshots', 'issue-289')
    : path.join(RESULTS, 'shots')
const PORT = BASE_PORT + 289

const ANNA = { email: 'anna@example.org', name: 'Anna de Vries', password: 'annas first password' }
const BRAM = { email: 'bram@example.org', name: 'Bram Jansen', password: 'brams first password' }

let origin: string

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  await mkdir(SHOTS, { recursive: true })
  await mkdir(RESULTS, { recursive: true })
  const agrifood = path.join(repo, 'trees', 'ai-act-applicability-agrifood')
  const ethics = path.join(repo, 'trees', 'ethics-data-governance')
  const example = path.join(repo, 'trees', 'ai-act-example')

  const dir = await buildDataDir({
    trees: [
      { folder: agrifood, creator: ANNA.email, collaborators: [BRAM.email] },
      { folder: ethics, creator: ANNA.email },
      { folder: example, creator: ANNA.email },
      { folder: agrifood, id: 'default-cta-tree', creator: ANNA.email },
      { folder: example, id: 'hidden-cover', hidden: true, creator: ANNA.email },
    ],
    accounts: [ANNA, BRAM],
  })

  // Create a published variant with startPage enabled, long scrollable body, and NO custom buttonLabel
  // so default fallback ("Start tree" / "Start boom") and natural vertical scrolling are tested live.
  const defaultCtaDir = path.join(dir, 'trees', 'default-cta-tree')
  const parsed = JSON.parse(await readFile(path.join(defaultCtaDir, 'tree.json'), 'utf8'))
  delete parsed.startPage.buttonLabel
  const longParagraphs = Array.from(
    { length: 14 },
    (_, i) =>
      `Paragraph ${i + 1}: Detailed methodological framing for agrifood AI governance under Regulation (EU) 2024/1689, explaining how operators verify applicability, risk tiers, and institutional accountability across the food supply chain.`,
  ).join('\n\n')
  parsed.startPage.description.en = `${parsed.startPage.description.en}\n\n${longParagraphs}`
  const updated = `${JSON.stringify(parsed, null, 2)}\n`
  await writeFile(path.join(defaultCtaDir, 'tree.json'), updated)
  await writeFile(path.join(defaultCtaDir, 'draft.json'), updated)

  origin = await serveStore(dir, PORT, ADMIN_ENV)
})

test.afterAll(async () => {
  await stopServers()
})

async function loggedIn(browser: Browser, width = 1440, height = 900): Promise<{ page: Page; cookie: string }> {
  const context = await browser.newContext({ viewport: { width, height } })
  const page = await context.newPage()
  const { status, cookie } = await login(page, origin, ANNA.email, ANNA.password)
  expect(status).toBe(204)
  return { page, cookie }
}

async function shoot(page: Page, name: string, fullPage = false): Promise<void> {
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(350)
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage })
}

test.describe('Public Starting Page & direct Node routing', () => {
  test('a Tree with startPage opens at /<tree-id> on a non-bubble cover with custom button, cover image dialog, explainer, and one-click Share link', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      permissions: ['clipboard-read', 'clipboard-write'],
    })
    const page = await context.newPage()
    const externalRequests: string[] = []
    page.on('request', (req) => {
      if (!req.url().startsWith(origin) && !req.url().startsWith('data:')) externalRequests.push(req.url())
    })

    const response = await page.goto(`${origin}/ai-act-applicability-agrifood`)
    expect(response?.status()).toBe(200)
    expect(response?.headers()['set-cookie']).toBeUndefined()
    expect(page.url()).toBe(`${origin}/ai-act-applicability-agrifood`)

    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page.locator('main[data-start-page]')).toBeVisible()
    await expect(page.locator('.bubble')).toHaveCount(0)
    await expect(page.locator('#start-page-title')).toHaveText('EU AI Act Applicability for Agrifood AI')
    await expect(page.locator('main')).toContainText('By Anna de Vries and Bram Jansen')
    await expect(page.locator('footer.disclaimer')).toBeVisible()

    // Exactly one primary Start CTA displaying the creator's custom label
    const cta = page.locator('[data-start-page-cta]')
    await expect(cta).toHaveCount(1)
    await expect(cta).toContainText('Start applicability check')
    await expect(cta).toHaveAttribute('href', '/ai-act-applicability-agrifood/start')

    // Explainer popover works cleanly inside the editorial rich text
    const term = page.locator('[data-start-page-body] .term').first()
    await expect(term).toHaveText('EU AI Act')
    await term.click()
    await expect(page.locator('[data-start-page-body] .explainer[data-open]')).toContainText('Regulation (EU) 2024/1689')
    await page.keyboard.press('Escape')

    // Cover image opens accessible Enlarged View dialog with description and mandatory credit
    await page.locator('[data-start-page-cover-trigger]').click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText('Ssolbergj and Moonraker')
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)

    // One-click Share button copies exact /<tree-id> URL with instant visual confirmation
    const shareButton = page.locator('header button.share')
    await expect(shareButton).toContainText('Copy link')
    await shareButton.click()
    await expect(shareButton).toContainText('Link copied')
    const copiedEn = await page.evaluate(() => navigator.clipboard.readText())
    expect(copiedEn).toBe(`${origin}/ai-act-applicability-agrifood`)

    // Capture desktop screenshot of Starting Page
    await shoot(page, 'start-page-desktop-1440x900')

    // Language switch preserves Starting Page at /<tree-id>?lang=nl with Dutch custom CTA and Dutch Share link
    await page.locator('header .language-switch').getByRole('link', { name: 'Nederlands' }).click()
    await expect(page).toHaveURL(`${origin}/ai-act-applicability-agrifood?lang=nl`)
    await expect(page.locator('html')).toHaveAttribute('lang', 'nl')
    await expect(page.locator('#start-page-title')).toHaveText('Toepasbaarheid van de EU AI-verordening voor agrifood-AI')
    await expect(page.locator('[data-start-page-cta]')).toContainText('Start toepasbaarheidscheck')

    const shareNl = page.locator('header button.share')
    await shareNl.click()
    await expect(shareNl).toContainText('Link gekopieerd')
    const copiedNl = await page.evaluate(() => navigator.clipboard.readText())
    expect(copiedNl).toBe(`${origin}/ai-act-applicability-agrifood?lang=nl`)

    // Zero external runtime fetches
    expect(externalRequests).toEqual([])
    await context.close()
  })

  test('clicking the custom Start button enters root Node Bubble; direct Node URL bypasses Starting Page', async ({ page }) => {
    await page.goto(`${origin}/ai-act-applicability-agrifood`)
    await page.locator('[data-start-page-cta]').click()
    await expect(page).toHaveURL(`${origin}/ai-act-applicability-agrifood/start`)
    await expect(page.locator('.tree-frame:not([aria-hidden]) .bubble[data-node="start"]')).toBeVisible()

    // Opening a direct Node URL bypasses Starting Page completely
    const direct = await page.goto(`${origin}/ai-act-applicability-agrifood/article-2-exclusions`)
    expect(direct?.status()).toBe(200)
    await expect(page).toHaveURL(`${origin}/ai-act-applicability-agrifood/article-2-exclusions`)
    await expect(page.locator('main[data-start-page]')).toHaveCount(0)
    await expect(page.locator('.tree-frame:not([aria-hidden]) .bubble[data-node="article-2-exclusions"]')).toBeVisible()
  })

  test('a Tree with startPage omitting buttonLabel falls back to "Start tree" / "Start boom" and scrolls naturally with long text', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.goto(`${origin}/default-cta-tree`)
    await expect(page.locator('[data-start-page-cta]')).toContainText('Start tree')

    const metrics = await page.evaluate(() => ({
      scrollHeight: document.documentElement.scrollHeight,
      innerHeight: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }))
    expect(metrics.scrollHeight).toBeGreaterThan(metrics.innerHeight)
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth)

    await page.goto(`${origin}/default-cta-tree?lang=nl`)
    await expect(page.locator('[data-start-page-cta]')).toContainText('Start boom')
  })

  test('zero horizontal overflow on mobile (390x844) and laptop (1280x720) with mobile & companion screenshots', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(`${origin}/ai-act-applicability-agrifood`)
    await expect(page.locator('#start-page-title')).toBeVisible()
    const mobileOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }))
    expect(mobileOverflow.scrollWidth).toBeLessThanOrEqual(mobileOverflow.innerWidth)
    await shoot(page, 'start-page-mobile-390x844', true)

    await page.setViewportSize({ width: 1280, height: 720 })
    await page.goto(`${origin}/ethics-data-governance`)
    await expect(page.locator('#start-page-title')).toHaveText('Agrifood AI Ethics & Data Governance Guide')
    await expect(page.locator('[data-start-page-cta]')).toContainText('Start governance review')
    const laptopOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }))
    expect(laptopOverflow.scrollWidth).toBeLessThanOrEqual(laptopOverflow.innerWidth)
    await shoot(page, 'start-page-ethics-desktop-1280x720')
  })

  test('a Tree without startPage redirects 307 from /<tree-id> directly to its root Node Bubble', async ({ page, request }) => {
    const rawEn = await request.get(`${origin}/ai-act-example`, { maxRedirects: 0 })
    expect(rawEn.status()).toBe(307)
    expect(rawEn.headers().location).toBe('/ai-act-example/start')

    const rawNl = await request.get(`${origin}/ai-act-example?lang=nl`, { maxRedirects: 0 })
    expect(rawNl.status()).toBe(307)
    expect(rawNl.headers().location).toBe('/ai-act-example/start?lang=nl')

    await page.goto(`${origin}/ai-act-example`)
    await expect(page).toHaveURL(`${origin}/ai-act-example/start`)
    await expect(page.locator('.tree-frame:not([aria-hidden]) .bubble[data-node="start"]')).toBeVisible()
  })

  test('findability: Starting Page carries canonical, hreflang, dataset JSON-LD once and matches sitemap.xml', async ({
    page,
    request,
  }) => {
    await page.goto(`${origin}/ai-act-applicability-agrifood`)
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `${origin}/ai-act-applicability-agrifood`)
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /EU AI Act/)

    const startJsonLd = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!)
    expect(startJsonLd['@graph'].some((e: { '@type': string }) => e['@type'] === 'Dataset')).toBe(true)
    expect(startJsonLd['@graph'].some((e: { '@type': string }) => e['@type'] === 'WebPage')).toBe(true)

    // Root Node page does NOT duplicate Dataset when startPage is enabled
    await page.goto(`${origin}/ai-act-applicability-agrifood/start`)
    const rootJsonLd = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!)
    expect(rootJsonLd['@graph'].some((e: { '@type': string }) => e['@type'] === 'Dataset')).toBe(false)

    const sitemap = await (await request.get(`${origin}/sitemap.xml`)).text()
    expect(sitemap).toContain(`<loc>${origin}/ai-act-applicability-agrifood</loc>`)
    expect(sitemap).toContain(`<loc>${origin}/ai-act-applicability-agrifood?lang=nl</loc>`)
  })
})

test.describe('Editor Starting Page toggle, in-place editing, Preview, and persistence', () => {
  test('creator enables Starting Page, customizes title/body/button/image across languages, previews it, and disables it cleanly across reload', async ({
    browser,
  }) => {
    const { page, cookie } = await loggedIn(browser, 1440, 900)

    // Initially hidden-cover has no startPage -> /admin/trees/hidden-cover redirects 307 to root
    await page.goto(`${origin}/admin/trees/hidden-cover`)
    await expect(page).toHaveURL(`${origin}/admin/trees/hidden-cover/start`)

    // Open Settings panel and toggle Starting page ON
    const settingsBtn = page.locator('.panel-sheet > .sheet-open')
    const panel = page.locator('.panel-sheet > .sheet-panel')
    const reread = page.waitForResponse((res) => res.url().endsWith('/admin/api/accounts'))
    await settingsBtn.click()
    await reread
    const startPageSwitch = panel.getByRole('switch', { name: 'Starting page' })
    await expect(startPageSwitch).toHaveAttribute('aria-checked', 'false')
    await startPageSwitch.click()
    await expect(startPageSwitch).toHaveAttribute('aria-checked', 'true')

    // Click "Edit starting page" to open in-place editor at /admin/trees/hidden-cover
    const editLink = panel.locator('[data-edit-start-page]')
    await expect(editLink).toBeVisible()
    await editLink.click()
    await expect(page).toHaveURL(`${origin}/admin/trees/hidden-cover`)

    // Edit English title, long body text, and custom start button label
    const titleField = page.locator('[data-start-page-field="title"]')
    const descField = page.locator('[data-start-page-field="description"]')
    const buttonField = page.locator('[data-start-page-field="buttonLabel"]')

    await titleField.fill('Custom Editorial Cover Heading')
    await descField.fill(
      'Welcome to this **interactive assessment**.\n\nRead through the methodology notes below and click the custom button to enter the first step.',
    )
    await buttonField.fill('Launch AI check')
    await buttonField.blur()
    await expect(page.locator('[data-start-page-cta-preview]')).toContainText('Launch AI check')
    await expect(page.locator('.editor-status')).toContainText('Saved', { timeout: 10_000 })

    // Upload a cover image and fill credit + description
    await page.getByLabel('Upload cover image').setInputFiles({
      name: 'cover.png',
      mimeType: 'image/png',
      buffer: PNG,
    })
    const creditField = page.locator('[data-start-page-field="image.credit"]')
    await expect(creditField).toBeVisible({ timeout: 10_000 })
    await creditField.fill('ELSA Lab Studio, CC BY 4.0')
    await creditField.blur()
    const imgDescField = page.locator('[data-start-page-field="image.description"]')
    await imgDescField.fill('Cover visual for the editorial assessment')
    await imgDescField.blur()
    await expect(page.locator('.editor-status')).toContainText('Saved', { timeout: 10_000 })

    // Capture Starting Page Editor screenshot
    await shoot(page, 'start-page-editor-desktop-1440x900')

    // Switch to Dutch via chrome language switch (flushes pending writes first) and customize Dutch fields
    await page.locator('header .language-switch').getByRole('link', { name: 'Nederlands' }).click()
    await expect(page).toHaveURL(`${origin}/admin/trees/hidden-cover?lang=nl`)
    await page.locator('[data-start-page-field="title"]').fill('Aangepaste Redactionele Omslag')
    await page.locator('[data-start-page-field="description"]').fill('Welkom bij deze **interactieve toets** in het Nederlands.')
    await page.locator('[data-start-page-field="buttonLabel"]').fill('Start AI-check')
    await page.locator('[data-start-page-field="buttonLabel"]').blur()
    await expect(page.locator('.editor-status')).toContainText('Opgeslagen', { timeout: 10_000 })

    // Reload English editor and verify full persistence
    await page.goto(`${origin}/admin/trees/hidden-cover`)
    await expect(page.locator('[data-start-page-field="title"]')).toHaveValue('Custom Editorial Cover Heading')
    await expect(page.locator('[data-start-page-field="description"]')).toHaveValue(/interactive assessment/)
    await expect(page.locator('[data-start-page-field="buttonLabel"]')).toHaveValue('Launch AI check')
    await expect(page.locator('[data-start-page-field="image.credit"]')).toHaveValue('ELSA Lab Studio, CC BY 4.0')

    // Open Preview mode from the Starting Page Editor
    await page.locator('.preview-button').click()
    await expect(page).toHaveURL(`${origin}/admin/preview/hidden-cover`)
    await expect(page.locator('#start-page-title')).toHaveText('Custom Editorial Cover Heading')
    await expect(page.locator('[data-start-page-cta]')).toContainText('Launch AI check')
    await expect(page.locator('.preview-back')).toBeVisible()

    // Switch Preview to Dutch and verify Dutch custom CTA
    await page.locator('header .language-switch').getByRole('link', { name: 'Nederlands' }).click()
    await expect(page).toHaveURL(`${origin}/admin/preview/hidden-cover?lang=nl`)
    await expect(page.locator('#start-page-title')).toHaveText('Aangepaste Redactionele Omslag')
    await expect(page.locator('[data-start-page-cta]')).toContainText('Start AI-check')

    // Click custom Start button inside Preview -> enters root Node Bubble preview
    await page.locator('[data-start-page-cta]').click()
    await expect(page).toHaveURL(`${origin}/admin/preview/hidden-cover/start?lang=nl`)
    await expect(page.locator('.tree-frame:not([aria-hidden]) .bubble[data-node="start"]')).toBeVisible()

    // Return to Starting Page Preview and click Back to the editor
    await page.goto(`${origin}/admin/preview/hidden-cover`)
    await page.locator('.preview-back').click()
    await expect(page).toHaveURL(`${origin}/admin/trees/hidden-cover`)

    // Disable Starting Page cleanly via the Starting Page Editor toggle
    await page.locator('#start-page-editor-toggle').click()
    await expect(page).toHaveURL(`${origin}/admin/trees/hidden-cover/start`)

    // Reload and verify disable persisted cleanly
    await page.reload()
    const rereadAfter = page.waitForResponse((res) => res.url().endsWith('/admin/api/accounts'))
    await page.locator('.panel-sheet > .sheet-open').click()
    await rereadAfter
    await expect(page.locator('.panel-sheet > .sheet-panel').getByRole('switch', { name: 'Starting page' })).toHaveAttribute(
      'aria-checked',
      'false',
    )

    // Bare preview now redirects 307 to root preview again
    const previewRedirect = await page.request.get(`${origin}/admin/preview/hidden-cover`, {
      maxRedirects: 0,
      headers: { Cookie: cookie },
    })
    expect(previewRedirect.status()).toBe(307)
    expect(previewRedirect.headers().location).toBe('/admin/preview/hidden-cover/start')

    await page.context().close()
  })
})
