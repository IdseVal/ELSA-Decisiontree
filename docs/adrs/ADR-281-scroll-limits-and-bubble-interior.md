# ADR-281-scroll-limits-and-bubble-interior: generous sanity ceilings, internal scrollable Bubble & Overlay interiors, portalled Explainers, and unbounded relation trays

- Status: ACCEPTED (frozen) — 2026-12-29
- Issue: #281 — V2 Architecture: Clean-slate V2 ADRs, knowledge graph format (`elsa-graph/1`), cross-tree popup routing, start page, scroll limits, and Fourier bubble
- Specs: `docs/specs/tree-format.md` Sections 3.8, 5.9, `docs/specs/application.md` Section 7
- Built by: #284 (validator `MAX` ceilings & retirement of `V-LINES`), #287 (Bubble & Overlay scroll interiors, portalled Explainers, unbounded relation tray), #291 (relaxed scrollable Editor fields)

## Context

Version 1 enforced a strict "nothing on the page may scroll" rule on a fixed `1280 x 640` pixel budget, which forced tight 150-to-600-character and 8-line caps (`V-LINES`), a hard typing lock in the Editor, a 5-step maximum on outgoing answers, and viewport minimum-size error screens (`770 x 690` / `640 x 590`). Academic authors writing legal, ethical, and social guidance repeatedly hit those ceilings (issues #219, #230, #262) and had to split single coherent explanations across artificial micro-steps.

For Version 2, the owner directed replacing V1's tight 600-char / 8-line cap with generous sanity ceilings and smooth internal scrolling inside Bubbles and Side-Bubble Overlays, while keeping Sources, marked-text Explainers, main image, and the Carousel intact, and supporting unbounded outgoing named relations.

## Decision

1. **Retire `V-LINES` and raise format limits to generous sanity ceilings (`tree-format.md` Section 5.9).**
   - Node `description`: **10,000** counted characters (rich text); `startPage.description`: **20,000** counted characters; manifest `description`: **10,000** counted characters.
   - Titles: **160** chars; Relation `label`: **80** chars; Terminal `label`: **40** chars; Option `title`: **120** chars; Source `label`: **160** chars; Image `description` & `credit`: **300** chars; Explainer `term`: **80** chars, `text`: **1,000** chars; Tag: **40** chars (max **16** tags).
   - Array ceilings raised generously: `sources` **25**, `images` **25**, `options` **32**, `explainers` **50**; **`relations` unbounded** (`minItems: 1`, no maximum).
   - Editor typing no longer hard-locks at 600 characters; sanity ceilings are reported as calm advisory to-dos (`V-LENGTH`).
2. **Smooth bounded internal scrolling inside Bubbles and Side-Bubble Overlays (`data-scroll-body="true"`).**
   - Inside `<BubbleShape />` (whether classic circle or Fourier contour's `safeInsetPct`) and inside every Side-Bubble Overlay, the text + Sources interior sits inside an accessible vertical scroll container (`tabIndex={0}`, subtle overflow fade masks) built with `src/components/ui/ScrollArea` / native scroll.
   - Main image stays above the title; Sources stay below the description under `Sources` / `Bronnen`; secondary images stay in the horizontal Carousel at the Bubble's lower edge with clickable Enlarged View.
3. **Portal every Explainer popover outside scroll and SVG containers (Prevention Hierarchy: Architecture).**
   - A recurring UI defect with scrollable interiors (`overflow-y: auto`) and custom SVG/clip contours is that inline tooltips/popovers get visually clipped at the scroll box edge.
   - Rendering every Explainer popover (`[words](#id)`) through a Radix Portal mounted at document root makes tooltip clipping architecturally impossible on hover, keyboard focus, and touch tap.
4. **Responsive unbounded Relation tray and zero-horizontal-overflow guarantee.**
   - Below the Bubble, outgoing named relations render in a responsive flex-wrap / grid tray accommodating 1, 2, 5, 12, or 25+ relations cleanly on desktop (`1280x720`, `1440x900`) and mobile (`390x844`).
   - Retire V1's brittle "minimum-size lockout screen" and "zero document scroll" constraint in favour of a clean **zero horizontal document overflow** invariant (`document.documentElement.scrollWidth <= window.innerWidth`) across all viewports.

## Alternatives rejected

- **Removing all character limits entirely (unbounded strings).** Rejected because sanity ceilings (10,000 / 20,000 chars) protect memory, SSR rendering time, JSON-LD payloads, and accidental binary/paste bloat without ever impeding real academic or legal writing.
- **Keeping `V-LINES` at a higher number (e.g., 150 lines).** Rejected because `estimatedLines` assumed a 75-char-per-line non-scrolling V1 box width that no longer exists in responsive scrollable V2 Bubbles and Starting Pages; maintaining an arbitrary line estimator alongside a 10,000-char limit would be dead complexity.
- **Allowing the Bubble circle/SVG itself to stretch vertically to arbitrary height (3,000px tall ovals).** Rejected because stretching a circular or Fourier thought-bubble to thousands of pixels destroys its visual identity and pushes outgoing relation buttons off-screen; bounded internal scrolling keeps the Bubble silhouette recognizable while letting descriptions be arbitrarily rich.
- **Rendering Explainer tooltips inline inside the scroll container with `position: absolute`.** Rejected because `overflow-y: auto` forces `overflow-x: auto` in CSS, inevitably clipping tooltips near the top, bottom, or side edges of the Bubble.

## Consequences

- #284 updates `MAX` in `src/tree/validate.ts`, deletes `V-LINES` / `src/tree/measure.ts` line-estimation enforcement, and updates unit validation fixtures.
- #287 builds the scrollable Bubble & Overlay interiors, portalled Radix Explainer popovers, and responsive unbounded relation tray, verified at `390x844`, `1280x720`, and `1440x900` with 2,500+ char descriptions and 8+ relations.
- #291 updates Editor fields so authors type freely inside scrollable Bubble and Side-Bubble text areas.
