'use client'

/**
 * The explainer panels of one rich text (docs/specs/application.md 10.8,
 * ADR-78-explainers decision 6). `src/markdown.ts` has already written each marked term as a
 * focusable `.term` with its `.explainer` panel as the next sibling, and without JavaScript
 * the stylesheet opens that panel on hover and on focus at the foot of the text area
 * (section 14). The script adds only what CSS cannot: closing on Escape, opening and closing
 * on tap, one panel open at a time in the whole document, and placing the panel against the
 * term's line -- below it where it fits inside the text area, above it otherwise, shifted
 * sideways to stay inside.
 *
 * It takes the rendered text as a string, as the other client components take strings, and
 * listens on its own element for events from the terms inside it.
 *
 * **[#138]** In edit mode (34.2, `onTermClick`) a click on a term dispatches the named DOM
 * event, bubbling, with the explainer's id in `detail`, instead of toggling the panel:
 * the explainer Sheet of #141 listens for it. Hover and focus still open the panel.
 * **[#141]** Enter on a focused term dispatches it too (32.3).
 *
 * **[#174]** The mechanism is `usePanelTriggers`, which the editor's information hint
 * (`src/editor/Hint.tsx`) sets on a trigger of its own: one kind of panel, not two.
 *
 * **[#264]** With `labelledBy` the element is the description's box (application.md 43.3,
 * 43.5): a scroll container the stylesheet sizes, a focusable region named by the Node's
 * title, marked `data-description-box`. A panel stays in the text area outside the box's clip,
 * so it would point at a term that has scrolled away: a scroll of the box closes it, as a
 * resize of the window does. The scroll that brings a focused term into view is not one
 * (`onBoxScroll`).
 */
import { useEffect, useMemo, useRef, useSyncExternalStore, type FocusEvent, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent, type PointerEvent, type RefObject } from 'react'

const emptySubscribe = () => () => {}

/** The panel open in the document, of whichever text: opening another closes it. */
let openPanel: HTMLElement | null = null

/** **[#264]** The description's box the open panel's term is in, and where it stood when the panel opened. */
let openBox: HTMLElement | null = null
let openBoxTop = 0

/** The description's box `term` is in, if it is in one (43.3). */
function boxOf(term: Element): HTMLElement | null {
  const box = term.closest('[data-description-box]')
  return box instanceof HTMLElement ? box : null
}

/**
 * **[#264]** A scroll of the open panel's box closes the panel (43.5). Not the one that brought
 * a focused term into view: the browser moved the box before the focus event opened the panel
 * (measured in Chromium, description-box.spec.ts), and its scroll event, which arrives after,
 * finds the box where the panel was placed against it.
 */
function onBoxScroll(): void {
  if (openBox !== null && openBox.scrollTop !== openBoxTop) close()
}

/** The panel that belongs to `term`, its next sibling: an explainer's, or **[#174]** a hint's. */
function panelOf(term: Element): HTMLElement | null {
  const next = term.nextElementSibling
  return next instanceof HTMLElement && next.matches('[role="tooltip"]') ? next : null
}

/**
 * Closes the open panel, if there is one. The document listens for Escape and resize only
 * while a panel is open, so a Bubble mounted or unmounted by a slide cannot take the
 * listeners of another away.
 */
function close(): void {
  if (openPanel) {
    if (typeof openPanel.hidePopover === 'function') {
      try {
        if (openPanel.matches(':popover-open')) openPanel.hidePopover()
      } catch {
        void 0
      }
      openPanel.removeAttribute('popover')
    }
    openPanel.removeAttribute('data-open')
    openPanel.style.removeProperty('position')
    openPanel.style.removeProperty('top')
    openPanel.style.removeProperty('left')
    openPanel.style.removeProperty('max-width')
  }
  openPanel = null
  document.removeEventListener('keydown', onEscape, true)
  window.removeEventListener('resize', close)
  openBox?.removeEventListener('scroll', onBoxScroll)
  openBox = null
}

