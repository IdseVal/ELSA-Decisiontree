# ADR-281-scroll-limits-and-bubble-interior: generous sanity ceilings, V2.1 three-zone Bubble & Overlay interior (bigger main text box), portalled Explainers, and unbounded relation links

- Status: ACCEPTED (frozen — overwritten for V2.1 by issue #306) — 2027-01-01
- Issue: #306 — V2.1 Architecture: Overwrite conflicting ADRs for Unified Spatial Canvas, bigger Node interior, seamless theme-coloured cross-tree links, and consistent Header *(supersedes V2 layout rules from #281)*
- Specs: `docs/specs/tree-format.md` Sections 3.8, 5.9, `docs/specs/application.md` Section 7, `docs/specs/design-system.md` Sections 3, 10
- Built by: #284 (validator `MAX` ceilings & retirement of `V-LINES`), #308 (V2.1 three-zone Bubble & Overlay interior with expanded `flex-1 min-h-0` main text box in reader & editor views), #311 (Spatial Canvas wheel-vs-scroll disambiguation), #313 (Start-Page-grade Bubble & Overlay polish)

## Context

Version 1 enforced a strict "nothing on the page may scroll" rule on a fixed `1280 x 640` pixel budget (`V-LINES`, 150–600 characters, 5-step answer cap, minimum-size lockout walls). Version 2 (`#281`, `#284`, `#287`) retired `V-LINES`, raised ceilings to generous sanity limits (10,000 chars per Node description; 20,000 chars per Starting Page; unbounded `relations`), and introduced internal scrolling inside Bubbles and Side-Bubble Overlays.

After testing V2 live, the project owner observed a concrete usability defect in both normal reader view and the in-place Editor: the main description text box inside a Node Bubble still felt cramped because the main image kept V1's one-fifth height slot (including an empty placeholder box even when a Node had no image), and the main image, title, description, and Sources competed vertically inside the same flow instead of dedicating maximum vertical space to the description.

For V2.1, the Node Bubble interior — in **both normal reader view and Editor view**, and across **both primary Bubbles and Side-Bubble Overlays** — is restructured so the **main image + title** sit compactly at the top, **Sources** (and Carousel below) sit pinned at the bottom, and the **main description text box** claims all remaining vertical space (`flex-1 min-h-0`) with smooth bounded scrolling.

## Decision

1. **Preserve V2 generous sanity ceilings and `V-LINES` retirement (`tree-format.md` Section 5.9).**
   - Node `description`: **10,000** counted characters (CommonMark subset); `startPage.description`: **20,000** counted characters; manifest `description`: **10,000** counted characters.
   - Titles: **160** chars; Relation `label`: **80** chars; Terminal `label`: **40** chars; Option `title`: **120** chars; Source `label`: **160** chars; Image `description` & `credit`: **300** chars; Explainer `term`: **80** chars, `text`: **1,000** chars; Tag: **40** chars (max **16** tags).
   - Array ceilings: `sources` **25**, `images` **25**, `options` **32**, `explainers` **50**; **`relations` unbounded** (`minItems: 1`, no maximum).
   - Editor typing never hard-locks on character counts; sanity ceilings remain non-blocking advisory to-dos (`V-LENGTH`).

2. **Freeze the V2.1 Three-Zone Flex Interior (`src/components/Bubble.tsx` `<Interior />` & `src/editor/Field.tsx`).**
   Inside `<BubbleShape />`'s safe content box (`safeInsetPct` when `theme.bubbleShape` is set, or the classic circular Bubble's safe inset) — and inside every Side-Bubble Overlay — `<Interior />` renders a strict three-zone vertical flex column (`display: flex; flex-direction: column; height: 100%; min-height: 0;`):

   - **Zone 1 — Compact Top Band (`shrink-0`, `data-bubble-zone="top"`):**
     - Pinned cleanly to the top edge of the Bubble interior.
     - Holds the Node's **main image** (`images[0]`, clickable for Enlarged View) in a compact band (`<= 14%` of interior height on desktop; never V1's tall 20%+ block) immediately above the **Node `title`** (`<h1>` in the primary Bubble, `<h2>` link in a Side-Bubble Overlay, or inline title `<Field>` in Editor mode).
     - **Zero empty image void on public pages:** When a Node has no images (`images.length === 0`), public view renders NO blank placeholder block — the title rises directly to the top edge, donating 100% of that saved height to the middle description zone. In Editor mode, the `"Add picture"` control sits as a compact single-row action pill in the top band rather than an oversized empty image box.

   - **Zone 2 — Expanded Scrollable Main Text Box (`flex-1 min-h-0`, `data-bubble-zone="middle"`, `data-description-box=""`, `data-scroll-body="true"`):**
     - Claims **all remaining vertical space** between the top band and bottom Sources band in **both normal reader view and Editor view**.
     - **Reader view:** Independent vertical scroll container (`overflow-y: auto; overscroll-behavior: contain; tabIndex={0}`, `aria-labelledby="${idPrefix}node-title"`) with subtle top/bottom overflow fade masks indicating scrollable content.
     - **Editor view:** The description `<Field>` / `<textarea>` fills `height: 100%` of the `flex-1 min-h-0` middle zone (`overflow-y: auto; overscroll-behavior: contain;`) with no artificial 8-line or shallow pixel `max-height`, giving authors the exact same spacious reading/writing area as readers.
     - **Wheel-scroll disambiguation seam (shared with `ADR-281-graph-topology-and-picker-api.md` / #311):** Carrying `data-scroll-body="true"` (plus React Flow's `nowheel` / `nodrag` isolation class) guarantees that wheel/trackpad scrolling inside a scrollable description box scrolls the text smoothly and NEVER accidentally triggers the Unified Spatial Canvas zoom-out transition.

   - **Zone 3 — Bottom-Pinned Sources & Carousel Band (`shrink-0 mt-auto`, `data-bubble-zone="bottom"`):**
     - **Sources** (`<section className="sources">` and Editor `add-source` control) stay anchored cleanly at the bottom edge of the Bubble interior (separated by a subtle hairline `--rule-soft`).
     - When a Node carries many Sources (up to 25), the Sources list caps its own height (`max-height` bounded so Zone 2 always retains at least `45%` of the Bubble's interior height) and scrolls cleanly inside its own compact list (`data-scroll-body="true"`) rather than crushing the main description box.
     - When a Node has no Sources (on public pages), Zone 3 collapses cleanly to zero height so Zone 2 expands all the way to the lower rim.
     - **Carousel (`images[1..]`):** Secondary images remain anchored cleanly below the Bubble's lower rim (outside the interior height budget) and collapse when absent so they never steal middle-zone text height. Clicking any image (main image or Carousel thumbnail) opens the Enlarged View modal showing the full image, accessible `description`, and mandatory `credit`.

3. **Shared Locality Across Primary Bubbles and Side-Bubble Overlays.**
   Because Side-Bubble Overlays (`options`) reuse the exact same `<Interior />` module, both focused primary Bubbles and Side-Bubble Overlays inherit the three-zone expanded description layout through one single seam.

4. **Portal every Explainer popover outside scroll and SVG containers (Prevention Hierarchy: Architecture).**
   Every `[words](#id)` mark renders an interactive trigger (`hover`, `focus`, `tap`/click) whose Radix `Popover` mounts through a React Portal at document root (`z-40`). Scroll containers (`overflow-y: auto`) and Fourier SVG contours can therefore never clip an open Explainer popover.

5. **Zero horizontal document overflow and no minimum-size lockout wall.**
   `document.documentElement.scrollWidth <= window.innerWidth` holds on every public and admin route across mobile (`390x844`), laptop (`1280x720`), and desktop (`1440x900`). Legacy V1 minimum-size lockout notices remain retired; narrow viewports stack cleanly with generous readable description height.

## Alternatives rejected

- **Scrolling the entire Bubble interior (main image + title + description + Sources) as one flat scroll box.** Rejected because scrolling a long description scrolls the Node's title off screen (losing context) and pushes Sources out of sight, and in the Editor it forces a fixed-height `<textarea>` rather than expanding naturally to fill the Bubble.
- **Keeping V1's fixed one-fifth empty main-image slot on text-only Nodes for slide alignment.** Rejected because V2.1 replaces V1's rigid slide-frame row with the Unified Spatial Canvas; reserving 20% of every image-less Bubble for an invisible spacer wasted prime reading height on the majority of legal/ethical steps.
- **Moving Sources outside the Bubble into a detached modal/drawer by default on desktop.** Rejected because primary legal/case-law/literature citations are central to ELSA Decisiontree's academic credibility and must remain immediately visible at the bottom of the Bubble without an extra click.
- **Stretching the Bubble circle/Fourier SVG vertically to fit 10,000-character descriptions without internal scrolling.** Rejected because a 2,500px-tall oval destroys the circular/Fourier bubble silhouette and detaches neighbouring relationship lines and auto-placed side bubbles far off screen.

## Consequences

- **#308** restructures `src/components/Bubble.tsx` (`<Interior />`), `src/editor/Field.tsx`, and `src/app/[lang]/globals.css` into the three-zone flex layout (`data-bubble-zone="top" | "middle" | "bottom"`, `data-description-box=""`, `data-scroll-body="true"`), updates superseded V1/V2 fixed-height bubble pixel assertions in their own clean commit, and proves via Playwright geometry measurements on `390x844`, `1280x720`, and `1440x900` that image+title sit at the top, Sources sit at the bottom, and the main description box is substantially taller in both normal and editor views.
- **#311** relies directly on `data-scroll-body="true"` inside Zone 2 and Zone 3 for wheel-scroll vs. canvas-zoom disambiguation.
- **#313** builds Start-Page-grade surface elevation and typography hierarchy directly onto these three frozen zones.
