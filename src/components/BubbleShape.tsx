'use client'

import { useContext, type CSSProperties, type ReactNode } from 'react'
import { cn } from '../lib/cn.ts'
import { generateBubbleShape } from '../tree/bubble-shape.ts'
import type { BubbleShapeConfig } from '../tree/types.ts'
import { LiveBubbleShapeContext } from './bubble-shape-context.ts'

export interface BubbleShapeProps {
  shape?: BubbleShapeConfig
  className?: string
  contentClassName?: string
  lang?: string
  /** Passed verbatim as `data-node` so unrendered neighbour frames still serialize `"data-node"` in RSC payloads (11.5). */
  'data-node'?: string
  rim?: ReactNode
  ignoreLiveContext?: boolean
  overview?: boolean
  children: ReactNode
}

/**
 * Renders the Bubble container shell: classic CSS circle/pill when `shape` is absent,
 * or an inline deterministic polar-Fourier SVG shell with mathematically inscribed
 * safe content bounds when `shape` is configured (ADR-281-fourier-bubble-shape).
 */
export function BubbleShape({
  shape,
  className,
  contentClassName = 'bubble-text',
  lang,
  'data-node': dataNode,
  rim,
  ignoreLiveContext = false,
  overview = false,
  children,
}: BubbleShapeProps) {
  const live = useContext(LiveBubbleShapeContext)
  const activeShape = ignoreLiveContext ? shape : live ? live.shape : shape

  if (!activeShape) {
    if (overview) {
      return (
        <div className={className} lang={lang}>
          {rim}
          <div className={contentClassName}>{children}</div>
        </div>
      )
    }
    return (
      <article className={className} lang={lang} data-node={dataNode}>
        {rim}
        <div className={contentClassName}>{children}</div>
      </article>
    )
  }

  const generated = generateBubbleShape(activeShape)
  const insetStyle = {
    '--bubble-safe-top': `${generated.safeInsetPct.top}%`,
    '--bubble-safe-right': `${generated.safeInsetPct.right}%`,
    '--bubble-safe-bottom': `${generated.safeInsetPct.bottom}%`,
    '--bubble-safe-left': `${generated.safeInsetPct.left}%`,
  } as CSSProperties

  if (overview) {
    return (
      <div
        className={cn(className, 'spatial-overview-bubble--shaped')}
        lang={lang}
        data-overview-bubble-shape={activeShape.style}
        data-bubble-seed={String(activeShape.seed)}
        style={insetStyle}
      >
        <svg
          className="bubble-shape-svg"
          viewBox={generated.viewBox}
          preserveAspectRatio="none"
          aria-hidden="true"
          focusable="false"
        >
          <path className="bubble-shape-halo" d={generated.path} vectorEffect="non-scaling-stroke" />
          <path className="bubble-shape-path" d={generated.path} vectorEffect="non-scaling-stroke" />
        </svg>
        {rim}
        <div className="bubble-shape-content" data-safe-box="">
          <div className={contentClassName}>{children}</div>
        </div>
      </div>
    )
  }

  return (
    <article
      className={cn(className, 'bubble--shaped')}
      lang={lang}
      data-node={dataNode}
      data-bubble-shape={activeShape.style}
      data-bubble-seed={String(activeShape.seed)}
      style={insetStyle}
    >
      <svg
        className="bubble-shape-svg"
        viewBox={generated.viewBox}
        preserveAspectRatio="none"
        aria-hidden="true"
        focusable="false"
      >
        <path className="bubble-shape-halo" d={generated.path} vectorEffect="non-scaling-stroke" />
        <path className="bubble-shape-path" d={generated.path} vectorEffect="non-scaling-stroke" />
      </svg>
      {rim}
      <div className="bubble-shape-content" data-safe-box="">
        <div className={contentClassName}>{children}</div>
      </div>
    </article>
  )
}

export interface BubbleShapeMiniatureProps {
  shape?: BubbleShapeConfig
  width?: number
  height?: number
  active?: boolean
  terminal?: boolean
  points?: number
  className?: string
  children?: ReactNode
}

/**
 * Lightweight SVG bubble silhouette for Knowledge Graph Canvas nodes (#288)
 * and live previews in the editor Theme Panel.
 */
export function BubbleShapeMiniature({
  shape,
  width = 160,
  height = 112,
  active = false,
  terminal = false,
  points = 120,
  className,
  children,
}: BubbleShapeMiniatureProps) {
  const generated = shape ? generateBubbleShape(shape, { points }) : null
  const contentStyle: CSSProperties | undefined = generated
    ? {
        top: `${generated.safeInsetPct.top}%`,
        right: `${generated.safeInsetPct.right}%`,
        bottom: `${generated.safeInsetPct.bottom}%`,
        left: `${generated.safeInsetPct.left}%`,
      }
    : undefined

  return (
    <div
      className={cn('bubble-miniature', className)}
      style={{ width, height }}
      data-bubble-miniature={shape ? shape.style : 'circle'}
      data-bubble-seed={shape ? String(shape.seed) : undefined}
      data-active={active ? 'true' : undefined}
      data-terminal={terminal ? 'true' : undefined}
    >
      {generated ? (
        <svg
          className="bubble-miniature-svg"
          viewBox={generated.viewBox}
          preserveAspectRatio="none"
          aria-hidden="true"
          focusable="false"
        >
          <path className="bubble-shape-halo" d={generated.path} vectorEffect="non-scaling-stroke" />
          <path className="bubble-miniature-path" d={generated.path} vectorEffect="non-scaling-stroke" />
        </svg>
      ) : (
        <svg
          className="bubble-miniature-svg"
          viewBox="0 0 120 84"
          preserveAspectRatio="none"
          aria-hidden="true"
          focusable="false"
        >
          <rect
            className="bubble-miniature-path"
            x="2"
            y="2"
            width="116"
            height="80"
            rx="40"
            ry="40"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      )}
      {children ? (
        <div className="bubble-miniature-content" style={contentStyle}>
          {children}
        </div>
      ) : null}
    </div>
  )
}
