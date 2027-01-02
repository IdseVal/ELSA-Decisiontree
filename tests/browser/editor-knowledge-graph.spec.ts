import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type APIResponse, type Browser, type Page } from '@playwright/test'
import { SPATIAL_WORLD_SCALE } from '../../src/tree/graph-layout.ts'
import type { DraftNode, GraphTopology } from '../../src/tree/types.ts'
import { ADMIN_EMAIL, ADMIN_ENV, ADMIN_PASSWORD, buildDataDir, login } from './admin.ts'
import { BASE_PORT, serveStore, stopServers } from './serve.ts'

const repo = fileURLToPath(new URL('../..', import.meta.url))
const RESULTS = path.join(repo, 'tests', 'browser', '.results')
const SHOTS =
  process.env.ELSA_SHOTS === '1'
    ? path.join(repo, 'docs', 'screenshots', 'issue-291')
    : path.join(RESULTS, 'shots-291')
const PORT = BASE_PORT + 291

const ANNA = { email: 'anna@example.org', name: 'Anna de Vries', password: 'annas first password' }
const BRAM = { email: 'bram@example.org', name: 'Bram Jansen', password: 'brams first password' }

const AGRI_TREE = 'agrifood-graph'
const HEALTH_TREE = 'health-companion'
const HIDDEN_OTHER = 'bram-secret-draft'

const LOGO_A = path.join(repo, 'trees', 'ai-act-applicability-agrifood', 'theme', 'elsa-lab-logo.png')
const LOGO_B = path.join(repo, 'trees', 'ai-act-example', 'images', 'eu-map.png')
const COLLAGE_IMG = path.join(repo, 'trees', 'ai-act-example', 'images', 'covered.png')

let origin: string
let annaId = ''
let bramId = ''
let agriLabId = ''
let healthLabId = ''
const createdLocalIds: string[] = []
const reportRows: string[] = []

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  await mkdir(SHOTS, { recursive: true })
  await mkdir(RESULTS, { recursive: true })
  const dir = await buildDataDir({
    trees: [],
    accounts: [ANNA, BRAM],
  })
  origin = await serveStore(dir, PORT, ADMIN_ENV)
})

test.afterAll(async () => {
  await stopServers()
  await writeFile(path.join(RESULTS, 'editor-knowledge-graph.md'), [...reportRows, ''].join('\n'))
})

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

async function loggedIn(
  browser: Browser,
  who: { email: string; password: string },
  viewport = { width: 1440, height: 900 },
): Promise<{ page: Page; cookie: string }> {
  const page = await (await browser.newContext({ viewport })).newPage()
  const { status, cookie } = await login(page, origin, who.email, who.password)
  expect(status).toBe(204)
  return { page, cookie }
}

async function shoot(page: Page, name: string): Promise<void> {
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(250)
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) })
}

async function nodeOf(page: Page, cookie: string, treeId: string, nodeId: string): Promise<DraftNode> {
  const response = await api(page, cookie, 'GET', `/trees/${treeId}/nodes/${nodeId}`)
  expect(response.status(), `GET ${treeId}/${nodeId}`).toBe(200)
  return ((await response.json()) as { node: DraftNode }).node
}

const plusBtn = (page: Page) => page.locator('.tree-frame:not([aria-hidden]) .answers > .structure-add > .sheet-open')
const chooser = (page: Page) => page.locator('[role="dialog"] .structure-form')

