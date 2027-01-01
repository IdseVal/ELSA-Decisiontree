// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { editorWords } from '../../src/admin/slots.tsx'
import { chrome } from '../../src/chrome.ts'
import { Editor, SaveIndicator } from '../../src/editor/Editor.tsx'
import { Field } from '../../src/editor/Field.tsx'
import { PresenceBar } from '../../src/editor/PresenceBar.tsx'
import {
  MANIFEST_PRESENCE_NODE_ID,
  PRESENCE_HEARTBEAT_MS,
  PRESENCE_THROTTLE_MS,
  RealtimeClient,
  TYPING_IDLE_MS,
  type ConnectionStatus,
  type EventSourceLike,
} from '../../src/editor/realtime-client.ts'
import { StartPageEditor } from '../../src/editor/StartPageEditor.tsx'
import type { PresenceRequest } from '../../src/editor/writes.ts'
import type { ClientId, RealtimeEvent } from '../../src/store/realtime.ts'
import type { DraftNode, LanguageTag, Manifest, NodeId } from '../../src/tree/types.ts'

const mockRefresh = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mockRefresh, push: vi.fn() }),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

class FakeEventSource implements EventSourceLike {
  readonly url: string
  readonly listeners = new Map<string, Array<(ev: MessageEvent) => void>>()
  onerror: ((ev: Event) => void) | null = null
  closed = false

  constructor(url: string) {
    this.url = url
  }

  addEventListener(type: string, listener: (ev: MessageEvent) => void): void {
    const list = this.listeners.get(type) ?? []
    list.push(listener)
    this.listeners.set(type, list)
  }

  emit(event: RealtimeEvent): void {
    const list = this.listeners.get(event.type) ?? []
    const msg = new MessageEvent(event.type, { data: JSON.stringify(event) })
    for (const listener of list) listener(msg)
  }

  fail(): void {
    this.onerror?.(new Event('error'))
  }

  close(): void {
    this.closed = true
  }
}

const ui = chrome('en')
const words = editorWords(ui)
const loginWords = {
  email: ui.email,
  password: ui.password,
  signIn: ui.signIn,
  loginFailed: ui.loginFailed,
  loginLocked: ui.loginLocked,
  requestFailed: ui.requestFailed,
  sessionNotKept: ui.sessionNotKept,
}
const fieldWords = { characters: ui.characters, lines: ui.lines }
const HIDDEN = { advisory: 0, published: false, servable: false }

function makeNode(title: string, description: string): DraftNode {
  return {
    id: 'start' as NodeId,
    kind: 'explanation',
    title: { en: title },
    description: { en: description },
    metadata: { version: '1' },
    sources: [],
    images: [],
    options: [],
    explainers: [],
  }
}

function makeManifest(spTitle = 'Cover Title', spDesc = 'Cover Description'): Manifest {
  return {
    format: 'elsa-graph/1',
    languages: ['en' as LanguageTag],
    defaultLanguage: 'en' as LanguageTag,
    root: 'start' as NodeId,
    title: { en: 'Demo Tree' },
    metadata: { version: '0' },
    startPage: {
      title: { en: spTitle },
      description: { en: spDesc },
      buttonLabel: { en: 'Begin' },
      explainers: [],
    },
  }
}

