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

const THIRD_NODE: DraftNode = {
  id: 'third' as NodeId,
  kind: 'terminal',
  title: { en: 'Third step', nl: 'Derde stap' },
  description: { en: 'Third description', nl: 'Derde omschrijving' },
  metadata: { version: '1.0' },
  sources: [],
  images: [],
  options: [],
  explainers: [],
  terminal: { label: { en: 'Finished', nl: 'Afgerond' } },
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
    {
      id: 'third' as NodeId,
      kind: 'terminal',
      title: THIRD_NODE.title,
      terminalLabel: THIRD_NODE.terminal.label,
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

const THIRD_PAYLOAD: NodeDetailPayload = {
  format: 'elsa-graph-node/1',
  treeId: 'demo' as TreeId,
  node: THIRD_NODE,
  asides: {},
  externalTargets: {},
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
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

  test('ignores out-of-order node.json responses and popstate races so stale fetches cannot corrupt the active Bubble', async () => {
    setupShims()
    window.history.replaceState(null, '', '/demo/start')
    document.title = 'Start node - Demo'
    const nextDeferred = deferred<Response>()
    const thirdDeferred = deferred<Response>()
    const fetchSpy = vi.fn((url: string) => {
      if (url === '/demo/node.json?id=next') return nextDeferred.promise
      if (url === '/demo/node.json?id=third') return thirdDeferred.promise
      return Promise.resolve(new Response(null, { status: 404 }))
    })
    vi.stubGlobal('fetch', fetchSpy)

    document.body.innerHTML = '<div id="root" style="width:1280px;height:720px"></div>'
    ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
    const initialAddress = {
      treeId: 'demo',
      trail: [],
      nodeId: 'start',
      lang: 'en',
      defaultLang: 'en',
    }

    try {
      const root = createRoot(document.getElementById('root')!)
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
                <div>Fallback</div>
              </SpatialNodeStage>
            </SpatialNodeProvider>,
          )
        })

        const nextNode = document.querySelector<HTMLElement>('[data-graph-node="next"]')!
        const thirdNode = document.querySelector<HTMLElement>('[data-graph-node="third"]')!

        await act(async () => {
          nextNode.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
          thirdNode.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
          await Promise.resolve()
        })

        expect(window.location.pathname).toBe('/demo/start')
        expect(document.querySelector('.bubble[data-node="start"]')).not.toBeNull()

        await act(async () => {
          thirdDeferred.resolve(new Response(JSON.stringify(THIRD_PAYLOAD), { status: 200 }))
          await new Promise((resolve) => setTimeout(resolve, 20))
        })

        expect(window.location.pathname).toBe('/demo/third')
        expect(document.querySelector('.bubble[data-node="third"]')).not.toBeNull()
        expect(document.title).toBe('Third step - Demo')

        await act(async () => {
          nextDeferred.resolve(new Response(JSON.stringify(NEXT_PAYLOAD), { status: 200 }))
          await new Promise((resolve) => setTimeout(resolve, 20))
        })

        expect(window.location.pathname).toBe('/demo/third')
        expect(document.querySelector('.bubble[data-node="third"]')).not.toBeNull()
        expect(document.title).toBe('Third step - Demo')
      } finally {
        act(() => {
          root.unmount()
        })
      }

      const lateDeferred = deferred<Response>()
      fetchSpy.mockImplementationOnce(() => lateDeferred.promise)

      const popRoot = createRoot(document.getElementById('root')!)
      try {
        window.history.replaceState(null, '', '/demo/start')
        document.title = 'Start node - Demo'
        await act(async () => {
          popRoot.render(
            <SpatialNodeProvider initialAddress={initialAddress} initialCameraMode="focused">
              <SpatialNodeStage
                topology={MINI_TOPOLOGY}
                initialNodePayload={INITIAL_PAYLOAD}
                initialAddress={initialAddress}
                initialCameraMode="focused"
              >
                <div>Fallback</div>
              </SpatialNodeStage>
            </SpatialNodeProvider>,
          )
        })

        const nextForPop = document.querySelector<HTMLElement>('[data-graph-node="next"]')!
        await act(async () => {
          nextForPop.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
          await Promise.resolve()
        })

        await act(async () => {
          window.history.replaceState(null, '', '/demo/start')
          window.dispatchEvent(new PopStateEvent('popstate'))
          await new Promise((resolve) => setTimeout(resolve, 20))
        })

        await act(async () => {
          lateDeferred.resolve(new Response(JSON.stringify(NEXT_PAYLOAD), { status: 200 }))
          await new Promise((resolve) => setTimeout(resolve, 20))
        })

        expect(window.location.pathname).toBe('/demo/start')
        expect(document.querySelector('.bubble[data-node="start"]')).not.toBeNull()
      } finally {
        act(() => {
          popRoot.unmount()
        })
      }
    } finally {
      vi.unstubAllGlobals()
      document.body.innerHTML = ''
    }
  })

  test('keeps the current Bubble and URL intact when node.json fails with 404 or network error', async () => {
    setupShims()
    window.history.replaceState(null, '', '/demo/start')
    document.title = 'Start node - Demo'
    let failMode: '404' | 'network' | 'ok' = '404'
    const fetchSpy = vi.fn(async (url: string) => {
      if (url === '/demo/node.json?id=next') {
        if (failMode === '404') return new Response(null, { status: 404 })
        if (failMode === 'network') throw new TypeError('Failed to fetch')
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
              <div>Fallback</div>
            </SpatialNodeStage>
          </SpatialNodeProvider>,
        )
      })

      const nextNode = document.querySelector<HTMLElement>('[data-graph-node="next"]')!

      await act(async () => {
        nextNode.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
        await new Promise((resolve) => setTimeout(resolve, 20))
      })

      expect(window.location.pathname).toBe('/demo/start')
      expect(document.title).toBe('Start node - Demo')
      expect(document.querySelector('.bubble[data-node="start"]')).not.toBeNull()
      expect(document.querySelector('[data-spatial-canvas]')?.getAttribute('data-active-node')).toBe('start')

      failMode = 'network'
      await act(async () => {
        nextNode.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
        await new Promise((resolve) => setTimeout(resolve, 20))
      })

      expect(window.location.pathname).toBe('/demo/start')
      expect(document.title).toBe('Start node - Demo')
      expect(document.querySelector('.bubble[data-node="start"]')).not.toBeNull()

      failMode = 'ok'
      await act(async () => {
        nextNode.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
        await new Promise((resolve) => setTimeout(resolve, 20))
      })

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

  test('does not leak Starting Page up-arrow onto non-root Nodes while preserving cross-tree ancestor back-navigation', async () => {
    setupShims()
    const fetchSpy = vi.fn(async (url: string) => {
      if (url === '/demo/node.json?id=next') {
        return new Response(JSON.stringify(NEXT_PAYLOAD), { status: 200 })
      }
      return new Response(null, { status: 404 })
    })
    vi.stubGlobal('fetch', fetchSpy)

    const topologyWithStartPage: GraphTopology = {
      ...MINI_TOPOLOGY,
      hasStartPage: true,
    }
    const startPageTarget = { href: '/demo', title: 'Demo cover' }

    document.body.innerHTML = '<div id="root" style="width:1280px;height:720px"></div>'
    ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true

    try {
      const root = createRoot(document.getElementById('root')!)
      try {
        window.history.replaceState(null, '', '/demo/start')
        const startPageAddress = {
          treeId: 'demo',
          trail: [],
          nodeId: 'start',
          lang: 'en',
          defaultLang: 'en',
        }

        await act(async () => {
          root.render(
            <SpatialNodeProvider initialAddress={startPageAddress} initialCameraMode="focused">
              <SpatialNodeStage
                topology={topologyWithStartPage}
                initialNodePayload={INITIAL_PAYLOAD}
                initialAddress={startPageAddress}
                initialCameraMode="focused"
                initialBackTarget={startPageTarget}
                startAgainTarget={startPageTarget}
              >
                <div>Fallback</div>
              </SpatialNodeStage>
            </SpatialNodeProvider>,
          )
        })

        const rootUpArrow = document.querySelector<HTMLAnchorElement>('.bubble[data-node="start"] a.up-arrow')
        expect(rootUpArrow).not.toBeNull()
        expect(rootUpArrow?.getAttribute('href')).toBe('/demo')

        const nextNode = document.querySelector<HTMLElement>('[data-graph-node="next"]')!
        await act(async () => {
          nextNode.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
          await new Promise((resolve) => setTimeout(resolve, 20))
        })

        expect(document.querySelector('.bubble[data-node="next"]')).not.toBeNull()
        expect(document.querySelector('.bubble[data-node="next"] a.up-arrow')).toBeNull()

        const startNode = document.querySelector<HTMLElement>('[data-graph-node="start"]')!
        await act(async () => {
          startNode.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
          await new Promise((resolve) => setTimeout(resolve, 20))
        })

        expect(document.querySelector('.bubble[data-node="start"] a.up-arrow')?.getAttribute('href')).toBe('/demo')
      } finally {
        act(() => {
          root.unmount()
        })
      }

      const crossRoot = createRoot(document.getElementById('root')!)
      try {
        window.history.replaceState(null, '', '/demo/start?trail=origin:q1')
        const crossTrailAddress = {
          treeId: 'demo',
          trail: [],
          nodeId: 'start',
          lang: 'en',
          defaultLang: 'en',
          crossTrail: [{ treeId: 'origin' as TreeId, nodeId: 'q1' as NodeId }],
        }
        const crossBackTarget = { href: '/origin/q1', title: 'Origin question' }

        await act(async () => {
          crossRoot.render(
            <SpatialNodeProvider initialAddress={crossTrailAddress} initialCameraMode="focused">
              <SpatialNodeStage
                topology={topologyWithStartPage}
                initialNodePayload={INITIAL_PAYLOAD}
                initialAddress={crossTrailAddress}
                initialCameraMode="focused"
                initialBackTarget={crossBackTarget}
                startAgainTarget={startPageTarget}
              >
                <div>Fallback</div>
              </SpatialNodeStage>
            </SpatialNodeProvider>,
          )
        })

        expect(document.querySelector('.bubble[data-node="start"] a.up-arrow')?.getAttribute('href')).toBe('/origin/q1')

        const nextNodeCross = document.querySelector<HTMLElement>('[data-graph-node="next"]')!
        await act(async () => {
          nextNodeCross.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
          await new Promise((resolve) => setTimeout(resolve, 20))
        })

        expect(document.querySelector('.bubble[data-node="next"]')).not.toBeNull()
        expect(document.querySelector('.bubble[data-node="next"] a.up-arrow')?.getAttribute('href')).toBe('/origin/q1')
      } finally {
        act(() => {
          crossRoot.unmount()
        })
      }
    } finally {
      vi.unstubAllGlobals()
      document.body.innerHTML = ''
    }
  })
})
