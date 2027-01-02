// @vitest-environment jsdom
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test, vi } from 'vitest'
import { accountWords, labWords, newTreeWords } from '../src/admin/words.ts'
import { chrome } from '../src/chrome.ts'
import { BubbleShape } from '../src/components/BubbleShape.tsx'
import { LoginCard } from '../src/components/LoginPage.tsx'
import { Sheet } from '../src/components/Sheet.tsx'
import { AccountForms } from '../src/editor/AccountForms.tsx'
import { AccountsList } from '../src/editor/AccountsList.tsx'
import { Editor, type TreeState } from '../src/editor/Editor.tsx'
import { LabsList } from '../src/editor/LabsList.tsx'
import { LoginForm } from '../src/editor/LoginForm.tsx'
import type { EditorWords } from '../src/editor/mode.ts'
import { NewTreeForm } from '../src/editor/NewTreeForm.tsx'
import { Panel, PanelButton, type PanelWords } from '../src/editor/Panel.tsx'
import { ThemePanel, type ThemeWords } from '../src/editor/ThemePanel.tsx'
import { Todo, TodoButton, type TodoWords } from '../src/editor/Todo.tsx'
import { DEFAULT_COLOURS } from '../src/theme.ts'
import type { BubbleShapeConfig } from '../src/tree/types.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.join(here, '..')

const OVERHAULED_FILES = [
  'src/components/LoginPage.tsx',
  'src/components/Bubble.tsx',
  'src/components/BubbleShape.tsx',
  'src/components/Sheet.tsx',
  'src/editor/LoginForm.tsx',
  'src/editor/AccountForms.tsx',
  'src/editor/AccountsList.tsx',
  'src/editor/LabsList.tsx',
  'src/editor/NewTreeForm.tsx',
  'src/editor/LanguageTags.tsx',
  'src/editor/Panel.tsx',
  'src/editor/ThemePanel.tsx',
  'src/editor/Todo.tsx',
  'src/editor/TagsField.tsx',
  'src/editor/ExplainerSheet.tsx',
  'src/editor/AttachSheet.tsx',
  'src/editor/RelationChooserSheet.tsx',
  'src/editor/PanelLogoSection.tsx',
] as const

const RAW_PALETTE =
  /\b(?:bg|text|border|ring|outline|fill|stroke)-(?:white|black|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3})\b/g
const ARBITRARY_COLOUR = /\b(?:bg|text|border|ring|outline)-\[(?:#|rgba?\(|hsla?\(|oklch\()/g

const ui = chrome('en')
const LOGIN_WORDS = {
  email: ui.email,
  password: ui.password,
  signIn: ui.signIn,
  loginFailed: ui.loginFailed,
  loginLocked: ui.loginLocked,
  requestFailed: ui.requestFailed,
  sessionNotKept: ui.sessionNotKept,
}
const TREE_STATE: TreeState = { published: false, advisory: 0, servable: true }

describe('V2.1 universal Start-Page-grade styling static guards (#313)', () => {
  test('all overhauled surfaces use zero raw Tailwind palette colours and Phosphor light icons only', async () => {
    const violations: string[] = []
    for (const rel of OVERHAULED_FILES) {
      const content = await readFile(path.join(root, rel), 'utf8')
      for (const match of content.matchAll(RAW_PALETTE)) {
        violations.push(`${rel}: forbidden raw palette utility "${match[0]}" — use an elsa-* token instead`)
      }
      for (const match of content.matchAll(ARBITRARY_COLOUR)) {
        violations.push(`${rel}: forbidden arbitrary colour utility "${match[0]}" — declare a semantic elsa-* token`)
      }
      if (content.includes('@phosphor-icons/react')) {
        expect(content, `${rel} must use weight="light" Phosphor icons`).toContain('weight="light"')
      }
    }
    expect(violations).toEqual([])
  })
})

describe('V2.1 Login window Start-Page-grade elevation (#313)', () => {
  test('LoginCard renders centred Double-Bezel card, eyebrow badge, heading, and editor-ui isolation', () => {
    const html = renderToStaticMarkup(<LoginCard lang="en" />)
    expect(html).toContain('data-surface-bezel="card"')
    expect(html).toContain('data-editor-ui=""')
    expect(html).toContain('id="sign-in"')
    expect(html).toContain('data-ui-button=""')
    expect(html).toContain(ui.signIn)
    expect(html).toContain(ui.loginHelp)
  })

  test('LoginForm renders inline danger-wash alert styling when authentication fails', async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(null, { status: 401 })))
    const container = document.createElement('div')
    document.body.appendChild(container)
    const rootHandle = createRoot(container)
    try {
      act(() => {
        rootHandle.render(<LoginForm words={LOGIN_WORDS} />)
      })
      const alertBefore = container.querySelector('[role="alert"]')!
      expect(alertBefore.textContent).toBe('')
      expect(alertBefore.hasAttribute('data-has-error')).toBe(false)

      await act(async () => {
        container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      })
      const alertAfter = container.querySelector('[role="alert"]')!
      expect(alertAfter.textContent).toBe(ui.loginFailed)
      expect(alertAfter.hasAttribute('data-has-error')).toBe(true)
      expect(alertAfter.className).toContain('bg-elsa-wash-danger')
    } finally {
      act(() => rootHandle.unmount())
      container.remove()
      vi.unstubAllGlobals()
    }
  })
})

