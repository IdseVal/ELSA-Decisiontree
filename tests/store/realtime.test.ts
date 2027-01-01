/**
 * Real-`ELSA_DATA_DIR` integration tests for V2.1 real-time co-editing broker,
 * SSE stream route (`GET /admin/api/trees/[tree]/events`), presence route
 * (`POST /admin/api/trees/[tree]/presence`), store hooks, proxy headers,
 * and L3 static privacy checks (docs/specs/realtime-coediting.md).
 */
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { PATCH as patchAccountRoute } from '../../src/app/[lang]/admin/api/accounts/[id]/route.ts'
import { POST as logoutRoute } from '../../src/app/[lang]/admin/api/logout/route.ts'
import { DELETE as removeCollaboratorRoute } from '../../src/app/[lang]/admin/api/trees/[tree]/collaborators/[account]/route.ts'
import { GET as eventsRoute } from '../../src/app/[lang]/admin/api/trees/[tree]/events/route.ts'
import { POST as createNodeRoute } from '../../src/app/[lang]/admin/api/trees/[tree]/nodes/route.ts'
import { DELETE as deleteNodeRoute, PATCH as patchNodeRoute } from '../../src/app/[lang]/admin/api/trees/[tree]/nodes/[node]/route.ts'
import { POST as presenceRoute } from '../../src/app/[lang]/admin/api/trees/[tree]/presence/route.ts'
import { PUT as publishRoute } from '../../src/app/[lang]/admin/api/trees/[tree]/published/route.ts'
import { DELETE as deleteTreeRoute, PATCH as patchManifestRoute } from '../../src/app/[lang]/admin/api/trees/[tree]/route.ts'
import { proxy } from '../../src/proxy.ts'
import type { Account } from '../../src/store/accounts.ts'
import { openStore, type Store } from '../../src/store/index.ts'
import {
  encodeSseFrame,
  MANIFEST_PRESENCE_NODE_ID,
  MAX_CONNECTIONS_PER_ACCOUNT_PER_TREE,
  MAX_CONNECTIONS_PER_ACCOUNT_TOTAL,
  MAX_PRESENCE_BODY_BYTES,
  openRealtimeBroker,
  parseClientId,
  PRESENCE_TTL_MS,
  RING_BUFFER_SIZE,
  toActorSummary,
  TooManyConnectionsError,
  type ClientId,
  type RealtimeEvent,
} from '../../src/store/realtime.ts'
import { ADMIN } from './admin.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const srcDir = path.join(here, '..', '..', 'src')

const STORE_SYMBOL = Symbol.for('elsa.store')
const RESOLVED_STORE_SYMBOL = Symbol.for('elsa.store.resolved')
const SHUTDOWN_HOOK_SYMBOL = Symbol.for('elsa.realtime.shutdown')
const SHUTTING_DOWN_SYMBOL = Symbol.for('elsa.shuttingDown')
function resetStoreSingleton(): void {
  const existing = (globalThis as Record<symbol, unknown>)[STORE_SYMBOL] as Promise<Store> | undefined
  if (existing) {
    void existing.then((s) => s.realtime.dispose()).catch(() => undefined)
  }
  delete (globalThis as Record<symbol, unknown>)[STORE_SYMBOL]
  delete (globalThis as Record<symbol, unknown>)[RESOLVED_STORE_SYMBOL]
  delete (globalThis as Record<symbol, unknown>)[SHUTTING_DOWN_SYMBOL]
}

interface ParsedFrame {
  id: string | null
  event: string | null
  data: RealtimeEvent | null
  raw: string
}

class SseReader {
  private readonly reader: ReadableStreamDefaultReader<Uint8Array>
  private readonly decoder = new TextDecoder()
  private buffer = ''
  readonly rawChunks: string[] = []

  constructor(response: Response) {
    this.reader = response.body!.getReader()
  }

  async nextFrame(timeoutMs = 3_000): Promise<ParsedFrame | null> {
    const deadline = Date.now() + timeoutMs
    for (;;) {
      const boundary = this.buffer.indexOf('\n\n')
      if (boundary >= 0) {
        const block = this.buffer.slice(0, boundary)
        this.buffer = this.buffer.slice(boundary + 2)
        return parseBlock(block)
      }
      const remaining = deadline - Date.now()
      if (remaining <= 0) throw new Error(`Timed out waiting for SSE frame. Buffer=${JSON.stringify(this.buffer)}`)
      const result = await Promise.race([
        this.reader.read(),
        new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), remaining)),
      ])
      if (result === 'timeout') {
        throw new Error(`Timed out reading SSE stream. Buffer=${JSON.stringify(this.buffer)}`)
      }
      if (result.done) return null
      const text = this.decoder.decode(result.value, { stream: true })
      this.rawChunks.push(text)
      this.buffer += text
    }
  }

  async close(): Promise<void> {
    await this.reader.cancel().catch(() => undefined)
  }
}

function parseBlock(block: string): ParsedFrame {
  let id: string | null = null
  let event: string | null = null
  const dataLines: string[] = []
  for (const line of block.split('\n')) {
    if (line.startsWith(':')) continue
    if (line.startsWith('id:')) id = line.slice(3).trim()
    else if (line.startsWith('event:')) event = line.slice(6).trim()
    else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
  }
  const dataStr = dataLines.join('\n')
  return {
    id,
    event,
    data: dataStr ? (JSON.parse(dataStr) as RealtimeEvent) : null,
    raw: block,
  }
}