test('setup: admin creates two Labs with logos, assigns Anna & Bram, and Bram publishes an external companion tree', async ({ browser }) => {
  const admin = await loggedIn(browser, { email: ADMIN_EMAIL, password: ADMIN_PASSWORD })

  const accountsRes = await api(admin.page, admin.cookie, 'GET', '/accounts')
  expect(accountsRes.status()).toBe(200)
  const accounts = (await accountsRes.json()) as Array<{ id: string; name: string }>
  annaId = accounts.find((a) => a.name === ANNA.name)!.id
  bramId = accounts.find((a) => a.name === BRAM.name)!.id

  const createLab = async (name: string, logoPath: string): Promise<string> => {
    const res = await api(admin.page, admin.cookie, 'POST', '/labs', { name })
    expect(res.status()).toBe(201)
    const { id } = (await res.json()) as { id: string }
    const upload = await admin.page.request.post(`${origin}/admin/api/labs/${id}/image`, {
      headers: { Origin: origin, Cookie: admin.cookie },
      multipart: {
        file: {
          name: path.basename(logoPath),
          mimeType: 'image/png',
          buffer: await readFile(logoPath),
        },
      },
    })
    expect(upload.status()).toBe(200)
    return id
  }

  agriLabId = await createLab('ELSA Lab Agrifood', LOGO_A)
  healthLabId = await createLab('ELSA Lab Healthcare', LOGO_B)

  expect((await api(admin.page, admin.cookie, 'PATCH', `/accounts/${annaId}`, { labId: agriLabId })).status()).toBe(200)
  expect((await api(admin.page, admin.cookie, 'PATCH', `/accounts/${bramId}`, { labId: healthLabId })).status()).toBe(200)

  const bram = await loggedIn(browser, BRAM)
  expect(
    (
      await api(bram.page, bram.cookie, 'POST', '/trees', {
        id: HEALTH_TREE,
        languages: ['en', 'nl'],
        title: { en: 'Healthcare AI Companion', nl: 'Zorg-AI Gids' },
      })
    ).status(),
  ).toBe(201)
  expect(
    (
      await api(bram.page, bram.cookie, 'PATCH', `/trees/${HEALTH_TREE}/nodes/start`, {
        path: 'title.en',
        value: 'Clinical triage check',
      })
    ).status(),
  ).toBe(200)
  expect(
    (
      await api(bram.page, bram.cookie, 'PATCH', `/trees/${HEALTH_TREE}/nodes/start`, {
        path: 'description.en',
        value: 'Verify medical device classification requirements under MDR and EU AI Act.',
      })
    ).status(),
  ).toBe(200)
  const clinicalEndRes = await api(bram.page, bram.cookie, 'POST', `/trees/${HEALTH_TREE}/nodes`, {
    from: { node: 'start', link: 'relation', label: { en: 'Clinical decision support', nl: 'Klinische beslisondersteuning' } },
    title: { en: 'Clinical review required', nl: 'Klinische beoordeling vereist' },
  })
  expect(clinicalEndRes.status()).toBe(201)
  const clinicalEndId = ((await clinicalEndRes.json()) as { node: { id: string } }).node.id
  expect(
    (
      await api(bram.page, bram.cookie, 'PATCH', `/trees/${HEALTH_TREE}/nodes/${clinicalEndId}`, {
        path: 'description.en',
        value: 'Escalate to hospital clinical ethics committee.',
      })
    ).status(),
  ).toBe(200)
  expect(
    (
      await api(bram.page, bram.cookie, 'POST', `/trees/${HEALTH_TREE}/nodes`, {
        from: { node: clinicalEndId, link: 'end', label: { en: 'Ethics review', nl: 'Ethische toets' } },
      })
    ).status(),
  ).toBe(201)
  expect((await api(bram.page, bram.cookie, 'PUT', `/trees/${HEALTH_TREE}/published`, { published: true })).status()).toBe(200)

  expect(
    (
      await api(bram.page, bram.cookie, 'POST', '/trees', {
        id: HIDDEN_OTHER,
        languages: ['en'],
        title: { en: 'Confidential Unpublished Healthcare Draft' },
      })
    ).status(),
  ).toBe(201)

  const anna = await loggedIn(browser, ANNA)
  expect(
    (
      await api(anna.page, anna.cookie, 'POST', '/trees', {
        id: AGRI_TREE,
        languages: ['en', 'nl'],
        title: { en: 'Agrifood Knowledge Graph', nl: 'Agrifood Kennisgrafiek' },
      })
    ).status(),
  ).toBe(201)
  expect(
    (
      await api(anna.page, anna.cookie, 'PATCH', `/trees/${AGRI_TREE}/nodes/start`, {
        path: 'title.en',
        value: 'Select AI deployment domain',
      })
    ).status(),
  ).toBe(200)
  expect(
    (
      await api(anna.page, anna.cookie, 'PATCH', `/trees/${AGRI_TREE}/nodes/start`, {
        path: 'description.en',
        value: 'Choose which part of the agrifood value chain your AI system supports.',
      })
    ).status(),
  ).toBe(200)
})

