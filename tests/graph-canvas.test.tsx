// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, test } from 'vitest'
import { SpatialTreeCanvas } from '../src/components/SpatialTreeCanvas.tsx'
import type {
  DraftNode,
  ExternalThemePreview,
  GraphTopology,
  GraphTopologyExternalTarget,
  LanguageTag,
  NodeDetailPayload,
  NodeId,
  TreeId,
} from '../src/tree/types.ts'

const TARGET_THEME: ExternalThemePreview = {
  background: '#ffffff',
  surface: '#f0f3f7',
  text: '#2d2e33',
  accent: '#ffc600',
  'accent-secondary': '#159a2f',
  onAccent: '#2d2e33',
  onAccentSecondary: '#ffffff',
}

function setupBrowserShims(): void {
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
  title: { en: 'Stakeholder transparency', nl: 'Transparantie belanghebbenden' },
  description: { en: 'Assess stakeholder transparency.', nl: 'Beoordeel transparantie.' },
  metadata: { version: '1.0' },
  sources: [],
  images: [
    {
      file: 'cover.png',
      description: { en: 'Overview chart', nl: 'Overzichtskaart' },
      credit: 'ELSA Lab',
    },
  ],
  options: [
    { title: { en: 'Option 1', nl: 'Optie 1' }, target: 'opt-1' as NodeId },
    { title: { en: 'Option 2', nl: 'Optie 2' }, target: 'opt-2' as NodeId },
  ],
  explainers: [],
  relations: [
    { label: { en: 'Yes, documented', nl: 'Ja, gedocumenteerd' }, target: { kind: 'local', nodeId: 'ready' as NodeId } },
    {
      label: { en: 'Check AI Act', nl: 'Check AI-verordening' },
      target: {
        kind: 'external',
        treeId: 'ai-act-applicability-agrifood' as TreeId,
        nodeId: 'start' as NodeId,
        ref: 'ai-act-applicability-agrifood:start' as `${TreeId}:${NodeId}`,
      },
    },
  ],
}

const SAMPLE_TOPOLOGY: GraphTopology = {
  format: 'elsa-graph-topology/1',
  treeId: 'ethics-data-governance' as TreeId,
  languages: ['en', 'nl'] as LanguageTag[],
  defaultLanguage: 'en' as LanguageTag,
  root: 'start' as NodeId,
  hasStartPage: true,
  title: { en: 'Agrifood AI Ethics', nl: 'Agrifood AI Ethiek' },
  bubbleShape: { seed: 42, style: 'organic' },
  nodes: [
    {
      id: 'start' as NodeId,
      kind: 'step',
      title: START_NODE.title,
      optionCount: 2,
      options: [
        { index: 0, target: 'opt-1' as NodeId, title: { en: 'Option 1', nl: 'Optie 1' }, mainImageFile: 'opt1.png' },
        { index: 1, target: 'opt-2' as NodeId, title: { en: 'Option 2', nl: 'Optie 2' } },
      ],
      hasMainImage: true,
      mainImageFile: 'cover.png',
      mainImageDescription: { en: 'Overview chart', nl: 'Overzichtskaart' },
    },
    {
      id: 'ready' as NodeId,
      kind: 'terminal',
      title: { en: 'Governance complete', nl: 'Governance compleet' },
      terminalLabel: { en: 'Ready', nl: 'Gereed' },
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
      label: { en: 'Yes, documented', nl: 'Ja, gedocumenteerd' },
      target: { kind: 'local', nodeId: 'ready' as NodeId },
    },
    {
      id: 'start:1',
      source: 'start' as NodeId,
      index: 1,
      label: { en: 'Check AI Act', nl: 'Check AI-verordening' },
      target: {
        kind: 'external',
        treeId: 'ai-act-applicability-agrifood' as TreeId,
        nodeId: 'start' as NodeId,
        ref: 'ai-act-applicability-agrifood:start' as `${TreeId}:${NodeId}`,
        status: 'available',
        treeTitle: { en: 'EU AI Act Applicability', nl: 'EU AI-verordening' },
        nodeTitle: { en: 'Is your system an AI system?', nl: 'Is uw systeem een AI-systeem?' },
        languages: ['en', 'nl'] as LanguageTag[],
        defaultLanguage: 'en' as LanguageTag,
        themeColours: TARGET_THEME,
      },
    },
    {
      id: 'start:2',
      source: 'start' as NodeId,
      index: 2,
      label: { en: 'Retired guide', nl: 'Vervallen gids' },
      target: {
        kind: 'external',
        treeId: 'retired-tree' as TreeId,
        nodeId: 'root' as NodeId,
        ref: 'retired-tree:root' as `${TreeId}:${NodeId}`,
        status: 'unavailable',
      },
    },
  ],
}

