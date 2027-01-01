/**
 * Renders one Node inside a `<BubbleShape />` shell and exports `<Interior />` so both primary
 * Bubbles and Side-Bubble Overlays share the V2.1 three-zone flex interior
 * (`ADR-281-scroll-limits-and-bubble-interior.md`, `docs/specs/application.md` Section 7.1):
 * compact top band (main image + title), expanded scrollable middle description box, and
 * bottom-pinned Sources.
 */
import type { ReactNode } from 'react'
import { shown, type Chrome, type ChromeString, type Shown } from '../chrome.ts'
import type { EditMode } from '../editor/mode.ts'
import { richTextToHtml } from '../markdown.ts'
import { linksOf, type BubbleShapeConfig, type DraftNode, type Node, type NodeContent, type Source } from '../tree/types.ts'
import { PUBLIC_LINKS } from '../url.ts'
import { BubbleShape } from './BubbleShape.tsx'
import { Explainer } from './Explainer.tsx'
import { Sheet, type SheetWords } from './Sheet.tsx'

/** The maximum lengths of tree-format.md 5.7 the Interior's fields are counted against (28.1); **[#265]** the description's since elsa-tree/8 (43.9). */
const LIMIT = {
  title: { characters: 160 },
  description: { characters: 10_000 },
  sourceLabel: { characters: 160 },
  imageDescription: { characters: 300 },
  credit: { characters: 300 },
  terminalLabel: { characters: 40 },
} as const

/**
 * **[#279]** A text as `shown()` read it, for element content: itself, or inside a `span` that
 * carries its language where that is not the page's (19.4).
 */
export function marked(text: Shown): ReactNode {
  return text.lang === undefined ? text.value : <span lang={text.lang}>{text.value}</span>
}

/** The most Sources a Node may hold (5.7): `+ addSource` is absent at that many. */
const MAX_SOURCES = 25

export function Bubble({
  node,
  treeId,
  lang,
  ui,
  uiLang,
  idPrefix = '',
  pictures = true,
  up,
  bubbleShape,
  edit,
}: {
  node: Node | DraftNode
  /** The Tree the Node is of: its pictures are under its id (application.md 18.1). */
  treeId: string
  lang: string
  ui: Chrome
  /** Set when the chrome speaks another language than the content. */
  uiLang: string | undefined
  /** Prepended to every `id` the Bubble writes, for a copy of it in a neighbour frame. */
  idPrefix?: string
  /** False in a neighbour frame, which names no image file at all (11.4). */
  pictures?: boolean
  /**
   * The up arrow (10.2), drawn above the top outline. It is placed from the Bubble's own box
   * because the Bubble is centred in its row: a Bubble shorter than the row would leave an
   * arrow placed from the row floating above it.
   */
  up: ReactNode
  bubbleShape?: BubbleShapeConfig
  /** Edit mode (34.1); absent on every public page. */
  edit?: EditMode
}) {
  const links = linksOf(node)
  // **[#279]** An ending without words in any language draws no badge (19.4).
  const ending = links.terminal === undefined ? null : shown(links.terminal, lang, `${node.id}.terminal.label`, edit !== undefined)
  const rim = (
    <>
      {up}
      {edit?.slots.stepButtons?.(node)}
      {links.terminal !== undefined &&
        (edit?.slots.field?.(node, 'terminal.label', links.terminal[lang] ?? '', LIMIT.terminalLabel) ??
          (ending!.value !== '' && (
            <p className="outcome" lang={ending!.lang}>
              {ending!.value}
            </p>
          )))}
    </>
  )
  return (
    <BubbleShape shape={bubbleShape} className={`bubble bubble--${node.kind}`} lang={lang} data-node={node.id} rim={rim}>
      <Interior node={node} treeId={treeId} lang={lang} ui={ui} uiLang={uiLang} idPrefix={idPrefix} pictures={pictures} edit={edit} />
    </BubbleShape>
  )
}

/**
 * The chrome key that labels a kind of Source. `legal` has none: ADR-78-sources-heading
 * dropped it (decision 2) while the heading said "legal", and ADR-173-sources-heading, which
 * made the heading plain "Sources", left that for the owner to decide separately. The
 * editor's select takes it too, and names `legal` itself.
 */
export const SOURCE_LABEL: Partial<Record<Source['kind'], ChromeString>> = {
  'case-law': 'sourceCaseLaw',
  literature: 'sourceLiterature',
}

/** The chrome words a Sheet says, taken from the chrome of the page. */
export function sheetWords(ui: Chrome): SheetWords {
  return { close: ui.close, previous: ui.previous, next: ui.next, opensInNewTab: ui.opensInNewTab }
}