function open(term: Element): void {
  const panel = panelOf(term)
  if (!panel || panel === openPanel) return
  close()
  panel.setAttribute('data-open', '')
  openPanel = panel
  document.addEventListener('keydown', onEscape, true)
  window.addEventListener('resize', close)
  openBox = boxOf(term)
  openBoxTop = openBox?.scrollTop ?? 0
  openBox?.addEventListener('scroll', onBoxScroll)

  const lines = term.getClientRects()
  const first = lines[0]
  const last = lines[lines.length - 1]
  if (!first || !last) return

  if (panel.classList.contains('explainer')) {
    if (
      typeof panel.showPopover === 'function' &&
      (panel.closest('.react-flow__viewport') !== null || panel.closest('[popover]') !== null)
    ) {
      panel.setAttribute('popover', 'manual')
      try {
        if (!panel.matches(':popover-open')) panel.showPopover()
      } catch {
        void 0
      }
    }
    panel.style.position = 'fixed'
    const margin = 8
    const container = panel.closest('.bubble-text, .overlay-interior, .start-page-prose')
    const box = container?.getBoundingClientRect()
    const useContainer = box !== undefined && box.width >= 260 && box.height >= 140
    const bounds = useContainer
      ? {
          top: box.top,
          left: box.left,
          right: box.right,
          bottom: box.bottom,
          width: box.width,
          height: box.height,
        }
      : {
          top: margin,
          left: margin,
          right: window.innerWidth - margin,
          bottom: window.innerHeight - margin,
          width: Math.max(0, window.innerWidth - 2 * margin),
          height: Math.max(0, window.innerHeight - 2 * margin),
        }

    panel.style.maxWidth = `${Math.min(320, Math.floor(bounds.width))}px`
    const { width, height } = panel.getBoundingClientRect()
    const roomBelow = bounds.bottom - last.bottom
    const roomAbove = first.top - bounds.top
    let top: number
    if (height <= roomBelow) top = last.bottom
    else if (height <= roomAbove) top = first.top - height
    else top = roomAbove > roomBelow ? first.top - height : last.bottom
    const clampedTop = Math.max(bounds.top, Math.min(top, bounds.bottom - height))
    const clampedLeft = Math.max(bounds.left, Math.min(first.left, bounds.right - width))
    panel.style.top = `${clampedTop}px`
    panel.style.left = `${clampedLeft}px`
    return
  }

  const area = paddingBox(panel.offsetParent)
  if (!area) return
  const { width, height } = panel.getBoundingClientRect()
  const below = last.bottom - area.top
  const above = first.top - area.top - height
  const roomBelow = area.height - below
  const roomAbove = first.top - area.top
  let top: number
  if (height <= roomBelow) top = below
  else if (height <= roomAbove) top = above
  else top = roomAbove > roomBelow ? above : below
  const left = Math.min(Math.max(first.left - area.left, 0), area.width - width)
  panel.style.top = `${Math.max(0, Math.min(top, area.height - height))}px`
  panel.style.left = `${Math.max(0, left)}px`
}

/**
 * The box a panel is placed in: its containing block's padding box, which absolute positions
 * count from. The text area has no border, so this is its whole box; **[#174]** a hint's
 * containing block is a Sheet's panel, and the panel stays inside that panel's border (10.6).
 */
function paddingBox(parent: Element | null): { top: number; left: number; width: number; height: number } | null {
  if (!parent) return null
  const box = parent.getBoundingClientRect()
  const border = getComputedStyle(parent)
  const top = parseFloat(border.borderTopWidth)
  const right = parseFloat(border.borderRightWidth)
  const bottom = parseFloat(border.borderBottomWidth)
  const left = parseFloat(border.borderLeftWidth)
  return { top: box.top + top, left: box.left + left, width: box.width - left - right, height: box.height - top - bottom }
}

/** Escape closes the open panel before anything else hears it: a second Escape closes a Sheet. */
function onEscape(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || openPanel === null) return
  close()
  event.stopPropagation()
}

/**
 * The handlers that open and close the panel of every trigger matching `selector` inside the
 * element they are set on (10.8): on hover, on keyboard focus and on tap; on leaving, on blur
 * and on Escape; one panel open in the whole document, and none left open by the element when
 * it goes. A trigger's panel is its next sibling. **[#174]** The explainer's terms use them,
 * and so does the editor's information hint.
 */