const SAMPLE_PAYLOAD: NodeDetailPayload = {
  format: 'elsa-graph-node/1',
  treeId: 'ethics-data-governance' as TreeId,
  node: START_NODE,
  asides: {},
  externalTargets: {},
}

const SAMPLE_ADDRESS = {
  treeId: 'ethics-data-governance',
  trail: [],
  nodeId: 'start',
  lang: 'en',
  defaultLang: 'en',
}

function mountCanvas(element: React.ReactElement) {
  setupBrowserShims()
  document.body.innerHTML = '<div id="root" style="width:1280px;height:720px"></div>'
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  const container = document.getElementById('root')!
  const root = createRoot(container)
  act(() => {
    root.render(element)
  })
  return {
    container,
    cleanup() {
      act(() => {
        root.unmount()
      })
      document.body.innerHTML = ''
    },
  }
}

describe('SpatialTreeCanvas', () => {
  test('renders overview Fourier nodes with lazy main image, auto-placed side bubbles, live & unavailable portals, HUD controls, and search jump', () => {
    const selectedNodes: NodeId[] = []
    const selectedPortals: GraphTopologyExternalTarget[] = []

    const mounted = mountCanvas(
      <SpatialTreeCanvas
        topology={SAMPLE_TOPOLOGY}
        initialNodePayload={SAMPLE_PAYLOAD}
        lang="en"
        activeNodeId={'start' as NodeId}
        initialCameraMode="overview"
        address={SAMPLE_ADDRESS}
        onActiveNodeChange={(id) => selectedNodes.push(id)}
        onExternalTargetSelect={async (target) => {
          selectedPortals.push(target)
        }}
      />,
    )

    try {
      const startNode = document.querySelector<HTMLElement>('[data-graph-node="start"]')!
      expect(startNode).not.toBeNull()
      expect(startNode.getAttribute('data-active')).toBe('true')
      expect(startNode.getAttribute('aria-current')).toBe('location')
      expect(startNode.querySelector('[data-overview-bubble-shape="organic"]')).not.toBeNull()
      expect(startNode.querySelector('path.bubble-shape-path')).not.toBeNull()
      expect(startNode.textContent).toContain('Stakeholder transparency')

      const mainImg = startNode.querySelector<HTMLImageElement>('img.spatial-overview-image')!
      expect(mainImg).not.toBeNull()
      expect(mainImg.getAttribute('loading')).toBe('lazy')
      expect(mainImg.getAttribute('src')).toBe('/ethics-data-governance/images/cover.png')

      const satellites = startNode.querySelectorAll('[data-overview-side-bubbles="start"] [data-side-bubble]')
      expect(satellites).toHaveLength(2)

      const readyNode = document.querySelector<HTMLElement>('[data-graph-node="ready"]')!
      expect(readyNode).not.toBeNull()
      expect(readyNode.textContent).toContain('Governance complete')
      expect(readyNode.textContent).toContain('Ready')

      const livePortal = document.querySelector<HTMLElement>(
        '[data-graph-portal="ai-act-applicability-agrifood:start"]',
      )!
      expect(livePortal.getAttribute('data-portal-status')).toBe('available')
      expect(livePortal.hasAttribute('data-external-theme')).toBe(true)
      expect(livePortal.style.getPropertyValue('--ext-surface')).toBe('#f0f3f7')
      expect(livePortal.style.getPropertyValue('--ext-accent')).toBe('#ffc600')
      expect(livePortal.style.getPropertyValue('--ext-accent-secondary')).toBe('#159a2f')
      expect(livePortal.textContent).toContain('EU AI Act Applicability')

      const deadPortal = document.querySelector<HTMLElement>('[data-graph-portal="retired-tree:root"]')!
      expect(deadPortal.getAttribute('data-portal-status')).toBe('unavailable')
      expect(deadPortal.hasAttribute('data-external-theme')).toBe(false)
      expect(deadPortal.getAttribute('aria-disabled')).toBe('true')
      expect(deadPortal.textContent).toContain('External tree unavailable')

      for (const control of ['zoom-in', 'zoom-out', 'fit-view', 'center-active', 'toggle-minimap']) {
        expect(document.querySelector(`[data-graph-control="${control}"]`)).not.toBeNull()
      }
      expect(document.querySelector('[data-graph-search] input[role="combobox"]')).not.toBeNull()

      const minimapBtn = document.querySelector<HTMLButtonElement>('[data-graph-control="toggle-minimap"]')!
      const initialMiniMap = minimapBtn.getAttribute('aria-pressed')
      act(() => {
        minimapBtn.click()
      })
      expect(minimapBtn.getAttribute('aria-pressed')).not.toBe(initialMiniMap)

      act(() => {
        readyNode.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
        livePortal.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
        deadPortal.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      })
      expect(selectedNodes).toEqual(['ready'])
      expect(selectedPortals.map((p) => p.ref)).toEqual(['ai-act-applicability-agrifood:start'])
      expect(document.querySelector('[data-spatial-canvas]')?.getAttribute('data-camera-mode')).toBe('focused')
    } finally {
      mounted.cleanup()
    }
  })

  test('unavailableRefs prop immediately flips a previously live portal to disabled unavailable state', () => {
    const mounted = mountCanvas(
      <SpatialTreeCanvas
        topology={SAMPLE_TOPOLOGY}
        initialNodePayload={SAMPLE_PAYLOAD}
        lang="nl"
        activeNodeId={'start' as NodeId}
        initialCameraMode="overview"
        address={{ ...SAMPLE_ADDRESS, lang: 'nl' }}
        unavailableRefs={new Set(['ai-act-applicability-agrifood:start'])}
        onActiveNodeChange={() => {}}
        onExternalTargetSelect={async () => {}}
      />,
    )

    try {
      const flipped = document.querySelector<HTMLElement>(
        '[data-graph-portal="ai-act-applicability-agrifood:start"]',
      )!
      expect(flipped.getAttribute('data-portal-status')).toBe('unavailable')
      expect(flipped.hasAttribute('data-external-theme')).toBe(false)
      expect(flipped.textContent).toContain('Externe boom niet beschikbaar')
    } finally {
      mounted.cleanup()
    }
  })

  test('centers focused initial node for non-1280 initialViewport on frame 0 (never hardcoded x=260)', () => {
    const eightOptionNode: DraftNode = {
      ...START_NODE,
      options: Array.from({ length: 8 }, (_, idx) => ({
        title: { en: `Option ${idx + 1}` },
        target: `opt-${idx + 1}` as NodeId,
      })),
    }
    const eightOptionTopology: GraphTopology = {
      ...SAMPLE_TOPOLOGY,
      nodes: SAMPLE_TOPOLOGY.nodes.map((node) =>
        node.id === 'start'
          ? {
              ...node,
              optionCount: 8,
              options: eightOptionNode.options.map((opt, index) => ({
                index,
                target: opt.target,
                title: opt.title,
              })),
            }
          : node,
      ),
    }
    const eightOptionPayload: NodeDetailPayload = {
      ...SAMPLE_PAYLOAD,
      node: eightOptionNode,
    }

    for (const { viewport, expectedX, expectedW } of [
      { viewport: { width: 768, height: 920, windowHeight: 1024 }, expectedX: 12, expectedW: 744 },
      { viewport: { width: 1000, height: 608, windowHeight: 700 }, expectedX: 120, expectedW: 760 },
    ]) {
      const mounted = mountCanvas(
        <SpatialTreeCanvas
          topology={eightOptionTopology}
          initialNodePayload={eightOptionPayload}
          lang="en"
          activeNodeId={'start' as NodeId}
          initialCameraMode="focused"
          initialViewport={viewport}
          address={SAMPLE_ADDRESS}
          onActiveNodeChange={() => {}}
          onExternalTargetSelect={async () => {}}
        />,
      )
      try {
        const flowNode = document.querySelector<HTMLElement>('.react-flow__node[data-id="start"]')!
        expect(flowNode).not.toBeNull()
        const match = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(flowNode.style.transform)
        expect(match).not.toBeNull()
        expect(Number(match![1])).toBe(expectedX)
        const wrap = flowNode.querySelector<HTMLElement>('[data-focused-node="true"]')!
        expect(wrap.style.width).toBe(`${expectedW}px`)
      } finally {
        mounted.cleanup()
      }
    }
  })
})
