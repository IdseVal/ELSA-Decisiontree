import type { BubbleShapeConfig } from './types.ts'

export const BUBBLE_SHAPE_SEED_MIN = -2147483648
export const BUBBLE_SHAPE_SEED_MAX = 2147483647
export const DEFAULT_BUBBLE_SHAPE_SEED = 42

const TWO_PI = Math.PI * 2
const MAX_HARMONIC_DEVIATION_RATIO = 0.235

export interface GeneratedBubbleShape {
  readonly path: string
  readonly viewBox: string
  readonly bounds: { readonly minX: number; readonly minY: number; readonly width: number; readonly height: number }
  readonly rMin: number
  readonly rMax: number
  readonly safeBox: { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
  readonly safeInsetPct: { readonly top: number; readonly right: number; readonly bottom: number; readonly left: number }
}

export interface BubbleShapeOptions {
  readonly baseRadius?: number
  readonly points?: number
  readonly strokePad?: number
  readonly innerMarginRatio?: number
}

function fmt(value: number): string {
  return Math.abs(value) < 0.005 ? '0.00' : value.toFixed(2)
}

function round2(value: number): number {
  return Math.abs(value) < 0.005 ? 0 : Math.round(value * 100) / 100
}

/**
 * Generates a deterministic 4-harmonic polar Fourier thought-bubble SVG path,
 * tight padded viewBox, and mathematically inscribed safe content bounds
 * (docs/specs/application.md Section 8.2, ADR-281-fourier-bubble-shape).
 */
export function generateBubbleShape(
  config: BubbleShapeConfig,
  options: BubbleShapeOptions = {},
): GeneratedBubbleShape {
  if (!Number.isFinite(config.seed)) {
    throw new RangeError('bubbleShape seed must be a finite number')
  }
  const baseRadius = options.baseRadius ?? 100
  const points = options.points ?? 120
  const strokePad = options.strokePad ?? 4
  const innerMarginRatio = options.innerMarginRatio ?? 0.06

  if (!Number.isFinite(baseRadius) || baseRadius <= 0) {
    throw new RangeError('baseRadius must be a positive finite number')
  }
  if (!Number.isInteger(points) || points < 24) {
    throw new RangeError('points must be an integer >= 24')
  }
  if (!Number.isFinite(strokePad) || strokePad < 0) {
    throw new RangeError('strokePad must be a non-negative finite number')
  }
  if (!Number.isFinite(innerMarginRatio) || innerMarginRatio < 0 || innerMarginRatio >= 1 - MAX_HARMONIC_DEVIATION_RATIO) {
    throw new RangeError('innerMarginRatio must leave a strictly positive inscribed radius')
  }

  const seed = Math.trunc(config.seed) || 0
  const random = (offset: number): number => {
    const x = Math.sin(seed + offset) * 10000
    return x - Math.floor(x)
  }

  const layers = [
    { freq: Math.floor(random(1) * 3) + 3, amp: baseRadius * 0.12, phase: random(2) * TWO_PI },
    { freq: Math.floor(random(3) * 4) + 6, amp: baseRadius * 0.07, phase: random(4) * TWO_PI },
    { freq: Math.floor(random(5) * 6) + 10, amp: baseRadius * 0.03, phase: random(6) * TWO_PI },
    { freq: Math.floor(random(7) * 8) + 16, amp: baseRadius * 0.015, phase: random(8) * TWO_PI },
  ] as const

  const commands: string[] = new Array<string>(points)
  let minX = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  let rMin = Number.POSITIVE_INFINITY
  let rMax = Number.NEGATIVE_INFINITY

  for (let i = 0; i < points; i += 1) {
    const theta = (i / points) * TWO_PI
    let r = baseRadius
    for (const layer of layers) {
      const wave = Math.sin(layer.freq * theta + layer.phase)
      r += layer.amp * (config.style === 'puffy' ? Math.abs(wave) : wave)
    }
    const x = r * Math.cos(theta)
    const y = r * Math.sin(theta)
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (y < minY) minY = y
    if (y > maxY) maxY = y
    if (r < rMin) rMin = r
    if (r > rMax) rMax = r
    commands[i] = `${i === 0 ? 'M' : 'L'} ${fmt(x)} ${fmt(y)}`
  }

  const boundsMinX = minX - strokePad
  const boundsMinY = minY - strokePad
  const boundsWidth = maxX - minX + 2 * strokePad
  const boundsHeight = maxY - minY + 2 * strokePad

  const bounds = {
    minX: round2(boundsMinX),
    minY: round2(boundsMinY),
    width: round2(boundsWidth),
    height: round2(boundsHeight),
  }

  const rSafe = rMin - baseRadius * innerMarginRatio
  const safeSide = Math.SQRT2 * rSafe
  const safeX = -safeSide / 2
  const safeY = -safeSide / 2

  const safeBox = {
    x: round2(safeX),
    y: round2(safeY),
    width: round2(safeSide),
    height: round2(safeSide),
  }

  const safeInsetPct = {
    top: round2(((safeY - boundsMinY) / boundsHeight) * 100),
    right: round2(((boundsMinX + boundsWidth - (safeX + safeSide)) / boundsWidth) * 100),
    bottom: round2(((boundsMinY + boundsHeight - (safeY + safeSide)) / boundsHeight) * 100),
    left: round2(((safeX - boundsMinX) / boundsWidth) * 100),
  }

  return {
    path: `${commands.join(' ')} Z`,
    viewBox: `${fmt(bounds.minX)} ${fmt(bounds.minY)} ${fmt(bounds.width)} ${fmt(bounds.height)}`,
    bounds,
    rMin: round2(rMin),
    rMax: round2(rMax),
    safeBox,
    safeInsetPct,
  }
}
