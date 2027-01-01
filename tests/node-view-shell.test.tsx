// @vitest-environment jsdom
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, test, vi } from 'vitest'
import { NodeViewMain, NodeViewProvider, ViewModeToggle } from '../src/components/NodeViewShell.tsx'
import type { GraphTopology, LanguageTag, NodeId, TreeId } from '../src/tree/types.ts'

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
  }),
}))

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
      kind: 'terminal',
      title: { en: 'Start node', nl: 'Startstap' },
      terminalLabel: { en: 'End', nl: 'Einde' },
      optionCount: 0,
      options: [],
      hasMainImage: false,
    },
  ],
  edges: [],
}

describe('NodeViewShell', () => {
  test('renders Bubble View without fetching graph.json and fetches lazily on toggle to Graph View', async () => {
    setupShims()
    window.history.replaceState(null, '', '/demo/start')
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify(MINI_TOPOLOGY), { status: 200 }))
    vi.stubGlobal('fetch', fetchSpy)

    document.body.innerHTML = '<div id="root"></div>'
    ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
    const root = createRoot(document.getElementById('root')!)

    try {
      act(() => {
        root.render(
          <NodeViewProvider
            treeId={'demo' as TreeId}
            nodeId={'start' as NodeId}
            lang="en"
            defaultLang="en"
            uiLang={undefined}
            loadingLabel="Loading graph…"
            initialView="bubble"
            graphUrl="/demo/graph.json"
          >
            <ViewModeToggle
              baseHref="/demo/start"
              words={{ bubbleView: 'Bubble view', graphView: 'Graph view', graphViewSwitch: 'Reading view' }}
              uiLang={undefined}
            />
            <NodeViewMain>
              <div data-testid="bubble-content">Bubble body</div>
            </NodeViewMain>
          </NodeViewProvider>,
        )
      })

      expect(document.querySelector('[data-testid="bubble-content"]')).not.toBeNull()
      expect(document.querySelector('[data-graph-stage]')).toBeNull()
      expect(fetchSpy).not.toHaveBeenCalled()

      const graphLink = document.querySelector<HTMLAnchorElement>('[data-view-option="graph"]')!
      expect(graphLink.getAttribute('href')).toBe('/demo/start?view=graph')
      expect(document.querySelector('[data-view-option="bubble"]')?.getAttribute('aria-current')).toBe('page')

      await act(async () => {
        graphLink.click()
        await import('../src/components/GraphViewStage.tsx')
        await new Promise((resolve) => setTimeout(resolve, 0))
      })

      expect(window.location.search).toBe('?view=graph')
      expect(fetchSpy).toHaveBeenCalledTimes(1)
      expect(fetchSpy).toHaveBeenCalledWith('/demo/graph.json', expect.objectContaining({ signal: expect.any(AbortSignal) }))
      expect(document.querySelector('[data-graph-canvas]')).not.toBeNull()
      expect(document.querySelector('[data-testid="bubble-content"]')).toBeNull()

      const bubbleLink = document.querySelector<HTMLAnchorElement>('[data-view-option="bubble"]')!
      act(() => {
        bubbleLink.click()
      })
      expect(window.location.search).toBe('')
      expect(document.querySelector('[data-testid="bubble-content"]')).not.toBeNull()
    } finally {
      act(() => {
        root.unmount()
      })
      vi.unstubAllGlobals()
      document.body.innerHTML = ''
    }
  })

  test('keeps GraphCanvas, @xyflow/react, @dagrejs/dagre, CrossTreeConfirmDialog, motion/react, chrome dictionary, and tailwind-merge out of Bubble View static imports', async () => {
    const shellPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'components', 'NodeViewShell.tsx')
    const source = await readFile(shellPath, 'utf8')
    const staticImports = source
      .split('\n')
      .filter((line) => /^\s*import\s+/.test(line) && !/^\s*import\s+type\s+/.test(line))
      .join('\n')

    expect(staticImports).not.toMatch(/GraphCanvas|CrossTreeConfirmDialog|@xyflow\/react|@dagrejs\/dagre|MotionPrimitives|motion\/react|chrome\.ts|lib\/cn\.ts/)
    expect(source).toMatch(/lazy\(\s*\(\)\s*=>\s*import\(['"]\.\/GraphViewStage\.tsx['"]\)/)
    expect(source).toMatch(/import\(['"]\.\/MotionViewTogglePill\.tsx['"]\)/)
  })
})
