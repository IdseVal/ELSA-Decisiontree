import { Graph, layout } from '@dagrejs/dagre'
import type {
  GraphTopology,
  GraphTopologyEdge,
  GraphTopologyExternalTarget,
  GraphTopologyNode,
} from './types.ts'

export const GRAPH_NODE_WIDTH = 244
export const GRAPH_NODE_HEIGHT = 164
export const GRAPH_PORTAL_WIDTH = 248
export const GRAPH_PORTAL_HEIGHT = 120

export const SPATIAL_WORLD_SCALE = 3.8
export const SPATIAL_NODE_WIDTH = 760
export const SPATIAL_NODE_HEIGHT = 520
export const SPATIAL_PORTAL_WIDTH = 420
export const SPATIAL_PORTAL_HEIGHT = 196

const PORTAL_PREFIX = 'portal:'
const CLEARANCE_MARGIN = 28

export interface LayoutNode {
  readonly id: string
  readonly kind: 'local' | 'portal'
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  readonly manual: boolean
  readonly localNode?: GraphTopologyNode
  readonly portalTarget?: GraphTopologyExternalTarget
}

export interface LayoutEdge {
  readonly id: string
  readonly source: string
  readonly target: string
  readonly edge: GraphTopologyEdge
  readonly isExternal: boolean
  readonly isSelfLoop: boolean
  readonly isBidirectional: boolean
  readonly parallelIndex: number
  readonly parallelCount: number
}

export interface GraphLayoutResult {
  readonly nodes: readonly LayoutNode[]
  readonly edges: readonly LayoutEdge[]
  readonly nodeMap: ReadonlyMap<string, LayoutNode>
}

export interface GraphLayoutOptions {
  readonly nodeWidth?: number
  readonly nodeHeight?: number
  readonly portalWidth?: number
  readonly portalHeight?: number
  readonly ranksep?: number
  readonly nodesep?: number
}

export function portalNodeId(ref: string): string {
  return `${PORTAL_PREFIX}${ref}`
}

export function isPortalNodeId(id: string): boolean {
  return id.startsWith(PORTAL_PREFIX)
}

function roundCoord(value: number): number {
  return Math.round(value * 100) / 100
}

function hasValidPosition(node: GraphTopologyNode): node is GraphTopologyNode & { position: { x: number; y: number } } {
  return (
    node.position !== undefined &&
    Number.isFinite(node.position.x) &&
    Number.isFinite(node.position.y)
  )
}

function collides(
  x: number,
  y: number,
  width: number,
  height: number,
  placed: readonly LayoutNode[],
  margin: number,
): boolean {
  for (const other of placed) {
    if (
      x < other.x + other.width + margin &&
      x + width + margin > other.x &&
      y < other.y + other.height + margin &&
      y + height + margin > other.y
    ) {
      return true
    }
  }
  return false
}

function findClearPosition(
  initialX: number,
  initialY: number,
  width: number,
  height: number,
  placed: readonly LayoutNode[],
): { x: number; y: number } {
  const startX = roundCoord(initialX)
  const startY = roundCoord(initialY)
  if (!collides(startX, startY, width, height, placed, CLEARANCE_MARGIN)) {
    return { x: startX, y: startY }
  }

  const stepX = width + CLEARANCE_MARGIN * 1.5
  const stepY = height + CLEARANCE_MARGIN * 1.5
  for (let ring = 1; ring <= 40; ring += 1) {
    for (let dy = 0; dy <= ring; dy += 1) {
      const dxCandidates = dy === 0 ? [ring, -ring] : [ring, -ring, 0]
      for (const dx of dxCandidates) {
        const cx = roundCoord(startX + dx * stepX)
        const cy = roundCoord(startY + dy * stepY)
        if (!collides(cx, cy, width, height, placed, CLEARANCE_MARGIN)) {
          return { x: cx, y: cy }
        }
      }
    }
  }

  const maxY = placed.reduce((acc, node) => Math.max(acc, node.y + node.height), startY)
  return { x: startX, y: roundCoord(maxY + CLEARANCE_MARGIN * 2) }
}

