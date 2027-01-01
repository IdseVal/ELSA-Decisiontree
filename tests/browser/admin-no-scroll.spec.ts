/**
 * The no-scroll rule over the admin area's pages (docs/specs/application.md 10.6, 35.4;
 * ADR-133-editor-testing): 10.6's exact test at its ten viewports, in both chrome languages,
 * on the pages #135 builds -- the login page, the 403 page, the account page, and the
 * accounts page with more accounts than its box shows, plain and with each of its Sheets
 * open. The accounts list is a `[data-scroll-box]`, the exemption 10.6 names for it; the
 * document never scrolls. **[#137]** And the creators' overview with sixteen tiles and the
 * + tile, and the new-Tree form with three languages, whose boxes are two more carriers.
 * **[#138]** And the editor on `hidden-draft`'s full Node in `en` and `nl` (28.6, 35.4):
 * plain, with the Overlay of the first Options open -- **[#177]** and with its `deleteSideBubble`
 * asking -- with the description in its source state, with a Source's Sheet open, and with
 * the session Sheet. **[#140]** And the enlarged
 * view as the Image's editor, and the attach Sheet. **[#174]** And each of their information
 * hints open, and the strip's `+` with its label shown, beside no strip and beside a full one.
 * **[#176]** And the settings panel and the to-do bubble, opened from the two controls that
 * float at the top right, at every viewport the floor's included; and the to-do bubble with a
 * list longer than the window. **[#177]** And a side bubble at every maximum opened by its
 * address at every viewport: plain, with its delete asking, and below the guarantee with its
 * Sources' Sheet open. **[#178]** And the step's buttons beside the up arrow, in place of the
 * step menu and the link menus, plain and with the red cross's question asked. **[#203]** And the
 * editor's bar with the arrow at its left, beside the example Tree's logo, a wide logo in a Tree of
 * three languages and an 80-character title; and the bar alone at four widths 10.6 does not list;
 * and beside no logo in a Tree of four languages, before and after a first save. **[#204]** And
 * the bar at `/admin` alone, with "Website" at its right end (`bar.ts`), on the login page and on
 * the administrator's creators' overview, at every viewport of 10.6 and at five sizes either side of
 * 480, 600 and 768 wide. **[#249]** And at 659 and 660 wide, either side of the creators' overview's
 * cut; and the bar of `/admin/accounts` alone, with the account controls as pills, at the same
 * viewports and at 489 and 497 wide, where `dev`'s wrapped its title before #249. **[#253]** That bar
 * is measured on `/admin/new`, the administrator's, whose cut at 600 `BAR_SIZES` already straddles;
 * and the bars of `/admin/account`, a creator's and the administrator's, and of `/admin/accounts`,
 * with the arrow back to the creators' overview first, at the same sizes and at 619 and 620 wide,
 * either side of their cut. **[#206]** And the preview of a hidden Tree on `hidden-draft`'s full
 * Node, plain and with each of its first two Overlays open, and on 40.7's unfinished draft; and the
 * editor of a hidden Tree with the preview button, on its step that ends (40.9). **[#212]** And at
 * and below the floor, on the editor of a hidden Tree and its preview, the notice's text lines clear
 * of every control under the bar (10.4). **[#222]** And the editor's Answer row of 41.7: three next
 * steps and `+` at every viewport, with the `+` Sheet open, the empty step's `+` Sheet among the
 * structure's, and the editor's notice either side of 41.4's width and of its height (41.7 item 8).
 * **[#233]** And a row of five buttons both ways -- five next steps, and four and the `+` -- at every
 * viewport of 10.6, with the `+` Sheet open, and the editor's notice for it one pixel either side of
 * each width and height of 42.4's two boxes; the empty step's `+` Sheet with its switch on too.
 * **[#234]** And the editor mid-slide, its `+` Sheet closed by the slide, halfway and held at the
 * target, at every viewport of 10.6 where the tree view stands (42.8). **[#251]** And the settings
 * panel opened as `anna`, the creator of `hidden-draft` (35.3), plain and with the creator's
 * `deleteTree` asking, at every viewport of 10.6 (33.5). **[#265]** And the editor on
 * `tests/fixtures/long-full-node/`'s full Node and the side bubble of `long-overlay/` as drafts, at
 * 600 characters and 8 lines, in every state above (43.9, 28.6); wherever a description's box
 * scrolls, the field is measured blurred and focused, and each scrolled to its end.
 *
 * The measurement is 10.6's, written out here rather than imported: `no-scroll.spec.ts` is
 * a public spec this round does not edit (35.6), and a spec file cannot be imported without
 * running its tests. Every row goes to `tests/browser/.results/admin-no-scroll.md`.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test'
import { ADMIN_EMAIL, ADMIN_ENV, ADMIN_PASSWORD, buildDataDir, login } from './admin.ts'
import { BAR_SIZES, barRow, expectBarFits, measureBar } from './bar.ts'
import { BASE_PORT, serveStore, stopServers } from './serve.ts'

const repo = fileURLToPath(new URL('../..', import.meta.url))
const RESULTS = path.join(repo, 'tests', 'browser', '.results')
const PORT = BASE_PORT + 85

/** The viewports of 10.6, in its order. */
const VIEWPORTS = [
  [1280, 640],
  [1366, 768],
  [1920, 1080],
  [2560, 1440],
  [1280, 800],
  [1024, 768],
  [768, 1024],
  [390, 844],
  [360, 640],
  [320, 480],
] as const

const LANGUAGES = ['en', 'nl'] as const

/**
 * The Trees of 35.3: **[#137]** the example and `tree-01` to `tree-14`, published, for the
 * overview's box; **[#138]** and `hidden-draft`, the full Node's Tree the editor's rows open,
 * a sixteenth tile with the `hidden` mark on the creators' overview.
 */
const TREES = [
  { folder: path.join(repo, 'trees', 'ai-act-example') },
  ...Array.from({ length: 14 }, (_ignored, index) => ({
    folder: path.join(repo, 'tests', 'fixtures', 'single-language'),
    id: `tree-${String(index + 1).padStart(2, '0')}`,
  })),
  { folder: path.join(repo, 'tests', 'fixtures', 'full-node'), id: 'hidden-draft', hidden: true },
]

/**
 * **[#196]** Cees signs in with the longest address 38.1 allows, 254 characters, so the account
 * page's address line and the accounts page's column and `setEmail` Sheet hold it (38.10).
 */
const CEES = { email: `${'c'.repeat(242)}@example.org`, name: 'Cees', password: 'cees first password' }

/** **[#251]** The creator of 35.3, on the second store's `hidden-draft`: the first's Trees are the administrator's. */
const ANNA = { email: 'anna@example.org', name: 'Anna', password: 'annas first password' }

/** Twenty accounts with the longest name 20.1 allows among them: more rows than the box holds. */
const ACCOUNTS = [
  CEES,
  ...Array.from({ length: 19 }, (_ignored, index) => ({
    email: `creator-${index + 1}@example.org`,
    name: index === 0 ? 'W'.repeat(80) : `Creator number ${index + 1}`,
    password: 'a creators password',
  })),
]

interface Measured {
  doc: { sh: number; sw: number }
  inner: { h: number; w: number }
  overflowing: string[]
}

const rows: string[] = []
let origin: string
/**
 * **[#177]** A store of its own for the side bubble at every maximum, so the overview's tiles above
 * stay what they are; **[#203]** and for the Trees with a wide logo, with an 80-character title and
 * in four languages with no logo, for the same reason.
 */
let overlayOrigin: string

test.beforeAll(async () => {
  origin = await serveStore(await buildDataDir({ trees: TREES, accounts: ACCOUNTS }), PORT, ADMIN_ENV)
  const overlay = [
    { folder: path.join(repo, 'tests', 'fixtures', 'overlay'), hidden: true },
    { folder: path.join(repo, 'tests', 'fixtures', 'wide-logo'), hidden: true },
    { folder: path.join(repo, 'tests', 'fixtures', 'long-title'), hidden: true },
    { folder: path.join(repo, 'tests', 'fixtures', 'four-languages'), hidden: true },
    // **[#206]** 40.7's unfinished draft, made in its own test from the full Node.
    { folder: path.join(repo, 'tests', 'fixtures', 'full-node'), id: 'unfinished', hidden: true },
    // **[#222]** The full Node with three next steps, which the editor gives a `+` beside them (41.7 item 2).
    { folder: path.join(repo, 'tests', 'fixtures', 'three-next-steps'), hidden: true },
    // **[#233]** The full Node with five next steps, labelled at 19 characters: a row of five with no `+` (42.4).
    { folder: path.join(repo, 'tests', 'fixtures', 'five-next-steps'), hidden: true },
    // **[#251]** 35.3's `hidden-draft` with its creator, whose settings panel holds `deleteTree` (33.5).
    { folder: path.join(repo, 'tests', 'fixtures', 'full-node'), id: 'hidden-draft', hidden: true, creator: ANNA.email },
    // **[#265]** The full Node and the side bubble at every maximum with descriptions of 600 characters (43.9).
    { folder: path.join(repo, 'tests', 'fixtures', 'long-full-node'), id: 'long-draft', hidden: true },
    { folder: path.join(repo, 'tests', 'fixtures', 'long-overlay'), hidden: true },
  ]
  overlayOrigin = await serveStore(await buildDataDir({ trees: overlay, accounts: [ANNA] }), PORT + 1, ADMIN_ENV)
})

