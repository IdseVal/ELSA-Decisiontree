import { cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync } from 'node:zlib'
import { expect, test, type APIResponse, type Page } from '@playwright/test'
import { ADMIN_EMAIL, ADMIN_ENV, ADMIN_PASSWORD, buildDataDir, login } from './admin.ts'
import { BASE_PORT, serveStore, stopServers } from './serve.ts'

const repo = fileURLToPath(new URL('../..', import.meta.url))
const fixtures = path.join(repo, 'tests', 'fixtures')
const PORT = BASE_PORT + 290
const SHOTS =
  process.env.ELSA_SHOTS === '1'
    ? path.join(repo, 'docs', 'screenshots', 'issue-290')
    : path.join(repo, 'tests', 'browser', '.results', 'shots')

const ANNA = { email: 'anna@example.org', name: 'Anna de Vries', password: 'annas first password' }
const BRAM = { email: 'bram@example.org', name: 'Bram Jansen', password: 'brams first password' }
const CLARA = { email: 'clara@example.org', name: 'Clara Smit', password: 'claras first password' }
const DORA = { email: 'dora@example.org', name: 'Dora Kwast', password: 'doras first password' }

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff
  for (let i = 0; i < buffer.length; i += 1) {
    crc ^= buffer[i]!
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
    }
  }
  return (crc ^ 0xffffffff) >>> 0
}

function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length, 0)
  const tag = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([tag, data])), 0)
  return Buffer.concat([length, tag, data, crc])
}