test('unbounded relations (7+ on a single node), 3-tab target chooser (new, existing convergence/cycle, external tree), and public cross-tree popup + back navigation', async ({ browser }) => {
  test.slow()
  const { page, cookie } = await loggedIn(browser, ANNA)
  await page.goto(`${origin}/admin/trees/${AGRI_TREE}/start`)

  const newLabels = [
    'Crop monitoring',
    'Livestock sensors',
    'Irrigation robotics',
    'Supply chain forecasting',
    'Food safety vision',
    'Soil carbon modelling',
  ]
  for (const label of newLabels) {
    await plusBtn(page).click()
    const form = chooser(page)
    await expect(form).toBeVisible()
    const input = form.getByRole('textbox')
    await expect(input).toBeFocused()
    await input.fill(label)
    const created = page.waitForResponse(
      (res) => res.request().method() === 'POST' && res.url().endsWith(`/trees/${AGRI_TREE}/nodes`),
    )
    await form.getByRole('button', { name: 'Confirm' }).click()
    const res = await created
    expect(res.status()).toBe(201)
    const nodeId = ((await res.json()) as { node: { id: string } }).node.id
    createdLocalIds.push(nodeId)
    await expect(form).toHaveCount(0)
  }

  expect(
    (
      await api(page, cookie, 'PATCH', `/trees/${AGRI_TREE}/nodes/${createdLocalIds[0]}`, {
        path: 'title.en',
        value: 'Crop monitoring obligations',
      })
    ).status(),
  ).toBe(200)
  expect(
    (
      await api(page, cookie, 'PATCH', `/trees/${AGRI_TREE}/nodes/${createdLocalIds[1]}`, {
        path: 'title.en',
        value: 'Livestock welfare obligations',
      })
    ).status(),
  ).toBe(200)
  expect(
    (
      await api(page, cookie, 'PATCH', `/trees/${AGRI_TREE}/nodes/${createdLocalIds[1]}`, {
        path: 'description.en',
        value: 'Review animal welfare traceability and sensor transparency rules.',
      })
    ).status(),
  ).toBe(200)

  await page.reload()
  await plusBtn(page).click()
  const extForm = chooser(page)
  await extForm.getByRole('textbox').fill('Healthcare overlap')
  await extForm.locator('[data-target-tab="external"]').click()

  const healthTreeOption = extForm.locator(`[data-external-tree="${HEALTH_TREE}"]`)
  await expect(healthTreeOption).toBeVisible()
  await expect(healthTreeOption).toContainText('Healthcare AI Companion')
  await expect(healthTreeOption).toContainText('ELSA Lab Healthcare')
  await expect(healthTreeOption).toContainText(BRAM.name)
  await expect(extForm.locator(`[data-external-tree="${HIDDEN_OTHER}"]`)).toHaveCount(0)
  await shoot(page, 'external-tree-chooser-trees')

  await healthTreeOption.click()
  const extNodeOption = extForm.locator('[data-external-node="start"]')
  await expect(extNodeOption).toContainText('Clinical triage check')
  await extNodeOption.click()
  await expect(extForm.locator(`[data-selected-external-ref="${HEALTH_TREE}:start"]`)).toBeVisible()
  await shoot(page, 'external-tree-chooser-nodes')

  const addedExt = page.waitForResponse(
    (res) => res.request().method() === 'PATCH' && res.url().endsWith(`/trees/${AGRI_TREE}/nodes/start`),
  )
  await extForm.getByRole('button', { name: 'Confirm' }).click()
  expect((await addedExt).status()).toBe(200)
  await expect(extForm).toHaveCount(0)

  await plusBtn(page).click()
  const existForm = chooser(page)
  await existForm.getByRole('textbox').fill('Direct livestock shortcut')
  await existForm.locator('[data-target-tab="existing"]').click()
  await expect(existForm.locator('[data-local-node="start"]')).toHaveCount(0)
  const localTarget = existForm.locator(`[data-local-node="${createdLocalIds[1]}"]`)
  await expect(localTarget).toContainText('Livestock welfare obligations')
  await localTarget.click()
  const addedLocal = page.waitForResponse(
    (res) => res.request().method() === 'PATCH' && res.url().endsWith(`/trees/${AGRI_TREE}/nodes/start`),
  )
  await existForm.getByRole('button', { name: 'Confirm' }).click()
  expect((await addedLocal).status()).toBe(200)
  await expect(existForm).toHaveCount(0)

  await expect(page.locator('.tree-frame:not([aria-hidden]) .answers')).toHaveAttribute('data-unbounded-relations', 'true')
  await expect(page.locator('.tree-frame:not([aria-hidden]) .answers > .answer--next')).toHaveCount(8)
  await expect(page.locator(`[data-external-target="${HEALTH_TREE}:start"]`)).toBeVisible()
  await expect(plusBtn(page)).toBeVisible()
  const overflowDesktop = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflowDesktop).toBeLessThanOrEqual(1)

  const storedStart = await nodeOf(page, cookie, AGRI_TREE, 'start')
  expect(storedStart.kind).toBe('step')
  if (storedStart.kind === 'step') {
    expect(storedStart.relations).toHaveLength(8)
    expect(storedStart.relations[6]!.target).toEqual({
      kind: 'external',
      treeId: HEALTH_TREE,
      nodeId: 'start',
      ref: `${HEALTH_TREE}:start`,
    })
    expect(storedStart.relations[7]!.target).toEqual({
      kind: 'local',
      nodeId: createdLocalIds[1],
    })
    reportRows.push(`- start relations persisted: ${storedStart.relations.length} (6 new local + 1 external + 1 existing local convergence)`)
  }

  await page.goto(`${origin}/admin/trees/${AGRI_TREE}/${createdLocalIds[0]}`)
  await plusBtn(page).click()
  const cycleForm = chooser(page)
  await cycleForm.getByRole('textbox').fill('Return to domain selection')
  await cycleForm.locator('[data-target-tab="existing"]').click()
  await cycleForm.locator('[data-local-node="start"]').click()
  const addedCycle = page.waitForResponse(
    (res) => res.request().method() === 'PATCH' && res.url().endsWith(`/trees/${AGRI_TREE}/nodes/${createdLocalIds[0]}`),
  )
  await cycleForm.getByRole('button', { name: 'Confirm' }).click()
  expect((await addedCycle).status()).toBe(200)
  const storedChild = await nodeOf(page, cookie, AGRI_TREE, createdLocalIds[0]!)
  expect(storedChild.kind === 'step' && storedChild.relations[0]!.target).toEqual({ kind: 'local', nodeId: 'start' })

  expect((await api(page, cookie, 'PUT', `/trees/${AGRI_TREE}/published`, { published: true })).status()).toBe(200)

  const anon = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
  await anon.goto(`${origin}/${AGRI_TREE}/start`)
  const extBtn = anon.locator(`[data-external-target="${HEALTH_TREE}:start"]`)
  await expect(extBtn).toBeVisible()
  await expect(extBtn).toHaveAttribute('data-external-theme', '')
  await expect(extBtn).toContainText('Healthcare AI Companion')
  await extBtn.click()

  await expect(anon.locator('[data-cross-tree-dialog]')).toHaveCount(0)
  await expect(anon).toHaveURL(new RegExp(`/${HEALTH_TREE}/start\\?trail=${AGRI_TREE}%3Astart`))
  await expect(anon.locator('h1')).toContainText('Clinical triage check')

  await anon.locator('.up-arrow').click()
  await expect(anon).toHaveURL(`${origin}/${AGRI_TREE}/start`)
  await anon.context().close()
})

