/**
 * Structure slot decisions (`editMode`, `AnswerMoves`, `SideAdd`, `SideDelete`, `stepButtons`)
 * updated for `elsa-graph/1`: unbounded named `relations`, `step`/`terminal`/`explanation`,
 * `MAX_ASIDES = 32`, `OPTION_TITLE = 120`, and `RELATION_LABEL = 80`.
 */
import type { ReactElement } from 'react'
import { describe, expect, test } from 'vitest'
import { editMode } from '../../src/admin/slots.tsx'
import { RelationChooserSheet } from '../../src/editor/RelationChooserSheet.tsx'
import { DeleteStep, RemoveEnd } from '../../src/editor/StepButtons.tsx'
import { AnswerMoves, refusalText, under } from '../../src/editor/Structure.tsx'
import type { DraftNode, NodeId, Relation } from '../../src/tree/types.ts'
import type { PageAddress } from '../../src/url.ts'

const start: PageAddress = { treeId: 't', trail: [], nodeId: 'start', lang: 'en', defaultLang: 'en' }
const under2: PageAddress = { ...start, trail: ['start', 'n-2'], nodeId: 'n-3' }
const aside: PageAddress = { ...start, trail: ['start'], nodeId: 'a-1' }

function node(id: string, extra: Record<string, unknown> = {}): DraftNode {
  return {
    id: id as NodeId,
    kind: 'explanation',
    title: { en: `Title of ${id}` },
    description: {},
    metadata: { version: '1' },
    sources: [],
    images: [],
    options: [],
    explainers: [],
    ...extra,
  } as DraftNode
}

const structureOf = (shared: string[]) => ({
  addresses: { start, 'n-3': under2, 'a-1': aside },
  root: 'start',
  centre: 'start',
  options: ['a-1'],
  shared,
  titles: { 'a-1': 'An aside' },
})
const mode = editMode(start, ['en', 'nl'], structureOf([]))
const { structure, answerMoves, sideAdd, sideDelete, stepButtons, field } = mode.slots

function children(element: ReactElement | null | undefined): ReactElement[] {
  const held = (element?.props as { children?: ReactElement | ReactElement[] })?.children
  return held === undefined ? [] : Array.isArray(held) ? held : [held]
}

const props = (element: ReactElement | null | undefined): Record<string, unknown> => (element?.props ?? {}) as Record<string, unknown>

