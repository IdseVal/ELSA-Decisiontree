/**
 * Draft vs. published validation rules for `elsa-graph/1` (docs/specs/tree-format.md 3.9, 5.9, 7):
 * `draftSchema()` derives programmatically from `schemas/elsa-graph-1.json`, advisory rules warn
 * without blocking saves, and structural/safety rules block in both modes.
 */
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import schemaDocument from '../schemas/elsa-graph-1.json' with { type: 'json' }
import { openTree, TreeInvalid } from '../src/tree/loader.ts'
import { treeBytes } from '../src/tree/serialise.ts'
import { draftSchema, validateTree, type Mapping } from '../src/tree/validate.ts'

function validTree(): Mapping {
  const text = (en: string): Record<string, string> => ({ en, nl: `${en} (nl)` })
  return {
    $schema: '/schemas/elsa-graph-1.json',
    format: 'elsa-graph/1',
    languages: ['en', 'nl'],
    root: 'start',
    title: text('A Graph'),
    metadata: { version: '1' },
    nodes: [
      {
        id: 'start',
        title: text('Start'),
        description: text('The first step.'),
        metadata: { version: '1' },
        position: { x: 100, y: 0 },
        images: [{ file: 'photo.png', description: text('A photo'), credit: 'Someone' }],
        relations: [
          { label: text('Yes'), target: 'yes-end' },
          { label: text('No'), target: 'no-end' },
        ],
        options: [{ title: text('More'), target: 'aside' }],
      },
      { id: 'yes-end', title: text('Yes'), description: text('Yes.'), metadata: { version: '1' }, terminal: { label: text('Applies') } },
      { id: 'no-end', title: text('No'), description: text('No.'), metadata: { version: '1' }, terminal: { label: text('Does not apply') } },
      { id: 'aside', title: text('Aside'), description: text('An aside.'), metadata: { version: '1' } },
    ],
  }
}

type Nodes = Array<Record<string, unknown>>
const node = (tree: Mapping, id: string): Record<string, unknown> => (tree.nodes as Nodes).find((n) => n.id === id)!
const rels = (tree: Mapping, id: string): Array<{ label: Record<string, string>; target: string }> =>
  node(tree, id).relations as Array<{ label: Record<string, string>; target: string }>
const label = (tree: Mapping, id: string): Record<string, string> =>
  (node(tree, id).terminal as { label: Record<string, string> }).label

function check(tree: Mapping, mode: 'draft' | 'published') {
  return validateTree({ id: 't', tree, images: new Set(['photo.png']), themeFiles: new Set() }, mode)
}

