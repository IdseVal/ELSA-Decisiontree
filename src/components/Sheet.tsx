'use client'

/**
 * The Sheet: the one overlay of the tree view (docs/specs/application.md 10.2, 10.5, 12.3).
 * A group the layout has collapsed -- the middle of a long Trail, the Options, the Sources
 * -- is one control that opens the whole group as a list of links, laid over the page and
 * never scrolling. The enlarged Image of the Carousel is the same component, holding one
 * Image per page instead of eight links; so is the Overlay (10.9), whose control is the
 * Option button and whose one page is its target's Interior, closed by a cross at its top
 * right corner, and rendered open by the server when the URL names its explanation Node.
 *
 * It is a native `<details>`, so it is correct without JavaScript (section 14): the summary
 * is a real disclosure button and opening it shows the first page. A longer list is paged
 * either way. With the script, `previous` and `next` turn the page (10.2); without it,
 * every page after the first is a nested disclosure whose summary is `next`, and the
 * stylesheet shows one page at a time -- a reader with no script turns the pages by opening
 * disclosures, and the panel is never asked to hold a 49-entry Trail on a phone. What else
 * the script adds is what a disclosure does not do on its own: Escape closes it and returns
 * focus to the control that opened it, a click outside closes it, and an Overlay moves the
 * focus to its cross when it opens (10.9).
 */
import {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type Ref,
  type ToggleEvent,
} from 'react'

const emptySubscribe = () => () => {}
const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

/** One link of the list a Sheet shows. */
export interface SheetItem {
  href: string
  label: string
  /** A kind label before the link, for a Source (`Legal`, `Case law`, `Literature`). */
  kind?: string
  /** Opens in a new tab: a Source URL, which leaves the app (core document 3.1). */
  newTab?: boolean
  /** **[#279]** The label's language where it is not the page's (application.md 19.4). */
  lang?: string
}

/** The chrome words the Sheet says; strings, because a client component takes no module. */
export interface SheetWords {
  close: string
  previous: string
  next: string
  opensInNewTab: string
}

/**
 * What a control outside the Sheet may do with it: the Carousel's thumbnails open the
 * enlarged view at their own Image, not at the first.
 */
export interface SheetHandle {
  open: (page: number) => void
  /** **[#140]** Turns the open Sheet to `page`: the enlarged view follows a picture the editor moved. */
  turn: (page: number) => void
}

/** How many entries one page of the panel holds: 8 titles of up to three lines fit 640 px. */
const PAGE = 8