export function usePanelTriggers(selector: string, element: RefObject<HTMLElement | null>) {
  // Whether the trigger under a finger was already open when it went down, so the tap that
  // follows -- which focuses the trigger, and so opens it -- knows to close it instead.
  const tappedOpen = useRef(false)

  useEffect(() => {
    const own = element.current
    // A neighbour frame unmounted at the end of a slide must leave the centre's panel open.
    return () => {
      if (openPanel && own?.contains(openPanel)) close()
    }
  }, [element])

  const triggerAt = (target: EventTarget): Element | null => (target instanceof Element ? target.closest(selector) : null)

  return {
    onPointerOver(event: PointerEvent<HTMLElement>): void {
      if (event.pointerType === 'touch') return
      const trigger = triggerAt(event.target)
      if (trigger) open(trigger)
    },

    // Leaving the trigger, or its panel, for anything that is neither closes it.
    onPointerOut(event: PointerEvent<HTMLElement>): void {
      if (event.pointerType === 'touch' || openPanel === null) return
      const to = event.relatedTarget
      const trigger = openPanel.previousElementSibling
      if (to instanceof Node && (openPanel.contains(to) || trigger?.contains(to))) return
      close()
    },

    onPointerDown(event: PointerEvent<HTMLElement>): void {
      const trigger = triggerAt(event.target)
      tappedOpen.current = event.pointerType === 'touch' && trigger !== null && panelOf(trigger) === openPanel
    },

    onClick(event: MouseEvent<HTMLElement>): void {
      const trigger = triggerAt(event.target)
      if (!trigger) return
      if (tappedOpen.current) close()
      else open(trigger)
      tappedOpen.current = false
    },

    onFocus(event: FocusEvent<HTMLElement>): void {
      const trigger = triggerAt(event.target)
      if (trigger) open(trigger)
    },

    onBlur(event: FocusEvent<HTMLElement>): void {
      const trigger = triggerAt(event.target)
      if (trigger && openPanel === panelOf(trigger)) close()
    },
  }
}

export function Explainer({
  html,
  termEvent,
  labelledBy,
  lang,
}: {
  html: string
  /** The event a click on a term dispatches instead of the tap toggle (34.2). */
  termEvent?: string
  /** **[#264]** The id of the title that names the description's box; absent where the text is no box (43.3). */
  labelledBy?: string
  /** **[#279]** The text's language where it is not the page's (19.4). */
  lang?: string
}) {
  // Until the script runs the stylesheet opens the panels (section 14); once it does, the
  // attribute hands them to the handlers below and the CSS-only rules stand down.
  const enhanced = useSyncExternalStore(emptySubscribe, () => true, () => false)
  const markup = useMemo(() => ({ __html: html }), [html])
  const element = useRef<HTMLDivElement>(null)
  const panels = usePanelTriggers('.term', element)

  const termAt = (target: EventTarget): Element | null => (target instanceof Element ? target.closest('.term') : null)

  /** Edit mode: the term asks for its explainer Sheet. */
  const dispatch = (term: Element, name: string): void => {
    // The panel's id is `<prefix>e-<explainer id>[--n]`: the id is what follows `e-`.
    const id = (panelOf(term)?.id ?? '').replace(/^.*?e-/, '').replace(/--\d+$/, '')
    term.dispatchEvent(new CustomEvent(name, { bubbles: true, detail: { id } }))
  }

  const onClick = (event: MouseEvent<HTMLDivElement>): void => {
    const term = termAt(event.target)
    if (term && termEvent !== undefined) dispatch(term, termEvent)
    else panels.onClick(event)
  }

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    const term = termAt(event.target)
    if (termEvent === undefined || !term || event.key !== 'Enter') return
    event.preventDefault()
    dispatch(term, termEvent)
  }

  return (
    <div
      ref={element}
      className="prose"
      lang={lang}
      data-enhanced={enhanced ? '' : undefined}
      data-description-box={labelledBy === undefined ? undefined : ''}
      data-scroll-body={labelledBy === undefined ? undefined : 'true'}
      role={labelledBy === undefined ? undefined : 'region'}
      aria-labelledby={labelledBy}
      tabIndex={labelledBy === undefined ? undefined : 0}
      onPointerOver={panels.onPointerOver}
      onPointerOut={panels.onPointerOut}
      onPointerDown={panels.onPointerDown}
      onClick={onClick}
      onKeyDown={onKeyDown}
      onFocus={panels.onFocus}
      onBlur={panels.onBlur}
      dangerouslySetInnerHTML={markup}
    />
  )
}
