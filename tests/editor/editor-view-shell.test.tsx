// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { renderToStaticMarkup, renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { EditorSpatialProvider, EditorSpatialStage } from '../../src/admin/EditorSpatialCanvas.tsx'
import { editorWords } from '../../src/admin/slots.tsx'
import { chrome } from '../../src/chrome.ts'
import { Editor, useEditor } from '../../src/editor/Editor.tsx'
import type { DraftNode, GraphTopology, LanguageTag, NodeDetailPayload, NodeId, TreeId } from '../../src/tree/types.ts'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}))

const latestCanvasProps: { current: Record<string, unknown> | null } = { current: null }

vi.mock('../../src/components/SpatialTreeCanvas.tsx', () => ({
  SpatialTreeCanvas: (props: Record<string, unknown>) => {
    latestCanvasProps.current = props
    return (
      <div
        data-spatial-canvas=""
        data-mock-spatial-canvas=""
        data-editable={String(props.editable)}
        data-active-node={String(props.activeNodeId)}
      >
        <span className="term" tabIndex={0} aria-describedby="e-provider">
          provider
        </span>
        <button
          type="button"
          data-mock-drag=""
          onClick={() =>
            (props.onNodePositionCommit as (id: string, pos: { x: number; y: number }) => void)(
              'step-2',
              { x: 320, y: 180 },
            )
          }
        >
          Drag step-2
        </button>
        <button
          type="button"
          data-mock-select-step2=""
          onClick={() => (props.onActiveNodeChange as (id: string, viaRelation?: boolean) => void)('step-2', false)}
        >
          Select step-2
        </button>
      </div>
    )
  },
}))

const ui = chrome('en')
const loginWords = {
  email: ui.email,
  password: ui.password,
  signIn: ui.signIn,
  loginFailed: ui.loginFailed,
  loginLocked: ui.loginLocked,
  requestFailed: ui.requestFailed,
  sessionNotKept: ui.sessionNotKept,
}

const startNode: DraftNode = {
  id: 'start' as NodeId,
  kind: 'step',
  title: { en: 'Root step' },
  description: { en: 'Initial text' },
  metadata: { version: '1' },
  sources: [],
  images: [],
  options: [],
  explainers: [],
  relations: [{ label: { en: 'Next' }, target: { kind: 'local', nodeId: 'step-2' as NodeId } }],
}

const step2Node: DraftNode = {
  id: 'step-2' as NodeId,
  kind: 'terminal',
  title: { en: 'Step two' },
  description: { en: 'Second text' },
  metadata: { version: '1' },
  sources: [],
  images: [],
  options: [],
  explainers: [],
  terminal: { label: { en: 'Finished' } },
}

const sampleTopology: GraphTopology = {
  format: 'elsa-graph-topology/1',
  treeId: 'demo' as TreeId,
  languages: ['en' as LanguageTag],
  defaultLanguage: 'en' as LanguageTag,
  root: 'start' as NodeId,
  hasStartPage: false,
  title: { en: 'Demo graph' },
  nodes: [
    { id: 'start' as NodeId, kind: 'step', title: { en: 'Root step' }, optionCount: 0, options: [], hasMainImage: false },
    { id: 'step-2' as NodeId, kind: 'terminal', title: { en: 'Step two' }, optionCount: 0, options: [], hasMainImage: false },
  ],
  edges: [
    {
      id: 'start:0',
      source: 'start' as NodeId,
      index: 0,
      label: { en: 'Next' },
      target: { kind: 'local', nodeId: 'step-2' as NodeId },
    },
  ],
}

const initialPayload: NodeDetailPayload = {
  format: 'elsa-graph-node/1',
  treeId: 'demo' as TreeId,
  node: startNode,
  asides: {},
  externalTargets: {},
}

function PendingEditTrigger() {
  const api = useEditor()
  return (
    <button
      type="button"
      data-type-unsaved=""
      onClick={() => api.write('start', 'title.en', 'Unsaved title before zoom')}
    >
      Type unsaved
    </button>
  )
}