test.afterAll(async () => {
  await stopServers()
  await mkdir(RESULTS, { recursive: true })
  await writeFile(
    path.join(RESULTS, 'admin-no-scroll.md'),
    ['| page | lang | viewport | Sheet open | document h/inner h | document w/inner w | overflowing elements |', '|---|---|---|---|---|---|---|', ...rows, ''].join('\n'),
  )
})

/** 10.6's numbers on the laid-out page, once its fonts have settled; **[#203]** the walk over the elements `scope` selects. */
async function measure(page: Page, scope = '*'): Promise<Measured> {
  await page.evaluate(() => document.fonts.ready)
  return page.evaluate((scope) => {
    const name = (el: Element): string => `${el.tagName.toLowerCase()}${[...el.classList].map((c) => `.${c}`).join('')}`
    const overflowing: string[] = []
    for (const el of document.querySelectorAll(scope)) {
      // The exemption of 10.6, and a clamp: the caller's name cut with an ellipsis in the
      // chrome bar, which `data-clamp` marks as the overview's tile titles are marked (26.1).
      // **[#138]** And the Carousel strip, 10.6's first exemption, which the editor's Bubble carries.
      if (el.matches('[data-scroll-box], [data-clamp], [data-carousel-strip]')) continue
      // **[#264]** The description's box scrolls down inside itself (43.3): its width is walked,
      // its height is not, and it must end inside the text area that holds it.
      if (el.matches('[data-description-box]')) {
        if (el.scrollWidth > el.clientWidth + 1) overflowing.push(`${name(el)} holds ${el.scrollWidth}x${el.scrollHeight} in ${el.clientWidth}x${el.clientHeight}`)
        const area = el.closest('.bubble-text, .overlay-interior')
        const bottom = el.getBoundingClientRect().bottom
        const areaBottom = area?.getBoundingClientRect().bottom ?? -Infinity
        if (el.getClientRects().length > 0 && bottom > areaBottom + 1) overflowing.push(`${name(el)} ends at ${bottom}, below its text area's ${areaBottom}`)
        continue
      }
      if (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1) {
        overflowing.push(`${name(el)} holds ${el.scrollWidth}x${el.scrollHeight} in ${el.clientWidth}x${el.clientHeight}`)
      }
    }
    const d = document.documentElement
    const b = document.body
    return {
      doc: { sh: Math.max(d.scrollHeight, b.scrollHeight), sw: Math.max(d.scrollWidth, b.scrollWidth) },
      inner: { h: window.innerHeight, w: window.innerWidth },
      overflowing,
    }
  }, scope)
}

function record(m: Measured, what: string, lang: string, viewport: string, sheet: string): void {
  rows.push(`| ${what} | ${lang} | ${viewport} | ${sheet || '-'} | ${m.doc.sh}/${m.inner.h} | ${m.doc.sw}/${m.inner.w} | ${m.overflowing.join('; ') || 'none'} |`)
  const where = `${what} (${lang}) at ${viewport}${sheet ? ` with ${sheet} open` : ''}`
  expect(m.doc.sh, `${where}: taller than the window`).toBeLessThanOrEqual(m.inner.h + 1)
  expect(m.doc.sw, `${where}: wider than the window`).toBeLessThanOrEqual(m.inner.w + 1)
  expect(m.overflowing, `${where}: elements whose content is larger than themselves`).toEqual([])
}

/** Measures `address` at every viewport, plain and with each Sheet it offers open in turn. */
async function everywhere(page: Page, address: string, what: string, lang: string, status: number): Promise<void> {
  for (const [width, height] of VIEWPORTS) {
    const viewport = `${width}x${height}`
    await page.setViewportSize({ width, height })
    expect((await page.goto(`${origin}${address}${lang === 'en' ? '' : `${address.includes('?') ? '&' : '?'}lang=${lang}`}`))?.status()).toBe(status)
    await expect(page.locator('main')).toBeVisible()
    record(await measure(page), what, lang, viewport, '')

    const sheets = page.locator('details.sheet')
    for (let i = 0; i < (await sheets.count()); i += 1) {
      const sheet = sheets.nth(i)
      const control = sheet.locator('.sheet-open')
      // A row's Sheet below the box's fold is not on screen, and a creator scrolls the box to it.
      if (!(await control.isVisible()) || i > 2) continue
      await control.click()
      await expect(sheet.locator('.sheet-panel')).toBeVisible()
      record(await measure(page), what, lang, viewport, (await control.textContent())!)
      await page.keyboard.press('Escape')
      await expect(sheet.locator('.sheet-panel')).toBeHidden()
    }
  }
}

async function loggedIn(browser: Browser, name: string, password: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage()
  expect((await login(page, origin, name, password)).status).toBe(204)
  return page
}

for (const lang of LANGUAGES) {
  test(`the login page, ${lang}, never scrolls at any viewport of 10.6`, async ({ page }) => {
    await everywhere(page, '/admin', 'login page', lang, 200)
  })

  test(`the 403 page, ${lang}, never scrolls at any viewport of 10.6`, async ({ browser }) => {
    await everywhere(await loggedIn(browser, CEES.email, CEES.password), '/admin/accounts', '403 page', lang, 403)
  })

  test(`the account page, ${lang}, never scrolls at any viewport of 10.6`, async ({ browser }) => {
    await everywhere(await loggedIn(browser, CEES.email, CEES.password), '/admin/account', 'account page', lang, 200)
  })

  test(`the accounts page with twenty-one accounts, ${lang}, never scrolls at any viewport of 10.6`, async ({ browser }) => {
    test.slow()
    await everywhere(await loggedIn(browser, ADMIN_EMAIL, ADMIN_PASSWORD), '/admin/accounts', 'accounts page', lang, 200)
  })

  test(`the creators' overview with sixteen tiles and the + tile, ${lang}, never scrolls at any viewport of 10.6`, async ({ browser }) => {
    test.slow()
    const page = await loggedIn(browser, ADMIN_EMAIL, ADMIN_PASSWORD)
    await everywhere(page, '/admin', "creators' overview", lang, 200)
    await expect(page.locator('.tile')).toHaveCount(TREES.length + 1)
  })

  // **[#204]** The administrator's overview carries the most controls: `account`, `accounts`, `logout`, `website`.
  for (const session of [false, true]) {
    const what = session ? "creators' overview, the administrator" : 'login page'
    // **[#249]** And either side of 660, where the creators' overview gives up its title for the pills' room.
    test(`the bar at /admin with "Website", the ${what}, ${lang}, fits at every viewport of 10.6 and at seven more`, async ({ browser, page: anonymous }) => {
      const page = session ? await loggedIn(browser, ADMIN_EMAIL, ADMIN_PASSWORD) : anonymous
      for (const [width, height] of [...VIEWPORTS, ...BAR_SIZES, [659, 800], [660, 800]] as const) {
        const viewport = `${width}x${height}`
        await page.setViewportSize({ width, height })
        expect((await page.goto(`${origin}/admin${lang === 'en' ? '' : `?lang=${lang}`}`))?.status()).toBe(200)
        await expect(page.locator('header.page-chrome').getByRole('link', { name: 'Website', exact: true })).toBeVisible()
        const m = await measureBar(page)
        rows.push(barRow(`bar at /admin, ${what}`, lang, viewport, m))
        expectBarFits(m, `the bar of the ${what} (${lang}) at ${viewport}`)
      }
    })
  }

  // **[#249]** The bar with the pills and no arrow, `/admin/new` as the administrator (`account`, `accounts`, `logout`):
  // on `dev` before #249 its title took two lines from 480 to 489 wide in English and to 497 in Dutch; its cut at 600
  // is `BAR_SIZES`' 599 and 600. **[#253]** The account pages, with the arrow first: `/admin/account`, the creator's,
  // without `accounts`, and the administrator's, and `/admin/accounts`, at the same sizes and either side of their cut at 620.
  const cut620 = [[619, 800], [620, 800]] as const
  for (const [address, who, email, password, more] of [
    ['/admin/new', 'the administrator', ADMIN_EMAIL, ADMIN_PASSWORD, []],
    ['/admin/account', 'a creator', CEES.email, CEES.password, cut620],
    ['/admin/account', 'the administrator', ADMIN_EMAIL, ADMIN_PASSWORD, cut620],
    ['/admin/accounts', 'the administrator', ADMIN_EMAIL, ADMIN_PASSWORD, cut620],
  ] as const) {
    const sizes = [...BAR_SIZES, [489, 800], [497, 800], ...more] as const
    test(`the bar of ${address}, ${who}, ${lang}, fits at every viewport of 10.6 and at ${sizes.length} more`, async ({ browser }) => {
      const page = await loggedIn(browser, email, password)
      for (const [width, height] of [...VIEWPORTS, ...sizes]) {
        const viewport = `${width}x${height}`
        await page.setViewportSize({ width, height })
        expect((await page.goto(`${origin}${address}${lang === 'en' ? '' : `?lang=${lang}`}`))?.status()).toBe(200)
        await expect(page.locator('header.page-chrome .admin-nav')).toBeVisible()
        await expect(page.locator('header.page-chrome .back-to-overview')).toHaveCount(0)
        await expect(page.locator('main [data-page-back]')).toBeVisible()
        const m = await measureBar(page)
        rows.push(barRow(`bar of ${address}, ${who}`, lang, viewport, m))
        expectBarFits(m, `the bar of ${address}, ${who} (${lang}) at ${viewport}`)
      }
    })
  }

  test(`the new-Tree form with three languages, ${lang}, never scrolls at any viewport of 10.6`, async ({ browser }) => {
    test.slow()
    const page = await loggedIn(browser, CEES.email, CEES.password)
    for (const [width, height] of VIEWPORTS) {
      await page.setViewportSize({ width, height })
      await page.goto(`${origin}/admin/new${lang === 'en' ? '' : `?lang=${lang}`}`)
      // The page's language is the one tag; the other chrome language and a third make three.
      await page.locator('.new-tree-add button', { hasText: /^(en|nl)$/ }).click()
      await page.locator('.new-tree-add input').fill('pt-br')
      await page.locator('.new-tree-add input').press('Enter')
      await expect(page.locator('.new-tree-tag')).toHaveCount(3)
      record(await measure(page), 'new-Tree form, three languages', lang, `${width}x${height}`, '')
    }
  })
}

