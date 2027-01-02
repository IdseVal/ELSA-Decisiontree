import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from '@playwright/test'
import { ADMIN_EMAIL, ADMIN_ENV, ADMIN_PASSWORD, buildDataDir, login } from './admin.ts'
import { arrived } from './arrived.ts'
import { BASE_PORT, serveStore, stopServers } from './serve.ts'

const repo = fileURLToPath(new URL('../..', import.meta.url))
const PORT = BASE_PORT + 234
const fixture = (name: string) => path.join(repo, 'tests', 'fixtures', name)

const EDITED = (tree: string) => `/admin/trees/${tree}/full`

let origin: string
let cookie: string

test.beforeAll(async () => {
  const trees = [
    ...['typed', 'back', 'arrows', 'retrying', 'failing', 'expiring', 'twice', 'still'].map((id) => ({
      folder: fixture('three-next-steps'),
      id,
    })),
  ]
  origin = await serveStore(await buildDataDir({ trees, accounts: [] }), PORT, ADMIN_ENV)
})

test.afterAll(stopServers)

test.beforeEach(async ({ page }) => {
  const session = await login(page, origin, ADMIN_EMAIL, ADMIN_PASSWORD)
  expect(session.status).toBe(204)
  cookie = session.cookie
})

const row = (page: Page) => page.locator('.tree-frame:not([aria-hidden]) .answers')
const nextStep = (page: Page, index: number) => row(page).locator(':scope > .answer--next').nth(index)
const upArrow = (page: Page) => page.locator('.tree-frame:not([aria-hidden]) .up-arrow')
const titleField = (page: Page) => page.locator('[data-field="full title.en"] textarea')
const absolute = (page: Page, href: string) => new URL(href, page.url()).href

async function clickButton(page: Page, index: number): Promise<void> {
  const box = (await nextStep(page, index).boundingBox())!
  await nextStep(page, index).click({ position: { x: box.width / 2, y: 4 } })
}

function nodeDetailFetches(page: Page): string[] {
  const seen: string[] = []
  page.on('request', (request) => {
    const pathname = new URL(request.url()).pathname
    if (request.method() === 'GET' && /\/admin\/api\/trees\/[^/]+\/nodes\/[^/]+$/.test(pathname)) {
      seen.push(pathname)
    }
  })
  return seen
}

