import { cp, mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { ADMIN_ENV, buildDataDir, login } from './admin.ts'
import { BASE_PORT, serveStore, stopServers } from './serve.ts'

const repo = fileURLToPath(new URL('../..', import.meta.url))
const RESULTS = path.join(repo, 'tests', 'browser', '.results')
const SHOTS =
  process.env.ELSA_SHOTS === '1'
    ? path.join(repo, 'docs', 'screenshots', 'issue-308')
    : path.join(RESULTS, 'shots', 'issue-308')
const PORT = BASE_PORT + 308

const ANNA = { email: 'anna@example.org', name: 'Anna de Vries', password: 'annas first password' }

const LONG_DESCRIPTION = [
  'Organizations deploying automated decision systems in agrifood supply chains must evaluate overlapping duties under the [EU AI Act](#eu-ai-act) and sector-specific [data governance](#data-governance) standards.',
  ...Array.from(
    { length: 8 },
    (_, i) =>
      `Paragraph ${i + 2}: Comprehensive institutional analysis of lifecycle accountability, human oversight, transparency notices, dataset provenance, and post-market monitoring across multi-actor cooperative networks. Operators must document input validation, robustness checks, bias mitigation thresholds, and clear escalation channels so every affected farmer, processor, or inspector can trace how an outcome was reached.`,
  ),
].join('\n\n')

const LONG_OVERLAY_DESCRIPTION = [
  'This side-bubble explanation provides extended context on [algorithmic transparency](#transparency-duty) obligations and cross-border compliance expectations.',
  ...Array.from(
    { length: 7 },
    (_, i) =>
      `Guidance section ${i + 2}: Providers and deployers must maintain auditable technical documentation, plain-language disclosures, and accessible recourse mechanisms tailored to small and medium enterprises.`,
  ),
].join('\n\n')

interface ZoneMetrics {
  viewport: string
  interiorHeight: number
  topHeight: number
  topGap: number
  imageHeight: number
  middleHeight: number
  middleShare: number
  descHeight: number
  descScrollHeight: number
  descScrollable: boolean
  bottomHeight: number
  bottomGap: number
  sourcesScrollable: boolean
  docOverflowX: number
}

const reportRows: string[] = []
let origin: string

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  await mkdir(SHOTS, { recursive: true })
  await mkdir(RESULTS, { recursive: true })

  const dir = await buildDataDir({
    trees: [
      { folder: path.join(repo, 'tests', 'fixtures', 'carousel'), id: 'v21-showcase', creator: ANNA.email },
      { folder: path.join(repo, 'trees', 'ethics-data-governance'), creator: ANNA.email },
    ],
    accounts: [ANNA],
  })

  const showcaseDir = path.join(dir, 'trees', 'v21-showcase')
  const showcasePath = path.join(showcaseDir, 'tree.json')
  const raw = JSON.parse(await readFile(showcasePath, 'utf8')) as {
    nodes: Array<Record<string, unknown>>
  }
  await cp(path.join(repo, 'trees', 'ai-act-example', 'images', 'eu-map.png'), path.join(showcaseDir, 'images', 'eu-map.png'))

  const fiveNode = raw.nodes.find((node) => node.id === 'five') as Record<string, unknown>
  fiveNode.title = {
    en: 'Agrifood AI & Data Governance Assessment',
    nl: 'Agrifood AI & Datagovernance Beoordeling',
  }
  fiveNode.description = {
    en: LONG_DESCRIPTION,
    nl: LONG_DESCRIPTION,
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
        nl: 'Regels, rollen en waarborgen voor het delen en hergebruiken van agrarische gegevens.',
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

  raw.nodes.push(
    {
      id: 'deep-aside',
      title: { en: 'Extended legal explanation', nl: 'Uitgebreide juridische uitleg' },
      description: { en: LONG_OVERLAY_DESCRIPTION, nl: LONG_OVERLAY_DESCRIPTION },
      metadata: { version: '1.0' },
      sources: [
        {
          kind: 'legal',
          label: { en: 'Article 13 EU AI Act', nl: 'Artikel 13 EU AI-verordening' },
          url: 'https://eur-lex.europa.eu/eli/reg/2024/1689/oj',
        },
        {
          kind: 'literature',
          label: { en: 'ELSA Governance Handbook', nl: 'ELSA Governance Handboek' },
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
            nl: 'Plicht om systeemeigenschappen en beperkingen helder uit te leggen.',
          },
        },
      ],
    },
    {
      id: 'text-only',
      title: { en: 'Text-only regulatory guidance', nl: 'Alleen-tekst juridisch advies' },
      description: { en: LONG_DESCRIPTION, nl: LONG_DESCRIPTION },
      metadata: { version: '1.0' },
      explainers: fiveNode.explainers,
      terminal: { label: { en: 'Guidance ready', nl: 'Advies gereed' } },
    },
    {
      id: 'many-sources',
      title: { en: 'Node with 25 legal and academic sources', nl: 'Stap met 25 bronnen' },
      description: { en: LONG_DESCRIPTION, nl: LONG_DESCRIPTION },
      metadata: { version: '1.0' },
      images: [
        {
          file: 'eu-map.png',
          description: { en: 'European regulatory coverage map', nl: 'Europese kaart van regelgeving' },
          credit: 'Map: Example Cartography, CC BY 4.0',
        },
      ],
      sources: Array.from({ length: 25 }, (_, index) => ({
        kind: index % 3 === 0 ? 'legal' : index % 3 === 1 ? 'case-law' : 'literature',
        label: {
          en: `Source citation ${index + 1}: Regulation and case-law guidance`,
          nl: `Bronvermelding ${index + 1}: Regelgeving en jurisprudentie`,
        },
        url: `https://example.org/source-${index + 1}`,
      })),
      terminal: { label: { en: 'Review complete', nl: 'Beoordeling voltooid' } },
    },
  )

  const updated = `${JSON.stringify(raw, null, 2)}\n`
  await writeFile(showcasePath, updated)
  await writeFile(path.join(showcaseDir, 'draft.json'), updated)

  origin = await serveStore(dir, PORT, ADMIN_ENV)
})