test('multi-lab collaboration logo picker: invite collaborator from 2nd Lab, pick Lab logo OR upload custom collage, verify on Overview panel', async ({ browser }) => {
  const { page } = await loggedIn(browser, ANNA)
  await page.goto(`${origin}/admin/trees/${AGRI_TREE}/start`)

  const panelBtn = page.locator('.panel-sheet > .sheet-open')
  const panel = page.locator('.panel-sheet > .sheet-panel')
  await panelBtn.click()
  await expect(panel).toBeVisible()
  await expect(panel.locator('[data-participating-labs]')).toContainText('ELSA Lab Agrifood')
  await expect(panel.locator('[data-multi-lab-nudge]')).toHaveCount(0)

  await panel.locator('select[data-select="invite"]').selectOption({ value: bramId })
  await panel.getByRole('button', { name: 'Invite' }).click()
  await expect(panel.locator('[data-participating-labs]')).toContainText('ELSA Lab Agrifood')
  await expect(panel.locator('[data-participating-labs]')).toContainText('ELSA Lab Healthcare')
  await expect(panel.locator('[data-multi-lab-nudge]')).toBeVisible()
  await panel.locator('[data-panel-logo]').scrollIntoViewIfNeeded()
  await shoot(page, 'multi-lab-logo-picker')

  const pickHealth = page.waitForResponse(
    (res) => res.request().method() === 'PUT' && res.url().endsWith(`/trees/${AGRI_TREE}/panel-logo`),
  )
  await panel.locator(`[data-panel-logo-lab="${healthLabId}"]`).click()
  expect((await pickHealth).status()).toBe(200)
  await expect(panel.locator('[data-multi-lab-nudge]')).toHaveCount(0)
  await expect(panel.locator('[data-panel-logo-preview]')).toHaveAttribute('data-panel-logo-preview', 'selected-lab')

  const overview = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
  await overview.goto(`${origin}/`)
  const tileImgLab = overview.locator(`[data-tree="${AGRI_TREE}"] img`).first()
  await expect(tileImgLab).toBeVisible()
  await expect(tileImgLab).toHaveAttribute('src', new RegExp(`/labs/${healthLabId}/`))
  await expect(tileImgLab).toHaveAttribute('alt', 'ELSA Lab Healthcare')

  await panel.locator('[data-panel-logo] input[type="text"]').fill('Agrifood & Healthcare Joint Collage')
  const uploadCustom = page.waitForResponse(
    (res) => res.request().method() === 'POST' && res.url().endsWith(`/trees/${AGRI_TREE}/panel-logo/image`),
  )
  await panel.locator('[data-panel-logo-upload]').setInputFiles({
    name: 'joint-collage.png',
    mimeType: 'image/png',
    buffer: await readFile(COLLAGE_IMG),
  })
  expect((await uploadCustom).status()).toBe(201)
  await expect(panel.locator('[data-panel-logo-preview]')).toHaveAttribute('data-panel-logo-preview', 'custom-collaboration')

  await overview.reload()
  const tileImgCustom = overview.locator(`[data-tree="${AGRI_TREE}"] img`).first()
  await expect(tileImgCustom).toBeVisible()
  await expect(tileImgCustom).toHaveAttribute('src', new RegExp(`/${AGRI_TREE}/panel-logo/joint-collage-[a-f0-9]{8}\\.png$`))
  await expect(tileImgCustom).toHaveAttribute('alt', 'Agrifood & Healthcare Joint Collage')
  reportRows.push(`- multi-lab panel logo verified on Overview: ${await tileImgCustom.getAttribute('src')}`)
  await overview.context().close()
})