describe('EditorSpatialStage (Unified Editor Spatial Canvas, autosave flush, and position commits)', () => {
  let container: HTMLDivElement
  let root: ReturnType<typeof createRoot>
  let requestLog: Array<{ method: string; url: string; body?: unknown }>

  beforeEach(() => {
    ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
    latestCanvasProps.current = null
    requestLog = []
    window.history.replaceState(null, '', '/admin/trees/demo/start')
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
        requestLog.push({ method, url, body })

        if (url === '/admin/api/trees/demo/nodes/step-2' && method === 'GET') {
          return new Response(
            JSON.stringify({
              format: 'elsa-graph-node/1',
              treeId: 'demo',
              node: step2Node,
              asides: {},
              externalTargets: {},
              violations: [],
              titles: {},
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          )
        }
        if (method === 'PATCH') {
          return new Response(
            JSON.stringify({
              revision: 2,
              node: startNode,
              violations: [],
              tree: { advisory: 0, published: false },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          )
        }
        return new Response('null', { status: 404 })
      }),
    )
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  })

  test('renders unified editable Spatial Canvas with zero mode toggle, flushes autosave before node switch, and persists dragged positions', async () => {
    const initialAddress = {
      treeId: 'demo',
      trail: [],
      nodeId: 'start',
      lang: 'en',
      defaultLang: 'en',
    }

    await act(async () => {
      root.render(
        <Editor
          treeId="demo"
          lang="en"
          languages={['en']}
          words={editorWords(ui)}
          loginWords={loginWords}
          adminHref="/admin"
          nodes={{ start: startNode }}
          violations={[]}
          tree={{ advisory: 0, published: false, servable: false }}
        >
          <EditorSpatialProvider initialAddress={initialAddress} initialCameraMode="focused">
            <PendingEditTrigger />
            <EditorSpatialStage
              initialTopology={sampleTopology}
              initialNodePayload={initialPayload}
              initialAddress={initialAddress}
              initialCameraMode="focused"
              initialSharedTargets={[]}
            >
              <div>SSR Fallback</div>
            </EditorSpatialStage>
          </EditorSpatialProvider>
        </Editor>,
      )
    })

    expect(container.querySelector('[data-view-toggle]')).toBeNull()
    expect(container.querySelector('[data-mock-spatial-canvas]')?.getAttribute('data-editable')).toBe('true')
    expect(container.querySelector('[data-mock-spatial-canvas]')?.getAttribute('data-active-node')).toBe('start')

    act(() => {
      container.querySelector<HTMLButtonElement>('[data-type-unsaved]')!.click()
    })
    expect(requestLog).toHaveLength(0)

    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-mock-select-step2]')!.click()
      await new Promise((r) => setTimeout(r, 25))
    })

    expect(requestLog[0]).toEqual({
      method: 'PATCH',
      url: '/admin/api/trees/demo/nodes/start',
      body: { path: 'title.en', value: 'Unsaved title before zoom' },
    })
    expect(requestLog[1]).toMatchObject({
      method: 'GET',
      url: '/admin/api/trees/demo/nodes/step-2',
    })
    expect(window.location.pathname).toBe('/admin/trees/demo/step-2')
    expect(container.querySelector('[data-mock-spatial-canvas]')?.getAttribute('data-active-node')).toBe('step-2')

    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-mock-drag]')!.click()
      await new Promise((r) => setTimeout(r, 20))
    })

    expect(requestLog.at(-1)).toEqual({
      method: 'PATCH',
      url: '/admin/api/trees/demo/nodes/step-2',
      body: { path: 'position', value: { x: 320, y: 180 } },
    })
  })

  test('renders SSR TreeView fallback before hydration and passes measured initialViewport to SpatialTreeCanvas on mount', async () => {
    const initialAddress = {
      treeId: 'demo',
      trail: [],
      nodeId: 'start',
      lang: 'en',
      defaultLang: 'en',
    }
    const element = (
      <Editor
        treeId="demo"
        lang="en"
        languages={['en']}
        words={editorWords(ui)}
        loginWords={loginWords}
        adminHref="/admin"
        nodes={{ start: startNode }}
        violations={[]}
        tree={{ advisory: 0, published: false, servable: false }}
      >
        <EditorSpatialProvider initialAddress={initialAddress} initialCameraMode="focused">
          <EditorSpatialStage
            initialTopology={sampleTopology}
            initialNodePayload={initialPayload}
            initialAddress={initialAddress}
            initialCameraMode="focused"
            initialSharedTargets={[]}
          >
            <div data-ssr-tree-fallback="">SSR Fallback</div>
          </EditorSpatialStage>
        </EditorSpatialProvider>
      </Editor>
    )

    const ssrHtml = renderToStaticMarkup(element)
    expect(ssrHtml).toContain('data-ssr-tree-fallback')
    expect(ssrHtml).not.toContain('data-mock-spatial-canvas')

    const main = document.createElement('main')
    main.getBoundingClientRect = () =>
      ({ width: 768, height: 920, top: 76, left: 0, right: 768, bottom: 996, x: 0, y: 76, toJSON: () => ({}) }) as DOMRect
    document.body.appendChild(main)
    Object.defineProperty(window, 'innerHeight', { value: 1024, configurable: true })

    try {
      await act(async () => {
        root.render(element)
      })
      expect(latestCanvasProps.current?.initialViewport).toEqual({
        width: 768,
        height: 920,
        windowHeight: 1024,
      })
    } finally {
      main.remove()
    }
  })

  test('preserves focus on an interactive element across SSR TreeView fallback to SpatialTreeCanvas hydration', async () => {
    const initialAddress = {
      treeId: 'demo',
      trail: [],
      nodeId: 'start',
      lang: 'en',
      defaultLang: 'en',
    }
    const element = (
      <Editor
        treeId="demo"
        lang="en"
        languages={['en']}
        words={editorWords(ui)}
        loginWords={loginWords}
        adminHref="/admin"
        nodes={{ start: startNode }}
        violations={[]}
        tree={{ advisory: 0, published: false, servable: false }}
      >
        <EditorSpatialProvider initialAddress={initialAddress} initialCameraMode="focused">
          <EditorSpatialStage
            initialTopology={sampleTopology}
            initialNodePayload={initialPayload}
            initialAddress={initialAddress}
            initialCameraMode="focused"
            initialSharedTargets={[]}
          >
            <div className="tree-frame">
              <article className="bubble" data-node="start">
                <span className="term" tabIndex={0} aria-describedby="e-provider">
                  provider
                </span>
              </article>
            </div>
          </EditorSpatialStage>
        </EditorSpatialProvider>
      </Editor>
    )

    const main = document.createElement('main')
    main.getBoundingClientRect = () =>
      ({ width: 1280, height: 548, top: 64, left: 0, right: 1280, bottom: 612, x: 0, y: 64, toJSON: () => ({}) }) as DOMRect
    const host = document.createElement('div')
    main.appendChild(host)
    document.body.appendChild(main)
    host.innerHTML = renderToString(element)
    const ssrTerm = host.querySelector<HTMLElement>('.term')!
    ssrTerm.focus()
    expect(document.activeElement).toBe(ssrTerm)

    let hydratedRoot: ReturnType<typeof hydrateRoot> | null = null
    try {
      await act(async () => {
        hydratedRoot = hydrateRoot(host, element)
      })
      const canvasTerm = host.querySelector<HTMLElement>('[data-spatial-canvas] .term')
      expect(canvasTerm).not.toBeNull()
      expect(canvasTerm).not.toBe(ssrTerm)
      expect(document.activeElement).toBe(canvasTerm)
    } finally {
      if (hydratedRoot) act(() => hydratedRoot!.unmount())
      main.remove()
    }
  })
})
