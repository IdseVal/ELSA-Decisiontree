import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type APIResponse, type Page } from '@playwright/test'
import { ADMIN_EMAIL, ADMIN_ENV, ADMIN_PASSWORD, buildDataDir, login } from './admin.ts'
import { BASE_PORT, serveStore, stopServers } from './serve.ts'

const repo = fileURLToPath(new URL('../..', import.meta.url))
const PORT = BASE_PORT + 285

const ANNA = { email: 'anna@example.org', name: 'Anna de Vries', password: 'annas first password' }
const BRAM = { email: 'bram@example.org', name: 'Bram Jansen', password: 'brams first password' }

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
)
const JPEG = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x02, 0x00, 0x03, 0x03, 0x01, 0x22,
])
const WEBP = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([0x16, 0, 0, 0]),
  Buffer.from('WEBPVP8X'),
  Buffer.from([0x0a, 0, 0, 0, 0, 0, 0, 0, 0x03, 0, 0, 0x04, 0, 0]),
])
const GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64')
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>')

let origin: string

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  const dir = await buildDataDir({
    trees: [{ folder: path.join(repo, 'trees', 'ai-act-example'), id: 'collab-tree', hidden: true, creator: ANNA.email }],
    accounts: [ANNA, BRAM],
  })
  origin = await serveStore(dir, PORT, ADMIN_ENV)
})

test.afterAll(async () => {
  await stopServers()
})

function api(page: Page, cookie: string, method: string, route: string, data?: unknown): Promise<APIResponse> {
  return page.request.fetch(`${origin}/admin/api${route}`, {
    method,
    headers: { Origin: origin, Cookie: cookie, ...(data === undefined ? {} : { 'Content-Type': 'application/json' }) },
    data: data === undefined ? undefined : JSON.stringify(data),
    maxRedirects: 0,
  })
}