describe('RealtimeClient transport, backoff, auth disambiguation, and presence throttling', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  test('connects with clientId and since, throttles typing at 400ms, clears typing after 2.5s idle, heartbeats at 7.5s, and normalizes manifest presence', async () => {
    const sources: FakeEventSource[] = []
    const presences: PresenceRequest[] = []
    const leaves: ClientId[] = []
    const statuses: ConnectionStatus[] = []
    let seenRev = 4

    const client = new RealtimeClient({
      treeId: 'demo-tree',
      clientId: 'client-tab-0001' as ClientId,
      getSeenRevision: () => seenRev,
      onEvent: () => {},
      onStatus: (s) => statuses.push(s),
      onAuthRequired: () => {},
      onRevoked: () => {},
      createEventSource: (url) => {
        const es = new FakeEventSource(url)
        sources.push(es)
        return es
      },
      postPresence: async (_treeId, payload) => {
        presences.push(payload)
        return 204
      },
      sendLeave: (_treeId, cid) => leaves.push(cid),
      probeAccess: async () => 200,
      random: () => 0.5,
    })

    client.start()
    expect(sources).toHaveLength(1)
    expect(sources[0]!.url).toBe('/admin/api/trees/demo-tree/events?clientId=client-tab-0001&since=4')

    sources[0]!.emit({
      type: 'connected',
      treeId: 'demo-tree',
      clientId: 'client-tab-0001' as ClientId,
      serverRevision: 4,
      catchUp: 'up-to-date',
      presence: [],
    })
    expect(statuses).toEqual(['connected'])

    client.reportFocus('', 'startPage.title.en')
    expect(presences).toHaveLength(1)
    expect(presences[0]).toEqual({
      clientId: 'client-tab-0001',
      nodeId: MANIFEST_PRESENCE_NODE_ID,
      keyPath: 'startPage.title.en',
      typing: false,
    })

    // Rapid typing bursts coalesce under PRESENCE_THROTTLE_MS
    client.reportTyping('', 'startPage.title.en')
    expect(presences).toHaveLength(2)
    expect(presences[1]!.typing).toBe(true)

    vi.advanceTimersByTime(100)
    client.reportTyping('', 'startPage.title.en')
    vi.advanceTimersByTime(100)
    client.reportTyping('', 'startPage.title.en')
    expect(presences).toHaveLength(2)

    vi.advanceTimersByTime(PRESENCE_THROTTLE_MS)
    expect(presences).toHaveLength(3)
    expect(presences[2]!.typing).toBe(true)

    // Typing idle timer flips typing -> false after 2.5s
    vi.advanceTimersByTime(TYPING_IDLE_MS)
    expect(presences.at(-1)).toMatchObject({
      nodeId: MANIFEST_PRESENCE_NODE_ID,
      keyPath: 'startPage.title.en',
      typing: false,
    })

    const countBeforeHb = presences.length
    vi.advanceTimersByTime(PRESENCE_HEARTBEAT_MS)
    expect(presences.length).toBeGreaterThan(countBeforeHb)

    client.stop()
    expect(sources[0]!.closed).toBe(true)
    expect(leaves).toEqual(['client-tab-0001'])
  })

  test('disambiguates EventSource errors via probeTreeAccess (401 auth vs 403 revoke vs transient backoff)', async () => {
    const sources: FakeEventSource[] = []
    let probeStatus = 503
    let authCalled = 0
    const revokedReasons: string[] = []
    const statuses: ConnectionStatus[] = []

    const client = new RealtimeClient({
      treeId: 'demo-tree',
      clientId: 'client-tab-0002' as ClientId,
      getSeenRevision: () => 0,
      onEvent: () => {},
      onStatus: (s) => statuses.push(s),
      onAuthRequired: () => {
        authCalled += 1
      },
      onRevoked: (r) => revokedReasons.push(r),
      createEventSource: (url) => {
        const es = new FakeEventSource(url)
        sources.push(es)
        return es
      },
      postPresence: async () => 204,
      sendLeave: () => {},
      probeAccess: async () => probeStatus,
      random: () => 0.5,
    })

    client.start()
    sources[0]!.fail()
    await vi.advanceTimersByTimeAsync(0)
    expect(sources[0]!.closed).toBe(true)
    expect(statuses.at(-1)).toBe('reconnecting')

    // Backoff step 0 = 1000ms (random 0.5 -> factor 1.0)
    await vi.advanceTimersByTimeAsync(999)
    expect(sources).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(2)
    expect(sources).toHaveLength(2)

    // Now simulate 401 -> stops reconnecting and invokes onAuthRequired
    probeStatus = 401
    sources[1]!.fail()
    await vi.advanceTimersByTimeAsync(50_000)
    expect(authCalled).toBe(1)
    expect(sources).toHaveLength(2)
    expect(statuses.at(-1)).toBe('offline')

    // Re-login calls reconnectNow()
    client.reconnectNow()
    expect(sources).toHaveLength(3)

    // Now simulate 403 -> permanently revoked
    probeStatus = 403
    sources[2]!.fail()
    await vi.advanceTimersByTimeAsync(50_000)
    expect(revokedReasons).toEqual(['collaborator-removed'])
    expect(statuses.at(-1)).toBe('revoked')
    expect(sources).toHaveLength(3)

    client.stop()
  })
})

