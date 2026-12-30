import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type APIResponse, type Browser, type Page } from '@playwright/test'
import { contrast, shortfalls } from '../../src/contrast.ts'
import { DEFAULT_COLOURS } from '../../src/theme.ts'
import type { Colours } from '../../src/tree/types.ts'
import { ADMIN_EMAIL, ADMIN_ENV, ADMIN_PASSWORD, buildDataDir, login } from './admin.ts'
import { BASE_PORT, serveStore, stopServers } from './serve.ts'

const repo = fileURLToPath(new URL('../..', import.meta.url))
const RESULTS = path.join(repo, 'tests', 'browser', '.results')
const SHOTS =
  process.env.ELSA_SHOTS === '1'
    ? path.join(repo, 'docs', 'screenshots', 'issue-292')
    : path.join(RESULTS, 'shots-292')
const PORT = BASE_PORT + 292

const ANNA = { email: 'anna@example.org', name: 'Anna de Vries', password: 'annas first password' }
const BRAM = { email: 'bram@example.org', name: 'Bram Jansen', password: 'brams first password' }

const COLLAB_TREE = 'joint-agrifood-health'
const COMPANION_TREE = 'ethics-data-governance'
const SEED_AGRIFOOD = 'ai-act-applicability-agrifood'

const DARK_LAB_COLOURS: Colours = {
  background: '#111820',
  surface: '#1a232e',
  text: '#f1f5f9',
  'text-muted': '#a6b7cb',
  accent: '#e8b931',
  'accent-secondary': '#19a974',
  danger: '#e5534b',
}

const LOGO_A = path.join(repo, 'trees', 'ai-act-applicability-agrifood', 'theme', 'elsa-lab-logo.png')
const LOGO_B = path.join(repo, 'trees', 'ai-act-example', 'images', 'eu-map.png')
const COLLAGE_IMG = path.join(repo, 'trees', 'ai-act-example', 'images', 'covered.png')
const BG_IMG = path.join(repo, 'trees', 'ai-act-example', 'images', 'eu-map.png')

const AUDIT_VIEWPORTS = [
  [390, 844],
  [1280, 720],
  [1440, 900],
] as const

let origin: string
let annaId = ''
let bramId = ''
let agriLabId = ''
let healthLabId = ''
const auditRows: string[] = []

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  await mkdir(SHOTS, { recursive: true })
  await mkdir(RESULTS, { recursive: true })
  expect(shortfalls(DARK_LAB_COLOURS)).toEqual([])
  const dir = await buildDataDir({
    trees: [
      { folder: path.join(repo, 'trees', SEED_AGRIFOOD), creator: ANNA.email },
      { folder: path.join(repo, 'trees', COMPANION_TREE), creator: BRAM.email },
    ],
    accounts: [ANNA, BRAM],
  })
  origin = await serveStore(dir, PORT, ADMIN_ENV)
})

test.afterAll(async () => {
  await stopServers()
  await writeFile(
    path.join(RESULTS, 'v2-full-journey.md'),
    [
      '| route | viewport | console errors | horiz overflow | focus ring |',
      '|---|---|---|---|---|',
      ...auditRows,
      '',
    ].join('\n'),
  )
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
  viewport = { width: 1280, height: 720 },
): Promise<{ page: Page; cookie: string }> {
  const page = await (await browser.newContext({ viewport })).newPage()
  const { status, cookie } = await login(page, origin, who.email, who.password)
  expect(status).toBe(204)
  return { page, cookie }
}

async function shoot(page: Page, name: string): Promise<void> {
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(300)
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) })
}

function rgbToHex(rgb: string): string {
  const match = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(rgb)
  if (!match) throw new Error(`Expected rgb() color, got "${rgb}"`)
  return (
    '#' +
    [match[1]!, match[2]!, match[3]!]
      .map((channel) => Number(channel).toString(16).padStart(2, '0'))
      .join('')
  )
}

