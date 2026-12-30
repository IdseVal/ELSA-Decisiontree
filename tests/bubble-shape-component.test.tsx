// @vitest-environment jsdom
import { act, isValidElement } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup, renderToString } from 'react-dom/server'
import { describe, expect, test } from 'vitest'
import { chrome } from '../src/chrome.ts'
import { Bubble } from '../src/components/Bubble.tsx'
import { BubbleShape, BubbleShapeMiniature } from '../src/components/BubbleShape.tsx'
import { LiveBubbleShapeContext } from '../src/components/bubble-shape-context.ts'
import { generateBubbleShape } from '../src/tree/bubble-shape.ts'
import type { BubbleShapeConfig, Node, NodeId } from '../src/tree/types.ts'

describe('BubbleShape shell component', () => {
  test('renders classic circle markup unchanged when bubbleShape is absent', () => {
    const html = renderToStaticMarkup(
      <BubbleShape className="bubble bubble--step" lang="en" data-node="start">
        <h1>Classic step</h1>
      </BubbleShape>,
    )

    expect(html).toBe('<article class="bubble bubble--step" lang="en" data-node="start"><div class="bubble-text"><h1>Classic step</h1></div></article>')
    expect(html).not.toContain('<svg')
    expect(html).not.toContain('bubble--shaped')
  })

  test('Bubble passes data-node directly onto the BubbleShape client boundary for RSC payload accounting', () => {
    const node: Node = {
      id: 'prohibited-practices' as NodeId,
      kind: 'step',
      title: { en: 'Prohibited practices' },
      description: { en: 'Check Article 5.' },
      images: [],
      sources: [],
      options: [],
      explainers: [],
      metadata: { version: '1' },
      relations: [{ label: { en: 'Yes' }, target: { kind: 'local', nodeId: 'next' as NodeId } }],
    }
    const element = Bubble({ node, treeId: 'ai-act-example', lang: 'en', ui: chrome('en'), uiLang: undefined, up: null })
    expect(isValidElement(element)).toBe(true)
    expect(element.type).toBe(BubbleShape)
    expect((element.props as Record<string, unknown>)['data-node']).toBe('prohibited-practices')
  })

  test('renders deterministic inline SVG shell and safeInsetPct CSS variables when seed is set', () => {
    const config: BubbleShapeConfig = { seed: 42, style: 'organic' }
    const generated = generateBubbleShape(config)
    const html = renderToStaticMarkup(
      <BubbleShape shape={config} className="bubble bubble--step" lang="en" data-node="start" rim={<p className="outcome">Done</p>}>
        <h1>Organic step</h1>
      </BubbleShape>,
    )

    expect(html).toContain('bubble--shaped')
    expect(html).toContain('data-bubble-shape="organic"')
    expect(html).toContain('data-bubble-seed="42"')
    expect(html).toContain(`viewBox="${generated.viewBox}"`)
    expect(html).toContain(`d="${generated.path}"`)
    expect(html).toContain('aria-hidden="true"')
    expect(html).toContain(`--bubble-safe-top:${generated.safeInsetPct.top}%`)
    expect(html).toContain(`--bubble-safe-right:${generated.safeInsetPct.right}%`)
    expect(html).toContain(`--bubble-safe-bottom:${generated.safeInsetPct.bottom}%`)
    expect(html).toContain(`--bubble-safe-left:${generated.safeInsetPct.left}%`)
    expect(html).toContain('data-safe-box=""')
    expect(html.indexOf('<svg')).toBeLessThan(html.indexOf('class="outcome"'))
    expect(html.indexOf('class="outcome"')).toBeLessThan(html.indexOf('data-safe-box=""'))
  })

  test('SSR HTML and client DOM render identical SVG viewBox and path with zero hydration drift', () => {
    ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
    const config: BubbleShapeConfig = { seed: -1337, style: 'puffy' }
    const ssrMarkup = renderToString(
      <BubbleShape shape={config} className="bubble bubble--step" lang="en" data-node="puffy-node">
        <h1>Puffy cloud</h1>
      </BubbleShape>,
    )

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    try {
      act(() => {
        root.render(
          <BubbleShape shape={config} className="bubble bubble--step" lang="en" data-node="puffy-node">
            <h1>Puffy cloud</h1>
          </BubbleShape>,
        )
      })
      const svg = container.querySelector('svg.bubble-shape-svg')!
      const path = container.querySelector('path.bubble-shape-path')!
      expect(ssrMarkup).toContain(`viewBox="${svg.getAttribute('viewBox')}"`)
      expect(ssrMarkup).toContain(`d="${path.getAttribute('d')}"`)
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })

  test('follows LiveBubbleShapeContext when inside the editor and ignores it when ignoreLiveContext is set', () => {
    const serverConfig: BubbleShapeConfig = { seed: 42, style: 'organic' }
    const liveConfig: BubbleShapeConfig = { seed: 99, style: 'puffy' }

    const liveHtml = renderToStaticMarkup(
      <LiveBubbleShapeContext.Provider value={{ shape: liveConfig }}>
        <BubbleShape shape={serverConfig} className="bubble bubble--step" data-node="start">
          <span>Body</span>
        </BubbleShape>
      </LiveBubbleShapeContext.Provider>,
    )
    expect(liveHtml).toContain('data-bubble-shape="puffy"')
    expect(liveHtml).toContain('data-bubble-seed="99"')

    const ignoredHtml = renderToStaticMarkup(
      <LiveBubbleShapeContext.Provider value={{ shape: liveConfig }}>
        <BubbleShape shape={serverConfig} ignoreLiveContext className="bubble bubble--step" data-node="start">
          <span>Body</span>
        </BubbleShape>
      </LiveBubbleShapeContext.Provider>,
    )
    expect(ignoredHtml).toContain('data-bubble-shape="organic"')
    expect(ignoredHtml).toContain('data-bubble-seed="42"')
  })
})

describe('BubbleShapeMiniature for Graph Canvas and Theme preview', () => {
  test('renders a crisp classic circle SVG silhouette when shape is absent', () => {
    const html = renderToStaticMarkup(
      <BubbleShapeMiniature width={140} height={96} active>
        <span>Start</span>
      </BubbleShapeMiniature>,
    )

    expect(html).toContain('data-bubble-miniature="circle"')
    expect(html).toContain('data-active="true"')
    expect(html).toContain('<rect')
    expect(html).toContain('Start')
  })

  test('renders the deterministic Fourier path silhouette for organic and puffy seeds', () => {
    const config: BubbleShapeConfig = { seed: 7, style: 'puffy' }
    const generated = generateBubbleShape(config)
    const html = renderToStaticMarkup(
      <BubbleShapeMiniature shape={config} width={160} height={112} terminal>
        <span>End</span>
      </BubbleShapeMiniature>,
    )

    expect(html).toContain('data-bubble-miniature="puffy"')
    expect(html).toContain('data-bubble-seed="7"')
    expect(html).toContain('data-terminal="true"')
    expect(html).toContain(`viewBox="${generated.viewBox}"`)
    expect(html).toContain(`d="${generated.path}"`)
    expect(html).toContain('End')
  })
})
