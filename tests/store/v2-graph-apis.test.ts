/**
 * V2 knowledge-graph APIs, cross-tree resolution, GraphTopology projection,
 * read-only external target pickers, `?trail=` helpers, and V2 findability
 * tested on a real filesystem `ELSA_DATA_DIR` with zero mocks.
 */
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { GET as publicGraphRoute } from '../../src/app/[lang]/[tree]/graph.json/route.ts'
import { GET as publicNodeDetailRoute } from '../../src/app/[lang]/[tree]/node.json/route.ts'
import { GET as externalTreesRoute } from '../../src/app/[lang]/admin/api/external-targets/route.ts'
import { GET as externalNodesRoute } from '../../src/app/[lang]/admin/api/external-targets/[tree]/nodes/route.ts'
import { GET as adminGraphRoute } from '../../src/app/[lang]/admin/api/trees/[tree]/graph/route.ts'
import { GET as adminNodeRoute } from '../../src/app/[lang]/admin/api/trees/[tree]/nodes/[node]/route.ts'
import { GET as schemaRoute } from '../../src/app/[lang]/schemas/[file]/route.ts'
import { pageGraph, startPageGraph } from '../../src/findability/jsonld.ts'
import { llmsTxt } from '../../src/findability/llms.ts'
import { sitemapXml } from '../../src/findability/sitemap.ts'
import { openStore, type Store } from '../../src/store/index.ts'
import type { Account } from '../../src/store/accounts.ts'
import type { NodeId, TreeId } from '../../src/tree/types.ts'
import {
  entryHref,
  formatTrailParam,
  graphHref,
  MAX_TRAIL_ENTRIES,
  nodeDetailHref,
  parseTrailParam,
  pushTrailEntry,
  resolveBackTarget,
  startPageAddressSet,
  startPageHref,
} from '../../src/url.ts'
import { ADMIN } from './admin.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const repo = path.join(here, '..', '..')
const treesDir = path.join(repo, 'trees')

let dataDir: string
let store: Store
let admin: Account
let creator: Account
let outsider: Account
let creatorCookie: string
let outsiderCookie: string

const prevEnv = {
  ELSA_DATA_DIR: process.env.ELSA_DATA_DIR,
  ELSA_SEED_DIR: process.env.ELSA_SEED_DIR,
  ELSA_ADMIN_EMAIL: process.env.ELSA_ADMIN_EMAIL,
  ELSA_ADMIN_PASSWORD: process.env.ELSA_ADMIN_PASSWORD,
}

const STORE_SYMBOL = Symbol.for('elsa.store')
function resetStoreSingleton(): void {
  delete (globalThis as Record<symbol, unknown>)[STORE_SYMBOL]
}

beforeEach(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  dataDir = await mkdtemp(path.join(tmpdir(), 'elsa-v2-apis-'))
  process.env.ELSA_DATA_DIR = dataDir
  process.env.ELSA_SEED_DIR = treesDir
  process.env.ELSA_ADMIN_EMAIL = ADMIN.ELSA_ADMIN_EMAIL
  process.env.ELSA_ADMIN_PASSWORD = ADMIN.ELSA_ADMIN_PASSWORD
  resetStoreSingleton()

  store = await openStore(dataDir, { ...ADMIN, ELSA_SEED_DIR: treesDir })
  admin = store.accounts.all().find((account) => account.administrator)!
  creator = await store.accounts.create(admin, 'Dr. Maria van Dijk', 'maria@example.org', 'maria-secret-password')
  outsider = await store.accounts.create(admin, 'Jan Jansen', 'jan@example.org', 'jan-secret-password')

  // Create a hidden draft owned by creator that links to published ethics-data-governance:start
  await store.drafts.create(creator, 'hidden-draft', ['en', 'nl'], { en: 'Secret Draft', nl: 'Geheim Concept' })
  await store.drafts.write(creator, 'hidden-draft', 'start', { path: 'title.en', value: 'Secret Start' })
  await store.drafts.write(creator, 'hidden-draft', 'start', { path: 'description.en', value: 'Confidential body.' })
  await store.drafts.write(creator, 'hidden-draft', 'start', { path: 'position', value: { x: 120.456, y: -40.123 } })
  await store.drafts.write(creator, 'hidden-draft', 'start', {
    op: 'add-relation',
    target: 'ethics-data-governance:start',
    label: { en: 'Visit ethics guide', nl: 'Bezoek ethiekgids' },
  })

  creatorCookie = (await store.sessions.start(creator, false)).cookie.split(';')[0]!
  outsiderCookie = (await store.sessions.start(outsider, false)).cookie.split(';')[0]!

  // Reset cached store singleton so route handlers reload from the same populated ELSA_DATA_DIR
  resetStoreSingleton()
})