/**
 * **[#265]** The description's field in `description`, a box that scrolls in both its states
 * (43.9), measured where its text is longer than the box: blurred and scrolled to its end, then
 * focused, then focused and scrolled to its end; and left blurred, at its top.
 */
async function descriptionScrolled(page: Page, description: Locator, what: string, lang: string, viewport: string): Promise<void> {
  const box = description.locator('[data-description-box]')
  const scrolls = (): Promise<boolean> => box.evaluate((element) => element.scrollHeight > element.clientHeight + 1)
  const toEnd = (): Promise<void> => box.evaluate((element) => element.scrollTo(0, element.scrollHeight))
  if (!(await scrolls())) return
  await toEnd()
  record(await measure(page), what, lang, viewport, 'description scrolled to its end')
  await description.locator('.editor-rendered').click({ position: { x: 2, y: 2 } })
  await expect(description.locator('textarea')).toBeFocused()
  record(await measure(page), what, lang, viewport, 'description source, at its top')
  await toEnd()
  record(await measure(page), what, lang, viewport, 'description source scrolled to its end')
  await description.locator('textarea').blur()
  await expect(description.locator('.editor-rendered')).toBeVisible()
}

/**
 * The editor's page at every viewport, in every state 28.6 names for this issue (35.4); **[#233]**
 * the full Node of `hidden-draft` unless `at` names another Tree's on another store, at `viewports`.
 * **[#265]** Its rows say `at.what` where it is not `editor`.
 */
async function editorEverywhere(
  page: Page,
  lang: string,
  at: { base: string; tree: string; what?: string } = { base: origin, tree: 'hidden-draft' },
  viewports: readonly (readonly [number, number])[] = VIEWPORTS,
): Promise<void> {
  const address = `/admin/trees/${at.tree}/full${lang === 'en' ? '' : '?lang=nl'}`
  const what = at.what ?? 'editor'
  for (const [width, height] of viewports) {
    const viewport = `${width}x${height}`
    await page.setViewportSize({ width, height })
    expect((await page.goto(`${at.base}${address}`))?.status()).toBe(200)
    await expect(page.locator('main')).toBeVisible()
    record(await measure(page), what, lang, viewport, '')

    // **[#142]** The top panel (33.2), and **[#176]** the to-do bubble (33.3), from the controls
    // that float at the top right at every size, the floor's included: each body a scroll box.
    await floatingSheets(page, what, lang, viewport)

    // The description in its source state, with the pill on the rim (28.3, 28.5).
    const description = page.locator('[data-field="full description.en"], [data-field="full description.nl"]').filter({ visible: true })
    // At the floor the notice stands in for the view (10.4): no field and no Sheet to open.
    if ((await description.count()) === 0) continue
    await descriptionScrolled(page, description, what, lang, viewport)
    await description.click()
    await expect(description.locator('textarea')).toBeFocused()
    record(await measure(page), what, lang, viewport, 'description source')
    await page.keyboard.press('Escape')
    await description.locator('textarea').blur()

    // A Source's Sheet, where its line is on screen; below the guarantee the block is a Sheet itself.
    const source = page.locator('.source-sheet').filter({ visible: true }).first().locator('.sheet-open')
    if (await source.isVisible()) {
      await source.click()
      await expect(page.locator('.source-editor').filter({ visible: true })).toBeVisible()
      record(await measure(page), what, lang, viewport, 'source Sheet')
      await page.keyboard.press('Escape')
    }

    // The Overlays of the first Options, as the public no-scroll test opens them.
    const sheets = page.locator('details.overlay')
    for (let i = 0; i < Math.min(await sheets.count(), 2); i += 1) {
      // The Overlay's own control, not the `+ addSource` or `...` Sheets' inside its Interior.
      const control = sheets.nth(i).locator(':scope > .sheet-open')
      if (!(await control.isVisible())) continue
      // On the picture: the title beside it is a field now, and a click on it edits.
      await control.locator('.option-image').click()
      await expect(sheets.nth(i).locator(':scope > .sheet-panel')).toBeVisible()
      record(await measure(page), what, lang, viewport, `Overlay ${i + 1}`)
      // **[#177]** Its delete asks in place, at the panel's foot (30.7); the answer is never given here.
      const remove = sheets.nth(i).locator('.side-delete')
      await remove.locator('.side-delete-button').click()
      await expect(remove.locator('.structure-confirm')).toBeVisible()
      record(await measure(page), what, lang, viewport, `Overlay ${i + 1}, delete asked`)
      await page.keyboard.press('Escape')
      await expect(sheets.nth(i).locator(':scope > .sheet-panel')).toBeHidden()
    }
  }
}

/**
 * **[#176]** The two floating controls' Sheets on the editor page shown (33.2, 33.3), each opened
 * from its control, measured once the re-read its opening makes has been answered, and closed.
 */
async function floatingSheets(page: Page, what: string, lang: string, viewport: string): Promise<void> {
  for (const [name, rereads, sheetName] of [
    ['panel-sheet', ['/admin/api/trees/', '/admin/api/accounts'], 'top panel'],
    ['todo-sheet', ['/admin/api/trees/'], 'to-do bubble'],
  ] as const) {
    const sheet = page.locator(`.${name}`)
    const answered = rereads.map((reread) => page.waitForResponse((response) => new URL(response.url()).pathname.startsWith(reread)))
    await sheet.locator(':scope > .sheet-open').click()
    await expect(sheet.locator(':scope > .sheet-panel')).toBeVisible()
    await Promise.all(answered)
    record(await measure(page), what, lang, viewport, sheetName)
    await page.keyboard.press('Escape')
    await expect(sheet.locator(':scope > .sheet-panel')).toBeHidden()
  }
}

for (const lang of LANGUAGES) {
  test(`the editor on the full Node, ${lang}, never scrolls at any viewport of 10.6, in every state (28.6)`, async ({ browser }) => {
    test.slow()
    await editorEverywhere(await loggedIn(browser, ADMIN_EMAIL, ADMIN_PASSWORD), lang)
  })

  test(`**[#265]** the editor on the full Node with a description of 600 characters, ${lang}, never scrolls at any viewport of 10.6, in every state, its field blurred, focused and scrolled to its end (43.9, 28.6)`, async ({ browser }) => {
    test.slow()
    const page = await (await browser.newContext()).newPage()
    expect((await login(page, overlayOrigin, ADMIN_EMAIL, ADMIN_PASSWORD)).status).toBe(204)
    await editorEverywhere(page, lang, { base: overlayOrigin, tree: 'long-draft', what: 'editor, 600 characters' })
  })

  // **[#233]** Where the full Node's four next steps and the `+` take 42.4's notice -- of 10.6's
  // viewports, 360 x 640 -- the same Node with three next steps, a row of four, has every state measured.
  test(`**[#233]** the editor on the full Node with three next steps, ${lang}, never scrolls in every state where the full Node of four shows the notice for five (28.6, 42.4)`, async ({ browser }) => {
    const page = await (await browser.newContext()).newPage()
    expect((await login(page, overlayOrigin, ADMIN_EMAIL, ADMIN_PASSWORD)).status).toBe(204)
    const notice = VIEWPORTS.filter(([width, height]) => width > 320 && height > 480 && editorFiveNotice(width, height) !== null)
    expect(notice).toEqual([[360, 640]])
    await editorEverywhere(page, lang, { base: overlayOrigin, tree: 'three-next-steps' }, notice)
  })

  // **[#251]** The creator's panel holds `deleteTree` in "This Tree", and its question takes more of
  // the panel than the button (33.5). The answer is never given.
  test(`**[#251]** the settings panel as the creator of a hidden Tree, plain and with deleteTree asking, ${lang}, never scrolls at any viewport of 10.6 (33.5)`, async ({ browser }) => {
    test.slow()
    const page = await (await browser.newContext()).newPage()
    expect((await login(page, overlayOrigin, ANNA.email, ANNA.password)).status).toBe(204)
    for (const [width, height] of VIEWPORTS) {
      const viewport = `${width}x${height}`
      await page.setViewportSize({ width, height })
      expect((await page.goto(`${overlayOrigin}/admin/trees/hidden-draft/full${lang === 'en' ? '' : '?lang=nl'}`))?.status()).toBe(200)
      const sheet = page.locator('.panel-sheet')
      const answered = page.waitForResponse((response) => new URL(response.url()).pathname === '/admin/api/accounts')
      await sheet.locator(':scope > .sheet-open').click()
      await expect(sheet.locator(':scope > .sheet-panel')).toBeVisible()
      await answered
      record(await measure(page), 'editor, as the creator', lang, viewport, 'top panel')
      const section = sheet.locator('.panel-section[aria-labelledby="panel-tree"]')
      await section.locator('.admin-submit--danger').click()
      await expect(section.locator('.panel-ask')).toBeVisible()
      record(await measure(page), 'editor, as the creator', lang, viewport, 'top panel, deleteTree asked')
      await page.keyboard.press('Escape')
      await expect(sheet.locator(':scope > .sheet-panel')).toBeHidden()
    }
  })
}

