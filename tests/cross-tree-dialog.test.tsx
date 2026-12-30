// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, test } from 'vitest'
import {
  buildCrossTreeDestinationUrl,
  CrossTreeConfirmDialog,
  type CrossTreeTarget,
} from '../src/components/CrossTreeConfirmDialog.tsx'
import type { LanguageTag, NodeId, TreeId } from '../src/tree/types.ts'
import { MAX_TRAIL_ENTRIES, parseTrailParam, type TrailEntry } from '../src/url.ts'

const TARGET: CrossTreeTarget = {
  treeId: 'ethics-data-governance' as TreeId,
  nodeId: 'start' as NodeId,
  ref: 'ethics-data-governance:start' as `${TreeId}:${NodeId}`,
  treeTitle: {
    en: 'Agrifood AI Ethics & Data Governance',
    nl: 'Agrifood AI Ethiek & Datagovernance',
  },
  nodeTitle: {
    en: 'Assess stakeholder governance',
    nl: 'Beoordeel governance van belanghebbenden',
  },
}

function mount(render: () => React.ReactElement) {
  document.body.innerHTML = '<div id="root"></div>'
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  const container = document.getElementById('root')!
  const root = createRoot(container)
  act(() => {
    root.render(render())
  })
  return {
    cleanup() {
      act(() => {
        root.unmount()
      })
      document.body.innerHTML = ''
    },
  }
}

describe('buildCrossTreeDestinationUrl', () => {
  test('negotiates language and appends bounded cross-tree trail', () => {
    const urlSameDefault = buildCrossTreeDestinationUrl({
      targetTreeId: 'ethics-data-governance' as TreeId,
      targetNodeId: 'start' as NodeId,
      targetLanguages: ['en', 'nl'] as LanguageTag[],
      targetDefaultLanguage: 'en' as LanguageTag,
      currentLang: 'en',
      currentTreeId: 'ai-act-applicability-agrifood' as TreeId,
      currentNodeId: 'high-risk' as NodeId,
      existingTrail: [],
      includeTrail: true,
    })
    expect(urlSameDefault).toBe('/ethics-data-governance/start?trail=ai-act-applicability-agrifood%3Ahigh-risk')

    const urlKeepNonDefault = buildCrossTreeDestinationUrl({
      targetTreeId: 'ethics-data-governance' as TreeId,
      targetNodeId: 'start' as NodeId,
      targetLanguages: ['en', 'nl'] as LanguageTag[],
      targetDefaultLanguage: 'en' as LanguageTag,
      currentLang: 'nl',
      currentTreeId: 'ai-act-applicability-agrifood' as TreeId,
      currentNodeId: 'high-risk' as NodeId,
      existingTrail: [{ treeId: 'tree-a' as TreeId, nodeId: 'root' as NodeId }],
      includeTrail: true,
    })
    expect(urlKeepNonDefault).toBe(
      '/ethics-data-governance/start?lang=nl&trail=tree-a%3Aroot%2Cai-act-applicability-agrifood%3Ahigh-risk',
    )

    const urlFallbackDefault = buildCrossTreeDestinationUrl({
      targetTreeId: 'french-only' as TreeId,
      targetNodeId: 'start' as NodeId,
      targetLanguages: ['fr'] as LanguageTag[],
      targetDefaultLanguage: 'fr' as LanguageTag,
      currentLang: 'nl',
      currentTreeId: 'ai-act-applicability-agrifood' as TreeId,
      currentNodeId: 'start' as NodeId,
      existingTrail: [],
      includeTrail: true,
    })
    expect(urlFallbackDefault).toBe('/french-only/start?trail=ai-act-applicability-agrifood%3Astart')
  })

  test('evicts oldest trail entry beyond MAX_TRAIL_ENTRIES', () => {
    const existingTrail: TrailEntry[] = Array.from({ length: MAX_TRAIL_ENTRIES }, (_, i) => ({
      treeId: 'tree-a' as TreeId,
      nodeId: `n-${i}` as NodeId,
    }))
    const url = buildCrossTreeDestinationUrl({
      targetTreeId: 'tree-b' as TreeId,
      targetNodeId: 'start' as NodeId,
      targetLanguages: ['en'] as LanguageTag[],
      targetDefaultLanguage: 'en' as LanguageTag,
      currentLang: 'en',
      currentTreeId: 'tree-a' as TreeId,
      currentNodeId: 'latest' as NodeId,
      existingTrail,
      includeTrail: true,
    })
    const parsed = parseTrailParam(new URL(url, 'https://example.org').searchParams.get('trail'))
    expect(parsed).toHaveLength(MAX_TRAIL_ENTRIES)
    expect(parsed[0]!.nodeId).toBe('n-1')
    expect(parsed.at(-1)!.nodeId).toBe('latest')
  })
})