describe('the relation row', () => {
  const rel = (target: string, en = 'A step'): Relation => ({
    label: { en, nl: 'Een stap' },
    target: { kind: 'local', nodeId: target as NodeId },
  })
  const row = (extra: Record<string, unknown> = {}, slot = structure!) => slot(node('start', extra)) as ReactElement[]
  const rels = (count: number): [Relation, ...Relation[]] =>
    Array.from({ length: count }, (_, i) => rel(i % 2 === 0 ? 'n-2' : 'a-1', `Step ${i + 1}`)) as [Relation, ...Relation[]]
  const english = {
    addNextStep: 'Add a next step',
    treeEndsHere: 'Tree ends here',
    nextStepWords: 'Words on the button',
    endingText: 'Text of the ending',
    characters: 'characters',
    confirm: 'Confirm',
    cancel: 'Cancel',
  }

  test('a Node without Links gets the one RelationChooserSheet +, alone', () => {
    const [add, ...rest] = row()
    expect(rest).toEqual([])
    expect(add!.type).toBe(RelationChooserSheet)
    expect(add!.key).toBe('add')
  })

  test('relations are unbounded: + remains available past five relations; a terminal gets none', () => {
    for (const count of [1, 2, 5, 10]) {
      expect(row({ kind: 'step', relations: rels(count) }).map((button) => button.type), `${count}`).toEqual([RelationChooserSheet])
    }
    expect(row({ kind: 'terminal', options: [], terminal: { label: { en: 'Look elsewhere' } } })).toEqual([])
  })

  test('the + renders RelationChooserSheet in the page language with New/Existing/External chooser copy and offers treeEndsHere when there are no relations yet', () => {
    const add = row().at(-1)
    expect(add!.type).toBe(RelationChooserSheet)
    expect(props(add)).toMatchObject({
      nodeId: 'start',
      lang: 'en',
      canEnd: true,
      words: {
        ...english,
        relationTargetNew: 'New node',
        relationTargetExisting: 'Existing node',
        relationTargetExternal: 'External tree',
        chooseExternalTree: 'Choose a published tree',
        chooseExternalNode: 'Choose a step in that tree',
        noExternalTrees: 'No other published trees available.',
      },
    })
    const nl = editMode({ ...start, lang: 'nl' }, ['en', 'nl'], structureOf([])).slots.structure!
    const nlAdd = row({}, nl).at(-1)
    expect(nlAdd!.type).toBe(RelationChooserSheet)
    expect(props(nlAdd)).toMatchObject({
      lang: 'nl',
      canEnd: true,
      words: {
        addNextStep: 'Volgende stap toevoegen',
        treeEndsHere: 'Boom eindigt hier',
        nextStepWords: 'Woorden op de knop',
        endingText: 'Tekst van het einde',
        confirm: 'Bevestigen',
        relationTargetNew: 'Nieuwe stap',
        relationTargetExisting: 'Bestaande stap',
        relationTargetExternal: 'Externe boom',
      },
    })
  })

  test('the switch is offered on a step without relations only and not beside existing relations', () => {
    const canEnd = (extra: Record<string, unknown>) => props(row(extra)[0]).canEnd
    expect(canEnd({ options: [{ title: { en: 'An aside' }, target: 'a-1' as NodeId }] })).toBe(true)
    for (const count of [1, 2, 5]) expect(canEnd({ kind: 'step', relations: rels(count) }), `${count}`).toBe(false)
  })

  test('a Node the page does not carry gets nothing', () => {
    expect(structure!(node('elsewhere'))).toEqual([])
    expect(answerMoves!(node('elsewhere', { kind: 'step', relations: [rel('n-2'), rel('a-1')] }), 0)).toBeNull()
  })

  test('each relation label is a plain field in the page language, its placeholder nextStepWords', () => {
    const words = field!(node('start', { kind: 'step', relations: [rel('n-2'), rel('a-1', 'Maybe')] }), 'relations[1].label', 'Maybe', { characters: 80 }) as ReactElement
    expect(props(words)).toMatchObject({
      nodeId: 'start',
      path: 'relations[1].label',
      lang: 'en',
      value: 'Maybe',
      limit: { characters: 80 },
      placeholder: 'Words on the button',
    })
    expect(props(words)).not.toHaveProperty('select')
    expect(field!(node('start'), 'relations[0].target', 'n-2', null)).toBeNull()
  })

  test('every relation of two or more carries move arrows; one alone has none', () => {
    const three = node('start', { kind: 'step', relations: [rel('n-2'), rel('a-1'), rel('n-3')] })
    for (const index of [0, 1, 2]) {
      const moves = answerMoves!(three, index) as ReactElement
      expect(moves.type).toBe(AnswerMoves)
      expect(props(moves)).toEqual({ nodeId: 'start', index, count: 3, words: { moveEarlier: 'Move earlier', moveLater: 'Move later' } })
    }
    expect(answerMoves!(node('start', { kind: 'step', relations: [rel('n-2')] }), 0)).toBeNull()
  })
})

describe('the side-bubble +', () => {
  test('on the centre it creates from the centre and lands under its address', () => {
    const add = sideAdd!(node('start')) as ReactElement
    expect(props(add)).toEqual({ nodeId: 'start', here: '/admin/trees/t/start', word: 'New side bubble', wordLang: undefined })
    expect(props(add).pages).toBeUndefined()
  })

  test('an aside in an Overlay has none', () => {
    expect(sideAdd!(node('a-1'))).toBeNull()
  })

  test('absent at 32 Options, on a Terminal, and on a Node the page does not carry', () => {
    const thirtyTwo = Array.from({ length: 32 }, (_, i) => ({ title: { en: `O${i}` }, target: `o-${i}` as NodeId }))
    expect(sideAdd!(node('start', { options: thirtyTwo }))).toBeNull()
    expect(sideAdd!(node('start', { kind: 'terminal', options: [], terminal: { label: { en: 'Applies' } } }))).toBeNull()
    expect(sideAdd!(node('elsewhere'))).toBeNull()
  })
})