/**
 * **[#203]** The editor's bar with the arrow at its left (24.3), beside the marks `hidden-draft`'s
 * short title does not try: the example Tree's logo; a logo at its cap in a Tree of three
 * languages, whose third pill leaves it the least room (`tests/fixtures/wide-logo/`); and an
 * 80-character title as text, cut to the bar's two lines (#200). Plain, at every viewport of 10.6.
 * Then at four widths 10.6 does not list, from 480 up, the bar alone: below 578 (en) and 641 (nl)
 * the disclaimer's second line fails the whole page on the CI runner, as it did before #203
 * (`NARROW` below). Each page is measured with the arrow in the bar, which before #203 it was not.
 */
const BAR_WIDTHS = [480, 560, 640, 767] as const
for (const lang of LANGUAGES) {
  test(`the editor's bar with the arrow, beside a logo, a wide logo in three languages and an 80-character title, ${lang}, never scrolls at any viewport of 10.6 (24.3, 28.6)`, async ({ browser }) => {
    const query = lang === 'en' ? '' : '?lang=nl'
    const other = await (await browser.newContext()).newPage()
    expect((await login(other, overlayOrigin, ADMIN_EMAIL, ADMIN_PASSWORD)).status).toBe(204)
    const editors = [
      [await loggedIn(browser, ADMIN_EMAIL, ADMIN_PASSWORD), `${origin}/admin/trees/ai-act-example/start${query}`, 'editor, a logo'],
      [other, `${overlayOrigin}/admin/trees/wide-logo/start${query}`, 'editor, a wide logo, three languages'],
      [other, `${overlayOrigin}/admin/trees/long-title/start${query}`, 'editor, an 80-character title'],
    ] as const
    for (const [page, address, what] of editors) {
      const brand = page.locator('header.editor-chrome > .page-brand > a[data-brand-home]')
      for (const [width, height] of VIEWPORTS) {
        await page.setViewportSize({ width, height })
        expect((await page.goto(address))?.status()).toBe(200)
        await expect(brand).toBeVisible()
        record(await measure(page), what, lang, `${width}x${height}`, '')
      }
      for (const width of BAR_WIDTHS) {
        const viewport = `${width}x800`
        await page.setViewportSize({ width, height: 800 })
        expect((await page.goto(address))?.status()).toBe(200)
        await expect(brand).toBeVisible()
        const bar = await measure(page, 'header.editor-chrome, header.editor-chrome *')
        rows.push(`| ${what} | ${lang} | ${viewport} | the bar alone | - | ${bar.doc.sw}/${bar.inner.w} | ${bar.overflowing.join('; ') || 'none'} |`)
        expect(bar.doc.sw, `${what} (${lang}) at ${viewport}: wider than the window`).toBeLessThanOrEqual(bar.inner.w + 1)
        expect(bar.overflowing, `${what} (${lang}) at ${viewport}: elements of the bar whose content is larger than themselves`).toEqual([])
      }
    }
  })
}

/**
 * **[#203]** The arrow's room below 480 pixels wide in a Tree with no logo, as the owner chose on
 * #214 (A, 2026-10-09): the editor gives up a title written as text there, so in a Tree of four
 * languages (`tests/fixtures/four-languages/`) the controls make the room. At every viewport of
 * 10.6, on a page opened before any save and again after a first save, when the indicator says
 * `saved`: below 480 the current language, not drawn there, gives up its place in the switch, and
 * the word is not drawn and takes no room, yet stays in the status region that screen readers
 * announce (29.3); from 480 up it is drawn.
 */
for (const lang of LANGUAGES) {
  test(`the editor's bar with the arrow in a Tree of four languages with no logo, ${lang}, before and after a save, never scrolls at any viewport of 10.6 (24.3, 28.6, 29.3)`, async ({ browser }) => {
    const page = await (await browser.newContext()).newPage()
    expect((await login(page, overlayOrigin, ADMIN_EMAIL, ADMIN_PASSWORD)).status).toBe(204)
    const address = `${overlayOrigin}/admin/trees/four-languages/start${lang === 'en' ? '' : '?lang=nl'}`
    const status = page.locator('header.editor-chrome').getByRole('status')
    const saved = lang === 'en' ? 'Saved' : 'Opgeslagen'
    for (const [width, height] of VIEWPORTS) {
      const viewport = `${width}x${height}`
      await page.setViewportSize({ width, height })
      expect((await page.goto(address))?.status()).toBe(200)
      await expect(page.locator('header.editor-chrome > .page-brand > a[data-brand-home]')).toBeVisible()
      record(await measure(page), 'editor, no logo, four languages', lang, viewport, '')
      const current = await page.locator('header.editor-chrome .language-switch li:has(> .language--current)').boundingBox()
      if (width < 480) expect(current, `${viewport}: the current language keeps its place below 480`).toBeNull()

      // Typed at 1280 x 800 and measured back at the viewport: at the floor the notice stands where
      // the fields would (10.4), and a window narrowed after a save keeps its indicator. A title of
      // its own at each viewport, so that each one is a change the queue saves.
      await page.setViewportSize({ width: 1280, height: 800 })
      await page.locator(`[data-field="start title.${lang}"] textarea`).filter({ visible: true }).fill(`${saved} at ${viewport}?`)
      await expect(status).toContainText(saved)
      await page.setViewportSize({ width, height })
      record(await measure(page), 'editor, no logo, four languages, after a save', lang, viewport, '')
      const drawn = (await status.boundingBox())!.width
      if (width < 480) expect(drawn, `${viewport}: "${saved}" drawn below 480`).toBeLessThanOrEqual(1)
      else expect(drawn, `${viewport}: "${saved}" not drawn from 480 up`).toBeGreaterThan(1)
    }
  })
}

/**
 * **[#139]** The structure's Sheets (30) at every viewport (28.6): on an explanation Node that
 * is the centre, **[#233]** the `+` Sheet, with its switch `treeEndsHere` off and on (42.7 item 2).
 * Each is opened, measured and closed with Escape. **[#177]** The
 * fan's `+` opens no Sheet any more: one click creates (30.4, amended), and the side bubble it
 * opens is measured with the Overlays. **[#178]** The step menu and the link menus are gone
 * (30.6, 30.8, amended): in their place the step's buttons beside the up arrow are measured --
 * the red cross on that explanation Node, and the cross with "Tree does not end here after all"
 * on a Terminal under a Trail -- each page also with the cross's question asked.
 */
async function structureEverywhere(page: Page, lang: string): Promise<void> {
  const query = lang === 'en' ? '' : '?lang=nl'
  const open = async (control: Locator, what: string, viewport: string, inside?: () => Promise<void>): Promise<void> => {
    if (!(await control.isVisible())) return
    await control.click()
    if (inside) await inside()
    record(await measure(page), 'editor, structure', lang, viewport, what)
    await page.keyboard.press('Escape')
  }
  const asked = () => expect(page.getByRole('alertdialog')).toBeVisible()
  for (const [width, height] of VIEWPORTS) {
    const viewport = `${width}x${height}`
    await page.setViewportSize({ width, height })
    expect((await page.goto(`${origin}/admin/trees/hidden-draft/opt-three${query}`))?.status()).toBe(200)
    await expect(page.locator('main')).toBeVisible()
    record(await measure(page), 'editor, structure', lang, viewport, '')
    // **[#233]** The empty step's one `+`, its Sheet asking for the words on the button, and with the
    // switch on for the ending's (42.7 items 1 and 2).
    await open(page.locator('.structure-add > .sheet-open'), '+ Sheet', viewport)
    await open(page.locator('.structure-add > .sheet-open'), '+ Sheet, switch on', viewport, () => page.locator('.structure-form').filter({ visible: true }).getByRole('switch').click())
    await open(page.locator('.step-delete'), 'the cross, asking', viewport, asked)

    expect((await page.goto(`${origin}/admin/trees/hidden-draft/full/does-not-apply${query}`))?.status()).toBe(200)
    await expect(page.locator('main')).toBeVisible()
    record(await measure(page), 'editor, structure', lang, viewport, 'a Terminal, its two buttons')
    await open(page.locator('.step-delete'), 'a Terminal, the cross asking', viewport, asked)
  }
}