export function Interior({
  node,
  treeId,
  lang,
  ui,
  uiLang,
  idPrefix = '',
  pictures = true,
  href,
  edit,
}: {
  node: NodeContent
  treeId: string
  lang: string
  ui: Chrome
  uiLang: string | undefined
  idPrefix?: string
  pictures?: boolean
  href?: string
  edit?: EditMode
}) {
  const field = edit?.slots.field
  const draft = edit !== undefined
  const heading = field ? null : shown(node.title, lang, `${node.id}.title`, draft)
  const body = field ? null : shown(node.description, lang, `${node.id}.description`, draft)
  const title = field?.(node, 'title', node.title[lang] ?? '', LIMIT.title) ?? heading!.value
  const titled = draft || heading!.value !== ''
  const hasMainImage = node.images.length > 0 || edit?.slots.imageSlot !== undefined
  const explainer = (
    <Explainer
      html={richTextToHtml(body ? body.value : (node.description[lang] ?? ''), {
        explainers: node.explainers,
        lang,
        idPrefix,
        served: !draft,
      })}
      lang={body?.lang}
      termEvent={edit?.slots.onTermClick}
      labelledBy={field || !titled ? undefined : `${idPrefix}node-title`}
    />
  )
  const descriptionContent =
    field?.(node, 'description', node.description[lang] ?? '', LIMIT.description, explainer) ??
    ((draft || body!.value !== '') && explainer)

  return (
    <>
      {(hasMainImage || titled) && (
        <div className="bubble-zone bubble-zone--top" data-bubble-zone="top">
          <MainImage
            node={node}
            treeId={treeId}
            lang={lang}
            ui={ui}
            uiLang={uiLang}
            idPrefix={idPrefix}
            pictures={pictures}
            enlarges={href === undefined}
            edit={edit}
          />

          {!titled ? null : href === undefined ? (
            <h1 id={`${idPrefix}node-title`} lang={heading?.lang}>
              {title}
            </h1>
          ) : (
            <h2 id={`${idPrefix}node-title`} lang={heading?.lang}>
              <a href={href}>{title}</a>
            </h2>
          )}
        </div>
      )}

      <div className="bubble-zone bubble-zone--middle nowheel nodrag" data-bubble-zone="middle">
        {descriptionContent}
      </div>

      {(node.sources.length > 0 || edit?.slots.operation !== undefined) && (
        <Sources
          node={node}
          lang={lang}
          ui={ui}
          uiLang={uiLang}
          idPrefix={idPrefix}
          collapsible={href === undefined}
          edit={edit}
        />
      )}
    </>
  )
}

/**
 * The main image above the title (10.3): a link to its file, named by `enlarge` and its
 * description and described by its credit, which the enlarged view shows whole (12.3). Public
 * Nodes without Images omit the image slot entirely (ADR-281); a neighbour frame for a Node
 * with Images renders a withheld decorative slot with no image URL. In an Overlay the link
 * stays a plain link to the file: the enlarged view is the centre Node's, and one Sheet is
 * open at a time (10.9). **[#138]** In edit mode a Node without Images renders the `imageSlot`
 * slot.
 */
function MainImage({
  node,
  treeId,
  lang,
  ui,
  uiLang,
  idPrefix,
  pictures,
  enlarges,
  edit,
}: {
  node: NodeContent
  treeId: string
  lang: string
  ui: Chrome
  uiLang: string | undefined
  idPrefix: string
  pictures: boolean
  /** Whether a click opens the enlarged view (12.3): in the Bubble, not in an Overlay. */
  enlarges: boolean
  edit: EditMode | undefined
}) {
  const image = node.images[0]
  if (!image) return edit?.slots.imageSlot?.(node) ?? null
  if (!pictures) return <span className="main-image main-image--withheld" aria-hidden="true" />

  const href = (edit?.links ?? PUBLIC_LINKS).image(treeId, image.file)
  // **[#279]** A picture without a description in any language has an empty `alt`, never an invented one (19.4).
  const description = shown(image.description, lang, `${node.id}.images[${image.file}].description`, edit !== undefined)
  return (
    <>
      {/* Hidden, not clipped: read as a name and a description all the same, and never wider than themselves (10.6). */}
      <span hidden id={`${idPrefix}main-image-enlarge`} lang={uiLang}>
        {ui.enlarge}
      </span>
      <span hidden id={`${idPrefix}main-image-credit`}>
        {image.credit}
      </span>
      {/* `data-enlarge` is the page of the enlarged view it opens: the main image is the first. */}
      <a
        className="main-image"
        href={href}
        data-enlarge={enlarges ? '0' : undefined}
        aria-labelledby={`${idPrefix}main-image-enlarge ${idPrefix}main-image-picture`}
        aria-describedby={`${idPrefix}main-image-credit`}
      >
        <img
          id={`${idPrefix}main-image-picture`}
          src={href}
          alt={description.value}
          lang={description.lang}
          width={90}
          height={60}
        />
      </a>
    </>
  )
}

/**
 * The Node's Sources under the heading `sources`, each opening in a new tab and prefixed by
 * its kind where the kind is not `legal`: inside the bottom-pinned zone's scrollable list,
 * and, where `collapsible`, as the Sheet the block collapses to, titled by the same key.
 *
 * **[#138]** In edit mode each line is its label as a field beside the `...` control that
 * opens the Source's Sheet -- its kind, its URL and `removeSource` -- and `+ addSource`
 * stays pinned below the scrollable list while there is room (28.1). The collapsed Sheet
 * holds the same editable lines, so a collapsed block is edited in its Sheet (28.6).
 * **[#177]** An Overlay's block has it too, in a group of its own: one of every Sheet's would
 * close the Overlay around it, and one of the Source Sheets' would be closed by the Sheets
 * it holds.
 */
