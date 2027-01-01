export interface Point2D {
  readonly x: number
  readonly y: number
}

export interface SideBubblePlacementInput {
  readonly nodeCenter: Point2D
  readonly nodeRadius: number
  readonly connectedCenters: readonly Point2D[]
  readonly count: number
  readonly orbitRadius?: number
  readonly sideBubbleRadius?: number
  readonly edgeClearanceRad?: number
  readonly blockedSectors?: ReadonlyArray<readonly [number, number]>
}

export interface PlacedSideBubble {
  readonly index: number
  readonly angleRad: number
  readonly dx: number
  readonly dy: number
  readonly x: number
  readonly y: number
  readonly ring: number
  readonly side: 'right' | 'left'
}

export const DEFAULT_SIDE_BUBBLE_RADIUS = 44
export const DEFAULT_EDGE_CLEARANCE_RAD = Math.PI / 9

const TWO_PI = Math.PI * 2
const ANGLE_EPS = 1e-4
const MIN_EDGE_DIST = 1e-3
const BUBBLE_GAP_PX = 6
const RING_GAP_PX = 16
const MAX_OVERFLOW_RINGS = 32

interface Sector {
  readonly start: number
  readonly span: number
  readonly capacity: number
}

export function defaultOrbitRadius(
  nodeRadius: number,
  sideBubbleRadius = DEFAULT_SIDE_BUBBLE_RADIUS,
): number {
  return nodeRadius + sideBubbleRadius + 24
}

function roundCoord(value: number): number {
  const rounded = Math.round(value * 100) / 100
  return rounded === 0 ? 0 : rounded
}

function normalizeAngle(rad: number): number {
  const mod = ((rad % TWO_PI) + TWO_PI) % TWO_PI
  return mod >= TWO_PI - 1e-12 ? 0 : mod
}

function angularDistance(a: number, b: number): number {
  const diff = Math.abs(normalizeAngle(a) - normalizeAngle(b))
  return diff > Math.PI ? TWO_PI - diff : diff
}

function lateralAffinity(angle: number): number {
  return Math.min(angularDistance(angle, 0), angularDistance(angle, Math.PI))
}

function minSlotAngle(orbitRadius: number, sideBubbleRadius: number): number {
  const ratio = Math.min(0.95, (sideBubbleRadius + BUBBLE_GAP_PX) / Math.max(1, orbitRadius))
  return 2 * Math.asin(ratio)
}

function ringOrbitRadius(baseOrbit: number, sideBubbleRadius: number, ring: number): number {
  return baseOrbit + ring * (2 * sideBubbleRadius + RING_GAP_PX)
}

function collectUniqueEdgeAngles(center: Point2D, connected: readonly Point2D[]): number[] {
  const raw: number[] = []
  for (const point of connected) {
    const dx = point.x - center.x
    const dy = point.y - center.y
    if (Math.hypot(dx, dy) <= MIN_EDGE_DIST) continue
    raw.push(normalizeAngle(Math.atan2(dy, dx)))
  }
  if (raw.length === 0) return []
  raw.sort((a, b) => a - b)

  const unique: number[] = [raw[0]!]
  for (let i = 1; i < raw.length; i += 1) {
    if (raw[i]! - unique[unique.length - 1]! > ANGLE_EPS) {
      unique.push(raw[i]!)
    }
  }
  if (unique.length > 1 && TWO_PI - unique[unique.length - 1]! + unique[0]! <= ANGLE_EPS) {
    unique.pop()
  }
  return unique
}

function normalizeBlockedIntervals(
  blockedSectors: ReadonlyArray<readonly [number, number]> | undefined,
): { full: boolean; intervals: Array<[number, number]> } {
  if (!blockedSectors || blockedSectors.length === 0) return { full: false, intervals: [] }
  const intervals: Array<[number, number]> = []
  for (const [rawStart, rawEnd] of blockedSectors) {
    const span = rawEnd - rawStart
    if (span <= 1e-9) continue
    if (span >= TWO_PI - 1e-9) return { full: true, intervals: [] }
    const lo = normalizeAngle(rawStart)
    const hi = lo + span
    if (hi > TWO_PI) {
      intervals.push([lo, TWO_PI], [0, hi - TWO_PI])
    } else {
      intervals.push([lo, hi])
    }
  }
  return { full: false, intervals }
}

