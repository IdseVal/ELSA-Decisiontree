import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { generateBubbleShape } from '../../src/tree/bubble-shape.ts'
import { ADMIN_ENV, buildDataDir, login } from './admin.ts'
import { BASE_PORT, serveStore, stopServers } from './serve.ts'

const repo = fileURLToPath(new URL('../..', import.meta.url))
const RESULTS = path.join(repo, 'tests', 'browser', '.results')
const SHOTS =
  process.env.ELSA_SHOTS === '1'
    ? path.join(repo, 'docs', 'screenshots', 'issue-288')
    : path.join(RESULTS, 'shots', 'issue-288')
const PORT = BASE_PORT + 288

const ANNA = { email: 'anna@example.org', name: 'Anna de Vries', password: 'annas first password' }

let origin: string
let tempTreeRoot: string

test.describe.configure({ mode: 'serial' })

async function createLargeCyclicTreeFolder(parentDir: string): Promise<string> {
  const dir = path.join(parentDir, 'cyclic-stress-24')
  await mkdir(dir, { recursive: true })
  const nodes: Array<Record<string, unknown>> = []

  for (let i = 0; i < 20; i += 1) {
    const id = i === 0 ? 'start' : `step-${i}`
    const nextPrimary = i < 19 ? `step-${i + 1}` : 'outcome-1'
    const nextAlt = i % 4 === 3 ? `outcome-${((i - 3) / 4) % 4 + 1}` : `step-${Math.min(19, i + 2)}`
    const relations: Array<{ label: { en: string; nl: string }; target: string }> = [
      { label: { en: `Proceed ${i + 1}`, nl: `Verder ${i + 1}` }, target: nextPrimary },
      { label: { en: `Alternate ${i + 1}`, nl: `Alternatief ${i + 1}` }, target: nextAlt },
    ]
    if (i === 4) {
      relations.push({ label: { en: 'Re-check start', nl: 'Hercontroleer start' }, target: 'start' })
    }
    if (i === 8) {
      relations.push({ label: { en: 'Loop back to 6', nl: 'Terug naar 6' }, target: 'step-6' })
    }
    if (i === 12) {
      relations.push({
        label: { en: 'Check Ethics Guide', nl: 'Bekijk Ethiekgids' },
        target: 'ethics-data-governance:start',
      })
    }
    if (i === 15) {
      relations.push({
        label: { en: 'Retired policy', nl: 'Vervallen beleid' },
        target: 'hidden-companion:start',
      })
    }
    if (i === 17) {
      relations.push({ label: { en: 'Mutual revisit 16', nl: 'Terug naar 16' }, target: 'step-16' })
    }

    nodes.push({
      id,
      title: { en: `Assessment step ${i + 1}`, nl: `Beoordelingsstap ${i + 1}` },
      description: { en: `Detailed evaluation step ${i + 1}.`, nl: `Uitgebreide stap ${i + 1}.` },
      metadata: { version: '1.0' },
      relations,
    })
  }

  for (let t = 1; t <= 4; t += 1) {
    nodes.push({
      id: `outcome-${t}`,
      title: { en: `Regulatory outcome ${t}`, nl: `Uitkomst ${t}` },
      description: { en: `Final determination ${t}.`, nl: `Eindconclusie ${t}.` },
      metadata: { version: '1.0' },
      terminal: { label: { en: `Outcome ${t}`, nl: `Uitkomst ${t}` } },
    })
  }

  const treeJson = {
    $schema: '/schemas/elsa-graph-1.json',
    format: 'elsa-graph/1',
    languages: ['en', 'nl'],
    root: 'start',
    title: { en: '24-Node Cyclic Governance Graph', nl: 'Cyclische Governance-grafiek (24 stappen)' },
    metadata: { version: '1.0' },
    theme: {
      colours: {
        background: '#f7f8fb',
        surface: '#ffffff',
        text: '#161b26',
        'text-muted': '#515c70',
        accent: '#28527a',
        'accent-secondary': '#1f7a6d',
        danger: '#b4342d',
      },
    },
    nodes,
  }

  await writeFile(path.join(dir, 'tree.json'), `${JSON.stringify(treeJson, null, 2)}\n`)
  return dir
}