test('admin manages Labs in /admin/labs with live preview, strict upload validation, and public Lab image serving', async ({ page }) => {
  const { cookie: adminCookie } = await login(page, origin, ADMIN_EMAIL, ADMIN_PASSWORD)
  await page.goto(`${origin}/admin`)
  await page.locator('header.admin-chrome a.admin-link', { hasText: 'Labs' }).click()
  await expect(page).toHaveURL(`${origin}/admin/labs`)
  await expect(page.getByRole('heading', { name: 'Labs' })).toBeVisible()
  await expect(page.getByText('No labs created yet.')).toBeVisible()

  const newSheet = page.locator('.admin-toolbar details.account-sheet')
  await newSheet.locator('summary', { hasText: 'New lab' }).click()
  await newSheet.getByLabel('Lab name').fill('ELSA Lab Agrifood')
  await newSheet.locator('input[type="file"]').setInputFiles({ name: 'agri.png', mimeType: 'image/png', buffer: PNG })
  await expect(newSheet.locator('img.lab-preview')).toBeVisible()
  await newSheet.getByRole('button', { name: 'Create' }).click()

  const agriRow = page.locator('.lab-row[data-lab="elsa-lab-agrifood"]')
  await expect(agriRow).toBeVisible()
  await expect(agriRow.locator('img.lab-thumb')).toBeVisible()
  const agriSrc = await agriRow.locator('img.lab-thumb').getAttribute('src')
  expect(agriSrc).toMatch(/^\/labs\/elsa-lab-agrifood\/agri-[0-9a-f]{8}\.png$/)

  const served = await page.request.get(`${origin}${agriSrc}`)
  expect(served.status()).toBe(200)
  expect(served.headers()['content-type']).toBe('image/png')
  expect(served.headers()['x-content-type-options']).toBe('nosniff')
  expect(served.headers()['content-security-policy']).toBe("default-src 'none'; sandbox")
  expect(served.headers()['cache-control']).toBe('public, max-age=3600')
  expect(served.headers()['content-disposition']).toBe('inline')
  expect(served.headers()['set-cookie']).toBeUndefined()
  expect((await served.body()).equals(PNG)).toBe(true)

  expect((await page.request.get(`${origin}/labs/elsa-lab-agrifood/other-12345678.png`)).status()).toBe(404)
  expect((await page.request.get(`${origin}/labs/unknown-lab/agri-12345678.png`)).status()).toBe(404)
  expect((await page.request.get(`${origin}/labs/elsa-lab-agrifood/..%2Flabs.json`)).status()).toBe(404)

  const svgReject = await page.request.post(`${origin}/admin/api/labs/elsa-lab-agrifood/image`, {
    headers: { Origin: origin, Cookie: adminCookie },
    multipart: { file: { name: 'fake.png', mimeType: 'image/png', buffer: SVG } },
  })
  expect(svgReject.status()).toBe(415)
  expect(await svgReject.json()).toEqual({ error: 'unsupported-media-type', field: 'file' })

  const gifReject = await page.request.post(`${origin}/admin/api/labs/elsa-lab-agrifood/image`, {
    headers: { Origin: origin, Cookie: adminCookie },
    multipart: { file: { name: 'anim.gif', mimeType: 'image/gif', buffer: GIF } },
  })
  expect(gifReject.status()).toBe(415)

  const createdHealth = await api(page, adminCookie, 'POST', '/labs', { name: 'ELSA Lab Health' })
  expect(createdHealth.status()).toBe(201)
  const uploadedHealth = await page.request.post(`${origin}/admin/api/labs/elsa-lab-health/image`, {
    headers: { Origin: origin, Cookie: adminCookie },
    multipart: { file: { name: 'health.jpg', mimeType: 'image/jpeg', buffer: JPEG } },
  })
  expect(uploadedHealth.status()).toBe(200)

  const tempLab = await api(page, adminCookie, 'POST', '/labs', { name: 'Temporary Lab' })
  expect(tempLab.status()).toBe(201)
  await page.reload()
  const tempRow = page.locator('.lab-row[data-lab="temporary-lab"]')
  const renameSheet = tempRow.locator('details.account-sheet', { has: page.locator('summary', { hasText: 'Rename' }) })
  await renameSheet.locator('summary').click()
  await renameSheet.locator('input[name="name"]').fill('Temporary Lab Renamed')
  await renameSheet.locator('button[type="submit"]').click()
  await expect(page.locator('.lab-row[data-lab="temporary-lab"] .admin-row-name')).toHaveText('Temporary Lab Renamed')

  await page.locator('.lab-row[data-lab="temporary-lab"]').getByRole('button', { name: 'Archive' }).click()
  await expect(page.locator('.lab-row[data-lab="temporary-lab"] .admin-row-state')).toHaveText('Archived')

  const deleteSheet = page.locator('.lab-row[data-lab="temporary-lab"] details.account-sheet', {
    has: page.locator('summary', { hasText: 'Delete lab' }),
  })
  await deleteSheet.locator('summary').click()
  await deleteSheet.locator('button[type="submit"]').click()
  await expect(page.locator('.lab-row[data-lab="temporary-lab"]')).toHaveCount(0)
})

