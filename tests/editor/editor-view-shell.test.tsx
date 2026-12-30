// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { editorWords } from '../../src/admin/slots.tsx'
import { chrome } from '../../src/chrome.ts'
import { Editor, useEditor } from '../../src/editor/Editor.tsx'
import { EditorViewMain, EditorViewProvider, EditorViewToggle } from '../../src/editor/EditorViewShell.tsx'
import type { DraftNode, GraphTopology, LanguageTag, NodeId, TreeId } from '../../src/tree/types.ts'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}))

const latestCanvasProps: { current: Record<string, unknown> | null } = { current: null }

vi.mock('../../src/components/GraphCanvas.tsx', () => ({
  GraphCanvas: (props: Record<string, unknown>) => {
    latestCanvasProps.current = props
    return (
      <div
        data-mock-graph-canvas=""
        data-editable={String(props.editable)}
        data-active-node={String(props.activeNodeId)}
      >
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
          data-mock-select-active=""
          onClick={() => (props.onNodeSelect as (id: string) => void)('start')}
        >
          Select start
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

const sampleTopology: GraphTopology = {
  format: 'elsa-graph-topology/1',
  treeId: 'demo' as TreeId,
  languages: ['en' as LanguageTag],
  defaultLanguage: 'en' as LanguageTag,
  root: 'start' as NodeId,
  hasStartPage: false,
  title: { en: 'Demo graph' },
  nodes: [
    { id: 'start' as NodeId, kind: 'step', title: { en: 'Root step' }, optionCount: 0, hasMainImage: false },
    { id: 'step-2' as NodeId, kind: 'terminal', title: { en: 'Step two' }, optionCount: 0, hasMainImage: false },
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

function PendingEditTrigger() {
  const api = useEditor()
  return (
    <button
      type="button"
      data-type-unsaved=""
      onClick={() => api.write('start', 'title.en', 'Unsaved title before canvas')}
    >
      Type unsaved
    </button>
  )
}

describe('EditorViewShell (Bubble/Graph toggle, autosave flush, and editable canvas position commits)', () => {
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

        if (url === '/admin/api/trees/demo/graph') {
          return new Response(JSON.stringify(sampleTopology), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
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

  test('flushes pending autosaves BEFORE switching to Graph Canvas, commits dragged node position through queue, and returns to Bubble on active node select', async () => {
    act(() => {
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
          <EditorViewProvider
            treeId={'demo' as TreeId}
            nodeId={'start' as NodeId}
            lang="en"
            defaultLang="en"
            uiLang={undefined}
            initialView="bubble"
            words={{
              graphLoading: ui.graphLoading,
              graphLoadError: ui.graphLoadError,
              retry: ui.retry,
              crossTreeConfirmTitle: ui.crossTreeConfirmTitle,
              crossTreeConfirmBefore: 'You will move to ',
              crossTreeConfirmAfter: '.',
              crossTreeContinue: ui.crossTreeContinue,
              cancel: ui.cancel,
            }}
          >
            <EditorViewToggle
              baseHref="/admin/trees/demo/start"
              words={{
                bubbleView: ui.bubbleView,
                graphView: ui.graphView,
                graphViewSwitch: ui.graphViewSwitch,
              }}
              uiLang={undefined}
            />
            <EditorViewMain>
              <div data-bubble-content="">
                <PendingEditTrigger />
              </div>
            </EditorViewMain>
          </EditorViewProvider>
        </Editor>,
      )
    })

    // Queue a debounced unsaved title edit (normally waits 600ms)
    act(() => {
      container.querySelector<HTMLButtonElement>('[data-type-unsaved]')!.click()
    })
    expect(requestLog).toHaveLength(0)

    // Switch to Graph view: must flush pending PATCH BEFORE fetching draft topology!
    const graphToggle = container.querySelector<HTMLAnchorElement>('[data-view-option="graph"]')!
    await act(async () => {
      graphToggle.click()
    })
    for (let i = 0; i < 40 && !container.querySelector('[data-mock-graph-canvas]'); i += 1) {
      await act(async () => {
        await new Promise((r) => setTimeout(r, 25))
      })
    }

    expect(requestLog.length).toBeGreaterThanOrEqual(2)
    expect(requestLog[0]).toEqual({
      method: 'PATCH',
      url: '/admin/api/trees/demo/nodes/start',
      body: { path: 'title.en', value: 'Unsaved title before canvas' },
    })
    expect(requestLog[1]).toMatchObject({
      method: 'GET',
      url: '/admin/api/trees/demo/graph',
    })
    expect(window.location.search).toBe('?view=graph')
    expect(container.querySelector('[data-mock-graph-canvas]')?.getAttribute('data-editable')).toBe('true')

    // Drag step-2 to { x: 320, y: 180 }: persists through Editor write queue immediately
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-mock-drag]')!.click()
      await new Promise((r) => setTimeout(r, 20))
    })

    expect(requestLog.at(-1)).toEqual({
      method: 'PATCH',
      url: '/admin/api/trees/demo/nodes/step-2',
      body: { path: 'position', value: { x: 320, y: 180 } },
    })

    // Clicking the active node returns to Bubble view cleanly
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-mock-select-active]')!.click()
      await new Promise((r) => setTimeout(r, 20))
    })
    expect(window.location.search).toBe('')
    expect(container.querySelector('[data-bubble-content]')).not.toBeNull()
  })
})
