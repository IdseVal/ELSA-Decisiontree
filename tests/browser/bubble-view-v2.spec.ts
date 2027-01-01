import { cp, mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { ADMIN_ENV, buildDataDir } from './admin.ts'
import { BASE_PORT, serveStore, stopServers } from './serve.ts'

const repo = fileURLToPath(new URL('../..', import.meta.url))
const RESULTS = path.join(repo, 'tests', 'browser', '.results')
const SHOTS =
  process.env.ELSA_SHOTS === '1'
    ? path.join(repo, 'docs', 'screenshots', 'issue-287')
    : path.join(RESULTS, 'shots', 'issue-287')
const PORT = BASE_PORT + 287

const ANNA = { email: 'anna@example.org', name: 'Anna de Vries', password: 'annas first password' }

let origin: string

const LONG_BUBBLE_DESCRIPTION_EN = [
  'Organizations deploying automated decision systems in agrifood supply chains must evaluate overlapping legal, ethical, and technical duties under the [EU AI Act](#eu-ai-act) and sector-specific [data governance](#data-governance) standards.',
  ...Array.from(
    { length: 10 },
    (_, i) =>
      `Paragraph ${i + 2}: Comprehensive institutional analysis of lifecycle accountability, human oversight, transparency notices, dataset provenance, and continuous post-market monitoring across multi-actor cooperative networks. Operators must document input validation, robustness checks, bias mitigation thresholds, and clear escalation channels so every affected farmer, processor, or inspector can trace how an outcome was reached.`,
  ),
].join('\n\n')

const LONG_OVERLAY_DESCRIPTION_EN = [
  'This side-bubble explanation provides extended legal context on [algorithmic transparency](#transparency-duty) obligations and cross-border compliance expectations.',
  ...Array.from(
    { length: 10 },
    (_, i) =>
      `Guidance section ${i + 2}: When algorithmic scoring or automated triage influences commercial access, financing, or regulatory inspections, providers and deployers must maintain auditable technical documentation, plain-language user disclosures, and accessible recourse mechanisms tailored to small and medium enterprises.`,
  ),
].join('\n\n')

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  await mkdir(SHOTS, { recursive: true })
  await mkdir(RESULTS, { recursive: true })

  const dir = await buildDataDir({
    trees: [
      { folder: path.join(repo, 'trees', 'ethics-data-governance'), creator: ANNA.email },
      { folder: path.join(repo, 'trees', 'ai-act-applicability-agrifood'), creator: ANNA.email },
      { folder: path.join(repo, 'trees', 'ai-act-example'), id: 'hidden-target', hidden: true, creator: ANNA.email },
      { folder: path.join(repo, 'tests', 'fixtures', 'carousel'), id: 'v2-showcase', creator: ANNA.email },
    ],
    accounts: [ANNA],
  })

  // Enrich v2-showcase with a 2,800+ char multi-paragraph Bubble, a 2,600+ char Side-Bubble Overlay,
  // 10 named outgoing relations (8 local + 1 available external + 1 hidden/unavailable external),
  // Sources, Explainers, and Carousel images.
  const showcaseDir = path.join(dir, 'trees', 'v2-showcase')
  const showcasePath = path.join(showcaseDir, 'tree.json')
  const raw = JSON.parse(await readFile(showcasePath, 'utf8')) as {
    title: Record<string, string>
    root: string
    nodes: Array<Record<string, unknown>>
  }
  await cp(path.join(repo, 'trees', 'ai-act-example', 'images', 'eu-map.png'), path.join(showcaseDir, 'images', 'eu-map.png'))

  const fiveNode = raw.nodes.find((node) => node.id === 'five') as Record<string, unknown>
  const localTargets = ['two', 'done', 'step-3', 'step-4', 'step-5', 'step-6', 'step-7', 'step-8']
  for (const id of localTargets.slice(2)) {
    raw.nodes.push({
      id,
      title: { en: `Outcome ${id}`, nl: `Uitkomst ${id}` },
      description: { en: `Detailed outcome guidance for ${id}.`, nl: `Uitgebreide toelichting voor ${id}.` },
      metadata: { version: '1.0' },
      terminal: { label: { en: 'Guidance ready', nl: 'Advies gereed' } },
    })
  }

  raw.nodes.push({
    id: 'deep-aside',
    title: { en: 'Extended legal explanation', nl: 'Uitgebreide juridische uitleg' },
    description: {
      en: LONG_OVERLAY_DESCRIPTION_EN,
      nl: LONG_OVERLAY_DESCRIPTION_EN,
    },
    metadata: { version: '1.0' },
    sources: [
      {
        kind: 'legal',
        label: { en: 'Article 13 EU AI Act', nl: 'Artikel 13 EU AI-verordening' },
        url: 'https://eur-lex.europa.eu/eli/reg/2024/1689/oj',
      },
      {
        kind: 'literature',
        label: { en: 'ELSA Governance Handbook (2026)', nl: 'ELSA Governance Handboek (2026)' },
        url: 'https://example.org/handbook',
      },
    ],
    images: [
      {
        file: 'eu-map.png',
        description: { en: 'European regulatory coverage map', nl: 'Europese kaart van regelgeving' },
        credit: 'Map: Example Cartography, CC BY 4.0',
      },
    ],
    explainers: [
      {
        id: 'transparency-duty',
        term: { en: 'Algorithmic transparency', nl: 'Algoritmische transparantie' },
        text: {
          en: 'Duty to explain system capabilities, limitations, and human oversight measures clearly.',
          nl: 'Plicht om systeemeigenschappen, beperkingen en menselijk toezicht helder uit te leggen.',
        },
      },
    ],
  })

  fiveNode.title = {
    en: 'Multi-pathway Agrifood AI & Data Governance Assessment',
    nl: 'Meervoudige Agrifood AI & Datagovernance Beoordeling',
  }
  fiveNode.description = {
    en: LONG_BUBBLE_DESCRIPTION_EN,
    nl: LONG_BUBBLE_DESCRIPTION_EN,
  }
  fiveNode.explainers = [
    {
      id: 'eu-ai-act',
      term: { en: 'EU AI Act', nl: 'EU AI-verordening' },
      text: {
        en: 'Regulation (EU) 2024/1689 laying down harmonised rules on artificial intelligence across the European Union.',
        nl: 'Verordening (EU) 2024/1689 met geharmoniseerde regels voor kunstmatige intelligentie in de Europese Unie.',
      },
    },
    {
      id: 'data-governance',
      term: { en: 'Data governance', nl: 'Datagovernance' },
      text: {
        en: 'Rules, roles, and safeguards governing how agricultural and operational data are shared and reused.',
        nl: 'Regels, rollen en waarborgen voor het delen en hergebruiken van agrarische en operationele gegevens.',
      },
    },
  ]
  fiveNode.sources = [
    {
      kind: 'legal',
      label: { en: 'Regulation (EU) 2024/1689 (AI Act)', nl: 'Verordening (EU) 2024/1689 (AI-verordening)' },
      url: 'https://eur-lex.europa.eu/eli/reg/2024/1689/oj',
    },
    {
      kind: 'case-law',
      label: { en: 'CJEU Case C-634/21 SCHUFA', nl: 'HvJ EU Zaak C-634/21 SCHUFA' },
      url: 'https://curia.europa.eu/juris/liste.jsf?num=C-634/21',
    },
    {
      kind: 'literature',
      label: { en: 'Agrifood Data Ethics Framework', nl: 'Agrifood Data-ethiek Kader' },
      url: 'https://example.org/agrifood-ethics',
    },
  ]
  fiveNode.options = [
    {
      title: { en: 'Extended legal explanation', nl: 'Uitgebreide juridische uitleg' },
      target: 'deep-aside',
    },
  ]
  fiveNode.relations = [
    { label: { en: '1. Internal data audit', nl: '1. Interne data-audit' }, target: 'two' },
    { label: { en: '2. Cooperative sharing', nl: '2. Coöperatief delen' }, target: 'done' },
    { label: { en: '3. Sensor provenance', nl: '3. Sensorherkomst' }, target: 'step-3' },
    { label: { en: '4. Farmer consent', nl: '4. Toestemming boer' }, target: 'step-4' },
    { label: { en: '5. Bias review', nl: '5. Bias-controle' }, target: 'step-5' },
    { label: { en: '6. Human oversight', nl: '6. Menselijk toezicht' }, target: 'step-6' },
    { label: { en: '7. Export controls', nl: '7. Exportbeheer' }, target: 'step-7' },
    { label: { en: '8. Incident log', nl: '8. Incidentenlogboek' }, target: 'step-8' },
    {
      label: { en: '9. Check EU AI Act', nl: '9. Controleer EU AI-verordening' },
      target: 'ai-act-applicability-agrifood:start',
    },
    {
      label: { en: '10. Unpublished partner tree', nl: '10. Niet-gepubliceerde boom' },
      target: 'hidden-target:start',
    },
  ]

  const updated = `${JSON.stringify(raw, null, 2)}\n`
  await writeFile(showcasePath, updated)
  await writeFile(path.join(showcaseDir, 'draft.json'), updated)

  origin = await serveStore(dir, PORT, ADMIN_ENV)
})

