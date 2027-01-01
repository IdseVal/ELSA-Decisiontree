// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, test, vi } from 'vitest'
import { SpatialNodeProvider, SpatialNodeStage } from '../src/components/NodeViewShell.tsx'
import type { DraftNode, GraphTopology, LanguageTag, NodeDetailPayload, NodeId, TreeId } from '../src/tree/types.ts'

function setupShims(): void {
  if (typeof globalThis.ResizeObserver === 'undefined') {
    Object.defineProperty(globalThis, 'ResizeObserver', {
      value: class ResizeObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
      configurable: true,
      writable: true,
    })
  }
  if (typeof globalThis.DOMMatrixReadOnly === 'undefined') {
    Object.defineProperty(globalThis, 'DOMMatrixReadOnly', {
      value: class DOMMatrixReadOnly {
        m22 = 1
        constructor(_init?: string) {}
      },
      configurable: true,
      writable: true,
    })
  }
  if (typeof window.matchMedia === 'undefined') {
    Object.defineProperty(window, 'matchMedia', {
      value: (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener() {},
        removeListener() {},
        addEventListener() {},
        removeEventListener() {},
        dispatchEvent: () => false,
      }),
      configurable: true,
      writable: true,
    })
  }
}

const START_NODE: DraftNode = {
  id: 'start' as NodeId,
  kind: 'step',
  title: { en: 'Start node', nl: 'Startstap' },
  description: { en: 'Start description', nl: 'Startomschrijving' },
  metadata: { version: '1.0' },
  sources: [],
  images: [],
  options: [],
  explainers: [],
  relations: [
    {
      label: { en: 'Go next', nl: 'Verder' },
      target: { kind: 'local', nodeId: 'next' as NodeId },
    },
  ],
}

const NEXT_NODE: DraftNode = {
  id: 'next' as NodeId,
  kind: 'terminal',
  title: { en: 'Next step', nl: 'Volgende stap' },
  description: { en: 'Next description', nl: 'Volgende omschrijving' },
  metadata: { version: '1.0' },
  sources: [],
  images: [],
  options: [],
  explainers: [],
  terminal: { label: { en: 'Done', nl: 'Klaar' } },
}

const MINI_TOPOLOGY: GraphTopology = {
  format: 'elsa-graph-topology/1',
  treeId: 'demo' as TreeId,
  languages: ['en', 'nl'] as LanguageTag[],
  defaultLanguage: 'en' as LanguageTag,
  root: 'start' as NodeId,
  hasStartPage: false,
  title: { en: 'Demo', nl: 'Demo' },
  nodes: [
    {
      id: 'start' as NodeId,
      kind: 'step',
      title: START_NODE.title,
      optionCount: 0,
      options: [],
      hasMainImage: false,
    },
    {
      id: 'next' as NodeId,
      kind: 'terminal',
      title: NEXT_NODE.title,
      terminalLabel: NEXT_NODE.terminal.label,
      optionCount: 0,
      options: [],
      hasMainImage: false,
    },
  ],
  edges: [
    {
      id: 'start:0',
      source: 'start' as NodeId,
      index: 0,
      label: { en: 'Go next', nl: 'Verder' },
      target: { kind: 'local', nodeId: 'next' as NodeId },
    },
  ],
}

const INITIAL_PAYLOAD: NodeDetailPayload = {
  format: 'elsa-graph-node/1',
  treeId: 'demo' as TreeId,
  node: START_NODE,
  asides: {},
  externalTargets: {},
}

const NEXT_PAYLOAD: NodeDetailPayload = {
  format: 'elsa-graph-node/1',
  treeId: 'demo' as TreeId,
  node: NEXT_NODE,
  asides: {},
  externalTargets: {},
}

describe('SpatialNodeStage (Unified Spatial Canvas)', () => {
  test('renders focused Spatial Canvas with zero initial fetch, zero top-bar mode toggle, and loads clicked node via node.json', async () => {
    setupShims()
    window.history.replaceState(null, '', '/demo/start')
    const fetchSpy = vi.fn(async (url: string) => {
      if (url === '/demo/node.json?id=next') {
        return new Response(JSON.stringify(NEXT_PAYLOAD), { status: 200 })
      }
      return new Response(null, { status: 404 })
    })
    vi.stubGlobal('fetch', fetchSpy)

    document.body.innerHTML = '<div id="root" style="width:1280px;height:720px"></div>'
    ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
    const root = createRoot(document.getElementById('root')!)

    const initialAddress = {
      treeId: 'demo',
      trail: [],
      nodeId: 'start',
      lang: 'en',
      defaultLang: 'en',
    }

    try {
      await act(async () => {
        root.render(
          <SpatialNodeProvider initialAddress={initialAddress} initialCameraMode="focused">
            <SpatialNodeStage
              topology={MINI_TOPOLOGY}
              initialNodePayload={INITIAL_PAYLOAD}
              initialAddress={initialAddress}
              initialCameraMode="focused"
            >
              <div data-testid="ssr-fallback">SSR Fallback</div>
            </SpatialNodeStage>
          </SpatialNodeProvider>,
        )
      })

      const canvas = document.querySelector('[data-spatial-canvas]')!
      expect(canvas).not.toBeNull()
      expect(canvas.getAttribute('data-camera-mode')).toBe('focused')
      expect(document.querySelector('[data-view-toggle]')).toBeNull()
      expect(document.querySelector('[data-view-option]')).toBeNull()
      expect(fetchSpy).not.toHaveBeenCalled()

      expect(document.querySelector('.bubble[data-node="start"]')).not.toBeNull()

      const nextNode = document.querySelector<HTMLElement>('[data-graph-node="next"]')!
      expect(nextNode).not.toBeNull()

      await act(async () => {
        nextNode.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
        await new Promise((resolve) => setTimeout(resolve, 20))
      })

      expect(fetchSpy).toHaveBeenCalledWith(
        '/demo/node.json?id=next',
        expect.objectContaining({ credentials: 'omit' }),
      )
      expect(window.location.pathname).toBe('/demo/next')
      expect(document.querySelector('.bubble[data-node="next"]')).not.toBeNull()
    } finally {
      act(() => {
        root.unmount()
      })
      vi.unstubAllGlobals()
      document.body.innerHTML = ''
    }
  })

  test('honours initialCameraMode="overview" for legacy ?view=graph bookmarks cleanly', async () => {
    setupShims()
    window.history.replaceState(null, '', '/demo/start?view=graph')
    document.body.innerHTML = '<div id="root" style="width:1280px;height:720px"></div>'
    ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
    const root = createRoot(document.getElementById('root')!)

    const initialAddress = {
      treeId: 'demo',
      trail: [],
      nodeId: 'start',
      lang: 'en',
      defaultLang: 'en',
    }

    try {
      await act(async () => {
        root.render(
          <SpatialNodeProvider initialAddress={initialAddress} initialCameraMode="overview">
            <SpatialNodeStage
              topology={MINI_TOPOLOGY}
              initialNodePayload={INITIAL_PAYLOAD}
              initialAddress={initialAddress}
              initialCameraMode="overview"
            >
              <div>Fallback</div>
            </SpatialNodeStage>
          </SpatialNodeProvider>,
        )
      })

      const canvas = document.querySelector('[data-spatial-canvas]')!
      expect(canvas.getAttribute('data-camera-mode')).toBe('overview')
      expect(document.querySelector('[data-graph-search] input[role="combobox"]')).not.toBeNull()
    } finally {
      act(() => {
        root.unmount()
      })
      document.body.innerHTML = ''
    }
  })
})