describe('RealtimeBroker unit invariants (clock, ring buffer, presence dedup/TTL, caps, privacy)', () => {
  test('proof-before-trust: encodeSseFrame refuses forbidden account keys and omits id on presence/revoked', () => {
    const poisoned = {
      type: 'draft-updated',
      treeId: 'demo',
      revision: 1,
      scope: 'node-field',
      actor: { id: 'a1', name: 'Anna', email: 'anna@example.org' },
      originClientId: null,
      changedNodeIds: [],
      deletedNodeIds: [],
      nodes: {},
      violationsByNode: {},
      tree: { advisory: 0, published: false, servable: false },
      structural: false,
      at: 1,
    } as unknown as RealtimeEvent

    expect(() => encodeSseFrame(poisoned)).toThrow(/Forbidden account key "email"/)

    const presenceFrame = encodeSseFrame({ type: 'presence', treeId: 'demo', presence: [] })
    expect(presenceFrame).toBe('event: presence\ndata: {"type":"presence","treeId":"demo","presence":[]}\n\n')
    expect(presenceFrame).not.toContain('id:')

    const revokedFrame = encodeSseFrame({ type: 'revoked', treeId: 'demo', reason: 'collaborator-removed' })
    expect(revokedFrame).not.toContain('id:')
    expect(revokedFrame).toContain('event: revoked')

    const cleanActor = toActorSummary({
      id: 'acc-1',
      name: 'Anna',
      email: 'anna@example.org',
      passwordHash: 'scrypt$secret',
    } as unknown as Account)
    expect(cleanActor).toEqual({ id: 'acc-1', name: 'Anna' })
    expect(Object.keys(cleanActor)).toEqual(['id', 'name'])
  })

  test('L3 static guard: src/store/realtime.ts never projects .email or .passwordHash into event payloads', async () => {
    const source = await readFile(path.join(srcDir, 'store', 'realtime.ts'), 'utf8')
    const fix = 'Use toActorSummary(account) so only { id, name } enter RealtimeEvent payloads'
    expect(source, fix).not.toMatch(/\.\s*(?:email|passwordHash)\b/)
  })

  test('presence deduplicates identical heartbeats and expires entries past PRESENCE_TTL_MS', async () => {
    let clock = 10_000
    const broker = openRealtimeBroker({ now: () => clock, sweepMs: 60_000 })
    try {
      const receivedB: RealtimeEvent[] = []
      const clientA = parseClientId('client-aaaa-1111')!
      const clientB = parseClientId('client-bbbb-2222')!

      await broker.subscribe({
        treeId: 'demo',
        account: { id: 'a1', name: 'Anna' },
        tokenHash: 'tok-a',
        clientId: clientA,
        sinceRevision: null,
        currentRevision: 0,
        buildSnapshot: async () => {
          throw new Error('unused')
        },
        send: () => {},
        close: () => {},
      })
      await broker.subscribe({
        treeId: 'demo',
        account: { id: 'b1', name: 'Bram' },
        tokenHash: 'tok-b',
        clientId: clientB,
        sinceRevision: null,
        currentRevision: 0,
        buildSnapshot: async () => {
          throw new Error('unused')
        },
        send: (ev) => receivedB.push(ev),
        close: () => {},
      })

      receivedB.length = 0
      broker.updatePresence('demo', { id: 'a1', name: 'Anna' }, {
        clientId: clientA,
        nodeId: 'start',
        keyPath: 'title.en',
        typing: true,
      })
      expect(receivedB).toHaveLength(1)
      expect(receivedB[0]!.type).toBe('presence')

      clock += 7_500
      broker.updatePresence('demo', { id: 'a1', name: 'Anna' }, {
        clientId: clientA,
        nodeId: 'start',
        keyPath: 'title.en',
        typing: true,
      })
      expect(receivedB).toHaveLength(1)

      clock += PRESENCE_TTL_MS + 1
      broker.sweepExpiredPresence()
      expect(broker.snapshotPresence('demo')).toEqual([])
      expect(receivedB).toHaveLength(2)
      expect(receivedB[1]).toEqual({ type: 'presence', treeId: 'demo', presence: [] })
    } finally {
      broker.dispose()
    }
  })

  test('connection caps: evicts oldest per-(account, tree) past 8 and throws 429 past 32 total', async () => {
    let clock = 1_000
    const broker = openRealtimeBroker({ now: () => clock, sweepMs: 60_000 })
    try {
      const closedIds: string[] = []
      const noopSnapshot = async (): Promise<Extract<RealtimeEvent, { type: 'draft-updated' }>> => {
        throw new Error('unused')
      }

      for (let i = 0; i < MAX_CONNECTIONS_PER_ACCOUNT_PER_TREE + 1; i += 1) {
        clock += 10
        const cid = parseClientId(`tree0-tab-${String(i).padStart(2, '0')}`)!
        await broker.subscribe({
          treeId: 'tree-0',
          account: { id: 'acc-1', name: 'Anna' },
          tokenHash: 'tok-1',
          clientId: cid,
          sinceRevision: null,
          currentRevision: 0,
          buildSnapshot: noopSnapshot,
          send: () => {},
          close: () => closedIds.push(cid),
        })
      }
      expect(closedIds).toEqual(['tree0-tab-00'])

      let opened = MAX_CONNECTIONS_PER_ACCOUNT_PER_TREE
      for (let t = 1; t <= 4 && opened < MAX_CONNECTIONS_PER_ACCOUNT_TOTAL; t += 1) {
        for (let i = 0; i < MAX_CONNECTIONS_PER_ACCOUNT_PER_TREE && opened < MAX_CONNECTIONS_PER_ACCOUNT_TOTAL; i += 1) {
          clock += 10
          const cid = parseClientId(`tree${t}-tab-${String(i).padStart(2, '0')}`)!
          await broker.subscribe({
            treeId: `tree-${t}`,
            account: { id: 'acc-1', name: 'Anna' },
            tokenHash: 'tok-1',
            clientId: cid,
            sinceRevision: null,
            currentRevision: 0,
            buildSnapshot: noopSnapshot,
            send: () => {},
            close: () => {},
          })
          opened += 1
        }
      }
      expect(opened).toBe(MAX_CONNECTIONS_PER_ACCOUNT_TOTAL)

      await expect(
        broker.subscribe({
          treeId: 'tree-overflow',
          account: { id: 'acc-1', name: 'Anna' },
          tokenHash: 'tok-1',
          clientId: parseClientId('overflow-tab-01')!,
          sinceRevision: null,
          currentRevision: 0,
          buildSnapshot: noopSnapshot,
          send: () => {},
          close: () => {},
        }),
      ).rejects.toBeInstanceOf(TooManyConnectionsError)
    } finally {
      broker.dispose()
    }
  })

  test('isolates clientId ownership across accounts so one collaborator cannot spoof, overwrite, or evict another', async () => {
    const broker = openRealtimeBroker({ sweepMs: 60_000 })
    try {
      let annaClosed = false
      const annaClientId = parseClientId('anna-shared-cid-01')!
      const noopSnapshot = async () => {
        throw new Error('unused')
      }

      await broker.subscribe({
        treeId: 'demo',
        account: { id: 'acc-anna', name: 'Anna' },
        tokenHash: 'tok-anna',
        clientId: annaClientId,
        sinceRevision: null,
        currentRevision: 0,
        buildSnapshot: noopSnapshot,
        send: () => {},
        close: () => {
          annaClosed = true
        },
      })
      broker.updatePresence('demo', { id: 'acc-anna', name: 'Anna' }, {
        clientId: annaClientId,
        nodeId: 'start',
        keyPath: 'title.en',
        typing: true,
      })

      // Bram attempts to subscribe with Anna's clientId: Anna's stream stays open and Bram gets a fresh clientId.
      const bramSub = await broker.subscribe({
        treeId: 'demo',
        account: { id: 'acc-bram', name: 'Bram' },
        tokenHash: 'tok-bram',
        clientId: annaClientId,
        sinceRevision: null,
        currentRevision: 0,
        buildSnapshot: noopSnapshot,
        send: () => {},
        close: () => {},
      })
      expect(annaClosed).toBe(false)
      expect(bramSub.clientId).not.toBe(annaClientId)

      // Bram attempts to overwrite or remove Anna's presence using Anna's clientId: ignored.
      broker.updatePresence('demo', { id: 'acc-bram', name: 'Bram' }, {
        clientId: annaClientId,
        nodeId: 'other',
        keyPath: 'description.en',
        typing: false,
      })
      broker.removePresence('demo', annaClientId, 'acc-bram')

      const annaPresence = broker.snapshotPresence('demo').find((entry) => entry.clientId === annaClientId)
      expect(annaPresence).toMatchObject({
        accountId: 'acc-anna',
        name: 'Anna',
        nodeId: 'start',
        keyPath: 'title.en',
        typing: true,
      })
    } finally {
      broker.dispose()
    }
  })
})

