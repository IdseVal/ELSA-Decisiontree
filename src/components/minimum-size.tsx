import { chrome, chromeLang } from '../chrome.ts'
import type { EditMode } from '../editor/mode.ts'
import { linksOf, type DraftNode, type Node } from '../tree/types.ts'

const FLOOR_HEIGHT = 480
const STEPS_FLOOR_HEIGHT = 560
const EDITOR_STEPS_FLOOR_HEIGHT = 590
const FIVE_FLOOR_HEIGHT = 590
const FIVE_NARROW_FLOOR_HEIGHT = 650
const EDITOR_FIVE_FLOOR_HEIGHT = 690
const EDITOR_FIVE_NARROW_FLOOR_HEIGHT = 1080

export function MinimumSizeNotice({
  node,
  lang,
  edit,
}: {
  node: Node | DraftNode
  lang: string
  edit?: EditMode
}) {
  const ui = chrome(lang)
  const uiLang = chromeLang(lang)
  const buttons = linksOf(node).relations.length + (edit?.slots.structure?.(node).length ?? 0)
  const arrows = edit?.slots.answerMoves !== undefined
  const isEditor = edit?.slots.field !== undefined
  const unbounded = isEditor ? buttons > 6 : buttons > 5
  const five = buttons > 4 && !unbounded
  const [floorClass, floorHeight, narrowHeight] = unbounded
    ? ['minimum-size minimum-size--unbounded', FLOOR_HEIGHT, null]
    : buttons <= 2
      ? ['minimum-size', FLOOR_HEIGHT, null]
      : five && arrows
        ? ['minimum-size minimum-size--editor-five', EDITOR_FIVE_FLOOR_HEIGHT, EDITOR_FIVE_NARROW_FLOOR_HEIGHT]
        : arrows
          ? ['minimum-size minimum-size--editor-steps', EDITOR_STEPS_FLOOR_HEIGHT, null]
          : five
            ? ['minimum-size minimum-size--five', FIVE_FLOOR_HEIGHT, FIVE_NARROW_FLOOR_HEIGHT]
            : ['minimum-size minimum-size--steps', STEPS_FLOOR_HEIGHT, null]

  return (
    <p className={floorClass} lang={uiLang}>
      {ui.minimumSize} <span className="minimum-width">{ui.minimumWidth}</span>{' '}
      <span className="minimum-height">{ui.minimumHeight(floorHeight)}</span>
      {narrowHeight !== null && (
        <span className="minimum-height minimum-height--narrow">{ui.minimumHeight(narrowHeight)}</span>
      )}
    </p>
  )
}