async function auditRoute(page: Page, routePath: string, label: string): Promise<void> {
  const errors: string[] = []
  const onConsole = (msg: { type: () => string; text: () => string }) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`)
  }
  const onPageError = (err: Error) => {
    errors.push(`pageerror: ${err.message}`)
  }
  page.on('console', onConsole)
  page.on('pageerror', onPageError)

  try {
    for (const [width, height] of AUDIT_VIEWPORTS) {
      await page.setViewportSize({ width, height })
      const response = await page.goto(`${origin}${routePath}`)
      expect(response?.status(), `${label} at ${width}x${height}`).toBe(200)
      await page.evaluate(() => document.fonts.ready)
      await expect(page.locator('main')).toBeVisible()

      const overflow = await page.evaluate(() => ({
        docSw: document.documentElement.scrollWidth,
        bodySw: document.body.scrollWidth,
        innerW: window.innerWidth,
      }))
      const hasOverflow =
        overflow.docSw > overflow.innerW + 1 || overflow.bodySw > overflow.innerW + 1
      expect(
        hasOverflow,
        `${label} at ${width}x${height}: horizontal overflow (${overflow.docSw}/${overflow.bodySw} > ${overflow.innerW})`,
      ).toBe(false)

      await page.keyboard.press('Tab')
      const focusRing = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null
        if (!el || el === document.body) return 'none'
        const style = getComputedStyle(el)
        return `${el.tagName.toLowerCase()} outline=${style.outlineStyle}/${style.outlineWidth}`
      })

      auditRows.push(
        `| ${label} (${routePath}) | ${width}x${height} | ${errors.length} | ${overflow.docSw}/${overflow.innerW} | ${focusRing} |`,
      )
    }
    expect(errors, `${label}: console/page errors`).toEqual([])
  } finally {
    page.off('console', onConsole)
    page.off('pageerror', onPageError)
  }
}

test('1. Admin creates 2 Labs with logos and assigns Creator A & Collaborator B via UI', async ({ browser }) => {
  const anonContext = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  const loginPage = await anonContext.newPage()
  await loginPage.goto(`${origin}/admin`)
  await expect(loginPage.locator('.admin-card')).toBeVisible()
  await shoot(loginPage, 'admin-login-desktop-1280x720')
  await anonContext.close()

  const { page, cookie } = await loggedIn(browser, { email: ADMIN_EMAIL, password: ADMIN_PASSWORD })

  await page.goto(`${origin}/admin/labs`)
  const createLabUi = async (name: string, logoPath: string): Promise<string> => {
    const newSheet = page.locator('.admin-toolbar details.account-sheet')
    await newSheet.locator('summary').click()
    await newSheet.getByLabel('Lab name').fill(name)
    await newSheet.locator('input[type="file"]').setInputFiles({
      name: path.basename(logoPath),
      mimeType: 'image/png',
      buffer: await readFile(logoPath),
    })
    await expect(newSheet.locator('img.lab-preview')).toBeVisible()
    await newSheet.getByRole('button', { name: 'Create' }).click()
    const row = page.locator('.lab-row', { hasText: name })
    await expect(row).toBeVisible()
    return (await row.getAttribute('data-lab'))!
  }

  agriLabId = await createLabUi('ELSA Lab Agrifood', LOGO_A)
  healthLabId = await createLabUi('ELSA Lab Healthcare', LOGO_B)
  await shoot(page, 'admin-labs-desktop-1280x720')

  const accountsRes = await api(page, cookie, 'GET', '/accounts')
  expect(accountsRes.status()).toBe(200)
  const accounts = (await accountsRes.json()) as Array<{ id: string; name: string }>
  annaId = accounts.find((a) => a.name === ANNA.name)!.id
  bramId = accounts.find((a) => a.name === BRAM.name)!.id

  await page.goto(`${origin}/admin/accounts`)
  for (const [email, labId] of [
    [ANNA.email, agriLabId],
    [BRAM.email, healthLabId],
  ] as const) {
    const row = page.locator(`.admin-row[data-email="${email}"]`)
    const sheet = row.locator('details.account-sheet', { has: page.locator('summary', { hasText: 'Set lab' }) })
    await sheet.locator('summary').click()
    await sheet.locator('select[name="labId"]').selectOption(labId)
    await sheet.locator('button[type="submit"]').click()
    await expect(page.locator(`.admin-row[data-email="${email}"] .admin-row-lab`)).not.toHaveText('No lab')
  }
  await page.context().close()
})

test('2. Creators build multi-lab graph with collage logo, dark Lab theme + Fourier seed, Starting Page, scrollable text, 6+ relations & cross-tree link', async ({
  browser,
}) => {
  const { page, cookie } = await loggedIn(browser, ANNA, { width: 1280, height: 720 })

  expect(
    (
      await api(page, cookie, 'POST', '/trees', {
        id: COLLAB_TREE,
        languages: ['en', 'nl'],
        title: {
          en: 'Joint Agrifood & Clinical AI Governance',
          nl: 'Gezamenlijk Agrifood & Zorg AI-beheer',
        },
      })
    ).status(),
  ).toBe(201)

  expect(
    (
      await api(page, cookie, 'PATCH', `/trees/${COLLAB_TREE}`, {
        path: 'description.en',
        value: 'Multi-lab knowledge graph combining agrifood and healthcare AI rules.',
      })
    ).status(),
  ).toBe(200)
  expect(
    (
      await api(page, cookie, 'PATCH', `/trees/${COLLAB_TREE}`, {
        path: 'tags',
        value: [
          { en: 'Agrifood', nl: 'Agrifood' },
          { en: 'Healthcare', nl: 'Zorg' },
          { en: 'Cross-Lab', nl: 'Interdisciplinair' },
        ],
      })
    ).status(),
  ).toBe(200)

  expect(
    (
      await api(page, cookie, 'PUT', `/trees/${COLLAB_TREE}/collaborators/${encodeURIComponent(bramId)}`)
    ).status(),
  ).toBe(200)

  const uploadCollage = await page.request.post(`${origin}/admin/api/trees/${COLLAB_TREE}/panel-logo/image`, {
    headers: { Origin: origin, Cookie: cookie },
    multipart: {
      file: {
        name: 'joint-collage.png',
        mimeType: 'image/png',
        buffer: await readFile(COLLAGE_IMG),
      },
      alt: 'ELSA Lab Agrifood & Healthcare Collage',
    },
  })
  expect(uploadCollage.status()).toBe(201)

  const uploadBg = await page.request.post(`${origin}/admin/api/trees/${COLLAB_TREE}/theme`, {
    headers: { Origin: origin, Cookie: cookie },
    multipart: {
      file: {
        name: 'theme-bg.png',
        mimeType: 'image/png',
        buffer: await readFile(BG_IMG),
      },
    },
  })
  expect(uploadBg.status()).toBe(201)
  const { file: bgFile } = (await uploadBg.json()) as { file: string }

  expect(
    (
      await api(page, cookie, 'PATCH', `/trees/${COLLAB_TREE}`, {
        path: 'theme.colours',
        value: DARK_LAB_COLOURS,
      })
    ).status(),
  ).toBe(200)
  expect(
    (
      await api(page, cookie, 'PATCH', `/trees/${COLLAB_TREE}`, {
        path: 'theme.background-image',
        value: { file: bgFile, opacity: '0.08' },
      })
    ).status(),
  ).toBe(200)
  expect(
    (
      await api(page, cookie, 'PATCH', `/trees/${COLLAB_TREE}`, {
        path: 'theme.bubbleShape',
        value: { style: 'organic', seed: 42 },
      })
    ).status(),
  ).toBe(200)

  expect(
    (
      await api(page, cookie, 'PATCH', `/trees/${COLLAB_TREE}`, {
        op: 'enable-start-page',
        title: {
          en: 'Joint Agrifood & Clinical AI Governance',
          nl: 'Gezamenlijk Agrifood & Zorg AI-beheer',
        },
        description: {
          en: 'This collaborative knowledge graph bridges sustainable agrifood systems and clinical nutrition AI governance across participating ELSA Labs.',
          nl: 'Deze gezamenlijke kennisgraaf verbindt duurzame agrifood-systemen en klinische voedings-AI.',
        },
        buttonLabel: {
          en: 'Launch joint assessment',
          nl: 'Start gezamenlijke toets',
        },
      })
    ).status(),
  ).toBe(200)

  const longDescription = Array.from(
    { length: 12 },
    (_, i) =>
      `Paragraph ${i + 1}: Joint ELSA Lab assessment guidance covering cross-sector agrifood robotics, clinical nutrition diagnostics, traceability datasets, and human oversight documentation under Regulation (EU) 2024/1689.`,
  ).join('\n\n')

  expect(
    (
      await api(page, cookie, 'PATCH', `/trees/${COLLAB_TREE}/nodes/start`, {
        path: 'title.en',
        value: 'Which cross-lab AI domain describes your system?',
      })
    ).status(),
  ).toBe(200)
  expect(
    (
      await api(page, cookie, 'PATCH', `/trees/${COLLAB_TREE}/nodes/start`, {
        path: 'description.en',
        value: longDescription,
      })
    ).status(),
  ).toBe(200)

  const localLabels = [
    'Precision crop sensing',
    'Livestock health telemetry',
    'Food safety vision QC',
    'Clinical nutrition scoring',
    'Supply-chain forecasting',
  ]
  for (const label of localLabels) {
    const created = await api(page, cookie, 'POST', `/trees/${COLLAB_TREE}/nodes`, {
      from: { node: 'start', link: 'relation', label: { en: label, nl: label } },
      title: { en: `${label} duties`, nl: `${label} verplichtingen` },
    })
    expect(created.status()).toBe(201)
    const { node } = (await created.json()) as { node: { id: string } }
    expect(
      (
        await api(page, cookie, 'PATCH', `/trees/${COLLAB_TREE}/nodes/${node.id}`, {
          path: 'description.en',
          value: `Assessment obligations for ${label.toLowerCase()}.`,
        })
      ).status(),
    ).toBe(200)
    expect(
      (
        await api(page, cookie, 'PATCH', `/trees/${COLLAB_TREE}/nodes/${node.id}`, {
          op: 'set-terminal',
          label: { en: 'Review required', nl: 'Beoordeling vereist' },
        })
      ).status(),
    ).toBe(200)
  }

  expect(
    (
      await api(page, cookie, 'PATCH', `/trees/${COLLAB_TREE}/nodes/start`, {
        op: 'add-relation',
        target: `${COMPANION_TREE}:start`,
        label: { en: 'Open Ethics & Data Governance', nl: 'Open Ethiek & Databeheer' },
      })
    ).status(),
  ).toBe(200)

  expect(
    (await api(page, cookie, 'PUT', `/trees/${COLLAB_TREE}/published`, { published: true })).status(),
  ).toBe(200)

  await page.goto(`${origin}/admin/trees/${COLLAB_TREE}/start`)
  await expect(page.locator('.bubble--shaped[data-bubble-shape="organic"]')).toBeVisible()
  await page.locator('.panel-sheet > .sheet-open').click()
  const panel = page.locator('.panel-sheet > .sheet-panel')
  await expect(panel).toBeVisible()

  const isolation = await page.evaluate(() => {
    const bodyBg = getComputedStyle(document.body).backgroundColor
    const editorPanel = document.querySelector<HTMLElement>('.panel-sheet > .sheet-panel')!
    const panelBg = getComputedStyle(editorPanel).backgroundColor
    const panelText = getComputedStyle(editorPanel).color
    return { bodyBg, panelBg, panelText }
  })
  expect(rgbToHex(isolation.bodyBg)).toBe(DARK_LAB_COLOURS.background)
  expect(rgbToHex(isolation.panelBg)).toBe(DEFAULT_COLOURS.surface)
  expect(rgbToHex(isolation.panelText)).toBe(DEFAULT_COLOURS.text)

  await shoot(page, 'editor-dark-theme-isolation-1280x720')
  await page.context().close()
})

test('3. Anonymous visitor completes full V2 journey: multi-facet Overview -> Start Page -> Fourier Bubble -> Graph Canvas -> Cross-Tree Popup -> Back', async ({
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

  const overviewRes = await page.goto(`${origin}/`)
  expect(overviewRes?.status()).toBe(200)
  expect(overviewRes?.headers()['set-cookie']).toBeUndefined()
  expect(await context.cookies()).toEqual([])

  const collabTile = page.locator(`[data-tree="${COLLAB_TREE}"]`)
  await expect(collabTile).toBeVisible()
  await expect(collabTile.locator('img.tile-logo')).toHaveAttribute(
    'src',
    new RegExp(`/${COLLAB_TREE}/panel-logo/joint-collage-[a-f0-9]{8}\\.png$`),
  )
  await expect(collabTile.locator(`[data-lab-badge="${agriLabId}"]`)).toBeVisible()
  await expect(collabTile.locator(`[data-lab-badge="${healthLabId}"]`)).toBeVisible()
  await shoot(page, 'overview-desktop-1440x900')

  await page.setViewportSize({ width: 390, height: 844 })
  await shoot(page, 'overview-mobile-390x844')
  await page.setViewportSize({ width: 1440, height: 900 })

  const openFacetAndSelect = async (facetKind: string, optionText: string) => {
    await page.locator(`[data-facet-trigger="${facetKind}"]`).click()
    await page.locator(`[data-discovery-facet="${facetKind}"] label`, { hasText: optionText }).first().click()
    await page.keyboard.press('Escape')
  }

  await openFacetAndSelect('lab', 'ELSA Lab Healthcare')
  await expect(page.locator(`[data-tree="${COLLAB_TREE}"]`)).toBeVisible()
  await expect(page.locator(`[data-tree="${SEED_AGRIFOOD}"]`)).toHaveCount(0)

  await openFacetAndSelect('creator', 'Anna de Vries')
  await openFacetAndSelect('contentLang', 'EN')
  await openFacetAndSelect('tag', 'Cross-Lab')
  await expect(page.locator('[data-tree]')).toHaveCount(1)
  await expect(page.locator(`[data-tree="${COLLAB_TREE}"]`)).toBeVisible()

  await page.locator('[data-active-filters] a').click()
  await expect(page.locator('[data-tree]')).toHaveCount(3)

  await page.goto(`${origin}/${SEED_AGRIFOOD}`)
  await expect(page.locator('main[data-start-page]')).toBeVisible()
  await shoot(page, 'start-page-desktop-1440x900')

  await page.goto(`${origin}/${COLLAB_TREE}`)
  await expect(page.locator('main[data-start-page]')).toBeVisible()
  await expect(page.locator('[data-start-page-cta]')).toContainText('Launch joint assessment')

  await page.locator('header.page-chrome button.share').click()
  const copiedStartUrl = await page.evaluate(() => navigator.clipboard.readText())
  expect(copiedStartUrl).toBe(`${origin}/${COLLAB_TREE}`)

  await page.locator('[data-start-page-cta]').click()
  await expect(page).toHaveURL(`${origin}/${COLLAB_TREE}/start`)
  await page.setViewportSize({ width: 1280, height: 720 })

  await expect(page.locator('.bubble--shaped[data-bubble-shape="organic"]')).toBeVisible()
  await expect(page.locator('[data-unbounded-relations="true"] .answer')).toHaveCount(6)

  const scrollMetrics = await page.evaluate(() => {
    const box = document.querySelector<HTMLElement>('[data-description-box]')!
    box.scrollTop = box.scrollHeight
    const scrolled = box.scrollTop
    box.scrollTop = 0
    return { sh: box.scrollHeight, ch: box.clientHeight, scrolled }
  })
  expect(scrollMetrics.sh).toBeGreaterThan(scrollMetrics.ch)
  expect(scrollMetrics.scrolled).toBeGreaterThan(0)

  const darkContrast = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement)
    return {
      text: root.getPropertyValue('--elsa-text').trim(),
      muted: root.getPropertyValue('--elsa-text-muted').trim(),
      surface: root.getPropertyValue('--elsa-surface').trim(),
      accentSecondary: root.getPropertyValue('--elsa-accent-secondary').trim(),
      onAccentSecondary: root.getPropertyValue('--elsa-on-accent-secondary').trim(),
    }
  })
  expect(contrast(darkContrast.text, darkContrast.surface)).toBeGreaterThanOrEqual(4.5)
  expect(contrast(darkContrast.muted, darkContrast.surface)).toBeGreaterThanOrEqual(4.5)
  expect(contrast(darkContrast.onAccentSecondary, darkContrast.accentSecondary)).toBeGreaterThanOrEqual(3)

  await page.locator('header.page-chrome button.share').click()
  const copiedNodeUrl = await page.evaluate(() => navigator.clipboard.readText())
  expect(copiedNodeUrl).toBe(`${origin}/${COLLAB_TREE}/start`)

  await shoot(page, 'fourier-bubble-dark-desktop-1280x720')

  await page.locator('[data-view-option="graph"]').click()
  await expect(page).toHaveURL(`${origin}/${COLLAB_TREE}/start?view=graph`)
  await expect(page.locator('[data-graph-node="start"]')).toBeVisible()
  const portal = page.locator(`[data-graph-portal="${COMPANION_TREE}:start"]`)
  await expect(portal).toBeVisible()
  await shoot(page, 'graph-canvas-desktop-1280x720')

  await portal.click()
  const dialog = page.locator('[data-cross-tree-dialog]')
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('You will move to a different decision tree')
  await shoot(page, 'cross-tree-popup-desktop-1280x720')

  await dialog.locator('[data-cross-tree-continue]').click()
  await expect(page).toHaveURL(new RegExp(`/${COMPANION_TREE}/start\\?trail=${COLLAB_TREE}%3Astart`))
  await expect(page.locator('.bubble')).toBeVisible()

  await page.locator('.up-arrow').click()
  await expect(page).toHaveURL(`${origin}/${COLLAB_TREE}/start`)
  await expect(page.locator('.bubble--shaped[data-bubble-shape="organic"]')).toBeVisible()

  expect(externalRequests).toEqual([])
  expect(await context.cookies()).toEqual([])
  await context.close()
})

test('4. Cross-route responsive (390px + 1280px + 1440px), keyboard focus, console error, and reduced-motion audit', async ({
  browser,
}) => {
  const publicContext = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  const publicPage = await publicContext.newPage()

  await auditRoute(publicPage, '/', 'Public Overview')
  await auditRoute(publicPage, `/${SEED_AGRIFOOD}`, 'Starting Page (Light Theme)')
  await auditRoute(publicPage, `/${COLLAB_TREE}/start`, 'Fourier Bubble View (Dark Theme)')
  await auditRoute(publicPage, `/${SEED_AGRIFOOD}/start?view=graph`, 'Graph Canvas View')
  await auditRoute(publicPage, '/admin', 'Admin Login Page')

  await publicPage.emulateMedia({ reducedMotion: 'reduce' })
  await publicPage.setViewportSize({ width: 1280, height: 720 })
  await publicPage.goto(`${origin}/${SEED_AGRIFOOD}`)
  const reducedDuration = await publicPage.evaluate(() => {
    const cta = document.querySelector<HTMLElement>('[data-start-page-cta]')!
    return parseFloat(getComputedStyle(cta).transitionDuration)
  })
  expect(reducedDuration).toBeLessThanOrEqual(0.001)
  await publicContext.close()

  const admin = await loggedIn(browser, { email: ADMIN_EMAIL, password: ADMIN_PASSWORD })
  await auditRoute(admin.page, '/admin', 'Admin Overview')
  await auditRoute(admin.page, '/admin/labs', 'Admin Labs')
  await auditRoute(admin.page, '/admin/accounts', 'Admin Accounts')
  await auditRoute(admin.page, '/admin/account', 'Admin Account Settings')
  await auditRoute(admin.page, '/admin/new', 'Admin New Tree')
  await auditRoute(admin.page, `/admin/trees/${COLLAB_TREE}/start`, 'Tree Editor')
  await admin.page.context().close()
})
