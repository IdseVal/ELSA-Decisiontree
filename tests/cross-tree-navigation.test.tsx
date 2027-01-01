// @vitest-environment jsdom
import { act, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { chrome } from '../src/chrome.ts'
import { externalThemeVars, verifyExternalTarget } from '../src/components/cross-tree.ts'
import { RelationTray, type RelationTrayItem } from '../src/components/RelationTray.tsx'
import { contrast } from '../src/contrast.ts'
import type { ExternalThemePreview, NodeId, TreeId } from '../src/tree/types.ts'

let root: Root | null = null
let host: HTMLDivElement | null = null
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

async function mount(element: ReactElement): Promise<HTMLDivElement> {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => {
    root!.render(element)
  })
  return host
}

afterEach(async () => {
  if (root) {
    await act(async () => {
      root!.unmount()
    })
  }
  host?.remove()
  root = null
  host = null
  document.body.innerHTML = ''
})

const AGRI_THEME: ExternalThemePreview = {
  background: '#ffffff',
  surface: '#f0f3f7',
  text: '#2d2e33',
  accent: '#ffc600',
  'accent-secondary': '#159a2f',
  onAccent: '#2d2e33',
  onAccentSecondary: '#ffffff',
}

describe('verifyExternalTarget & externalThemeVars', () => {
  test('returns available with target languages when graph.json lists the live step or terminal node', async () => {
    const fetcher = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          treeId: 'ai-act-applicability-agrifood',
          languages: ['en', 'nl'],
          defaultLanguage: 'en',
          nodes: [
            { id: 'start', kind: 'step' },
            { id: 'aside', kind: 'explanation' },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )

    expect(await verifyExternalTarget('ai-act-applicability-agrifood', 'start', fetcher)).toEqual({
      available: true,
      languages: ['en', 'nl'],
      defaultLanguage: 'en',
    })
    expect(await verifyExternalTarget('ai-act-applicability-agrifood', 'aside', fetcher)).toEqual({
      available: false,
    })
    expect(await verifyExternalTarget('ai-act-applicability-agrifood', 'missing', fetcher)).toEqual({
      available: false,
    })
  })

  test('returns unavailable on 404 or network failure without throwing', async () => {
    const notFound = vi.fn().mockResolvedValue(new Response(null, { status: 404 }))
    expect(await verifyExternalTarget('hidden-tree', 'start', notFound)).toEqual({ available: false })

    const networkError = vi.fn().mockRejectedValue(new Error('offline'))
    expect(await verifyExternalTarget('hidden-tree', 'start', networkError)).toEqual({ available: false })
  })

  test('maps ExternalThemePreview into the 7 scoped --ext-* CSS custom properties', () => {
    expect(externalThemeVars(AGRI_THEME)).toEqual({
      '--ext-bg': '#ffffff',
      '--ext-surface': '#f0f3f7',
      '--ext-text': '#2d2e33',
      '--ext-accent': '#ffc600',
      '--ext-accent-secondary': '#159a2f',
      '--ext-on-accent': '#2d2e33',
      '--ext-on-accent-secondary': '#ffffff',
    })
    expect(contrast(AGRI_THEME.text, AGRI_THEME.surface)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(AGRI_THEME.onAccent, AGRI_THEME.accent)).toBeGreaterThanOrEqual(4.5)
  })
})