afterEach(async () => {
  resetStoreSingleton()
  process.env.ELSA_DATA_DIR = prevEnv.ELSA_DATA_DIR
  process.env.ELSA_SEED_DIR = prevEnv.ELSA_SEED_DIR
  process.env.ELSA_ADMIN_EMAIL = prevEnv.ELSA_ADMIN_EMAIL
  process.env.ELSA_ADMIN_PASSWORD = prevEnv.ELSA_ADMIN_PASSWORD
  vi.restoreAllMocks()
  await rm(dataDir, { recursive: true, force: true })
})

describe('Store.resolveCrossTreeTarget (zero existence oracle, live unpublish)', () => {
  test('resolves published step and terminal targets, rejects explanation side-bubbles and missing nodes', () => {
    expect(
      store.resolveCrossTreeTarget({
        treeId: 'ethics-data-governance' as TreeId,
        nodeId: 'start' as NodeId,
      }),
    ).toMatchObject({
      status: 'available',
      treeId: 'ethics-data-governance',
      nodeId: 'start',
      languages: ['en', 'nl'],
      defaultLanguage: 'en',
      themeColours: {
        background: '#f6faf6',
        surface: '#ffffff',
        text: '#1a2b1e',
        accent: '#1b6b3a',
        'accent-secondary': '#2d5a8c',
        onAccent: '#f6faf6',
        onAccentSecondary: '#f6faf6',
      },
    })

    expect(
      store.resolveCrossTreeTarget({
        treeId: 'ethics-data-governance' as TreeId,
        nodeId: 'governance-ready' as NodeId,
      }),
    ).toMatchObject({ status: 'available', nodeId: 'governance-ready' })

    // Explanation side-bubble cannot be targeted directly as a cross-tree step
    expect(
      store.resolveCrossTreeTarget({
        treeId: 'ethics-data-governance' as TreeId,
        nodeId: 'farm-data-rights' as NodeId,
      }),
    ).toEqual({
      status: 'unavailable',
      treeId: 'ethics-data-governance',
      nodeId: 'farm-data-rights',
      reason: 'node-not-found',
    })

    expect(
      store.resolveCrossTreeTarget({
        treeId: 'ethics-data-governance' as TreeId,
        nodeId: 'does-not-exist' as NodeId,
      }),
    ).toEqual({
      status: 'unavailable',
      treeId: 'ethics-data-governance',
      nodeId: 'does-not-exist',
      reason: 'node-not-found',
    })
  })

  test('hidden draft, nonexistent tree, and reserved id all return identical tree-not-found (no existence oracle)', async () => {
    for (const id of ['hidden-draft', 'nonexistent-tree', 'admin', 'labs']) {
      expect(
        store.resolveCrossTreeTarget({ treeId: id as TreeId, nodeId: 'start' as NodeId }),
        id,
      ).toEqual({
        status: 'unavailable',
        treeId: id,
        nodeId: 'start',
        reason: 'tree-not-found',
      })
    }

    // Live mid-session unpublish flips availability immediately
    await store.drafts.publish(admin, 'ethics-data-governance', false)
    expect(
      store.resolveCrossTreeTarget({
        treeId: 'ethics-data-governance' as TreeId,
        nodeId: 'start' as NodeId,
      }),
    ).toEqual({
      status: 'unavailable',
      treeId: 'ethics-data-governance',
      nodeId: 'start',
      reason: 'tree-not-found',
    })
  })
})

