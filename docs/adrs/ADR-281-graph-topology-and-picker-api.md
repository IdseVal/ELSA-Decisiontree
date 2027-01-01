# ADR-281-graph-topology-and-picker-api: Unified Seamless Spatial Canvas, lazy full-fidelity Graph Topology & Node Detail APIs, conflict-free side-bubble placement, and read-only external-target picker

- Status: ACCEPTED (frozen — overwritten for V2.1 by issue #306) — 2027-01-01
- Issue: #306 — V2.1 Architecture: Overwrite conflicting ADRs for Unified Spatial Canvas, bigger Node interior, seamless theme-coloured cross-tree links, and consistent Header *(supersedes the V2 two-mode Bubble/Graph toggle contract from #281)*
- Specs: `docs/specs/application.md` Sections 4, 5.3, 5.4, 9, 15
- Built by: #284 (initial topology projector & external-target picker routes), #309 (`ExternalThemePreview` in topology edges), #311 (`src/tree/side-bubble-placement.ts`, full-fidelity `GraphTopology` + `node.json` detail seam, `<SpatialTreeCanvas />`, removal of top-bar view-mode toggle, unified Editor spatial canvas)

## Context

In Version 2 (`#281`, `#288`, `#291`), viewing and editing a Tree used two separate screens switched via a top-bar segmented pill (`"Bubble View"` vs. `"Graph View"`, synced to `?view=graph`):
- **Bubble View (`TreeView`):** showed one isolated Bubble in a rigid row with zero creator-dragged spatial shape and no visible relationship lines.
- **Graph View (`GraphCanvas`):** showed minimal miniature boxes without images or side bubbles, so creators' dragged mindmap/decision-tree shapes disappeared the moment a reader clicked into a step.

After testing V2 live, the project owner directed unifying both screens for **V2.1** into **ONE seamless, continuous Spatial Canvas** (`zoomed out` <-> `zoomed in`, with **NO top-bar mode toggle**):
1. Zooming out reveals the **entire decision tree in full fidelity** — every Node's Fourier/circle silhouette, title, lazy-loaded main image, **auto-placed conflict-free side bubbles**, labelled relationship lines, and target-Tree-coloured external portals.
2. Clicking any Node (or opening `/<tree-id>/<node-id>` directly) **smoothly zooms the camera into that Node**, keeping its parents, children, and external portals **oriented in the exact spatial shape the creator dragged them into**, connected by **visible labelled relationship lines**.
3. Scrolling/pinching out while zoomed in (strictly outside a scrollable description/Sources box!) smoothly pulls back out to the bird's-eye tree overview.
4. Side bubbles (`options`) around every Node are placed automatically in unobstructed angular sectors so they **never collide** with incoming or outgoing relationship paths as laid out by the creator.
5. Lazy media loading remains strictly preserved: the canvas never preloads full image bytes or 10,000-character descriptions for all Nodes up front.

## Decision

### 1. Unified Seamless Spatial Canvas Architecture (`src/components/SpatialTreeCanvas.tsx`)

Retire the two-screen Bubble/Graph split and **remove the Bubble View / Graph View mode toggle completely** from both public (`NodeChrome.tsx`) and editor (`EditorViewShell.tsx`, `editor-chrome.tsx`) top headers (`ViewModeToggle`, `EditorViewToggle`, `MotionViewTogglePill`, `.view-toggle-slot`, and chrome keys `bubbleView`, `graphView`, `graphViewSwitch` are retired by #311).

A Tree renders inside **one continuous zoomable/pannable `@xyflow/react` spatial canvas** (`'use client'` boundary with zero SSR hydration mismatch), backed by `layoutGraphTopology` (`src/tree/graph-layout.ts`, respecting creator-persisted `node.position: { x, y }` coordinates and deterministically laying out any unpositioned Nodes):

- **Two continuous camera states (never separate pages or remounted DOM worlds):**
  - **`cameraMode: 'focused'` (Zoomed In):** Camera centers smoothly (`setCenter` / `fitBounds`, ~420ms cubic-out easing, or `0ms` instant snap under `prefers-reduced-motion: reduce`) on `activeNodeId`. The focused Node renders its full interactive V2.1 Bubble (`<Bubble />` with top-pinned image+title, expanded `flex-1 min-h-0` scrollable description, bottom-pinned Sources, Carousel, portalled Explainers, clickable auto-placed side bubbles opening their Side-Bubble Overlay) surrounded by **visible labelled relationship lines** leading in the creator's exact dragged directions to neighbouring Nodes and target-Tree-coloured external Portals.
  - **`cameraMode: 'overview'` (Zoomed Out):** Entire Tree visible at bird's-eye scale with full-fidelity Nodes (Fourier/circle silhouette, title, lazy-loaded main image thumbnail, auto-placed conflict-free side bubbles, labelled directed edges, and external Portals).
- **Bidirectional spatial navigation & URL sync:**
  - Opening `/<tree-id>/<node-id>` directly (or entering via Starting Page CTA) initializes straight into `cameraMode: 'focused'` on `<node-id>` on first paint with zero unwanted zoom-out swoop. (Legacy `?view=graph` bookmarks are tolerated gracefully by initializing in `cameraMode: 'overview'`, while no UI button emits `?view=graph` and canonical/Share URLs always strip `?view=` and `?trail=`.)
  - Clicking any local Node in `overview` — or clicking a visible relationship line / target neighbour while in `focused` — smoothly pans & zooms the camera along the graph onto the target Node, updates the browser URL via `history.pushState` to `/<tree-id>/<target-node-id>` (carrying `?trail=` and non-default `?lang`), and loads its full interior seamlessly via the single-Node detail seam below.
  - Clicking an available external Portal or external relation executes the seamless live-verified cross-tree jump frozen in `ADR-281-cross-tree-routing-and-popup.md`.
- **Scroll-to-zoom-out with strict wheel-vs-scroll disambiguation (Prevention Hierarchy: Architecture):**
  - Camera transitions from `focused` -> `overview` when zoom drops below `CAMERA_OVERVIEW_ZOOM_THRESHOLD` (`0.65 * focusedZoom`), and returns `overview` -> `focused` when clicking a Node or zooming in past `CAMERA_FOCUS_ZOOM_THRESHOLD` (`0.82 * focusedZoom`, explicit hysteresis band preventing oscillation).
  - Pure disambiguation seam `shouldScrollCaptureWheel(target: EventTarget | null, deltaY: number): boolean`:
    1. Trackpad/browser pinch gestures (`event.ctrlKey === true`) ALWAYS route to canvas zoom.
    2. Otherwise, inspect the closest `[data-scroll-body="true"]` ancestor (Zone 2 description box or Zone 3 overflowing Sources list from `ADR-281-scroll-limits-and-bubble-interior.md`, which also carry `overscroll-behavior: contain` and React Flow's `nowheel` class). If that box has vertical overflow (`scrollHeight > clientHeight + 1`) AND can scroll further in `deltaY`'s direction, the wheel event MUST scroll the text box and **MUST NOT** zoom the canvas.
    3. Reaching the top/bottom scroll boundary inside `[data-scroll-body="true"]` enforces a short boundary dwell cooldown (`~250ms`) before wheel-out can disengage into canvas zoom, preventing accidental zoom-outs when scrolling vigorously through a long legal text.
    4. Scrolling outside any scrollable text box (canvas background, bubble rim, edge space, or non-overflowing card) zooms the canvas smoothly.
- **Editor parity on the exact same canvas (`editable = true`):**
  - Creators drag Nodes to shape the mindmap/decision-tree layout (persisting `position: { x, y }` on drag stop via `api.writeNow(nodeId, 'position', position)`), with side bubbles recalculating their conflict-free angles live as edges shift.
  - Clicking a Node flushes pending autosaves (`await api.settle()`) and zooms smoothly into in-place Bubble editing on that Node; scrolling out returns smoothly to the full draggable graph.

### 2. Full-Fidelity Lazy `GraphTopology` (`graph.json`) & On-Demand Node Detail Seam (`node.json`)

To render the entire Tree in full visual fidelity without violating `CORE_DOCUMENT.md` Section 6's **lazy media loading** invariant (never preloading hundreds of full-resolution images or 10,000-character descriptions up front):

1. **Extend `GraphTopology` (`GET /<tree-id>/graph.json` and `GET /admin/api/trees/<tree-id>/graph`) with lightweight visual metadata ONLY:**
   ```ts
   export interface GraphTopologyOption {
     readonly index: number
     readonly target: NodeId
     readonly title: LocalisedText
     readonly mainImageFile?: string
   }

   export interface GraphTopologyNode {
     readonly id: NodeId
     readonly kind: 'step' | 'terminal' | 'draft-empty'
     readonly title: LocalisedText
     readonly position?: CanvasPosition
     readonly terminalLabel?: LocalisedText
     readonly optionCount: number
     readonly options: readonly GraphTopologyOption[]
     readonly hasMainImage: boolean
     readonly mainImageFile?: string
     readonly mainImageDescription?: LocalisedText
   }
   ```
   - `mainImageFile` and `options[*].mainImageFile` carry relative filenames ONLY (rendered with `<img loading="lazy" decoding="async" />` via `imageHref` / `adminImageHref` so the browser loads only viewport-visible thumbnails).
   - `GraphTopology` continues to **exclude** full `description` prose, `sources`, `explainers`, secondary Carousel `images[1..]`, and `explanation` Node bodies.
   - `GraphTopologyEdge.target` uses the strict discriminated union `GraphTopologyExternalTarget` carrying `themeColours: ExternalThemePreview` for every available external target (`ADR-281-cross-tree-routing-and-popup.md`).
   - Public `GET /<tree-id>/graph.json` headers remain unchanged (`Cache-Control: public, max-age=60`, `Access-Control-Allow-Origin: *`, `X-Content-Type-Options: nosniff`, zero cookies; `404` for hidden/refused/unknown Trees). Admin `GET /admin/api/trees/<tree-id>/graph` requires authentication + `'read'` RBAC + `ADMIN_HEADERS`.

2. **Freeze the on-demand single-Node detail seam for zero-reload focused transitions:**
   - **Payload contract (`NodeDetailPayload` in `src/tree/types.ts`):**
     ```ts
     export interface NodeDetailPayload {
       readonly format: 'elsa-graph-node/1'
       readonly treeId: TreeId
       readonly node: Node | DraftNode
       readonly asides: Readonly<Record<NodeId, ExplanationNode>>
       readonly externalTargets: Readonly<Record<string, CrossTreeResolution>>
     }
     ```
   - **SSR fast path:** Initial page render of `/<tree-id>/<node-id>` (and `/admin/trees/<tree-id>/<node-id>`, `/admin/preview/<tree-id>/<node-id>`) embeds `initialNodePayload` directly from the Server Component so first paint of the focused Node requires zero extra client fetch.
   - **Client zoom-in fetch seam:**
     - **Public:** `GET /<tree-id>/node.json?id=<node-id>` (`src/app/[lang]/[tree]/node.json/route.ts`). Returns `NodeDetailPayload` for any servable published Tree's non-explanation Node (`404` for hidden/refused/unknown Trees or invalid/missing `id`). Public cacheable JSON, `Access-Control-Allow-Origin: *`, `X-Content-Type-Options: nosniff`, zero cookies. Because `node.json` contains a dot, it can **never** collide with any valid `elsa-graph/1` Node ID (`^[a-z0-9]+(-[a-z0-9]+)*$`).
     - **Admin / Editor / Preview:** `GET /admin/api/trees/<tree-id>/nodes/<node-id>` (adding `GET` beside existing `PATCH`/`DELETE` on `src/app/[lang]/admin/api/trees/[tree]/nodes/[node]/route.ts`), gated on session auth + `permit(account, meta, 'read')` + `ADMIN_HEADERS` (`noindex, no-store`).
   - `<SpatialTreeCanvas />` caches fetched `NodeDetailPayload`s per `NodeId` (invalidating on Editor write or revision advance) so panning/zooming between steps is instantaneous and smooth at 60fps.

### 3. Pure Geometric Conflict-Free Side-Bubble Placement (`src/tree/side-bubble-placement.ts`)

Deep pure TypeScript module with zero DOM, React, or `node:` imports (deterministic across SSR, client, Editor live drag, and Vitest):

```ts
export interface Point2D {
  readonly x: number
  readonly y: number
}

export interface SideBubblePlacementInput {
  readonly nodeCenter: Point2D
  readonly nodeRadius: number
  readonly connectedCenters: readonly Point2D[]
  readonly count: number
  readonly orbitRadius?: number       // default: nodeRadius + sideBubbleRadius + 24
  readonly sideBubbleRadius?: number  // default: 44
  readonly edgeClearanceRad?: number  // default: Math.PI / 9 (20 deg each side of every edge)
}

export interface PlacedSideBubble {
  readonly index: number
  readonly angleRad: number           // normalized [0, 2*PI), 0 = +X (east), PI/2 = +Y (south)
  readonly dx: number
  readonly dy: number
  readonly x: number
  readonly y: number
  readonly ring: number               // 0 = primary ring, 1+ = overflow ring on saturated hubs
  readonly side: 'right' | 'left'
}

export function placeSideBubbles(input: SideBubblePlacementInput): readonly PlacedSideBubble[]
```

**Frozen deterministic algorithm:**
1. If `count <= 0`, return `[]`.
2. Compute normalized polar angles `theta = normalizeAngle(Math.atan2(p.y - nodeCenter.y, p.x - nodeCenter.x))` in `[0, 2π)` for every connected neighbour center `p` (both **incoming** and **outgoing** local relations + external Portals) with distance `> 1e-3`. Sort ascending and deduplicate within `1e-4` rad.
3. Expand each edge angle `theta_i` into a blocked angular interval `[theta_i - edgeClearanceRad, theta_i + edgeClearanceRad]` on the circle `S^1` and merge overlapping blocked intervals.
4. Compute unobstructed **free angular sectors** `G_j = { start, span }`:
   - If there are zero connected edges (isolated root/node): place bubbles symmetrically in preferred lateral wings centered around East (`0`) and West (`π`) alternating right/left.
   - Otherwise: take the circular complement of the merged blocked intervals, sorted by `span` descending (deterministic tie-break: closeness to lateral axes `0`/`π`, then smallest `start`).
5. Compute the angular footprint of one side bubble on ring `0`: `minSlotRad = 2 * Math.asin(Math.min(0.95, (sideBubbleRadius + 6) / orbitRadius))`, and each sector's single-ring capacity `cap_j = Math.floor(G_j.span / minSlotRad)`.
6. Distribute `count` side bubbles across sectors with `cap_j >= 1` using deterministic largest-remainder proportional allocation weighted by sector `span` (so wide unobstructed sectors hold bubbles comfortably centered away from all edge rays). Within each sector receiving `k` bubbles, place bubble `m = 0..k-1` at `start + ((m + 0.5) / k) * span`.
7. **Saturated-hub overflow fallback (`ring >= 1`):** If `sum(cap_j) < count` (e.g., a hub with 12+ evenly spaced 360° edges and 8 side bubbles), place overflow bubbles on concentric outer ring `ring = r` (`orbitRadius_r = orbitRadius + r * (2 * sideBubbleRadius + 16)`) strictly inside the widest raw mid-edge gaps while preserving geometric clearance from every edge ray and every sibling bubble.
8. **Guarantees (verified by unit tests in #311):**
   - Pure & deterministic (`roundCoord` to 2 decimal places).
   - Zero collision between any placed side bubble and any connected incoming/outgoing relationship edge across trees, wide fans, horizontal mindmaps, cyclic graphs, and hubs with 1–8 side bubbles.
   - Zero overlap between sibling side bubbles (pairwise Euclidean center distance `>= 2 * sideBubbleRadius`).

### 4. Read-Only External-Target Picker API (Unchanged)

Retained intact from V2 for the Editor's relation target chooser:
- `GET /admin/api/external-targets?exclude=<tree-id>` -> `{ trees: ExternalTargetTree[] }` (servable published Trees only; zero hidden drafts or private account fields).
- `GET /admin/api/external-targets/<tree-id>/nodes` -> `{ treeId, title, languages, defaultLanguage, nodes: ExternalTargetNode[] }` (`404` if hidden/unknown).

## Alternatives rejected

- **Keeping two separate views (`TreeView` + `GraphCanvas`) with a top-bar Bubble/Graph mode toggle.** Rejected because the project owner explicitly directed unifying them into one seamless Spatial Canvas so creators' dragged node layouts directly define the reader's spatial orientation and visible relationship lines without mode-switching chrome.
- **Putting full Node descriptions, Sources, Explainers, and all image data into `GET /<tree-id>/graph.json`.** Rejected because a 100-node Tree with 10,000-character descriptions would turn `graph.json` into a multi-megabyte blob; splitting lightweight `GraphTopology` (`graph.json`) + lazy `<img loading="lazy">` + on-demand `NodeDetailPayload` (`node.json?id=<node-id>`) keeps initial load tiny while delivering instant full-fidelity zoom-in.
- **Fixed alternating right/left CSS fan placement for side bubbles regardless of edge angles.** Rejected because when a creator drags child or sibling nodes horizontally to the left or right (mindmap layout), fixed right/left side bubbles collide directly with outgoing relationship lines; computing unobstructed angular sectors around the live incoming/outgoing edge set eliminates overlap by construction.
- **Triggering a hard Next.js page navigation on every Node click inside the Spatial Canvas.** Rejected because remounting the page destroys the React Flow viewport transform and turns smooth spatial panning along relationship lines into jarring page flashes; `history.pushState` + cached `node.json` preserves 60fps continuous camera motion while keeping shareable URLs and browser back/forward history exact.

## Consequences

- **#311** implements `src/tree/side-bubble-placement.ts` (with exhaustive geometric collision tests), extends `GraphTopology` + adds `GET /<tree-id>/node.json` and `GET /admin/api/trees/<tree-id>/nodes/<node-id>`, builds `<SpatialTreeCanvas />` unifying public reader, Preview, and Editor views, implements `shouldScrollCaptureWheel`, and deletes `ViewModeToggle`, `EditorViewToggle`, `MotionViewTogglePill`, and `.view-toggle-slot` from top headers.
- **#309** populates `themeColours: ExternalThemePreview` inside `GraphTopologyEdge` so external Portals and zoomed-in external links render in their target external Tree's colour scheme.
- Lazy media loading, zero-cookie public serving, and hidden-Tree invisibility remain 100% intact.