test('admin assigns Labs to accounts on /admin/accounts, displays Lab next to names, and enforces non-admin 403', async ({ page, browser }) => {
  const { cookie: adminCookie } = await login(page, origin, ADMIN_EMAIL, ADMIN_PASSWORD)
  await page.goto(`${origin}/admin/accounts`)

  const annaRow = page.locator(`.admin-row[data-email="${ANNA.email}"]`)
  await expect(annaRow.locator('.admin-row-lab')).toHaveText('No lab')
  const annaLabSheet = annaRow.locator('details.account-sheet', { has: page.locator('summary', { hasText: 'Set lab' }) })
  await annaLabSheet.locator('summary').click()
  await annaLabSheet.locator('select[name="labId"]').selectOption('elsa-lab-agrifood')
  await annaLabSheet.locator('button[type="submit"]').click()
  await expect(page.locator(`.admin-row[data-email="${ANNA.email}"] .admin-row-lab`)).toHaveText('ELSA Lab Agrifood')

  const bramRow = page.locator(`.admin-row[data-email="${BRAM.email}"]`)
  const bramLabSheet = bramRow.locator('details.account-sheet', { has: page.locator('summary', { hasText: 'Set lab' }) })
  await bramLabSheet.locator('summary').click()
  await bramLabSheet.locator('select[name="labId"]').selectOption('elsa-lab-health')
  await bramLabSheet.locator('button[type="submit"]').click()
  await expect(page.locator(`.admin-row[data-email="${BRAM.email}"] .admin-row-lab`)).toHaveText('ELSA Lab Health')

  const newAccountSheet = page.locator('.admin-toolbar details.account-sheet')
  await newAccountSheet.locator('summary', { hasText: 'New account' }).click()
  await newAccountSheet.getByLabel('Display name').fill('Clara Smit')
  await newAccountSheet.getByLabel('E-mail address', { exact: true }).fill('clara@example.org')
  await newAccountSheet.getByLabel('Password', { exact: true }).fill('claras first password')
  await newAccountSheet.getByLabel('Lab', { exact: true }).selectOption('elsa-lab-agrifood')
  await newAccountSheet.getByRole('button', { name: 'Create' }).click()
  await expect(page.locator('.admin-row[data-email="clara@example.org"] .admin-row-lab')).toHaveText('ELSA Lab Agrifood')

  const deleteInUse = await api(page, adminCookie, 'DELETE', '/labs/elsa-lab-agrifood')
  expect(deleteInUse.status()).toBe(409)
  expect(await deleteInUse.json()).toEqual({ error: 'lab-in-use', accounts: 2, trees: 0 })

  const creatorPage = await (await browser.newContext()).newPage()
  const { cookie: annaCookie } = await login(creatorPage, origin, ANNA.email, ANNA.password)
  expect((await creatorPage.goto(`${origin}/admin/labs`))?.status()).toBe(403)
  expect((await api(creatorPage, annaCookie, 'GET', '/labs')).status()).toBe(403)
  expect((await api(creatorPage, annaCookie, 'POST', '/labs', { name: 'Unauthorized Lab' })).status()).toBe(403)

  await creatorPage.goto(`${origin}/admin/account`)
  await expect(creatorPage.locator('.account-lab')).toContainText('Associated lab: ELSA Lab Agrifood.')
  await expect(creatorPage.locator('.account-lab')).toContainText('Ask your administrator to change your lab.')

  const me = (await (await api(creatorPage, annaCookie, 'GET', '/me')).json()) as { id: string }
  const selfLabPatch = await api(creatorPage, annaCookie, 'PATCH', `/accounts/${me.id}`, { labId: null })
  expect(selfLabPatch.status()).toBe(403)
  expect(await selfLabPatch.json()).toEqual({ error: 'forbidden', field: 'labId' })
  await creatorPage.context().close()
})