const ADVISORY: Array<[string, string, (tree: Mapping) => void]> = [
  ['a language not written yet', 'V-L10N', (t) => ((node(t, 'start').title as Record<string, string>).nl = '')],
  ['a language missing', 'V-L10N', (t) => delete (node(t, 'start').title as Record<string, string>).nl],
  ['a title over 160 characters', 'V-LENGTH', (t) => ((node(t, 'start').title as Record<string, string>).en = 'x'.repeat(161))],
  ['a description over 10,000 characters', 'V-LENGTH', (t) => ((node(t, 'start').description as Record<string, string>).en = 'x'.repeat(10_001))],
  ['26 images', 'V-COUNT', (t) => (node(t, 'start').images = Array.from({ length: 26 }, () => ({ file: 'photo.png', description: { en: 'a', nl: 'b' }, credit: 'c' })))],
  ['a Node without a title', 'V-NODE', (t) => delete node(t, 'aside').title],
  ['a Node without a description', 'V-NODE', (t) => delete node(t, 'aside').description],
  ['a root with neither relations nor a terminal', 'V-ROOT', (t) => {
    const start = node(t, 'start')
    delete start.relations
    delete start.options
    ;(t.nodes as Nodes).splice(3, 1)
  }],
  ['a relation to an explanation Node', 'V-RELATIONS', (t) => (rels(t, 'start')[1]!.target = 'aside')],
  ['a relation label not written yet in one language', 'V-L10N', (t) => (rels(t, 'start')[0]!.label.nl = '')],
  ['a relation label over 80 characters', 'V-LENGTH', (t) => (rels(t, 'start')[0]!.label.en = 'r'.repeat(81))],
  ['an Option to a Terminal', 'V-OPTIONS', (t) => (((node(t, 'start').options as Nodes)[0]!).target = 'yes-end')],
  ['an empty credit', 'V-IMAGE', (t) => (((node(t, 'start').images as Nodes)[0]!).credit = '')],
  ['an empty image description', 'V-L10N', (t) => ((((node(t, 'start').images as Nodes)[0]!).description as Record<string, string>).en = '')],
  ['an explainer not marked', 'V-EXPLAINER', (t) => (node(t, 'start').explainers = [{ id: 'term', term: { en: 'a', nl: 'b' }, text: { en: 'c', nl: 'd' } }])],
  ['a dangling mark to a removed explainer', 'V-MARK', (t) => ((node(t, 'start').description as Record<string, string>).en = 'See [this](#gone).')],
  ['an unreachable Node', 'V-REACH', (t) => (t.nodes as Nodes).push({ id: 'lost', title: { en: 'a', nl: 'b' }, description: { en: 'a', nl: 'b' }, metadata: { version: '1' }, terminal: { label: { en: 'a', nl: 'b' } } })],
  ['an aside no Option targets', 'V-ORPHAN', (t) => delete node(t, 'start').options],
  ['an ending not written yet in one language', 'V-L10N', (t) => (label(t, 'yes-end').nl = '')],
  ['an ending over 40 characters', 'V-LENGTH', (t) => (label(t, 'yes-end').en = 'e'.repeat(41))],
  ['a tag not written yet in one language', 'V-L10N', (t) => (t.tags = [{ en: 'Food', nl: '' }])],
  ['a tag over 40 characters', 'V-LENGTH', (t) => (t.tags = [{ en: 'x'.repeat(41), nl: 'Voedsel' }])],
  ['51 explainers', 'V-COUNT', (t) => {
    const ids = Array.from({ length: 51 }, (_, i) => `e${i}`)
    node(t, 'aside').explainers = ids.map((id) => ({ id, term: { en: 'a', nl: 'b' }, text: { en: 'c', nl: 'd' } }))
    node(t, 'aside').description = { en: ids.map((id) => `[x](#${id})`).join(' '), nl: ids.map((id) => `[x](#${id})`).join(' ') }
  }],
  ['a startPage without title', 'V-START-PAGE', (t) => (t.startPage = { description: { en: 'Hi', nl: 'Hoi' } })],
  ['a startPage buttonLabel over 60 characters', 'V-LENGTH', (t) => (t.startPage = { title: { en: 'T', nl: 'T' }, description: { en: 'D', nl: 'D' }, buttonLabel: { en: 'b'.repeat(61), nl: 'Start' } })],
  ['a startPage description over 20,000 characters', 'V-LENGTH', (t) => (t.startPage = { title: { en: 'T', nl: 'T' }, description: { en: 'd'.repeat(20_001), nl: 'D' } })],
  ['an unmarked startPage explainer', 'V-EXPLAINER', (t) => (t.startPage = { title: { en: 'T', nl: 'T' }, description: { en: 'Plain.', nl: 'Gewoon.' }, explainers: [{ id: 'term', term: { en: 'a', nl: 'b' }, text: { en: 'c', nl: 'd' } }] })],
  ['a dangling mark in startPage description', 'V-MARK', (t) => (t.startPage = { title: { en: 'T', nl: 'T' }, description: { en: 'See [this](#missing).', nl: 'Zie [dit](#missing).' } })],
]