describe('CrossTreeConfirmDialog', () => {
  test('renders exact English and Dutch contract copy and cancels without navigating', () => {
    const navigated: string[] = []
    let closed = false

    const mountedEn = mount(() => (
      <CrossTreeConfirmDialog
        open
        target={TARGET}
        lang="en"
        currentTreeId={'ai-act-applicability-agrifood' as TreeId}
        currentNodeId={'high-risk' as NodeId}
        onOpenChange={(next) => {
          if (!next) closed = true
        }}
        onNavigate={(url) => navigated.push(url)}
      />
    ))
    try {
      const dialog = document.querySelector('[role="alertdialog"]')!
      expect(dialog).not.toBeNull()
      expect(dialog.textContent).toContain('Leave this decision tree?')
      expect(dialog.textContent).toContain(
        'You will move to a different decision tree (Agrifood AI Ethics & Data Governance), but you can always go back.',
      )
      const cancelBtn = [...dialog.querySelectorAll('button')].find((b) => b.textContent === 'Cancel')!
      act(() => {
        cancelBtn.click()
      })
      expect(closed).toBe(true)
      expect(navigated).toEqual([])
    } finally {
      mountedEn.cleanup()
    }

    const mountedNl = mount(() => (
      <CrossTreeConfirmDialog
        open
        target={TARGET}
        lang="nl"
        currentTreeId={'ai-act-applicability-agrifood' as TreeId}
        currentNodeId={'high-risk' as NodeId}
        onOpenChange={() => {}}
      />
    ))
    try {
      const dialog = document.querySelector('[role="alertdialog"]')!
      expect(dialog.textContent).toContain('Deze beslisboom verlaten?')
      expect(dialog.textContent).toContain(
        'U gaat naar een andere beslisboom (Agrifood AI Ethiek & Datagovernance), maar u kunt altijd terug.',
      )
      expect(dialog.textContent).toContain('Doorgaan')
      expect(dialog.textContent).toContain('Annuleren')
    } finally {
      mountedNl.cleanup()
    }
  })

  test('re-verifies live availability on Continue and navigates with updated trail', async () => {
    const navigated: string[] = []
    const unavailable: string[] = []

    const mounted = mount(() => (
      <CrossTreeConfirmDialog
        open
        target={TARGET}
        lang="nl"
        currentTreeId={'ai-act-applicability-agrifood' as TreeId}
        currentNodeId={'high-risk' as NodeId}
        onOpenChange={() => {}}
        onNavigate={(url) => navigated.push(url)}
        onTargetUnavailable={(ref) => unavailable.push(ref)}
        verifyTarget={async () => ({
          available: true,
          languages: ['en', 'nl'] as LanguageTag[],
          defaultLanguage: 'en' as LanguageTag,
        })}
      />
    ))
    try {
      const dialog = document.querySelector('[role="alertdialog"]')!
      const continueBtn = [...dialog.querySelectorAll('button')].find((b) => b.textContent?.includes('Doorgaan'))!
      await act(async () => {
        continueBtn.click()
      })
      expect(unavailable).toEqual([])
      expect(navigated).toEqual([
        '/ethics-data-governance/start?lang=nl&trail=ai-act-applicability-agrifood%3Ahigh-risk',
      ])
    } finally {
      mounted.cleanup()
    }
  })

  test('handles TOCTOU mid-session unpublish without navigating and marks target unavailable', async () => {
    const navigated: string[] = []
    const unavailable: string[] = []
    let openState = true

    const mounted = mount(() => (
      <CrossTreeConfirmDialog
        open={openState}
        target={TARGET}
        lang="en"
        currentTreeId={'ai-act-applicability-agrifood' as TreeId}
        currentNodeId={'high-risk' as NodeId}
        onOpenChange={(next) => {
          openState = next
        }}
        onNavigate={(url) => navigated.push(url)}
        onTargetUnavailable={(ref) => unavailable.push(ref)}
        verifyTarget={async () => ({ available: false })}
      />
    ))
    try {
      const dialog = document.querySelector('[role="alertdialog"]')!
      const continueBtn = [...dialog.querySelectorAll('button')].find((b) => b.textContent?.includes('Continue'))!
      await act(async () => {
        continueBtn.click()
      })
      expect(navigated).toEqual([])
      expect(unavailable).toEqual(['ethics-data-governance:start'])
      expect(openState).toBe(false)
    } finally {
      mounted.cleanup()
    }
  })
})
