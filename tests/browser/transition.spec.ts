import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type Page, type Request } from '@playwright/test'
import { loadPage } from '../../src/neighbourhood.ts'
import { openTree, type Tree } from '../../src/tree/loader.ts'
import { parseUrl } from '../../src/url.ts'
import { arrived } from './arrived.ts'
import { stopServers } from './serve.ts'

const repo = fileURLToPath(new URL('../..', import.meta.url))
const RESULTS = path.join(repo, 'tests', 'browser', '.results')

const ROOT = '/ai-act-example/start'
const QUESTION = `${ROOT}/prohibited-practices`
const OPTION = `${QUESTION}/social-scoring`

let tree: Tree

test.beforeAll(async () => {
  tree = await openTree(path.join(repo, 'trees', 'ai-act-example'))
})

test.afterAll(stopServers)

function local(url: string, origin?: string): string {
  const { pathname, search, origin: its } = new URL(url)
  return origin === undefined || its === origin ? pathname + search : url
}

function isPageDocument(request: Request): boolean {
  return request.resourceType() === 'document'
}

async function allowedImages(url: string): Promise<string[]> {
  const page = (await loadPage(tree, parseUrl(new URL(url, 'http://x').pathname, 'en', tree)!))!
  return [...page.centre.node.images, ...page.neighbours.asides.flatMap((a) => a.node.images.slice(0, 1))].map((i) =>
    encodeURIComponent(i.file),
  )
}