test.beforeAll(async () => {
  await mkdir(SHOTS, { recursive: true })
  await mkdir(RESULTS, { recursive: true })
  tempTreeRoot = await mkdtemp(path.join(tmpdir(), 'elsa-graph-e2e-'))
  const cyclicDir = await createLargeCyclicTreeFolder(tempTreeRoot)

  const agrifood = path.join(repo, 'trees', 'ai-act-applicability-agrifood')
  const ethics = path.join(repo, 'trees', 'ethics-data-governance')
  const example = path.join(repo, 'trees', 'ai-act-example')

  const toctouSourceDir = path.join(tempTreeRoot, 'toctou-source')
  await mkdir(toctouSourceDir, { recursive: true })
  const toctouSourceJson = {
    $schema: '/schemas/elsa-graph-1.json',
    format: 'elsa-graph/1',
    languages: ['en'],
    root: 'start',
    title: { en: 'TOCTOU Source Tree' },
    metadata: { version: '1.0' },
    nodes: [
      {
        id: 'start',
        title: { en: 'Cross-tree launch step' },
        description: { en: 'Links to a tree that may be unpublished while the dialog is open.' },
        metadata: { version: '1.0' },
        relations: [
          { label: { en: 'Open target tree' }, target: 'toctou-target:start' },
          { label: { en: 'Finish locally' }, target: 'done' },
        ],
      },
      {
        id: 'done',
        title: { en: 'Done locally' },
        description: { en: 'Finished.' },
        metadata: { version: '1.0' },
        terminal: { label: { en: 'Finished' } },
      },
    ],
  }
  await writeFile(path.join(toctouSourceDir, 'tree.json'), `${JSON.stringify(toctouSourceJson, null, 2)}\n`)

  const finalDir = await buildDataDir({
    trees: [
      { folder: agrifood, creator: ANNA.email },
      { folder: ethics, creator: ANNA.email },
      { folder: example, id: 'hidden-companion', hidden: true, creator: ANNA.email },
      { folder: example, id: 'toctou-target', creator: ANNA.email },
      { folder: toctouSourceDir, id: 'toctou-source', creator: ANNA.email },
      { folder: cyclicDir, id: 'cyclic-stress-24', creator: ANNA.email },
    ],
    accounts: [ANNA],
  })

  origin = await serveStore(finalDir, PORT, ADMIN_ENV)
})

test.afterAll(async () => {
  await stopServers()
  await rm(tempTreeRoot, { recursive: true, force: true })
})

async function newTrackedPage(
  browser: Browser,
  viewport = { width: 1440, height: 900 },
  permissions: string[] = [],
): Promise<{ page: Page; errors: string[]; requests: string[] }> {
  const context = await browser.newContext({ viewport, permissions })
  const page = await context.newPage()
  const errors: string[] = []
  const requests: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  page.on('request', (req) => requests.push(req.url()))
  return { page, errors, requests }
}

async function shoot(page: Page, name: string): Promise<void> {
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(350)
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) })
}

async function readViewportTransform(page: Page): Promise<{ x: number; y: number; scale: number }> {
  return page.locator('.react-flow__viewport').evaluate((el) => {
    const raw = (el as HTMLElement).style.transform
    const translate = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(raw)
    const scale = /scale\(([-\d.]+)\)/.exec(raw)
    return {
      x: translate ? Number(translate[1]) : 0,
      y: translate ? Number(translate[2]) : 0,
      scale: scale ? Number(scale[1]) : 1,
    }
  })
}

