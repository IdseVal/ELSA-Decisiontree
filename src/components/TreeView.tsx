/**
 * The tree view (docs/specs/application.md section 10): one screen with the current Node as
 * a round Bubble in the centre, the up arrow above its top outline, the Answers as buttons
 * below it and the Options as buttons fanned out beside it. Direction carries meaning: above
 * is where the reader came from, below is where an answer takes them, beside is an aside
 * they read and come back from -- by closing it (10.3, 10.9, core document 10.23).
 *
 * Everything between the chrome bar and the disclaimer is one element, the tree layer, so
 * that the slide of section 11 moves the whole tree with one transform (`Slider`). The
 * placed neighbours of the Node (11.2) are drawn as frames of the same layout, one layer
 * away in the direction of the Branch that leads to them, and carry no image URL at all
 * (11.4). The asides -- the Option targets -- are not placed: each is carried closed in the
 * Overlay its button opens (10.9). The Carousel's band (section 12) is present on every
 * Node, so the Bubble sits in the same place.
 *
 * Below the guaranteed viewport the layout gives things up in the order of 10.5, and each
 * thing it gives up stays reachable behind one control that opens a Sheet. The full group
 * and its collapsed control are both in the markup; the stylesheet shows one or the other,
 * which is what keeps the page correct without JavaScript (section 14).
 *
 * The view takes what `loadPage` read -- the address, the centre with its chain, the
 * neighbourhood -- and the Tree's index, and returns markup; it never touches the file
 * system, the environment or the request, and it never decides which Nodes are neighbours
 * (section 6).
 *
 * **[#138]** With `edit` (34.1) it draws a draft: every address through `edit.links`, an
 * Option's title through the `field` slot, and the structure slots of 34.2 where their
 * controls belong -- `structure` in the Answer row, `sideAdd` in the fan's next free slot, and
 * **[#177]** `sideDelete` at the bottom of each of the fan's Overlays. **[#178]** No Answer or
 * Option button carries a `linkMenu` any more (30.6, amended). The Node type
 * follows the Tree read (`Readable`): a `Node` on the public page, a `DraftNode` in the
 * editor, whose Links are read through `linksOf` either way (34.6). Absent, not one
 * attribute differs.
 */
import { ArrowSquareOut } from '@phosphor-icons/react/dist/ssr/ArrowSquareOut'
import { LinkBreak } from '@phosphor-icons/react/dist/ssr/LinkBreak'
import type { CSSProperties, ReactNode } from 'react'
import { chrome, chromeLang, shown, type Chrome } from '../chrome.ts'
import type { EditMode } from '../editor/mode.ts'
import type { Across, Aside, NodePage, Placed } from '../neighbourhood.ts'
import type { Readable } from '../tree/loader.ts'
import { linksOf, type BubbleShapeConfig, type CrossTreeResolution, type DraftNode, type Node } from '../tree/types.ts'
import { PUBLIC_LINKS, startPageHref, trailEntriesOf, type Links, type PageAddress } from '../url.ts'
import { Branch } from './Branch.tsx'
import { Bubble, Interior, marked, sheetWords } from './Bubble.tsx'
import { Carousel } from './Carousel.tsx'
import { externalThemeVars } from './cross-tree.ts'
import { RelationTray, type RelationTrayItem } from './RelationTray.tsx'
import { Sheet } from './Sheet.tsx'
import { Slider } from './Slider.tsx'

export interface CrossTreeBackTarget {
  href: string
  title: string
}

/** The Node type a view draws: the public page's, or a draft's. */
type AnyNode = Node | DraftNode

const OPTION_TITLE = { characters: 120 }

const RELATION_LABEL = { characters: 80 }

/**
 * The heights the notice names (10.4, **[#221]** 41.4): the floor's 480, and the floor of a step
 * of three or four next steps below 600 pixels wide -- **[#222]** in the editor, of a row of three
 * or four buttons, whose next steps carry their move arrows (41.7 item 8, measured in
 * `docs/research/issue-222-editor-notice-height.md`). **[#232]** And on the public page and in the
 * preview, the two boxes of a step of five next steps: 590 below 640 pixels wide, 650 below 360
 * (42.4, measured in `docs/research/issue-231-five-next-steps.md`). **[#233]** And in the editor,
 * the two boxes of a row of five buttons -- five next steps, or four and the `+`: 690 below 770
 * pixels wide, 1080 below 390 (42.4). The stylesheet's media queries hold the same numbers, which
 * is where they take effect.
 */
