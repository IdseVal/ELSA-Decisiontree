import { describe, expect, test } from 'vitest'
import {
  DEFAULT_EDGE_CLEARANCE_RAD,
  DEFAULT_SIDE_BUBBLE_RADIUS,
  placeSideBubbles,
  type PlacedSideBubble,
  type Point2D,
  type SideBubblePlacementInput,
} from '../src/tree/side-bubble-placement.ts'

const TWO_PI = Math.PI * 2

function angularDistance(a: number, b: number): number {
  const diff = Math.abs(a - b) % TWO_PI
  return diff > Math.PI ? TWO_PI - diff : diff
}

function pointToRayDistance(origin: Point2D, rayTarget: Point2D, point: Point2D): number {
  const rx = rayTarget.x - origin.x
  const ry = rayTarget.y - origin.y
  const len = Math.hypot(rx, ry)
  if (len <= 1e-6) return Infinity
  const ux = rx / len
  const uy = ry / len
  const px = point.x - origin.x
  const py = point.y - origin.y
  const proj = px * ux + py * uy
  if (proj <= 0) return Math.hypot(px, py)
  return Math.hypot(px - proj * ux, py - proj * uy)
}

function assertConflictFree(
  input: SideBubblePlacementInput,
  placed: readonly PlacedSideBubble[],
  label: string,
): void {
  const radius = input.sideBubbleRadius ?? DEFAULT_SIDE_BUBBLE_RADIUS
  const clearance = input.edgeClearanceRad ?? DEFAULT_EDGE_CLEARANCE_RAD
  const orbit = input.orbitRadius ?? input.nodeRadius + radius + 24

  expect(placed, `${label}: count`).toHaveLength(Math.max(0, input.count))

  const validEdges = input.connectedCenters.filter(
    (p) => Math.hypot(p.x - input.nodeCenter.x, p.y - input.nodeCenter.y) > 1e-3,
  )

  placed.forEach((bubble, idx) => {
    expect(bubble.index, `${label}[${idx}].index`).toBe(idx)
    expect(bubble.angleRad, `${label}[${idx}].angleRad >= 0`).toBeGreaterThanOrEqual(0)
    expect(bubble.angleRad, `${label}[${idx}].angleRad < 2*PI`).toBeLessThan(TWO_PI)
    expect(Number.isFinite(bubble.x) && Number.isFinite(bubble.y), `${label}[${idx}] finite`).toBe(true)
    expect(bubble.x, `${label}[${idx}].x rounded`).toBe(Math.round((input.nodeCenter.x + bubble.dx) * 100) / 100)
    expect(bubble.y, `${label}[${idx}].y rounded`).toBe(Math.round((input.nodeCenter.y + bubble.dy) * 100) / 100)
    expect(bubble.side, `${label}[${idx}].side`).toBe(Math.cos(bubble.angleRad) >= -1e-9 ? 'right' : 'left')

    const distFromCenter = Math.hypot(bubble.dx, bubble.dy)
    expect(distFromCenter, `${label}[${idx}] clears host bubble`).toBeGreaterThanOrEqual(
      input.nodeRadius + radius - 0.5,
    )
    if (bubble.ring === 0) {
      expect(Math.abs(distFromCenter - orbit), `${label}[${idx}] on primary orbit`).toBeLessThan(0.5)
    }

    for (const edgeTarget of validEdges) {
      const rayDist = pointToRayDistance(input.nodeCenter, edgeTarget, { x: bubble.x, y: bubble.y })
      expect(
        rayDist,
        `${label}[${idx}] at angle ${((bubble.angleRad * 180) / Math.PI).toFixed(1)}deg collides with edge (${edgeTarget.x},${edgeTarget.y})`,
      ).toBeGreaterThanOrEqual(radius + 1)

      if (bubble.ring === 0) {
        const rawAngle = Math.atan2(edgeTarget.y - input.nodeCenter.y, edgeTarget.x - input.nodeCenter.x)
        const normEdge = ((rawAngle % TWO_PI) + TWO_PI) % TWO_PI
        expect(
          angularDistance(bubble.angleRad, normEdge),
          `${label}[${idx}] ring-0 angular clearance`,
        ).toBeGreaterThanOrEqual(clearance - 1e-4)
      }
    }
  })

  for (let i = 0; i < placed.length; i += 1) {
    for (let j = i + 1; j < placed.length; j += 1) {
      const a = placed[i]!
      const b = placed[j]!
      const dist = Math.hypot(a.x - b.x, a.y - b.y)
      expect(dist, `${label}: bubble ${i} overlaps bubble ${j}`).toBeGreaterThanOrEqual(radius * 2 - 0.25)
    }
  }
}

