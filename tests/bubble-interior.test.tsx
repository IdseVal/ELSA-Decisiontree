// @vitest-environment jsdom
import { act, createRef } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test } from 'vitest'
import { chrome } from '../src/chrome.ts'
import { Bubble, Interior } from '../src/components/Bubble.tsx'
import { Sheet, type SheetHandle } from '../src/components/Sheet.tsx'
import { Editor } from '../src/editor/Editor.tsx'
import { Field } from '../src/editor/Field.tsx'
import { ImageSlot } from '../src/editor/ImageSlot.tsx'
import { editMode } from '../src/admin/slots.tsx'
import type { DraftNode, NodeId, StepNode } from '../src/tree/types.ts'
import type { TreeState } from '../src/editor/Editor.tsx'
import { editorWords } from '../src/admin/slots.tsx'

const ui = chrome('en')
const LOGIN_WORDS = { email: 'Email', password: 'Password', signIn: 'Sign in', loginFailed: 'Failed', loginLocked: 'Locked', requestFailed: 'Failed', sessionNotKept: 'Expired' }
const TREE_STATE: TreeState = {
  published: false,
  advisory: 0,
  servable: true,
}

function makeNode(overrides: Partial<StepNode> = {}): StepNode {
  return {
    id: 'step-1' as NodeId,
    kind: 'step',
    title: { en: 'Check high-risk classification' },
    description: { en: 'Evaluate Annex III obligations carefully.' },
    images: [
      {
        file: 'overview.png',
        description: { en: 'System overview diagram' },
        credit: 'Illustration: ELSA Lab, CC BY 4.0',
      },
    ],
    sources: [
      {
        kind: 'legal',
        label: { en: 'Regulation (EU) 2024/1689' },
        url: 'https://eur-lex.europa.eu/eli/reg/2024/1689/oj',
      },
    ],
    options: [],
    explainers: [],
    metadata: { version: '1.0' },
    relations: [{ label: { en: 'Continue' }, target: { kind: 'local', nodeId: 'next' as NodeId } }],
    ...overrides,
  }
}