export function Sheet({
  summary,
  items,
  pages,
  words,
  uiLang,
  className,
  idPrefix = '',
  startPage = 0,
  onPage,
  open = false,
  cross = false,
  name = 'sheet',
  editorUi = false,
  ref,
}: {
  /** What the control says: chrome, already in its own `lang` where it needs one. */
  summary: ReactNode
  /** Links, eight to a page. */
  items?: SheetItem[]
  /** Or content already cut into pages, one page each: the enlarged Images. */
  pages?: ReactNode[]
  words: SheetWords
  /** Set when the chrome speaks another language than the content around it. */
  uiLang: string | undefined
  className: string
  /** Prepended to the one `id` the Sheet writes, for a copy of it in a neighbour frame. */
  idPrefix?: string
  /** The page the summary opens the Sheet at: the Image the collapsed Carousel names. */
  startPage?: number
  /** Told the page on the panel whenever it changes while the Sheet is open. */
  onPage?: (page: number) => void
  /** Rendered open by the server: the Overlay a URL names (10.9). */
  open?: boolean
  /**
   * The Overlay's close: a round cross at the panel's top right corner, first on the panel,
   * where the focus lands when the Sheet opens (10.9). Otherwise the close is a button among
   * the panel's controls, and the focus stays on the summary that was pressed.
   */
  cross?: boolean
  /**
   * The exclusive group of `<details name>`: one name for every Sheet, so opening one closes
   * any other. **[#138]** The group is exclusive across nesting too, so a Sheet inside
   * another's panel -- a Source's `...` and `+ addSource` in an Overlay's Interior -- names
   * a group of its own, or opening it would close the Overlay around it.
   */
  name?: string
  /**
   * **[#180]** A Sheet of the editor's own interface: its panel keeps the default look whatever
   * the draft's Theme (application.md 24.3). Absent on every public page.
   */
  editorUi?: boolean
  ref?: Ref<SheetHandle>
}) {
  const details = useRef<HTMLDetailsElement>(null)
  const backdropRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const [page, setPage] = useState(0)
  const openedViaHandle = useRef(false)
  const openedByClick = useRef(false)
  const ignoreInitialOpenToggle = useRef(open)
  const opener = useRef<HTMLElement | null>(null)
  const enhanced = useSyncExternalStore(emptySubscribe, () => true, () => false)

  const resetFocusToDocumentStart = (): void => {
    const prevTabIndex = document.body.getAttribute('tabindex')
    document.body.setAttribute('tabindex', '-1')
    document.body.focus({ preventScroll: true })
    document.body.blur()
    if (prevTabIndex === null) {
      document.body.removeAttribute('tabindex')
    } else {
      document.body.setAttribute('tabindex', prevTabIndex)
    }
  }

  const syncTopLayer = (shouldOpen: boolean): void => {
    const detailsEl = details.current
    const backdropEl = backdropRef.current
    const panelEl = panelRef.current
    if (!detailsEl || !panelEl || typeof panelEl.showPopover !== 'function') return
    if (!detailsEl.closest('.react-flow__viewport')) return
    try {
      if (shouldOpen) {
        for (const stale of document.querySelectorAll<HTMLElement>('details.sheet:not([open]) > [popover]:popover-open')) {
          stale.hidePopover()
        }
        if (backdropEl) {
          backdropEl.setAttribute('popover', 'manual')
          if (!backdropEl.matches(':popover-open')) backdropEl.showPopover()
        }
        panelEl.setAttribute('popover', 'manual')
        if (!panelEl.matches(':popover-open')) panelEl.showPopover()
      } else {
        if (panelEl.matches(':popover-open')) panelEl.hidePopover()
        if (backdropEl?.matches(':popover-open')) backdropEl.hidePopover()
      }
    } catch {
      return
    }
  }

  useIsomorphicLayoutEffect(() => {
    if (!enhanced) return
    if (details.current?.open) {
      const wasAtDocumentStart = document.activeElement === document.body
      syncTopLayer(true)
      if (wasAtDocumentStart && document.activeElement === document.body) {
        resetFocusToDocumentStart()
      }
    }
    return () => syncTopLayer(false)
  }, [enhanced])

  const list = (entries: SheetItem[]): ReactNode => (
    <ul className="sheet-list">
      {entries.map((item) => (
        <li key={`${item.href} ${item.label}`}>
          {item.kind !== undefined && (
            <span className="kind" lang={uiLang}>
              {item.kind}
            </span>
          )}
          <a
            href={item.href}
            target={item.newTab ? '_blank' : undefined}
            rel={item.newTab ? 'noopener noreferrer' : undefined}
            aria-describedby={item.newTab ? `${idPrefix}${className}-new-tab` : undefined}
            lang={item.lang}
          >
            {item.label}
          </a>
        </li>
      ))}
    </ul>
  )

  const all: ReactNode[] =
    pages ??
    Array.from({ length: Math.max(1, Math.ceil((items ?? []).length / PAGE)) }, (_, at) =>
      list((items ?? []).slice(at * PAGE, (at + 1) * PAGE)),
    )

  const turnTo = (to: number): void => {
    setPage(to)
    onPage?.(to)
  }

  useImperativeHandle(ref, () => ({
    open: (at) => {
      const element = details.current
      if (!element) return
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      openedViaHandle.current = !element.open
      turnTo(at)
      element.open = true
      syncTopLayer(true)
      // Into the panel, so Escape reaches the Sheet and a screen reader is where the Image is.
      element.querySelector<HTMLElement>('.sheet-close')?.focus()
    },
    turn: (to) => {
      if (details.current?.open) turnTo(to)
    },
  }))

  const close = (): void => {
    const element = details.current
    if (!element?.open) return
    syncTopLayer(false)
    element.open = false
    const back = opener.current?.isConnected ? opener.current : element.querySelector('summary')
    back?.focus()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDetailsElement>): void => {
    if (event.key !== 'Escape') return
    // One Escape closes one Sheet: the Overlay around a Sheet its Interior holds stays open.
    // Stopped for React's tree, and marked consumed for the document listeners below: React's
    // root is the document, where stopping the propagation reaches no other listener (#138).
    event.stopPropagation()
    event.preventDefault()
    close()
  }

  // An Overlay the URL opened has the focus on the page, not on its cross (10.9), so Escape
  // is also heard from anywhere on the page. A Sheet with the focus in it has consumed the
  // event above, and an open Sheet around it stays open; otherwise only the one open Sheet
  // does anything. Attached once: `close` reads nothing but refs, so the first render's is
  // as good as any later one's.
  useEffect(() => {
    const onAnyKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.key === 'Escape' && !event.defaultPrevented && details.current?.open) close()
    }
    document.addEventListener('keydown', onAnyKeyDown)
    return () => document.removeEventListener('keydown', onAnyKeyDown)
  }, [])

  const onSummaryClick = (event: MouseEvent<HTMLElement>): void => {
    if (event.defaultPrevented) return
    const detailsEl = details.current
    if (!detailsEl || !detailsEl.closest('.react-flow__viewport')) return
    event.preventDefault()
    if (detailsEl.open) {
      close()
    } else {
      openedByClick.current = true
      detailsEl.open = true
      syncTopLayer(true)
      ignoreInitialOpenToggle.current = false
      turnTo(startPage)
      if (cross) detailsEl.querySelector<HTMLElement>('.sheet-close')?.focus()
    }
  }

  const onToggle = (event: ToggleEvent<HTMLDetailsElement>): void => {
    // **[#177]** React hands a toggle up its tree: a Sheet opened inside this one's panel -- a
    // side bubble's Sources or a Source's `...` in an Overlay -- would put the focus on this
    // one's cross, and the Escape meant for it would close this one instead.
    if (event.target !== details.current) return
    if (details.current?.open) {
      syncTopLayer(true)
      if (openedByClick.current) {
        openedByClick.current = false
        return
      }
      if (ignoreInitialOpenToggle.current) {
        ignoreInitialOpenToggle.current = false
        resetFocusToDocumentStart()
        return
      }
      if (openedViaHandle.current) {
        openedViaHandle.current = false
      } else {
        turnTo(startPage)
      }
      // Into the panel, so Escape reaches the Sheet and a screen reader is where the aside is (10.9).
      if (cross) details.current.querySelector<HTMLElement>('.sheet-close')?.focus()
    } else {
      ignoreInitialOpenToggle.current = false
      openedByClick.current = false
      syncTopLayer(false)
      openedViaHandle.current = false
      opener.current = null
    }
  }

  // Page `from` and, nested, every page after it: the no-script panel. The summary says
  // `next` while its page is closed and `previous` once it is open, and the stylesheet
  // hides the page before an open one, so exactly one page is on the panel at a time.
  const pagesFrom = (from: number): ReactNode => (
    <>
      <div className="sheet-page">{all[from]}</div>
      {from + 1 < all.length && (
        <details className="sheet-more">
          <summary lang={uiLang}>
            <span className="sheet-more-next">{words.next}</span>
            <span className="sheet-more-previous">{words.previous}</span>
          </summary>
          {pagesFrom(from + 1)}
        </details>
      )}
    </>
  )

  // One name for every Sheet: opening one closes any other, so without the script, where no
  // backdrop keeps the page from a second click, two panels are never laid over each other.
  return (
    <details className={`sheet ${className}`} name={name} open={open} ref={details} onKeyDown={onKeyDown} onToggle={onToggle}>
      <summary className="sheet-open" onClick={onSummaryClick}>{summary}</summary>
      {enhanced && <div ref={backdropRef} className="sheet-backdrop spatial-hard-nowheel nodrag" onClick={close} />}
      <div ref={panelRef} className="sheet-panel spatial-hard-nowheel nodrag" data-editor-ui={editorUi ? '' : undefined}>
        {enhanced && cross && (
          <button type="button" className="sheet-close sheet-close--cross" onClick={close} aria-label={words.close}>
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M3 3l10 10M13 3L3 13" />
            </svg>
          </button>
        )}
        {items && (
          /* Hidden, not clipped: read as a description all the same, and never wider than itself (10.6). */
          <span hidden id={`${idPrefix}${className}-new-tab`} lang={uiLang}>
            {words.opensInNewTab}
          </span>
        )}
        {enhanced ? <div className="sheet-page">{all[page]}</div> : pagesFrom(0)}
        {enhanced && (all.length > 1 || !cross) && (
          <div className="sheet-controls" lang={uiLang}>
            {all.length > 1 && (
              <>
                <button type="button" disabled={page === 0} onClick={() => turnTo(page - 1)}>
                  {words.previous}
                </button>
                <button type="button" disabled={page === all.length - 1} onClick={() => turnTo(page + 1)}>
                  {words.next}
                </button>
              </>
            )}
            {!cross && (
              <button type="button" className="sheet-close" onClick={close}>
                {words.close}
              </button>
            )}
          </div>
        )}
      </div>
    </details>
  )
}