/** Synthesizes a crisp multi-band raster PNG brand mark with no external asset dependencies. */
function brandLogoPng(
  primary: [number, number, number],
  secondary: [number, number, number],
  width = 200,
  height = 56,
): Buffer {
  const stride = width * 4 + 1
  const raw = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y += 1) {
    const rowOffset = y * stride
    raw[rowOffset] = 0
    for (let x = 0; x < width; x += 1) {
      const px = rowOffset + 1 + x * 4
      const dx = x - 28
      const dy = y - height / 2
      const inCircle = dx * dx + dy * dy <= 18 * 18
      const inRing = dx * dx + dy * dy <= 22 * 22 && !inCircle
      const inTitleBar = x >= 62 && x <= 178 && y >= 15 && y <= 25
      const inSubBar = x >= 62 && x <= 138 && y >= 33 && y <= 40

      if (inCircle) {
        raw[px] = primary[0]
        raw[px + 1] = primary[1]
        raw[px + 2] = primary[2]
        raw[px + 3] = 255
      } else if (inRing || inSubBar) {
        raw[px] = secondary[0]
        raw[px + 1] = secondary[1]
        raw[px + 2] = secondary[2]
        raw[px + 3] = 255
      } else if (inTitleBar) {
        raw[px] = 36
        raw[px + 1] = 48
        raw[px + 2] = 62
        raw[px + 3] = 255
      } else {
        raw[px] = 0
        raw[px + 1] = 0
        raw[px + 2] = 0
        raw[px + 3] = 0
      }
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

async function copyWithTags(source: string, tags: Array<Record<string, string>>): Promise<string> {
  const folder = path.join(await mkdtemp(path.join(tmpdir(), 'elsa-290-')), path.basename(source))
  await cp(source, folder, { recursive: true })
  const file = path.join(folder, 'tree.json')
  const tree = JSON.parse(await readFile(file, 'utf8')) as Record<string, unknown>
  const { nodes, metadata, ...head } = tree
  await writeFile(file, `${JSON.stringify({ ...head, tags, metadata, nodes }, null, 2)}\n`)
  return folder
}

let origin: string

function api(page: Page, cookie: string, method: string, route: string, data?: unknown): Promise<APIResponse> {
  return page.request.fetch(`${origin}/admin/api${route}`, {
    method,
    headers: { Origin: origin, Cookie: cookie, ...(data === undefined ? {} : { 'Content-Type': 'application/json' }) },
    data: data === undefined ? undefined : JSON.stringify(data),
    maxRedirects: 0,
  })
}

async function tileIds(page: Page): Promise<string[]> {
  return page.locator('a.tile[data-tree]').evaluateAll((tiles) => tiles.map((tile) => tile.getAttribute('data-tree')!))
}

test.beforeAll(async ({ browser }) => {
  await mkdir(SHOTS, { recursive: true })

  const agriTree = await copyWithTags(path.join(repo, 'trees', 'ai-act-applicability-agrifood'), [
    { en: 'AI Act', nl: 'AI-verordening' },
    { en: 'Agrifood', nl: 'Agrifood' },
    { en: 'Compliance', nl: 'Naleving' },
    { en: 'Regulation', nl: 'Regelgeving' },
    { en: 'High Risk', nl: 'Hoog risico' },
  ])
  const jointTree = await copyWithTags(path.join(repo, 'trees', 'ai-act-example'), [
    { en: 'AI Act', nl: 'AI-verordening' },
    { en: 'Ethics', nl: 'Ethiek' },
  ])
  const dutchHealthTree = await copyWithTags(path.join(fixtures, 'single-language'), [{ nl: 'Zorg' }, { nl: 'Ethiek' }])
  const germanDefenceTree = await copyWithTags(path.join(fixtures, 'german-only'), [{ de: 'Sicherheit' }])
  const hiddenTree = await copyWithTags(path.join(fixtures, 'full-node'), [{ en: 'Confidential', nl: 'Vertrouwelijk' }])

  const dir = await buildDataDir({
    trees: [
      { folder: agriTree, id: 'agrifood-ai-act', creator: ANNA.email },
      { folder: jointTree, id: 'joint-food-health', creator: ANNA.email, collaborators: [BRAM.email] },
      { folder: dutchHealthTree, id: 'dutch-health-check', creator: BRAM.email },
      { folder: germanDefenceTree, id: 'german-defence', creator: CLARA.email },
      { folder: hiddenTree, id: 'hidden-secret', hidden: true, creator: DORA.email },
    ],
    accounts: [ANNA, BRAM, CLARA, DORA],
  })
  origin = await serveStore(dir, PORT, ADMIN_ENV)

  const setupPage = await (await browser.newContext()).newPage()
  const { cookie: adminCookie } = await login(setupPage, origin, ADMIN_EMAIL, ADMIN_PASSWORD)

  expect((await api(setupPage, adminCookie, 'POST', '/labs', { name: 'ELSA Lab Agrifood' })).status()).toBe(201)
  expect((await api(setupPage, adminCookie, 'POST', '/labs', { name: 'ELSA Lab Health' })).status()).toBe(201)
  expect((await api(setupPage, adminCookie, 'POST', '/labs', { name: 'ELSA Lab Defence' })).status()).toBe(201)
  expect((await api(setupPage, adminCookie, 'POST', '/labs', { name: 'ELSA Lab Secret' })).status()).toBe(201)

  const agriPng = brandLogoPng([47, 118, 76], [198, 224, 206])
  const healthPng = brandLogoPng([46, 98, 152], [195, 218, 240])
  const collagePng = brandLogoPng([47, 118, 76], [46, 98, 152], 220, 56)

  expect(
    (
      await setupPage.request.post(`${origin}/admin/api/labs/elsa-lab-agrifood/image`, {
        headers: { Origin: origin, Cookie: adminCookie },
        multipart: { file: { name: 'agrifood-logo.png', mimeType: 'image/png', buffer: agriPng } },
      })
    ).status(),
  ).toBe(200)

  expect(
    (
      await setupPage.request.post(`${origin}/admin/api/labs/elsa-lab-health/image`, {
        headers: { Origin: origin, Cookie: adminCookie },
        multipart: { file: { name: 'health-logo.png', mimeType: 'image/png', buffer: healthPng } },
      })
    ).status(),
  ).toBe(200)

  const accounts = JSON.parse(await readFile(path.join(dir, 'accounts.json'), 'utf8')) as { id: string; email: string }[]
  const byEmail = new Map(accounts.map((a) => [a.email, a.id]))

  expect((await api(setupPage, adminCookie, 'PATCH', `/accounts/${byEmail.get(ANNA.email)}`, { labId: 'elsa-lab-agrifood' })).status()).toBe(200)
  expect((await api(setupPage, adminCookie, 'PATCH', `/accounts/${byEmail.get(BRAM.email)}`, { labId: 'elsa-lab-health' })).status()).toBe(200)
  expect((await api(setupPage, adminCookie, 'PATCH', `/accounts/${byEmail.get(CLARA.email)}`, { labId: 'elsa-lab-defence' })).status()).toBe(200)
  expect((await api(setupPage, adminCookie, 'PATCH', `/accounts/${byEmail.get(DORA.email)}`, { labId: 'elsa-lab-secret' })).status()).toBe(200)

  expect(
    (
      await setupPage.request.post(`${origin}/admin/api/trees/joint-food-health/panel-logo/image`, {
        headers: { Origin: origin, Cookie: adminCookie },
        multipart: {
          file: { name: 'joint-collage.png', mimeType: 'image/png', buffer: collagePng },
          alt: 'ELSA Lab Agrifood & ELSA Lab Health Collaboration',
        },
      })
    ).status(),
  ).toBe(201)

  await setupPage.context().close()
})

test.afterAll(async () => {
  await stopServers()
})

test('overview panels show Lab/collaboration logos on top, creator names beside languages, Lab badges, and tag chips on desktop & mobile', async ({
  page,
}) => {
  for (const [width, height] of [
    [1280, 800],
    [390, 844],
    [320, 480],
  ] as const) {
    await page.setViewportSize({ width, height })
    await page.goto(`${origin}/`)
    await page.waitForLoadState('networkidle')
    await page.evaluate(() => document.fonts.ready)

    expect(await tileIds(page)).toEqual(['agrifood-ai-act', 'dutch-health-check', 'german-defence', 'joint-food-health'])

    const agri = page.locator('a.tile[data-tree="agrifood-ai-act"]')
    await expect(agri.locator('.tile-header')).toHaveAttribute('data-panel-logo-source', 'single-lab')
    const agriLogo = agri.locator('img.tile-logo')
    await expect(agriLogo).toBeVisible()
    await expect(agriLogo).toHaveAttribute('src', /^\/labs\/elsa-lab-agrifood\/agrifood-logo-[0-9a-f]{8}\.png$/)
    expect(await agriLogo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)

    const [logoBox, titleBox, langBox, authorBox] = await Promise.all([
      agriLogo.boundingBox(),
      agri.locator('.tile-title').boundingBox(),
      agri.locator('.tile-language').first().boundingBox(),
      agri.locator('.tile-authors').boundingBox(),
    ])
    expect(logoBox!.y + logoBox!.height, `${width}x${height}: logo above title`).toBeLessThan(titleBox!.y)
    expect(authorBox!.width, `${width}x${height}: author visible beside languages`).toBeGreaterThan(0)
    expect(Math.abs(authorBox!.y - langBox!.y), `${width}x${height}: creator right beside languages`).toBeLessThan(28)

    await expect(agri.locator('.tile-authors')).toHaveText('By Anna de Vries')
    await expect(agri.locator('[data-lab-badge]')).toHaveText(['ELSA Lab Agrifood'])
    await expect(agri.locator('[data-tag-chip]')).toHaveCount(4)
    await expect(agri.locator('[data-tag-overflow]')).toHaveText('+1')

    const joint = page.locator('a.tile[data-tree="joint-food-health"]')
    await expect(joint.locator('.tile-header')).toHaveAttribute('data-panel-logo-source', 'custom-collaboration')
    const jointLogo = joint.locator('img.tile-logo')
    await expect(jointLogo).toHaveAttribute('src', /^\/joint-food-health\/panel-logo\/joint-collage-[0-9a-f]{8}\.png$/)
    await expect(jointLogo).toHaveAttribute('alt', 'ELSA Lab Agrifood & ELSA Lab Health Collaboration')
    await expect(joint.locator('.tile-authors')).toHaveText('By Anna de Vries and Bram Jansen')
    await expect(joint.locator('[data-lab-badge]')).toHaveText(['ELSA Lab Agrifood', 'ELSA Lab Health'])

    const defence = page.locator('a.tile[data-tree="german-defence"]')
    await expect(defence.locator('.tile-header')).toHaveAttribute('data-panel-logo-source', 'none')
    await expect(defence.locator('.tile-logo-emblem')).toBeVisible()
    await expect(defence.locator('[data-lab-badge]')).toHaveText(['ELSA Lab Defence'])

    const layout = await page.evaluate(() => {
      const tiles = [...document.querySelectorAll('a.tile')]
      const lefts = new Set(tiles.map((t) => Math.round(t.getBoundingClientRect().left)))
      return {
        columns: lefts.size,
        docOverflowX: document.documentElement.scrollWidth - window.innerWidth,
        docOverflowY: document.documentElement.scrollHeight - window.innerHeight,
      }
    })
    expect(layout.columns, `${width}x${height}: responsive columns`).toBe(width >= 1024 ? 3 : 1)
    expect(layout.docOverflowX, `${width}x${height}: no horizontal scroll`).toBeLessThanOrEqual(1)
    expect(layout.docOverflowY, `${width}x${height}: no vertical doc scroll`).toBeLessThanOrEqual(1)
  }
})

test('multi-facet filtering (Creator, Lab including multi-lab, Language, Tags, Search) composes, syncs URL, and persists across reload', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(`${origin}/`)
  await page.waitForLoadState('networkidle')
  const requests: string[] = []
  page.on('request', (request) => {
    const pathname = new URL(request.url()).pathname
    if (!pathname.startsWith('/_next/static/')) requests.push(request.url())
  })

  // 1. Lab filter matches multi-lab collaboration Tree on ANY participating Lab
  await page.locator('[data-facet-trigger="lab"]').click()
  const labPopover = page.locator('[data-discovery-facet="lab"]')
  await expect(labPopover).toBeVisible()
  await labPopover.locator('label', { hasText: 'ELSA Lab Agrifood' }).click()
  expect(await tileIds(page)).toEqual(['agrifood-ai-act', 'joint-food-health'])
  expect(new URL(page.url()).searchParams.getAll('lab')).toEqual(['elsa-lab-agrifood'])

  await labPopover.locator('label', { hasText: 'ELSA Lab Health' }).click()
  expect(await tileIds(page)).toEqual(['agrifood-ai-act', 'dutch-health-check', 'joint-food-health'])
  expect(new URL(page.url()).searchParams.getAll('lab')).toEqual(['elsa-lab-agrifood', 'elsa-lab-health'])

  await labPopover.locator('label', { hasText: 'ELSA Lab Agrifood' }).click()
  expect(await tileIds(page)).toEqual(['dutch-health-check', 'joint-food-health'])
  await page.keyboard.press('Escape')

  // 2. Compose AND with Creator + Language + Tag + Search
  await page.locator('[data-facet-trigger="creator"]').click()
  await page.locator('[data-discovery-facet="creator"] label', { hasText: 'Anna de Vries' }).click()
  expect(await tileIds(page)).toEqual(['joint-food-health'])
  await page.keyboard.press('Escape')

  await page.locator('[data-facet-trigger="contentLang"]').click()
  await page.locator('[data-discovery-facet="contentLang"] label', { hasText: 'EN' }).click()
  expect(await tileIds(page)).toEqual(['joint-food-health'])
  await page.keyboard.press('Escape')

  await page.locator('[data-facet-trigger="tag"]').click()
  await page.locator('[data-discovery-facet="tag"] label', { hasText: 'Ethics' }).click()
  expect(await tileIds(page)).toEqual(['joint-food-health'])
  await page.keyboard.press('Escape')

  await page.getByRole('searchbox').fill('Bram')
  expect(await tileIds(page)).toEqual(['joint-food-health'])
  await expect(page.getByRole('status')).toHaveText('Showing 1 of 4 decision trees')
  expect(requests).toEqual([])

  // 3. Reload persists every active facet and chip
  const filteredUrl = page.url()
  await page.reload()
  await page.waitForLoadState('networkidle')
  expect(page.url()).toBe(filteredUrl)
  expect(await tileIds(page)).toEqual(['joint-food-health'])
  await expect(page.locator('[data-filter-chip]')).toHaveCount(5)

  // 4. One-click chip removal narrows/broadens immediately
  await page.getByRole('button', { name: 'Remove filter Bram' }).click()
  await expect(page.locator('[data-filter-chip="q"]')).toHaveCount(0)
  await page.getByRole('button', { name: 'Remove filter Ethics' }).click()
  await page.getByRole('button', { name: 'Remove filter EN' }).click()
  await page.getByRole('button', { name: 'Remove filter Anna de Vries' }).click()
  expect(await tileIds(page)).toEqual(['dutch-health-check', 'joint-food-health'])

  // 5. Clear all filters restores full catalog
  await page.locator('[data-active-filters]').getByRole('link', { name: 'Clear all filters' }).click()
  expect(await tileIds(page)).toEqual(['agrifood-ai-act', 'dutch-health-check', 'german-defence', 'joint-food-health'])
  expect(page.url()).toBe(`${origin}/`)

  // 6. Full-text search matches creator names, Lab names, and tags in other languages
  const search = page.getByRole('searchbox')
  await search.fill('Clara Smit')
  expect(await tileIds(page)).toEqual(['german-defence'])
  await search.fill('ELSA Lab Defence')
  expect(await tileIds(page)).toEqual(['german-defence'])
  await search.fill('Naleving')
  expect(await tileIds(page)).toEqual(['agrifood-ai-act'])

  // 7. Empty match state + inline Clear all filters
  await search.fill('nonexistent-xyz')
  await expect(page.locator('a.tile')).toHaveCount(0)
  await expect(page.getByRole('status')).toHaveText('No decision tree matches your search and filters.')
  await page.locator('.overview-empty').getByRole('link', { name: 'Clear all filters' }).click()
  expect(await tileIds(page)).toHaveLength(4)

  expect(await page.context().cookies()).toEqual([])
})

test('contentLang filter stays completely independent from UI chrome ?lang=nl and Clear All preserves ?lang=nl', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(`${origin}/?lang=nl`)
  await page.waitForLoadState('networkidle')

  await expect(page.locator('html')).toHaveAttribute('lang', 'nl')
  await expect(page.locator('#site-title')).toHaveText('ELSA-beslisbomen')

  await page.locator('[data-facet-trigger="contentLang"]').click()
  await page.locator('[data-discovery-facet="contentLang"] label', { hasText: 'EN' }).click()
  await page.keyboard.press('Escape')

  expect(page.url()).toBe(`${origin}/?lang=nl&contentLang=en`)
  expect(await tileIds(page)).toEqual(['agrifood-ai-act', 'joint-food-health'])
  await expect(page.locator('html')).toHaveAttribute('lang', 'nl')
  await expect(page.locator('#site-title')).toHaveText('ELSA-beslisbomen')
  await expect(page.getByRole('status')).toHaveText('2 van 4 beslisbomen getoond')

  await page.reload()
  expect(await tileIds(page)).toEqual(['agrifood-ai-act', 'joint-food-health'])
  await expect(page.locator('#site-title')).toHaveText('ELSA-beslisbomen')

  await page.locator('[data-active-filters]').getByRole('link', { name: 'Alle filters wissen' }).click()
  expect(page.url()).toBe(`${origin}/?lang=nl`)
  expect(await tileIds(page)).toHaveLength(4)
  await expect(page.locator('#site-title')).toHaveText('ELSA-beslisbomen')
})

