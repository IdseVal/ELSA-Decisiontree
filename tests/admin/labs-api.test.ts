import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'
import { store } from '../../src/config.ts'
import type { Account } from '../../src/store/accounts.ts'
import type { Store } from '../../src/store/index.ts'
import { ADMIN_EMAIL, ADMIN_PASSWORD } from '../store/admin.ts'
import { GIF, JPEG, PNG, SVG, WEBP } from '../store/pictures.ts'

vi.setConfig({ testTimeout: 30_000 })

const HOST = 'http://127.0.0.1:3000'
type Handler = (request: Request, context: { params: Promise<Record<string, string>> }) => Promise<Response>

let data: string
let opened: Store
let admin: Account
let anna: Account
let bram: Account
let outsider: Account
const cookies: Record<string, string> = {}

let routes: {
  labs: Record<string, Handler>
  lab: Record<string, Handler>
  labImage: Record<string, Handler>
  publicLabImage: Record<string, Handler>
  panelLogo: Record<string, Handler>
  panelLogoImage: Record<string, Handler>
  adminPanelLogoFile: Record<string, Handler>
  publicPanelLogoFile: Record<string, Handler>
}

beforeAll(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  data = await mkdtemp(path.join(tmpdir(), 'elsa-labs-api-'))
  process.env.ELSA_DATA_DIR = data
  process.env.ELSA_ADMIN_EMAIL = ADMIN_EMAIL
  process.env.ELSA_ADMIN_PASSWORD = ADMIN_PASSWORD
  process.env.ELSA_SEED_DIR = data
  delete process.env.ELSA_BASE_URL
  delete (globalThis as Record<symbol, unknown>)[Symbol.for('elsa.store')]
  opened = await store()
  admin = opened.accounts.all().find((account) => account.administrator)!
  anna = await opened.accounts.create(admin, 'Anna', 'anna@example.org', 'annas first password')
  bram = await opened.accounts.create(admin, 'Bram', 'bram@example.org', 'brams first password')
  outsider = await opened.accounts.create(admin, 'Outsider', 'outsider@example.org', 'outsiders first password')
  for (const [role, account] of [
    ['admin', admin],
    ['anna', anna],
    ['bram', bram],
    ['outsider', outsider],
  ] as const) {
    cookies[role] = (await opened.sessions.start(account, true)).cookie.split(';')[0]!
  }

  routes = {
    labs: (await import('../../src/app/[lang]/admin/api/labs/route.ts')) as unknown as Record<string, Handler>,
    lab: (await import('../../src/app/[lang]/admin/api/labs/[id]/route.ts')) as unknown as Record<string, Handler>,
    labImage: (await import('../../src/app/[lang]/admin/api/labs/[id]/image/route.ts')) as unknown as Record<string, Handler>,
    publicLabImage: (await import('../../src/app/[lang]/labs/[lab]/[file]/route.ts')) as unknown as Record<string, Handler>,
    panelLogo: (await import('../../src/app/[lang]/admin/api/trees/[tree]/panel-logo/route.ts')) as unknown as Record<string, Handler>,
    panelLogoImage: (await import('../../src/app/[lang]/admin/api/trees/[tree]/panel-logo/image/route.ts')) as unknown as Record<string, Handler>,
    adminPanelLogoFile: (await import('../../src/app/[lang]/admin/api/trees/[tree]/panel-logo/[file]/route.ts')) as unknown as Record<string, Handler>,
    publicPanelLogoFile: (await import('../../src/app/[lang]/[tree]/panel-logo/[file]/route.ts')) as unknown as Record<string, Handler>,
  }
})

afterAll(async () => {
  vi.restoreAllMocks()
  await rm(data, { recursive: true, force: true })
})