test.afterAll(async () => {
  if (reportRows.length > 0) {
    await writeFile(
      path.join(RESULTS, 'bubble-interior-v21.md'),
      [
        '| View | Viewport | Interior (px) | Top Zone (px) | Main Img (px) | Desc Box (px) | Desc Share | Bottom Zone (px) | Top/Bot Gap (px) | Overflow-X |',
        '|---|---|---:|---:|---:|---:|---:|---:|---:|---:|',
        ...reportRows,
        '',
      ].join('\n'),
    )
  }
  await stopServers()
})

async function newPage(
  browser: Browser,
  viewport = { width: 1280, height: 720 },
): Promise<{ page: Page; errors: string[] }> {
  const context = await browser.newContext({ viewport })
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  return { page, errors }
}

async function shoot(page: Page, name: string): Promise<void> {
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(200)
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) })
}

async function measureZones(page: Page, containerSelector: string): Promise<ZoneMetrics> {
  await page.evaluate(() => document.fonts.ready)
  return page.evaluate((selector) => {
    const interior = document.querySelector<HTMLElement>(selector)!
    const topZone = interior.querySelector<HTMLElement>('[data-bubble-zone="top"]')!
    const middleZone = interior.querySelector<HTMLElement>('[data-bubble-zone="middle"]')!
    const bottomZone = interior.querySelector<HTMLElement>('[data-bubble-zone="bottom"]')
    const mainImg = topZone.querySelector<HTMLElement>('.main-image')
    const descBox = middleZone.querySelector<HTMLElement>('[data-description-box]')!
    const sourcesList = bottomZone?.querySelector<HTMLElement>('.sources-list') ?? null

    const iRect = interior.getBoundingClientRect()
    const tRect = topZone.getBoundingClientRect()
    const mRect = middleZone.getBoundingClientRect()
    const dRect = descBox.getBoundingClientRect()
    const bRect = bottomZone?.getBoundingClientRect() ?? null
    const imgRect = mainImg && mainImg.checkVisibility() ? mainImg.getBoundingClientRect() : null

    return {
      viewport: `${window.innerWidth}x${window.innerHeight}`,
      interiorHeight: Math.round(iRect.height),
      topHeight: Math.round(tRect.height),
      topGap: Math.round(tRect.top - iRect.top),
      imageHeight: Math.round(imgRect?.height ?? 0),
      middleHeight: Math.round(mRect.height),
      middleShare: Math.round((dRect.height / iRect.height) * 1000) / 10,
      descHeight: Math.round(dRect.height),
      descScrollHeight: Math.round(descBox.scrollHeight),
      descScrollable: descBox.scrollHeight > descBox.clientHeight + 2,
      bottomHeight: Math.round(bRect?.height ?? 0),
      bottomGap: bRect ? Math.round(iRect.bottom - bRect.bottom) : 0,
      sourcesScrollable: sourcesList ? sourcesList.scrollHeight > sourcesList.clientHeight + 2 : false,
      docOverflowX: document.documentElement.scrollWidth - window.innerWidth,
    }
  }, containerSelector)
}

