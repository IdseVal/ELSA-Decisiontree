import { describe, expect, test } from 'vitest'
import {
  BUBBLE_SHAPE_SEED_MAX,
  BUBBLE_SHAPE_SEED_MIN,
  generateBubbleShape,
} from '../src/tree/bubble-shape.ts'
import type { BubbleShapeConfig } from '../src/tree/types.ts'

function parseVertices(path: string): Array<{ x: number; y: number }> {
  expect(path.startsWith('M ')).toBe(true)
  expect(path.endsWith(' Z')).toBe(true)
  const commands = path.slice(0, -2).split(/(?=[ML] )/)
  return commands.map((segment) => {
    const match = /^[ML] (-?\d+\.\d{2}) (-?\d+\.\d{2})$/.exec(segment.trim())
    if (!match) throw new Error(`malformed path segment: ${segment}`)
    return { x: Number(match[1]), y: Number(match[2]) }
  })
}

function pointInPolygon(px: number, py: number, polygon: readonly { x: number; y: number }[]): boolean {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const xi = polygon[i]!.x
    const yi = polygon[i]!.y
    const xj = polygon[j]!.x
    const yj = polygon[j]!.y
    const intersects = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi
    if (intersects) inside = !inside
  }
  return inside
}

describe('generateBubbleShape determinism and distinctness', () => {
  test('same seed and style always produce byte-identical SVG path, viewBox, and safe insets', () => {
    const configs: BubbleShapeConfig[] = [
      { seed: 42, style: 'organic' },
      { seed: 42, style: 'puffy' },
      { seed: 0, style: 'organic' },
      { seed: -1337, style: 'puffy' },
      { seed: BUBBLE_SHAPE_SEED_MIN, style: 'organic' },
      { seed: BUBBLE_SHAPE_SEED_MAX, style: 'puffy' },
    ]
    for (const config of configs) {
      const a = generateBubbleShape(config)
      const b = generateBubbleShape(config)
      expect(a).toEqual(b)
    }
  })

  test('normalizes -0 and fractional seeds consistently via truncation', () => {
    expect(generateBubbleShape({ seed: -0, style: 'organic' })).toEqual(
      generateBubbleShape({ seed: 0, style: 'organic' }),
    )
    expect(generateBubbleShape({ seed: 42.9, style: 'puffy' })).toEqual(
      generateBubbleShape({ seed: 42, style: 'puffy' }),
    )
  })

  test('distinct seeds produce distinct paths, and organic differs from puffy for the same seed', () => {
    const seeds = [-2147483648, -9999, -42, -1, 0, 1, 7, 42, 100, 1337, 987654, 2147483647]
    const organicPaths = new Set(seeds.map((seed) => generateBubbleShape({ seed, style: 'organic' }).path))
    const puffyPaths = new Set(seeds.map((seed) => generateBubbleShape({ seed, style: 'puffy' }).path))

    expect(organicPaths.size).toBe(seeds.length)
    expect(puffyPaths.size).toBe(seeds.length)
    for (const seed of seeds) {
      expect(generateBubbleShape({ seed, style: 'organic' }).path).not.toBe(
        generateBubbleShape({ seed, style: 'puffy' }).path,
      )
    }
  })

  test('formats coordinates with fixed 2-decimal ASCII strings and never emits -0.00', () => {
    for (const seed of [-2147483648, -500, -1, 0, 1, 42, 12345, 2147483647]) {
      for (const style of ['organic', 'puffy'] as const) {
        const shape = generateBubbleShape({ seed, style })
        expect(shape.path).not.toContain('-0.00')
        expect(shape.viewBox).not.toContain('-0.00')
        expect(shape.viewBox).toMatch(/^-?\d+\.\d{2} -?\d+\.\d{2} \d+\.\d{2} \d+\.\d{2}$/)
      }
    }
  })
})