function call(
  handler: Handler,
  method: string,
  params: Record<string, string>,
  { role, body, csrf = true }: { role: string | null; body?: unknown; csrf?: boolean } = { role: null },
): Promise<Response> {
  const isForm = body instanceof FormData
  const request = new Request(`${HOST}/test`, {
    method,
    headers: {
      Host: '127.0.0.1:3000',
      ...(csrf ? { 'Sec-Fetch-Site': 'same-origin' } : {}),
      ...(role ? { Cookie: cookies[role]! } : {}),
      ...(body === undefined || isForm ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  })
  return handler(request, { params: Promise.resolve(params) })
}

function formUpload(bytes: Uint8Array, name: string, alt?: string): FormData {
  const form = new FormData()
  form.set('file', new Blob([bytes as Uint8Array<ArrayBuffer>]), name)
  if (alt !== undefined) form.set('alt', alt)
  return form
}

describe('Admin Lab API and public Lab image route', () => {
  test('enforces auth, admin-only 403, CSRF 403, CRUD, upload validation, and public serving headers', async () => {
    expect((await call(routes.labs.GET!, 'GET', {}, { role: null })).status).toBe(401)
    expect((await call(routes.labs.GET!, 'GET', {}, { role: 'anna' })).status).toBe(403)
    expect((await call(routes.labs.POST!, 'POST', {}, { role: 'admin', body: { name: 'Lab' }, csrf: false })).status).toBe(403)

    const created = await call(routes.labs.POST!, 'POST', {}, { role: 'admin', body: { name: 'ELSA Lab Agrifood' } })
    expect(created.status).toBe(201)
    expect(created.headers.get('cache-control')).toBe('no-store')
    expect(created.headers.get('x-robots-tag')).toBe('noindex, nofollow')
    const agri = (await created.json()) as { id: string; name: string }
    expect(agri.id).toBe('elsa-lab-agrifood')

    const badSvg = await call(routes.labImage.POST!, 'POST', { id: agri.id }, { role: 'admin', body: formUpload(SVG, 'logo.png') })
    expect(badSvg.status).toBe(415)
    expect(await badSvg.json()).toEqual({ error: 'unsupported-media-type', field: 'file' })

    const badGif = await call(routes.labImage.POST!, 'POST', { id: agri.id }, { role: 'admin', body: formUpload(GIF, 'logo.gif') })
    expect(badGif.status).toBe(415)

    const uploaded = await call(routes.labImage.POST!, 'POST', { id: agri.id }, { role: 'admin', body: formUpload(PNG, 'agri.png') })
    expect(uploaded.status).toBe(200)
    const agriWithLogo = (await uploaded.json()) as { image: string; imageHref: string }
    expect(agriWithLogo.imageHref).toBe(`/labs/${agri.id}/${agriWithLogo.image}`)

    const publicImg = await call(routes.publicLabImage.GET!, 'GET', { lang: 'en', lab: agri.id, file: agriWithLogo.image })
    expect(publicImg.status).toBe(200)
    expect(publicImg.headers.get('content-type')).toBe('image/png')
    expect(publicImg.headers.get('x-content-type-options')).toBe('nosniff')
    expect(publicImg.headers.get('content-security-policy')).toBe("default-src 'none'; sandbox")
    expect(publicImg.headers.get('cache-control')).toBe('public, max-age=3600')
    expect(publicImg.headers.get('set-cookie')).toBeNull()
    expect(Buffer.from(await publicImg.arrayBuffer()).equals(PNG)).toBe(true)

    expect((await call(routes.publicLabImage.GET!, 'GET', { lang: 'en', lab: agri.id, file: '../labs.json' })).status).toBe(404)
    expect((await call(routes.publicLabImage.GET!, 'GET', { lang: 'en', lab: agri.id, file: 'unreferenced-12345678.png' })).status).toBe(404)

    const healthRes = await call(routes.labs.POST!, 'POST', {}, { role: 'admin', body: { name: 'ELSA Lab Health' } })
    const health = (await healthRes.json()) as { id: string }
    await call(routes.labImage.POST!, 'POST', { id: health.id }, { role: 'admin', body: formUpload(JPEG, 'health.jpg') })

    await opened.accounts.update(admin, anna.id, { labId: agri.id })
    await opened.accounts.update(admin, bram.id, { labId: health.id })

    const inUseDelete = await call(routes.lab.DELETE!, 'DELETE', { id: agri.id }, { role: 'admin' })
    expect(inUseDelete.status).toBe(409)
    expect(await inUseDelete.json()).toEqual({ error: 'lab-in-use', accounts: 1, trees: 0 })

    const list = await call(routes.labs.GET!, 'GET', {}, { role: 'admin' })
    expect(list.status).toBe(200)
    const allLabs = (await list.json()) as { id: string; accountCount: number }[]
    expect(allLabs).toHaveLength(2)
    expect(allLabs.find((l) => l.id === agri.id)?.accountCount).toBe(1)
  })
})

describe('Multi-lab Tree collaboration logo API and public/admin serving routes', () => {
  test('enforces role permissions, multi-lab rules, custom upload serving, and hidden-tree 404 isolation', async () => {
    await opened.drafts.create(anna, 'multi-tree', ['en'], { en: 'Multi Lab' })
    await opened.drafts.addCollaborator(anna, 'multi-tree', bram.id)

    expect((await call(routes.panelLogo.GET!, 'GET', { tree: 'multi-tree' }, { role: null })).status).toBe(401)
    expect((await call(routes.panelLogo.GET!, 'GET', { tree: 'multi-tree' }, { role: 'outsider' })).status).toBe(403)
    expect((await call(routes.panelLogo.PUT!, 'PUT', { tree: 'multi-tree' }, { role: 'outsider', body: { kind: 'auto' } })).status).toBe(403)

    const chosen = await call(routes.panelLogo.PUT!, 'PUT', { tree: 'multi-tree' }, {
      role: 'bram',
      body: { kind: 'lab', labId: 'elsa-lab-health' },
    })
    expect(chosen.status).toBe(200)
    expect(await chosen.json()).toMatchObject({
      panelLogo: { kind: 'lab', labId: 'elsa-lab-health' },
      resolved: { source: 'selected-lab', labId: 'elsa-lab-health', needsSelection: false },
    })

    const uploaded = await call(routes.panelLogoImage.POST!, 'POST', { tree: 'multi-tree' }, {
      role: 'anna',
      body: formUpload(WEBP, 'collage.webp', 'Two Labs Collage'),
    })
    expect(uploaded.status).toBe(201)
    const state = (await uploaded.json()) as { panelLogo: { kind: 'custom'; file: string; alt?: string } }
    const file = state.panelLogo.file

    const adminPreview = await call(routes.adminPanelLogoFile.GET!, 'GET', { tree: 'multi-tree', file }, { role: 'bram' })
    expect(adminPreview.status).toBe(200)
    expect(adminPreview.headers.get('content-type')).toBe('image/webp')
    expect(adminPreview.headers.get('cache-control')).toBe('no-store')

    expect((await call(routes.adminPanelLogoFile.GET!, 'GET', { tree: 'multi-tree', file }, { role: 'outsider' })).status).toBe(403)
    expect((await call(routes.publicPanelLogoFile.GET!, 'GET', { lang: 'en', tree: 'multi-tree', file })).status).toBe(404)

    await opened.drafts.publish(anna, 'multi-tree', true)
    const pub = await call(routes.publicPanelLogoFile.GET!, 'GET', { lang: 'en', tree: 'multi-tree', file })
    expect(pub.status).toBe(200)
    expect(pub.headers.get('content-type')).toBe('image/webp')
    expect(pub.headers.get('x-content-type-options')).toBe('nosniff')
    expect(pub.headers.get('content-security-policy')).toBe("default-src 'none'; sandbox")
    expect(pub.headers.get('cache-control')).toBe('public, max-age=3600')
    expect(pub.headers.get('set-cookie')).toBeNull()
    expect(Buffer.from(await pub.arrayBuffer()).equals(WEBP)).toBe(true)
  })
})