describe('Store.graphTopology & public /<tree-id>/graph.json route', () => {
  test('projects lightweight topology without descriptions, sources, explainers, or explanation nodes', async () => {
    const topo = store.graphTopology('ai-act-applicability-agrifood')!
    expect(topo.format).toBe('elsa-graph-topology/1')
    expect(topo.treeId).toBe('ai-act-applicability-agrifood')
    expect(topo.hasStartPage).toBe(true)
    // 9 step + 4 terminal = 13 main nodes; all 49 explanation nodes excluded from top-level nodes
    expect(topo.nodes).toHaveLength(13)
    const annexNode = topo.nodes.find((n) => n.id === 'annex-i-legislation')!
    expect(annexNode.optionCount).toBe(20)
    expect(annexNode.options).toHaveLength(20)
    expect(annexNode.options[0]).toMatchObject({ index: 0, target: expect.any(String), title: expect.any(Object) })
    expect(annexNode.hasMainImage).toBe(true)
    expect(annexNode.mainImageFile).toBeTruthy()
    expect(topo.nodes.some((n) => n.id === 'annex-i-toys')).toBe(false)

    const serialised = JSON.stringify(topo)
    expect(serialised).not.toContain('"description"')
    expect(serialised).not.toContain('"explainers"')
    expect(serialised).not.toContain('"sources"')

    const liveExt = topo.edges.filter((e) => e.target.kind === 'external')
    expect(liveExt).toHaveLength(2)
    for (const edge of liveExt) {
      expect(edge.target).toMatchObject({
        kind: 'external',
        status: 'available',
        languages: ['en', 'nl'],
        defaultLanguage: 'en',
        themeColours: {
          background: '#f6faf6',
          surface: '#ffffff',
          text: '#1a2b1e',
          accent: '#1b6b3a',
          'accent-secondary': '#2d5a8c',
          onAccent: '#f6faf6',
          onAccentSecondary: '#f6faf6',
        },
      })
    }

    // Live unpublish flips external edge status to unavailable and drops target titles & themeColours
    await store.drafts.publish(admin, 'ethics-data-governance', false)
    const afterUnpublish = store.graphTopology('ai-act-applicability-agrifood')!
    const ext = afterUnpublish.edges.filter((e) => e.target.kind === 'external')
    expect(ext).toHaveLength(2)
    for (const edge of ext) {
      expect(edge.target).toMatchObject({ kind: 'external', status: 'unavailable' })
      expect(edge.target).not.toHaveProperty('treeTitle')
      expect(edge.target).not.toHaveProperty('nodeTitle')
      expect(edge.target).not.toHaveProperty('themeColours')
      expect(edge.target).not.toHaveProperty('languages')
      expect(edge.target).not.toHaveProperty('defaultLanguage')
    }
  })

  test('GET /<tree-id>/graph.json serves published topology with CORS, 60s cache, zero cookies, and 404 for hidden/unknown', async () => {
    const ok = await publicGraphRoute(new Request('http://localhost/ethics-data-governance/graph.json'), {
      params: Promise.resolve({ lang: 'en', tree: 'ethics-data-governance' }),
    })
    expect(ok.status).toBe(200)
    expect(ok.headers.get('content-type')).toBe('application/json; charset=utf-8')
    expect(ok.headers.get('cache-control')).toBe('public, max-age=60')
    expect(ok.headers.get('access-control-allow-origin')).toBe('*')
    expect(ok.headers.get('x-content-type-options')).toBe('nosniff')
    expect(ok.headers.get('set-cookie')).toBeNull()
    const body = await ok.json()
    expect(body).toMatchObject({
      format: 'elsa-graph-topology/1',
      treeId: 'ethics-data-governance',
      bubbleShape: { seed: 42, style: 'organic' },
      hasStartPage: true,
    })

    for (const hiddenOrMissing of ['hidden-draft', 'no-such-tree']) {
      const missing = await publicGraphRoute(new Request(`http://localhost/${hiddenOrMissing}/graph.json`), {
        params: Promise.resolve({ lang: 'en', tree: hiddenOrMissing }),
      })
      expect(missing.status, hiddenOrMissing).toBe(404)
      expect(missing.headers.get('set-cookie')).toBeNull()
    }
  })

  test('GET /<tree-id>/node.json?id=<node-id> serves single-Node detail with asides & externalTargets, zero cookies, and 404 for hidden/unknown/explanation', async () => {
    expect(nodeDetailHref('ai-act-applicability-agrifood', 'high-risk')).toBe(
      '/ai-act-applicability-agrifood/node.json?id=high-risk',
    )

    const ok = await publicNodeDetailRoute(
      new Request('http://localhost/ai-act-applicability-agrifood/node.json?id=high-risk'),
      { params: Promise.resolve({ lang: 'en', tree: 'ai-act-applicability-agrifood' }) },
    )
    expect(ok.status).toBe(200)
    expect(ok.headers.get('content-type')).toBe('application/json; charset=utf-8')
    expect(ok.headers.get('cache-control')).toBe('public, max-age=60')
    expect(ok.headers.get('access-control-allow-origin')).toBe('*')
    expect(ok.headers.get('x-content-type-options')).toBe('nosniff')
    expect(ok.headers.get('set-cookie')).toBeNull()

    const detail = await ok.json()
    expect(detail).toMatchObject({
      format: 'elsa-graph-node/1',
      treeId: 'ai-act-applicability-agrifood',
      node: { id: 'high-risk', kind: 'step' },
    })
    expect(detail.externalTargets['ethics-data-governance:start']).toMatchObject({
      status: 'available',
      treeId: 'ethics-data-governance',
      nodeId: 'start',
    })

    const withAsides = await publicNodeDetailRoute(
      new Request('http://localhost/ai-act-applicability-agrifood/node.json?id=annex-i-legislation'),
      { params: Promise.resolve({ lang: 'en', tree: 'ai-act-applicability-agrifood' }) },
    )
    expect(withAsides.status).toBe(200)
    const asidePayload = await withAsides.json()
    expect(Object.keys(asidePayload.asides).length).toBe(20)

    const cases: Array<[string, string]> = [
      ['hidden-draft', 'start'],
      ['no-such-tree', 'start'],
      ['ethics-data-governance', 'farm-data-rights'],
      ['ethics-data-governance', 'missing-node'],
      ['ethics-data-governance', ''],
    ]
    for (const [tree, id] of cases) {
      const url = id ? `http://localhost/${tree}/node.json?id=${encodeURIComponent(id)}` : `http://localhost/${tree}/node.json`
      const missing = await publicNodeDetailRoute(new Request(url), {
        params: Promise.resolve({ lang: 'en', tree }),
      })
      expect(missing.status, `${tree}:${id}`).toBe(404)
      expect(missing.headers.get('set-cookie')).toBeNull()
    }
  })

  test('GET /admin/api/trees/<t>/nodes/<n> emits NodeDetailPayload fields alongside violations & titles with auth + RBAC', async () => {
    const unauth = await adminNodeRoute(
      new Request('http://localhost/admin/api/trees/hidden-draft/nodes/start'),
      { params: Promise.resolve({ tree: 'hidden-draft', node: 'start' }) },
    )
    expect(unauth.status).toBe(401)

    const forbidden = await adminNodeRoute(
      new Request('http://localhost/admin/api/trees/hidden-draft/nodes/start', {
        headers: { cookie: outsiderCookie },
      }),
      { params: Promise.resolve({ tree: 'hidden-draft', node: 'start' }) },
    )
    expect(forbidden.status).toBe(403)

    const allowed = await adminNodeRoute(
      new Request('http://localhost/admin/api/trees/hidden-draft/nodes/start', {
        headers: { cookie: creatorCookie },
      }),
      { params: Promise.resolve({ tree: 'hidden-draft', node: 'start' }) },
    )
    expect(allowed.status).toBe(200)
    expect(allowed.headers.get('cache-control')).toBe('no-store')
    expect(allowed.headers.get('x-robots-tag')).toBe('noindex, nofollow')
    const payload = await allowed.json()
    expect(payload).toMatchObject({
      format: 'elsa-graph-node/1',
      treeId: 'hidden-draft',
      node: { id: 'start' },
      asides: {},
      violations: expect.any(Array),
      titles: expect.any(Object),
    })
    expect(payload.externalTargets['ethics-data-governance:start']).toMatchObject({
      status: 'available',
      treeId: 'ethics-data-governance',
    })
  })
})

