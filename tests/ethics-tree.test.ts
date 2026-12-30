/**
 * Companion seed graph `trees/ethics-data-governance/` and live bidirectional cross-tree
 * resolution with `trees/ai-act-applicability-agrifood/` on a real filesystem `Store`.
 */
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, test, vi } from 'vitest'
import { openStore } from '../src/store/index.ts'
import { openTree, type Tree } from '../src/tree/loader.ts'
import type { Node, NodeId, TreeId } from '../src/tree/types.ts'
import { ADMIN } from './store/admin.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const repo = path.join(here, '..')
const ethicsDir = path.join(repo, 'trees', 'ethics-data-governance')

let tree: Tree<Node>
let nodes: Map<string, Node>

beforeAll(async () => {
  tree = await openTree(ethicsDir)
  nodes = new Map<string, Node>()
  for (const id of tree.nodeIds()) {
    const loaded = await tree.getNode(id)
    expect(loaded, id).not.toBeNull()
    nodes.set(id, loaded!)
  }
})

describe('companion seed tree trees/ethics-data-governance', () => {
  test('declares elsa-graph/1, en & nl, startPage, and Fourier bubbleShape { seed: 42, style: "organic" }', () => {
    expect(tree.id).toBe('ethics-data-governance')
    expect(tree.manifest.format).toBe('elsa-graph/1')
    expect(tree.manifest.languages).toEqual(['en', 'nl'])
    expect(tree.manifest.defaultLanguage).toBe('en')
    expect(tree.manifest.root).toBe('start')
    expect(tree.manifest.startPage).toBeDefined()
    expect(tree.manifest.startPage!.image?.file).toBe('cover-governance.svg')
    expect(tree.manifest.startPage!.explainers.map((e) => e.id)).toEqual(['data-sovereignty'])
    expect(tree.manifest.theme?.bubbleShape).toEqual({ seed: 42, style: 'organic' })
  })

  test('has 8 reachable nodes (3 step, 2 terminal, 3 explanation) with canvas positions, local cycles, and zero truncations', () => {
    expect(nodes.size).toBe(8)
    const byKind = { step: 0, terminal: 0, explanation: 0 }
    for (const node of nodes.values()) {
      byKind[node.kind] += 1
      if (node.kind === 'step' || node.kind === 'terminal') {
        expect(node.position, `${node.id} position`).toBeDefined()
      }
      for (const lang of ['en', 'nl']) {
        expect(node.description[lang]).not.toContain('\u2026')
      }
      for (const image of node.images) {
        expect(image.credit).toContain('CC0 1.0')
        expect(tree.imagePath(image.file)).not.toBeNull()
      }
    }
    expect(byKind).toEqual({ step: 3, terminal: 2, explanation: 3 })

    // Local cycle: start -> data-quality-bias -> start
    const bias = nodes.get('data-quality-bias')!
    expect(bias.kind).toBe('step')
    if (bias.kind === 'step') {
      expect(bias.relations.some((r) => r.target.kind === 'local' && r.target.nodeId === 'start')).toBe(true)
    }
  })

  test('all cross-tree links between ai-act-applicability-agrifood and ethics-data-governance resolve live in both directions', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const data = await mkdtemp(path.join(tmpdir(), 'elsa-seed-roundtrip-'))
    try {
      const store = await openStore(data, { ...ADMIN, ELSA_SEED_DIR: path.join(repo, 'trees') })
      expect(store.publishedIds()).toEqual(['ai-act-applicability-agrifood', 'ai-act-example', 'ethics-data-governance'])

      const agriToEthics = store.resolveCrossTreeTarget({
        treeId: 'ethics-data-governance' as TreeId,
        nodeId: 'start' as NodeId,
      })
      expect(agriToEthics).toMatchObject({
        status: 'available',
        treeId: 'ethics-data-governance',
        nodeId: 'start',
      })

      const agriToConsent = store.resolveCrossTreeTarget({
        treeId: 'ethics-data-governance' as TreeId,
        nodeId: 'transparency-consent' as NodeId,
      })
      expect(agriToConsent).toMatchObject({
        status: 'available',
        treeId: 'ethics-data-governance',
        nodeId: 'transparency-consent',
      })

      const ethicsToAgri = store.resolveCrossTreeTarget({
        treeId: 'ai-act-applicability-agrifood' as TreeId,
        nodeId: 'start' as NodeId,
      })
      expect(ethicsToAgri).toMatchObject({
        status: 'available',
        treeId: 'ai-act-applicability-agrifood',
        nodeId: 'start',
      })

      const ethicsToHighRisk = store.resolveCrossTreeTarget({
        treeId: 'ai-act-applicability-agrifood' as TreeId,
        nodeId: 'high-risk' as NodeId,
      })
      expect(ethicsToHighRisk).toMatchObject({
        status: 'available',
        treeId: 'ai-act-applicability-agrifood',
        nodeId: 'high-risk',
      })

      // GraphTopology external edges on both trees resolve as 'available'
      const agriTopo = store.graphTopology('ai-act-applicability-agrifood')!
      const agriExternal = agriTopo.edges.filter((e) => e.target.kind === 'external')
      expect(agriExternal).toHaveLength(2)
      for (const edge of agriExternal) {
        if (edge.target.kind === 'external') expect(edge.target.status).toBe('available')
      }

      const ethicsTopo = store.graphTopology('ethics-data-governance')!
      expect(ethicsTopo.bubbleShape).toEqual({ seed: 42, style: 'organic' })
      expect(ethicsTopo.hasStartPage).toBe(true)
      const ethicsExternal = ethicsTopo.edges.filter((e) => e.target.kind === 'external')
      expect(ethicsExternal).toHaveLength(2)
      for (const edge of ethicsExternal) {
        if (edge.target.kind === 'external') expect(edge.target.status).toBe('available')
      }
    } finally {
      vi.restoreAllMocks()
      await rm(data, { recursive: true, force: true })
    }
  })
})
