// @vitest-environment jsdom
import { act, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { chrome } from '../src/chrome.ts'
import { CrossTreeConfirmDialog, verifyExternalTarget } from '../src/components/CrossTreeConfirmDialog.tsx'
import { RelationTray, type RelationTrayItem } from '../src/components/RelationTray.tsx'
import type { NodeId, TreeId } from '../src/tree/types.ts'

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

describe('verifyExternalTarget', () => {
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
})

describe('CrossTreeConfirmDialog', () => {
  test('renders exact English and Dutch confirmation copy and calls onConfirm', async () => {
    const en = chrome('en')
    const onConfirm = vi.fn()
    const onOpenChange = vi.fn()

    await mount(
      <CrossTreeConfirmDialog
        open
        onOpenChange={onOpenChange}
        words={{
          title: en.crossTreeConfirmTitle,
          body: en.crossTreeConfirmBody('EU AI Act Applicability'),
          continueLabel: en.crossTreeContinue,
          cancelLabel: en.cancel,
        }}
        onConfirm={onConfirm}
      />,
    )

    const dialog = document.querySelector('[role="alertdialog"]')
    expect(dialog).not.toBeNull()
    expect(dialog!.textContent).toContain('Leave this decision tree?')
    expect(dialog!.textContent).toContain(
      'You will move to a different decision tree (EU AI Act Applicability), but you can always go back.',
    )

    const continueBtn = document.querySelector<HTMLButtonElement>('[data-cross-tree-continue]')!
    await act(async () => {
      continueBtn.click()
    })
    expect(onConfirm).toHaveBeenCalledTimes(1)

    const nl = chrome('nl')
    await act(async () => {
      root!.render(
        <CrossTreeConfirmDialog
          open
          onOpenChange={onOpenChange}
          words={{
            title: nl.crossTreeConfirmTitle,
            body: nl.crossTreeConfirmBody('EU AI-verordening'),
            continueLabel: nl.crossTreeContinue,
            cancelLabel: nl.cancel,
          }}
          onConfirm={onConfirm}
        />,
      )
    })
    expect(document.querySelector('[role="alertdialog"]')!.textContent).toContain('Deze beslisboom verlaten?')
    expect(document.querySelector('[role="alertdialog"]')!.textContent).toContain(
      'U gaat naar een andere beslisboom (EU AI-verordening), maar u kunt altijd terug.',
    )
  })
})

describe('RelationTray', () => {
  const ui = chrome('en')
  const words = {
    confirmTitle: ui.crossTreeConfirmTitle,
    continueLabel: ui.crossTreeContinue,
    cancelLabel: ui.cancel,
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
      targetLanguages: ['en', 'nl'],
      targetDefaultLang: 'en',
      confirmBody: ui.crossTreeConfirmBody('EU AI Act Guide'),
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

  test('cancelling the popup stays put; confirming navigates with updated trail and negotiated lang', async () => {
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

    const externalButton = container.querySelector<HTMLButtonElement>('[data-external-target="ai-act:start"]')!
    await act(async () => {
      externalButton.click()
    })
    expect(document.querySelector('[role="alertdialog"]')).not.toBeNull()

    await act(async () => {
      document.querySelector<HTMLButtonElement>('[data-cross-tree-cancel]')!.click()
    })
    expect(document.querySelector('[role="alertdialog"]')).toBeNull()
    expect(onNavigate).not.toHaveBeenCalled()

    await act(async () => {
      externalButton.click()
    })
    await act(async () => {
      document.querySelector<HTMLButtonElement>('[data-cross-tree-continue]')!.click()
    })
    expect(verifyTarget).toHaveBeenCalledWith('ai-act', 'start')
    expect(onNavigate).toHaveBeenCalledWith('/ai-act/start?lang=nl&trail=ethics%3Astart')
  })

  test('TOCTOU guard: if target becomes unavailable before Continue, closes dialog and disables the relation without navigating', async () => {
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
    await act(async () => {
      document.querySelector<HTMLButtonElement>('[data-cross-tree-continue]')!.click()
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