test('toggling Bubble View -> Graph View fetches graph.json without preloading images, renders all nodes/edges/portals, supports pan/zoom/search/fit, and opens a clicked node in Bubble View', async ({
  browser,
}) => {
  const { page, errors, requests } = await newTrackedPage(
    browser,
    { width: 1440, height: 900 },
    ['clipboard-read', 'clipboard-write'],
  )

  const res = await page.goto(`${origin}/ai-act-applicability-agrifood/start`)
  expect(res?.status()).toBe(200)
  expect(res?.headers()['set-cookie']).toBeUndefined()
  await expect(page.locator('.tree-frame:not([aria-hidden]) .bubble[data-node="start"]')).toBeVisible()
  expect(requests.some((url) => url.endsWith('/ai-act-applicability-agrifood/graph.json'))).toBe(false)

  // Switch to Graph View via the chrome bar segmented toggle
  const graphResponsePromise = page.waitForResponse((r) => r.url().endsWith('/ai-act-applicability-agrifood/graph.json'))
  await page.locator('[data-view-option="graph"]').click()
  const graphRes = await graphResponsePromise
  expect(graphRes.status()).toBe(200)

  await expect(page).toHaveURL(`${origin}/ai-act-applicability-agrifood/start?view=graph`)
  await expect(page.locator('[data-graph-canvas]')).toBeVisible()

  // All 13 local main nodes + 2 external cross-tree portals + named relation edge pills render
  await expect(page.locator('[data-graph-node]')).toHaveCount(13)
  await expect(page.locator('[data-graph-portal]')).toHaveCount(2)
  await expect(page.locator('[data-graph-node="start"]')).toHaveAttribute('data-active', 'true')
  const edgeLabelCount = await page.locator('[data-edge-label]').count()
  expect(edgeLabelCount).toBeGreaterThanOrEqual(18)

  // Capture desktop bird's-eye Graph Canvas screenshot (custom theme + named edges + live portals)
  await shoot(page, 'graph-canvas-agrifood-desktop')

  // Share button in Graph View copies clean canonical URL without ?view=graph
  await page.locator('header button.share').click()
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  expect(copied).toBe(`${origin}/ai-act-applicability-agrifood/start`)

  // Verify Zoom In, Zoom Out, Pan drag, Fit View, Center Active, MiniMap toggle, and Search Jump
  const beforeZoom = await readViewportTransform(page)
  await page.locator('[data-graph-control="zoom-in"]').click()
  await page.waitForTimeout(300)
  const afterZoomIn = await readViewportTransform(page)
  expect(afterZoomIn.scale).toBeGreaterThan(beforeZoom.scale)

  await page.locator('[data-graph-control="zoom-out"]').click()
  await page.waitForTimeout(300)
  const afterZoomOut = await readViewportTransform(page)
  expect(afterZoomOut.scale).toBeLessThan(afterZoomIn.scale)

  // Drag pan on the canvas pane
  const paneBox = (await page.locator('.react-flow__pane').boundingBox())!
  const beforePan = await readViewportTransform(page)
  await page.mouse.move(paneBox.x + paneBox.width * 0.75, paneBox.y + paneBox.height * 0.3)
  await page.mouse.down()
  await page.mouse.move(paneBox.x + paneBox.width * 0.55, paneBox.y + paneBox.height * 0.45, { steps: 6 })
  await page.mouse.up()
  await page.waitForTimeout(150)
  const afterPan = await readViewportTransform(page)
  expect(Math.hypot(afterPan.x - beforePan.x, afterPan.y - beforePan.y)).toBeGreaterThan(20)

  // Fit whole graph button restores clean overview framing
  await page.locator('[data-graph-control="fit-view"]').click()
  await page.waitForTimeout(400)

  // Toggle MiniMap off and back on
  await expect(page.locator('.react-flow__minimap')).toBeVisible()
  await page.locator('[data-graph-control="toggle-minimap"]').click()
  await expect(page.locator('.react-flow__minimap')).toHaveCount(0)
  await page.locator('[data-graph-control="toggle-minimap"]').click()
  await expect(page.locator('.react-flow__minimap')).toBeVisible()

  // Quick search jump focuses and highlights matched node
  const searchInput = page.locator('[data-graph-search] input[role="combobox"]')
  await searchInput.click()
  await searchInput.fill('Annex I')
  await page.locator('[data-graph-search] [role="option"]').first().click()
  await expect(page.locator('[data-graph-node="annex-i-legislation"]')).toHaveAttribute('data-highlighted', 'true')

  // Center on current node resets focus back onto active node
  await page.locator('[data-graph-control="center-active"]').click()
  await page.waitForTimeout(350)

  // Clicking another node on the canvas opens its Individual Bubble View at its unique URL
  await page.locator('[data-graph-control="fit-view"]').click()
  await page.waitForTimeout(350)
  await page.locator('[data-graph-node="high-risk"]').click()
  await expect(page).toHaveURL(`${origin}/ai-act-applicability-agrifood/high-risk`)
  await expect(page.locator('.tree-frame:not([aria-hidden]) .bubble[data-node="high-risk"]')).toBeVisible()

  // Toggle back and forth cleanly on high-risk
  await page.locator('[data-view-option="graph"]').click()
  await expect(page).toHaveURL(`${origin}/ai-act-applicability-agrifood/high-risk?view=graph`)
  await expect(page.locator('[data-graph-node="high-risk"]')).toHaveAttribute('data-active', 'true')
  await page.locator('[data-view-option="bubble"]').click()
  await expect(page).toHaveURL(`${origin}/ai-act-applicability-agrifood/high-risk`)
  await expect(page.locator('.tree-frame:not([aria-hidden]) .bubble[data-node="high-risk"]')).toBeVisible()

  expect(errors).toEqual([])
  await page.context().close()
})