describe('GET /schemas/elsa-graph-1.json', () => {
  test('serves elsa-graph-1.json with application/schema+json and MIT licence, and 404 for legacy elsa-tree-9.json', async () => {
    const ok = await schemaRoute(new Request('http://localhost/schemas/elsa-graph-1.json'), {
      params: Promise.resolve({ lang: 'en', file: 'elsa-graph-1.json' }),
    })
    expect(ok.status).toBe(200)
    expect(ok.headers.get('content-type')).toBe('application/schema+json; charset=utf-8')
    expect(ok.headers.get('link')).toContain('https://opensource.org/license/mit')
    expect(ok.headers.get('access-control-allow-origin')).toBe('*')
    expect(ok.headers.get('set-cookie')).toBeNull()
    const schema = await ok.json()
    expect(schema.title).toContain('elsa-graph/1')

    const legacy = await schemaRoute(new Request('http://localhost/schemas/elsa-tree-9.json'), {
      params: Promise.resolve({ lang: 'en', file: 'elsa-tree-9.json' }),
    })
    expect(legacy.status).toBe(404)
  })
})

describe('Admin draft graph & read-only external target picker APIs', () => {
  test('GET /admin/api/trees/<t>/graph requires auth + read permission and serves draft topology with ADMIN_HEADERS', async () => {
    const unauth = await adminGraphRoute(new Request('http://localhost/admin/api/trees/hidden-draft/graph'), {
      params: Promise.resolve({ tree: 'hidden-draft' }),
    })
    expect(unauth.status).toBe(401)

    const forbidden = await adminGraphRoute(
      new Request('http://localhost/admin/api/trees/hidden-draft/graph', { headers: { cookie: outsiderCookie } }),
      { params: Promise.resolve({ tree: 'hidden-draft' }) },
    )
    expect(forbidden.status).toBe(403)

    const allowed = await adminGraphRoute(
      new Request('http://localhost/admin/api/trees/hidden-draft/graph', { headers: { cookie: creatorCookie } }),
      { params: Promise.resolve({ tree: 'hidden-draft' }) },
    )
    expect(allowed.status).toBe(200)
    expect(allowed.headers.get('cache-control')).toBe('no-store')
    expect(allowed.headers.get('x-robots-tag')).toBe('noindex, nofollow')
    const topo = await allowed.json()
    expect(topo.treeId).toBe('hidden-draft')
    expect(topo.nodes[0].position).toEqual({ x: 120.46, y: -40.12 })
    expect(topo.edges[0].target).toMatchObject({
      kind: 'external',
      ref: 'ethics-data-governance:start',
      status: 'available',
    })
  })

  test('GET /admin/api/external-targets and /<t>/nodes list servable published trees/nodes only and never leak hidden drafts or emails', async () => {
    const unauth = await externalTreesRoute(new Request('http://localhost/admin/api/external-targets'))
    expect(unauth.status).toBe(401)

    const res = await externalTreesRoute(
      new Request('http://localhost/admin/api/external-targets?exclude=ai-act-example', {
        headers: { cookie: outsiderCookie },
      }),
    )
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(res.headers.get('x-robots-tag')).toBe('noindex, nofollow')
    const text = await res.text()
    expect(text).not.toContain('hidden-draft')
    expect(text).not.toContain('maria@example.org')
    expect(text).not.toContain(ADMIN.ELSA_ADMIN_EMAIL)
    const { trees } = JSON.parse(text) as { trees: Array<{ treeId: string; nodeCount: number; labs: unknown[] }> }
    expect(trees.map((t) => t.treeId)).toEqual(['ai-act-applicability-agrifood', 'ethics-data-governance'])
    expect(trees[0]!.nodeCount).toBe(13)
    expect(trees[1]!.nodeCount).toBe(5)
    expect(trees[0]!.labs).toEqual([])

    // Nodes of published tree: only step + terminal (no explanation side-bubbles)
    const nodesRes = await externalNodesRoute(
      new Request('http://localhost/admin/api/external-targets/ethics-data-governance/nodes', {
        headers: { cookie: outsiderCookie },
      }),
      { params: Promise.resolve({ tree: 'ethics-data-governance' }) },
    )
    expect(nodesRes.status).toBe(200)
    const payload = await nodesRes.json()
    expect(payload.nodes.map((n: { nodeId: string }) => n.nodeId)).toEqual([
      'start',
      'data-quality-bias',
      'transparency-consent',
      'governance-ready',
      'ethics-review-required',
    ])

    // Hidden draft returns 404 (never leaked to another authenticated creator)
    const hiddenRes = await externalNodesRoute(
      new Request('http://localhost/admin/api/external-targets/hidden-draft/nodes', {
        headers: { cookie: outsiderCookie },
      }),
      { params: Promise.resolve({ tree: 'hidden-draft' }) },
    )
    expect(hiddenRes.status).toBe(404)
  })
})