describe('placeSideBubbles', () => {
  test('returns empty list for zero or negative count and is strictly deterministic', () => {
    expect(placeSideBubbles({ nodeCenter: { x: 0, y: 0 }, nodeRadius: 120, connectedCenters: [], count: 0 })).toEqual([])
    expect(placeSideBubbles({ nodeCenter: { x: 0, y: 0 }, nodeRadius: 120, connectedCenters: [], count: -3 })).toEqual([])

    const input: SideBubblePlacementInput = {
      nodeCenter: { x: 400, y: 300 },
      nodeRadius: 150,
      connectedCenters: [
        { x: 400, y: 0 },
        { x: 200, y: 650 },
        { x: 650, y: 650 },
      ],
      count: 5,
    }
    expect(placeSideBubbles(input)).toEqual(placeSideBubbles(input))
  })

  test('isolated node (no connected edges) alternates right and left wings cleanly for 1-8 side bubbles', () => {
    for (let count = 1; count <= 8; count += 1) {
      const input: SideBubblePlacementInput = {
        nodeCenter: { x: 500, y: 400 },
        nodeRadius: 180,
        connectedCenters: [],
        count,
      }
      const placed = placeSideBubbles(input)
      assertConflictFree(input, placed, `isolated-${count}`)
      expect(placed[0]!.side).toBe('right')
      if (count >= 2) expect(placed[1]!.side).toBe('left')
    }
  })

  test('vertical decision tree (parent north, children south) places side bubbles into east and west sectors', () => {
    for (let count = 1; count <= 8; count += 1) {
      const input: SideBubblePlacementInput = {
        nodeCenter: { x: 400, y: 400 },
        nodeRadius: 220,
        connectedCenters: [
          { x: 400, y: 0 },
          { x: 260, y: 800 },
          { x: 540, y: 800 },
        ],
        count,
      }
      const placed = placeSideBubbles(input)
      assertConflictFree(input, placed, `vertical-tree-${count}`)
      expect(placed.every((b) => b.ring === 0)).toBe(true)
    }
  })

  test('horizontal mindmap (parent west, children east) routes side bubbles into unobstructed north and south sectors', () => {
    for (let count = 1; count <= 8; count += 1) {
      const input: SideBubblePlacementInput = {
        nodeCenter: { x: 600, y: 400 },
        nodeRadius: 220,
        connectedCenters: [
          { x: 100, y: 400 },
          { x: 1100, y: 260 },
          { x: 1100, y: 400 },
          { x: 1100, y: 540 },
        ],
        count,
      }
      const placed = placeSideBubbles(input)
      assertConflictFree(input, placed, `horizontal-mindmap-${count}`)
      for (const bubble of placed) {
        expect(Math.abs(Math.sin(bubble.angleRad))).toBeGreaterThan(0.45)
      }
    }
  })

  test('wide southern fan (parent north, 6 children fanning below) avoids entire lower fan cleanly', () => {
    const connectedCenters: Point2D[] = [
      { x: 500, y: 50 },
      { x: 100, y: 780 },
      { x: 260, y: 840 },
      { x: 420, y: 880 },
      { x: 580, y: 880 },
      { x: 740, y: 840 },
      { x: 900, y: 780 },
    ]
    for (let count = 1; count <= 8; count += 1) {
      const input: SideBubblePlacementInput = {
        nodeCenter: { x: 500, y: 400 },
        nodeRadius: 240,
        connectedCenters,
        count,
      }
      const placed = placeSideBubbles(input)
      assertConflictFree(input, placed, `wide-fan-${count}`)
    }
  })

  test('cyclic and diagonal graphs with incoming, outgoing, duplicate, and coincident points stay collision-free', () => {
    const input: SideBubblePlacementInput = {
      nodeCenter: { x: 300, y: 300 },
      nodeRadius: 200,
      connectedCenters: [
        { x: 300, y: 300 },
        { x: 700, y: 120 },
        { x: 700, y: 120 },
        { x: 680, y: 580 },
        { x: -120, y: 520 },
        { x: -80, y: 100 },
      ],
      count: 6,
    }
    const placed = placeSideBubbles(input)
    assertConflictFree(input, placed, 'cyclic-diagonal-6')
  })

  test('saturated 360-degree hub (12 evenly spaced edges + 8 side bubbles) spills cleanly onto outer ring without collision', () => {
    const center = { x: 0, y: 0 }
    const connectedCenters: Point2D[] = Array.from({ length: 12 }, (_, i) => {
      const angle = (i / 12) * TWO_PI
      return { x: Math.cos(angle) * 600, y: Math.sin(angle) * 600 }
    })
    const input: SideBubblePlacementInput = {
      nodeCenter: center,
      nodeRadius: 120,
      connectedCenters,
      count: 8,
    }
    const placed = placeSideBubbles(input)
    assertConflictFree(input, placed, 'saturated-hub-12-edges-8-bubbles')
    expect(placed.some((b) => b.ring >= 1)).toBe(true)
  })

  test('ultra-dense 24-edge hub spills onto outer rings while preserving full ray and sibling clearance', () => {
    const center = { x: 250, y: -150 }
    const connectedCenters: Point2D[] = Array.from({ length: 24 }, (_, i) => {
      const angle = (i / 24) * TWO_PI
      return { x: center.x + Math.cos(angle) * 900, y: center.y + Math.sin(angle) * 900 }
    })
    const input: SideBubblePlacementInput = {
      nodeCenter: center,
      nodeRadius: 120,
      connectedCenters,
      count: 8,
    }
    const placed = placeSideBubbles(input)
    assertConflictFree(input, placed, 'ultra-dense-24-edges')
    expect(placed.every((b) => b.ring >= 1)).toBe(true)
  })

  test('single-edge leaf and 20-option node (Annex I scale) stay collision-free across rings', () => {
    for (const [label, target] of [
      ['east', { x: 900, y: 400 }],
      ['south', { x: 400, y: 900 }],
      ['west', { x: -100, y: 400 }],
      ['north', { x: 400, y: -100 }],
    ] as const) {
      const input: SideBubblePlacementInput = {
        nodeCenter: { x: 400, y: 400 },
        nodeRadius: 200,
        connectedCenters: [target],
        count: 6,
      }
      assertConflictFree(input, placeSideBubbles(input), `single-edge-${label}`)
    }

    const annexI: SideBubblePlacementInput = {
      nodeCenter: { x: 600, y: 1200 },
      nodeRadius: 280,
      connectedCenters: [
        { x: 1400, y: 600 },
        { x: 600, y: 2000 },
        { x: 1400, y: 2000 },
      ],
      count: 20,
    }
    assertConflictFree(annexI, placeSideBubbles(annexI), 'annex-i-20-options')
  })

  test('blockedSectors reserve north/south focused poles across both isolated and edge-bearing nodes', () => {
    const poles: ReadonlyArray<readonly [number, number]> = [
      [-Math.PI * 0.75, -Math.PI * 0.25],
      [Math.PI * 0.25, Math.PI * 0.75],
    ]
    for (const [label, connectedCenters] of [
      ['isolated', []],
      ['south-only', [{ x: 400, y: 1200 }]],
      [
        'horizontal-and-diagonal',
        [
          { x: 1200, y: 400 },
          { x: 900, y: 900 },
          { x: 100, y: 900 },
        ],
      ],
    ] as const) {
      for (let count = 1; count <= 8; count += 1) {
        const input: SideBubblePlacementInput = {
          nodeCenter: { x: 400, y: 400 },
          nodeRadius: 240,
          connectedCenters,
          count,
          blockedSectors: poles,
        }
        const placed = placeSideBubbles(input)
        assertConflictFree(input, placed, `blocked-poles-${label}-${count}`)
        for (const bubble of placed) {
          const a = bubble.angleRad
          const inSouth = a > Math.PI * 0.25 + 1e-4 && a < Math.PI * 0.75 - 1e-4
          const inNorth = a > Math.PI * 1.25 + 1e-4 && a < Math.PI * 1.75 - 1e-4
          expect(inSouth || inNorth, `${label}-${count}: angle ${((a * 180) / Math.PI).toFixed(1)}deg fell inside blocked pole`).toBe(false)
        }
      }
    }
  })
})