test('Unified Editor Spatial Canvas: autosaves edits live, zooms out with zero top-bar toggle, drags node to persist coordinates across reload, and clicks node to zoom into editing', async ({ browser }) => {
  const { page, cookie } = await loggedIn(browser, ANNA)
  await page.goto(`${origin}/admin/trees/${AGRI_TREE}/start`)
  await expect(page.locator('header [data-view-toggle]')).toHaveCount(0)

  const titleInput = page.locator('[data-field="start title.en"] textarea').filter({ visible: true })
  await titleInput.click()
  await titleInput.fill('Select Agrifood AI Domain')
  const patchFlushed = page.waitForResponse(
    (res) => res.request().method() === 'PATCH' && res.url().endsWith(`/trees/${AGRI_TREE}/nodes/start`),
  )
  await titleInput.blur()
  expect((await patchFlushed).status()).toBe(200)

  await page.locator('[data-graph-control="fit-view"]').click()
  await expect(page.locator('[data-spatial-canvas]')).toHaveAttribute('data-camera-mode', 'overview')
  await page.waitForTimeout(450)
  await expect(page.locator('[data-editor-graph-stage]')).toBeVisible()

  const startCanvasNode = page.locator('[data-graph-node="start"]')
  await expect(startCanvasNode).toContainText('Select Agrifood AI Domain')
  const portalNode = page.locator(`[data-graph-portal="${HEALTH_TREE}:start"]`)
  await expect(portalNode).toBeVisible()

  await shoot(page, 'editor-graph-canvas')

  const targetId = createdLocalIds[0]!
  const flowNode = page.locator(`.react-flow__node[data-id="${targetId}"]`)
  await expect(flowNode).toBeVisible()
  const box = (await flowNode.boundingBox())!
  const beforeGraph = (await (await api(page, cookie, 'GET', `/trees/${AGRI_TREE}/graph`)).json()) as GraphTopology
  expect(beforeGraph.nodes.find((n) => n.id === targetId)?.position).toBeUndefined()

  const posPatch = page.waitForResponse(
    (res) =>
      res.request().method() === 'PATCH' &&
      res.url().endsWith(`/trees/${AGRI_TREE}/nodes/${targetId}`) &&
      (res.request().postData() ?? '').includes('"position"'),
  )
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 180, box.y + box.height / 2 + 95, { steps: 10 })
  await page.mouse.up()
  expect((await posPatch).status()).toBe(200)
  await expect(page.getByRole('status')).toContainText(/^Saved/)

  const afterDragGraph = (await (await api(page, cookie, 'GET', `/trees/${AGRI_TREE}/graph`)).json()) as GraphTopology
  const savedPos = afterDragGraph.nodes.find((n) => n.id === targetId)?.position
  expect(savedPos).toBeDefined()
  expect(Number.isFinite(savedPos!.x) && Number.isFinite(savedPos!.y)).toBe(true)

  await page.goto(`${origin}/admin/trees/${AGRI_TREE}/start?view=graph`)
  await expect(page.locator('[data-spatial-canvas]')).toHaveAttribute('data-camera-mode', 'overview')
  const reloadedNode = page.locator(`.react-flow__node[data-id="${targetId}"]`)
  await expect(reloadedNode).toBeVisible()
  const reloadedTransform = await reloadedNode.evaluate((el) => (el as HTMLElement).style.transform)
  const match = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(reloadedTransform)
  expect(match).not.toBeNull()
  expect(Math.abs(Number(match![1]) - savedPos!.x * SPATIAL_WORLD_SCALE)).toBeLessThan(2)
  expect(Math.abs(Number(match![2]) - savedPos!.y * SPATIAL_WORLD_SCALE)).toBeLessThan(2)
  reportRows.push(`- canvas node ${targetId} dragged & persisted across reload: (${savedPos!.x}, ${savedPos!.y})`)

  const clickTargetId = createdLocalIds[1]!
  await page.locator(`.react-flow__node[data-id="${clickTargetId}"]`).click()
  await expect(page).toHaveURL(`${origin}/admin/trees/${AGRI_TREE}/${clickTargetId}`)
  await expect(page.locator('[data-spatial-canvas]')).toHaveAttribute('data-camera-mode', 'focused')
  await expect(page.locator(`[data-field="${clickTargetId} title.en"] textarea`)).toHaveValue(
    'Livestock welfare obligations',
  )
})

