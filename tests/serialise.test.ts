/**
 * Canonical `elsa-graph/1` serialisation (`src/tree/serialise.ts`) and Section 8 spec example
 * verification (`docs/specs/tree-format.md`).
 */
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'
import { treeBytes } from '../src/tree/serialise.ts'
import { validateTree, type Mapping } from '../src/tree/validate.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const repo = path.join(here, '..')

describe('canonical elsa-graph/1 serialisation', () => {
  test('orders manifest, startPage, theme, and node keys canonically and rounds coordinates to 2 decimal places', () => {
    const raw: Mapping = {
      nodes: [
        {
          terminal: { label: { nl: 'Klaar', en: 'Done' } },
          position: { y: -0.001, x: 123.456 },
          metadata: { version: '1.0' },
          description: { nl: 'Einde.', en: 'End.' },
          title: { nl: 'Eind', en: 'End' },
          id: 'end',
        },
        {
          relations: [{ target: 'end', label: { nl: 'Ga', en: 'Go' } }],
          position: { y: 42.104, x: -0 },
          metadata: { version: '1.0' },
          description: { nl: 'Begin.', en: 'Start.' },
          title: { nl: 'Start', en: 'Start' },
          id: 'start',
        },
      ],
      theme: {
        bubbleShape: { style: 'organic', seed: 42 },
      },
      startPage: {
        buttonLabel: { nl: 'Start', en: 'Start' },
        description: { nl: 'Welkom.', en: 'Welcome.' },
        title: { nl: 'Welkom', en: 'Welcome' },
      },
      metadata: { version: '1.0' },
      title: { nl: 'Boom', en: 'Tree' },
      root: 'start',
      languages: ['en', 'nl'],
      format: 'elsa-graph/1',
      $schema: '/schemas/elsa-graph-1.json',
    }

    const bytes = treeBytes(raw)
    const parsed = JSON.parse(bytes) as Record<string, unknown>

    expect(Object.keys(parsed)).toEqual([
      '$schema',
      'format',
      'languages',
      'root',
      'startPage',
      'title',
      'metadata',
      'theme',
      'nodes',
    ])
    expect(Object.keys(parsed.startPage as Record<string, unknown>)).toEqual(['title', 'description', 'buttonLabel'])
    expect(Object.keys((parsed.theme as Record<string, unknown>).bubbleShape as Record<string, unknown>)).toEqual([
      'seed',
      'style',
    ])

    const [firstNode, secondNode] = parsed.nodes as Array<Record<string, unknown>>
    expect(Object.keys(firstNode!)).toEqual(['id', 'title', 'description', 'metadata', 'position', 'terminal'])
    expect(firstNode!.position).toEqual({ x: 123.46, y: 0 })
    expect(secondNode!.position).toEqual({ x: 0, y: 42.1 })
    expect(Object.is((firstNode!.position as { y: number }).y, -0)).toBe(false)
    expect(Object.is((secondNode!.position as { x: number }).x, -0)).toBe(false)

    // Strict idempotence
    expect(treeBytes(parsed)).toBe(bytes)
    expect(bytes.endsWith('\n')).toBe(true)
  })

  test.each(['ai-act-applicability-agrifood', 'ethics-data-governance', 'ai-act-example'])(
    'trees/%s/tree.json is stored in exact canonical elsa-graph/1 byte form',
    async (id) => {
      const text = await readFile(path.join(repo, 'trees', id, 'tree.json'), 'utf8')
      expect(treeBytes(JSON.parse(text) as Mapping)).toBe(text)
    },
  )

  test('the complete example in docs/specs/tree-format.md Section 8 passes schema and published validation with zero violations', async () => {
    const spec = await readFile(path.join(repo, 'docs', 'specs', 'tree-format.md'), 'utf8')
    const section8 = spec.slice(spec.indexOf('## 8.'))
    const match = /```json\r?\n([\s\S]*?)\r?\n```/.exec(section8)
    expect(match, 'Section 8 JSON code block').not.toBeNull()
    const example = JSON.parse(match![1]!) as Mapping

    const violations = validateTree(
      {
        id: 'ai-act-agrifood-example',
        tree: example,
        images: new Set(),
        themeFiles: new Set(),
      },
      'published',
    )
    expect(violations).toEqual([])
  })
})