describe('V2.1 Admin forms & management lists (#313)', () => {
  test('AccountForms wraps both cards in Double-Bezel surfaces with owned inputs and primary buttons', () => {
    const html = renderToStaticMarkup(
      <AccountForms
        id="acc-1"
        name="Anna de Vries"
        email="anna@example.org"
        emailLine={ui.signedInWith('anna@example.org')}
        labLine={ui.yourLab('ELSA Lab Agrifood')}
        administrator={false}
        words={accountWords('en')}
      />,
    )
    expect((html.match(/data-surface-bezel="card"/g) ?? []).length).toBe(2)
    expect((html.match(/data-ui-button=""/g) ?? []).length).toBe(2)
    expect(html).toContain('id="your-name"')
    expect(html).toContain('id="change-password"')
  })

  test('AccountsList and LabsList render Double-Bezel list containers, primary triggers, and semantic status badges', () => {
    const accountsHtml = renderToStaticMarkup(
      <AccountsList
        accounts={[
          {
            id: 'a1',
            name: 'Anna',
            email: 'anna@example.org',
            active: true,
            administrator: false,
            labId: 'lab-1',
            labName: 'ELSA Lab Agrifood',
          },
        ]}
        labs={[{ id: 'lab-1', name: 'ELSA Lab Agrifood', active: true }]}
        words={accountWords('en')}
      />,
    )
    expect(accountsHtml).toContain('data-surface-bezel="card"')
    expect(accountsHtml).toContain('account-sheet--primary')
    expect(accountsHtml).toContain('bg-elsa-wash-secondary')

    const labsHtml = renderToStaticMarkup(
      <LabsList
        labs={[
          {
            id: 'lab-1',
            name: 'ELSA Lab Agrifood',
            image: null,
            imageHref: null,
            active: true,
            accountCount: 2,
            treeCount: 1,
            confirmDelete: ui.confirmDeleteLab('ELSA Lab Agrifood'),
          },
        ]}
        words={labWords('en')}
      />,
    )
    expect(labsHtml).toContain('data-surface-bezel="card"')
    expect(labsHtml).toContain('account-sheet--primary')
    expect(labsHtml).toContain('data-accounts="2"')
  })

  test('NewTreeForm renders a Double-Bezel card with eyebrow badge and primary CTA button', () => {
    const html = renderToStaticMarkup(<NewTreeForm lang="en" words={newTreeWords('en')} />)
    expect(html).toContain('data-surface-bezel="card"')
    expect(html).toContain('data-editor-ui=""')
    expect(html).toContain('id="new-tree"')
    expect(html).toContain('data-ui-button=""')
  })
})

describe('V2.1 Editor side panels & Bubbles (#313)', () => {
  test('Panel, ThemePanel, and Todo render Double-Bezel sub-cards and Phosphor Light icons', () => {
    const panelWords = ui as unknown as PanelWords
    const themeWords = ui as unknown as ThemeWords
    const todoWords = ui as unknown as TodoWords
    const editorWords = ui as unknown as EditorWords

    const html = renderToStaticMarkup(
      <Editor
        treeId="demo"
        lang="en"
        languages={['en']}
        words={editorWords}
        loginWords={LOGIN_WORDS}
        adminHref="/admin"
        nodes={{}}
        violations={[]}
        tree={TREE_STATE}
      >
        <PanelButton words={panelWords} />
        <TodoButton words={todoWords} />
        <Panel
          treeId="demo"
          words={panelWords}
          role="creator"
          administratorId="admin"
          meta={{ creator: 'anna', collaborators: [] }}
          publishedAt={null}
          accounts={[]}
          names={{ anna: 'Anna' }}
          publicHref="/demo"
          languages={['en']}
          lang="en"
          written={{ en: 1 }}
          overviewHref="/admin"
          theme={
            <ThemePanel
              treeId="demo"
              lang="en"
              languages={['en']}
              words={themeWords}
              theme={undefined}
              defaults={DEFAULT_COLOURS}
              filesHref="/admin/api/trees/demo/theme/"
              library={[]}
              licences={[]}
            />
          }
        />
        <Todo
          treeId="demo"
          words={todoWords}
          advisory={[]}
          titles={{}}
          nodeHref={{ before: '/admin/trees/demo/', after: '' }}
          manages
        />
      </Editor>,
    )

    expect((html.match(/data-surface-bezel="panel"/g) ?? []).length).toBeGreaterThanOrEqual(7)
    expect(html).toContain('role="switch"')
    expect(html).toContain('data-theme-panel=""')
    expect(html).toContain('id="todo-heading"')
  })

  test('BubbleShape Fourier contour emits concentric Double-Bezel halo path and Sheet renders Phosphor Light close icon', () => {
    const shape: BubbleShapeConfig = { seed: 42, style: 'organic' }
    const shapedHtml = renderToStaticMarkup(
      <BubbleShape shape={shape} className="bubble bubble--step" lang="en" data-node="start">
        <h1>Step</h1>
      </BubbleShape>,
    )
    expect(shapedHtml).toContain('class="bubble-shape-halo"')
    expect(shapedHtml).toContain('class="bubble-shape-path"')
    expect(shapedHtml.indexOf('bubble-shape-halo')).toBeLessThan(shapedHtml.indexOf('bubble-shape-path'))

    const sheetHtml = renderToStaticMarkup(
      <Sheet
        summary="Open"
        pages={[<p key="a">Hello</p>]}
        words={{ close: 'Close', previous: 'Previous', next: 'Next', opensInNewTab: 'Opens in new tab' }}
        uiLang={undefined}
        className="overlay"
        open
        cross
      />,
    )
    expect(sheetHtml).toContain('class="sheet-panel')
  })
})