const BLOCKING: Array<[string, string, (tree: Mapping) => void]> = [
  ['a legacy elsa-tree/9 format', 'schema', (t) => (t.format = 'elsa-tree/9')],
  ['a null metadata', 'schema', (t) => (node(t, 'aside').metadata = null)],
  ['an empty sources array', 'schema', (t) => (node(t, 'aside').sources = [])],
  ['an empty languages list', 'schema', (t) => (t.languages = [])],
  ['an empty version', 'schema', (t) => (t.metadata = { version: '' })],
  ['an unknown key', 'schema', (t) => (node(t, 'aside').answers = [])],
  ['a malformed id', 'schema', (t) => (node(t, 'aside').id = 'Not An Id')],
  ['an empty relations list', 'schema', (t) => (node(t, 'start').relations = [])],
  ['a relation without label', 'schema', (t) => delete (rels(t, 'start')[0] as Partial<{ label: unknown }>).label],
  ['a relation without target', 'schema', (t) => delete (rels(t, 'start')[0] as Partial<{ target: unknown }>).target],
  ['a relation with non-string target', 'schema', (t) => ((rels(t, 'start')[0] as unknown as Record<string, unknown>).target = 42)],
  ['a relation with an unknown key', 'schema', (t) => ((rels(t, 'start')[0] as unknown as Record<string, unknown>).weight = 1)],
  ['a relation label on two lines', 'V-PLAIN', (t) => (rels(t, 'start')[0]!.label.en = 'Yes\nindeed')],
  ['a direct self-loop relation', 'V-RELATIONS', (t) => (rels(t, 'start')[0]!.target = 'start')],
  ['a self-tree external reference', 'V-RELATIONS', (t) => (rels(t, 'start')[0]!.target = 't:yes-end')],
  ['an external target first half over 64 chars', 'schema', (t) => (rels(t, 'start')[0]!.target = `${'a'.repeat(65)}:start`)],
  ['an external target second half over 64 chars', 'schema', (t) => (rels(t, 'start')[0]!.target = `other:${'a'.repeat(65)}`)],
  ['an external target with uppercase', 'schema', (t) => (rels(t, 'start')[0]!.target = 'Other:start')],
  ['an external target with two colons', 'schema', (t) => (rels(t, 'start')[0]!.target = 'a:b:c')],
  ['an external target with leading colon', 'schema', (t) => (rels(t, 'start')[0]!.target = ':start')],
  ['an external target with trailing colon', 'schema', (t) => (rels(t, 'start')[0]!.target = 'other:')],
  ['an external target with consecutive hyphens', 'schema', (t) => (rels(t, 'start')[0]!.target = 'other--tree:start')],
  ['an invalid position without y', 'schema', (t) => (node(t, 'start').position = { x: 10 })],
  ['an invalid bubbleShape style', 'schema', (t) => (t.theme = { bubbleShape: { seed: 42, style: 'spiky' } })],
  ['a non-integer bubbleShape seed', 'schema', (t) => (t.theme = { bubbleShape: { seed: 3.14, style: 'organic' } })],
  ['an out-of-range positive bubbleShape seed', 'schema', (t) => (t.theme = { bubbleShape: { seed: 2_147_483_648, style: 'organic' } })],
  ['an out-of-range negative bubbleShape seed', 'schema', (t) => (t.theme = { bubbleShape: { seed: -2_147_483_649, style: 'puffy' } })],
  ['a bubbleShape missing style', 'schema', (t) => (t.theme = { bubbleShape: { seed: 42 } })],
  ['a bubbleShape missing seed', 'schema', (t) => (t.theme = { bubbleShape: { style: 'organic' } })],
  ['a bubbleShape with an unknown key', 'schema', (t) => (t.theme = { bubbleShape: { seed: 42, style: 'organic', extra: true } })],
  ['a startPage with an unknown key', 'schema', (t) => (t.startPage = { title: { en: 'T', nl: 'T' }, description: { en: 'D', nl: 'D' }, enabled: true })],
  ['a startPage with empty explainers array', 'schema', (t) => (t.startPage = { title: { en: 'T', nl: 'T' }, description: { en: 'D', nl: 'D' }, explainers: [] })],
  ['a startPage image missing credit', 'schema', (t) => (t.startPage = { title: { en: 'T', nl: 'T' }, description: { en: 'D', nl: 'D' }, image: { file: 'photo.png', description: { en: 'A', nl: 'A' } } })],
  ['a startPage with duplicate explainer id', 'V-START-PAGE', (t) => (t.startPage = { title: { en: 'T', nl: 'T' }, description: { en: '[a](#dup)', nl: '[a](#dup)' }, explainers: [{ id: 'dup', term: { en: 'a', nl: 'a' }, text: { en: 'b', nl: 'b' } }, { id: 'dup', term: { en: 'c', nl: 'c' }, text: { en: 'd', nl: 'd' } }] })],
  ['a startPage mark inside strong text', 'V-MARK', (t) => (t.startPage = { title: { en: 'T', nl: 'T' }, description: { en: '**[a](#t)**', nl: '[a](#t)' }, explainers: [{ id: 't', term: { en: 'a', nl: 'a' }, text: { en: 'b', nl: 'b' } }] })],
  ['an id used twice', 'V-NODE', (t) => (node(t, 'no-end').id = 'yes-end')],
  ['a Terminal with Options', 'schema', (t) => (node(t, 'yes-end').options = [{ title: { en: 'a', nl: 'b' }, target: 'aside' }])],
  ['a Terminal with legacy outcome', 'schema', (t) => (node(t, 'yes-end').terminal = { outcome: 'applicable' })],
  ['an ending on two lines', 'V-PLAIN', (t) => (label(t, 'yes-end').en = 'Does not\napply')],
  ['a relation to missing local node', 'V-RELATIONS', (t) => (rels(t, 'start')[1]!.target = 'nowhere')],
  ['an Option to missing node', 'V-OPTIONS', (t) => (((node(t, 'start').options as Nodes)[0]!).target = 'nowhere')],
  ['an Option listed twice', 'V-OPTIONS', (t) => (node(t, 'start').options = [{ title: { en: 'a', nl: 'b' }, target: 'aside' }, { title: { en: 'c', nl: 'd' }, target: 'aside' }])],
  ['a root that is no Node', 'V-ROOT', (t) => (t.root = 'nowhere')],
  ['a picture not in images/', 'V-IMAGE', (t) => (((node(t, 'start').images as Nodes)[0]!).file = 'other.png')],
  ['a startPage cover image not in images/', 'V-START-PAGE', (t) => (t.startPage = { title: { en: 'T', nl: 'T' }, description: { en: 'D', nl: 'D' }, image: { file: 'missing.png', description: { en: 'A', nl: 'A' }, credit: 'C' } })],
  ['a Source id used twice', 'V-SOURCE', (t) => (node(t, 'aside').sources = [1, 2].map(() => ({ id: 's', kind: 'legal', label: { en: 'a', nl: 'b' }, url: 'https://example.org' })))],
  ['a language the manifest does not declare', 'V-L10N', (t) => ((node(t, 'aside').title as Record<string, string>).de = 'x')],
  ['a title on two lines', 'V-PLAIN', (t) => ((node(t, 'aside').title as Record<string, string>).en = 'a\nb')],
  ['raw HTML', 'V-HTML', (t) => ((node(t, 'aside').description as Record<string, string>).en = '<b>x</b>')],
  ['17 tags', 'V-COUNT', (t) => (t.tags = Array.from({ length: 17 }, (_, i) => ({ en: `Tag ${i}`, nl: `Label ${i}` })))],
  ['duplicate tag in same language', 'V-TAGS', (t) => (t.tags = [{ en: 'Food', nl: 'Voedsel' }, { en: ' food ', nl: 'Eten' }])],
]

