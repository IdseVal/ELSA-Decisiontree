// @vitest-environment jsdom
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, test, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
import { previewDraft } from '../src/admin/preview.ts'
import { chrome } from '../src/chrome.ts'
import { ShareButton } from '../src/components/ShareButton.tsx'
import { StartPage } from '../src/components/StartPage.tsx'
import { StartPageCover } from '../src/components/StartPageCover.tsx'
import { Editor } from '../src/editor/Editor.tsx'
import type { EditorWords } from '../src/editor/mode.ts'
import { StartPageEditor } from '../src/editor/StartPageEditor.tsx'
import { applyField } from '../src/store/edits.ts'
import type { LanguageTag, Manifest, NodeId, StartPage as StartPageModel, TreeId } from '../src/tree/types.ts'
import type { Mapping } from '../src/tree/validate.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const here = path.dirname(fileURLToPath(import.meta.url))

function sampleTree(startPage?: StartPageModel): { id: TreeId; manifest: Manifest } {
  return {
    id: 'agrifood-demo' as TreeId,
    manifest: {
      format: 'elsa-graph/1',
      languages: ['en', 'nl'] as LanguageTag[],
      defaultLanguage: 'en' as LanguageTag,
      root: 'start' as NodeId,
      title: { en: 'Agrifood Legal Graph', nl: 'Agrifood Juridische Grafiek' },
      description: { en: 'Summary text.', nl: 'Samenvatting.' },
      tags: [{ en: 'AI Act', nl: 'AI-verordening' }],
      metadata: { version: '2.0' },
      startPage,
    },
  }
}

afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('StartPage rendering and contracts', () => {
  test('renders non-bubble cover layout with big title, rich description, custom button label, share button, and disclaimer', () => {
    const tree = sampleTree({
      title: { en: 'EU AI Act Applicability Cover', nl: 'EU AI-verordening Omslag' },
      description: {
        en: 'Intro with **bold** text, [EU AI Act](#ai-act) mark, and [EUR-Lex](https://eur-lex.europa.eu).\n\nSecond paragraph.',
        nl: 'Inleiding met **vette** tekst.',
      },
      buttonLabel: { en: 'Begin applicability check', nl: 'Start toepasbaarheidscheck' },
      image: {
        file: 'cover.jpg',
        description: { en: 'EU member states map', nl: 'Kaart van de EU' },
        credit: 'Example Lab, CC BY 4.0',
      },
      explainers: [
        {
          id: 'ai-act',
          term: { en: 'EU AI Act', nl: 'EU AI-verordening' },
          text: { en: 'Regulation (EU) 2024/1689.', nl: 'Verordening (EU) 2024/1689.' },
        },
      ],
    })

    const html = renderToStaticMarkup(
      <StartPage
        tree={tree}
        lang="en"
        authors={['Anna de Vries', 'Bram Jansen']}
        overviewHref="/"
        startHref="/agrifood-demo/start"
        langHref={(l) => (l === 'en' ? '/agrifood-demo' : `/agrifood-demo?lang=${l}`)}
        shareAndEditor
      />,
    )

    expect(html).toContain('data-start-page=""')
    expect(html).not.toContain('class="bubble"')
    expect(html).toContain('EU AI Act Applicability Cover')
    expect(html).toContain('By Anna de Vries and Bram Jansen')
    expect(html).toContain('<strong>bold</strong>')
    expect(html).toContain('https://eur-lex.europa.eu')
    expect(html).toContain('class="term"')
    expect(html).toContain('Regulation (EU) 2024/1689.')
    expect(html).toContain('Begin applicability check')
    expect(html).toContain('href="/agrifood-demo/start"')
    expect(html).toContain('Copy link')
    expect(html).toContain('Example Lab, CC BY 4.0')
    expect(html).toContain('This is not legal advice.')
  })

  test('falls back to chrome startTree ("Start tree" / "Start boom") when buttonLabel is omitted', () => {
    const tree = sampleTree({
      title: { en: 'Cover without custom CTA', nl: 'Omslag zonder eigen knoptekst' },
      description: { en: 'Editorial intro.', nl: 'Redactionele inleiding.' },
      explainers: [],
    })

    const enHtml = renderToStaticMarkup(
      <StartPage
        tree={tree}
        lang="en"
        authors={[]}
        overviewHref="/"
        startHref="/agrifood-demo/start"
        langHref={(l) => `/agrifood-demo?lang=${l}`}
        shareAndEditor
      />,
    )
    const nlHtml = renderToStaticMarkup(
      <StartPage
        tree={tree}
        lang="nl"
        authors={[]}
        overviewHref="/?lang=nl"
        startHref="/agrifood-demo/start?lang=nl"
        langHref={(l) => (l === 'en' ? '/agrifood-demo' : `/agrifood-demo?lang=${l}`)}
        shareAndEditor
      />,
    )

    expect(enHtml).toContain('Start tree')
    expect(nlHtml).toContain('Start boom')
  })

  test('ShareButton with canonicalHref copies the exact canonical Starting Page URL and announces confirmation', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    act(() => {
      root.render(
        <ShareButton
          ui={{ share: 'Copy link', copied: 'Link copied', copyFailed: 'Copy this link yourself:' }}
          uiLang={undefined}
          canonicalHref="/agrifood-demo?lang=nl"
          variant="pill"
        />,
      )
    })

    const button = container.querySelector('button.share') as HTMLButtonElement
    expect(button.textContent).toContain('Copy link')

    await act(async () => {
      button.click()
    })

    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/agrifood-demo?lang=nl`)
    expect(button.textContent).toContain('Link copied')
    expect(container.querySelector('[role="status"]')?.textContent).toContain('Link copied')

    act(() => root.unmount())
  })

  test('StartPageCover opens accessible enlarged dialog when cover image is clicked', () => {
    if (typeof window.matchMedia === 'undefined') {
      Object.defineProperty(window, 'matchMedia', {
        value: (query: string) => ({
          matches: false,
          media: query,
          addListener() {},
          removeListener() {},
          addEventListener() {},
          removeEventListener() {},
          dispatchEvent: () => false,
        }),
        configurable: true,
      })
    }

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    act(() => {
      root.render(
        <StartPageCover
          title="Agrifood Cover"
          descriptionHtml="<p>Intro</p>"
          buttonLabel="Start tree"
          startHref="/agrifood-demo/start"
          tags={[]}
          coverImage={{
            href: '/agrifood-demo/images/cover.jpg',
            description: 'Precision farming sensor',
            credit: 'Lab Photo, CC BY 4.0',
          }}
          creditWord="Credit"
          enlargeWord="Enlarge"
          closeWord="Close"
        />,
      )
    })

    const trigger = container.querySelector('[data-start-page-cover-trigger]') as HTMLButtonElement
    expect(trigger).not.toBeNull()
    act(() => {
      trigger.click()
    })

    const dialog = document.querySelector('[role="dialog"]')
    expect(dialog).not.toBeNull()
    expect(dialog?.textContent).toContain('Precision farming sensor')
    expect(dialog?.textContent).toContain('Lab Photo, CC BY 4.0')

    act(() => root.unmount())
  })

  test('applyField initialises buttonLabel languages and deletes empty buttonLabel cleanly', () => {
    const draft: Mapping = {
      format: 'elsa-graph/1',
      languages: ['en', 'nl'],
      root: 'start',
      title: { en: 'T', nl: 'T' },
      startPage: {
        title: { en: 'Cover', nl: 'Omslag' },
        description: { en: 'Body', nl: 'Tekst' },
      },
      metadata: { version: '1' },
      nodes: [{ id: 'start', metadata: { version: '1' } }],
    }

    applyField(draft, null, { path: 'startPage.buttonLabel.en', value: 'Begin now' })
    expect((draft.startPage as Mapping).buttonLabel).toEqual({ en: 'Begin now', nl: '' })

    applyField(draft, null, { path: 'startPage.buttonLabel.en', value: '' })
    expect('buttonLabel' in (draft.startPage as Mapping)).toBe(false)
  })

  test('previewDraft fills placeholders for missing startPage fields while keeping buttonLabel empty for default fallback', () => {
    const tree = sampleTree({
      title: { en: '', nl: '' },
      description: { en: '', nl: '' },
      image: { file: 'cover.jpg', description: { en: '', nl: '' }, credit: '' },
      explainers: [],
    })
    const preview = previewDraft(
      {
        id: tree.id,
        manifest: tree.manifest,
        getNode: async () => null,
        getTitle: () => ({ en: 'Root', nl: 'Begin' }),
      },
      'en',
    )

    expect(preview.manifest.startPage?.title.en).toBe(`[${chrome('en').missingText}]`)
    expect(preview.manifest.startPage?.description.en).toBe(`[${chrome('en').missingText}]`)
    expect(preview.manifest.startPage?.image?.credit).toBe(`[${chrome('en').placeholderCredit}]`)
    expect(preview.manifest.startPage?.buttonLabel).toBeUndefined()
  })

  test('StartPageEditor edits title, description, and custom start button label with debounced PATCH autosave', async () => {
    const requests: Array<{ url: string; method: string; body: unknown }> = []
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      requests.push({
        url,
        method: init?.method ?? 'GET',
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : null,
      })
      return new Response(
        JSON.stringify({ revision: requests.length, node: null, violations: [], tree: { advisory: 0, published: false } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    })

    const ui = chrome('en')
    const words = ui as unknown as EditorWords
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    act(() => {
      root.render(
        <Editor
          treeId="agrifood-demo"
          lang="en"
          languages={['en', 'nl']}
          words={words}
          loginWords={{
            email: ui.email,
            password: ui.password,
            signIn: ui.signIn,
            loginFailed: ui.loginFailed,
            loginLocked: ui.loginLocked,
            requestFailed: ui.requestFailed,
            sessionNotKept: ui.sessionNotKept,
          }}
          adminHref="/admin"
          nodes={{}}
          violations={[]}
          tree={{ advisory: 0, published: false, servable: false }}
        >
          <StartPageEditor
            treeId="agrifood-demo"
            lang="en"
            startPage={{
              title: { en: 'Initial title', nl: 'Begintitel' },
              description: { en: 'Initial intro', nl: 'Beginintro' },
              explainers: [],
            }}
            rootEditorHref="/admin/trees/agrifood-demo/start"
            imagesPrefix="/admin/api/trees/agrifood-demo/images/"
            words={ui}
          />
        </Editor>,
      )
    })

    const buttonInput = container.querySelector('[data-start-page-field="buttonLabel"]') as HTMLInputElement
    const previewCta = container.querySelector('[data-start-page-cta-preview]') as HTMLElement
    expect(previewCta.textContent).toContain('Start tree')

    const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    await act(async () => {
      buttonInput.focus()
      nativeSetter.call(buttonInput, 'Launch review')
      buttonInput.dispatchEvent(new Event('input', { bubbles: true }))
      buttonInput.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await act(async () => {
      buttonInput.blur()
      await Promise.resolve()
    })

    expect(previewCta.textContent).toContain('Launch review')
    expect(requests).toEqual([
      {
        url: '/admin/api/trees/agrifood-demo',
        method: 'PATCH',
        body: { path: 'startPage.buttonLabel.en', value: 'Launch review' },
      },
    ])

    act(() => root.unmount())
  })

  test('StartPage components use zero raw Tailwind palette utilities', async () => {
    const forbidden =
      /\b(?:bg|text|border|ring|outline|fill|stroke)-(?:white|black|slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)(?:-\d{2,3})?(?:\/\d{1,3})?\b/g
    for (const rel of [
      'src/components/StartPage.tsx',
      'src/components/StartPageCover.tsx',
      'src/components/ShareButton.tsx',
      'src/editor/StartPageEditor.tsx',
      'src/editor/StartPageLangSwitch.tsx',
    ]) {
      const content = await readFile(path.join(here, '..', rel), 'utf8')
      expect(content.match(forbidden) ?? [], rel).toEqual([])
    }
  })
})
