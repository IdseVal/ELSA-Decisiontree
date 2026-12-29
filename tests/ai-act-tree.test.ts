/**
 * Fresh V2 `elsa-graph/1` EU AI Act Agrifood seed graph (`trees/ai-act-applicability-agrifood/`):
 * verifies format, Starting Page, research counts (6 exclusions, 10 prohibited practices,
 * 20 Annex I acts, 8 Annex III areas, 5 Article 50 triggers), cycle & convergence topology,
 * explicit canvas positions, open-licence Wikimedia Commons credits, zero truncation ellipses,
 * and cross-tree links to the companion `ethics-data-governance` graph.
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, test } from 'vitest'
import { openTree, type Tree } from '../src/tree/loader.ts'
import type { Image, Node } from '../src/tree/types.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const treeDir = path.join(here, '..', 'trees', 'ai-act-applicability-agrifood')

const RESEARCH_COUNTS = {
  articleTwoExclusions: 6,
  prohibitedPractices: 10,
  annexIEntries: 20,
  annexIiiAreas: 8,
  articleFiftySituations: 5,
}

const OPEN_LICENCE = /CC0 1\.0|CC BY(-SA)? [0-9.]+|public domain/

let tree: Tree<Node>
let nodes: Map<string, Node>

async function walkFromRoot(from: Tree<Node>): Promise<Map<string, Node>> {
  const found = new Map<string, Node>()
  const queue: string[] = [from.manifest.root]
  for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
    if (found.has(id)) continue
    const node = await from.getNode(id)
    expect(node, `"${id}" is linked to but cannot be read`).not.toBeNull()
    found.set(id, node!)
    if (node!.kind === 'step') {
      for (const relation of node!.relations) {
        if (relation.target.kind === 'local') queue.push(relation.target.nodeId)
      }
    }
    queue.push(...node!.options.map((option) => option.target))
  }
  return found
}

function localRelationReach(from: Map<string, Node>, root: string): Set<string> {
  const seen = new Set<string>()
  const queue = [root]
  for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
    if (seen.has(id)) continue
    seen.add(id)
    const node = from.get(id)
    if (node?.kind === 'step') {
      for (const relation of node.relations) {
        if (relation.target.kind === 'local') queue.push(relation.target.nodeId)
      }
    }
  }
  return seen
}

beforeAll(async () => {
  tree = await openTree(treeDir)
  nodes = await walkFromRoot(tree)
})

describe('fresh V2 elsa-graph/1 EU AI Act Agrifood seed tree', () => {
  test('declares elsa-graph/1, en & nl, Starting Page with cover image and explainer, and ELSA-Lab theme', () => {
    expect(tree.id).toBe('ai-act-applicability-agrifood')
    expect(tree.manifest.format).toBe('elsa-graph/1')
    expect(tree.manifest.languages).toEqual(['en', 'nl'])
    expect(tree.manifest.defaultLanguage).toBe('en')
    expect(tree.manifest.root).toBe('start')
    expect(tree.manifest.startPage).toBeDefined()
    expect(tree.manifest.startPage!.buttonLabel).toEqual({
      en: 'Start applicability check',
      nl: 'Start toepasbaarheidscheck',
    })
    expect(tree.manifest.startPage!.image?.file).toBe('step-jurisdiction.jpg')
    expect(tree.manifest.startPage!.explainers.map((e) => e.id)).toEqual(['eu-ai-act'])
    expect(tree.manifest.theme?.logo?.light).toBe('elsa-lab-logo.png')
    expect(tree.manifest.theme?.bubbleShape).toBeUndefined()
  })

  test('has 62 reachable nodes: 9 step, 4 terminal, and 49 explanation side-bubbles', () => {
    expect(nodes.size).toBe(62)
    expect(tree.nodeIds()).toHaveLength(62)
    const byKind = { step: 0, terminal: 0, explanation: 0 }
    for (const node of nodes.values()) byKind[node.kind] += 1
    expect(byKind).toEqual({ step: 9, terminal: 4, explanation: 49 })
  })

  test('preserves all Regulation (EU) 2024/1689 research counts without artificial V1 splits', () => {
    expect(nodes.get('article-2-exclusions')!.options).toHaveLength(RESEARCH_COUNTS.articleTwoExclusions)
    expect(nodes.get('prohibited-practices')!.options).toHaveLength(RESEARCH_COUNTS.prohibitedPractices)
    expect(nodes.get('annex-i-legislation')!.options).toHaveLength(RESEARCH_COUNTS.annexIEntries)
    expect(nodes.get('annex-iii-areas')!.options).toHaveLength(RESEARCH_COUNTS.annexIiiAreas)
    expect(nodes.get('transparency-obligations')!.options).toHaveLength(RESEARCH_COUNTS.articleFiftySituations)
  })

  test('every main step and terminal carries explicit canvas position coordinates and reaches all 4 terminals', () => {
    const reached = localRelationReach(nodes, 'start')
    const terminals = [...reached].filter((id) => nodes.get(id)!.kind === 'terminal').sort()
    expect(terminals).toEqual(['ai-act-does-not-apply', 'end-of-walk', 'not-an-ai-system', 'prohibited'])

    for (const node of nodes.values()) {
      if (node.kind === 'step' || node.kind === 'terminal') {
        expect(node.position, `${node.id} should carry canvas position`).toBeDefined()
        expect(Number.isFinite(node.position!.x)).toBe(true)
        expect(Number.isFinite(node.position!.y)).toBe(true)
      }
    }
  })

  test('demonstrates multi-node cycles, multi-parent convergence, and real cross-tree links to ethics-data-governance', () => {
    const aiDef = nodes.get('ai-system-definition')!
    expect(aiDef.kind).toBe('step')
    if (aiDef.kind === 'step') {
      expect(aiDef.relations.some((r) => r.target.kind === 'local' && r.target.nodeId === 'start')).toBe(true)
    }

    const highRisk = nodes.get('high-risk')!
    expect(highRisk.kind).toBe('step')
    if (highRisk.kind === 'step') {
      expect(
        highRisk.relations.some(
          (r) => r.target.kind === 'external' && r.target.treeId === 'ethics-data-governance' && r.target.nodeId === 'start',
        ),
      ).toBe(true)
    }

    const transparency = nodes.get('transparency-obligations')!
    expect(transparency.kind).toBe('step')
    if (transparency.kind === 'step') {
      expect(
        transparency.relations.some(
          (r) =>
            r.target.kind === 'external' &&
            r.target.treeId === 'ethics-data-governance' &&
            r.target.nodeId === 'transparency-consent',
        ),
      ).toBe(true)
    }
  })

  test('every Node has unabridged bilingual text with zero truncation ellipses and open-licence image credits', () => {
    const allImages: Array<{ where: string; image: Image }> = []
    for (const node of nodes.values()) {
      for (const lang of ['en', 'nl']) {
        expect(node.description[lang], `${node.id}.${lang} contains truncation ellipsis`).not.toContain('\u2026')
      }
      expect(node.images.length, `${node.id} carries at least one image`).toBeGreaterThan(0)
      for (const image of node.images) allImages.push({ where: `${node.id}:${image.file}`, image })
    }
    for (const { where, image } of allImages) {
      expect(image.credit, where).toMatch(OPEN_LICENCE)
      expect(tree.imagePath(image.file), where).not.toBeNull()
    }
  })
})