test('server-side filtering and no-JS form parity hide hidden Trees and leak zero private data', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  try {
    await page.goto(`${origin}/?lang=nl&lab=elsa-lab-health&contentLang=en`)
    expect(await tileIds(page)).toEqual(['joint-food-health'])
    const html = await page.content()
    expect(html).not.toContain('hidden-secret')
    expect(html).not.toContain(DORA.name)
    expect(html).not.toContain('ELSA Lab Secret')

    await page.goto(`${origin}/?lang=nl`)
    await page.locator('details[data-discovery-facet="lab"] > summary').click()
    await page.locator('details[data-discovery-facet="lab"]').getByLabel('ELSA Lab Agrifood').check()
    await page.getByRole('button', { name: 'Filters toepassen' }).click()
    await page.waitForURL(/lab=elsa-lab-agrifood/)
    expect(new URL(page.url()).searchParams.get('lang')).toBe('nl')
    expect(await tileIds(page)).toEqual(['agrifood-ai-act', 'joint-food-health'])
  } finally {
    await context.close()
  }
})

test('facet checkboxes render a visible keyboard focus ring, popover markup stays valid, and discovery bar aligns with the 1440px tile grid', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.goto(`${origin}/`)
  await page.waitForLoadState('networkidle')

  const alignment = await page.evaluate(() => {
    const form = document.querySelector('form.overview-search')!.getBoundingClientRect()
    const tiles = document.querySelector('ul.tiles')!.getBoundingClientRect()
    const searchField = document.querySelector('.overview-search-field')!
    return {
      formLeft: form.left,
      formRight: form.right,
      formWidth: form.width,
      tilesLeft: tiles.left,
      tilesRight: tiles.right,
      tilesWidth: tiles.width,
      searchFieldTag: searchField.tagName,
    }
  })
  expect(alignment.searchFieldTag).toBe('DIV')
  expect(Math.abs(alignment.formLeft - alignment.tilesLeft)).toBeLessThanOrEqual(1)
  expect(Math.abs(alignment.formRight - alignment.tilesRight)).toBeLessThanOrEqual(1)
  expect(Math.round(alignment.formWidth)).toBe(1440)

  const labTrigger = page.locator('[data-facet-trigger="lab"]')
  await labTrigger.focus()
  await page.keyboard.press('Enter')

  const labPopover = page.locator('[data-discovery-facet="lab"]')
  await expect(labPopover).toBeVisible()
  await expect(labPopover.getByRole('group', { name: 'Lab' })).toBeVisible()
  await expect(labPopover.locator('legend button')).toHaveCount(0)

  const firstCheckbox = labPopover.locator('input[type="checkbox"]').first()
  if (!(await firstCheckbox.evaluate((el) => el === document.activeElement))) {
    await page.keyboard.press('Tab')
  }
  await expect(firstCheckbox).toBeFocused()
  await page.keyboard.press('Tab')
  const secondCheckbox = labPopover.locator('input[type="checkbox"]').nth(1)
  await expect(secondCheckbox).toBeFocused()

  const focusStyle = await secondCheckbox.evaluate((input) => {
    const label = input.closest('label')!
    const style = getComputedStyle(label)
    return {
      matchesFocusVisible: input.matches(':focus-visible'),
      outlineStyle: style.outlineStyle,
      outlineWidth: parseFloat(style.outlineWidth),
      outlineColor: style.outlineColor,
    }
  })
  expect(focusStyle.matchesFocusVisible).toBe(true)
  expect(focusStyle.outlineStyle).toBe('solid')
  expect(focusStyle.outlineWidth).toBeGreaterThanOrEqual(2)
  expect(focusStyle.outlineColor).not.toBe('rgba(0, 0, 0, 0)')

  await page.keyboard.press('Space')
  await expect(secondCheckbox).toBeChecked()
  await expect(labPopover.getByRole('group', { name: 'Lab' })).toBeVisible()
})

test('captures desktop and mobile screenshots of the redesigned V2 Overview page with and without active filters', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(`${origin}/`)
  await page.waitForLoadState('networkidle')
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: path.join(SHOTS, 'overview-desktop-1280x800.png') })

  await page.locator('[data-facet-trigger="lab"]').click()
  await page.locator('[data-discovery-facet="lab"] label', { hasText: 'ELSA Lab Agrifood' }).click()
  await page.keyboard.press('Escape')
  await page.locator('[data-facet-trigger="contentLang"]').click()
  await page.locator('[data-discovery-facet="contentLang"] label', { hasText: 'EN' }).click()
  await page.keyboard.press('Escape')
  await page.locator('[data-facet-trigger="tag"]').click()
  await page.locator('[data-discovery-facet="tag"] label', { hasText: 'AI Act' }).click()
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-filter-chip]')).toHaveCount(3)
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.waitForTimeout(300)
  await page.screenshot({ path: path.join(SHOTS, 'overview-desktop-filtered-1280x800.png') })

  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(300)
  await page.screenshot({ path: path.join(SHOTS, 'overview-mobile-filtered-390x844.png') })
})