for (const lang of LANGUAGES) {
  test(`the structure's Sheets and the step's buttons, ${lang}, never scroll at any viewport of 10.6 (30, 28.6)`, async ({ browser }) => {
    test.slow()
    await structureEverywhere(await loggedIn(browser, ADMIN_EMAIL, ADMIN_PASSWORD), lang)
  })
}

/**
 * **[#140]** The picture Sheets (31.2, 31.3): the enlarged view as the Image's editor, on the
 * full Node's main image, and the attach Sheet after an upload into the empty slot of a
 * Terminal, cancelled again so the draft is as it was. **[#174]** Each with every information
 * hint open in turn, and the strip's `+` with its label shown: beside no strip, and beside the
 * widest strip, on an explanation Node given nine pictures, where the label has the least room
 * -- that one plain too, and at the widths of `NARROW` as well.
 */

/** Opens each information hint in `scope` in turn by focus and measures the page with it open. */
async function eachHint(page: Page, scope: Locator, lang: string, viewport: string, what: string): Promise<void> {
  const marks = scope.locator('.hint-mark').filter({ visible: true })
  for (let i = 0; i < (await marks.count()); i += 1) {
    await marks.nth(i).focus()
    await expect(scope.locator('.hint-panel[data-open]')).toBeVisible()
    record(await measure(page), 'editor', lang, viewport, `${what}, hint ${i + 1}`)
    await page.keyboard.press('Escape')
    await expect(scope.locator('.hint-panel[data-open]')).toHaveCount(0)
  }
}

/** Shows the strip's `+` label by hovering the `+`, where there is one, and measures the page. */
async function plusLabel(page: Page, lang: string, viewport: string, what: string): Promise<void> {
  const plus = page.locator('.carousel > .editor-picker--strip')
  if (!(await plus.isVisible())) return
  await plus.hover()
  await expect(page.locator('.carousel > .editor-picker-room > .editor-picker-label')).toBeVisible()
  record(await measure(page), 'editor', lang, viewport, what)
  await page.mouse.move(0, 0)
}

/**
 * **[#174]** Widths 10.6 does not list, beside the widest strip: there the band's third column
 * leaves the `+` label less than 110 pixels, and it stands left of the `+` (31.1). On PR #187
 * the Reviewer measured it leaving the band from 550 to 680 wide in en and to 720 in nl. Each
 * language's rows start where the disclaimer holds its one line: narrower, it takes a second,
 * which its 28-pixel row does not hold whatever the carousel does, as the pull request records.
 * In Liberation Sans, the CI runner's face, that line is 608.5 pixels in nl and needs a window
 * of 641, so 640 is too narrow; in en it is 545.6 and needs 578. (Segoe UI needs 639 and 570.)
 */
const NARROW = {
  en: [
    [600, 800],
    [620, 640],
    [640, 640],
    [640, 800],
    [660, 640],
    [660, 800],
    [700, 640],
    [720, 800],
    [760, 640],
  ],
  nl: [
    [660, 640],
    [660, 800],
    [700, 640],
    [720, 800],
    [760, 640],
  ],
} as const
for (const lang of LANGUAGES) {
  test(`the editor's picture Sheets, ${lang}, never scroll at any viewport of 10.6 (31.2, 31.3)`, async ({ browser }) => {
    test.slow()
    const page = await loggedIn(browser, ADMIN_EMAIL, ADMIN_PASSWORD)
    const query = lang === 'en' ? '' : '?lang=nl'
    const picture = { name: 'covered.png', mimeType: 'image/png', buffer: await readFile(path.join(repo, 'trees', 'ai-act-example', 'images', 'covered.png')) }
    // One picture on the other Terminal, for the strip's `+` beside no strip; the nl run finds it there.
    await page.setViewportSize({ width: 1280, height: 640 })
    await page.goto(`${origin}/admin/trees/hidden-draft/full/does-not-apply`)
    const slot = page.locator('.bubble .editor-picker--slot')
    if ((await slot.count()) > 0) {
      await slot.locator('input[type="file"]').setInputFiles(picture)
      await page.locator('.editor-attach-panel textarea').first().fill('Drawing: ELSA lab')
      await page.locator('.editor-attach-panel button[type="submit"]').click()
      await expect(page.locator('.carousel > .editor-picker--strip')).toBeVisible()
    }
    // [#174] Nine pictures on an explanation Node: a strip at its widest, and the `+` after it.
    const widest = `${origin}/admin/api/trees/hidden-draft/nodes/opt-one`
    // The request context keeps no `Secure` cookie on plain http: the session travels in the header (admin.ts).
    const { cookie } = await login(page, origin, ADMIN_EMAIL, ADMIN_PASSWORD)
    const headers = { Origin: origin, Cookie: cookie, 'Content-Type': 'application/json' }
    const pictures = ((await (await page.request.get(widest, { headers })).json()) as { node: { images: unknown[] } }).node.images.length
    for (const file of ['two.png', 'three.png', 'four.png', 'five.png', 'six.png', 'seven.png', 'eight.png', 'nine.png'].slice(pictures - 1)) {
      const added = await page.request.patch(widest, { headers, data: JSON.stringify({ op: 'add-image', file, credit: 'Drawing: ELSA lab', description: { en: file } }) })
      expect(added.status(), file).toBe(200)
    }
    for (const [width, height] of NARROW[lang]) {
      const viewport = `${width}x${height}`
      await page.setViewportSize({ width, height })
      await page.goto(`${origin}/admin/trees/hidden-draft/opt-one${query}`)
      await expect(page.locator('.carousel > .editor-picker--strip')).toBeVisible()
      record(await measure(page), 'editor', lang, viewport, 'widest strip +')
      await plusLabel(page, lang, viewport, 'widest strip +, its label')
    }
    for (const [width, height] of VIEWPORTS) {
      const viewport = `${width}x${height}`
      await page.setViewportSize({ width, height })
      await page.goto(`${origin}/admin/trees/hidden-draft/full/does-not-apply${query}`)
      if (await page.locator('.carousel > .editor-picker--strip').isVisible()) record(await measure(page), 'editor', lang, viewport, 'strip +')
      await plusLabel(page, lang, viewport, 'strip +, its label')
      await page.goto(`${origin}/admin/trees/hidden-draft/opt-one${query}`)
      if (await page.locator('.carousel > .editor-picker--strip').isVisible()) record(await measure(page), 'editor', lang, viewport, 'widest strip +')
      await plusLabel(page, lang, viewport, 'widest strip +, its label')
      await page.goto(`${origin}/admin/trees/hidden-draft/full${query}`)
      const main = page.locator('.bubble .main-image')
      // At the floor the notice stands in for the view (10.4): no picture to open.
      if (!(await main.isVisible())) {
        // [#174] Where the main image is given up (10.5, step 5) the strip's `+` still uploads:
        // the attach Sheet and its hints at a phone's width, from the Terminal's pill.
        await page.goto(`${origin}/admin/trees/hidden-draft/full/does-not-apply${query}`)
        const plus = page.locator('.carousel > .editor-picker--strip')
        if (!(await plus.isVisible())) continue
        await plus.locator('input[type="file"]').setInputFiles(picture)
        const attach = page.locator('.editor-attach-panel')
        await expect(attach).toBeVisible()
        record(await measure(page), 'editor', lang, viewport, 'attach Sheet, from the +')
        await eachHint(page, attach, lang, viewport, 'attach Sheet, from the +')
        await attach.locator('.sheet-controls button[type="button"]').click()
        await expect(attach).toHaveCount(0)
        continue
      }
      await main.click()
      const enlarged = page.locator('.carousel-sheet > .sheet-panel')
      await expect(enlarged.locator('.editor-image-controls')).toBeVisible()
      record(await measure(page), 'editor', lang, viewport, 'enlarged view')
      await eachHint(page, enlarged, lang, viewport, 'enlarged view')
      await page.keyboard.press('Escape')

      await page.goto(`${origin}/admin/trees/hidden-draft/full/applies${query}`)
      // The empty slot as a picker, plain (31.1).
      record(await measure(page), 'editor', lang, viewport, 'empty slot')
      await page.locator('.bubble .editor-picker--slot input[type="file"]').setInputFiles(picture)
      const attach = page.locator('.editor-attach-panel')
      await expect(attach).toBeVisible()
      record(await measure(page), 'editor', lang, viewport, 'attach Sheet')
      await eachHint(page, attach, lang, viewport, 'attach Sheet')
      await attach.locator('.sheet-controls button[type="button"]').click()
      await expect(attach).toHaveCount(0)
    }
  })
}

