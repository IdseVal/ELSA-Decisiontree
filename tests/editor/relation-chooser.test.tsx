// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { chrome } from '../../src/chrome.ts'
import { Editor } from '../../src/editor/Editor.tsx'
import { RelationChooserSheet, type LocalNodeSummary, type RelationChooserWords } from '../../src/editor/RelationChooserSheet.tsx'
import { editorWords } from '../../src/admin/slots.tsx'
import type { DraftNode, NodeId } from '../../src/tree/types.ts'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}))

const ui = chrome('en')
const chooserWords: RelationChooserWords = {
  addNextStep: ui.addNextStep,
  treeEndsHere: ui.treeEndsHere,
  nextStepWords: ui.nextStepWords,
  endingText: ui.endingText,
  characters: ui.characters,
  confirm: ui.confirm,
  cancel: ui.cancel,
  close: ui.close,
  retry: ui.retry,
  requestFailed: ui.requestFailed,
  relationTargetNew: ui.relationTargetNew,
  relationTargetExisting: ui.relationTargetExisting,
  relationTargetExternal: ui.relationTargetExternal,
  chooseExternalTree: ui.chooseExternalTree,
  chooseExternalNode: ui.chooseExternalNode,
  noExternalTrees: ui.noExternalTrees,
  chooseExistingNode: ui.chooseExistingNode,
  noExistingNodes: ui.noExistingNodes,
  searchNodes: ui.searchNodes,
  changeExternalTree: ui.changeExternalTree,
  removeRelation: ui.removeRelation,
  manageRelations: ui.manageRelations,
  loadingTargets: ui.loadingTargets,
  graphNoResults: ui.graphNoResults,
}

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
  kind: 'draft-empty',
  title: { en: 'Root step' },
  description: { en: 'Start here.' },
  metadata: { version: '1' },
  sources: [],
  images: [],
  options: [],
  explainers: [],
  relations: [],
}

const localNodes: LocalNodeSummary[] = [
  { id: 'start', kind: 'step', title: { en: 'Root step' } },
  { id: 'assess', kind: 'step', title: { en: 'Risk assessment' } },
  { id: 'done', kind: 'terminal', title: { en: 'Final outcome' }, terminalLabel: { en: 'Done' } },
]

function setInputValue(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  setter.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

function clickRadixTab(tab: HTMLElement): void {
  tab.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, ctrlKey: false }))
  tab.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }))
  tab.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }))
  tab.click()
}

