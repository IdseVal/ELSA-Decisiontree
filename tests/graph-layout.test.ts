import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'
import { externalThemePreview } from '../src/theme.ts'
import {
  GRAPH_NODE_HEIGHT,
  GRAPH_NODE_WIDTH,
  GRAPH_PORTAL_HEIGHT,
  GRAPH_PORTAL_WIDTH,
  layoutGraphTopology,
  portalNodeId,
  type LayoutNode,
} from '../src/tree/graph-layout.ts'
import { openTree, projectGraphTopology } from '../src/tree/loader.ts'
import type {
  CrossTreeResolution,
  GraphTopology,
  GraphTopologyEdge,
  GraphTopologyNode,
  LanguageTag,
  NodeId,
  TreeId,
} from '../src/tree/types.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const treesDir = path.join(here, '..', 'trees')

function boxesOverlap(a: LayoutNode, b: LayoutNode, margin = 0): boolean {
  return (
    a.x < b.x + b.width + margin &&
    a.x + a.width + margin > b.x &&
    a.y < b.y + b.height + margin &&
    a.y + a.height + margin > b.y
  )
}

function assertNoOverlaps(nodes: readonly LayoutNode[]): void {
  for (let i = 0; i < nodes.length; i += 1) {
    const a = nodes[i]!
    expect(Number.isFinite(a.x), `${a.id}.x`).toBe(true)
    expect(Number.isFinite(a.y), `${a.id}.y`).toBe(true)
    for (let j = i + 1; j < nodes.length; j += 1) {
      const b = nodes[j]!
      expect(boxesOverlap(a, b, 1), `overlap between ${a.id} (${a.x},${a.y}) and ${b.id} (${b.x},${b.y})`).toBe(false)
    }
  }
}

function makeTopology(
  nodes: GraphTopologyNode[],
  edges: GraphTopologyEdge[],
  treeId = 'test-tree',
): GraphTopology {
  return {
    format: 'elsa-graph-topology/1',
    treeId: treeId as TreeId,
    languages: ['en' as LanguageTag],
    defaultLanguage: 'en' as LanguageTag,
    root: (nodes[0]?.id ?? 'start') as NodeId,
    hasStartPage: false,
    title: { en: 'Test Graph' },
    nodes,
    edges,
  }
}

function stepNode(id: string, position?: { x: number; y: number }): GraphTopologyNode {
  return {
    id: id as NodeId,
    kind: 'step',
    title: { en: `Step ${id}` },
    ...(position ? { position } : {}),
    optionCount: 0,
    options: [],
    hasMainImage: false,
  }
}

function localEdge(source: string, target: string, index: number, label = `${source} -> ${target}`): GraphTopologyEdge {
  return {
    id: `${source}:${index}`,
    source: source as NodeId,
    index,
    label: { en: label },
    target: { kind: 'local', nodeId: target as NodeId },
  }
}

function externalEdge(
  source: string,
  treeId: string,
  nodeId: string,
  index: number,
  status: 'available' | 'unavailable' = 'available',
): GraphTopologyEdge {
  const ref = `${treeId}:${nodeId}` as `${TreeId}:${NodeId}`
  return {
    id: `${source}:${index}`,
    source: source as NodeId,
    index,
    label: { en: `Go to ${treeId}` },
    target:
      status === 'available'
        ? {
            kind: 'external',
            treeId: treeId as TreeId,
            nodeId: nodeId as NodeId,
            ref,
            status,
            treeTitle: { en: `Tree ${treeId}` },
            nodeTitle: { en: `Node ${nodeId}` },
            languages: ['en' as LanguageTag],
            defaultLanguage: 'en' as LanguageTag,
            themeColours: externalThemePreview(undefined),
          }
        : {
            kind: 'external',
            treeId: treeId as TreeId,
            nodeId: nodeId as NodeId,
            ref,
            status,
          },
  }
}