test('relaxed scrollable editor field: typing a 1,500+ character description autosaves cleanly inside a scrollable box with no 600-char lock', async ({ browser }) => {
  const { page, cookie } = await loggedIn(browser, ANNA)
  const targetId = createdLocalIds[1]!
  await page.goto(`${origin}/admin/trees/${AGRI_TREE}/${targetId}`)

  const paragraph =
    'Under Regulation (EU) 2024/1689, providers and deployers of agricultural AI systems must assess data governance, human oversight, transparency, and technical robustness across seasonal farm workflows. '
  const longText = Array.from({ length: 9 }, (_, i) => `Section ${i + 1}. ${paragraph}`).join('\n\n')
  expect(longText.length).toBeGreaterThan(1500)

  const descRegion = page.locator(`[data-field="${targetId} description.en"]`).filter({ visible: true })
  await descRegion.locator('.editor-rendered').click({ position: { x: 4, y: 4 } })
  const textarea = descRegion.locator('textarea')
  await expect(textarea).toBeFocused()
  await textarea.fill('')
  await textarea.fill(longText)
  await expect(textarea).toHaveValue(longText)

  await expect(page.locator('.editor-pill').filter({ visible: true }).first()).toContainText('/ 10000')

  const scrollMetrics = await textarea.evaluate((el) => ({
    scrollHeight: el.scrollHeight,
    clientHeight: el.clientHeight,
    valueLen: (el as HTMLTextAreaElement).value.length,
  }))
  expect(scrollMetrics.valueLen).toBe(longText.length)
  expect(scrollMetrics.scrollHeight).toBeGreaterThan(scrollMetrics.clientHeight)

  const savedPatch = page.waitForResponse(
    (res) => res.request().method() === 'PATCH' && res.url().endsWith(`/trees/${AGRI_TREE}/nodes/${targetId}`),
  )
  await textarea.blur()
  expect((await savedPatch).status()).toBe(200)
  await expect(page.getByRole('status')).toContainText(/^Saved/)

  const stored = await nodeOf(page, cookie, AGRI_TREE, targetId)
  expect(stored.description.en).toBe(longText)
  reportRows.push(
    `- long description autosaved cleanly: ${stored.description.en!.length} chars (scrollHeight=${scrollMetrics.scrollHeight}px > clientHeight=${scrollMetrics.clientHeight}px)`,
  )

  await page.reload()
  const renderedBox = page.locator(`[data-field="${targetId} description.en"] [data-description-box]`)
  await expect(renderedBox).toContainText('Section 9.')
  const renderedScrolls = await renderedBox.evaluate((el) => el.scrollHeight > el.clientHeight)
  expect(renderedScrolls).toBe(true)

  await page.locator('.side-add').click()
  const overlay = page.locator('details.overlay[open]')
  await expect(overlay).toBeVisible()
  const sideDesc = overlay.locator('[data-field$=" description.en"]').filter({ visible: true })
  await expect(sideDesc).toBeVisible()
  const sideFieldAttr = (await sideDesc.getAttribute('data-field'))!
  const sideId = sideFieldAttr.split(' ')[0]!
  const sideRendered = sideDesc.locator('.editor-rendered')
  if ((await sideRendered.count()) > 0) {
    await sideRendered.click({ position: { x: 4, y: 4 } })
  }
  const sideTextarea = sideDesc.locator('textarea')
  await sideTextarea.click()
  await sideTextarea.fill(longText)
  await expect(sideTextarea).toHaveValue(longText)
  const sideSaved = page.waitForResponse(
    (res) => res.request().method() === 'PATCH' && res.url().endsWith(`/trees/${AGRI_TREE}/nodes/${sideId}`),
  )
  await sideTextarea.blur()
  expect((await sideSaved).status()).toBe(200)
  const storedSide = await nodeOf(page, cookie, AGRI_TREE, sideId)
  expect(storedSide.description.en).toBe(longText)
  const sideScrolls = await sideDesc
    .locator('[data-description-box]')
    .evaluate((el) => el.scrollHeight > el.clientHeight)
  expect(sideScrolls).toBe(true)
  reportRows.push(`- side-bubble long description autosaved cleanly: ${storedSide.description.en!.length} chars`)
})
