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
const PORT = BASE_PORT + 312

const ANNA = { email: 'anna@example.org', name: 'Anna de Vries', password: 'annas first password' }
const BRAM = { email: 'bram@example.org', name: 'Bram Jansen', password: 'brams first password' }
const CEES = { email: 'cees@example.org', name: 'Cees Outsider', password: 'cees first password' }

const TREE_ID = 'coedit-live'

let origin: string
let dataDirPath: string
let bramId = ''
let childNodeId = ''

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  await mkdir(RESULTS, { recursive: true })
  dataDirPath = await buildDataDir({
    trees: [],
    accounts: [ANNA, BRAM, CEES],
  })
  origin = await serveStore(dataDirPath, PORT, ADMIN_ENV)
})

test.afterAll(async () => {
  await stopServers()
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
  const context = await browser.newContext({ viewport })
  const page = await context.newPage()
  const { status, cookie } = await login(page, origin, who.email, who.password)
  expect(status).toBe(204)
  return { page, cookie }
}

const field = (page: Page, nodeId: string, keyPath: string) =>
  page.locator(`[data-field="${nodeId} ${keyPath}"]`).filter({ visible: true })
const statusBar = (page: Page) => page.getByRole('status')

test('setup: Anna creates a tree with Starting Page and child node, and invites Bram', async ({ browser }) => {
  const admin = await loggedIn(browser, { email: ADMIN_EMAIL, password: ADMIN_PASSWORD })
  const accountsRes = await api(admin.page, admin.cookie, 'GET', '/accounts')
  expect(accountsRes.status()).toBe(200)
  const accounts = (await accountsRes.json()) as Array<{ id: string; name: string }>
  bramId = accounts.find((a) => a.name === BRAM.name)!.id
  await admin.page.context().close()

  const anna = await loggedIn(browser, ANNA)
  expect(
    (
      await api(anna.page, anna.cookie, 'POST', '/trees', {
        id: TREE_ID,
        languages: ['en', 'nl'],
        title: { en: 'Live Co-editing Tree', nl: 'Live Samenwerkboom' },
      })
    ).status(),
  ).toBe(201)
  expect(
    (
      await api(anna.page, anna.cookie, 'PATCH', `/trees/${TREE_ID}/nodes/start`, {
        path: 'title.en',
        value: 'Initial step title',
      })
    ).status(),
  ).toBe(200)
  expect(
    (
      await api(anna.page, anna.cookie, 'PATCH', `/trees/${TREE_ID}/nodes/start`, {
        path: 'description.en',
        value: 'Initial step description.',
      })
    ).status(),
  ).toBe(200)
  expect(
    (
      await api(anna.page, anna.cookie, 'PATCH', `/trees/${TREE_ID}/nodes/start`, {
        op: 'add-source',
        kind: 'legal',
        label: { en: 'Article 5 AI Act', nl: 'Artikel 5 AI-verordening' },
        url: 'https://eur-lex.europa.eu/eli/reg/2024/1689/oj',
      })
    ).status(),
  ).toBe(200)
  const created = await api(anna.page, anna.cookie, 'POST', `/trees/${TREE_ID}/nodes`, {
    from: { node: 'start', link: 'relation', label: { en: 'Continue', nl: 'Verder' } },
    title: { en: 'Follow-up step', nl: 'Vervolgstap' },
  })
  expect(created.status()).toBe(201)
  childNodeId = ((await created.json()) as { node: DraftNode }).node.id
  expect(
    (
      await api(anna.page, anna.cookie, 'PATCH', `/trees/${TREE_ID}`, {
        op: 'enable-start-page',
        title: { en: 'Welcome Cover', nl: 'Welkomstpagina' },
        description: { en: 'Initial cover summary.', nl: 'Startsamenvatting.' },
      })
    ).status(),
  ).toBe(200)
  expect((await api(anna.page, anna.cookie, 'PUT', `/trees/${TREE_ID}/collaborators/${bramId}`)).status()).toBe(200)
  await anna.page.context().close()
})

test('security & privacy on standalone server: auth/RBAC/CSRF, SSE headers, and sampled event stream JSON with zero secrets', async ({ browser }) => {
  const anna = await loggedIn(browser, ANNA)
  const cees = await loggedIn(browser, CEES)

  // Unauthenticated and unauthorized refusals
  expect((await anna.page.request.get(`${origin}/admin/api/trees/${TREE_ID}/events`)).status()).toBe(401)
  expect(
    (
      await cees.page.request.get(`${origin}/admin/api/trees/${TREE_ID}/events`, {
        headers: { Cookie: cees.cookie },
      })
    ).status(),
  ).toBe(403)
  expect(
    (
      await anna.page.request.post(`${origin}/admin/api/trees/${TREE_ID}/presence`, {
        headers: { Cookie: anna.cookie, 'Content-Type': 'application/json' },
        data: JSON.stringify({ clientId: 'anna-csrf-01', nodeId: 'start', keyPath: 'title.en', typing: true }),
      })
    ).status(),
  ).toBe(403)
  expect(
    (
      await api(cees.page, cees.cookie, 'POST', `/trees/${TREE_ID}/presence`, {
        clientId: 'cees-unauth-1',
        nodeId: 'start',
        keyPath: 'title.en',
        typing: true,
      })
    ).status(),
  ).toBe(403)

  // Connect a real HTTP fetch stream to GET /events and capture live frames
  const ac = new AbortController()
  const sseRes = await fetch(`${origin}/admin/api/trees/${TREE_ID}/events?clientId=sample-stream-1`, {
    headers: { Cookie: anna.cookie },
    signal: ac.signal,
  })
  expect(sseRes.status).toBe(200)
  expect(sseRes.headers.get('content-type')).toBe('text/event-stream; charset=utf-8')
  expect(sseRes.headers.get('cache-control')).toBe('no-store, no-cache, no-transform')
  expect(sseRes.headers.get('x-robots-tag')).toBe('noindex, nofollow')
  expect(sseRes.headers.get('x-accel-buffering')).toBe('no')
  expect(sseRes.headers.get('x-content-type-options')).toBe('nosniff')
  expect(sseRes.headers.get('set-cookie')).toBeNull()

  const reader = sseRes.body!.getReader()
  const decoder = new TextDecoder()
  let buf = ''
  const frames: Array<{ id: string | null; event: string | null; data: unknown }> = []

  const readFrame = async (): Promise<void> => {
    for (;;) {
      const idx = buf.indexOf('\n\n')
      if (idx >= 0) {
        const block = buf.slice(0, idx)
        buf = buf.slice(idx + 2)
        let id: string | null = null
        let event: string | null = null
        let dataStr = ''
        for (const line of block.split('\n')) {
          if (line.startsWith('id:')) id = line.slice(3).trim()
          else if (line.startsWith('event:')) event = line.slice(6).trim()
          else if (line.startsWith('data:')) dataStr += line.slice(5).trim()
        }
        if (event) frames.push({ id, event, data: dataStr ? JSON.parse(dataStr) : null })
        return
      }
      const chunk = await reader.read()
      if (chunk.done) throw new Error('Stream ended unexpectedly')
      buf += decoder.decode(chunk.value, { stream: true })
    }
  }

  await readFrame()
  expect(frames[0]!.event).toBe('connected')

  expect(
    (
      await api(anna.page, anna.cookie, 'POST', `/trees/${TREE_ID}/presence`, {
        clientId: 'anna-sample-02',
        nodeId: 'start',
        keyPath: 'description.en',
        typing: true,
      })
    ).status(),
  ).toBe(204)
  await readFrame()
  expect(frames[1]!.event).toBe('presence')

  expect(
    (
      await api(anna.page, anna.cookie, 'PATCH', `/trees/${TREE_ID}/nodes/start`, {
        path: 'description.en',
        value: 'Sampled SSE description update.',
      })
    ).status(),
  ).toBe(200)
  await readFrame()
  expect(frames[2]!.event).toBe('draft-updated')

  ac.abort()
  await reader.cancel().catch(() => undefined)
  expect(
    (
      await api(anna.page, anna.cookie, 'POST', `/trees/${TREE_ID}/presence`, {
        clientId: 'anna-sample-02',
        nodeId: null,
        keyPath: null,
        typing: false,
        leave: true,
      })
    ).status(),
  ).toBe(204)

  const serialized = JSON.stringify(frames, null, 2)
  expect(serialized).not.toContain(ANNA.email)
  expect(serialized).not.toContain(BRAM.email)
  expect(serialized).not.toContain(ADMIN_EMAIL)
  expect(serialized).not.toContain('scrypt$')
  expect(serialized).not.toContain('passwordHash')
  expect(serialized).not.toContain('tokenHash')

  const metaDisk = JSON.parse(await readFile(path.join(dataDirPath, 'trees', TREE_ID, 'meta.json'), 'utf8')) as {
    revision: number
  }
  const draftUpdateData = frames[2]!.data as { revision: number }
  expect(draftUpdateData.revision).toBe(metaDisk.revision)

  await writeFile(
    path.join(RESULTS, 'coediting-sample.json'),
    `${JSON.stringify({ diskRevision: metaDisk.revision, frameCount: frames.length, frames }, null, 2)}\n`,
  )

  await anna.page.context().close()
  await cees.page.context().close()
})

test('two simultaneous sessions: live typing presence, cursor-safe live edit sync without reload, and Rule R4 blur reconciliation', async ({ browser }) => {
  const anna = await loggedIn(browser, ANNA)
  const bram = await loggedIn(browser, BRAM)

  await anna.page.goto(`${origin}/admin/trees/${TREE_ID}/start`)
  await bram.page.goto(`${origin}/admin/trees/${TREE_ID}/start`)

  // Both see each other in the editor chrome PresenceBar
  await expect(bram.page.locator('[data-presence-bar]')).toContainText('Anna de Vries')
  await expect(anna.page.locator('[data-presence-bar]')).toContainText('Bram Jansen')

  // Bram focuses title.en and types with caret in the middle (must NEVER be clobbered!)
  const bramTitle = field(bram.page, 'start', 'title.en').locator('textarea')
  await bramTitle.click()
  await bramTitle.fill('Bram working title')
  await bramTitle.evaluate((el) => {
    const area = el as HTMLTextAreaElement
    area.setSelectionRange(4, 4)
  })

  // Anna opens description.en and types -> Bram immediately sees "Anna de Vries is typing…"
  const annaDescRegion = field(anna.page, 'start', 'description.en')
  await annaDescRegion.locator('.editor-rendered').click({ position: { x: 4, y: 4 } })
  const annaDescArea = annaDescRegion.locator('textarea')
  await expect(annaDescArea).toBeFocused()
  await annaDescArea.fill('Live description written by Anna without reload.')

  await expect(bram.page.locator('[data-field-presence="start description.en"]')).toHaveText('Anna de Vries is typing…')
  await expect(bram.page.locator('[data-presence-bar] [data-typing="true"]')).toContainText('Anna de Vries')

  // Wait for Anna's autosave -> Bram sees Anna's description LIVE with ZERO page reload!
  await expect(statusBar(anna.page)).toContainText(/^Saved \d/)
  await expect(field(bram.page, 'start', 'description.en')).toContainText(
    'Live description written by Anna without reload.',
  )
  await expect(field(bram.page, 'start', 'description.en')).toHaveClass(/editor-field--changed/)
  await expect(statusBar(bram.page)).toContainText('changed by a collaborator')

  // Bram's focused title input and caret were NEVER clobbered!
  await expect(bramTitle).toBeFocused()
  await expect(bramTitle).toHaveValue('Bram working title')
  const caretPos = await bramTitle.evaluate((el) => (el as HTMLTextAreaElement).selectionStart)
  expect(caretPos).toBe(4)

  // Save Bram's title, then test Rule R4 blur reconciliation:
  // Bram clicks sources[0].label.en WITHOUT typing; Anna edits it; Bram stays undisturbed while focused;
  // when Bram blurs without typing, Bram smoothly receives Anna's value!
  await bramTitle.blur()
  await expect(statusBar(bram.page)).toContainText(/^Saved \d/)
  await expect(field(anna.page, 'start', 'title.en').locator('textarea')).toHaveValue('Bram working title')

  const bramSource = field(bram.page, 'start', 'sources[0].label.en').locator('textarea')
  const annaSource = field(anna.page, 'start', 'sources[0].label.en').locator('textarea')
  await bramSource.click()
  await expect(bramSource).toBeFocused()

  await annaSource.click()
  await annaSource.fill('Article 5 AI Act (updated live)')
  await annaSource.blur()
  await expect(statusBar(anna.page)).toContainText(/^Saved \d/)

  // While Bram is still focused, Bram's input is NOT overwritten
  await expect(bramSource).toBeFocused()
  await expect(bramSource).toHaveValue('Article 5 AI Act')

  // On blur without typing, Bram immediately reconciles to Anna's buffered value!
  await bramSource.blur()
  await expect(bramSource).toHaveValue('Article 5 AI Act (updated live)')

  await anna.page.context().close()
  await bram.page.context().close()
})

test('live canvas node drag syncs coordinates between two sessions without reload and reconciles against disk', async ({ browser }) => {
  const anna = await loggedIn(browser, ANNA)
  const bram = await loggedIn(browser, BRAM)

  await anna.page.goto(`${origin}/admin/trees/${TREE_ID}/start?view=graph`)
  await bram.page.goto(`${origin}/admin/trees/${TREE_ID}/start?view=graph`)

  await expect(anna.page.locator('[data-editor-graph-stage]')).toBeVisible()
  await expect(bram.page.locator('[data-editor-graph-stage]')).toBeVisible()

  const annaFlowNode = anna.page.locator(`.react-flow__node[data-id="${childNodeId}"]`)
  const bramFlowNode = bram.page.locator(`.react-flow__node[data-id="${childNodeId}"]`)
  await expect(annaFlowNode).toBeVisible()
  await expect(bramFlowNode).toBeVisible()

  const box = (await annaFlowNode.boundingBox())!
  const posPatch = anna.page.waitForResponse(
    (res) =>
      res.request().method() === 'PATCH' &&
      res.url().endsWith(`/trees/${TREE_ID}/nodes/${childNodeId}`) &&
      (res.request().postData() ?? '').includes('"position"'),
  )
  await anna.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await anna.page.mouse.down()
  await anna.page.mouse.move(box.x + box.width / 2 + 160, box.y + box.height / 2 + 80, { steps: 10 })
  await anna.page.mouse.up()
  expect((await posPatch).status()).toBe(200)

  const graphRes = await api(anna.page, anna.cookie, 'GET', `/trees/${TREE_ID}/graph`)
  const topology = (await graphRes.json()) as GraphTopology
  const savedPos = topology.nodes.find((n) => n.id === childNodeId)?.position
  expect(savedPos).toBeDefined()

  // Bram's canvas node moves live to Anna's committed coordinates with ZERO reload!
  const expectedWorldX = Math.round(savedPos!.x * SPATIAL_WORLD_SCALE)
  const expectedWorldY = Math.round(savedPos!.y * SPATIAL_WORLD_SCALE)
  await expect
    .poll(async () => {
      const transform = await bramFlowNode.evaluate((el) => (el as HTMLElement).style.transform)
      const match = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(transform)
      if (!match) return { dx: Infinity, dy: Infinity }
      return {
        dx: Math.abs(Number(match[1]) - expectedWorldX),
        dy: Math.abs(Number(match[2]) - expectedWorldY),
      }
    })
    .toEqual({ dx: expect.any(Number), dy: expect.any(Number) })

  await expect
    .poll(async () => {
      const transform = await bramFlowNode.evaluate((el) => (el as HTMLElement).style.transform)
      const match = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(transform)
      if (!match) return false
      return (
        Math.abs(Number(match[1]) - expectedWorldX) <= 1 &&
        Math.abs(Number(match[2]) - expectedWorldY) <= 1
      )
    })
    .toBe(true)

  // Reconcile disk draft.json position directly
  const diskDraft = JSON.parse(await readFile(path.join(dataDirPath, 'trees', TREE_ID, 'draft.json'), 'utf8')) as {
    nodes: Array<{ id: string; position?: { x: number; y: number } }>
  }
  const diskPos = diskDraft.nodes.find((n) => n.id === childNodeId)?.position
  expect(diskPos).toEqual(savedPos)

  await anna.page.context().close()
  await bram.page.context().close()
})

test('Starting Page live sync & __manifest__ typing presence, followed by immediate collaborator revocation eviction', async ({ browser }) => {
  const anna = await loggedIn(browser, ANNA)
  const bram = await loggedIn(browser, BRAM)

  await anna.page.goto(`${origin}/admin/trees/${TREE_ID}`)
  await bram.page.goto(`${origin}/admin/trees/${TREE_ID}`)

  // Bram focuses Starting Page title locally
  const bramSpTitle = bram.page.locator('[data-start-page-field="title"]')
  await bramSpTitle.click()
  await bramSpTitle.fill('Bram cover title')

  // Anna edits Starting Page description -> Bram sees __manifest__ typing badge & live text update
  const annaSpDesc = anna.page.locator('[data-start-page-field="description"]')
  await annaSpDesc.click()
  await annaSpDesc.fill('Live updated Starting Page summary by Anna.')
  await expect(bram.page.locator('[data-field-presence="__manifest__ startPage.description.en"]')).toHaveText(
    'Anna de Vries is typing…',
  )
  await annaSpDesc.blur()
  await expect(statusBar(anna.page)).toContainText(/^Saved \d/)
  await expect(bram.page.locator('[data-start-page-field="description"]')).toHaveValue(
    'Live updated Starting Page summary by Anna.',
  )
  // Bram's focused Starting Page title was never clobbered
  await expect(bramSpTitle).toBeFocused()
  await expect(bramSpTitle).toHaveValue('Bram cover title')
  await bramSpTitle.blur()
  await expect(statusBar(bram.page)).toContainText(/^Saved \d/)

  // Immediate permission revocation eviction: Anna removes Bram as collaborator
  const removed = await api(anna.page, anna.cookie, 'DELETE', `/trees/${TREE_ID}/collaborators/${bramId}`)
  expect(removed.status()).toBe(200)

  // Bram's editor IMMEDIATELY becomes read-only with collaborator-removed reason (zero reload!)
  await expect(statusBar(bram.page)).toContainText('This tree can no longer be edited here (collaborator-removed)')
  await expect(bramSpTitle).toHaveAttribute('readonly', '')
  // Anna's PresenceBar drops Bram immediately
  await expect(anna.page.locator('[data-presence-peer]')).toHaveCount(0)
  // Subsequent SSE attempt by Bram gets 403
  expect(
    (
      await bram.page.request.get(`${origin}/admin/api/trees/${TREE_ID}/events`, {
        headers: { Cookie: bram.cookie },
      })
    ).status(),
  ).toBe(403)

  await anna.page.context().close()
  await bram.page.context().close()
})