test.describe('autosave flush and continuous Spatial Canvas focus switching in the editor', () => {
  test("a title typed and a next step's button clicked within 600 ms: the title is written before switching nodes, and the target up arrow shows it", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 640 })
    await page.goto(`${origin}${EDITED('typed')}`)
    await page.route('**/admin/api/trees/**', async (route) => {
      if (route.request().method() === 'PATCH') await new Promise((resolve) => setTimeout(resolve, 600))
      await route.continue()
    })
    const order: string[] = []
    page.on('response', (response) => {
      if (response.request().method() === 'PATCH') order.push('write answered')
    })
    page.on('request', (request) => {
      if (request.method() === 'GET' && /\/admin\/api\/trees\/typed\/nodes\/[^/]+$/.test(new URL(request.url()).pathname)) {
        order.push('navigation')
      }
    })
    const typed = 'Typed just before the click'
    await titleField(page).fill('')
    await titleField(page).pressSequentially(typed, { delay: 2 })
    const typedAt = Date.now()
    const href = absolute(page, (await nextStep(page, 0).getAttribute('href'))!)
    await clickButton(page, 0)
    expect(Date.now() - typedAt).toBeLessThan(600)
    await arrived(page, href)

    expect(order.slice(0, 2), 'the write is answered before fetching the target node').toEqual(['write answered', 'navigation'])
    const saved = await page.request.get(`${origin}/admin/api/trees/typed/nodes/full`, {
      headers: { Origin: origin, Cookie: cookie },
    })
    expect(((await saved.json()) as { node: { title: { en: string } } }).node.title.en).toBe(typed)
    await expect(upArrow(page)).toHaveAccessibleName(new RegExp(typed))
  })

  test("the browser's back pans back to the parent node and shows the draft's latest accepted write", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 640 })
    const parent = `${origin}${EDITED('back')}`
    await page.goto(parent)
    const typed = 'Written before the step down'
    await titleField(page).fill(typed)
    await titleField(page).blur()
    await expect(page.getByRole('status')).toContainText('Saved')

    const child = absolute(page, (await nextStep(page, 1).getAttribute('href'))!)
    await clickButton(page, 1)
    await arrived(page, child)

    const refreshes = nodeDetailFetches(page)
    await page.goBack()
    await arrived(page, parent)
    await expect(titleField(page)).toHaveValue(typed)
    expect(refreshes).toContain('/admin/api/trees/back/nodes/full')
  })

  test("a click on a next step's words or on its move arrows does not navigate", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 640 })
    const here = `${origin}${EDITED('arrows')}`
    await page.goto(here)
    const words = nextStep(page, 0).locator('textarea')
    const before = await words.inputValue()
    await words.click()
    await expect(words).toBeFocused()
    await page.waitForTimeout(400)
    expect(page.url()).toBe(here)

    await nextStep(page, 0).getByRole('button', { name: 'Move later' }).click()
    await expect(nextStep(page, 1).locator('textarea')).toHaveValue(before)
    await page.waitForTimeout(400)
    expect(page.url()).toBe(here)
  })

  test("while the queue retries a failed write, a next step's button defers to browser navigation so beforeunload asks before leaving", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 640 })
    const here = `${origin}${EDITED('retrying')}`
    await page.goto(here)
    await page.route('**/admin/api/trees/**', (route) =>
      route.request().method() === 'PATCH' ? route.fulfill({ status: 503, body: '' }) : route.continue(),
    )
    await titleField(page).fill('Not written yet')
    await titleField(page).blur()
    await expect(page.getByRole('status')).toContainText('retrying')
    const asked: string[] = []
    page.once('dialog', (dialog) => {
      asked.push(dialog.type())
      void dialog.dismiss()
    })
    await clickButton(page, 0)
    await expect.poll(() => asked).toEqual(['beforeunload'])
    expect(page.url()).toBe(here)
    await expect(titleField(page)).toHaveValue('Not written yet')
  })

  for (const [tree, status, shows] of [
    ['failing', 503, 'retrying'],
    ['expiring', 401, null],
  ] as const) {
    test(`a ${status} while waiting for the write aborts the focus switch: nothing navigates`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 640 })
      const here = `${origin}${EDITED(tree)}`
      await page.goto(here)
      let answer = () => {}
      const held = new Promise<void>((resolve) => (answer = resolve))
      await page.route('**/admin/api/trees/**', async (route) => {
        if (route.request().method() !== 'PATCH') return route.continue()
        await held
        await route.fulfill({ status, body: '' })
      })
      const fetched = nodeDetailFetches(page)
      await titleField(page).fill('Typed, then the click')
      await clickButton(page, 2)
      answer()
      await page.waitForTimeout(500)
      expect(page.url()).toBe(here)
      expect(fetched, 'no target node payload fetched').toEqual([])
      if (shows) await expect(page.getByRole('status')).toContainText(shows)
      else await expect(page.locator('.editor-session [role="dialog"]')).toBeVisible()
    })
  }

  test('a second click while waiting for the autosave flush does nothing: the first target is the one that navigates', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 640 })
    await page.goto(`${origin}${EDITED('twice')}`)
    let answer = () => {}
    const held = new Promise<void>((resolve) => (answer = resolve))
    await page.route('**/admin/api/trees/**', async (route) => {
      if (route.request().method() === 'PATCH') await held
      await route.continue()
    })
    const first = absolute(page, (await nextStep(page, 0).getAttribute('href'))!)
    await titleField(page).fill('Typed, then two clicks')
    await clickButton(page, 0)
    await nextStep(page, 1).evaluate((link: HTMLElement) => link.click())
    answer()
    await arrived(page, first)
    await page.waitForTimeout(400)
    expect(page.url()).toBe(first)
  })

  test('with prefers-reduced-motion the camera snaps instantaneously without intermediate tween frames, after the save', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 1280, height: 640 })
    await page.goto(`${origin}${EDITED('still')}`)
    await page.waitForTimeout(100)
    await page.evaluate(() => {
      const seen: string[] = ((window as unknown as { transforms: string[] }).transforms = [])
      const tick = () => {
        const layer = document.querySelector('.react-flow__viewport')
        if (layer) seen.push(getComputedStyle(layer).transform)
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
    const typed = 'Saved with no motion'
    await titleField(page).fill(typed)
    const href = absolute(page, (await nextStep(page, 1).getAttribute('href'))!)
    await clickButton(page, 1)
    await arrived(page, href)
    await expect(upArrow(page)).toHaveAccessibleName(new RegExp(typed))
    const seen = [...new Set(await page.evaluate(() => (window as unknown as { transforms: string[] }).transforms))]
    expect(seen.length, 'no multi-frame tween under reduced motion').toBeLessThanOrEqual(2)

    await page.goBack()
    await arrived(page, `${origin}${EDITED('still')}`)
    await expect(titleField(page)).toHaveValue(typed)
  })
})