describe('deleteSideBubble in the centre Overlays', () => {
  const centre = node('start', {
    kind: 'step',
    relations: [{ label: { en: 'Yes', nl: 'Ja' }, target: { kind: 'local', nodeId: 'n-2' as NodeId } }],
    options: [{ title: { en: 'An aside' }, target: 'a-1' as NodeId }],
  })

  test('the Overlay of each Option holds it', () => {
    const remove = sideDelete!(centre, 0) as ReactElement
    expect(props(remove)).toMatchObject({ parentId: 'start', asideId: 'a-1', lang: 'en', title: 'An aside', shared: false, centreHref: '/admin/trees/t/start' })
    const words = props(remove).words as { confirmBefore: string; confirmAfter: string; deleteSideBubble: string; confirmUntitled: string }
    expect(`${words.confirmBefore}An aside${words.confirmAfter}`).toBe('Delete the side bubble "An aside"?')
    expect(words.deleteSideBubble).toBe('Delete side bubble')
    expect(words.confirmUntitled).toBe('Delete this side bubble? It has no title yet.')
  })

  test('an aside another Node leads to as well is marked shared', () => {
    const shared = editMode(start, ['en', 'nl'], structureOf(['a-1'])).slots.sideDelete!(centre, 0) as ReactElement
    expect(props(shared)).toMatchObject({ shared: true })
    expect((props(shared).words as { stays: string }).stays).toBe('Another step leads to it too: it stays there.')
  })

  test('none past the list, and none on a Node that is not the centre', () => {
    expect(sideDelete!(centre, 1)).toBeNull()
    expect(sideDelete!(node('a-1', { options: [{ title: { en: 'Deeper' }, target: 'n-2' as NodeId }] }), 0)).toBeNull()
  })
})

describe('the Option button title follows its aside', () => {
  test('the aside title field names the centre Option to it as its follower, held to 120 characters', () => {
    const title = field!(node('a-1'), 'title', 'An aside', { characters: 160 }) as ReactElement
    expect(props(title).follower).toEqual({ nodeId: 'start', path: 'options[0].title', limit: { characters: 120 } })
  })

  test('a Terminal label is a plain field drawn as the badge', () => {
    const words = field!(node('n-3', { kind: 'terminal', options: [], terminal: { label: { en: 'Applies' } } }), 'terminal.label', 'Applies', { characters: 40 }) as ReactElement
    expect(props(words)).toMatchObject({
      nodeId: 'n-3',
      path: 'terminal.label',
      lang: 'en',
      value: 'Applies',
      limit: { characters: 40 },
      className: 'outcome',
      placeholder: 'Text of the ending',
    })
    expect(field!(node('n-3'), 'terminal.outcome', 'refer', null)).toBeNull()
  })
})

describe('the step buttons beside the up arrow', () => {
  const buttons = (drawn: unknown): ReactElement[] => children(drawn as ReactElement).filter((child): child is ReactElement => Boolean(child))

  test('a non-root step has DeleteStep; a terminal also has RemoveEnd', () => {
    const [cross, ...rest] = buttons(stepButtons!(node('n-3')))
    expect(rest).toEqual([])
    expect(cross!.type).toBe(DeleteStep)
    expect(props(cross)).toMatchObject({ nodeId: 'n-3', lang: 'en', title: 'Title of n-3', parentHref: '/admin/trees/t/start/n-2' })

    const [cross2, end] = buttons(stepButtons!(node('n-3', { kind: 'terminal', options: [], terminal: { label: { en: 'Look elsewhere' } } })))
    expect(cross2!.type).toBe(DeleteStep)
    expect(end!.type).toBe(RemoveEnd)
    expect(props(end)).toMatchObject({ nodeId: 'n-3', word: 'Tree does not end here after all' })
  })

  test('the root step has no DeleteStep; RemoveEnd only when it is a terminal', () => {
    expect(stepButtons!(node('start'))).toBeNull()
    expect(
      stepButtons!(
        node('start', {
          kind: 'step',
          relations: [
            { label: { en: 'Yes' }, target: { kind: 'local', nodeId: 'n-2' as NodeId } },
            { label: { en: 'No' }, target: { kind: 'local', nodeId: 'a-1' as NodeId } },
          ],
        }),
      ),
    ).toBeNull()
    const [end, ...rest] = buttons(stepButtons!(node('start', { kind: 'terminal', options: [], terminal: { label: { en: 'Look elsewhere' } } })))
    expect(rest).toEqual([])
    expect(end!.type).toBe(RemoveEnd)
  })
})

describe('the helpers', () => {
  test('under() puts the id after the path and before the query', () => {
    expect(under('/admin/trees/t/start', 'n-1')).toBe('/admin/trees/t/start/n-1')
    expect(under('/admin/trees/t/start?lang=nl', 'n-1')).toBe('/admin/trees/t/start/n-1?lang=nl')
  })

  test('refusalText() says the violations, else the code, else the status', () => {
    expect(refusalText({ status: 422, body: { violations: [{ file: 'n', keyPath: 'options', rule: 'schema', message: 'boolean schema is false', advisory: false }] } })).toBe(
      'schema options: boolean schema is false',
    )
    expect(refusalText({ status: 409, body: { error: 'root' } })).toBe('root')
    expect(refusalText({ status: 500, body: null })).toBe('500')
  })
})