const FLOOR_HEIGHT = 480
const STEPS_FLOOR_HEIGHT = 560
const EDITOR_STEPS_FLOOR_HEIGHT = 590
const FIVE_FLOOR_HEIGHT = 590
const FIVE_NARROW_FLOOR_HEIGHT = 650
const EDITOR_FIVE_FLOOR_HEIGHT = 690
const EDITOR_FIVE_NARROW_FLOOR_HEIGHT = 1080

/** What every part of the view needs: the page's address, its chrome, and the title index. */
interface View {
  address: PageAddress
  ui: Chrome
  /** Set when the chrome speaks another language than the content. */
  uiLang: string | undefined
  /** A Node's title in the content language, from the index: never a second Node read. */
  titleOf: (id: string) => string
  root: string
  /**
   * Prepended to every `id` the frame writes. A neighbour frame is mounted beside the centre
   * during a slide, and two elements must not share an id even for that half second.
   */
  idPrefix: string
  /** False in a neighbour frame, which names no image file at all (11.4). */
  pictures: boolean
  /**
   * Whether a Branch of a kind that slides, to `href`, has a placement to slide to (11.1,
   * 11.2). A target the neighbourhood dropped or deduplicated is an ordinary link; so is every
   * Branch of a neighbour frame, which is inert and never clicked.
   */
  placed: (href: string) => boolean
  /**
   * The asides of the centre, for their Overlays (10.9), and the one the URL opened. Empty in
   * a neighbour frame, which draws the Option buttons and none of their interiors (11.3).
   */
  asides: Aside<AnyNode>[]
  open: Aside<AnyNode> | null
  /** The addresses and the pictures (34.3): the public functions, or the editor's. */
  links: Links
  bubbleShape: BubbleShapeConfig | undefined
  externalTargets: Readonly<Record<string, CrossTreeResolution>> | undefined
  backTarget: CrossTreeBackTarget | null
  startAgainTarget: { href: string; title: string } | null
  /** Edit mode (34.1); absent on every public page. */
  edit: EditMode | undefined
}

export function TreeView<N extends AnyNode>({
  page,
  tree,
  edit,
  externalTargets,
  backTarget = null,
}: {
  page: NodePage<N>
  tree: Readable<N>
  edit?: EditMode
  externalTargets?: Readonly<Record<string, CrossTreeResolution>>
  backTarget?: CrossTreeBackTarget | null
}) {
  const { address, centre, neighbours } = page
  const lang = address.lang
  const links = edit?.links ?? PUBLIC_LINKS
  const hrefs = new Set(neighbours.placed.map((placed) => placed.href))
  const open = centre.chain[centre.chain.length - 1] ?? null
  const startPage = !edit ? tree.manifest.startPage : undefined
  const startAgainTarget = startPage
    ? {
        href: startPageHref(tree, lang),
        title:
          shown(startPage.title, lang, 'startPage.title', false).value ||
          shown(tree.manifest.title, lang, 'tree.title', false).value ||
          tree.id,
      }
    : null
  const viewAt = (at: PageAddress, idPrefix: string, isCentre: boolean): View => ({
    address: at,
    ui: chrome(lang),
    uiLang: chromeLang(lang),
    titleOf: (id) => shown(tree.getTitle(id) ?? {}, lang, `${id}.title`, edit !== undefined).value,
    root: tree.manifest.root,
    idPrefix,
    pictures: isCentre,
    placed: (href) => isCentre && hrefs.has(href),
    asides: isCentre ? neighbours.asides : [],
    open: isCentre ? open : null,
    links,
    bubbleShape: tree.manifest.theme?.bubbleShape,
    externalTargets,
    backTarget: isCentre ? backTarget : null,
    startAgainTarget,
    edit: isCentre || !edit ? edit : { ...edit, slots: {} },
  })
  const view = viewAt(centre.address, '', true)
  const buttons = buttonsOf(centre.node, edit)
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
  // The page's own URL, aside chain included: what a slide arrives at, and what a history step leaves.
  const here = links.node(address)

  return (
    <>
      <Slider
        // One mount per page, so each page runs its own half of a slide (`Slider`).
        key={here}
        href={here}
        neighbours={neighbours.placed.map((placed, index) => ({
          href: placed.href,
          ...position(placed),
          frame: <Frame node={placed.node} view={viewAt(placed.address, `n${index}-`, false)} />,
        }))}
      >
        <Frame node={centre.node} view={view} />
      </Slider>
      {/* Shown instead of the tree view at and below the floor of 10.4; the stylesheet decides,
          and shows the sentence for the dimension that is short, so a 1280 x 480 window is
          told to grow taller and not that it needs 320 by 480. **[#221]** A step of three or
          four next steps has the higher floor of 41.4 below its width, and names its height;
          **[#222]** in the editor, a row of three or four buttons, its own counted (41.7 item 8).
          **[#232]** A step of five has two boxes, so it names the height each needs: below 360
          pixels wide the second (42.4); **[#233]** in the editor, below 390. */}
      <p className={floorClass} lang={view.uiLang}>
        {view.ui.minimumSize} <span className="minimum-width">{view.ui.minimumWidth}</span>{' '}
        <span className="minimum-height">{view.ui.minimumHeight(floorHeight)}</span>
        {narrowHeight !== null && <span className="minimum-height minimum-height--narrow">{view.ui.minimumHeight(narrowHeight)}</span>}
      </p>
    </>
  )
}