test('multi-lab Tree collaboration logo API serves custom logo safely and displays collaborator Labs in editor', async ({ page }) => {
  const { cookie: annaCookie } = await login(page, origin, ANNA.email, ANNA.password)

  const singleState = await api(page, annaCookie, 'GET', '/trees/collab-tree/panel-logo')
  expect(singleState.status()).toBe(200)
  expect(await singleState.json()).toMatchObject({
    participatingLabs: [{ id: 'elsa-lab-agrifood', name: 'ELSA Lab Agrifood' }],
    resolved: { source: 'single-lab', labId: 'elsa-lab-agrifood', needsSelection: false },
  })

  const rejectSingle = await api(page, annaCookie, 'PUT', '/trees/collab-tree/panel-logo', {
    kind: 'lab',
    labId: 'elsa-lab-agrifood',
  })
  expect(rejectSingle.status()).toBe(422)
  expect(await rejectSingle.json()).toMatchObject({ error: 'multi-lab-required' })

  const activeAccounts = (await (await api(page, annaCookie, 'GET', '/accounts')).json()) as {
    id: string
    name: string
    labId: string | null
    labName: string | null
  }[]
  const bram = activeAccounts.find((a) => a.name === BRAM.name)!
  expect(bram.labName).toBe('ELSA Lab Health')

  expect((await api(page, annaCookie, 'PUT', `/trees/collab-tree/collaborators/${bram.id}`)).status()).toBe(200)

  const multiState = await (await api(page, annaCookie, 'GET', '/trees/collab-tree/panel-logo')).json()
  expect(multiState).toMatchObject({
    participatingLabs: [
      { id: 'elsa-lab-agrifood', name: 'ELSA Lab Agrifood' },
      { id: 'elsa-lab-health', name: 'ELSA Lab Health' },
    ],
    resolved: { source: 'multi-lab-fallback', labId: 'elsa-lab-agrifood', needsSelection: true },
  })

  const selected = await api(page, annaCookie, 'PUT', '/trees/collab-tree/panel-logo', {
    kind: 'lab',
    labId: 'elsa-lab-health',
  })
  expect(selected.status()).toBe(200)
  expect(await selected.json()).toMatchObject({
    resolved: { source: 'selected-lab', labId: 'elsa-lab-health', needsSelection: false },
  })

  const badSvgUpload = await page.request.post(`${origin}/admin/api/trees/collab-tree/panel-logo/image`, {
    headers: { Origin: origin, Cookie: annaCookie },
    multipart: { file: { name: 'collage.png', mimeType: 'image/png', buffer: SVG } },
  })
  expect(badSvgUpload.status()).toBe(415)

  const uploaded = await page.request.post(`${origin}/admin/api/trees/collab-tree/panel-logo/image`, {
    headers: { Origin: origin, Cookie: annaCookie },
    multipart: {
      file: { name: 'joint-collage.webp', mimeType: 'image/webp', buffer: WEBP },
      alt: 'Agrifood and Health Collage',
    },
  })
  expect(uploaded.status()).toBe(201)
  const uploadBody = (await uploaded.json()) as {
    panelLogo: { kind: 'custom'; file: string; alt?: string }
    resolved: { source: string; imageHref: string; alt: string; needsSelection: boolean }
  }
  expect(uploadBody.resolved).toEqual({
    source: 'custom-collaboration',
    imageHref: `/admin/api/trees/collab-tree/panel-logo/${uploadBody.panelLogo.file}`,
    alt: 'Agrifood and Health Collage',
    labId: null,
    needsSelection: false,
  })

  const adminPreview = await page.request.get(`${origin}${uploadBody.resolved.imageHref}`, {
    headers: { Cookie: annaCookie },
  })
  expect(adminPreview.status()).toBe(200)
  expect(adminPreview.headers()['content-type']).toBe('image/webp')
  expect(adminPreview.headers()['cache-control']).toBe('no-store')
  expect((await adminPreview.body()).equals(WEBP)).toBe(true)

  const publicUrl = `${origin}/collab-tree/panel-logo/${uploadBody.panelLogo.file}`
  expect((await page.request.get(publicUrl)).status()).toBe(404)

  expect((await api(page, annaCookie, 'PUT', '/trees/collab-tree/published', { published: true })).status()).toBe(200)
  const publicServed = await page.request.get(publicUrl)
  expect(publicServed.status()).toBe(200)
  expect(publicServed.headers()['content-type']).toBe('image/webp')
  expect(publicServed.headers()['x-content-type-options']).toBe('nosniff')
  expect(publicServed.headers()['content-security-policy']).toBe("default-src 'none'; sandbox")
  expect(publicServed.headers()['cache-control']).toBe('public, max-age=3600')
  expect(publicServed.headers()['set-cookie']).toBeUndefined()
  expect((await publicServed.body()).equals(WEBP)).toBe(true)

  await page.goto(`${origin}/admin/trees/collab-tree/start`)
  await page.locator('.panel-sheet > .sheet-open').click()
  await expect(page.locator('.panel-people')).toContainText('Anna de Vries · ELSA Lab Agrifood')
  await expect(page.locator('.panel-people')).toContainText('Bram Jansen · ELSA Lab Health')
})