describe('the draft schema (tree-format.md 3.9)', () => {
  test('is derived programmatically from schemas/elsa-graph-1.json with the exact four relaxations', () => {
    const published = schemaDocument as Mapping
    const draft = draftSchema(published) as typeof schemaDocument
    const defs = structuredClone(schemaDocument.$defs) as Record<string, Record<string, unknown>>
    delete (defs.localisedText!.additionalProperties as Mapping).minLength
    delete ((defs.image!.properties as Mapping).credit as Mapping).minLength
    delete ((defs.startPageImage!.properties as Mapping).credit as Mapping).minLength
    defs.node!.required = ['id', 'metadata']
    defs.startPage!.required = []
    expect(draft.$defs).toEqual(defs)
    expect({ ...draft, $defs: null }).toEqual({ ...schemaDocument, $defs: null })
    expect(schemaDocument.$defs.node.required).toContain('title')
    expect(schemaDocument.$defs.startPage.required).toContain('title')
  })

  test('the valid Tree is valid in both modes', () => {
    expect(check(validTree(), 'published')).toEqual([])
    expect(check(validTree(), 'draft')).toEqual([])
  })

  test('1, 2, 5, 12, and 25 outgoing relations are all valid in both modes (unbounded relations)', () => {
    for (const count of [1, 2, 5, 12, 25]) {
      const tree = validTree()
      node(tree, 'start').relations = Array.from({ length: count }, (_, i) => ({
        label: { en: `Branch ${i + 1}`, nl: `Tak ${i + 1}` },
        target: i % 2 === 0 ? 'yes-end' : 'no-end',
      }))
      if (count === 1) {
        tree.nodes = (tree.nodes as Nodes).filter((n) => n.id !== 'no-end')
      }
      expect(check(tree, 'published'), `${count}`).toEqual([])
      expect(check(tree, 'draft'), `${count}`).toEqual([])
    }
  })

  test('external cross-tree relation targets and multi-node cycles are valid in both modes', () => {
    const tree = validTree()
    ;(tree.nodes as Nodes).push({
      id: 'loop',
      title: { en: 'Loop', nl: 'Lus' },
      description: { en: 'Returns to start.', nl: 'Keert terug naar start.' },
      metadata: { version: '1' },
      relations: [
        { label: { en: 'Back', nl: 'Terug' }, target: 'start' },
        { label: { en: 'External', nl: 'Extern' }, target: 'other-tree:start' },
      ],
    })
    rels(tree, 'start').push({ label: { en: 'Enter loop', nl: 'Lus in' }, target: 'loop' })
    expect(check(tree, 'published')).toEqual([])
    expect(check(tree, 'draft')).toEqual([])
  })

  test.each(ADVISORY)('advisory in draft, error in full: %s (%s)', (_name, rule, mutate) => {
    const tree = validTree()
    mutate(tree)
    const draft = check(tree, 'draft')
    const published = check(tree, 'published')

    expect(draft.some((v) => v.rule === rule && v.advisory === true), `draft ${rule}: ${JSON.stringify(draft)}`).toBe(true)
    expect(draft.filter((v) => !v.advisory), `unexpected blocking in draft: ${JSON.stringify(draft)}`).toEqual([])
    expect(published.length, `published ${rule}`).toBeGreaterThan(0)
  })

  test.each(BLOCKING)('blocking in draft and full: %s (%s)', (_name, rule, mutate) => {
    const tree = validTree()
    mutate(tree)
    const draft = check(tree, 'draft')
    const published = check(tree, 'published')

    expect(draft.some((v) => v.rule === rule && v.advisory === false), `draft ${rule}: ${JSON.stringify(draft)}`).toBe(true)
    expect(published.length, `published ${rule}`).toBeGreaterThan(0)
  })

  test('openTree in draft mode returns Draft with advisory violations and referrers()', async () => {
    const work = await mkdtemp(path.join(tmpdir(), 'elsa-draft-open-'))
    const dir = path.join(work, 'my-draft')
    try {
      await mkdir(path.join(dir, 'images'), { recursive: true })
      await writeFile(path.join(dir, 'images', 'photo.png'), 'png')
      const tree = validTree()
      delete node(tree, 'aside').title
      await writeFile(path.join(dir, 'draft.json'), treeBytes(tree))

      const draft = await openTree(dir, { draft: true })
      expect(draft.id).toBe('my-draft')
      expect(draft.advisory.some((v) => v.file === 'aside' && v.rule === 'V-NODE' && v.advisory === true)).toBe(true)
      expect(draft.referrers('yes-end')).toEqual(['start'])
      expect(draft.referrers('aside')).toEqual(['start'])
      const startNode = await draft.getNode('start')
      expect(startNode?.kind).toBe('step')
      if (startNode?.kind === 'step') expect(startNode.relations).toHaveLength(2)

      // Blocking error refuses openTree in draft mode too
      ;(node(tree, 'start').relations as Array<{ target: string }>)[0]!.target = 'start'
      await writeFile(path.join(dir, 'draft.json'), treeBytes(tree))
      await expect(openTree(dir, { draft: true })).rejects.toBeInstanceOf(TreeInvalid)
    } finally {
      await rm(work, { recursive: true, force: true })
    }
  })
})