/**
 * One Node laid out as the tree view draws it: the Bubble with the up arrow on it, the
 * Options with their Overlays, the Answers and the Carousel's band. The centre of the page is
 * one; so is each neighbour, which is why a Bubble arriving in a slide already carries its own
 * Branch labels (11.3).
 */
function Frame({ node, view }: { node: AnyNode; view: View }) {
  const lang = view.address.lang
  return (
    <>
      <Bubble
        node={node}
        treeId={view.address.treeId}
        lang={lang}
        ui={view.ui}
        uiLang={view.uiLang}
        idPrefix={view.idPrefix}
        pictures={view.pictures}
        up={<UpArrow view={view} />}
        bubbleShape={view.bubbleShape}
        edit={view.edit}
      />
      {(node.options.length > 0 || view.open || view.edit?.slots.sideAdd) && <Options node={node} view={view} />}
      <Answers node={node} view={view} />
      {/* The Carousel's band (section 12), on every Node, empty where there is no picture, so the
          Bubble never moves. A neighbour's is empty too: its pictures arrive with its own page (11.4). */}
      {view.pictures ? (
        <Carousel node={node} treeId={view.address.treeId} lang={lang} ui={view.ui} uiLang={view.uiLang} edit={view.edit} />
      ) : (
        <div className="carousel" />
      )}
    </>
  )
}

/**
 * Where a neighbour's frame is drawn, in widths and heights of the layer, from the Node on
 * screen (11.1): **[#221]** the place `neighbourhood` gave it (41.5) -- a next step below and
 * towards its own button, theirs a layer further, the parent above where the step down from
 * it started -- so the layer holds no geometry of its own. **[#232]** Across, one place for
 * each arrangement of the row, which the slide chooses between (42.5).
 */
function position({ x, y }: Placed<AnyNode>): { x: Across; y: number } {
  return { x, y }
}

/**
 * The way back (10.2): one round button above the Bubble's top outline, a link to the Trail
 * entry directly above at the address that discards everything after it (core document
 * 10.17), named for a reader who cannot see the arrow by the title it leads to. The Trail
 * itself is not drawn; it stays in the URL. Where there is nothing above -- the root Node,
 * or a Node opened by its own URL -- nothing is drawn, and the band stays empty.
 */