function mergeIntervals(intervals: Array<[number, number]>): Array<[number, number]> {
  if (intervals.length === 0) return []
  intervals.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const merged: Array<[number, number]> = []
  for (const [lo, hi] of intervals) {
    const prev = merged[merged.length - 1]
    if (!prev || lo > prev[1] + 1e-9) {
      merged.push([lo, hi])
    } else if (hi > prev[1]) {
      prev[1] = hi
    }
  }
  return merged
}

function computeFreeSectors(
  edgeAngles: readonly number[],
  edgeClearanceRad: number,
  slotRad: number,
  blockedSectors?: ReadonlyArray<readonly [number, number]>,
): Sector[] {
  const baseBlocked = normalizeBlockedIntervals(blockedSectors)
  if (baseBlocked.full) return []
  const intervals: Array<[number, number]> = [...baseBlocked.intervals]

  for (const angle of edgeAngles) {
    const lo = angle - edgeClearanceRad
    const hi = angle + edgeClearanceRad
    if (hi - lo >= TWO_PI - 1e-9) {
      return []
    }
    if (lo < 0) {
      intervals.push([0, hi], [lo + TWO_PI, TWO_PI])
    } else if (hi > TWO_PI) {
      intervals.push([lo, TWO_PI], [0, hi - TWO_PI])
    } else {
      intervals.push([lo, hi])
    }
  }

  const merged = mergeIntervals(intervals)

  if (merged.length === 0) {
    return [{ start: 0, span: TWO_PI, capacity: Math.floor(TWO_PI / slotRad) }]
  }

  const totalBlocked = merged.reduce((sum, [lo, hi]) => sum + (hi - lo), 0)
  if (totalBlocked >= TWO_PI - 1e-9) return []

  const sectors: Sector[] = []
  for (let i = 0; i < merged.length; i += 1) {
    const currentEnd = merged[i]![1]
    const nextStart = i + 1 < merged.length ? merged[i + 1]![0] : merged[0]![0] + TWO_PI
    const span = nextStart - currentEnd
    if (span <= 1e-6) continue
    const capacity = Math.floor(span / slotRad)
    if (capacity >= 1) {
      sectors.push({ start: normalizeAngle(currentEnd), span, capacity })
    }
  }

  return sortSectors(sectors)
}

function computeRawGaps(
  edgeAngles: readonly number[],
  slotRad: number,
  blockedSectors?: ReadonlyArray<readonly [number, number]>,
): Sector[] {
  const baseBlocked = normalizeBlockedIntervals(blockedSectors)
  if (baseBlocked.full) return []
  if (baseBlocked.intervals.length === 0) {
    const sectors: Sector[] = []
    for (let i = 0; i < edgeAngles.length; i += 1) {
      const start = edgeAngles[i]!
      const end = i + 1 < edgeAngles.length ? edgeAngles[i + 1]! : edgeAngles[0]! + TWO_PI
      const span = end - start
      const capacity = Math.floor(span / slotRad)
      if (capacity >= 1) {
        sectors.push({ start, span, capacity })
      }
    }
    return sortSectors(sectors)
  }

  const mergedBlocked = mergeIntervals([...baseBlocked.intervals])
  const sectors: Sector[] = []
  for (let i = 0; i < mergedBlocked.length; i += 1) {
    const arcStart = mergedBlocked[i]![1]
    const arcEnd = i + 1 < mergedBlocked.length ? mergedBlocked[i + 1]![0] : mergedBlocked[0]![0] + TWO_PI
    if (arcEnd - arcStart <= 1e-6) continue
    const innerEdges: number[] = []
    for (const angle of edgeAngles) {
      const shifted = angle < arcStart ? angle + TWO_PI : angle
      if (shifted > arcStart + ANGLE_EPS && shifted < arcEnd - ANGLE_EPS) {
        innerEdges.push(shifted)
      }
    }
    innerEdges.sort((a, b) => a - b)
    const fences = [arcStart, ...innerEdges, arcEnd]
    for (let f = 0; f + 1 < fences.length; f += 1) {
      const start = fences[f]!
      const span = fences[f + 1]! - start
      const capacity = Math.floor(span / slotRad)
      if (capacity >= 1) {
        sectors.push({ start: normalizeAngle(start), span, capacity })
      }
    }
  }
  return sortSectors(sectors)
}

