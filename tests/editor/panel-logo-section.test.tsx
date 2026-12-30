// @vitest-environment jsdom
import { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { panelLogoWords } from '../../src/admin/editor-chrome.tsx'
import { editorWords } from '../../src/admin/slots.tsx'
import { chrome } from '../../src/chrome.ts'
import { Editor } from '../../src/editor/Editor.tsx'
import { PanelLogoSection } from '../../src/editor/PanelLogoSection.tsx'
import type { PanelLogoState } from '../../src/store/panel-logo.ts'

const refreshMock = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: refreshMock, push: vi.fn() }),
}))

const ui = chrome('en')
const words = panelLogoWords(ui)
const loginWords = {
  email: ui.email,
  password: ui.password,
  signIn: ui.signIn,
  loginFailed: ui.loginFailed,
  loginLocked: ui.loginLocked,
  requestFailed: ui.requestFailed,
  sessionNotKept: ui.sessionNotKept,
}

const LAB_AGRI = { id: 'agrifood', name: 'ELSA Lab Agrifood', imageHref: '/labs/agrifood/agri.png' }
const LAB_HEALTH = { id: 'health', name: 'ELSA Lab Health', imageHref: '/labs/health/health.png' }
const LAB_EMPTY = { id: 'ethics', name: 'ELSA Lab Ethics', imageHref: null }

function Harness({ initial }: { initial: PanelLogoState }) {
  const [state, setState] = useState(initial)
  return (
    <Editor
      treeId="collab-tree"
      lang="en"
      languages={['en']}
      words={editorWords(ui)}
      loginWords={loginWords}
      adminHref="/admin"
      nodes={{}}
      violations={[]}
      tree={{ advisory: 0, published: false, servable: false }}
    >
      <PanelLogoSection treeId="collab-tree" state={state} onChange={setState} words={words} />
    </Editor>
  )
}

describe('PanelLogoSection (single-lab and multi-lab collaboration logo picker/uploader)', () => {
  let container: HTMLDivElement
  let root: ReturnType<typeof createRoot>

  beforeEach(() => {
    ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
    refreshMock.mockReset()
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  })

  test('single-lab tree shows participating lab, preview, and automatic notice without multi-lab picker', () => {
    act(() => {
      root.render(
        <Harness
          initial={{
            panelLogo: { kind: 'auto' },
            participatingLabs: [LAB_AGRI],
            resolved: {
              source: 'single-lab',
              imageHref: LAB_AGRI.imageHref,
              alt: LAB_AGRI.name,
              labId: LAB_AGRI.id,
              needsSelection: false,
            },
          }}
        />,
      )
    })

    expect(container.querySelector('[data-participating-labs]')?.textContent).toContain('ELSA Lab Agrifood')
    expect(container.textContent).toContain(words.singleLabAutoLogo)
    expect(container.querySelector('[data-multi-lab-nudge]')).toBeNull()
    expect(container.querySelector('[data-panel-logo-upload]')).toBeNull()
  })

  test('multi-lab tree shows gentle nudge, disables lab without logo, allows choosing a lab logo, and allows uploading a custom collage', async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/admin/api/trees/collab-tree/panel-logo' && init?.method === 'PUT') {
        const body = JSON.parse(init.body as string) as { kind: string; labId?: string }
        if (body.kind === 'lab' && body.labId === 'health') {
          return new Response(
            JSON.stringify({
              panelLogo: { kind: 'lab', labId: 'health' },
              participatingLabs: [LAB_AGRI, LAB_HEALTH, LAB_EMPTY],
              resolved: {
                source: 'selected-lab',
                imageHref: LAB_HEALTH.imageHref,
                alt: LAB_HEALTH.name,
                labId: LAB_HEALTH.id,
                needsSelection: false,
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          )
        }
      }
      if (url === '/admin/api/trees/collab-tree/panel-logo/image' && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            panelLogo: { kind: 'custom', file: 'collage-12345678.png', alt: 'Joint collage' },
            participatingLabs: [LAB_AGRI, LAB_HEALTH, LAB_EMPTY],
            resolved: {
              source: 'custom-collaboration',
              imageHref: '/admin/api/trees/collab-tree/panel-logo/collage-12345678.png',
              alt: 'Joint collage',
              labId: null,
              needsSelection: false,
            },
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        )
      }
      return new Response(JSON.stringify({ error: 'type' }), { status: 415 })
    })
    vi.stubGlobal('fetch', fetchMock)

    act(() => {
      root.render(
        <Harness
          initial={{
            panelLogo: { kind: 'auto' },
            participatingLabs: [LAB_AGRI, LAB_HEALTH, LAB_EMPTY],
            resolved: {
              source: 'multi-lab-fallback',
              imageHref: LAB_AGRI.imageHref,
              alt: LAB_AGRI.name,
              labId: LAB_AGRI.id,
              needsSelection: true,
            },
          }}
        />,
      )
    })

    expect(container.querySelector('[data-multi-lab-nudge]')?.textContent).toContain(words.multiLabLogoNudge)
    const emptyLabBtn = container.querySelector<HTMLButtonElement>('[data-panel-logo-lab="ethics"]')!
    expect(emptyLabBtn.disabled).toBe(true)
    expect(emptyLabBtn.textContent).toContain(words.labHasNoLogo)

    const healthBtn = container.querySelector<HTMLButtonElement>('[data-panel-logo-lab="health"]')!
    await act(async () => {
      healthBtn.click()
      await new Promise((r) => setTimeout(r, 0))
    })

    expect(container.querySelector('[data-multi-lab-nudge]')).toBeNull()
    expect(container.querySelector('[data-panel-logo-preview]')?.getAttribute('data-panel-logo-preview')).toBe(
      'selected-lab',
    )
    expect(refreshMock).toHaveBeenCalledTimes(1)

    const fileInput = container.querySelector<HTMLInputElement>('[data-panel-logo-upload]')!
    const file = new File([new Uint8Array([137, 80, 78, 71])], 'collage.png', { type: 'image/png' })
    Object.defineProperty(fileInput, 'files', { value: [file], configurable: true })
    await act(async () => {
      fileInput.dispatchEvent(new Event('change', { bubbles: true }))
      await new Promise((r) => setTimeout(r, 0))
    })

    expect(container.querySelector('[data-panel-logo-preview]')?.getAttribute('data-panel-logo-preview')).toBe(
      'custom-collaboration',
    )
    expect(container.querySelector('[data-panel-logo-preview] img')?.getAttribute('src')).toBe(
      '/admin/api/trees/collab-tree/panel-logo/collage-12345678.png',
    )
    expect(refreshMock).toHaveBeenCalledTimes(2)
  })
})