export function layoutGraphTopology(
  topology: GraphTopology,
  options: GraphLayoutOptions = {},
): GraphLayoutResult {
  const nodeWidth = options.nodeWidth ?? GRAPH_NODE_WIDTH
  const nodeHeight = options.nodeHeight ?? GRAPH_NODE_HEIGHT
  const portalWidth = options.portalWidth ?? GRAPH_PORTAL_WIDTH
  const portalHeight = options.portalHeight ?? GRAPH_PORTAL_HEIGHT
  const ranksep = options.ranksep ?? 132
  const nodesep = options.nodesep ?? 84

  const portals = new Map<string, GraphTopologyExternalTarget>()
  const portalSources = new Map<string, string[]>()

  for (const edge of topology.edges) {
    if (edge.target.kind !== 'external') continue
    const id = portalNodeId(edge.target.ref)
    if (!portals.has(id)) {
      portals.set(id, edge.target)
    }
    const sources = portalSources.get(id) ?? []
    if (!sources.includes(edge.source)) sources.push(edge.source)
    portalSources.set(id, sources)
  }

  const graph = new Graph({ multigraph: true })
  graph.setGraph({
    rankdir: 'TB',
    ranksep,
    nodesep,
    edgesep: 36,
    acyclicer: 'greedy',
    marginx: 32,
    marginy: 32,
  })
  graph.setDefaultEdgeLabel(() => ({}))

  for (const node of topology.nodes) {
    graph.setNode(node.id, { width: nodeWidth, height: nodeHeight })
  }
  for (const id of portals.keys()) {
    graph.setNode(id, { width: portalWidth, height: portalHeight })
  }

  const validIds = new Set<string>([...topology.nodes.map((node) => node.id), ...portals.keys()])
  for (const edge of topology.edges) {
    const targetId = edge.target.kind === 'local' ? edge.target.nodeId : portalNodeId(edge.target.ref)
    if (!validIds.has(edge.source) || !validIds.has(targetId)) continue
    if (edge.source === targetId) continue
    graph.setEdge(edge.source, targetId, {}, edge.id)
  }

  layout(graph)

  const dagreTopLeft = (id: string, width: number, height: number): { x: number; y: number } => {
    const placed = graph.node(id) as { x?: number; y?: number } | undefined
    const cx = placed && Number.isFinite(placed.x) ? placed.x! : width / 2
    const cy = placed && Number.isFinite(placed.y) ? placed.y! : height / 2
    return { x: roundCoord(cx - width / 2), y: roundCoord(cy - height / 2) }
  }

  const manualNodes: LayoutNode[] = []
  const autoLocalNodes: GraphTopologyNode[] = []
  const manualMap = new Map<string, LayoutNode>()

  for (const node of topology.nodes) {
    if (hasValidPosition(node)) {
      const laidOut: LayoutNode = {
        id: node.id,
        kind: 'local',
        x: roundCoord(node.position.x),
        y: roundCoord(node.position.y),
        width: nodeWidth,
        height: nodeHeight,
        manual: true,
        localNode: node,
      }
      manualNodes.push(laidOut)
      manualMap.set(node.id, laidOut)
    } else {
      autoLocalNodes.push(node)
    }
  }

  const placed: LayoutNode[] = [...manualNodes]
  const nodeMap = new Map<string, LayoutNode>(manualMap)
  const hasAnyManual = manualNodes.length > 0

  for (const node of autoLocalNodes) {
    const base = dagreTopLeft(node.id, nodeWidth, nodeHeight)
    const clear = findClearPosition(base.x, base.y, nodeWidth, nodeHeight, placed)
    const laidOut: LayoutNode = {
      id: node.id,
      kind: 'local',
      x: clear.x,
      y: clear.y,
      width: nodeWidth,
      height: nodeHeight,
      manual: false,
      localNode: node,
    }
    placed.push(laidOut)
    nodeMap.set(node.id, laidOut)
  }

  for (const [id, portalTarget] of portals) {
    let base = dagreTopLeft(id, portalWidth, portalHeight)
    if (hasAnyManual && autoLocalNodes.length === 0) {
      const connected = (portalSources.get(id) ?? [])
        .map((src) => nodeMap.get(src))
        .filter((n): n is LayoutNode => n !== undefined)
      if (connected.length > 0) {
        const minX = placed.reduce((acc, n) => Math.min(acc, n.x), Infinity)
        const maxRightX = placed.reduce((acc, n) => Math.max(acc, n.x + n.width), -Infinity)
        const avgCenterX =
          connected.reduce((acc, n) => acc + n.x + n.width / 2, 0) / connected.length
        const avgCenterY =
          connected.reduce((acc, n) => acc + n.y + n.height / 2, 0) / connected.length
        const maxBottomY = connected.reduce((acc, n) => Math.max(acc, n.y + n.height), -Infinity)
        const allBottom = placed.reduce((acc, n) => Math.max(acc, n.y + n.height), -Infinity)
        if (maxBottomY >= allBottom - 40) {
          base = {
            x: roundCoord(avgCenterX - portalWidth / 2),
            y: roundCoord(maxBottomY + ranksep * 0.85),
          }
        } else {
          const placeLeft = avgCenterX <= (minX + maxRightX) / 2
          base = {
            x: roundCoord(placeLeft ? minX - portalWidth - nodesep : maxRightX + nodesep),
            y: roundCoord(avgCenterY - portalHeight / 2),
          }
        }
      }
    }
    const clear = findClearPosition(base.x, base.y, portalWidth, portalHeight, placed)
    const laidOut: LayoutNode = {
      id,
      kind: 'portal',
      x: clear.x,
      y: clear.y,
      width: portalWidth,
      height: portalHeight,
      manual: false,
      portalTarget,
    }
    placed.push(laidOut)
    nodeMap.set(id, laidOut)
  }

  const orderedNodes: LayoutNode[] = [
    ...topology.nodes.map((node) => nodeMap.get(node.id)!),
    ...[...portals.keys()].map((id) => nodeMap.get(id)!),
  ]

  const resolvedEdges = topology.edges
    .map((edge) => {
      const target = edge.target.kind === 'local' ? edge.target.nodeId : portalNodeId(edge.target.ref)
      return { edge, source: edge.source as string, target, isExternal: edge.target.kind === 'external' }
    })
    .filter(({ source, target }) => nodeMap.has(source) && nodeMap.has(target))

  const pairGroups = new Map<string, number[]>()
  const selfLoopGroups = new Map<string, number[]>()

  resolvedEdges.forEach(({ source, target }, idx) => {
    if (source === target) {
      const list = selfLoopGroups.get(source) ?? []
      list.push(idx)
      selfLoopGroups.set(source, list)
      return
    }
    const key = source < target ? `${source}\0${target}` : `${target}\0${source}`
    const list = pairGroups.get(key) ?? []
    list.push(idx)
    pairGroups.set(key, list)
  })

  const edges: LayoutEdge[] = resolvedEdges.map(({ edge, source, target, isExternal }, idx) => {
    if (source === target) {
      const group = selfLoopGroups.get(source)!
      return {
        id: edge.id,
        source,
        target,
        edge,
        isExternal,
        isSelfLoop: true,
        isBidirectional: false,
        parallelIndex: group.indexOf(idx),
        parallelCount: group.length,
      }
    }

    const key = source < target ? `${source}\0${target}` : `${target}\0${source}`
    const group = pairGroups.get(key)!
    let hasForward = false
    let hasReverse = false
    for (const memberIdx of group) {
      const member = resolvedEdges[memberIdx]!
      if (member.source < member.target) hasForward = true
      else hasReverse = true
    }

    return {
      id: edge.id,
      source,
      target,
      edge,
      isExternal,
      isSelfLoop: false,
      isBidirectional: hasForward && hasReverse,
      parallelIndex: group.indexOf(idx),
      parallelCount: group.length,
    }
  })

  return {
    nodes: orderedNodes,
    edges,
    nodeMap,
  }
}