function sortSectors(sectors: Sector[]): Sector[] {
  return [...sectors].sort((a, b) => {
    if (Math.abs(b.span - a.span) > 1e-6) return b.span - a.span
    const midA = normalizeAngle(a.start + a.span / 2)
    const midB = normalizeAngle(b.start + b.span / 2)
    const affinityDiff = lateralAffinity(midA) - lateralAffinity(midB)
    if (Math.abs(affinityDiff) > 1e-6) return affinityDiff
    const rightBias = Math.cos(midB) - Math.cos(midA)
    if (Math.abs(rightBias) > 1e-6) return rightBias
    return a.start - b.start
  })
}

function allocateAcrossSectors(sectors: readonly Sector[], count: number): number[] {
  const totalCapacity = sectors.reduce((sum, s) => sum + s.capacity, 0)
  const target = Math.min(count, totalCapacity)
  if (target <= 0) return sectors.map(() => 0)

  const totalSpan = sectors.reduce((sum, s) => sum + s.span, 0)
  const allocations = sectors.map((sector) => {
    const ideal = (target * sector.span) / totalSpan
    return Math.min(sector.capacity, Math.floor(ideal))
  })
  const remainders = sectors.map((sector, idx) => {
    const ideal = (target * sector.span) / totalSpan
    return ideal - allocations[idx]!
  })

  let assigned = allocations.reduce((sum, n) => sum + n, 0)
  while (assigned < target) {
    let bestIdx = -1
    for (let i = 0; i < sectors.length; i += 1) {
      if (allocations[i]! >= sectors[i]!.capacity) continue
      if (bestIdx < 0) {
        bestIdx = i
        continue
      }
      const remDiff = remainders[i]! - remainders[bestIdx]!
      if (Math.abs(remDiff) > 1e-9) {
        if (remDiff > 0) bestIdx = i
      } else if (Math.abs(sectors[i]!.span - sectors[bestIdx]!.span) > 1e-9) {
        if (sectors[i]!.span > sectors[bestIdx]!.span) bestIdx = i
      }
    }
    if (bestIdx < 0) break
    allocations[bestIdx] = allocations[bestIdx]! + 1
    remainders[bestIdx] = remainders[bestIdx]! - 1
    assigned += 1
  }

  return allocations
}

function buildPlacedBubble(
  index: number,
  angleRad: number,
  orbitRadius: number,
  ring: number,
  nodeCenter: Point2D,
): PlacedSideBubble {
  const normalized = normalizeAngle(angleRad)
  const dx = roundCoord(Math.cos(normalized) * orbitRadius)
  const dy = roundCoord(Math.sin(normalized) * orbitRadius)
  return {
    index,
    angleRad: normalized,
    dx,
    dy,
    x: roundCoord(nodeCenter.x + dx),
    y: roundCoord(nodeCenter.y + dy),
    ring,
    side: Math.cos(normalized) >= -1e-9 ? 'right' : 'left',
  }
}