test.afterAll(async () => {
  await stopServers()
})

async function newPage(
  browser: Browser,
  viewport = { width: 1280, height: 720 },
): Promise<{ page: Page; errors: string[] }> {
  const context = await browser.newContext({
    viewport,
    permissions: ['clipboard-read', 'clipboard-write'],
  })
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  return { page, errors }
}

async function shoot(page: Page, name: string, fullPage = false): Promise<void> {
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(250)
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage })
}

test('long multi-paragraph text (2,500+ chars) scrolls cleanly in Bubble and Side-Bubble Overlay with Sources, Explainers, and Carousel intact', async ({
  browser,
}) => {
  const { page, errors } = await newPage(browser, { width: 1280, height: 720 })
  await page.goto(`${origin}/v2-showcase/five`)
  await page.waitForLoadState('networkidle')

  const bubbleScroll = page.locator('.tree-frame:not([aria-hidden]) .bubble [data-description-box][data-scroll-body="true"]')
  await expect(bubbleScroll).toBeVisible()
  const textLen = await bubbleScroll.evaluate((el) => (el.textContent ?? '').length)
  expect(textLen).toBeGreaterThan(2500)

  const scrollMetrics = await bubbleScroll.evaluate((el) => ({
    scrollHeight: el.scrollHeight,
    clientHeight: el.clientHeight,
    docOverflowX: document.documentElement.scrollWidth - window.innerWidth,
  }))
  expect(scrollMetrics.scrollHeight).toBeGreaterThan(scrollMetrics.clientHeight + 100)
  expect(scrollMetrics.docOverflowX).toBeLessThanOrEqual(0)

  // Scroll inside Bubble smoothly
  await bubbleScroll.evaluate((el) => {
    el.scrollTop = 240
  })
  expect(await bubbleScroll.evaluate((el) => el.scrollTop)).toBeGreaterThan(200)
  await bubbleScroll.evaluate((el) => {
    el.scrollTop = 0
  })

  // Sources are present and open in a new tab
  const sources = page.locator('.tree-frame:not([aria-hidden]) .bubble .sources a')
  await expect(sources).toHaveCount(3)
  await expect(sources.first()).toHaveAttribute('target', '_blank')

  // Marked-text Explainer opens cleanly on click/hover without clipping
  const term = bubbleScroll.locator('.term').first()
  await expect(term).toHaveText('EU AI Act')
  await term.click()
  const explainer = page.locator('.tree-frame:not([aria-hidden]) .bubble .explainer[data-open]')
  await expect(explainer).toBeVisible()
  await expect(explainer).toContainText('Regulation (EU) 2024/1689')
  const explainerBox = (await explainer.boundingBox())!
  expect(explainerBox.x).toBeGreaterThanOrEqual(0)
  expect(explainerBox.x + explainerBox.width).toBeLessThanOrEqual(1280)
  await page.keyboard.press('Escape')
  await expect(explainer).toBeHidden()

  // Carousel strip and Enlarged View modal work cleanly
  const thumbnails = page.locator('.tree-frame:not([aria-hidden]) .carousel .thumbnail')
  await expect(thumbnails).toHaveCount(4)
  await thumbnails.first().click()
  const enlarged = page.locator('.carousel-sheet .sheet-panel')
  await expect(enlarged).toBeVisible()
  await expect(enlarged.locator('.credit')).toContainText('Example Studio')
  await page.keyboard.press('Escape')
  await expect(enlarged).toBeHidden()

  // Side-Bubble Overlay with 2,500+ chars scrolls cleanly with Sources & Explainer
  await page.locator('.options .sheet-open').first().click()
  const overlayPanel = page.locator('.overlay[open] .sheet-panel')
  await expect(overlayPanel).toBeVisible()
  const overlayScroll = overlayPanel.locator('[data-description-box][data-scroll-body="true"]')
  const overlayMetrics = await overlayScroll.evaluate((el) => ({
    len: (el.textContent ?? '').length,
    scrollHeight: el.scrollHeight,
    clientHeight: el.clientHeight,
  }))
  expect(overlayMetrics.len).toBeGreaterThan(2500)
  expect(overlayMetrics.scrollHeight).toBeGreaterThan(overlayMetrics.clientHeight + 100)
  await expect(overlayPanel.locator('.sources a')).toHaveCount(2)
  await overlayScroll.locator('.term').first().click()
  await expect(overlayPanel.locator('.explainer[data-open]')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(overlayPanel.locator('.explainer[data-open]')).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(overlayPanel).toBeHidden()

  expect(errors).toEqual([])
  await page.context().close()
})

test('a Node with 10 named outgoing relations renders cleanly on desktop (1280x720) and mobile (390x844) with zero horizontal overflow', async ({
  browser,
}) => {
  const { page, errors } = await newPage(browser, { width: 1280, height: 720 })
  await page.goto(`${origin}/v2-showcase/five`)
  await page.waitForLoadState('networkidle')

  const tray = page.locator('.tree-frame:not([aria-hidden]) .answers[data-unbounded-relations="true"]')
  await expect(tray).toBeVisible()
  const controls = tray.locator('> .answer')
  await expect(controls).toHaveCount(10)

  // Unavailable external target shows clear disabled state
  const unavailable = tray.locator('[data-external-unavailable]')
  await expect(unavailable).toBeDisabled()
  await expect(unavailable).toHaveAttribute('aria-disabled', 'true')
  await expect(unavailable).toContainText('External tree unavailable')

  // V2.1: zero Bubble/Graph mode toggle in top header bar
  await expect(page.locator('header.node-chrome [data-view-toggle-slot], header.node-chrome [data-view-toggle]')).toHaveCount(0)

  for (const [width, height, shotName] of [
    [1280, 720, 'unbounded-relations-desktop-1280x720'],
    [390, 844, 'unbounded-relations-mobile-390x844'],
  ] as const) {
    await page.setViewportSize({ width, height })
    const metrics = await page.evaluate(() => {
      const buttons = [...document.querySelectorAll('.tree-frame:not([aria-hidden]) .answers > .answer')]
      const rects = buttons.map((b) => b.getBoundingClientRect())
      const outside = rects.filter((r) => r.left < -1 || r.right > window.innerWidth + 1).length
      return {
        count: buttons.length,
        docOverflowX: document.documentElement.scrollWidth - window.innerWidth,
        outside,
      }
    })
    expect(metrics.count, `${width}x${height}`).toBe(10)
    expect(metrics.docOverflowX, `${width}x${height}: zero horizontal overflow`).toBeLessThanOrEqual(0)
    expect(metrics.outside, `${width}x${height}: all buttons within viewport width`).toBe(0)
    await shoot(page, shotName, true)
  }

  expect(errors).toEqual([])
  await page.context().close()
})

test('Share button copies exact canonical /<tree-id>/<node-id> URL (preserving non-default ?lang, stripping trail) and direct URL opens straight to that Node', async ({
  browser,
}) => {
  const { page, errors } = await newPage(browser, { width: 1280, height: 720 })
  await page.goto(`${origin}/ethics-data-governance/start/data-quality-bias`)
  await page.waitForLoadState('networkidle')

  const shareBtn = page.locator('header button.share')
  await shareBtn.click()
  await expect(shareBtn).toHaveAttribute('data-copied', 'true')
  await expect(page.locator('.share-said')).toHaveText('Link copied')

  const copiedEn = await page.evaluate(() => navigator.clipboard.readText())
  expect(copiedEn).toBe(`${origin}/ethics-data-governance/data-quality-bias`)

  // Opening the copied URL in a fresh context bypasses Starting Page and loads that exact Node
  const recipient = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  const theirPage = await recipient.newPage()
  await theirPage.goto(copiedEn)
  await expect(theirPage.locator('main[data-start-page]')).toHaveCount(0)
  await expect(theirPage.locator('.tree-frame:not([aria-hidden]) .bubble[data-node="data-quality-bias"]')).toBeVisible()
  await expect(theirPage.locator('.up-arrow')).toHaveCount(0)
  await recipient.close()

  // Switch to Dutch and verify ?lang=nl is preserved while ?trail= is stripped
  await page.goto(`${origin}/ai-act-applicability-agrifood/article-2-exclusions?lang=nl&trail=ethics-data-governance%3Astart`)
  await page.locator('header button.share').click()
  await expect(page.locator('.share-said')).toHaveText('Link gekopieerd')
  const copiedNl = await page.evaluate(() => navigator.clipboard.readText())
  expect(copiedNl).toBe(`${origin}/ai-act-applicability-agrifood/article-2-exclusions?lang=nl`)

  expect(errors).toEqual([])
  await page.context().close()
})

test('seamless cross-tree navigation (en & nl) styled in target Tree palette with zero popup, multi-step back-arrow return, and TOCTOU unavailable resilience', async ({
  browser,
}) => {
  const { page, errors } = await newPage(browser, { width: 1280, height: 720 })

  // Start on ethics-data-governance (Fourier bubble + cross-tree relation to ai-act-applicability-agrifood:start)
  await page.goto(`${origin}/ethics-data-governance/start`)
  await page.waitForLoadState('networkidle')
  await shoot(page, 'fourier-bubble-desktop-1280x720')

  const crossBtn = page.locator('[data-external-target="ai-act-applicability-agrifood:start"]')
  await expect(crossBtn).toBeVisible()
  await expect(crossBtn).toHaveAttribute('data-external-theme', '')
  await expect(crossBtn.locator('[data-external-tree-title]')).toContainText(
    'Does the EU AI Act apply to my agrifood AI system?',
  )

  const themeMetrics = await crossBtn.evaluate((el) => {
    const style = getComputedStyle(el)
    const badge = el.querySelector<HTMLElement>('[data-external-tree-title]')!
    const badgeStyle = getComputedStyle(badge)
    return {
      extSurface: el.style.getPropertyValue('--ext-surface').trim(),
      extAccent: el.style.getPropertyValue('--ext-accent').trim(),
      extAccentSecondary: el.style.getPropertyValue('--ext-accent-secondary').trim(),
      extText: el.style.getPropertyValue('--ext-text').trim(),
      bg: style.backgroundColor,
      border: style.borderTopColor,
      color: style.color,
      badgeBg: badgeStyle.backgroundColor,
      badgeColor: badgeStyle.color,
    }
  })
  expect(themeMetrics).toMatchObject({
    extSurface: '#f0f3f7',
    extAccent: '#ffc600',
    extAccentSecondary: '#159a2f',
    extText: '#2d2e33',
    bg: 'rgb(240, 243, 247)',
    border: 'rgb(21, 154, 47)',
    color: 'rgb(45, 46, 51)',
    badgeBg: 'rgb(255, 198, 0)',
    badgeColor: 'rgb(45, 46, 51)',
  })

  // Mobile zero horizontal overflow with themed external button
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  await page.setViewportSize({ width: 1280, height: 720 })

  // Clicking navigates immediately and seamlessly with ZERO confirmation popup
  await crossBtn.click()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(page).toHaveURL(`${origin}/ai-act-applicability-agrifood/start?trail=ethics-data-governance%3Astart`)
  await expect(page.locator('.tree-frame:not([aria-hidden]) .bubble[data-node="start"]')).toBeVisible()
  await expect(page.locator('.tree-frame:not([aria-hidden]) .bubble')).not.toHaveClass(/bubble--shaped/)

  // Walk one local step inside target tree, then return step-by-step via UpArrow back to source Tree
  await page.locator('.tree-frame:not([aria-hidden]) .answers > .answer--next').first().click()
  await expect(page).toHaveURL(/\/ai-act-applicability-agrifood\/start\/article-2-exclusions\?trail=ethics-data-governance%3Astart/)
  await page.locator('.tree-frame:not([aria-hidden]) .up-arrow').click()
  await expect(page).toHaveURL(`${origin}/ai-act-applicability-agrifood/start?trail=ethics-data-governance%3Astart`)

  // UpArrow now points cleanly back to ethics-data-governance/start
  const backToSource = page.locator('.tree-frame:not([aria-hidden]) .up-arrow')
  await expect(backToSource).toHaveAttribute('href', '/ethics-data-governance/start')
  await backToSource.click()
  await expect(page).toHaveURL(`${origin}/ethics-data-governance/start`)
  await expect(page.locator('.tree-frame:not([aria-hidden]) .bubble--shaped')).toBeVisible()

  // Reverse direction: ai-act-applicability-agrifood/high-risk external button wears ethics-data-governance palette
  await page.goto(`${origin}/ai-act-applicability-agrifood/high-risk`)
  const reverseBtn = page.locator('[data-external-target="ethics-data-governance:start"]')
  await expect(reverseBtn).toHaveAttribute('data-external-theme', '')
  await expect(reverseBtn.locator('[data-external-tree-title]')).toContainText(
    'Agrifood AI Ethics & Data Governance Guide',
  )
  const reverseVars = await reverseBtn.evaluate((el) => ({
    accent: el.style.getPropertyValue('--ext-accent').trim(),
    accentSecondary: el.style.getPropertyValue('--ext-accent-secondary').trim(),
    surface: el.style.getPropertyValue('--ext-surface').trim(),
  }))
  expect(reverseVars).toEqual({
    accent: '#1b6b3a',
    accentSecondary: '#2d5a8c',
    surface: '#ffffff',
  })

  // Dutch seamless cross-tree navigation preserving ?lang=nl with zero popup
  await page.goto(`${origin}/ethics-data-governance/start?lang=nl`)
  await page.locator('[data-external-target="ai-act-applicability-agrifood:start"]').click()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(page).toHaveURL(
    `${origin}/ai-act-applicability-agrifood/start?lang=nl&trail=ethics-data-governance%3Astart`,
  )
  await expect(page.locator('html')).toHaveAttribute('lang', 'nl')
  await expect(page.locator('.tree-frame:not([aria-hidden]) .up-arrow')).toHaveAttribute(
    'href',
    '/ethics-data-governance/start?lang=nl',
  )

  // Malformed or unpublished trail entries never 404; UpArrow skips unpublished ancestors
  const resilient = await page.goto(
    `${origin}/ai-act-applicability-agrifood/start?trail=ethics-data-governance:start,hidden-target:start,BAD!!TOKEN`,
  )
  expect(resilient?.status()).toBe(200)
  await expect(page.locator('.tree-frame:not([aria-hidden]) .up-arrow')).toHaveAttribute(
    'href',
    '/ethics-data-governance/start',
  )

  expect(errors).toEqual([])

  // TOCTOU unpublish guard: if graph.json returns 404 on click, stays put with zero popup and flips disabled
  const pageErrors: string[] = []
  page.on('pageerror', (err) => pageErrors.push(err.message))
  await page.goto(`${origin}/ethics-data-governance/start`)
  await page.route('**/ai-act-applicability-agrifood/graph.json', (route) =>
    route.fulfill({ status: 404, body: '' }),
  )
  await page.locator('[data-external-target="ai-act-applicability-agrifood:start"]').click()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(page).toHaveURL(`${origin}/ethics-data-governance/start`)
  await expect(page.locator('[data-external-unavailable]')).toBeDisabled()
  await expect(page.locator('[data-external-unavailable]')).toContainText('External tree unavailable')
  await page.unroute('**/ai-act-applicability-agrifood/graph.json')

  expect(pageErrors).toEqual([])
  await page.context().close()
})