function recordRow(label: string, m: ZoneMetrics): void {
  reportRows.push(
    `| ${label} | ${m.viewport} | ${m.interiorHeight} | ${m.topHeight} | ${m.imageHeight} | ${m.descHeight} | ${m.middleShare}% | ${m.bottomHeight} | ${m.topGap}/${m.bottomGap} | ${m.docOverflowX} |`,
  )
}

test('normal reader view pins compact image+title at top, Sources at bottom, and expands scrollable description box across desktop and mobile', async ({
  browser,
}) => {
  const { page, errors } = await newPage(browser, { width: 1280, height: 720 })
  await page.goto(`${origin}/v21-showcase/five`)
  await page.waitForLoadState('networkidle')

  const bubbleSelector = '.tree-frame:not([aria-hidden]) .bubble .bubble-text'

  for (const [width, height, shotName, minDescHeight] of [
    [1280, 720, 'reader-desktop-1280x720', 240],
    [1440, 900, 'reader-desktop-1440x900', 280],
    [390, 844, 'reader-mobile-390x844', 240],
  ] as const) {
    await page.setViewportSize({ width, height })
    const m = await measureZones(page, bubbleSelector)
    recordRow('Reader (Image + Sources)', m)

    expect(m.docOverflowX, `${m.viewport}: zero horizontal overflow`).toBeLessThanOrEqual(0)
    expect(Math.abs(m.topGap), `${m.viewport}: top zone pinned to top`).toBeLessThanOrEqual(2)
    expect(Math.abs(m.bottomGap), `${m.viewport}: bottom zone pinned to bottom`).toBeLessThanOrEqual(2)
    expect(m.imageHeight, `${m.viewport}: main image visible and compact`).toBeGreaterThanOrEqual(30)
    expect(m.imageHeight, `${m.viewport}: main image <= 14% of interior`).toBeLessThanOrEqual(0.14 * m.interiorHeight + 2)
    expect(m.descHeight, `${m.viewport}: expanded description box height`).toBeGreaterThanOrEqual(minDescHeight)
    expect(m.middleShare, `${m.viewport}: description claims >= 45% of interior`).toBeGreaterThanOrEqual(45)
    expect(m.descScrollable, `${m.viewport}: long description scrolls inside middle box`).toBe(true)

    await shoot(page, shotName)
  }

  // Smooth scrolling inside description box, Explainers, and Carousel stay 100% functional
  await page.setViewportSize({ width: 1280, height: 720 })
  const descBox = page.locator(`${bubbleSelector} [data-description-box]`)
  await descBox.evaluate((el) => {
    el.scrollTop = 180
  })
  expect(await descBox.evaluate((el) => el.scrollTop)).toBeGreaterThan(150)
  await descBox.evaluate((el) => {
    el.scrollTop = 0
  })

  await descBox.locator('.term').first().click()
  const explainer = page.locator('.tree-frame:not([aria-hidden]) .bubble .explainer[data-open]')
  await expect(explainer).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(explainer).toBeHidden()

  // Side-Bubble Overlay inherits the exact same three-zone expanded layout
  await page.locator('.options .sheet-open').first().click()
  const overlaySelector = '.overlay[open] .overlay-interior'
  await expect(page.locator(overlaySelector)).toBeVisible()
  const om = await measureZones(page, overlaySelector)
  recordRow('Reader Overlay (Image + Sources)', om)
  expect(Math.abs(om.topGap)).toBeLessThanOrEqual(2)
  expect(om.imageHeight).toBeGreaterThanOrEqual(30)
  expect(om.imageHeight).toBeLessThanOrEqual(0.14 * om.interiorHeight + 2)
  expect(om.descHeight).toBeGreaterThanOrEqual(280)
  expect(om.middleShare).toBeGreaterThanOrEqual(50)
  expect(om.descScrollable).toBe(true)
  await shoot(page, 'reader-overlay-desktop-1280x720')
  await page.keyboard.press('Escape')

  // Text-only public Node collapses empty image void and empty bottom zone
  await page.goto(`${origin}/v21-showcase/text-only`)
  await page.waitForLoadState('networkidle')
  await expect(page.locator('.bubble .main-image--empty')).toHaveCount(0)
  await expect(page.locator('.bubble [data-bubble-zone="bottom"]')).toHaveCount(0)
  const tm = await measureZones(page, bubbleSelector)
  recordRow('Reader (Text-only)', tm)
  expect(Math.abs(tm.topGap)).toBeLessThanOrEqual(2)
  expect(tm.imageHeight).toBe(0)
  expect(tm.bottomHeight).toBe(0)
  expect(tm.middleShare).toBeGreaterThanOrEqual(75)
  expect(tm.descHeight).toBeGreaterThanOrEqual(320)
  await shoot(page, 'reader-text-only-desktop-1280x720')

  // 25 Sources cap their own height and scroll smoothly without crushing Zone 2 (< 45%)
  await page.goto(`${origin}/v21-showcase/many-sources`)
  await page.waitForLoadState('networkidle')
  const sm = await measureZones(page, bubbleSelector)
  recordRow('Reader (25 Sources stress)', sm)
  expect(Math.abs(sm.topGap)).toBeLessThanOrEqual(2)
  expect(Math.abs(sm.bottomGap)).toBeLessThanOrEqual(2)
  expect(sm.sourcesScrollable).toBe(true)
  expect(sm.middleShare).toBeGreaterThanOrEqual(45)

  // Fourier bubble inherits the same three-zone layout without clipping or overflow
  await page.goto(`${origin}/ethics-data-governance/start`)
  await page.waitForLoadState('networkidle')
  const fm = await measureZones(page, bubbleSelector)
  recordRow('Reader Fourier (Organic)', fm)
  expect(fm.docOverflowX).toBeLessThanOrEqual(0)
  expect(Math.abs(fm.topGap)).toBeLessThanOrEqual(2)
  expect(fm.middleShare).toBeGreaterThanOrEqual(45)

  expect(errors).toEqual([])
  await page.context().close()
})