async function recordCanvasTransforms(page: Page): Promise<void> {
  await page.evaluate(() => {
    const seen: string[] = ((window as unknown as { transforms: string[] }).transforms = [])
    const tick = () => {
      const layer = document.querySelector('.react-flow__viewport')
      if (layer) seen.push(getComputedStyle(layer).transform)
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
}

async function canvasTransforms(page: Page): Promise<string[]> {
  return [...new Set(await page.evaluate(() => (window as unknown as { transforms: string[] }).transforms))]
}

test('open the root Node, follow yes, open one Option: one node.json payload on navigation and none for the Overlay, no image of an off-screen Node', async ({
  page,
  baseURL,
}) => {
  const origin = new URL(baseURL!).origin
  interface Recorded {
    url: string
    kind: string
    on: string
  }
  const recorded: Recorded[] = []

  page.on('request', (request) => {
    const url = local(request.url(), origin)
    const kind = isPageDocument(request)
      ? 'page (HTML)'
      : url.startsWith('/ai-act-example/node.json')
        ? 'node (JSON)'
        : request.resourceType()
    recorded.push({
      url,
      kind,
      on: page.url() === 'about:blank' ? '-' : local(page.url()),
    })
  })

  await page.goto(ROOT)
  await expect(page.locator('.bubble[data-node="start"]')).toBeVisible()
  const yes = await page.locator('.answer--next:nth-child(1)').getAttribute('href')
  await page.locator('.answer--next:nth-child(1)').click()
  await arrived(page, yes!)
  expect(yes).toBe(QUESTION)

  await page.locator('.overlay').first().locator('.sheet-open').click()
  await expect(page.locator('.overlay').first().locator('.sheet-panel')).toBeVisible()
  await expect(page.locator('.overlay').first().locator('h2 a')).toHaveAttribute('href', OPTION)
  await expect(page).toHaveURL(QUESTION)
  await page.waitForLoadState('networkidle')

  const documents = recorded.filter((r) => r.kind === 'page (HTML)')
  const nodeJson = recorded.filter((r) => r.kind === 'node (JSON)')
  expect(documents.map((r) => r.url)).toEqual([ROOT])
  expect(nodeJson.map((r) => r.url)).toEqual(['/ai-act-example/node.json?id=prohibited-practices'])

  for (const entry of recorded) {
    expect(entry.url, 'a request to another origin').toMatch(/^\//)
    expect(entry.url, 'a request for the Tree').not.toMatch(/tree\.ya?ml|\/api\//)
    expect(
      entry.kind === 'page (HTML)' ||
        entry.kind === 'node (JSON)' ||
        /^\/_next\/static\/|^\/ai-act-example\/(images|theme)\/[^/]+$|^\/favicon\.ico$/.test(entry.url),
      `an unexpected request: ${entry.url}`,
    ).toBe(true)
  }

  const allowedRoot = await allowedImages(ROOT)
  const allowedQuestion = await allowedImages(QUESTION)
  const allAllowed = new Set([...allowedRoot, ...allowedQuestion])
  for (const entry of recorded) {
    if (!entry.url.startsWith('/ai-act-example/images/')) continue
    expect(allAllowed.has(entry.url.slice('/ai-act-example/images/'.length)), `unexpected image ${entry.url}`).toBe(true)
  }

  await mkdir(RESULTS, { recursive: true })
  await writeFile(
    path.join(RESULTS, 'transition-requests.md'),
    [
      '| # | request | kind | on screen |',
      '|---|---|---|---|',
      ...recorded.map((r, i) => `| ${i + 1} | \`${r.url}\` | ${r.kind} | \`${r.on}\` |`),
      '',
    ].join('\n'),
  )
})

test.describe('the address bar and continuous camera pan', () => {
  test('after each navigation the address bar matches the link href, the camera pans smoothly, and back/forward pan back and forth', async ({ page }) => {
    const steps: Array<[from: string, branch: string]> = [
      [ROOT, '.answer--next:nth-child(1)'],
      [QUESTION, '.up-arrow'],
      [`${QUESTION}/prohibited`, '.up-arrow'],
    ]
    for (const [from, branch] of steps) {
      await page.goto(from)
      const link = page.locator(branch)
      const href = (await link.getAttribute('href'))!
      await recordCanvasTransforms(page)
      await link.click()
      await arrived(page, href)
      await page.waitForTimeout(480)
      expect(local(page.url()), `${branch} on ${from}`).toBe(href)
      expect((await canvasTransforms(page)).length, `${branch} on ${from} panned`).toBeGreaterThan(1)

      await recordCanvasTransforms(page)
      await page.goBack()
      await arrived(page, from)
      await page.waitForTimeout(480)
      expect((await canvasTransforms(page)).length, `back from ${href} panned`).toBeGreaterThan(1)
      await page.goForward()
      await arrived(page, href)
    }
  })

  test('startAgain from a Terminal returns to the root Node seamlessly on the Spatial Canvas', async ({ page }) => {
    await page.goto(`${QUESTION}/prohibited`)
    await expect(page.locator('.bubble[data-node="prohibited"]')).toBeVisible()
    await page.locator('.answer--start-again').click()
    await arrived(page, ROOT)
    await expect(page.locator('.bubble[data-node="start"]')).toBeVisible()
  })
})

test.describe('the motion', () => {
  test('the Spatial Canvas viewport pans during navigation and keeps one focused Bubble', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.goto(ROOT)
    await recordCanvasTransforms(page)
    await page.locator('.answer--next:nth-child(1)').click()
    await arrived(page, QUESTION)
    await page.waitForTimeout(480)

    const seen = await canvasTransforms(page)
    expect(seen.length).toBeGreaterThan(2)
    await expect(page.locator('.bubble')).toHaveCount(1)
    await expect(page.locator('.bubble[data-node="prohibited-practices"]')).toBeVisible()
  })

  test('with prefers-reduced-motion the camera snaps instantaneously without intermediate tween frames, while navigation still works', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(ROOT)
    await page.waitForTimeout(100)
    const startTransform = await page.locator('.react-flow__viewport').evaluate((el) => getComputedStyle(el).transform)
    await recordCanvasTransforms(page)
    await page.locator('.answer--next:nth-child(1)').click()
    await arrived(page, QUESTION)
    await page.waitForTimeout(200)
    const endTransform = await page.locator('.react-flow__viewport').evaluate((el) => getComputedStyle(el).transform)

    const seen = await canvasTransforms(page)
    expect(endTransform).not.toBe(startTransform)
    expect(seen.length, 'no multi-frame tween under reduced motion').toBeLessThanOrEqual(2)

    await page.goBack()
    await arrived(page, ROOT)
    await expect(page.locator('.bubble[data-node="start"]')).toBeVisible()
  })
})

test('a navigation started with a Sheet open closes it cleanly so no stale panel persists on the target Node', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 640 })
  await page.goto(ROOT)
  await page.locator('.main-image').click()
  await expect(page.locator('.carousel-sheet .sheet-panel')).toBeVisible()

  await page.locator('.answer--next:nth-child(1)').focus()
  await page.keyboard.press('Enter')
  await arrived(page, QUESTION)
  await expect(page.locator('details.sheet[open]')).toHaveCount(0)
})

test.describe('with JavaScript switched off', () => {
  test.use({ javaScriptEnabled: false })

  test('a Branch is a link that loads the target page, an Option a disclosure, and no neighbour is in the document', async ({ page }) => {
    await page.goto(ROOT)
    const payloads: string[] = []
    page.on('request', (request) => isPageDocument(request) && payloads.push(request.resourceType()))

    const href = await page.locator('.answer--next:nth-child(1)').getAttribute('href')
    await page.locator('.answer--next:nth-child(1)').click()
    await expect(page).toHaveURL(href!)
    await page.locator('.overlay').first().locator('.sheet-open').click()
    await expect(page).toHaveURL(QUESTION)
    await page.locator('.overlay').first().locator('h2 a').click()
    await expect(page).toHaveURL(OPTION)

    expect(payloads).toEqual(['document', 'document'])
    await expect(page.locator('.bubble')).toHaveCount(1)
    await expect(page.locator('.tree-frame')).toHaveCount(1)
  })
})