describe('RelationChooserSheet (3-tab New / Existing / External target chooser)', () => {
  let fetchMock: ReturnType<typeof vi.fn>
  let container: HTMLDivElement
  let root: ReturnType<typeof createRoot>

  beforeEach(() => {
    ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
    if (typeof globalThis.ResizeObserver === 'undefined') {
      Object.defineProperty(globalThis, 'ResizeObserver', {
        value: class ResizeObserver {
          observe() {}
          unobserve() {}
          disconnect() {}
        },
        configurable: true,
      })
    }
    if (typeof globalThis.PointerEvent === 'undefined') {
      Object.defineProperty(globalThis, 'PointerEvent', {
        value: MouseEvent,
        configurable: true,
      })
    }
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.startsWith('/admin/api/external-targets?')) {
        return new Response(
          JSON.stringify({
            trees: [
              {
                treeId: 'ethics-guide',
                title: { en: 'Ethics & Data Governance' },
                languages: ['en', 'nl'],
                defaultLanguage: 'en',
                authors: ['Dr. Maria van Dijk'],
                labs: [{ id: 'agrifood', name: 'ELSA Lab Agrifood' }],
                nodeCount: 3,
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (url === '/admin/api/external-targets/ethics-guide/nodes') {
        return new Response(
          JSON.stringify({
            treeId: 'ethics-guide',
            title: { en: 'Ethics & Data Governance' },
            languages: ['en', 'nl'],
            defaultLanguage: 'en',
            nodes: [
              { nodeId: 'start', kind: 'step', title: { en: 'Data stewardship check' } },
              { nodeId: 'ready', kind: 'terminal', title: { en: 'Governance ready' } },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (url === '/admin/api/trees/my-tree/graph') {
        return new Response(
          JSON.stringify({
            format: 'elsa-graph-topology/1',
            treeId: 'my-tree',
            languages: ['en'],
            defaultLanguage: 'en',
            root: 'start',
            hasStartPage: false,
            title: { en: 'My Tree' },
            nodes: localNodes.map((n) => ({ ...n, optionCount: 0, options: [], hasMainImage: false })),
            edges: [],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (init?.method === 'PATCH' || init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            revision: 2,
            node: startNode,
            violations: [],
            tree: { advisory: 0, published: false },
          }),
          { status: init.method === 'POST' ? 201 : 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      return new Response('null', { status: 404 })
    })
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    document.body.innerHTML = ''
    vi.unstubAllGlobals()
  })

  function mount(canEnd = true) {
    act(() => {
      root.render(
        <Editor
          treeId="my-tree"
          lang="en"
          languages={['en']}
          words={editorWords(ui)}
          loginWords={loginWords}
          adminHref="/admin"
          nodes={{ start: startNode }}
          violations={[]}
          tree={{ advisory: 0, published: false, servable: false }}
        >
          <RelationChooserSheet
            nodeId="start"
            lang="en"
            canEnd={canEnd}
            localNodes={localNodes}
            words={chooserWords}
          />
        </Editor>,
      )
    })
  }

  test('Existing node tab excludes self, searches local nodes, and sends add-relation with local nodeId', async () => {
    mount(true)
    const trigger = container.querySelector<HTMLButtonElement>('.structure-add > .sheet-open')!
    act(() => trigger.click())

    const dialog = document.querySelector('[role="dialog"]')!
    expect(dialog.hasAttribute('data-editor-ui')).toBe(true)

    const labelInput = dialog.querySelector<HTMLInputElement>('input[type="text"]')!
    act(() => setInputValue(labelInput, 'Revisit assessment'))

    const existingTab = dialog.querySelector<HTMLButtonElement>('[data-target-tab="existing"]')!
    await act(async () => {
      clickRadixTab(existingTab)
      await new Promise((r) => setTimeout(r, 0))
    })

    expect(dialog.querySelector('[data-local-node="start"]')).toBeNull()
    const assessOption = dialog.querySelector<HTMLButtonElement>('[data-local-node="assess"]')!
    expect(assessOption.textContent).toContain('Risk assessment')

    const confirmBtn = dialog.querySelector<HTMLButtonElement>('button[type="submit"]')!
    expect(confirmBtn.disabled).toBe(true)

    act(() => assessOption.click())
    expect(confirmBtn.disabled).toBe(false)

    await act(async () => {
      confirmBtn.click()
      await Promise.resolve()
    })

    const patchCall = fetchMock.mock.calls.find(
      ([url, init]) => url === '/admin/api/trees/my-tree/nodes/start' && (init as RequestInit)?.method === 'PATCH',
    )
    expect(patchCall).toBeDefined()
    expect(JSON.parse((patchCall![1] as RequestInit).body as string)).toEqual({
      op: 'add-relation',
      target: 'assess',
      label: { en: 'Revisit assessment' },
    })
  })

  test('External tree tab loads published trees with Lab + Creator, drills into nodes, and saves <tree-id>:<node-id>', async () => {
    mount(false)
    const trigger = container.querySelector<HTMLButtonElement>('.structure-add > .sheet-open')!
    act(() => trigger.click())

    const dialog = document.querySelector('[role="dialog"]')!
    const labelInput = dialog.querySelector<HTMLInputElement>('input[type="text"]')!
    act(() => setInputValue(labelInput, 'Open Ethics Guide'))

    const externalTab = dialog.querySelector<HTMLButtonElement>('[data-target-tab="external"]')!
    await act(async () => {
      clickRadixTab(externalTab)
      await new Promise((r) => setTimeout(r, 0))
    })

    const treeBtn = dialog.querySelector<HTMLButtonElement>('[data-external-tree="ethics-guide"]')!
    expect(treeBtn.textContent).toContain('Ethics & Data Governance')
    expect(treeBtn.textContent).toContain('ELSA Lab Agrifood')
    expect(treeBtn.textContent).toContain('Dr. Maria van Dijk')

    await act(async () => {
      treeBtn.click()
      await new Promise((r) => setTimeout(r, 0))
    })

    const nodeBtn = dialog.querySelector<HTMLButtonElement>('[data-external-node="ready"]')!
    expect(nodeBtn.textContent).toContain('Governance ready')
    act(() => nodeBtn.click())

    expect(dialog.querySelector('[data-selected-external-ref="ethics-guide:ready"]')).not.toBeNull()

    const confirmBtn = dialog.querySelector<HTMLButtonElement>('button[type="submit"]')!
    expect(confirmBtn.disabled).toBe(false)
    await act(async () => {
      confirmBtn.click()
      await new Promise((r) => setTimeout(r, 0))
    })

    const patchCall = fetchMock.mock.calls.find(
      ([url, init]) => url === '/admin/api/trees/my-tree/nodes/start' && (init as RequestInit)?.method === 'PATCH',
    )
    expect(patchCall).toBeDefined()
    expect(JSON.parse((patchCall![1] as RequestInit).body as string)).toEqual({
      op: 'add-relation',
      target: 'ethics-guide:ready',
      label: { en: 'Open Ethics Guide' },
    })
  })
})