test('the editor with the session Sheet open never scrolls at the guarantee and on a phone (29.6)', async ({ browser }) => {
  // Not the floor: there the notice stands in for the view and no field can be typed in (10.4).
  // **[#233]** Nor 360 x 640: the full Node's four next steps and the `+` take 42.4's notice there.
  for (const [width, height] of [VIEWPORTS[0], VIEWPORTS[7]] as const) {
    const page = await loggedIn(browser, ADMIN_EMAIL, ADMIN_PASSWORD)
    await page.setViewportSize({ width, height })
    const eventsReady = page.waitForResponse(
      (response) => response.url().includes('/admin/api/trees/hidden-draft/events') && response.status() === 200,
    )
    await page.goto(`${origin}/admin/trees/hidden-draft/full`)
    await eventsReady
    await page.waitForFunction(() =>
      [...document.querySelectorAll<HTMLImageElement>('img')].every(
        (img) => img.getClientRects().length === 0 || (img.complete && img.naturalWidth > 0),
      ),
    )
    await page.context().clearCookies()
    const title = page.locator('[data-field="full title.en"] textarea')
    await title.click()
    await title.press('End')
    // **[#172]** A key past the title's 80 does nothing now (28.4, amended): a deletion is the edit that writes.
    await title.press('Backspace')
    await expect(page.getByRole('dialog')).toBeVisible()
    record(await measure(page), 'editor', 'en', `${width}x${height}`, 'session Sheet')
  }
})

/**
 * **[#176]** The to-do bubble with a list longer than the window (33.3): a fresh Tree in two
 * languages whose root was given eight side bubbles, and the first of them eight more, with an
 * English title alone, so each is missing the rest of its texts (19.2). The bubble's body is a
 * scroll box (26.3, amended) and holds the list; the document never scrolls, at the floor too.
 */
test('the to-do bubble with a list longer than the window never scrolls the document at any viewport of 10.6 (33.3)', async ({ browser }) => {
  test.slow()
  const page = await (await browser.newContext()).newPage()
  const { status, cookie } = await login(page, origin, ADMIN_EMAIL, ADMIN_PASSWORD)
  expect(status).toBe(204)
  const post = (route: string, data: unknown) =>
    page.request.post(`${origin}/admin/api${route}`, { headers: { Origin: origin, Cookie: cookie, 'Content-Type': 'application/json' }, data: JSON.stringify(data) })
  expect((await post('/trees', { id: 'many-to-dos', languages: ['en', 'nl'], title: { en: 'Many to-dos', nl: 'Veel te doen' } })).status()).toBe(201)
  const sides: string[] = []
  for (const from of ['start', 'first side bubble']) {
    for (let i = 1; i <= 8; i += 1) {
      const created = await post('/trees/many-to-dos/nodes', { from: { node: from === 'start' ? from : sides[0], link: 'option' }, title: { en: `Side bubble ${i}` } })
      expect(created.status()).toBe(201)
      sides.push(((await created.json()) as { node: { id: string } }).node.id)
    }
  }
  const entry = (await (await page.request.get(`${origin}/admin/api/trees/many-to-dos`, { headers: { Cookie: cookie } })).json()) as { advisory: unknown[] }
  console.log(`many-to-dos has ${entry.advisory.length} things to do`)

  for (const [width, height] of VIEWPORTS) {
    const viewport = `${width}x${height}`
    await page.setViewportSize({ width, height })
    expect((await page.goto(`${origin}/admin/trees/many-to-dos/start`))?.status()).toBe(200)
    const sheet = page.locator('.todo-sheet')
    const answered = page.waitForResponse((response) => new URL(response.url()).pathname === '/admin/api/trees/many-to-dos')
    await sheet.locator(':scope > .sheet-open').click()
    await answered
    await expect(sheet.locator('.todo-list li')).toHaveCount(entry.advisory.length)
    const body = await sheet.locator('.panel-body').evaluate((element) => ({ holds: element.scrollHeight, shows: element.clientHeight }))
    console.log(`${viewport}: the bubble's body holds ${body.holds} pixels of list in ${body.shows}`)
    expect(body.holds, `${viewport}: the list is longer than the bubble, so the scroll box holds it`).toBeGreaterThan(body.shows + 1)
    record(await measure(page), 'editor, many to-dos', 'en', viewport, 'to-do bubble')
    await page.keyboard.press('Escape')
    await expect(sheet.locator(':scope > .sheet-panel')).toBeHidden()
  }
})

/**
 * **[#177]** The side bubble at every maximum -- `tests/fixtures/overlay/`'s `big`: eight Options of
 * its own, three Sources, the longest title and description -- opened by its address in the
 * editor at every viewport of 10.6 (30.5, 30.7): plain; below the guarantee with its Sources'
 * Sheet open, where they are edited as the Bubble's are (28.6); and with `deleteSideBubble`
 * asking, which takes more of the panel's foot than the button. The answer is never given.
 *
 * **[#265]** And `tests/fixtures/long-overlay/`'s `big`, the same with a description of 600
 * characters and 8 lines (43.9), its field blurred, focused and scrolled to its end.
 */
for (const lang of LANGUAGES) {
  for (const [tree, what, issue] of [
    ['overlay', 'side bubble at every maximum', ''],
    ['long-overlay', 'side bubble at every maximum, 600 characters', '**[#265]** '],
  ] as const) {
    test(`${issue}a ${what}, opened by its address, ${lang}, never scrolls at any viewport of 10.6 (30.5, 30.7, 28.6)`, async ({ browser }) => {
      test.slow()
      const page = await (await browser.newContext()).newPage()
      expect((await login(page, overlayOrigin, ADMIN_EMAIL, ADMIN_PASSWORD)).status).toBe(204)
      for (const [width, height] of VIEWPORTS) {
        const viewport = `${width}x${height}`
        await page.setViewportSize({ width, height })
        expect((await page.goto(`${overlayOrigin}/admin/trees/${tree}/five/big${lang === 'en' ? '' : '?lang=nl'}`))?.status()).toBe(200)
        await expect(page.locator('main')).toBeVisible()
        const panel = page.locator('details.overlay[open] > .sheet-panel')
        // At the floor the notice stands in for the view (10.4): no side bubble to measure.
        if (!(await panel.isVisible())) continue
        // Drawn after hydration: the controls below listen from here on.
        await expect(page.locator('details.overlay[open] > .sheet-backdrop')).toBeAttached()
        record(await measure(page), what, lang, viewport, '')
        await descriptionScrolled(page, panel.locator('[data-field^="big description."]').filter({ visible: true }), what, lang, viewport)
        const sources = panel.locator('.sources-sheet')
        if (await sources.locator(':scope > .sheet-open').isVisible()) {
          await sources.locator(':scope > .sheet-open').click()
          await expect(sources.locator(':scope > .sheet-panel')).toBeVisible()
          record(await measure(page), what, lang, viewport, 'its Sources Sheet')
          await page.keyboard.press('Escape')
          await expect(sources.locator(':scope > .sheet-panel')).toBeHidden()
          await expect(panel).toBeVisible()
        }
        await panel.locator('.side-delete-button').click()
        await expect(panel.locator('.side-delete .structure-confirm')).toBeVisible()
        record(await measure(page), what, lang, viewport, 'delete asked')
      }
    })
  }
}

/**
 * **[#206]** 40.7's draft on the second store: no Dutch title or text on the full Node, its Yes
 * removed, a fresh step under `opt-two`, an ending without Dutch words, a picture without a credit
 * or a Dutch description, and no Dutch Tree title. Answers the fresh step's id.
 */
async function unfinishedDraft(page: Page, cookie: string): Promise<string> {
  const api = (method: string, route: string, data: unknown) =>
    page.request.fetch(`${overlayOrigin}/admin/api/trees/unfinished${route}`, {
      method,
      headers: { Origin: overlayOrigin, Cookie: cookie, 'Content-Type': 'application/json' },
      data: JSON.stringify(data),
    })
  const made = await api('POST', '/nodes', { from: { node: 'opt-two', link: 'relation', label: { en: 'Yes', nl: 'Ja' } } })
  expect(made.status()).toBe(201)
  for (const [route, change] of [
    ['/nodes/full', { op: 'remove-relation', index: 0 }],
    ['/nodes/full', { op: 'remove-relation', index: 1 }],
    ['/nodes/full', { op: 'remove-relation', index: 1 }],
    ['/nodes/full', { path: 'title.nl', value: '' }],
    ['/nodes/full', { path: 'description.nl', value: '' }],
    ['/nodes/full', { path: 'images[0].credit', value: '' }],
    ['/nodes/full', { path: 'images[0].description.nl', value: '' }],
    ['/nodes/does-not-apply', { path: 'terminal.label.nl', value: '' }],
    ['', { path: 'title.nl', value: '' }],
  ] as const) {
    expect((await api('PATCH', route, change)).status(), `${route} ${JSON.stringify(change)}`).toBe(200)
  }
  return ((await made.json()) as { node: { id: string } }).node.id
}