function UpArrow({ view }: { view: View }) {
  const { address, ui, uiLang, titleOf, idPrefix, placed, links, backTarget } = view
  const parent = address.trail.length - 1
  if (parent < 0 && !backTarget) return null
  const href = parent >= 0 ? links.trail(address, parent) : backTarget!.href
  const parentTitle = parent >= 0 ? titleOf(address.trail[parent]!) : backTarget!.title
  const canSlide = parent >= 0 && placed(href)

  return (
    <a
      className="up-arrow"
      href={href}
      rel="prev"
      aria-labelledby={`${idPrefix}up-label`}
      data-slide={canSlide ? '' : undefined}
    >
      <span hidden id={`${idPrefix}up-label`} lang={uiLang}>
        {ui.up(parentTitle)}
      </span>
      <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">
        <path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" />
      </svg>
    </a>
  )
}

/**
 * The Options of the centre and the Overlay its URL opened (10.3, 10.9). A centre without
 * Options draws no fan and no collapsed control, only the one Overlay a URL may name that is
 * not an aside of the centre -- a second-level explanation Node, or one after a Terminal
 * (10.9) -- rendered open, with no button of its own: the way back to the first is the
 * browser's back or the first Option's button.
 *
 * With Options, the buttons are fanned out beside the Bubble, each the control of the Overlay
 * that holds its target: the first Option on the right, the second on the left, alternating,
 * each side top to bottom in Option order. Each button carries its row `--i` of the `--m` on
 * its side, from which the stylesheet places it on the Bubble's curve
 * (ADR-78-fan-out-and-option-picture). The same list as a Sheet of plain links to the
 * explanation Nodes' addresses is what the fan collapses to (10.5, step 4).
 *
 * **[#138]** In edit mode the `sideAdd` slot takes the fan's next free slot, as one more
 * entry after the last Option; **[#177]** the `sideDelete` slot closes each Option's Overlay.
 */
function Options({ node, view }: { node: AnyNode; view: View }) {
  const { address, ui, uiLang, idPrefix, asides, open, links, edit } = view
  const lang = address.lang
  const draft = edit !== undefined
  // **[#279]** On a public page an Option without a title in any language is not drawn: a button with no words (19.4).
  const options = node.options
    .map((option, index) => ({ option, index, title: shown(option.title, lang, `${node.id}.options[${index}].title`, draft) }))
    .filter(({ title }) => draft || title.value !== '')
  const count = options.length
  const sideAdd = edit?.slots.sideAdd?.(node) ?? null
  // The add slot is one more button of the fan (28.1's sketch), so the rows count it.
  const drawn = count + (sideAdd ? 1 : 0)
  const rows = (side: 'right' | 'left') => (side === 'right' ? Math.ceil(drawn / 2) : Math.floor(drawn / 2))
  const sideOf = (index: number) => (index % 2 === 0 ? 'right' : 'left')
  const extra = open && !asides.some((aside) => aside.href === open.href) ? open : null

  return (
    <>
      <span hidden id={`${idPrefix}options-label`} lang={uiLang}>
        {ui.options}
      </span>
      {/* The count is what the stylesheet collapses the fan on (10.5, step 4). */}
      {drawn > 0 && (
        <ul className="options" aria-labelledby={`${idPrefix}options-label`} data-count={count}>
          {options.map(({ option, index, title: said }, at) => {
            const side = sideOf(at)
            // A neighbour frame carries no asides (11.3): its buttons are drawn empty and closed.
            const target = asides.find((aside) => aside.node.id === option.target) ?? null
            const title = edit?.slots.field?.(node, `options[${index}].title`, option.title[lang] ?? '', OPTION_TITLE) ?? marked(said)
            return (
              <li
                key={option.target}
                data-side={side}
                style={{ '--i': Math.floor(at / 2), '--m': rows(side) } as CSSProperties}
              >
                <Overlay
                  title={title}
                  picture={optionPicture(target, view.address.treeId, lang, links, draft)}
                  aside={target}
                  open={target !== null && open?.href === target.href}
                  view={view}
                  idPrefix={`${idPrefix}a${index}-`}
                  remove={edit?.slots.sideDelete?.(node, index)}
                />
              </li>
            )
          })}
          {sideAdd && (
            <li className="options-add" data-side={sideOf(count)} style={{ '--i': Math.floor(count / 2), '--m': rows(sideOf(count)) } as CSSProperties}>
              {sideAdd}
            </li>
          )}
        </ul>
      )}
      {extra && (
        <div className="options-extra">
          <Overlay
            title={marked(shown(extra.node.title, lang, `${extra.node.id}.title`, draft))}
            picture={null}
            aside={extra}
            open
            unbuttoned
            view={view}
            idPrefix={`${idPrefix}ax-`}
          />
        </div>
      )}
      {count > 0 && (
        <div className="options-collapsed">
          <Sheet
            className="options-sheet"
            summary={<span lang={uiLang}>{`${ui.options} (${count})`}</span>}
            items={options.map(({ option, title }) => ({ href: links.follow(address, option.target), label: title.value, lang: title.lang }))}
            words={sheetWords(ui)}
            uiLang={uiLang}
            idPrefix={idPrefix}
          />
        </div>
      )}
    </>
  )
}