test('editor view pins image+title (or compact Add picture pill) at top, Sources at bottom, and expands editable description box across desktop and mobile', async ({
  browser,
}) => {
  const { page, errors } = await newPage(browser, { width: 1280, height: 720 })
  const { status } = await login(page, origin, ANNA.email, ANNA.password)
  expect(status).toBe(204)

  await page.goto(`${origin}/admin/trees/v21-showcase/five`)
  await page.waitForLoadState('networkidle')

  const bubbleSelector = '.tree-frame:not([aria-hidden]) .bubble .bubble-text'

  for (const [width, height, shotName, minDescHeight] of [
    [1280, 720, 'editor-desktop-1280x720', 200],
    [1440, 900, 'editor-desktop-1440x900', 260],
    [390, 844, 'editor-mobile-390x844', 185],
  ] as const) {
    await page.setViewportSize({ width, height })
    const blurred = await measureZones(page, bubbleSelector)
    recordRow('Editor Blurred (Image + Sources)', blurred)

    expect(blurred.docOverflowX, `${blurred.viewport}: zero horizontal overflow`).toBeLessThanOrEqual(0)
    expect(Math.abs(blurred.topGap), `${blurred.viewport}: top zone pinned to top`).toBeLessThanOrEqual(2)
    expect(Math.abs(blurred.bottomGap), `${blurred.viewport}: bottom zone pinned to bottom`).toBeLessThanOrEqual(2)
    expect(blurred.imageHeight, `${blurred.viewport}: main image <= 14% of interior`).toBeLessThanOrEqual(0.14 * blurred.interiorHeight + 2)
    expect(blurred.descHeight, `${blurred.viewport}: blurred editor description box height`).toBeGreaterThanOrEqual(minDescHeight)
    expect(blurred.middleShare, `${blurred.viewport}: blurred editor claims >= 45%`).toBeGreaterThanOrEqual(45)
    expect(blurred.descScrollable, `${blurred.viewport}: blurred description scrolls`).toBe(true)

    // `+ Add a source` stays pinned outside `.sources-list`, unclipped inside Zone 3, and clear of `.carousel`
    await expect(page.locator(`${bubbleSelector} .sources-list .sources-add`)).toHaveCount(0)
    const addSourceBtn = page.locator(`${bubbleSelector} [data-bubble-zone="bottom"] section.sources--editing > .sources-add .source-sheet--add > .sheet-open`)
    await expect(addSourceBtn, `${blurred.viewport}: + Add a source is visible`).toBeVisible()
    const addMetrics = await page.evaluate((selector) => {
      const interior = document.querySelector<HTMLElement>(selector)!
      const bottomZone = interior.querySelector<HTMLElement>('[data-bubble-zone="bottom"]')!
      const addBtn = bottomZone.querySelector<HTMLElement>('section.sources--editing > .sources-add .source-sheet--add > .sheet-open')!
      const carousel = document.querySelector<HTMLElement>('.tree-frame:not([aria-hidden]) .carousel')!
      const carouselTops = [carousel.getBoundingClientRect().top]
      for (const child of carousel.querySelectorAll<HTMLElement>('.carousel-strip, .carousel-sheet > .sheet-open, .editor-picker--strip')) {
        if (child.checkVisibility()) carouselTops.push(child.getBoundingClientRect().top)
      }
      const bRect = bottomZone.getBoundingClientRect()
      const aRect = addBtn.getBoundingClientRect()
      return {
        addTop: Math.round(aRect.top),
        addBottom: Math.round(aRect.bottom),
        addHeight: Math.round(aRect.height),
        bottomTop: Math.round(bRect.top),
        bottomBottom: Math.round(bRect.bottom),
        carouselTop: Math.round(Math.min(...carouselTops)),
      }
    }, bubbleSelector)
    expect(addMetrics.addHeight, `${blurred.viewport}: + Add a source is not clipped`).toBeGreaterThanOrEqual(16)
    expect(addMetrics.addTop, `${blurred.viewport}: + Add a source starts inside Zone 3`).toBeGreaterThanOrEqual(addMetrics.bottomTop - 1)
    expect(addMetrics.addBottom, `${blurred.viewport}: + Add a source ends inside Zone 3`).toBeLessThanOrEqual(addMetrics.bottomBottom + 1)
    expect(addMetrics.addBottom, `${blurred.viewport}: + Add a source clears Carousel cleanly`).toBeLessThanOrEqual(addMetrics.carouselTop - 2)

    // Focus the description field and verify the textarea fills the exact same expanded middle zone
    await page.locator(`${bubbleSelector} .editor-rendered`).click({ position: { x: 8, y: 8 } })
    const textarea = page.locator(`${bubbleSelector} textarea.editor-input[data-description-box][data-scroll-body="true"]`)
    await expect(textarea).toBeFocused()

    // Floating `.editor-rim` counter pill stays strictly inside `[4, viewportWidth - 4]`
    const rim = page.locator('.editor-rim')
    await expect(rim).toBeVisible()
    const rimBox = (await rim.boundingBox())!
    expect(rimBox.x, `${blurred.viewport}: floating editor rim left >= 4`).toBeGreaterThanOrEqual(4)
    expect(rimBox.x + rimBox.width, `${blurred.viewport}: floating editor rim right <= viewport - 4`).toBeLessThanOrEqual(width - 4)

    const focused = await measureZones(page, bubbleSelector)
    recordRow('Editor Focused (Image + Sources)', focused)
    expect(Math.abs(focused.descHeight - blurred.descHeight), `${focused.viewport}: zero height jump on focus`).toBeLessThanOrEqual(2)
    expect(focused.descScrollable, `${focused.viewport}: focused textarea scrolls smoothly`).toBe(true)
    await shoot(page, shotName)

    // Blur back to rendered state before next viewport
    await page.locator(`${bubbleSelector} h1 textarea`).focus()
    await expect(page.locator(`${bubbleSelector} .editor-rendered`)).toBeVisible()
  }

  // 25 Sources in Editor mode still keep Zone 2 >= 45% height with scrollable Sources list
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto(`${origin}/admin/trees/v21-showcase/many-sources`)
  await page.waitForLoadState('networkidle')
  const editorMany = await measureZones(page, bubbleSelector)
  recordRow('Editor (25 Sources stress)', editorMany)
  expect(editorMany.docOverflowX).toBeLessThanOrEqual(0)
  expect(editorMany.sourcesScrollable).toBe(true)
  expect(editorMany.middleShare).toBeGreaterThanOrEqual(45)

  // Editor on text-only Node shows compact single-row Add picture pill in top band
  await page.goto(`${origin}/admin/trees/v21-showcase/text-only`)
  await page.waitForLoadState('networkidle')
  const pill = page.locator(`${bubbleSelector} .editor-picker--slot`)
  await expect(pill).toBeVisible()
  const pillBox = (await pill.boundingBox())!
  expect(pillBox.height).toBeLessThanOrEqual(34)

  await page.locator(`${bubbleSelector} .editor-rendered`).click({ position: { x: 8, y: 8 } })
  const textOnlyFocused = await measureZones(page, bubbleSelector)
  recordRow('Editor Text-only Focused', textOnlyFocused)
  expect(textOnlyFocused.descHeight).toBeGreaterThanOrEqual(260)
  expect(textOnlyFocused.middleShare).toBeGreaterThanOrEqual(55)
  await shoot(page, 'editor-text-only-desktop-1280x720')

  // Verify editor autosave still works end-to-end inside the expanded textarea
  const textarea = page.locator(`${bubbleSelector} textarea.editor-input[data-description-box]`)
  const original = await textarea.inputValue()
  await textarea.fill(`${original}\n\nVerified V2.1 expanded editor autosave.`)
  await textarea.blur()
  await expect(page.getByRole('status')).toContainText(/^Saved \d/)

  expect(errors).toEqual([])
  await page.context().close()
})
