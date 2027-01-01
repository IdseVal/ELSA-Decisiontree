// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, test } from 'vitest'
import { GraphCanvas } from '../src/components/GraphCanvas.tsx'
import type {
  GraphTopology,
  GraphTopologyExternalTarget,
  LanguageTag,
  NodeId,
  TreeId,
} from '../src/tree/types.ts'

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
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, value: 1024 })
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, value: 640 })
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
      title: { en: 'Stakeholder transparency', nl: 'Transparantie belanghebbenden' },
      optionCount: 2,
      options: [
        { index: 0, target: 'opt-1' as NodeId, title: { en: 'Option 1', nl: 'Optie 1' } },
        { index: 1, target: 'opt-2' as NodeId, title: { en: 'Option 2', nl: 'Optie 2' } },
      ],
      hasMainImage: true,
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
        treeTitle: { en: 'EU AI Act Applicability', nl: 'Toepasbaarheid EU AI-verordening' },
        nodeTitle: { en: 'Is your system an AI system?', nl: 'Is uw systeem een AI-systeem?' },
        languages: ['en', 'nl'] as LanguageTag[],
        defaultLanguage: 'en' as LanguageTag,
        themeColours: {
          background: '#ffffff',
          surface: '#f0f3f7',
          text: '#2d2e33',
          accent: '#ffc600',
          'accent-secondary': '#159a2f',
          onAccent: '#2d2e33',
          onAccentSecondary: '#ffffff',
        },
      },
    },
    {
      id: 'start:2',
      source: 'start' as NodeId,
      index: 2,
      label: { en: 'Archived policy', nl: 'Gearchiveerd beleid' },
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

function mountCanvas(element: React.ReactElement) {
  setupBrowserShims()
  document.body.innerHTML = '<div id="root" style="width:1024px;height:640px"></div>'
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

describe('GraphCanvas', () => {
  test('renders Fourier local nodes, active ring, live & unavailable portals, HUD controls, and search jump', () => {
    const selectedNodes: NodeId[] = []
    const selectedPortals: GraphTopologyExternalTarget[] = []

    const mounted = mountCanvas(
      <GraphCanvas
        topology={SAMPLE_TOPOLOGY}
        lang="en"
        activeNodeId={'start' as NodeId}
        onNodeSelect={(id) => selectedNodes.push(id)}
        onExternalPortalSelect={(target) => selectedPortals.push(target)}
      />,
    )

    try {
      const startNode = document.querySelector<HTMLElement>('[data-graph-node="start"]')!
      expect(startNode).not.toBeNull()
      expect(startNode.getAttribute('data-active')).toBe('true')
      expect(startNode.getAttribute('aria-current')).toBe('location')
      expect(startNode.querySelector('[data-bubble-miniature="organic"]')).not.toBeNull()
      expect(startNode.textContent).toContain('Stakeholder transparency')
      expect(startNode.textContent).toContain('2')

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
      expect(livePortal.textContent).toContain('Is your system an AI system?')

      const deadPortal = document.querySelector<HTMLElement>('[data-graph-portal="retired-tree:root"]')!
      expect(deadPortal.getAttribute('data-portal-status')).toBe('unavailable')
      expect(deadPortal.hasAttribute('data-external-theme')).toBe(false)
      expect(deadPortal.getAttribute('aria-disabled')).toBe('true')
      expect(deadPortal.textContent).toContain('External tree unavailable')

      // Keyboard activation triggers seams for local nodes and live portals, never unavailable portals
      act(() => {
        readyNode.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
        livePortal.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
        deadPortal.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      })
      expect(selectedNodes).toEqual(['ready'])
      expect(selectedPortals.map((p) => p.ref)).toEqual(['ai-act-applicability-agrifood:start'])

      // All five HUD buttons and search input exist with accessible names
      for (const control of ['zoom-in', 'zoom-out', 'fit-view', 'center-active', 'toggle-minimap']) {
        expect(document.querySelector(`[data-graph-control="${control}"]`)).not.toBeNull()
      }
      expect(document.querySelector('[data-graph-search] input[role="combobox"]')).not.toBeNull()

      // MiniMap toggles cleanly
      const minimapBtn = document.querySelector<HTMLButtonElement>('[data-graph-control="toggle-minimap"]')!
      const initialMiniMap = minimapBtn.getAttribute('aria-pressed')
      act(() => {
        minimapBtn.click()
      })
      expect(minimapBtn.getAttribute('aria-pressed')).not.toBe(initialMiniMap)
    } finally {
      mounted.cleanup()
    }
  })

  test('unavailableRefs prop immediately flips a previously live portal to disabled unavailable state', () => {
    const mounted = mountCanvas(
      <GraphCanvas
        topology={SAMPLE_TOPOLOGY}
        lang="nl"
        activeNodeId={'start' as NodeId}
        unavailableRefs={new Set(['ai-act-applicability-agrifood:start'])}
        onNodeSelect={() => {}}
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
})