describe('V2 URL trail helpers & findability with startPage and cross-tree links', () => {
  test('parseTrailParam drops malformed tokens and pushTrailEntry evicts oldest beyond MAX_TRAIL_ENTRIES', () => {
    expect(parseTrailParam('ai-act-example:start,BAD_TOKEN,ethics-data-governance:start,a:b:c')).toEqual([
      { treeId: 'ai-act-example', nodeId: 'start' },
      { treeId: 'ethics-data-governance', nodeId: 'start' },
    ])

    let trail = parseTrailParam('')
    for (let i = 0; i < MAX_TRAIL_ENTRIES + 5; i += 1) {
      trail = pushTrailEntry(trail, { treeId: 'tree-a' as TreeId, nodeId: `n-${i}` as NodeId })
    }
    expect(trail).toHaveLength(MAX_TRAIL_ENTRIES)
    expect(trail[0]!.nodeId).toBe('n-5')
    expect(trail.at(-1)!.nodeId).toBe(`n-${MAX_TRAIL_ENTRIES + 4}`)
    expect(formatTrailParam(trail).split(',')).toHaveLength(MAX_TRAIL_ENTRIES)
  })

  test('resolveBackTarget scans newest-to-oldest and skips unpublished trees safely', async () => {
    await store.drafts.publish(admin, 'ethics-data-governance', false)
    const trail = parseTrailParam('ai-act-applicability-agrifood:start,ethics-data-governance:start,missing-tree:x')
    const back = resolveBackTarget(trail, store.resolveCrossTreeTarget)
    expect(back).not.toBeNull()
    expect(back!.target).toEqual({ treeId: 'ai-act-applicability-agrifood', nodeId: 'start' })
    expect(back!.remainingTrail).toEqual([])
  })

  test('startPage URLs, sitemap.xml, llms.txt, and JSON-LD handle startPage and live cross-tree answers', async () => {
    const base = new URL('https://elsa.example.org')
    const agri = store.published('ai-act-applicability-agrifood')!
    const example = store.published('ai-act-example')!

    expect(startPageHref(agri, 'en')).toBe('/ai-act-applicability-agrifood')
    expect(startPageHref(agri, 'nl')).toBe('/ai-act-applicability-agrifood?lang=nl')
    expect(entryHref(agri, 'en')).toBe('/ai-act-applicability-agrifood')
    expect(entryHref(example, 'en')).toBe('/ai-act-example/start')
    expect(graphHref(agri.id)).toBe('/ai-act-applicability-agrifood/graph.json')

    const startAddresses = startPageAddressSet(agri, base)
    expect(startAddresses.addresses.map((a) => a.url)).toEqual([
      'https://elsa.example.org/ai-act-applicability-agrifood',
      'https://elsa.example.org/ai-act-applicability-agrifood?lang=nl',
    ])

    // sitemap includes Starting Page canonical URLs before Node URLs
    const xml = sitemapXml([agri], base)
    expect(xml).toContain('<loc>https://elsa.example.org/ai-act-applicability-agrifood</loc>')
    expect(xml).toContain('<loc>https://elsa.example.org/ai-act-applicability-agrifood?lang=nl</loc>')

    // llms.txt links agri to its Starting Page and lists graph.json + elsa-graph-1.json
    const rootNode = (await agri.getNode('start'))!
    const llms = llmsTxt([{ tree: agri, rootDescription: rootNode.description.en! }], base)
    expect(llms).toContain('(https://elsa.example.org/ai-act-applicability-agrifood)')
    expect(llms).toContain('(https://elsa.example.org/ai-act-applicability-agrifood/graph.json)')
    expect(llms).toContain('(https://elsa.example.org/schemas/elsa-graph-1.json)')

    // JSON-LD puts Dataset on Starting Page when startPage is enabled, NOT on root Node
    const startGraph = await startPageGraph(agri, rootNode, 'en', base)
    expect(startGraph['@graph'].some((item) => item['@type'] === 'Dataset')).toBe(true)
    const rootGraph = await pageGraph(agri, rootNode, 'en', base, store.resolveCrossTreeTarget)
    expect(rootGraph['@graph'].some((item) => item['@type'] === 'Dataset')).toBe(false)

    // Cross-tree relation on high-risk appears in suggestedAnswer when target is published, omitted when unpublished
    const highRisk = (await agri.getNode('high-risk'))!
    const withPortal = await pageGraph(agri, highRisk, 'en', base, store.resolveCrossTreeTarget)
    const pageWithPortal = withPortal['@graph'].find((e) => e['@type'] === 'WebPage')!
    expect(pageWithPortal.mainEntity!.suggestedAnswer.some((a) => a.url === 'https://elsa.example.org/ethics-data-governance/start')).toBe(true)

    await store.drafts.publish(admin, 'ethics-data-governance', false)
    const withoutPortal = await pageGraph(agri, highRisk, 'en', base, store.resolveCrossTreeTarget)
    const pageWithoutPortal = withoutPortal['@graph'].find((e) => e['@type'] === 'WebPage')!
    expect(pageWithoutPortal.mainEntity!.suggestedAnswer.some((a) => a.url.includes('ethics-data-governance'))).toBe(false)
  })
})