function Sources({
  node,
  lang,
  ui,
  uiLang,
  idPrefix,
  collapsible,
  edit,
}: {
  node: NodeContent
  lang: string
  ui: Chrome
  uiLang: string | undefined
  idPrefix: string
  collapsible: boolean
  edit: EditMode | undefined
}) {
  const { sources } = node
  // **[#279]** A Source without a label in any language is not drawn on a public page: a link with no name (19.4).
  const entries = sources
    .map((source, index) => {
      const label = SOURCE_LABEL[source.kind]
      const said = shown(source.label, lang, `${node.id}.sources[${index}].label`, edit !== undefined)
      return { kind: label && ui[label], href: source.url, label: said.value, lang: said.lang }
    })
    .filter((entry) => edit !== undefined || entry.label !== '')
  if (entries.length === 0 && edit?.slots.operation === undefined) return null
  const words = sheetWords(ui)

  if (edit?.slots.field) {
    const { field, operation } = edit.slots
    const lines = sources.map((source, index) => {
      const at = `sources[${index}]`
      const kindLabel = SOURCE_LABEL[source.kind]
      return (
        <li key={index}>
          {kindLabel !== undefined && (
            <>
              <span className="kind" lang={uiLang}>
                {ui[kindLabel]}
              </span>{' '}
            </>
          )}
          {field(node, `${at}.label`, source.label[lang] ?? '', LIMIT.sourceLabel)}{' '}
          <Sheet
            className="source-sheet"
            name="source-sheet"
            editorUi
            summary={<span aria-label={ui.editSource} lang={uiLang}>…</span>}
            pages={[
              <div key="source" className="source-editor" lang={uiLang}>
                <h2>{ui.editSource}</h2>
                <label className="editor-row">
                  <span>{ui.sourceKind}</span>
                  {field(node, `${at}.kind`, source.kind, null)}
                </label>
                <label className="editor-row">
                  <span>{ui.sourceUrl}</span>
                  {field(node, `${at}.url`, source.url, null)}
                </label>
                {operation?.(node, 'remove-source', index)}
              </div>,
            ]}
            words={words}
            uiLang={uiLang}
            idPrefix={`${idPrefix}s${index}-`}
          />
        </li>
      )
    })
    const add = sources.length < MAX_SOURCES ? operation?.(node, 'add-source') : null
    return (
      <div className="bubble-zone bubble-zone--bottom" data-bubble-zone="bottom">
        <section className="sources sources--editing" aria-labelledby={`${idPrefix}sources-label`}>
          <h2 id={`${idPrefix}sources-label`} lang={uiLang}>
            {ui.sources}
          </h2>
          <ul className="sources-list nowheel nodrag" data-scroll-body="true">
            {lines}
          </ul>
          {add && <div className="sources-add">{add}</div>}
        </section>
        <div className="sources-collapsed">
          <Sheet
            className="sources-sheet"
            name={collapsible ? 'sheet' : 'sources-sheet'}
            summary={<span lang={uiLang}>{`${ui.sources} (${entries.length})`}</span>}
            pages={[
              <ul key="lines" className="sheet-list">
                {lines}
                {add && <li className="sources-add">{add}</li>}
              </ul>,
            ]}
            words={words}
            uiLang={uiLang}
            idPrefix={idPrefix}
          />
        </div>
      </div>
    )
  }

  return (
    <div className="bubble-zone bubble-zone--bottom" data-bubble-zone="bottom">
      <section className="sources" aria-labelledby={`${idPrefix}sources-label`}>
        <h2 id={`${idPrefix}sources-label`} lang={uiLang}>
          {ui.sources}
        </h2>
        <span hidden id={`${idPrefix}sources-new-tab`} lang={uiLang}>
          {ui.opensInNewTab}
        </span>
        <ul className="sources-list nowheel nodrag" data-scroll-body="true">
          {entries.map((entry) => (
            <li key={`${entry.href} ${entry.label}`}>
              {entry.kind !== undefined && (
                <>
                  <span className="kind" lang={uiLang}>
                    {entry.kind}
                  </span>{' '}
                </>
              )}
              <a
                href={entry.href}
                target="_blank"
                rel="noopener noreferrer"
                aria-describedby={`${idPrefix}sources-new-tab`}
                lang={entry.lang}
              >
                {entry.label}
              </a>
            </li>
          ))}
        </ul>
      </section>
      {collapsible && (
        <div className="sources-collapsed">
          <Sheet
            className="sources-sheet"
            summary={<span lang={uiLang}>{`${ui.sources} (${entries.length})`}</span>}
            items={entries.map((entry) => ({ ...entry, newTab: true }))}
            words={words}
            uiLang={uiLang}
            idPrefix={idPrefix}
          />
        </div>
      )}
    </div>
  )
}