test(`**[#206]** the preview of a hidden Tree and the editor with the preview button never scroll at any viewport of 10.6, in both languages (40.9)`, async ({ browser }) => {
  test.setTimeout(900_000)
  const page = await (await browser.newContext()).newPage()
  const { status, cookie } = await login(page, overlayOrigin, ADMIN_EMAIL, ADMIN_PASSWORD)
  expect(status).toBe(204)
  const fresh = await unfinishedDraft(page, cookie)
  const editorPage = await loggedIn(browser, ADMIN_EMAIL, ADMIN_PASSWORD)
  for (const lang of LANGUAGES) {
    const query = lang === 'en' ? '' : '?lang=nl'
    for (const [width, height] of VIEWPORTS) {
      const viewport = `${width}x${height}`
      await page.setViewportSize({ width, height })
      for (const [what, address] of [
        ["the preview of hidden-draft's full Node", `${origin}/admin/preview/hidden-draft/full${query}`],
        ['the preview of the unfinished draft', `${overlayOrigin}/admin/preview/unfinished/full${query}`],
        ["the preview of the unfinished draft's fresh step", `${overlayOrigin}/admin/preview/unfinished/full/opt-two/${fresh}${query}`],
        ["the preview of the unfinished draft's ending", `${overlayOrigin}/admin/preview/unfinished/full/does-not-apply${query}`],
      ] as const) {
        const shown = address.startsWith(origin) ? editorPage : page
        await shown.setViewportSize({ width, height })
        expect((await shown.goto(address))?.status(), address).toBe(200)
        await expect(shown.locator('.preview-back')).toBeVisible()
        record(await measure(shown), what, lang, viewport, '')
        if (!what.endsWith('full Node')) continue
        const sheets = shown.locator('details.overlay')
        for (let i = 0; i < Math.min(await sheets.count(), 2); i += 1) {
          const control = sheets.nth(i).locator(':scope > .sheet-open')
          if (!(await control.isVisible())) continue
          await control.click()
          await expect(sheets.nth(i).locator(':scope > .sheet-panel')).toBeVisible()
          record(await measure(shown), what, lang, viewport, `Overlay ${i + 1}`)
          await shown.keyboard.press('Escape')
          await expect(sheets.nth(i).locator(':scope > .sheet-panel')).toBeHidden()
        }
      }
      // The editor of the hidden Tree with the preview button, on its step that ends: the ending's button as 40.5 draws it.
      await editorPage.setViewportSize({ width, height })
      expect((await editorPage.goto(`${origin}/admin/trees/hidden-draft/full/does-not-apply${query}`))?.status()).toBe(200)
      await expect(editorPage.locator('.preview-button')).toBeVisible()
      record(await measure(editorPage), 'the editor of a hidden Tree with the preview button, a step that ends', lang, viewport, '')
    }
  }
})

/** **[#212]** The sizes at and below the floor #205 measured the notice at (its record, section 6), and one above it in height only. */
const FLOOR_SIZES = [
  [320, 480],
  [320, 700],
  [300, 400],
  [800, 480],
] as const

test('**[#212]** at and below the floor the notice\'s text lines stand clear of every control under the bar, in the editor of a hidden Tree and in its preview, in both languages (10.4, 33.1, 40.5)', async ({ browser }) => {
  const page = await loggedIn(browser, ADMIN_EMAIL, ADMIN_PASSWORD)
  for (const lang of LANGUAGES) {
    const query = lang === 'en' ? '' : '?lang=nl'
    for (const [width, height] of FLOOR_SIZES) {
      const viewport = `${width}x${height}`
      await page.setViewportSize({ width, height })
      for (const [what, address, controls] of [
        ['the editor of a hidden Tree', `/admin/trees/hidden-draft/full${query}`, 3],
        ['the preview of a hidden Tree', `/admin/preview/hidden-draft/full${query}`, 1],
      ] as const) {
        const where = `${what} (${lang}) at ${viewport}`
        expect((await page.goto(`${origin}${address}`))?.status(), where).toBe(200)
        await expect(page.locator('.minimum-size'), where).toBeVisible()
        record(await measure(page), `${what}, the floor's notice`, lang, viewport, '')
        const at = await page.evaluate(() => {
          // Every line box of the notice's text, as the record's section 6 takes them: a Range over it.
          const range = document.createRange()
          range.selectNodeContents(document.querySelector('.minimum-size')!)
          const lines = [...range.getClientRects()].filter((line) => line.width > 0).map((line) => line.toJSON() as DOMRect)
          const controls = [...document.querySelectorAll<HTMLElement>('.editor-float > .sheet > .sheet-open, .preview-button, .preview-back')].map((control) => {
            const box = control.getBoundingClientRect()
            // On top where it stands: the element at its middle is the control or inside it, so the notice does not cover it either.
            const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
            return { name: control.getAttribute('aria-label') ?? control.parentElement!.className, box: box.toJSON() as DOMRect, reachable: !!top && control.contains(top) }
          })
          return { lines, controls }
        })
        const show = (b: DOMRect) => `${b.left}..${b.right} x ${b.top}..${b.bottom}`
        console.log(`${where}: lines ${at.lines.map(show).join(', ')}; controls ${at.controls.map((c) => show(c.box)).join(', ')}`)
        expect(at.lines.length, where).toBeGreaterThan(0)
        expect(at.controls, where).toHaveLength(controls)
        for (const control of at.controls) {
          const b = control.box
          expect(b.left >= 0 && b.right <= width && b.top >= 0 && b.bottom <= height, `${where}: ${control.name} inside the window`).toBe(true)
          expect(control.reachable, `${where}: ${control.name} on top where it stands`).toBe(true)
          const over = at.lines.filter((l) => b.left < l.right && l.left < b.right && b.top < l.bottom && l.top < b.bottom)
          // Soft, so that one run names every size and control that covers the text.
          expect.soft(over.map(show), `${where}: ${control.name} at ${show(b)} over the notice's text`).toEqual([])
        }
      }
      expect((await page.goto(`${origin}/ai-act-example/start${query}`))?.status()).toBe(200)
      await expect(page.locator('.minimum-size')).toBeVisible()
      expect(
        parseFloat(await page.locator('.minimum-size').evaluate((notice) => getComputedStyle(notice).paddingTop)),
        `the public page (${lang}) at ${viewport}`,
      ).toBeGreaterThanOrEqual(24)
    }
  }
})

/**
 * **[#222]** The windows where the editor's notice of 41.7 item 8 turns on and off: one pixel either
 * side of 41.4's width (600) in a window 513 tall (V2.1 ADR-306 wrapped `editor-chrome` is 76px vs
 * V1's 44px, +32px over the legacy 481 height), and of the height the editor's need gives it
 * (590: below 600 wide the highest is 584, `docs/research/issue-222-editor-notice-height.md`), at
 * 599 and at 321 wide, where that need was measured.
 */
const EDITOR_STEPS_VIEWPORTS = [
  [599, 513],
  [600, 513],
  [599, 589],
  [599, 590],
  [321, 589],
  [321, 590],
] as const

/** **[#222]** 41.4's width, and the editor's notice height measured for 41.7 item 8. */
const STEPS_WIDTH = 600
const EDITOR_STEPS_HEIGHT = 590

/**
 * **[#222]** 10.6's assertions where dev's disclaimer takes a second line in its row, 599 and 600
 * pixels wide among them (below 641 in Dutch on CI): nothing but the disclaimer and the body it
 * runs out of holds more than itself -- `no-scroll.spec.ts`'s rule for the same windows (#221) --
 * and the document is taller than the window by no more than the disclaimer overflows its band:
 * with the notice in the editor, at 599 x 481 in Dutch, the body held 500 in 481 and the
 * disclaimer 46 in 27: the whole excess is the 19 pixels of its second line.
 */
function recordBesideTheDisclaimer(m: Measured, what: string, lang: string, viewport: string): void {
  rows.push(`| ${what} | ${lang} | ${viewport} | - | ${m.doc.sh}/${m.inner.h} | ${m.doc.sw}/${m.inner.w} | ${m.overflowing.join('; ') || 'none'} |`)
  const where = `${what} (${lang}) at ${viewport}`
  const band = m.overflowing.map((element) => /^footer\.disclaimer holds \d+x(\d+) in \d+x(\d+)$/.exec(element)).find(Boolean)
  const second = band ? Number(band[1]) - Number(band[2]) : 0
  expect(m.doc.sh, `${where}: taller than the window by more than the disclaimer's second line`).toBeLessThanOrEqual(m.inner.h + 1 + second)
  expect(m.doc.sw, `${where}: wider than the window`).toBeLessThanOrEqual(m.inner.w + 1)
  const others = m.overflowing.filter((element) => !/^(body|footer\.disclaimer) holds /.test(element))
  expect(others, `${where}: elements other than the disclaimer whose content is larger than themselves`).toEqual([])
}