describe('generateBubbleShape geometric invariants across seeds', () => {
  const BROAD_SEEDS = [
    BUBBLE_SHAPE_SEED_MIN,
    -1_000_000,
    -99_999,
    -42,
    -7,
    -1,
    0,
    1,
    2,
    7,
    42,
    123,
    1337,
    99_999,
    1_000_000,
    BUBBLE_SHAPE_SEED_MAX,
  ]

  test('maintains closed-loop continuity at 0..2pi with zero seam jump', () => {
    const baseRadius = 100
    const points = 120
    for (const style of ['organic', 'puffy'] as const) {
      for (const seed of BROAD_SEEDS) {
        const shape = generateBubbleShape({ seed, style }, { baseRadius, points })
        const vertices = parseVertices(shape.path)
        expect(vertices).toHaveLength(points)

        let maxStep = 0
        for (let i = 0; i < vertices.length - 1; i += 1) {
          const a = vertices[i]!
          const b = vertices[i + 1]!
          maxStep = Math.max(maxStep, Math.hypot(b.x - a.x, b.y - a.y))
        }
        const first = vertices[0]!
        const last = vertices[vertices.length - 1]!
        const closingStep = Math.hypot(first.x - last.x, first.y - last.y)

        expect(closingStep, `${style} seed=${seed}`).toBeLessThanOrEqual(maxStep * 1.15 + 0.05)
      }
    }
  })

  test('enforces strictly positive theoretical radius bounds for organic (0.765R..1.235R) and puffy (1.0R..1.235R)', () => {
    const R = 100
    for (const seed of BROAD_SEEDS) {
      const organic = generateBubbleShape({ seed, style: 'organic' }, { baseRadius: R })
      expect(organic.rMin).toBeGreaterThanOrEqual(0.765 * R - 1e-6)
      expect(organic.rMax).toBeLessThanOrEqual(1.235 * R + 1e-6)
      expect(organic.rMin).toBeGreaterThan(0)
      expect(organic.rMax).toBeGreaterThan(organic.rMin)

      const puffy = generateBubbleShape({ seed, style: 'puffy' }, { baseRadius: R })
      expect(puffy.rMin).toBeGreaterThanOrEqual(1.0 * R - 1e-6)
      expect(puffy.rMax).toBeLessThanOrEqual(1.235 * R + 1e-6)
      expect(puffy.rMax).toBeGreaterThanOrEqual(puffy.rMin)
    }
  })

  test('tight viewBox encloses every vertex with strokePad margin', () => {
    const strokePad = 4
    for (const style of ['organic', 'puffy'] as const) {
      for (const seed of BROAD_SEEDS) {
        const shape = generateBubbleShape({ seed, style }, { strokePad })
        const vertices = parseVertices(shape.path)
        const minX = Math.min(...vertices.map((v) => v.x))
        const maxX = Math.max(...vertices.map((v) => v.x))
        const minY = Math.min(...vertices.map((v) => v.y))
        const maxY = Math.max(...vertices.map((v) => v.y))

        expect(shape.bounds.minX).toBeLessThanOrEqual(minX - strokePad + 0.02)
        expect(shape.bounds.minY).toBeLessThanOrEqual(minY - strokePad + 0.02)
        expect(shape.bounds.minX + shape.bounds.width).toBeGreaterThanOrEqual(maxX + strokePad - 0.02)
        expect(shape.bounds.minY + shape.bounds.height).toBeGreaterThanOrEqual(maxY + strokePad - 0.02)
      }
    }
  })

  test('inscribed safeBox and safeInsetPct stay strictly inside the SVG polygon for every seed', () => {
    for (const style of ['organic', 'puffy'] as const) {
      for (const seed of BROAD_SEEDS) {
        const shape = generateBubbleShape({ seed, style })
        const vertices = parseVertices(shape.path)
        const { x, y, width, height } = shape.safeBox

        expect(width).toBeGreaterThan(0)
        expect(height).toBeGreaterThan(0)
        expect(width).toBeCloseTo(height, 2)

        const corners = [
          { px: x, py: y },
          { px: x + width, py: y },
          { px: x, py: y + height },
          { px: x + width, py: y + height },
        ]
        for (const { px, py } of corners) {
          expect(pointInPolygon(px, py, vertices), `${style} seed=${seed} corner (${px},${py})`).toBe(true)
        }

        const { top, right, bottom, left } = shape.safeInsetPct
        expect(top).toBeGreaterThan(0)
        expect(right).toBeGreaterThan(0)
        expect(bottom).toBeGreaterThan(0)
        expect(left).toBeGreaterThan(0)
        expect(left + right).toBeLessThan(100)
        expect(top + bottom).toBeLessThan(100)

        const reconstructedX = shape.bounds.minX + (left / 100) * shape.bounds.width
        const reconstructedY = shape.bounds.minY + (top / 100) * shape.bounds.height
        const reconstructedW = ((100 - left - right) / 100) * shape.bounds.width
        const reconstructedH = ((100 - top - bottom) / 100) * shape.bounds.height
        expect(reconstructedX).toBeCloseTo(x, 1)
        expect(reconstructedY).toBeCloseTo(y, 1)
        expect(reconstructedW).toBeCloseTo(width, 1)
        expect(reconstructedH).toBeCloseTo(height, 1)
      }
    }
  })

  test('rejects invalid options and non-finite seeds at the boundary', () => {
    expect(() => generateBubbleShape({ seed: Number.NaN, style: 'organic' })).toThrow(RangeError)
    expect(() => generateBubbleShape({ seed: Number.POSITIVE_INFINITY, style: 'organic' })).toThrow(RangeError)
    expect(() => generateBubbleShape({ seed: 42, style: 'organic' }, { points: 12 })).toThrow(RangeError)
    expect(() => generateBubbleShape({ seed: 42, style: 'organic' }, { baseRadius: 0 })).toThrow(RangeError)
    expect(() => generateBubbleShape({ seed: 42, style: 'organic' }, { strokePad: -1 })).toThrow(RangeError)
    expect(() => generateBubbleShape({ seed: 42, style: 'organic' }, { innerMarginRatio: 0.8 })).toThrow(RangeError)
  })
})