describe('Real ELSA_DATA_DIR SSE, presence, store hooks, security & privacy', () => {
  let dataDir: string
  let store: Store
  let admin: Account
  let anna: Account
  let bram: Account
  let outsider: Account
  let adminCookie: string
  let annaCookie: string
  let bramCookie: string
  let outsiderCookie: string

  const prevEnv = {
    ELSA_DATA_DIR: process.env.ELSA_DATA_DIR,
    ELSA_SEED_DIR: process.env.ELSA_SEED_DIR,
    ELSA_ADMIN_EMAIL: process.env.ELSA_ADMIN_EMAIL,
    ELSA_ADMIN_PASSWORD: process.env.ELSA_ADMIN_PASSWORD,
  }

  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    dataDir = await mkdtemp(path.join(tmpdir(), 'elsa-realtime-'))
    process.env.ELSA_DATA_DIR = dataDir
    process.env.ELSA_SEED_DIR = dataDir
    process.env.ELSA_ADMIN_EMAIL = ADMIN.ELSA_ADMIN_EMAIL
    process.env.ELSA_ADMIN_PASSWORD = ADMIN.ELSA_ADMIN_PASSWORD
    resetStoreSingleton()

    const { store: openSingleton } = await import('../../src/config.ts')
    store = await openSingleton()
    admin = store.accounts.all().find((a) => a.administrator)!
    anna = await store.accounts.create(admin, 'Anna de Vries', 'anna@example.org', 'anna-secret-password')
    bram = await store.accounts.create(admin, 'Bram Jansen', 'bram@example.org', 'bram-secret-password')
    outsider = await store.accounts.create(admin, 'Cees Outsider', 'cees@example.org', 'cees-secret-password')

    await store.drafts.create(anna, 'coedit-tree', ['en', 'nl'], { en: 'Coedit Tree', nl: 'Samen Boom' })
    await store.drafts.addCollaborator(anna, 'coedit-tree', bram.id)

    adminCookie = (await store.sessions.start(admin, false)).cookie.split(';')[0]!
    annaCookie = (await store.sessions.start(anna, false)).cookie.split(';')[0]!
    bramCookie = (await store.sessions.start(bram, false)).cookie.split(';')[0]!
    outsiderCookie = (await store.sessions.start(outsider, false)).cookie.split(';')[0]!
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

  test('auth, RBAC, CSRF, body cap, and schema validation on /events and /presence', async () => {
    const unauthEvents = await eventsRoute(new Request('http://localhost/admin/api/trees/coedit-tree/events'), {
      params: Promise.resolve({ tree: 'coedit-tree' }),
    })
    expect(unauthEvents.status).toBe(401)
    expect(unauthEvents.headers.get('content-type')).toContain('application/json')

    const forbiddenEvents = await eventsRoute(
      new Request('http://localhost/admin/api/trees/coedit-tree/events', { headers: { cookie: outsiderCookie } }),
      { params: Promise.resolve({ tree: 'coedit-tree' }) },
    )
    expect(forbiddenEvents.status).toBe(403)

    const missingNonAdmin = await eventsRoute(
      new Request('http://localhost/admin/api/trees/no-such-tree/events', { headers: { cookie: outsiderCookie } }),
      { params: Promise.resolve({ tree: 'no-such-tree' }) },
    )
    expect(missingNonAdmin.status).toBe(403)

    const missingAdmin = await eventsRoute(
      new Request('http://localhost/admin/api/trees/no-such-tree/events', { headers: { cookie: adminCookie } }),
      { params: Promise.resolve({ tree: 'no-such-tree' }) },
    )
    expect(missingAdmin.status).toBe(404)

    const badClientId = await eventsRoute(
      new Request('http://localhost/admin/api/trees/coedit-tree/events?clientId=bad!', {
        headers: { cookie: annaCookie },
      }),
      { params: Promise.resolve({ tree: 'coedit-tree' }) },
    )
    expect(badClientId.status).toBe(422)
    expect(await badClientId.json()).toEqual({ error: 'malformed', field: 'clientId' })

    const csrfFail = await presenceRoute(
      new Request('http://localhost/admin/api/trees/coedit-tree/presence', {
        method: 'POST',
        headers: { cookie: annaCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ clientId: 'anna-tab-1234', nodeId: 'start', keyPath: 'title.en', typing: true }),
      }),
      { params: Promise.resolve({ tree: 'coedit-tree' }) },
    )
    expect(csrfFail.status).toBe(403)

    const unauthPresence = await presenceRoute(
      new Request('http://localhost/admin/api/trees/coedit-tree/presence', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' },
        body: JSON.stringify({ clientId: 'anna-tab-1234', nodeId: 'start', keyPath: 'title.en', typing: true }),
      }),
      { params: Promise.resolve({ tree: 'coedit-tree' }) },
    )
    expect(unauthPresence.status).toBe(401)

    const outsiderPresence = await presenceRoute(
      new Request('http://localhost/admin/api/trees/coedit-tree/presence', {
        method: 'POST',
        headers: { cookie: outsiderCookie, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' },
        body: JSON.stringify({ clientId: 'cees-tab-1234', nodeId: 'start', keyPath: 'title.en', typing: true }),
      }),
      { params: Promise.resolve({ tree: 'coedit-tree' }) },
    )
    expect(outsiderPresence.status).toBe(403)

    const oversized = await presenceRoute(
      new Request('http://localhost/admin/api/trees/coedit-tree/presence', {
        method: 'POST',
        headers: { cookie: annaCookie, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' },
        body: JSON.stringify({ clientId: 'anna-tab-1234', pad: 'x'.repeat(MAX_PRESENCE_BODY_BYTES + 100) }),
      }),
      { params: Promise.resolve({ tree: 'coedit-tree' }) },
    )
    expect(oversized.status).toBe(413)

    for (const [payload, expectedField] of [
      [{ clientId: 'short', nodeId: null, keyPath: null, typing: false }, 'clientId'],
      [{ clientId: 'anna-tab-1234', nodeId: '', keyPath: null, typing: false }, 'nodeId'],
      [{ clientId: 'anna-tab-1234', nodeId: null, keyPath: 'title.en', typing: false }, 'keyPath'],
      [{ clientId: 'anna-tab-1234', nodeId: 'start', keyPath: 'title.en', typing: 'yes' }, 'typing'],
    ] as const) {
      const bad = await presenceRoute(
        new Request('http://localhost/admin/api/trees/coedit-tree/presence', {
          method: 'POST',
          headers: { cookie: annaCookie, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        }),
        { params: Promise.resolve({ tree: 'coedit-tree' }) },
      )
      expect(bad.status, JSON.stringify(payload)).toBe(422)
      expect(await bad.json()).toEqual({ error: 'malformed', field: expectedField })
    }

    const manifestOk = await presenceRoute(
      new Request('http://localhost/admin/api/trees/coedit-tree/presence', {
        method: 'POST',
        headers: { cookie: annaCookie, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' },
        body: JSON.stringify({
          clientId: 'anna-tab-1234',
          nodeId: MANIFEST_PRESENCE_NODE_ID,
          keyPath: 'startPage.title.en',
          typing: true,
          accountId: 'spoofed',
          name: 'Spoofed Name',
          email: 'spoof@evil.example',
        }),
      }),
      { params: Promise.resolve({ tree: 'coedit-tree' }) },
    )
    expect(manifestOk.status).toBe(204)
    expect(store.realtime.snapshotPresence('coedit-tree')).toEqual([
      expect.objectContaining({
        clientId: 'anna-tab-1234',
        accountId: anna.id,
        name: 'Anna de Vries',
        nodeId: MANIFEST_PRESENCE_NODE_ID,
        keyPath: 'startPage.title.en',
        typing: true,
      }),
    ])
  })

  test('proxy.ts preserves Cache-Control on SSE events route while keeping no-store on all other admin routes', () => {
    const sseRes = proxy(new NextRequest('http://localhost/admin/api/trees/coedit-tree/events', { method: 'GET' }))
    expect(sseRes.headers.get('x-robots-tag')).toBe('noindex, nofollow')
    expect(sseRes.headers.get('cache-control')).toBeNull()

    const otherApiRes = proxy(new NextRequest('http://localhost/admin/api/trees/coedit-tree', { method: 'GET' }))
    expect(otherApiRes.headers.get('cache-control')).toBe('no-store')
    expect(otherApiRes.headers.get('x-robots-tag')).toBe('noindex, nofollow')

    const adminPageRes = proxy(new NextRequest('http://localhost/admin/trees/coedit-tree/start', { method: 'GET' }))
    expect(adminPageRes.headers.get('cache-control')).toBe('no-store')
  })

  test('live draft-updated stream, originClientId echo, monotonic unpublish, advisory [] clearing, and zero secret leakage', async () => {
    const acBram = new AbortController()
    const bramRes = await eventsRoute(
      new Request('http://localhost/admin/api/trees/coedit-tree/events?clientId=bram-tab-1234', {
        headers: { cookie: bramCookie },
        signal: acBram.signal,
      }),
      { params: Promise.resolve({ tree: 'coedit-tree' }) },
    )
    expect(bramRes.status).toBe(200)
    expect(bramRes.headers.get('content-type')).toBe('text/event-stream; charset=utf-8')
    expect(bramRes.headers.get('cache-control')).toBe('no-store, no-cache, no-transform')
    expect(bramRes.headers.get('x-robots-tag')).toBe('noindex, nofollow')
    expect(bramRes.headers.get('x-accel-buffering')).toBe('no')
    expect(bramRes.headers.get('x-content-type-options')).toBe('nosniff')
    expect(bramRes.headers.get('connection')).toBeNull()
    expect(bramRes.headers.get('set-cookie')).toBeNull()

    const bramStream = new SseReader(bramRes)
    const connected = await bramStream.nextFrame()
    expect(connected?.id).toBe('0')
    expect(connected?.event).toBe('connected')
    expect(connected?.data).toMatchObject({
      type: 'connected',
      treeId: 'coedit-tree',
      clientId: 'bram-tab-1234',
      serverRevision: 0,
      catchUp: 'up-to-date',
    })

    // 1. Node field write with X-ELSA-Client-Id
    const writeRes = await patchNodeRoute(
      new Request('http://localhost/admin/api/trees/coedit-tree/nodes/start', {
        method: 'PATCH',
        headers: {
          cookie: annaCookie,
          'sec-fetch-site': 'same-origin',
          'content-type': 'application/json',
          'x-elsa-client-id': 'anna-tab-1234',
        },
        body: JSON.stringify({ path: 'title.en', value: 'Live edited title' }),
      }),
      { params: Promise.resolve({ tree: 'coedit-tree', node: 'start' }) },
    )
    expect(writeRes.status).toBe(200)
    const ev1 = await bramStream.nextFrame()
    expect(ev1?.id).toBe('1')
    expect(ev1?.event).toBe('draft-updated')
    expect(ev1?.data).toMatchObject({
      type: 'draft-updated',
      revision: 1,
      scope: 'node-field',
      actor: { id: anna.id, name: 'Anna de Vries' },
      originClientId: 'anna-tab-1234',
      changedNodeIds: ['start'],
      deletedNodeIds: [],
      structural: false,
    })

    // 2. Create node + delete node + manifest bubbleShape (non-structural) + theme.colours (structural)
    const createdRes = await createNodeRoute(
      new Request('http://localhost/admin/api/trees/coedit-tree/nodes', {
        method: 'POST',
        headers: {
          cookie: annaCookie,
          'sec-fetch-site': 'same-origin',
          'content-type': 'application/json',
          'x-elsa-client-id': 'anna-tab-1234',
        },
        body: JSON.stringify({
          from: { node: 'start', link: 'relation', label: { en: 'Next', nl: 'Volgende' } },
          title: { en: 'Child', nl: 'Kind' },
        }),
      }),
      { params: Promise.resolve({ tree: 'coedit-tree' }) },
    )
    expect(createdRes.status).toBe(201)
    const createdNodeId = ((await createdRes.json()) as { node: { id: string } }).node.id
    const ev2 = await bramStream.nextFrame()
    expect(ev2?.data).toMatchObject({
      type: 'draft-updated',
      revision: 2,
      scope: 'node-create',
      structural: true,
      changedNodeIds: [createdNodeId, 'start'],
    })

    const deletedRes = await deleteNodeRoute(
      new Request(`http://localhost/admin/api/trees/coedit-tree/nodes/${createdNodeId}`, {
        method: 'DELETE',
        headers: {
          cookie: annaCookie,
          'sec-fetch-site': 'same-origin',
          'content-type': 'application/json',
          'x-elsa-client-id': 'anna-tab-1234',
        },
        body: JSON.stringify({}),
      }),
      { params: Promise.resolve({ tree: 'coedit-tree', node: createdNodeId }) },
    )
    expect(deletedRes.status).toBe(200)
    const ev3 = await bramStream.nextFrame()
    expect(ev3?.data).toMatchObject({
      type: 'draft-updated',
      revision: 3,
      scope: 'node-delete',
      structural: true,
      deletedNodeIds: [createdNodeId],
      changedNodeIds: ['start'],
    })

    // 3. Manifest bubbleShape (non-structural) + advisory clearing check
    const shapeRes = await patchManifestRoute(
      new Request('http://localhost/admin/api/trees/coedit-tree', {
        method: 'PATCH',
        headers: {
          cookie: annaCookie,
          'sec-fetch-site': 'same-origin',
          'content-type': 'application/json',
          'x-elsa-client-id': 'anna-tab-1234',
        },
        body: JSON.stringify({ path: 'theme.bubbleShape', value: { seed: 77, style: 'puffy' } }),
      }),
      { params: Promise.resolve({ tree: 'coedit-tree' }) },
    )
    expect(shapeRes.status).toBe(200)
    const ev4 = await bramStream.nextFrame()
    expect(ev4?.data).toMatchObject({
      type: 'draft-updated',
      revision: 4,
      scope: 'manifest',
      structural: false,
      manifest: expect.objectContaining({ theme: { bubbleShape: { seed: 77, style: 'puffy' } } }),
    })
    if (ev4?.data?.type === 'draft-updated') {
      expect(ev4.data.violationsByNode).toHaveProperty('manifest')
    }

    // 4. Publish and unpublish preserve strict monotonic revisions (unpublish increments revision += 1!)
    const pubRes = await publishRoute(
      new Request('http://localhost/admin/api/trees/coedit-tree/published', {
        method: 'PUT',
        headers: {
          cookie: annaCookie,
          'sec-fetch-site': 'same-origin',
          'content-type': 'application/json',
          'x-elsa-client-id': 'anna-tab-1234',
        },
        body: JSON.stringify({ published: true }),
      }),
      { params: Promise.resolve({ tree: 'coedit-tree' }) },
    )
    expect(pubRes.status).toBe(200)
    const ev5 = await bramStream.nextFrame()
    expect(ev5?.data).toMatchObject({
      type: 'draft-updated',
      revision: 5,
      scope: 'publish',
      tree: expect.objectContaining({ published: true, servable: true }),
    })

    const unpubRes = await publishRoute(
      new Request('http://localhost/admin/api/trees/coedit-tree/published', {
        method: 'PUT',
        headers: {
          cookie: annaCookie,
          'sec-fetch-site': 'same-origin',
          'content-type': 'application/json',
          'x-elsa-client-id': 'anna-tab-1234',
        },
        body: JSON.stringify({ published: false }),
      }),
      { params: Promise.resolve({ tree: 'coedit-tree' }) },
    )
    expect(unpubRes.status).toBe(200)
    const ev6 = await bramStream.nextFrame()
    expect(ev6?.data).toMatchObject({
      type: 'draft-updated',
      revision: 6,
      scope: 'publish',
      tree: expect.objectContaining({ published: false, servable: false }),
    })
    expect(store.drafts.entry(anna, 'coedit-tree').meta.revision).toBe(6)

    // Privacy invariant: zero emails, password hashes, or token hashes anywhere on the wire
    const allBytes = bramStream.rawChunks.join('')
    expect(allBytes).not.toContain('anna@example.org')
    expect(allBytes).not.toContain('bram@example.org')
    expect(allBytes).not.toContain(ADMIN.ELSA_ADMIN_EMAIL)
    expect(allBytes).not.toContain('scrypt$')
    expect(allBytes).not.toContain('passwordHash')
    expect(allBytes).not.toContain('tokenHash')

    // Clean abort teardown removes presence
    acBram.abort()
    await bramStream.close()
    expect(store.realtime.snapshotPresence('coedit-tree')).toEqual([])
  })

  test('reconnect catch-up: ring-buffer delta replay vs snapshot fallback past 64 edits', async () => {
    for (let i = 1; i <= 3; i += 1) {
      await store.drafts.write(anna, 'coedit-tree', 'start', { path: 'title.en', value: `Rev ${i}` })
    }

    const acReplay = new AbortController()
    const replayRes = await eventsRoute(
      new Request('http://localhost/admin/api/trees/coedit-tree/events?clientId=bram-replay-1&since=1', {
        headers: { cookie: bramCookie },
        signal: acReplay.signal,
      }),
      { params: Promise.resolve({ tree: 'coedit-tree' }) },
    )
    const replayStream = new SseReader(replayRes)
    const c1 = await replayStream.nextFrame()
    expect(c1?.data).toMatchObject({ type: 'connected', serverRevision: 3, catchUp: 'replayed' })
    const r2 = await replayStream.nextFrame()
    const r3 = await replayStream.nextFrame()
    expect(r2?.data).toMatchObject({ type: 'draft-updated', revision: 2 })
    expect(r3?.data).toMatchObject({ type: 'draft-updated', revision: 3 })
    acReplay.abort()
    await replayStream.close()

    for (let i = 4; i <= RING_BUFFER_SIZE + 6; i += 1) {
      await store.drafts.write(anna, 'coedit-tree', 'start', { path: 'title.en', value: `Rev ${i}` })
    }
    const finalRev = RING_BUFFER_SIZE + 6

    const acSnap = new AbortController()
    const snapRes = await eventsRoute(
      new Request('http://localhost/admin/api/trees/coedit-tree/events?clientId=bram-snap-001', {
        headers: { cookie: bramCookie, 'last-event-id': '1' },
        signal: acSnap.signal,
      }),
      { params: Promise.resolve({ tree: 'coedit-tree' }) },
    )
    const snapStream = new SseReader(snapRes)
    const c2 = await snapStream.nextFrame()
    expect(c2?.data).toMatchObject({ type: 'connected', serverRevision: finalRev, catchUp: 'snapshot-required' })
    const snap = await snapStream.nextFrame()
    expect(snap?.data).toMatchObject({
      type: 'draft-updated',
      revision: finalRev,
      scope: 'snapshot',
      structural: true,
      nodes: expect.objectContaining({
        start: expect.objectContaining({ title: expect.objectContaining({ en: `Rev ${finalRev}` }) }),
      }),
      manifest: expect.objectContaining({ title: { en: 'Coedit Tree', nl: 'Samen Boom' } }),
    })
    acSnap.abort()
    await snapStream.close()
  })

  test('immediate eviction on collaborator removal, account deactivation, session logout, and tree deletion', async () => {
    // 1. Collaborator removal
    const bramRes1 = await eventsRoute(
      new Request('http://localhost/admin/api/trees/coedit-tree/events?clientId=bram-evict-01', {
        headers: { cookie: bramCookie },
      }),
      { params: Promise.resolve({ tree: 'coedit-tree' }) },
    )
    const bramStream1 = new SseReader(bramRes1)
    expect((await bramStream1.nextFrame())?.event).toBe('connected')

    const remRes = await removeCollaboratorRoute(
      new Request(`http://localhost/admin/api/trees/coedit-tree/collaborators/${bram.id}`, {
        method: 'DELETE',
        headers: { cookie: annaCookie, 'sec-fetch-site': 'same-origin' },
      }),
      { params: Promise.resolve({ tree: 'coedit-tree', account: bram.id }) },
    )
    expect(remRes.status).toBe(200)
    const rev1 = await bramStream1.nextFrame()
    expect(rev1?.data).toEqual({ type: 'revoked', treeId: 'coedit-tree', reason: 'collaborator-removed' })
    expect(await bramStream1.nextFrame()).toBeNull()
    expect(store.realtime.snapshotPresence('coedit-tree')).toEqual([])

    // Re-add Bram, then deactivate Bram's account
    await store.drafts.addCollaborator(anna, 'coedit-tree', bram.id)
    const bramRes2 = await eventsRoute(
      new Request('http://localhost/admin/api/trees/coedit-tree/events?clientId=bram-evict-02', {
        headers: { cookie: bramCookie },
      }),
      { params: Promise.resolve({ tree: 'coedit-tree' }) },
    )
    const bramStream2 = new SseReader(bramRes2)
    expect((await bramStream2.nextFrame())?.event).toBe('connected')

    const deactRes = await patchAccountRoute(
      new Request(`http://localhost/admin/api/accounts/${bram.id}`, {
        method: 'PATCH',
        headers: { cookie: adminCookie, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' },
        body: JSON.stringify({ active: false }),
      }),
      { params: Promise.resolve({ id: bram.id }) },
    )
    expect(deactRes.status).toBe(200)
    const rev2 = await bramStream2.nextFrame()
    expect(rev2?.data).toEqual({ type: 'revoked', treeId: 'coedit-tree', reason: 'account-deactivated' })
    expect(await bramStream2.nextFrame()).toBeNull()

    // 3. Logout evicts Anna's active stream with session-ended
    const annaRes1 = await eventsRoute(
      new Request('http://localhost/admin/api/trees/coedit-tree/events?clientId=anna-logout-1', {
        headers: { cookie: annaCookie },
      }),
      { params: Promise.resolve({ tree: 'coedit-tree' }) },
    )
    const annaStream1 = new SseReader(annaRes1)
    expect((await annaStream1.nextFrame())?.event).toBe('connected')

    const outRes = await logoutRoute(
      new Request('http://localhost/admin/api/logout', {
        method: 'POST',
        headers: { cookie: annaCookie, 'sec-fetch-site': 'same-origin' },
      }),
    )
    expect(outRes.status).toBe(204)
    const rev3 = await annaStream1.nextFrame()
    expect(rev3?.data).toEqual({ type: 'revoked', treeId: 'coedit-tree', reason: 'session-ended' })
    expect(await annaStream1.nextFrame()).toBeNull()

    // 4. Tree deletion evicts admin's stream with tree-deleted
    const adminRes = await eventsRoute(
      new Request('http://localhost/admin/api/trees/coedit-tree/events?clientId=admin-del-001', {
        headers: { cookie: adminCookie },
      }),
      { params: Promise.resolve({ tree: 'coedit-tree' }) },
    )
    const adminStream = new SseReader(adminRes)
    expect((await adminStream.nextFrame())?.event).toBe('connected')

    const delRes = await deleteTreeRoute(
      new Request('http://localhost/admin/api/trees/coedit-tree', {
        method: 'DELETE',
        headers: { cookie: adminCookie, 'sec-fetch-site': 'same-origin' },
      }),
      { params: Promise.resolve({ tree: 'coedit-tree' }) },
    )
    expect(delRes.status).toBe(204)
    const rev4 = await adminStream.nextFrame()
    expect(rev4?.data).toEqual({ type: 'revoked', treeId: 'coedit-tree', reason: 'tree-deleted' })
    expect(await adminStream.nextFrame()).toBeNull()
  })

  test('broker dispose() closes active, in-flight, and subsequent subscriptions cleanly', async () => {
    const broker = openRealtimeBroker({ sweepMs: 60_000 })
    let closedActive = 0
    let closedInFlight = 0
    let closedAfter = 0
    let releaseSnapshot!: () => void
    const snapshotGate = new Promise<void>((resolve) => {
      releaseSnapshot = resolve
    })

    await broker.subscribe({
      treeId: 'demo',
      account: { id: 'acc-a', name: 'Anna' },
      tokenHash: 'tok-a',
      clientId: 'client-active-1' as ClientId,
      sinceRevision: null,
      currentRevision: 5,
      buildSnapshot: async () => {
        throw new Error('not needed')
      },
      send: () => {},
      close: () => {
        closedActive += 1
      },
    })

    const inFlight = broker.subscribe({
      treeId: 'demo',
      account: { id: 'acc-b', name: 'Bram' },
      tokenHash: 'tok-b',
      clientId: 'client-inflight-1' as ClientId,
      sinceRevision: 0,
      currentRevision: 5,
      buildSnapshot: async () => {
        await snapshotGate
        return {
          type: 'draft-updated',
          treeId: 'demo',
          revision: 5,
          scope: 'snapshot',
          actor: { id: 'acc-a', name: 'Anna' },
          originClientId: null,
          changedNodeIds: [],
          deletedNodeIds: [],
          nodes: {},
          violationsByNode: {},
          tree: { advisory: 0, published: false, servable: false },
          structural: true,
          at: Date.now(),
        }
      },
      send: () => {},
      close: () => {
        closedInFlight += 1
      },
    })

    broker.dispose()
    expect(closedActive).toBe(1)

    releaseSnapshot()
    await inFlight
    expect(closedInFlight).toBe(1)

    await broker.subscribe({
      treeId: 'demo',
      account: { id: 'acc-c', name: 'Cees' },
      tokenHash: 'tok-c',
      clientId: 'client-after-1' as ClientId,
      sinceRevision: null,
      currentRevision: 5,
      buildSnapshot: async () => {
        throw new Error('should not build snapshot after dispose')
      },
      send: () => {},
      close: () => {
        closedAfter += 1
      },
    })
    expect(closedAfter).toBe(1)
  })

  test('SIGTERM shutdown hook aborts active SSE streams with AbortError so Next.js standalone exits immediately', async () => {
    const beforeSigterm = new Set(process.listeners('SIGTERM'))
    const beforeSigint = new Set(process.listeners('SIGINT'))
    const g = globalThis as Record<symbol, unknown>
    const prevHookFlag = g[SHUTDOWN_HOOK_SYMBOL]
    delete g[SHUTDOWN_HOOK_SYMBOL]
    resetStoreSingleton()

    const prevDataDir = process.env.ELSA_DATA_DIR
    const prevAdminEmail = process.env.ELSA_ADMIN_EMAIL
    const prevAdminPassword = process.env.ELSA_ADMIN_PASSWORD
    process.env.ELSA_DATA_DIR = dataDir
    process.env.ELSA_ADMIN_EMAIL = ADMIN.ELSA_ADMIN_EMAIL
    process.env.ELSA_ADMIN_PASSWORD = ADMIN.ELSA_ADMIN_PASSWORD

    let addedSigterm: NodeJS.SignalsListener | undefined
    let addedSigint: NodeJS.SignalsListener | undefined
    try {
      const { store: openSingleton } = await import('../../src/config.ts')
      const singleton = await openSingleton()
      g[STORE_SYMBOL] = Promise.resolve(singleton)

      const afterSigterm = process.listeners('SIGTERM').filter((fn) => !beforeSigterm.has(fn))
      const afterSigint = process.listeners('SIGINT').filter((fn) => !beforeSigint.has(fn))
      expect(afterSigterm).toHaveLength(1)
      expect(afterSigint).toHaveLength(1)
      addedSigterm = afterSigterm[0]
      addedSigint = afterSigint[0]

      const res = await eventsRoute(
        new Request('http://localhost/admin/api/trees/coedit-tree/events?clientId=sigterm-test-1', {
          headers: { cookie: annaCookie },
        }),
        { params: Promise.resolve({ tree: 'coedit-tree' }) },
      )
      expect(res.status).toBe(200)
      const stream = new SseReader(res)
      expect((await stream.nextFrame())?.event).toBe('connected')

      addedSigterm!('SIGTERM')
      await expect(stream.nextFrame()).rejects.toMatchObject({ name: 'AbortError' })
    } finally {
      if (addedSigterm) process.removeListener('SIGTERM', addedSigterm)
      if (addedSigint) process.removeListener('SIGINT', addedSigint)
      delete g[SHUTTING_DOWN_SYMBOL]
      if (prevHookFlag === undefined) delete g[SHUTDOWN_HOOK_SYMBOL]
      else g[SHUTDOWN_HOOK_SYMBOL] = prevHookFlag
      resetStoreSingleton()
      if (prevDataDir === undefined) delete process.env.ELSA_DATA_DIR
      else process.env.ELSA_DATA_DIR = prevDataDir
      if (prevAdminEmail === undefined) delete process.env.ELSA_ADMIN_EMAIL
      else process.env.ELSA_ADMIN_EMAIL = prevAdminEmail
      if (prevAdminPassword === undefined) delete process.env.ELSA_ADMIN_PASSWORD
      else process.env.ELSA_ADMIN_PASSWORD = prevAdminPassword
    }
  })
})