describe('V2.1 three-zone Bubble & Overlay Interior (ADR-281)', () => {
  test('renders top, middle, and bottom zones in strict order for a public Node with image and Sources', () => {
    const html = renderToStaticMarkup(
      <Bubble node={makeNode()} treeId="demo" lang="en" ui={ui} uiLang={undefined} up={null} />,
    )

    const top = html.indexOf('data-bubble-zone="top"')
    const middle = html.indexOf('data-bubble-zone="middle"')
    const bottom = html.indexOf('data-bubble-zone="bottom"')

    expect(top).toBeGreaterThan(-1)
    expect(middle).toBeGreaterThan(top)
    expect(bottom).toBeGreaterThan(middle)

    const doc = new DOMParser().parseFromString(html, 'text/html')
    const topZone = doc.querySelector('[data-bubble-zone="top"]')!
    const middleZone = doc.querySelector('[data-bubble-zone="middle"]')!
    const bottomZone = doc.querySelector('[data-bubble-zone="bottom"]')!

    expect(topZone.querySelector('a.main-image img')).not.toBeNull()
    expect(topZone.querySelector('h1')?.textContent).toBe('Check high-risk classification')
    expect(middleZone.querySelector('[data-description-box][data-scroll-body="true"]')).not.toBeNull()
    expect(middleZone.classList.contains('nowheel')).toBe(true)
    expect(middleZone.classList.contains('nodrag')).toBe(true)
    expect(bottomZone.querySelector('section.sources ul[data-scroll-body="true"]')).not.toBeNull()
    expect(bottomZone.querySelector('section.sources a')?.getAttribute('target')).toBe('_blank')
  })

  test('renders zero empty image placeholder and collapses bottom zone when a public Node has no images or Sources', () => {
    const html = renderToStaticMarkup(
      <Bubble node={makeNode({ images: [], sources: [] })} treeId="demo" lang="en" ui={ui} uiLang={undefined} up={null} />,
    )

    const doc = new DOMParser().parseFromString(html, 'text/html')
    const topZone = doc.querySelector('[data-bubble-zone="top"]')!

    expect(topZone.querySelector('.main-image--empty')).toBeNull()
    expect(topZone.querySelector('img')).toBeNull()
    expect(topZone.firstElementChild?.tagName).toBe('H1')
    expect(doc.querySelector('[data-bubble-zone="middle"] [data-description-box]')).not.toBeNull()
    expect(doc.querySelector('[data-bubble-zone="bottom"]')).toBeNull()
  })

  test('keeps withheld image slot without naming any image URL in neighbour frames when the Node has images, and omits it when it does not', () => {
    const withImage = renderToStaticMarkup(
      <Bubble node={makeNode()} treeId="demo" lang="en" ui={ui} uiLang={undefined} idPrefix="n0-" pictures={false} up={null} />,
    )
    expect(withImage).toContain('main-image--withheld')
    expect(withImage).not.toContain('/images/')

    const withoutImage = renderToStaticMarkup(
      <Bubble node={makeNode({ images: [] })} treeId="demo" lang="en" ui={ui} uiLang={undefined} idPrefix="n0-" pictures={false} up={null} />,
    )
    expect(withoutImage).not.toContain('main-image--empty')
    expect(withoutImage).not.toContain('main-image--withheld')
  })

  test('shares the exact same three-zone layout in Side-Bubble Overlays with linked h2 title', () => {
    const html = renderToStaticMarkup(
      <div className="overlay-interior" data-node="aside-1">
        <Interior
          node={makeNode({ id: 'aside-1' as NodeId })}
          treeId="demo"
          lang="en"
          ui={ui}
          uiLang={undefined}
          idPrefix="a0-"
          href="/demo/step-1/aside-1"
        />
      </div>,
    )

    const doc = new DOMParser().parseFromString(html, 'text/html')
    expect(doc.querySelector('[data-bubble-zone="top"] h2 a')?.getAttribute('href')).toBe('/demo/step-1/aside-1')
    expect(doc.querySelector('[data-bubble-zone="middle"] [data-description-box][data-scroll-body="true"]')).not.toBeNull()
    expect(doc.querySelector('[data-bubble-zone="bottom"] section.sources ul[data-scroll-body="true"]')).not.toBeNull()
  })

  test('renders compact single-row Add picture pill in Editor mode when Node has no images', () => {
    const address = { lang: 'en', defaultLang: 'en', treeId: 'demo', nodeId: 'step-1', trail: [], aside: [] }
    const edit = editMode(address, ['en'], {
      addresses: { 'step-1': address },
      root: 'step-1',
      centre: 'step-1',
      options: [],
      shared: [],
      titles: { 'step-1': 'Check high-risk classification' },
    })

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
    const draft: DraftNode = makeNode({ images: [] })
    const words = editorWords(ui)

    try {
      act(() => {
        root.render(
          <Editor treeId="demo" lang="en" languages={['en']} words={words} loginWords={LOGIN_WORDS} adminHref="/admin" nodes={{ 'step-1': draft }} violations={[]} tree={TREE_STATE}>
            <Bubble node={draft} treeId="demo" lang="en" ui={ui} uiLang={undefined} up={null} edit={edit} />
          </Editor>,
        )
      })

      const topZone = container.querySelector('[data-bubble-zone="top"]')!
      const pill = topZone.querySelector('.editor-picker--slot')!
      expect(pill).not.toBeNull()
      expect(pill.querySelector('.editor-picker-pill-text')?.textContent).toContain(ui.addPicture)
      expect(pill.querySelector('input[type="file"]')?.getAttribute('aria-label')).toBe(ui.addPicture)

      const middleZone = container.querySelector('[data-bubble-zone="middle"]')!
      const renderedBox = middleZone.querySelector('.editor-rendered[data-description-box][data-scroll-body="true"]')!
      expect(renderedBox).not.toBeNull()

      act(() => {
        ;(renderedBox as HTMLElement).click()
      })
      const textarea = middleZone.querySelector('textarea.editor-input[data-description-box][data-scroll-body="true"]')!
      expect(textarea).not.toBeNull()

      const bottomZone = container.querySelector('[data-bubble-zone="bottom"]')!
      expect(bottomZone.querySelector('section.sources--editing ul[data-scroll-body="true"]')).not.toBeNull()
      expect(bottomZone.querySelector('section.sources--editing ul.sources-list .sources-add')).toBeNull()
      expect(bottomZone.querySelector('section.sources--editing > .sources-add')).not.toBeNull()
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })

  test('ImageSlot place="slot" renders compact pill label while preserving input aria-label and title', () => {
    const words = editorWords(ui)
    const html = renderToStaticMarkup(
      <Editor treeId="demo" lang="en" languages={['en']} words={words} loginWords={LOGIN_WORDS} adminHref="/admin" nodes={{ 'step-1': makeNode() }} violations={[]} tree={TREE_STATE}>
        <ImageSlot
          nodeId="step-1"
          place="slot"
          images="/admin/api/trees/demo/images/"
          words={{
            addPicture: 'Add a picture',
            addExtraPicture: 'Add another picture',
            fileTooLarge: 'Too large',
            fileTypeRefused: 'Bad type',
            credit: 'Credit',
            imageDescription: 'Description',
            attach: 'Attach',
            cancel: 'Cancel',
            placeholderCredit: 'Credit',
            placeholderImageDescription: 'Desc',
            hint: 'Hint',
            creditHint: 'Credit hint',
            imageDescriptionHint: 'Desc hint',
          }}
        />
      </Editor>,
    )
    expect(html).toContain('editor-picker-pill-text')
    expect(html).toContain('Add a picture')
  })

  test('rich Field carries data-scroll-body="true" in both blurred and focused states', () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
    const draft: DraftNode = makeNode()
    const words = editorWords(ui)

    try {
      act(() => {
        root.render(
          <Editor treeId="demo" lang="en" languages={['en']} words={words} loginWords={LOGIN_WORDS} adminHref="/admin" nodes={{ 'step-1': draft }} violations={[]} tree={TREE_STATE}>
            <Field nodeId="step-1" path="description" lang="en" value="Hello" limit={{ characters: 10000 }} rich words={{ characters: 'chars', lines: 'lines' }} />
          </Editor>,
        )
      })
      const rendered = container.querySelector('.editor-rendered')!
      expect(rendered.getAttribute('data-description-box')).toBe('')
      expect(rendered.getAttribute('data-scroll-body')).toBe('true')
      act(() => {
        ;(rendered as HTMLElement).click()
      })
      const textarea = container.querySelector('textarea.editor-input')!
      expect(textarea.getAttribute('data-description-box')).toBe('')
      expect(textarea.getAttribute('data-scroll-body')).toBe('true')
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })

  test('Sheet.open(at) does not revert a Next page turn when the native details toggle event fires later', () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    const sheetRef = createRef<SheetHandle>()
    ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true

    try {
      act(() => {
        root.render(
          <Sheet
            ref={sheetRef}
            className="carousel-sheet"
            summary="Images"
            pages={[<p key={0}>Page 0</p>, <p key={1}>Page 1</p>, <p key={2}>Page 2</p>, <p key={3}>Page 3</p>]}
            words={{ close: 'Close', previous: 'Previous', next: 'Next', opensInNewTab: 'Opens in new tab' }}
            uiLang={undefined}
          />,
        )
      })

      act(() => {
        sheetRef.current!.open(2)
      })
      expect(container.querySelector('.sheet-page')?.textContent).toBe('Page 2')

      const nextButton = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Next')!
      act(() => {
        nextButton.click()
      })
      expect(container.querySelector('.sheet-page')?.textContent).toBe('Page 3')

      const details = container.querySelector('details')!
      act(() => {
        details.dispatchEvent(new Event('toggle'))
      })
      expect(container.querySelector('.sheet-page')?.textContent).toBe('Page 3')
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })

  test('Field right-anchors lifted .editor-rim inside [4, innerWidth - 4] on narrow mobile viewports', () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
    const draft: DraftNode = makeNode({ description: { en: 'x'.repeat(3488) } })
    const words = editorWords(ui)
    const originalWidth = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })

    try {
      act(() => {
        root.render(
          <Editor treeId="demo" lang="en" languages={['en']} words={words} loginWords={LOGIN_WORDS} adminHref="/admin" nodes={{ 'step-1': draft }} violations={[]} tree={TREE_STATE}>
            <div className="bubble">
              <Field nodeId="step-1" path="description" lang="en" value={'x'.repeat(3488)} limit={{ characters: 10000 }} rich words={{ characters: 'chars', lines: 'lines' }} />
            </div>
          </Editor>,
        )
      })
      const bubble = container.querySelector('.bubble') as HTMLElement
      bubble.getBoundingClientRect = () => ({ left: 16, right: 374, top: 80, bottom: 560, width: 358, height: 480, x: 16, y: 80, toJSON: () => ({}) })
      const fieldRoot = container.querySelector('.editor-field') as HTMLElement
      fieldRoot.getBoundingClientRect = () => ({ left: 38, right: 352, top: 180, bottom: 420, width: 314, height: 240, x: 38, y: 180, toJSON: () => ({}) })

      const rendered = container.querySelector('.editor-rendered') as HTMLElement
      act(() => {
        rendered.click()
      })
      const textarea = container.querySelector('textarea.editor-input') as HTMLElement
      textarea.getBoundingClientRect = () => ({ left: 38, right: 352, top: 180, bottom: 420, width: 314, height: 240, x: 38, y: 180, toJSON: () => ({}) })
      act(() => {
        window.dispatchEvent(new Event('resize'))
      })

      const rim = document.body.querySelector('.editor-rim') as HTMLElement
      expect(rim).not.toBeNull()
      expect(rim.style.left).toBe('')
      expect(Number.parseInt(rim.style.right, 10)).toBeGreaterThanOrEqual(4)
      expect(Number.parseInt(rim.style.right, 10)).toBe(38)
      expect(rim.textContent).toContain('3488 / 10000')
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth })
      act(() => root.unmount())
      container.remove()
    }
  })
})