/**
 * The picture on an Option button (10.3): the target's main image, the file its Overlay
 * shows. An Option has no Images of its own (tree-format.md 5.4).
 */
function optionPicture(target: Aside<AnyNode> | null, treeId: string, lang: string, links: Links, draft: boolean): { src: string; alt: string; lang: string | undefined } | null {
  const image = target?.node.images[0]
  if (!target || !image) return null
  const description = shown(image.description, lang, `${target.node.id}.images[${image.file}].description`, draft)
  return { src: links.image(treeId, image.file), alt: description.value, lang: description.lang }
}

/**
 * One Option's Overlay (10.9): a Sheet whose control is the Option button -- the target's
 * main image as a round picture filling the button's inner end, or the empty slot, and the
 * target's title -- and whose one page is the target's Interior, its heading a link to the
 * target's own address, with the target's own Options under it as plain links to the deeper
 * addresses. In a neighbour frame the button stands with an empty slot and no page behind it
 * (11.3, 11.4). **[#177]** In edit mode `remove`, the `sideDelete` slot's control, stands
 * last, under them.
 */
function Overlay({
  title,
  picture,
  aside,
  open,
  unbuttoned = false,
  view,
  idPrefix,
  remove,
}: {
  /** The target's title; in edit mode the Option's title as a field (28.1). */
  title: ReactNode
  /** The picture on the button, as tall as it (#175); null for the empty slot, and in a neighbour frame. */
  picture: { src: string; alt: string; lang: string | undefined } | null
  /** The target as the page carries it; null in a neighbour frame. */
  aside: Aside<AnyNode> | null
  open: boolean
  /** The URL-named Overlay with no Option button of its own. */
  unbuttoned?: boolean
  view: View
  idPrefix: string
  /** **[#177]** Edit mode's `deleteSideBubble`, at the bottom of the page (30.7); absent elsewhere. */
  remove?: ReactNode
}) {
  const { ui, uiLang, links, edit } = view
  const lang = view.address.lang

  return (
    <Sheet
      className={`overlay${unbuttoned ? ' overlay--unbuttoned' : ''}`}
      summary={
        <>
          {/* `option-image` is the name the first Tree's walk (tests/first-tree/walk.spec.ts) finds an Option's picture by. */}
          {picture ? (
            <img className="option-image" src={picture.src} alt={picture.alt} lang={picture.lang} width={100} height={100} loading="lazy" />
          ) : (
            <span className="option-image option-image--empty" />
          )}
          <span className="option-title">{title}</span>
        </>
      }
      // One page, the Interior and the target's own Options: no strip of the target's other
      // Images, which 10.9's pre-rendering bullet names and its panel has no room for (#100).
      pages={
        aside
          ? [
              <div key={aside.href} className="overlay-interior" lang={lang} data-node={aside.node.id}>
                <Interior node={aside.node} treeId={view.address.treeId} lang={lang} ui={ui} uiLang={uiLang} idPrefix={idPrefix} href={aside.href} edit={edit} />
                {aside.node.options.length > 0 && (
                  <>
                    <span hidden id={`${idPrefix}options-label`} lang={uiLang}>
                      {ui.options}
                    </span>
                    {/* A second-level Option is a plain link to the deeper address, which renders this page with that Overlay open (10.9). */}
                    <ul className="overlay-options" aria-labelledby={`${idPrefix}options-label`}>
                      {aside.node.options.map((option, index) => {
                        const said = shown(option.title, lang, `${aside.node.id}.options[${index}].title`, edit !== undefined)
                        // **[#279]** As in the fan: no title in any language, no link (19.4).
                        return (
                          (edit !== undefined || said.value !== '') && (
                            <li key={option.target}>
                              <a href={links.follow(aside.address, option.target)} lang={said.lang}>
                                {said.value}
                              </a>
                            </li>
                          )
                        )
                      })}
                    </ul>
                  </>
                )}
                {remove}
              </div>,
            ]
          : []
      }
      open={open}
      cross
      words={sheetWords(ui)}
      uiLang={uiLang}
      idPrefix={idPrefix}
    />
  )
}