for (const lang of LANGUAGES) {
  test(`**[#222]** the editor's Answer row of 41.7, ${lang}: three next steps and + at every viewport of 10.6, with the + Sheet open; and the notice below ${STEPS_WIDTH} x ${EDITOR_STEPS_HEIGHT} for every row of three or four buttons, never for **[#233]** the empty step's lone + or a step that ends (41.7 item 8)`, async ({ browser }) => {
    test.slow()
    const query = lang === 'en' ? '' : '?lang=nl'
    const page = await (await browser.newContext()).newPage()
    expect((await login(page, overlayOrigin, ADMIN_EMAIL, ADMIN_PASSWORD)).status).toBe(204)
    const three = `${overlayOrigin}/admin/trees/three-next-steps/full${query}`
    for (const [width, height] of VIEWPORTS) {
      const viewport = `${width}x${height}`
      await page.setViewportSize({ width, height })
      expect((await page.goto(three))?.status()).toBe(200)
      await expect(page.locator('main')).toBeVisible()
      record(await measure(page), 'editor, three next steps and +', lang, viewport, '')
      const plus = page.locator('.tree-frame:not([aria-hidden]) .answers > .structure-add > .sheet-open')
      // At the floor the notice stands in for the view (10.4): no row to open a Sheet from.
      if (!(await plus.isVisible())) continue
      await plus.click()
      await expect(page.locator('.structure-form--next')).toBeVisible()
      record(await measure(page), 'editor, three next steps and +', lang, viewport, '+ Sheet')
      await page.keyboard.press('Escape')
      await expect(page.locator('.structure-form--next')).toBeHidden()
    }

    const editorPage = await loggedIn(browser, ADMIN_EMAIL, ADMIN_PASSWORD)
    const height = lang === 'nl' ? 'Maak het hoger dan' : 'Make it taller than'
    // **[#233]** Four next steps are a row of five with their `+`: the test below has them (42.4).
    for (const [what, shown, address, buttons] of [
      ['editor, three next steps and +', page, three, 4],
      ["editor, the empty step's +", editorPage, `${origin}/admin/trees/hidden-draft/opt-three${query}`, 1],
      ['editor, a step that ends', editorPage, `${origin}/admin/trees/hidden-draft/full/does-not-apply${query}`, 1],
    ] as const) {
      for (const [width, tall] of EDITOR_STEPS_VIEWPORTS) {
        const viewport = `${width}x${tall}`
        const where = `${what} (${lang}) at ${viewport}`
        await shown.setViewportSize({ width, height: tall })
        expect((await shown.goto(address))?.status(), where).toBe(200)
        await expect(shown.locator('main')).toBeVisible()
        const notice = width < STEPS_WIDTH && tall < EDITOR_STEPS_HEIGHT && buttons > 2
        await expect(shown.locator('.minimum-size'), where).toBeVisible({ visible: notice })
        await expect(shown.locator('.tree-layer'), where).toBeVisible({ visible: !notice })
        if (notice) await expect(shown.locator('.minimum-height'), where).toHaveText(`${height} ${EDITOR_STEPS_HEIGHT} pixels.`)
        recordBesideTheDisclaimer(await measure(shown), what, lang, viewport)
      }
    }
  })
}

/**
 * **[#233]** The editor's notice for a row of five buttons (42.4): below 770 x 690, and below 390 x
 * 1080, measured by #231 on the editor's page (`docs/research/issue-231-five-next-steps.md`). The
 * windows one pixel either side of each width and height of the two boxes.
 */
const EDITOR_FIVE_VIEWPORTS = [
  [769, 689],
  [769, 690],
  [770, 689],
  [770, 690],
  [389, 1079],
  [389, 1080],
  [390, 1079],
  [390, 1080],
] as const

/** **[#233]** Whether 42.4's editor notice for a row of five stands at `width` x `height`, and the height it names. */
function editorFiveNotice(width: number, height: number): number | null {
  if (width < 390 && height < 1080) return 1080
  if (width < 770 && height < 690) return 690
  return null
}

for (const lang of LANGUAGES) {
  test(`**[#233]** the editor's row of five buttons, ${lang}: five next steps, and four and +, at every viewport of 10.6, with the + Sheet open; and the notice below 770 x 690 and below 390 x 1080 (42.4, 42.7 item 7)`, async ({ browser }) => {
    test.slow()
    const query = lang === 'en' ? '' : '?lang=nl'
    const page = await (await browser.newContext()).newPage()
    expect((await login(page, overlayOrigin, ADMIN_EMAIL, ADMIN_PASSWORD)).status).toBe(204)
    const editorPage = await loggedIn(browser, ADMIN_EMAIL, ADMIN_PASSWORD)
    const taller = lang === 'nl' ? 'Maak het hoger dan' : 'Make it taller than'
    for (const [what, shown, address, expectedClass] of [
      ['editor, five next steps', page, `${overlayOrigin}/admin/trees/five-next-steps/full${query}`, /\banswers--6\b/],
      ['editor, four next steps and +', editorPage, `${origin}/admin/trees/hidden-draft/full${query}`, /\banswers--5\b/],
    ] as const) {
      const plus = shown.locator('.tree-frame:not([aria-hidden]) .answers > .structure-add > .sheet-open')
      const notice = shown.locator('.minimum-size--editor-five')
      for (const [width, height] of VIEWPORTS) {
        const viewport = `${width}x${height}`
        const where = `${what} (${lang}) at ${viewport}`
        await shown.setViewportSize({ width, height })
        expect((await shown.goto(address))?.status(), where).toBe(200)
        await expect(shown.locator('main')).toBeVisible()
        await expect(shown.locator('.tree-frame:not([aria-hidden]) .answers'), where).toHaveClass(expectedClass)
        // At the floor the notice stands in as 10.4 has it, and 42.4's below its boxes.
        const standsIn = width <= 320 || height <= 480 || editorFiveNotice(width, height) !== null
        await expect(notice, where).toBeVisible({ visible: standsIn })
        record(await measure(shown), what, lang, viewport, '')
        await expect(plus, where).toHaveCount(1)
        if (standsIn) continue
        await plus.click()
        await expect(shown.locator('.structure-form').filter({ visible: true }), where).toBeVisible()
        record(await measure(shown), what, lang, viewport, '+ Sheet')
        await shown.keyboard.press('Escape')
      }
      for (const [width, height] of EDITOR_FIVE_VIEWPORTS) {
        const viewport = `${width}x${height}`
        const where = `${what} (${lang}) at ${viewport}`
        await shown.setViewportSize({ width, height })
        expect((await shown.goto(address))?.status(), where).toBe(200)
        await expect(shown.locator('main')).toBeVisible()
        const needs = editorFiveNotice(width, height)
        await expect(notice, where).toBeVisible({ visible: needs !== null })
        await expect(shown.locator('.tree-layer'), where).toBeVisible({ visible: needs === null })
        if (needs !== null) await expect(notice.locator('.minimum-height').filter({ visible: true }), where).toHaveText(`${taller} ${needs} pixels.`)
        recordBesideTheDisclaimer(await measure(shown), what, lang, viewport)
      }
    }
  })
}

/**
 * **[#234]** The editor mid-slide (42.8, 42.10): the full Node of four next steps with its `+` Sheet
 * open, a next step's button followed -- every Sheet closed before the layer moves (11.3) -- and the
 * page measured halfway through the slide and while the layer holds at the target for the payload,
 * at every viewport of 10.6 at which the editor shows its tree view.
 */
for (const lang of LANGUAGES) {
  test(`**[#234]** the editor mid-slide, ${lang}, every Sheet closed, never scrolls at any viewport of 10.6 where the tree view stands (28.6, 42.8)`, async ({ browser }) => {
    test.slow()
    const page = await loggedIn(browser, ADMIN_EMAIL, ADMIN_PASSWORD)
    const address = `${origin}/admin/trees/hidden-draft/full${lang === 'en' ? '' : '?lang=nl'}`
    const row = page.locator('.tree-frame:not([aria-hidden]) .answers')
    for (const [width, height] of VIEWPORTS) {
      // The notice stands in for the tree view there (10.4, 42.4): nothing to slide.
      if (width <= 320 || height <= 480 || editorFiveNotice(width, height) !== null) continue
      const viewport = `${width}x${height}`
      await page.setViewportSize({ width, height })
      expect((await page.goto(address))?.status()).toBe(200)
      await row.locator(':scope > .structure-add > .sheet-open').click()
      await expect(page.locator('.structure-form').filter({ visible: true })).toBeVisible()

      let release = () => {}
      const held = new Promise<void>((resolve) => (release = resolve))
      await page.route('**/*', async (route) => {
        if (route.request().headers()['rsc'] === '1') await held
        await route.continue()
      })
      // The keyboard reaches a button behind the Sheet's backdrop (11.3); the click is the link's own.
      const step = row.locator(':scope > .answer--next').nth(1)
      const href = new URL((await step.getAttribute('href'))!, page.url()).href
      await step.evaluate((link: HTMLElement) => link.click())
      await page.waitForFunction(() => {
        const animation = document.querySelector('.tree-layer[data-sliding]')?.getAnimations()[0]
        if (!animation) return false
        animation.pause()
        animation.currentTime = 260
        return true
      })
      await expect(page.locator('details.sheet[open]')).toHaveCount(0)
      record(await measure(page), 'editor, mid-slide', lang, viewport, '')
      await page.evaluate(() => document.querySelector('.tree-layer')?.getAnimations()[0]?.finish())
      record(await measure(page), 'editor, held at the target', lang, viewport, '')

      release()
      await expect(page).toHaveURL(href)
      await expect(page.locator('.tree-layer[data-sliding]')).toHaveCount(0)
      await page.unroute('**/*')
    }
  })
}