describe('RelationTray seamless cross-tree navigation (V2.1)', () => {
  const ui = chrome('en')
  const words = {
    unavailableLabel: ui.crossTreeUnavailable,
  }

  const baseItems: RelationTrayItem[] = [
    {
      kind: 'local',
      key: 'local-0',
      href: '/ethics/start/next',
      slides: true,
      label: 'Local step',
      labelLang: undefined,
      name: 'Local step: Next question',
    },
    {
      kind: 'external-available',
      key: 'ext-1',
      targetKey: 'ai-act:start',
      treeId: 'ai-act' as TreeId,
      nodeId: 'start' as NodeId,
      label: 'Check EU AI Act',
      labelLang: undefined,
      targetTreeTitle: 'EU AI Act Guide',
      targetTreeTitleLang: undefined,
      targetLanguages: ['en', 'nl'],
      targetDefaultLang: 'en',
      themeColours: AGRI_THEME,
      hint: ui.crossTreeRelationHint('EU AI Act Guide'),
      name: 'Check EU AI Act: Opens another decision tree: EU AI Act Guide',
    },
    {
      kind: 'external-unavailable',
      key: 'ext-2',
      targetKey: 'unpublished:start',
      label: 'Archived guide',
      labelLang: undefined,
      name: 'Archived guide',
    },
  ]

  test('styles available external button in target Tree palette with target Tree title and navigates immediately with zero popup', async () => {
    const onNavigate = vi.fn()
    const verifyTarget = vi.fn().mockResolvedValue({
      available: true,
      languages: ['en', 'nl'],
      defaultLanguage: 'en',
    })

    const container = await mount(
      <RelationTray
        items={baseItems}
        className="answers answers--3"
        unbounded={false}
        currentLang="nl"
        nextTrail={[{ treeId: 'ethics' as TreeId, nodeId: 'start' as NodeId }]}
        words={words}
        uiLang={undefined}
        onNavigate={onNavigate}
        verifyTarget={verifyTarget}
      />,
    )

    const unavailable = container.querySelector<HTMLButtonElement>('[data-external-unavailable]')!
    expect(unavailable.disabled).toBe(true)
    expect(unavailable.getAttribute('aria-disabled')).toBe('true')
    expect(unavailable.textContent).toContain('External tree unavailable')
    expect(unavailable.hasAttribute('data-external-theme')).toBe(false)

    const externalButton = container.querySelector<HTMLButtonElement>('[data-external-target="ai-act:start"]')!
    expect(externalButton.hasAttribute('data-external-theme')).toBe(true)
    expect(externalButton.style.getPropertyValue('--ext-surface')).toBe('#f0f3f7')
    expect(externalButton.style.getPropertyValue('--ext-accent')).toBe('#ffc600')
    expect(externalButton.style.getPropertyValue('--ext-accent-secondary')).toBe('#159a2f')
    expect(externalButton.style.getPropertyValue('--ext-text')).toBe('#2d2e33')
    expect(externalButton.style.getPropertyValue('--ext-on-accent')).toBe('#2d2e33')
    expect(externalButton.querySelector('[data-external-tree-title]')?.textContent).toBe('EU AI Act Guide')

    await act(async () => {
      externalButton.click()
    })

    expect(document.querySelector('[role="alertdialog"]')).toBeNull()
    expect(document.querySelector('[data-cross-tree-dialog]')).toBeNull()
    expect(verifyTarget).toHaveBeenCalledWith('ai-act', 'start')
    expect(onNavigate).toHaveBeenCalledWith('/ai-act/start?lang=nl&trail=ethics%3Astart')
  })

  test('TOCTOU guard: if target becomes unavailable before click completes, aborts in place and disables the relation without navigating or opening a popup', async () => {
    const onNavigate = vi.fn()
    const verifyTarget = vi.fn().mockResolvedValue({ available: false })

    const container = await mount(
      <RelationTray
        items={baseItems}
        className="answers answers--3"
        unbounded={false}
        currentLang="en"
        nextTrail={[{ treeId: 'ethics' as TreeId, nodeId: 'start' as NodeId }]}
        words={words}
        uiLang={undefined}
        onNavigate={onNavigate}
        verifyTarget={verifyTarget}
      />,
    )

    const externalButton = container.querySelector<HTMLButtonElement>('[data-external-target="ai-act:start"]')!
    await act(async () => {
      externalButton.click()
    })

    expect(document.querySelector('[role="alertdialog"]')).toBeNull()
    expect(onNavigate).not.toHaveBeenCalled()
    const disabledButtons = [...container.querySelectorAll<HTMLButtonElement>('[data-external-unavailable]')]
    expect(disabledButtons).toHaveLength(2)
    expect(disabledButtons[0]!.disabled).toBe(true)
    expect(disabledButtons[0]!.textContent).toContain('Check EU AI Act')
    expect(disabledButtons[0]!.textContent).toContain('External tree unavailable')
  })
})
