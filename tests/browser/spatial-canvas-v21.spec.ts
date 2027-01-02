import { cp, mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type APIResponse, type Browser, type Page } from '@playwright/test'
import { ADMIN_ENV, buildDataDir, login } from './admin.ts'
import { BASE_PORT, serveStore, stopServers } from './serve.ts'

const repo = fileURLToPath(new URL('../..', import.meta.url))
const RESULTS = path.join(repo, 'tests', 'browser', '.results')
const SHOTS =
  process.env.ELSA_SHOTS === '1'
    ? path.join(repo, 'docs', 'screenshots', 'issue-311')
    : path.join(RESULTS, 'shots', 'issue-311')
const PORT = BASE_PORT + 311

const ANNA = { email: 'anna@example.org', name: 'Anna de Vries', password: 'annas first password' }
const DRAG_TREE = 'spatial-drag-demo'

const LONG_DESCRIPTION = [
  'Organizations deploying automated decision systems across European agrifood chains must evaluate overlapping duties under Regulation (EU) 2024/1689.',
  ...Array.from(
    { length: 10 },
    (_, i) =>
      `Section ${i + 2}: Detailed compliance analysis covering lifecycle risk governance, dataset provenance, technical documentation, transparency obligations, human oversight protocols, and cooperative accountability across farm-to-fork deployments.`,
  ),
].join('\n\n')

let origin: string
const reportRows: string[] = []

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  await mkdir(SHOTS, { recursive: true })
  await mkdir(RESULTS, { recursive: true })

  const dir = await buildDataDir({
    trees: [
      { folder: path.join(repo, 'trees', 'ai-act-applicability-agrifood'), creator: ANNA.email },
      { folder: path.join(repo, 'trees', 'ethics-data-governance'), creator: ANNA.email },
      { folder: path.join(repo, 'trees', 'ai-act-example'), id: DRAG_TREE, creator: ANNA.email },
    ],
    accounts: [ANNA],
  })

  const dragDir = path.join(dir, 'trees', DRAG_TREE)
  const dragPath = path.join(dragDir, 'tree.json')
  const raw = JSON.parse(await readFile(dragPath, 'utf8')) as {
    nodes: Array<Record<string, unknown>>
  }
  await cp(
    path.join(repo, 'trees', 'ai-act-example', 'images', 'eu-map.png'),
    path.join(dragDir, 'images', 'eu-map.png'),
  )
  const startNode = raw.nodes.find((n) => n.id === 'start') as Record<string, unknown>
  startNode.description = { en: LONG_DESCRIPTION, nl: LONG_DESCRIPTION }
  startNode.options = [
    { title: { en: 'Scope glossary', nl: 'Begrippenlijst' }, target: 'social-scoring' },
    { title: { en: 'Sector guidance', nl: 'Sectorrichtlijn' }, target: 'emotion-recognition-at-work' },
  ]
  const updated = `${JSON.stringify(raw, null, 2)}\n`
  await writeFile(dragPath, updated)
  await writeFile(path.join(dragDir, 'draft.json'), updated)

  origin = await serveStore(dir, PORT, ADMIN_ENV)
})

test.afterAll(async () => {
  await stopServers()
  if (reportRows.length > 0) {
    await writeFile(
      path.join(RESULTS, 'spatial-canvas-v21.md'),
      ['| check | measured |', '|---|---|', ...reportRows, ''].join('\n'),
    )
  }
})

async function newTrackedPage(
  browser: Browser,
  viewport = { width: 1440, height: 900 },
  permissions: string[] = [],
): Promise<{ page: Page; errors: string[] }> {
  const context = await browser.newContext({ viewport, permissions })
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
  await page.waitForTimeout(350)
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) })
}

async function readZoom(page: Page): Promise<number> {
  return page.locator('.react-flow__viewport').evaluate((el) => {
    const raw = (el as HTMLElement).style.transform
    const scale = /scale\(([-\d.]+)\)/.exec(raw)
    return scale ? Number(scale[1]) : 1
  })
}