test('direct ?view=graph visit loads zero Node images and renders Fourier thought-bubble theme + Dutch localisation', async ({
  browser,
}) => {
  const { page, errors, requests } = await newTrackedPage(browser, { width: 1440, height: 900 })

  const res = await page.goto(`${origin}/ethics-data-governance/start?view=graph`)
  expect(res?.status()).toBe(200)
  await expect(page.locator('[data-graph-canvas]')).toBeVisible()
  await expect(page.locator('[data-graph-node]')).toHaveCount(5)
  await expect(page.locator('[data-graph-portal]')).toHaveCount(2)

  // Verify deterministic Fourier miniature silhouette rendered on canvas nodes
  const expectedFourier = generateBubbleShape({ seed: 42, style: 'organic' }, { points: 96 })
  const miniPath = page.locator('[data-graph-node="start"] path.bubble-miniature-path')
  await expect(miniPath).toHaveAttribute('d', expectedFourier.path)

  // Zero /images/ requests and zero external CDN requests when entering directly in Graph View
  expect(requests.filter((u) => u.includes('/images/'))).toEqual([])
  expect(requests.filter((u) => !u.startsWith(origin) && !u.startsWith('data:'))).toEqual([])

  await shoot(page, 'graph-canvas-ethics-fourier-desktop')

  // Verify Dutch localisation in Graph View
  await page.goto(`${origin}/ethics-data-governance/start?lang=nl&view=graph`)
  await expect(page.locator('[data-graph-canvas]')).toBeVisible()
  await expect(page.locator('[data-graph-control="fit-view"]')).toHaveAttribute('aria-label', 'Hele grafiek tonen')
  await expect(page.locator('[data-graph-search] input[role="combobox"]')).toHaveAttribute(
    'placeholder',
    'Ga naar stap…',
  )
  await expect(page.locator('[data-graph-portal]').first()).toContainText('Externe boom')

  expect(errors).toEqual([])
  await page.context().close()
})

test('clicking a cross-tree portal opens confirmation popup, cancels cleanly, navigates on Continue with back-navigation preserved, and handles TOCTOU unpublish safely', async ({
  browser,
}) => {
  const { page, errors } = await newTrackedPage(browser, { width: 1440, height: 900 })

  await page.goto(`${origin}/ai-act-applicability-agrifood/high-risk?view=graph`)
  await expect(page.locator('[data-graph-canvas]')).toBeVisible()

  const portal = page.locator('[data-graph-portal="ethics-data-governance:start"]')
  await expect(portal).toHaveAttribute('data-portal-status', 'available')
  await portal.click()

  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('Leave this decision tree?')
  await expect(dialog).toContainText(
    'You will move to a different decision tree (Agrifood AI Ethics & Data Governance Guide), but you can always go back.',
  )
  await shoot(page, 'graph-canvas-cross-tree-dialog')

  // Cancel keeps reader on the exact same URL and state
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page).toHaveURL(`${origin}/ai-act-applicability-agrifood/high-risk?view=graph`)

  // Confirm routes into target Tree/Node with cross-tree ?trail= preserved
  await portal.click()
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Continue' }).click()

  await expect(page).toHaveURL(
    `${origin}/ethics-data-governance/start?trail=ai-act-applicability-agrifood%3Ahigh-risk`,
  )
  await expect(page.locator('.tree-frame:not([aria-hidden]) .bubble[data-node="start"]')).toBeVisible()
  await expect(page.locator('.tree-frame:not([aria-hidden]) .bubble--shaped')).toHaveAttribute('data-bubble-seed', '42')

  // Back/up arrow above the Bubble returns cleanly to originating Tree's node
  const upArrow = page.locator('.up-arrow:not([inert] *)')
  await expect(upArrow).toBeVisible()
  await upArrow.click()
  await expect(page).toHaveURL(`${origin}/ai-act-applicability-agrifood/high-risk`)
  await expect(page.locator('.tree-frame:not([aria-hidden]) .bubble[data-node="high-risk"]')).toBeVisible()

  // TOCTOU mid-session unpublish: open dialog on live portal, unpublish target, click Continue -> no 404, flips disabled
  await page.goto(`${origin}/toctou-source/start?view=graph`)
  const toctouPortal = page.locator('[data-graph-portal="toctou-target:start"]')
  await expect(toctouPortal).toHaveAttribute('data-portal-status', 'available')
  await toctouPortal.click()
  await expect(page.getByRole('alertdialog')).toBeVisible()

  // Unpublish toctou-target in a separate admin session while dialog is open
  const adminPage = await (await browser.newContext()).newPage()
  const { status, cookie } = await login(adminPage, origin, ANNA.email, ANNA.password)
  expect(status).toBe(204)
  const unpub = await adminPage.request.put(`${origin}/admin/api/trees/toctou-target/published`, {
    headers: { Cookie: cookie, Origin: origin, 'Content-Type': 'application/json' },
    data: { published: false },
  })
  expect(unpub.status()).toBe(200)
  await adminPage.context().close()

  expect(errors).toEqual([])

  await page.getByRole('alertdialog').getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(page).toHaveURL(`${origin}/toctou-source/start?view=graph`)
  await expect(toctouPortal).toHaveAttribute('data-portal-status', 'unavailable')
  await expect(toctouPortal).toContainText('External tree unavailable')

  const unexpectedErrors = errors.filter((msg) => !msg.includes('status of 404'))
  expect(unexpectedErrors).toEqual([])
  await page.context().close()
})