function placeIsolated(
  count: number,
  baseOrbit: number,
  sideBubbleRadius: number,
  nodeCenter: Point2D,
): PlacedSideBubble[] {
  const placed: PlacedSideBubble[] = []
  let remaining = count

  for (let ring = 0; remaining > 0 && ring <= MAX_OVERFLOW_RINGS; ring += 1) {
    const orbit = ringOrbitRadius(baseOrbit, sideBubbleRadius, ring)
    const slotRad = minSlotAngle(orbit, sideBubbleRadius)
    const wingCap = Math.max(1, Math.floor(Math.PI / slotRad))
    const ringCount = Math.min(remaining, wingCap * 2)
    const rightCount = Math.ceil(ringCount / 2)
    const leftCount = Math.floor(ringCount / 2)

    const rightAngles = wingAngles(0, rightCount, slotRad)
    const leftAngles = wingAngles(Math.PI, leftCount, slotRad)
    const maxLen = Math.max(rightAngles.length, leftAngles.length)
    for (let i = 0; i < maxLen; i += 1) {
      if (i < rightAngles.length) {
        placed.push(buildPlacedBubble(placed.length, rightAngles[i]!, orbit, ring, nodeCenter))
      }
      if (i < leftAngles.length) {
        placed.push(buildPlacedBubble(placed.length, leftAngles[i]!, orbit, ring, nodeCenter))
      }
    }
    remaining -= ringCount
  }

  return placed
}

function wingAngles(centerAngle: number, count: number, slotRad: number): number[] {
  if (count <= 0) return []
  const step = Math.min(slotRad * 1.15, Math.PI / count)
  return Array.from({ length: count }, (_, idx) => {
    const offset = (idx - (count - 1) / 2) * step
    return normalizeAngle(centerAngle + offset)
  })
}

export function placeSideBubbles(input: SideBubblePlacementInput): readonly PlacedSideBubble[] {
  const count = Math.floor(input.count)
  if (!Number.isFinite(count) || count <= 0) return []

  const sideBubbleRadius = input.sideBubbleRadius ?? DEFAULT_SIDE_BUBBLE_RADIUS
  const baseOrbit = input.orbitRadius ?? defaultOrbitRadius(input.nodeRadius, sideBubbleRadius)
  const edgeClearanceRad = input.edgeClearanceRad ?? DEFAULT_EDGE_CLEARANCE_RAD
  const edgeAngles = collectUniqueEdgeAngles(input.nodeCenter, input.connectedCenters)
  const hasBlockedSectors = (input.blockedSectors?.length ?? 0) > 0

  if (edgeAngles.length === 0 && !hasBlockedSectors) {
    return placeIsolated(count, baseOrbit, sideBubbleRadius, input.nodeCenter)
  }

  const placed: PlacedSideBubble[] = []
  let remaining = count

  const primarySlotRad = minSlotAngle(baseOrbit, sideBubbleRadius)
  const primarySectors = computeFreeSectors(
    edgeAngles,
    edgeClearanceRad,
    primarySlotRad,
    input.blockedSectors,
  )
  if (primarySectors.length > 0) {
    const allocations = allocateAcrossSectors(primarySectors, remaining)
    const maxAlloc = Math.max(0, ...allocations)
    for (let m = 0; m < maxAlloc; m += 1) {
      for (let sectorIdx = 0; sectorIdx < primarySectors.length; sectorIdx += 1) {
        const k = allocations[sectorIdx]!
        if (m >= k) continue
        const sector = primarySectors[sectorIdx]!
        const angle = sector.start + ((m + 0.5) / k) * sector.span
        placed.push(buildPlacedBubble(placed.length, angle, baseOrbit, 0, input.nodeCenter))
      }
    }
    remaining = count - placed.length
  }

  for (let ring = 1; remaining > 0 && ring <= MAX_OVERFLOW_RINGS; ring += 1) {
    const orbit = ringOrbitRadius(baseOrbit, sideBubbleRadius, ring)
    const slotRad = minSlotAngle(orbit, sideBubbleRadius)
    const gaps = computeRawGaps(edgeAngles, slotRad, input.blockedSectors)
    if (gaps.length === 0) continue

    const allocations = allocateAcrossSectors(gaps, remaining)
    const maxAlloc = Math.max(0, ...allocations)
    for (let m = 0; m < maxAlloc; m += 1) {
      for (let gapIdx = 0; gapIdx < gaps.length; gapIdx += 1) {
        const k = allocations[gapIdx]!
        if (m >= k) continue
        const gap = gaps[gapIdx]!
        const angle = gap.start + ((m + 0.5) / k) * gap.span
        placed.push(buildPlacedBubble(placed.length, angle, orbit, ring, input.nodeCenter))
      }
    }
    remaining = count - placed.length
  }

  return placed
}