describe('Editor live merge, Rule R4 blur reconciliation, StartPageEditor sync, and PresenceBar', () => {
  let container: HTMLDivElement
  let root: Root
  let sources: FakeEventSource[]
  let fetchCalls: Array<{ method: string; url: string; body?: unknown; clientId?: string | null }>

  beforeEach(() => {
    vi.useFakeTimers()
    mockRefresh.mockReset()
    sources = []
    fetchCalls = []

    class StubEventSource extends FakeEventSource {
      constructor(url: string) {
        super(url)
        sources.push(this)
      }
    }
    vi.stubGlobal('EventSource', StubEventSource)
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        const headers = new Headers(init?.headers)
        const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
        fetchCalls.push({ method, url, body, clientId: headers.get('x-elsa-client-id') })
        if (url.endsWith('/presence')) return new Response(null, { status: 204 })
        return new Response(
          JSON.stringify({
            revision: 5,
            node: makeNode((body as { value?: string })?.value ?? 'Saved', 'Desc'),
            violations: [],
            tree: { advisory: 0, published: false },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }),
    )

    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  test('protects focused field during remote edit, reconciles smoothly on blur (Rule R4 Case 1), clears violationsByNode [], and renders PresenceBar + FieldPresenceBadge', () => {
    const start = makeNode('Original Title', 'Original Description')
    act(() => {
      root.render(
        <Editor
          treeId="demo"
          lang="en"
          languages={['en']}
          words={words}
          loginWords={loginWords}
          adminHref="/admin"
          nodes={{ start }}
          revision={1}
          violations={[{ file: 'start', keyPath: 'title.en', rule: 'V-LENGTH', message: 'too long', advisory: true }]}
          tree={{ advisory: 1, published: false, servable: false }}
          currentAccountId="acc-bram"
        >
          <PresenceBar />
          <SaveIndicator words={words} />
          <Field nodeId="start" path="title" lang="en" value="Original Title" limit={{ characters: 160 }} words={fieldWords} />
          <Field nodeId="start" path="description" lang="en" value="Original Description" limit={{ characters: 10000 }} rich words={fieldWords} />
        </Editor>,
      )
    })

    expect(sources).toHaveLength(1)
    expect(container.querySelector('[data-presence-bar]')).toBeNull()

    const localClientId = new URL(sources[0]!.url, 'http://localhost').searchParams.get('clientId')! as ClientId
    act(() => {
      sources[0]!.emit({
        type: 'connected',
        treeId: 'demo',
        clientId: localClientId,
        serverRevision: 1,
        catchUp: 'up-to-date',
        presence: [
          {
            clientId: 'bram-other-tab' as ClientId,
            accountId: 'acc-bram',
            name: 'Bram',
            nodeId: 'start',
            keyPath: 'title.en',
            typing: true,
            updatedAt: Date.now(),
          },
          {
            clientId: 'anna-peer-001' as ClientId,
            accountId: 'acc-anna',
            name: 'Anna',
            nodeId: 'start',
            keyPath: 'description.en',
            typing: true,
            updatedAt: Date.now(),
          },
          {
            clientId: 'anna-peer-002' as ClientId,
            accountId: 'acc-anna',
            name: 'Anna',
            nodeId: 'start',
            keyPath: 'title.en',
            typing: false,
            updatedAt: Date.now(),
          },
        ],
      })
    })

    // Deduplicated to 1 pill in PresenceBar; per-field typing badge shown on description.en
    expect(container.querySelectorAll('[data-presence-peer]')).toHaveLength(1)
    expect(container.querySelector('[data-presence-peer="acc-anna"]')?.textContent).toContain('Anna')
    expect(container.querySelector('[data-field-presence="start description.en"]')?.textContent).toBe('Anna is typing…')

    // Local user focuses title.en WITHOUT typing
    const titleInput = container.querySelector<HTMLTextAreaElement>('[data-field="start title.en"] textarea')!
    act(() => {
      titleInput.focus()
      titleInput.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    })

    // Remote draft-updated changes both title.en and description.en AND resolves advisory violations ([])
    act(() => {
      sources[0]!.emit({
        type: 'draft-updated',
        treeId: 'demo',
        revision: 2,
        scope: 'node-field',
        actor: { id: 'acc-anna', name: 'Anna' },
        originClientId: 'anna-peer-001' as ClientId,
        changedNodeIds: ['start'],
        deletedNodeIds: [],
        nodes: { start: makeNode('Remote Title', 'Remote Description') },
        violationsByNode: { start: [] },
        tree: { advisory: 0, published: false, servable: false },
        structural: false,
        at: Date.now(),
      })
    })

    // Focused title.en MUST NOT be clobbered, while unfocused description.en updates live immediately!
    expect(titleInput.value).toBe('Original Title')
    expect(container.querySelector('[data-field="start description.en"] .editor-rendered')?.textContent).toContain('Remote Description')
    // Non-structural edit triggers zero router.refresh()
    expect(mockRefresh).not.toHaveBeenCalled()
    // Advisory violation cleared because violationsByNode['start'] = []
    expect(container.querySelector('.editor-violation')).toBeNull()

    // Rule R4 Case 1: blur title.en without typing -> reconciles smoothly to buffered 'Remote Title'
    act(() => {
      titleInput.blur()
      titleInput.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    })
    expect(titleInput.value).toBe('Remote Title')
  })

  test('StartPageEditor reconciles remote manifest edits live without clobbering focused input and shows __manifest__ typing badge', () => {
    const manifest = makeManifest('Initial Cover', 'Initial Summary')
    act(() => {
      root.render(
        <Editor
          treeId="demo"
          lang="en"
          languages={['en']}
          words={words}
          loginWords={loginWords}
          adminHref="/admin"
          nodes={{}}
          revision={1}
          violations={[]}
          tree={HIDDEN}
          initialManifest={manifest}
          currentAccountId="acc-bram"
        >
          <StartPageEditor
            treeId="demo"
            lang="en"
            startPage={manifest.startPage!}
            rootEditorHref="/admin/trees/demo/start"
            imagesPrefix="/admin/api/trees/demo/images/"
            words={{
              startPage: ui.startPage,
              startTree: ui.startTree,
              enableStartPage: ui.enableStartPage,
              disableStartPage: ui.disableStartPage,
              startPageButtonLabel: ui.startPageButtonLabel,
              startPageCoverImage: ui.startPageCoverImage,
              editSteps: ui.editSteps,
              uploadCoverImage: ui.uploadCoverImage,
              replaceCoverImage: ui.replaceCoverImage,
              removeCoverImage: ui.removeCoverImage,
              startPageHint: ui.startPageHint,
              title: ui.title,
              placeholderTitle: ui.placeholderTitle,
              placeholderText: ui.placeholderText,
              imageDescription: ui.imageDescription,
              placeholderImageDescription: ui.placeholderImageDescription,
              credit: ui.credit,
              placeholderCredit: ui.placeholderCredit,
              characters: ui.characters,
              fileTooLarge: ui.fileTooLarge,
              fileTypeRefused: ui.fileTypeRefused,
              requestFailed: ui.requestFailed,
              preview: ui.preview,
            }}
          />
        </Editor>,
      )
    })

    const localClientId = new URL(sources[0]!.url, 'http://localhost').searchParams.get('clientId')! as ClientId
    act(() => {
      sources[0]!.emit({
        type: 'connected',
        treeId: 'demo',
        clientId: localClientId,
        serverRevision: 1,
        catchUp: 'up-to-date',
        presence: [
          {
            clientId: 'bram-other-tab' as ClientId,
            accountId: 'acc-bram',
            name: 'Bram',
            nodeId: 'start',
            keyPath: 'title.en',
            typing: true,
            updatedAt: Date.now(),
          },
          {
            clientId: 'anna-peer-001' as ClientId,
            accountId: 'acc-anna',
            name: 'Anna',
            nodeId: MANIFEST_PRESENCE_NODE_ID,
            keyPath: 'startPage.description.en',
            typing: true,
            updatedAt: Date.now(),
          },
        ],
      })
    })

    expect(
      container.querySelector('[data-field-presence="__manifest__ startPage.description.en"]')?.textContent,
    ).toBe('Anna is typing…')

    const titleInput = container.querySelector<HTMLInputElement>('[data-start-page-field="title"]')!
    const descInput = container.querySelector<HTMLTextAreaElement>('[data-start-page-field="description"]')!

    // Focus title input locally without typing
    act(() => {
      titleInput.focus()
      titleInput.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    })

    // Remote manifest update modifies both startPage.title and startPage.description
    act(() => {
      sources[0]!.emit({
        type: 'draft-updated',
        treeId: 'demo',
        revision: 2,
        scope: 'manifest',
        actor: { id: 'acc-anna', name: 'Anna' },
        originClientId: 'anna-peer-001' as ClientId,
        changedNodeIds: [],
        deletedNodeIds: [],
        nodes: {},
        violationsByNode: { manifest: [] },
        manifest: makeManifest('Remote Cover Title', 'Remote Cover Summary'),
        tree: HIDDEN,
        structural: false,
        at: Date.now(),
      })
    })

    expect(titleInput.value).toBe('Initial Cover')
    expect(descInput.value).toBe('Remote Cover Summary')

    act(() => {
      titleInput.blur()
      titleInput.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    })
    expect(titleInput.value).toBe('Remote Cover Title')
  })
})