test('24-node cyclic graph with 2-cycles, back-edges, and unavailable portal lays out cleanly with zero overlapping node boxes and zero console errors', async ({
  browser,
}) => {
  const { page, errors } = await newTrackedPage(browser, { width: 1440, height: 900 })

  await page.goto(`${origin}/cyclic-stress-24/start?view=graph`)
  await expect(page.locator('[data-graph-canvas]')).toBeVisible()
  await page.locator('[data-graph-control="fit-view"]').click()
  await page.waitForTimeout(450)

  // 24 local nodes + 2 external portals (1 live ethics-data-governance + 1 unavailable hidden-companion)
  await expect(page.locator('[data-graph-node]')).toHaveCount(24)
  await expect(page.locator('[data-graph-portal]')).toHaveCount(2)
  await expect(page.locator('[data-graph-portal="hidden-companion:start"]')).toHaveAttribute(
    'data-portal-status',
    'unavailable',
  )
  await expect(page.locator('[data-graph-portal="hidden-companion:start"]')).toContainText(
    'External tree unavailable',
  )

  // Measure every rendered node/portal screen rect and verify zero overlapping piles
  const overlaps = await page.evaluate(() => {
    const items = [...document.querySelectorAll<HTMLElement>('[data-graph-node], [data-graph-portal]')].map((el) => {
      const r = el.getBoundingClientRect()
      return {
        id: el.dataset.graphNode ?? el.dataset.graphPortal ?? '',
        left: r.left,
        top: r.top,
        right: r.right,
        bottom: r.bottom,
        width: r.width,
        height: r.height,
      }
    })
    const bad: string[] = []
    for (const item of items) {
      if (item.width <= 0 || item.height <= 0) bad.push(`zero-size:${item.id}`)
    }
    for (let i = 0; i < items.length; i += 1) {
      const a = items[i]!
      for (let j = i + 1; j < items.length; j += 1) {
        const b = items[j]!
        const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left)
        const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
        if (overlapX > 2 && overlapY > 2) {
          bad.push(`${a.id} overlaps ${b.id} (${Math.round(overlapX)}x${Math.round(overlapY)})`)
        }
      }
    }
    return { count: items.length, bad }
  })

  expect(overlaps.count).toBe(26)
  expect(overlaps.bad).toEqual([])
  expect(errors).toEqual([])

  await shoot(page, 'graph-canvas-24node-cyclic')
  await page.context().close()
})

test('hidden-tree Preview mode supports Graph Canvas View via admin draft graph endpoint', async ({ browser }) => {
  const { page, errors } = await newTrackedPage(browser, { width: 1280, height: 720 })
  const { status } = await login(page, origin, ANNA.email, ANNA.password)
  expect(status).toBe(204)

  await page.goto(`${origin}/admin/preview/hidden-companion/start`)
  await expect(page.locator('.tree-frame:not([aria-hidden]) .bubble[data-node="start"]')).toBeVisible()

  const draftGraphPromise = page.waitForResponse((r) =>
    r.url().endsWith('/admin/api/trees/hidden-companion/graph'),
  )
  await page.locator('[data-view-option="graph"]').click()
  const draftGraphRes = await draftGraphPromise
  expect(draftGraphRes.status()).toBe(200)
  await expect(page).toHaveURL(`${origin}/admin/preview/hidden-companion/start?view=graph`)
  await expect(page.locator('[data-graph-node]')).toHaveCount(5)

  await page.locator('[data-graph-node="prohibited-practices"]').click()
  await expect(page).toHaveURL(`${origin}/admin/preview/hidden-companion/prohibited-practices`)
  await expect(
    page.locator('.tree-frame:not([aria-hidden]) .bubble[data-node="prohibited-practices"]'),
  ).toBeVisible()
  expect(errors).toEqual([])

  await page.context().close()
})