/**
 * **[#222]** How many buttons the Answer row of `node` draws: its next steps, and in the editor
 * the buttons the `structure` slot offers beside them, which the row counts as buttons (41.7
 * item 8). `startAgain` is not counted: it stands alone, or hidden behind **[#233]** the editor's `+`.
 */
function buttonsOf(node: AnyNode, edit: EditMode | undefined): number {
  return linksOf(node).relations.length + (edit?.slots.structure?.(node).length ?? 0)
}

function Answers({ node, view }: { node: AnyNode; view: View }) {
  const { address, ui, uiLang, titleOf, root, idPrefix, placed, links, externalTargets, startAgainTarget, edit } = view
  const { relations } = linksOf(node)
  const lang = address.lang
  const offered = edit?.slots.structure?.(node) ?? []
  const draft = edit !== undefined
  const steps = relations
    .map((relation, index) => ({ relation, index, label: shown(relation.label, lang, `${node.id}.relations[${index}].label`, draft) }))
    .filter(({ label }) => draft || label.value !== '')
  const isStep = node.kind === 'step' && (draft || steps.length > 0)
  const counted = isStep || offered.length > 0
  const named = (word: string, targetTitle: string): string => (draft || targetTitle !== '' ? `${word}: ${targetTitle}` : word)
  const titled = draft || shown(node.title, lang, `${node.id}.title`).value !== ''
  const labelledBy = titled ? `${idPrefix}node-title` : undefined

  if (isStep && !edit?.slots.field && offered.length === 0) {
    const unbounded = steps.length > 5
    const items: RelationTrayItem[] = steps.map(({ relation, index, label }) => {
      if (relation.target.kind === 'local') {
        const href = links.follow(address, relation.target.nodeId)
        const targetTitle = titleOf(relation.target.nodeId)
        return {
          kind: 'local',
          key: String(index),
          href,
          slides: placed(href),
          label: label.value,
          labelLang: label.lang,
          name: named(label.value, targetTitle),
        }
      }

      const targetKey = `${relation.target.treeId}:${relation.target.nodeId}`
      const resolution = externalTargets?.[targetKey]
      if (resolution?.status === 'available') {
        const targetTreeShown = shown(resolution.treeTitle, lang, `${relation.target.treeId}.title`, draft)
        const targetTreeTitle = targetTreeShown.value || relation.target.treeId
        const targetNodeTitle = shown(resolution.nodeTitle, lang, `${targetKey}.title`, draft).value
        const hint = ui.crossTreeRelationHint(targetTreeTitle)
        const name = targetNodeTitle ? `${label.value}: ${targetNodeTitle} (${hint})` : `${label.value} (${hint})`
        return {
          kind: 'external-available',
          key: String(index),
          targetKey,
          treeId: relation.target.treeId,
          nodeId: relation.target.nodeId,
          label: label.value,
          labelLang: label.lang,
          targetTreeTitle,
          targetTreeTitleLang: targetTreeShown.lang,
          targetLanguages: resolution.languages,
          targetDefaultLang: resolution.defaultLanguage,
          themeColours: resolution.themeColours,
          hint,
          name,
        }
      }

      return {
        kind: 'external-unavailable',
        key: String(index),
        targetKey,
        label: label.value,
        labelLang: label.lang,
        name: `${label.value} — ${ui.crossTreeUnavailable}`,
      }
    })

    return (
      <RelationTray
        items={items}
        className={unbounded ? `answers answers--unbounded answers--${steps.length}` : `answers answers--${steps.length}`}
        labelledBy={labelledBy}
        unbounded={unbounded}
        currentLang={lang}
        nextTrail={trailEntriesOf(address)}
        words={{
          unavailableLabel: ui.crossTreeUnavailable,
        }}
        uiLang={uiLang}
      />
    )
  }

  const startAgainHref = startAgainTarget?.href ?? links.node({ ...address, trail: [], crossTrail: undefined, nodeId: root })
  const startAgainTitle = startAgainTarget?.title ?? titleOf(root)
  const editorUnbounded = edit?.slots.field !== undefined && steps.length + offered.length > 6
  const trayClass = counted
    ? editorUnbounded
      ? `answers answers--unbounded answers--${steps.length + offered.length}`
      : `answers answers--${steps.length + offered.length}`
    : 'answers'

  return (
    <div
      className={trayClass}
      role="group"
      aria-labelledby={labelledBy}
      data-unbounded-relations={editorUnbounded ? 'true' : undefined}
    >
      {isStep ? (
        steps.map(({ relation, index, label }) => {
          const words = edit?.slots.field?.(node, `relations[${index}].label`, relation.label[lang] ?? '', RELATION_LABEL) ?? marked(label)
          if (relation.target.kind === 'external' && edit?.slots.field) {
            const targetKey = `${relation.target.treeId}:${relation.target.nodeId}`
            const resolution = externalTargets?.[targetKey]
            const available = resolution?.status === 'available'
            const targetTreeTitle = available
              ? shown(resolution.treeTitle, lang, `${relation.target.treeId}.title`, false).value || relation.target.treeId
              : relation.target.treeId
            const targetNodeTitle = available
              ? shown(resolution.nodeTitle, lang, `${targetKey}.title`, false).value || relation.target.nodeId
              : relation.target.nodeId
            const badgeText = available ? `${targetTreeTitle} › ${targetNodeTitle}` : `${ui.crossTreeUnavailable} (${targetKey})`
            const hint = available ? ui.crossTreeRelationHint(`${targetTreeTitle}: ${targetNodeTitle}`) : ui.crossTreeUnavailable
            return (
              <div
                key={index}
                style={available ? externalThemeVars(resolution.themeColours) : undefined}
                className="branch answer answer--next answer--external-editor"
                data-external-target={targetKey}
                data-external-theme={available ? '' : undefined}
                data-external-unavailable={!available ? '' : undefined}
                title={hint}
              >
                <span className="branch-label">
                  <span className="branch-title">{words}</span>
                  <span className="external-editor-target" lang={uiLang} data-clamp="">
                    {available ? (
                      <ArrowSquareOut size={12} weight="light" aria-hidden="true" />
                    ) : (
                      <LinkBreak size={12} weight="light" aria-hidden="true" />
                    )}
                    <span>{badgeText}</span>
                  </span>
                </span>
                {edit.slots.answerMoves?.(node, index)}
                {edit.slots.relationUnlink?.(node, index)}
              </div>
            )
          }
          const isLocal = relation.target.kind === 'local'
          const href = isLocal ? links.follow(address, relation.target.nodeId) : `/${relation.target.treeId}/${relation.target.nodeId}`
          const targetTitle = isLocal ? titleOf(relation.target.nodeId) : ''
          return (
            <Branch key={index} className="answer answer--next" href={href} slides={isLocal && placed(href)} title={words} name={named(label.value, targetTitle)}>
              {edit?.slots.answerMoves?.(node, index)}
            </Branch>
          )
        })
      ) : (
        <Branch
          className="answer answer--start-again"
          href={startAgainHref}
          word={ui.startAgain}
          wordLang={uiLang}
          title={startAgainTitle}
          name={named(ui.startAgain, startAgainTitle)}
        />
      )}
      {offered}
    </div>
  )
}