function api(page: Page, cookie: string, method: string, route: string, data?: unknown): Promise<APIResponse> {
  return page.request.fetch(`${origin}/admin/api${route}`, {
    method,
    headers: {
      Origin: origin,
      Cookie: cookie,
      ...(data === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    data: data === undefined ? undefined : JSON.stringify(data),
  })
}

test('no Bubble/Graph toggle exists in top header, direct URL opens zoomed in with visible relationship lines and conflict-free side bubbles, and wheel-out transitions smoothly to full-fidelity overview', async ({
  browser,
}) => {
  const { page, errors } = await newTrackedPage(
    browser,
    { width: 1440, height: 900 },
    ['clipboard-read', 'clipboard-write'],
  )

  const res = await page.goto(`${origin}/ai-act-applicability-agrifood/prohibited-practices`)
  expect(res?.status()).toBe(200)
  expect(res?.headers()['set-cookie']).toBeUndefined()

  const canvas = page.locator('[data-spatial-canvas]')
  await expect(canvas).toBeVisible()
  await expect(canvas).toHaveAttribute('data-camera-mode', 'focused')
  await expect(canvas).toHaveAttribute('data-active-node', 'prohibited-practices')

  // Zero Bubble View / Graph View toggle in top header bar
  await expect(page.locator('header [data-view-toggle]')).toHaveCount(0)
  await expect(page.locator('header [data-view-toggle-slot]')).toHaveCount(0)
  await expect(page.locator('header [data-view-option]')).toHaveCount(0)
  const headerText = await page.locator('header').innerText()
  expect(headerText).not.toMatch(/Bubble view|Graph view|Bubbelweergave|Grafiekweergave/i)

  // Focused Bubble renders full interactive V2.1 interior + visible relationship lines + auto-placed side bubbles
  await expect(page.locator('.tree-frame:not([aria-hidden]) .bubble[data-node="prohibited-practices"]')).toBeVisible()
  const edgePaths = await page.locator('.elsa-graph-edge-path').count()
  expect(edgePaths).toBeGreaterThanOrEqual(18)
  const focusedSideBubbles = page.locator('.spatial-options [data-side-bubble]')
  const sideCount = await focusedSideBubbles.count()
  expect(sideCount).toBeGreaterThan(0)
  const focusedGeometry = await page.evaluate(() => {
    const rect = (el: Element) => {
      const r = el.getBoundingClientRect()
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }
    }
    const overlaps = (
      a: { left: number; top: number; right: number; bottom: number },
      b: { left: number; top: number; right: number; bottom: number },
    ) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1

    const sideBoxes = [...document.querySelectorAll('.spatial-options [data-side-bubble]')].map(rect)
    let sidePairOverlaps = 0
    for (let i = 0; i < sideBoxes.length; i += 1) {
      for (let j = i + 1; j < sideBoxes.length; j += 1) {
        if (overlaps(sideBoxes[i]!, sideBoxes[j]!)) sidePairOverlaps += 1
      }
    }
    const eastPill = document.querySelector('[data-edge-source="prohibited-practices"][data-edge-target="prohibited"]')
    const eastPillBox = eastPill ? rect(eastPill) : null
    const eastPillOverlaps = eastPillBox
      ? sideBoxes.filter((box) => overlaps(box, eastPillBox)).length
      : -1
    const hud = document.querySelector('[data-graph-controls]')
    const hudBox = hud ? rect(hud) : null
    const answerBoxes = [...document.querySelectorAll('.spatial-answers .answer')].map(rect)
    const hudAnswerOverlaps = hudBox
      ? answerBoxes.filter((box) => overlaps(box, hudBox)).length
      : -1
    return { sidePairOverlaps, eastPillOverlaps, hudAnswerOverlaps }
  })
  expect(focusedGeometry.sidePairOverlaps, 'zero sibling overlap among focused side bubbles').toBe(0)
  expect(focusedGeometry.eastPillOverlaps, 'zero overlap between side bubbles and East edge pill').toBe(0)
  expect(focusedGeometry.hudAnswerOverlaps, 'zero overlap between zoom HUD and Answer buttons').toBe(0)
  await shoot(page, 'spatial-focused-agrifood-1440x900')
  reportRows.push(`| focused prohibited-practices | edges=${edgePaths}, sideBubbles=${sideCount}, headerToggle=0, overlaps=0 |`)

  // Clicking a visible relation button smoothly pans & zooms along the relationship line and updates URL + Share link
  const nodeJsonPromise = page.waitForResponse((r) =>
    r.url().includes('/ai-act-applicability-agrifood/node.json?id=annex-i-legislation'),
  )
  await page.locator('[data-edge-source="prohibited-practices"][data-edge-target="annex-i-legislation"]').click()
  expect((await nodeJsonPromise).status()).toBe(200)
  await expect(page).toHaveURL(/\/ai-act-applicability-agrifood\/prohibited-practices\/annex-i-legislation$/)
  await expect(page.locator('.bubble[data-node="annex-i-legislation"]')).toBeVisible()

  await page.locator('header button.share').click()
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  expect(copied).toBe(`${origin}/ai-act-applicability-agrifood/annex-i-legislation`)

  // Wheel zooming out over canvas background smoothly pulls back into overview showing all 13 nodes + lazy images + side bubbles + portals
  const initialZoom = await readZoom(page)
  expect(initialZoom).toBeGreaterThan(0.85)
  await page.mouse.move(40, 220)
  for (let i = 0; i < 6; i += 1) {
    await page.mouse.wheel(0, 240)
    await page.waitForTimeout(50)
  }
  await expect(canvas).toHaveAttribute('data-camera-mode', 'overview')
  const zoomedOutScale = await readZoom(page)
  expect(zoomedOutScale).toBeLessThan(0.65)

  await page.locator('[data-graph-control="fit-view"]').click()
  await page.waitForTimeout(500)

  await expect(page.locator('[data-graph-node]')).toHaveCount(13)
  await expect(page.locator('[data-graph-portal]')).toHaveCount(2)
  await expect(page.locator('[data-graph-node="annex-i-legislation"] img.spatial-overview-image')).toHaveAttribute(
    'loading',
    'lazy',
  )
  const overviewSideSatellites = await page.locator('[data-overview-side-bubbles] [data-side-bubble]').count()
  expect(overviewSideSatellites).toBeGreaterThanOrEqual(8)
  await shoot(page, 'spatial-overview-agrifood-1440x900')
  reportRows.push(
    `| overview agrifood | nodes=13, portals=2, overviewSideSatellites=${overviewSideSatellites}, zoom=${zoomedOutScale.toFixed(2)} |`,
  )

  // Clicking another node on the zoomed-out canvas smoothly zooms into it and updates the browser URL
  const highRiskFetch = page.waitForResponse((r) =>
    r.url().includes('/ai-act-applicability-agrifood/node.json?id=high-risk'),
  )
  await page.locator('[data-graph-node="high-risk"]').click()
  expect((await highRiskFetch).status()).toBe(200)
  await expect(page).toHaveURL(`${origin}/ai-act-applicability-agrifood/high-risk`)
  await expect(canvas).toHaveAttribute('data-camera-mode', 'focused')
  await expect(page.locator('.bubble[data-node="high-risk"]')).toBeVisible()

  // Also capture Fourier thought-bubble tree overview
  await page.goto(`${origin}/ethics-data-governance/start?view=graph`)
  await expect(page.locator('[data-spatial-canvas]')).toHaveAttribute('data-camera-mode', 'overview')
  await expect(page.locator('[data-graph-node]')).toHaveCount(5)
  await expect(page.locator('[data-graph-portal]')).toHaveCount(2)
  await shoot(page, 'spatial-overview-ethics-fourier-1440x900')

  expect(errors).toEqual([])
  await page.context().close()
})

test('wheel scrolling inside a long Node description scrolls the text without accidentally zooming out the canvas, while scrolling outside zooms out cleanly', async ({
  browser,
}) => {
  const { page, errors } = await newTrackedPage(browser, { width: 1440, height: 900 })
  await page.goto(`${origin}/${DRAG_TREE}/start`)

  const canvas = page.locator('[data-spatial-canvas]')
  await expect(canvas).toHaveAttribute('data-camera-mode', 'focused')

  const descBox = page.locator('.bubble[data-node="start"] [data-description-box][data-scroll-body="true"]')
  await expect(descBox).toBeVisible()
  const boxRect = (await descBox.boundingBox())!
  const beforeScroll = await descBox.evaluate((el) => ({
    scrollTop: el.scrollTop,
    scrollHeight: el.scrollHeight,
    clientHeight: el.clientHeight,
  }))
  expect(beforeScroll.scrollHeight).toBeGreaterThan(beforeScroll.clientHeight + 100)

  const zoomBefore = await readZoom(page)
  await page.mouse.move(boxRect.x + boxRect.width / 2, boxRect.y + boxRect.height / 2)
  for (let i = 0; i < 4; i += 1) {
    await page.mouse.wheel(0, 120)
    await page.waitForTimeout(40)
  }

  const afterInnerScroll = await descBox.evaluate((el) => el.scrollTop)
  const zoomAfterInnerScroll = await readZoom(page)
  expect(afterInnerScroll).toBeGreaterThan(beforeScroll.scrollTop + 60)
  expect(Math.abs(zoomAfterInnerScroll - zoomBefore)).toBeLessThan(0.02)
  await expect(canvas).toHaveAttribute('data-camera-mode', 'focused')

  // Moving cursor onto the canvas background outside the scrollable text box zooms out cleanly
  await page.mouse.move(36, 200)
  for (let i = 0; i < 6; i += 1) {
    await page.mouse.wheel(0, 240)
    await page.waitForTimeout(50)
  }
  await expect(canvas).toHaveAttribute('data-camera-mode', 'overview')
  const zoomAfterOutsideWheel = await readZoom(page)
  expect(zoomAfterOutsideWheel).toBeLessThan(0.65)

  reportRows.push(
    `| scroll-vs-zoom disambiguation | innerScrollTop=${Math.round(afterInnerScroll)}px (zoom=${zoomAfterInnerScroll.toFixed(2)}), outsideZoom=${zoomAfterOutsideWheel.toFixed(2)} |`,
  )

  expect(errors).toEqual([])
  await page.context().close()
})

test('dragging a node in the unified Editor immediately reflects that spatial orientation and conflict-free side-bubble angles on the public view', async ({
  browser,
}) => {
  const { page, errors } = await newTrackedPage(browser, { width: 1440, height: 900 })
  const { status, cookie } = await login(page, origin, ANNA.email, ANNA.password)
  expect(status).toBe(204)

  await page.goto(`${origin}/admin/trees/${DRAG_TREE}/start`)
  const canvas = page.locator('[data-spatial-canvas]')
  await expect(canvas).toHaveAttribute('data-camera-mode', 'focused')

  // Zero Bubble/Graph mode toggle in Editor header bar
  await expect(page.locator('header [data-view-toggle]')).toHaveCount(0)
  await expect(page.locator('header [data-view-option]')).toHaveCount(0)

  // Zoom out on the unified Editor Spatial Canvas
  await page.locator('[data-graph-control="fit-view"]').click()
  await page.waitForTimeout(450)
  await expect(canvas).toHaveAttribute('data-camera-mode', 'overview')
  await shoot(page, 'spatial-editor-overview-1440x900')

  // Drag `prohibited-practices` far to the right of `start` (horizontal mindmap orientation)
  const targetFlowNode = page.locator('.react-flow__node[data-id="prohibited-practices"]')
  await expect(targetFlowNode).toBeVisible()
  const box = (await targetFlowNode.boundingBox())!

  const posPatch = page.waitForResponse(
    (r) =>
      r.request().method() === 'PATCH' &&
      r.url().endsWith(`/trees/${DRAG_TREE}/nodes/prohibited-practices`) &&
      (r.request().postData() ?? '').includes('"position"'),
  )
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 680, box.y + box.height / 2 - 220, { steps: 16 })
  await page.mouse.up()
  expect((await posPatch).status()).toBe(200)
  await expect(page.getByRole('status')).toContainText(/^Saved/)

  // Read persisted canonical coordinates directly from the store API
  const startStored = (await (await api(page, cookie, 'GET', `/trees/${DRAG_TREE}/nodes/start`)).json()) as {
    node: { position?: { x: number; y: number } }
  }
  const draggedStored = (await (
    await api(page, cookie, 'GET', `/trees/${DRAG_TREE}/nodes/prohibited-practices`)
  ).json()) as { node: { position?: { x: number; y: number } } }
  expect(draggedStored.node.position).toBeDefined()
  expect(draggedStored.node.position!.x).toBeGreaterThan(startStored.node.position!.x + 150)

  // Clicking another node in Editor zooms smoothly into in-place Bubble editing
  await page.locator('[data-graph-node="outside-scope"]').click()
  await expect(page).toHaveURL(`${origin}/admin/trees/${DRAG_TREE}/outside-scope`)
  await expect(canvas).toHaveAttribute('data-camera-mode', 'focused')
  await expect(page.locator('[data-field="outside-scope title.en"] textarea')).toBeVisible()

  // Open public view zoomed in on `start` and verify the relationship line immediately reflects the dragged rightward orientation & side bubbles avoid it
  const publicCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const publicPage = await publicCtx.newPage()
  await publicPage.goto(`${origin}/${DRAG_TREE}/start`)
  await expect(publicPage.locator('[data-spatial-canvas]')).toHaveAttribute('data-camera-mode', 'focused')

  const edgePill = publicPage.locator('[data-edge-source="start"][data-edge-target="prohibited-practices"]')
  await expect(edgePill).toBeVisible()
  const edgeAngleDeg = Number(await edgePill.getAttribute('data-edge-angle-deg'))
  const edgeRad = (edgeAngleDeg * Math.PI) / 180
  expect(Math.cos(edgeRad), `dragged edge points rightward (angle=${edgeAngleDeg}deg)`).toBeGreaterThan(0.6)

  const sideAngles = await publicPage
    .locator('.spatial-options [data-side-bubble]')
    .evaluateAll((els) => els.map((el) => Number(el.getAttribute('data-angle-deg'))))
  expect(sideAngles.length).toBe(2)
  for (const sideDeg of sideAngles) {
    const diff = Math.min(Math.abs(sideDeg - edgeAngleDeg), 360 - Math.abs(sideDeg - edgeAngleDeg))
    expect(diff, `side bubble (${sideDeg}deg) clears dragged edge (${edgeAngleDeg}deg)`).toBeGreaterThanOrEqual(20)
  }

  await shoot(publicPage, 'spatial-dragged-horizontal-public-1440x900')
  reportRows.push(
    `| editor drag -> public orientation | dragged=(${draggedStored.node.position!.x},${draggedStored.node.position!.y}), edgeAngle=${edgeAngleDeg}deg, sideAngles=${sideAngles.join('/')}deg |`,
  )

  await publicCtx.close()
  expect(errors).toEqual([])
  await page.context().close()
})

test('prefers-reduced-motion disables camera animation cleanly while preserving spatial navigation', async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    reducedMotion: 'reduce',
  })
  const page = await context.newPage()
  await page.goto(`${origin}/ethics-data-governance/start?view=graph`)
  await expect(page.locator('[data-spatial-canvas]')).toHaveAttribute('data-camera-mode', 'overview')

  await page.locator('[data-graph-node="data-quality-bias"]').click()
  await expect(page).toHaveURL(`${origin}/ethics-data-governance/data-quality-bias`)
  await expect(page.locator('[data-spatial-canvas]')).toHaveAttribute('data-camera-mode', 'focused')
  await expect(page.locator('.bubble[data-node="data-quality-bias"]')).toBeVisible()
  await context.close()
})