describe('layoutGraphTopology', () => {
  test('is deterministic and produces zero overlapping boxes on real seed trees with portals', async () => {
    const agri = await openTree(path.join(treesDir, 'ai-act-applicability-agrifood'), { served: true })
    const ethics = await openTree(path.join(treesDir, 'ethics-data-governance'), { served: true })
    const resolve = ({ treeId, nodeId }: { treeId: TreeId; nodeId: NodeId }): CrossTreeResolution => {
      const targetTree = treeId === ethics.id ? ethics : treeId === agri.id ? agri : null
      if (!targetTree) return { status: 'unavailable', treeId, nodeId, reason: 'tree-not-found' }
      const title = targetTree.getTitle(nodeId)
      if (!title) return { status: 'unavailable', treeId, nodeId, reason: 'node-not-found' }
      return {
        status: 'available',
        treeId: targetTree.id,
        nodeId,
        treeTitle: targetTree.manifest.title,
        nodeTitle: title,
        languages: targetTree.manifest.languages,
        defaultLanguage: targetTree.manifest.defaultLanguage,
        themeColours: externalThemePreview(targetTree.manifest.theme),
      }
    }

    const topo = projectGraphTopology(agri, resolve)
    const first = layoutGraphTopology(topo)
    const second = layoutGraphTopology(topo)

    expect(first.nodes).toEqual(second.nodes)
    expect(first.edges).toEqual(second.edges)
    // 13 local main nodes + 2 distinct external portals
    expect(first.nodes.filter((n) => n.kind === 'local')).toHaveLength(13)
    expect(first.nodes.filter((n) => n.kind === 'portal')).toHaveLength(2)
    assertNoOverlaps(first.nodes)
  })

  test('deduplicates shared external portals and marks external edges accurately', () => {
    const topo = makeTopology(
      [stepNode('a'), stepNode('b')],
      [
        localEdge('a', 'b', 0, 'Next'),
        externalEdge('a', 'companion', 'start', 1, 'available'),
        externalEdge('b', 'companion', 'start', 0, 'available'),
        externalEdge('b', 'gone-tree', 'start', 1, 'unavailable'),
      ],
    )

    const result = layoutGraphTopology(topo)
    const portals = result.nodes.filter((n) => n.kind === 'portal')
    expect(portals.map((p) => p.id)).toEqual([
      portalNodeId('companion:start'),
      portalNodeId('gone-tree:start'),
    ])
    expect(portals[0]!.width).toBe(GRAPH_PORTAL_WIDTH)
    expect(portals[0]!.height).toBe(GRAPH_PORTAL_HEIGHT)
    expect(result.edges.filter((e) => e.isExternal)).toHaveLength(3)
    assertNoOverlaps(result.nodes)
  })

  test('lays out cyclic graphs, self-loops, bidirectional pairs, and parallel edges cleanly', () => {
    const topo = makeTopology(
      [stepNode('a'), stepNode('b'), stepNode('c')],
      [
        localEdge('a', 'b', 0, 'Forward 1'),
        localEdge('a', 'b', 1, 'Forward 2'),
        localEdge('b', 'a', 0, 'Back to A'),
        localEdge('b', 'c', 1, 'Continue'),
        localEdge('c', 'a', 0, 'Restart cycle'),
        localEdge('c', 'c', 1, 'Self check'),
      ],
    )

    const result = layoutGraphTopology(topo)
    expect(result.nodes).toHaveLength(3)
    assertNoOverlaps(result.nodes)

    const abEdges = result.edges.filter(
      (e) => (e.source === 'a' && e.target === 'b') || (e.source === 'b' && e.target === 'a'),
    )
    expect(abEdges).toHaveLength(3)
    expect(abEdges.every((e) => e.isBidirectional)).toBe(true)
    expect(abEdges.map((e) => e.parallelCount)).toEqual([3, 3, 3])
    expect(new Set(abEdges.map((e) => e.parallelIndex)).size).toBe(3)

    const selfLoop = result.edges.find((e) => e.id === 'c:1')!
    expect(selfLoop.isSelfLoop).toBe(true)
    expect(selfLoop.source).toBe('c')
    expect(selfLoop.target).toBe('c')
  })

  test('lays out a 25-node cyclic graph with multiple portals with zero overlaps', () => {
    const nodes: GraphTopologyNode[] = Array.from({ length: 25 }, (_, i) => ({
      id: `n-${i}` as NodeId,
      kind: i >= 21 ? 'terminal' : 'step',
      title: { en: `Decision step ${i + 1}` },
      ...(i >= 21 ? { terminalLabel: { en: `Outcome ${i - 20}` } } : {}),
      optionCount: i % 4,
      options: [],
      hasMainImage: i % 3 === 0,
    }))
    const edges: GraphTopologyEdge[] = []
    for (let i = 0; i < 21; i += 1) {
      edges.push(localEdge(`n-${i}`, `n-${Math.min(24, i + 1)}`, 0, `Yes ${i}`))
      edges.push(localEdge(`n-${i}`, `n-${(i + 3) % 25}`, 1, `Branch ${i}`))
      if (i > 0 && i % 5 === 0) {
        edges.push(localEdge(`n-${i}`, `n-${i - 4}`, 2, `Loop back ${i}`))
      }
    }
    edges.push(externalEdge('n-4', 'ext-a', 'start', 3, 'available'))
    edges.push(externalEdge('n-12', 'ext-b', 'deep', 3, 'available'))
    edges.push(externalEdge('n-18', 'ext-hidden', 'start', 3, 'unavailable'))

    const result = layoutGraphTopology(makeTopology(nodes, edges))
    expect(result.nodes).toHaveLength(28)
    assertNoOverlaps(result.nodes)
  })

  test('preserves manual persisted positions and places unpositioned nodes & portals without collisions', () => {
    const topo = makeTopology(
      [
        stepNode('a', { x: 100, y: 200 }),
        stepNode('b', { x: 100, y: 420 }),
        stepNode('c'),
      ],
      [
        localEdge('a', 'b', 0, 'Manual edge'),
        localEdge('b', 'c', 0, 'Auto node'),
        externalEdge('b', 'other', 'root', 1, 'available'),
      ],
    )

    const result = layoutGraphTopology(topo)
    const nodeA = result.nodeMap.get('a')!
    const nodeB = result.nodeMap.get('b')!
    const nodeC = result.nodeMap.get('c')!
    const portal = result.nodeMap.get(portalNodeId('other:root'))!

    expect(nodeA).toMatchObject({ x: 100, y: 200, manual: true, width: GRAPH_NODE_WIDTH, height: GRAPH_NODE_HEIGHT })
    expect(nodeB).toMatchObject({ x: 100, y: 420, manual: true })
    expect(nodeC.manual).toBe(false)
    expect(portal.manual).toBe(false)
    assertNoOverlaps(result.nodes)
  })
})
