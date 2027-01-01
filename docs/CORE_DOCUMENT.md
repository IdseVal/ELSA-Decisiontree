# Core Document — ELSA-Decisiontree V2.1

> Status: AGREED — 2027-01-01 (Version 2.1 architectural refinement, issue #306; builds on Version 2 clean-slate foundation, issue #281)
> Owner: Idse Val (`IdseVal`)
> Historical Version 1 baseline: preserved intact on git branch `version-1.x` (alongside `version-0.1` and `version-1.0`), with superseded V1 ADRs archived in `docs/adrs/v1-archive/`.

This document states the agreed product requirements, canonical domain vocabulary, non-negotiable invariants, and architectural pointers for **ELSA-Decisiontree Version 2.1**. Because all prior V1 server data was test data, Version 2+ begins from a clean architectural foundation (`elsa-graph/1`) with no lossless migration from V1 (`elsa-tree/1`..`/9`) required.

---

## 1. Purpose, Stakeholders, and Success Criteria

- **What it is:** A lightweight, vendor-neutral web application that lets ELSA labs and academic authors create, publish, interconnect, and share interactive **knowledge-graph decision trees** covering ethical, legal, and social aspects (ELSA) of AI systems.
- **Why:** To let AI developers, researchers, and legal practitioners quickly and accurately assess how legal, ethical, or social frameworks apply to their system through intuitive spatial exploration — zooming effortlessly between a full-fidelity bird's-eye view of the entire tree and a focused step inside **one unified Spatial Canvas** — while keeping primary sources and term definitions immediately at hand.
- **Stakeholders:** Owned by the **ELSA-Lab for sustainable food systems** at **Wageningen University & Research**, funded by **NWO** under the Dutch ELSA funding programme. Designed for multi-lab interoperability so other ELSA labs (e.g., defence AI, healthcare AI, sustainability, ethics) can author and publish their own Trees on the same deployment — including multi-lab collaborations — without code changes.
- **Success criteria:**
  1. **Decision utility:** A user can quickly and accurately qualify how a legal, ethical, or social framework (starting with the EU AI Act for agrifood AI systems) applies to their AI system, and share direct links to any step or cover page.
  2. **Findability:** Published Trees and their Nodes are optimally discoverable by search engines, dataset indexes (such as Google Dataset Search), and AI-assistant crawlers via `robots.txt`, `sitemap.xml`, `hreflang`, `schema.org` JSON-LD, `llms.txt`, and public dataset downloads.
  3. **Authoring accessibility:** Academics and domain experts who do not read or write JSON can author, collaborate on, style, lay out spatially, interconnect, and publish knowledge graphs entirely through the web Editor.

---

## 2. Target Users

- **End users (anonymous):** AI developers, researchers, and legal/policy practitioners exploring published Trees. End users have no accounts and are never tracked; no public route sets a cookie.
- **Creators & Collaborators (authenticated):** Domain experts across one or more ELSA labs with named accounts (`email` + `password`, associated with an optional **Lab**). Any active account may create Trees, edit Trees they own or collaborate on, and delete their own hidden Trees; Creators manage publishing, collaborators, handover, and deletion of their Trees.
- **Administrator (single master account):** Full permissions over all accounts, Labs, and every Tree (present and future, whoever created it). Bootstrapped from environment variables (`ELSA_ADMIN_EMAIL`, `ELSA_ADMIN_PASSWORD`).

---

## 3. Product Scope (Version 2.1)

### 3.1 Knowledge Graph Data Format (`elsa-graph/1`)

Authoritative contract: [docs/specs/tree-format.md](specs/tree-format.md) and `schemas/elsa-graph-1.json`.

- **Single JSON file per Tree (`tree.json`):** Stores the manifest, optional Starting Page, optional Theme, and `nodes` array in canonical UTF-8 JSON alongside optional flat `images/` and `theme/` folders. Written and read by tools; served byte-identically as a public dataset at `/<tree-id>/tree.json`.
- **Open-ended multilingual content:** Every user-facing text field is a localised mapping (`language tag -> string`) over the languages declared by the Tree manifest (first declared language = default). A Tree with one language (e.g., `nl` only) or languages outside `en`/`nl` loads without breaking.
- **Unbounded named outgoing relations:** Every step Node may hold **any number** (1 or more, no 5-step cap) of outgoing named `relations`, each carrying a localised label string and either:
  - a **local target** (`<node-id>`) in the same Tree, supporting multi-parent convergence and multi-node **cycles**, or
  - an **external cross-tree target** (`<tree-id>:<node-id>`) pointing into a Node of another creator's published Tree.
- **Side-bubble Options (`options`):** Explanation-only child Nodes opened in a Side-Bubble Overlay over the current Node without leaving the current step.
- **Explicit Terminal marker (`terminal`):** Ends a walk with the creator's own localised wording (usable for legal, ethical, or social domains — no fixed legal outcome enum).
- **Rich Node content:** Generous sanity-capped descriptions (10,000 counted characters for Nodes; 20,000 for Starting Pages; no rigid line cap), CommonMark rich-text subset, inline **Sources** (`legal`, `case-law`, `literature` with external URLs opened in a new tab), **Images** (first image = main image; remaining images = Carousel; mandatory `credit` attribution on every image), **Explainers** (hover/focus/tap definitions for marked terms in descriptions), and optional persisted **Canvas `position: { x, y }`** coordinates.
- **Theme travelling with the Tree (`theme`):** Optional logo (`light`, `dark`, `icon`, `alt`, `url`), up to two self-hosted WOFF2 font families (`body`, `heading`) with mandatory licence lines, seven semantic colour roles (`--elsa-*`), optional background image + opacity, and optional deterministic **Fourier thought-bubble shape (`bubbleShape`)**. Zero third-party runtime asset fetches.
- **Fresh V2 seed data:** A freshly authored EU AI Act Agrifood Legal AI knowledge graph (in `en` and `nl`, matching Regulation (EU) 2024/1689 with EUR-Lex citations, Starting Page, Sources, Explainers, Images, and named relations) paired with a small published companion seed tree linked via at least one real `<tree-id>:<node-id>` cross-tree relation.

### 3.2 Unified Seamless Spatial Canvas, Bigger Node Interior, Seamless Cross-Tree Routing, Starting Page & Fourier Bubbles

Authoritative contract: [docs/specs/application.md](specs/application.md) and `docs/adrs/ADR-281-*.md` (V2.1 revisions frozen by #306).

- **ONE Unified Seamless Spatial Canvas (zoomed in <-> zoomed out, NO top-bar mode toggle):**
  - Instead of two disconnected screens switched via a top-bar pill, each Tree renders on **one continuous zoomable/pannable spatial canvas** backed by the lazy full-fidelity topology projection `GET /<tree-id>/graph.json` plus on-demand `GET /<tree-id>/node.json?id=<node-id>` (never preloading full-resolution image blobs or all prose up front).
  - **Zoomed-out overview:** displays the entire tree in full fidelity — every Node's title, lazy-loaded main image, classic circle or Fourier silhouette, **auto-placed conflict-free side bubbles** (computed in unobstructed angular sectors by `src/tree/side-bubble-placement.ts` so they never collide with incoming or outgoing relationship paths), labelled directed relationship lines, and target-Tree-coloured external Portals.
  - **Click-to-zoom-in (focused Node):** clicking any Node (or opening `/<tree-id>/<node-id>` directly) smoothly zooms and centers into that Node, keeping its parents, children, and external Portals **oriented in the exact spatial direction/shape the creator dragged them into** and connected by **visible labelled relationship lines**. Clicking a related Node pans & zooms smoothly along the relationship line to it while updating the URL.
  - **Scroll-to-zoom-out with scroll-vs-zoom disambiguation:** when zoomed in on a Node, scrolling/pinching out (outside a scrollable description/Sources box) smoothly pulls the camera back out to the full-tree overview, while scrolling inside a long text box scrolls the text naturally without accidentally zooming out.
  - **Zero top-bar Bubble/Graph toggle:** the segmented Bubble View / Graph View mode toggle is removed from public and editor headers completely.
- **Bigger Node main text box (V2.1 three-zone interior in normal & editor views):**
  - Inside every Bubble and Side-Bubble Overlay, the **main image + title** sit compactly pinned at the **top** (collapsing empty image space on public text-only Nodes), **Sources** sit pinned at the **bottom** (with the Carousel strip anchored below the rim), and the **main description text box** expands (`flex-1 min-h-0`) to claim all remaining vertical room with smooth internal scrolling in **both normal reader view and Editor view**, while portalled Radix Explainer popovers remain unclipped at the document root.
- **Seamless cross-tree routing styled in the target external Tree's colour scheme (NO confirmation popup):**
  - The V2 cross-tree confirmation popup (`CrossTreeConfirmDialog`) is retired.
  - Every available external cross-tree link and Portal renders in **the target external Tree's own safe public colour scheme** (`ExternalThemePreview`: `background`, `surface`, `text`, `accent`, `accent-secondary` + WCAG foregrounds) alongside the target Tree's localised name, making external links visually unmistakable before click.
  - Clicking an available external link performs a fast live-availability re-check and navigates **directly and seamlessly** into the target Tree's Node and Theme while recording `<currentTreeId>:<currentNodeId>` in `?trail=` (`MAX_TRAIL_ENTRIES = 50`) so back-navigation returns cleanly.
  - If an external target Tree or Node is unpublished or deleted, the source Tree never breaks: the link displays a disabled *"External tree unavailable"* / *"Externe boom niet beschikbaar"* state, and back-navigation safely skips unavailable Trail ancestors without leaking hidden-tree existence.
- **Unique shareable links everywhere + Optional Starting Page (`startPage`):**
  - **Every Node** has a unique direct URL (`/<tree-id>/<node-id>`, plus `?lang=<tag>` when non-default) and a one-click **Share / Copy Link** button copying that exact canonical URL. Direct Node URLs always open zoomed straight onto that Node, bypassing any Starting Page.
  - **Optional Starting Page (`/<tree-id>`):** A non-bubble editorial cover page with large display title, generous scrollable rich text, optional cover image (with credit), attribution, its own unique shareable URL (`/<tree-id>`) + one-click Share button, and **one primary CTA button** whose localised label is customizable by the creator (defaulting to *"Start tree"* / *"Start boom"*). When `startPage` is disabled, `/<tree-id>` redirects (`307`) to `/<tree-id>/<root>`.
- **Parametric Fourier thought-bubble shape (`theme.bubbleShape`):** Default remains the classic round circle. When enabled with `{ seed, style: 'organic' | 'puffy' }`, a pure deterministic 4-harmonic polar Fourier generator produces identical SVG geometry in SSR and browser hydration with a mathematically guaranteed inscribed safe content area so text and scrollbars never clip.

### 3.3 Labs, Multi-Lab Collaborations & Overview Discovery

Authoritative contract: **[docs/specs/labs-and-discovery.md](specs/labs-and-discovery.md)** and **`docs/adrs/ADR-282-*.md`** *(frozen by issue #282)*.

- **Admin-managed Labs:** Administrator creates and manages Labs (name + uploaded logo image) stored in `ELSA_DATA_DIR`.
- **Account-to-Lab association:** Accounts carry an optional Lab association set by the administrator, displayed next to the author's name across admin views and public author mentions (strictly public display fields only — never emails or hashes).
- **Single-Lab and Multi-Lab collaboration logos:** Single-Lab Trees automatically display that Lab's logo at the top of their Overview panel; Multi-Lab Trees (collaborators across 2+ Labs) let the creator pick one participating Lab's logo or upload a custom collaboration collage logo.
- **Overview panels & multi-facet search/filters:** Redesigned Overview tiles (`/` and `/admin`) display the Lab/collaboration logo on top, title & summary, creator/author names beside Tree language badges, Lab badges, and tags, paired with composable filters for free-text search (`q`), Creator (`creator`), Associated Lab (`lab`), Content Language (`contentLang`, distinct from UI chrome `?lang`), and Tags (`tag`).

### 3.4 Visual Design System, Consistent Header, Context-Aware Back Button & Universal Start-Page-Grade Polish

Authoritative contract: **[docs/specs/design-system.md](specs/design-system.md)**, **`docs/adrs/ADR-283-v2-ui-design-system.md`**, and **`docs/adrs/ADR-306-consistent-header-and-back-navigation.md`**.

- **Core stack:** Tailwind CSS v4 (`@theme inline`, `--color-*: initial;`) + Radix UI / shadcn/ui (owned primitives in `src/components/ui/`) + `motion` (`motion/react`) with Motion Primitives micro-interactions (`<MotionConfig reducedMotion="user">`) + `@phosphor-icons/react` (`weight="light"`), mapped onto ELSA's `--elsa-*` theme tokens with `[data-editor-ui]` isolated in the default admin palette.
- **Consistent thicker Start-Page-grade Header across all routes:**
  - Unified thicker bar (`min-h-16` desktop / `min-h-14` mobile, translucent backdrop + soft hairline border) on public Overview (`/`), Starting Page (`/<tree-id>`), Unified Spatial Canvas (`/<tree-id>/<node-id>`), `/admin`, `/admin/account`, `/admin/accounts`, `/admin/labs`, `/admin/new`, `/admin/trees/*`, `/admin/preview/*`, and Login.
  - **Top-left clickable brand title (`ELSA Decisiontree`):** routes cleanly to `/` (main page) with **zero** back arrow embedded inside the header logo.
  - **Non-admin `/admin/account` navigation:** every authenticated header includes an explicit `Editor` (`/admin`) dashboard link for all signed-in accounts (admin and non-admin alike).
  - **Outer-right coloured Logout / Uitloggen:** always positioned as the outermost right-edge control whenever signed in, styled in a distinct danger-tinted pill passing WCAG 2.2 AA contrast.
- **Separate page top-left context-aware Back button (`<PageBackButton />`):**
  - Placed outside `<header>` in the **page top-left** on all sub-pages, routing strictly to the actual previous page/context via `src/navigation/back-context.ts` (preserving editor/admin context so editor and `/admin/account` users are never unexpectedly kicked back to the public website, with safe open-redirect & self-loop guards and deterministic fallbacks).
- **Universal Start-Page-grade styling:** Extends Double-Bezel elevation, typography, spacing, and tactile motion consistently across the **Login window**, **Editor side panels & sheets**, **Admin forms & lists**, and **Individual Tree Bubbles & Overlays**.
- **Zero third-party CDN fetches:** All fonts, icons, styles, and scripts are bundled or self-hosted.

### 3.5 Web Editor, Accounts, and Permissions

Authoritative contract: [docs/specs/application.md](specs/application.md) Sections 12–13.

- **Admin area (`/admin`):** Behind email + password login, with consistent header navigation between the public website (`Website` / `ELSA Decisiontree`) and `/admin` (`Editor`).
- **In-place Unified Spatial Canvas Editor (`/admin/trees/<tree-id>/...`):**
  - Edits Bubbles (with V2.1's expanded `flex-1 min-h-0` description box), Side-Bubble Overlays, Starting Page, and Theme in place with queued autosave (zero manual Save button).
  - Supports **unbounded outgoing relations** and a 3-tab target chooser: **New node**, **Existing node in this graph** (convergence & cycles), or **External tree node** (searchable published Trees & Nodes picker saving `<tree-id>:<node-id>`).
  - Runs on the **same Unified Spatial Canvas** as the public view: creators drag Nodes when zoomed out to persist `position: { x, y }` (with side bubbles moving out of edge paths live), click a Node to zoom smoothly into in-place Bubble editing (flushing pending autosaves first), and scroll out to shape the full graph — with zero top-bar mode toggle.
  - Offers **Preview** (`/admin/preview/<tree-id>/...`) for hidden Trees so creators inspect Starting Page and Unified Spatial Canvas exactly as readers will see them.
  - **To-do list is support only:** Advisory warnings (empty translations, unreachable nodes, sanity-limit warnings) guide authors but never block publishing or live updates of a published Tree. Only structural/safety blocking errors are refused (`422`).
  - **Editor UI isolation:** The Tree's Theme styles the Bubble/Start Page/Canvas preview, while `[data-editor-ui]` (header chrome, settings drawers, dialogs, to-do bubble) remains in the neutral default palette.

---

## 4. Explicit Non-Scope (Version 2.1)

- **No lossless V1 migration:** Legacy `elsa-tree/1`..`/9` converters are not carried in V2+ (V1 is preserved on branch `version-1.x`).
- **No end-user accounts, tracking, or analytics:** End users stay completely anonymous; no server-side user progress storage.
- **No external database server:** File-based atomic store under `ELSA_DATA_DIR` so the app runs on a plain Linux server with Node.js alone.
- **No editorial legal-review gate in code:** Content accuracy and legal review remain the domain author's responsibility outside the software.
- **No vendor lock-in or third-party runtime fetches:** No external CDNs, font hosts, or cloud-provider-specific services.

---

## 5. Canonical Domain Vocabulary

Use these exact terms across specs, ADRs, UI copy, and code:

| Term | Meaning |
|---|---|
| **Tree** | One loadable, publishable knowledge-graph dataset stored in `<tree-id>/tree.json` plus optional `images/` and `theme/`. |
| **Node** | One step, ending, or side-explanation in a Tree (`step`, `terminal`, or `explanation`). Every non-explanation Node has a unique direct URL `/<tree-id>/<node-id>`. |
| **Relation** | A directed, named outgoing edge from a `step` Node (`{ label, target }`). Unbounded count per Node; targets either a local `<node-id>` or an external `<tree-id>:<node-id>`. |
| **Cross-Tree Relation** | A Relation targeting `<tree-id>:<node-id>` in another published Tree. Styled in the target external Tree's colour scheme (`ExternalThemePreview`) and routes seamlessly on click with live availability verification (no confirmation popup). |
| **Portal** | The visual representation of a Cross-Tree Relation's external target on the Spatial Canvas, painted in the target Tree's palette (or disabled unavailable state if unpublished). |
| **Option** | A side-bubble link on a Node leading to an `explanation` Node in the same Tree, automatically placed in an unobstructed angular sector around the Bubble and opened in a Side-Bubble Overlay. |
| **Terminal** | A Node explicitly marked with `terminal: { label }` ending a walk in the author's own localised words. |
| **Starting Page** | Optional non-bubble editorial cover page (`startPage`) at `/<tree-id>` with title, scrollable rich text, optional cover image, customizable start CTA button, and unique Share link. |
| **Bubble** | The card/shape shell rendering one Node on the Spatial Canvas (classic round circle by default, or parametric Fourier thought bubble when `theme.bubbleShape` is set), structured into V2.1's three-zone flex interior (top image+title, expanded middle description box, bottom Sources). |
| **Spatial Canvas** | The single unified zoomable/pannable Tree canvas (`<SpatialTreeCanvas />`) transitioning smoothly between zoomed-in **Focused** reading and zoomed-out **Overview** via click and scroll/pinch (no top-bar mode toggle). |
| **Overlay** | Modal/sheet surface displaying an `explanation` Node (side-bubble) over the current Node without changing the URL. |
| **Explainer** | A Node-local (or Starting Page-local) term definition (`{ id, term, text }`) triggered by hover, focus, or tap on `[words](#id)` marks in rich text, rendered in a document-root Portal. |
| **Source** | An inline reference (`legal`, `case-law`, or `literature`) carrying a localised label and an external `http(s)` URL opened in a new tab, pinned at the bottom of the Bubble interior. |
| **Image** | A server-hosted picture in `images/` with mandatory accessible `description` and mandatory `credit` attribution. First Node Image = main image (top band); subsequent Images = Carousel (below rim). |
| **Trail** | Bounded ordered history (`<= 50`) of visited `<tree-id>:<node-id>` ancestors carried in `?trail=` for cross-tree back-navigation. |
| **Theme** | Per-Tree visual identity (`logo`, `fonts`, `colours`, `background-image`, `bubbleShape`) travelling with the Tree. |
| **Lab** | Admin-managed research group/institution with name and logo associated with Accounts and Trees (details in `docs/specs/labs-and-discovery.md`). |
| **Creator / Collaborator / Author** | Account roles on a Tree. Public **Authors** are the Creator and current Collaborators in first-joined order (display names only; never the Administrator). |
| **Draft / Published / Hidden / Preview** | A Tree's editable `draft.json`, its live public `tree.json`, an unpublished Tree absent from all public routes, and an authenticated admin preview of a hidden Draft. |

---

## 6. Legal, Privacy, Compliance, and Hosting Invariants

- **Licences:** Application code is licensed under **MIT** (`LICENSE`). Tree content (text, graph structure, author-created images) is licensed under **CC BY 4.0** (`CONTENT-LICENSE`, holder: Wageningen University & Research). Third-party images keep their own licence recorded in each Image's mandatory `credit`.
- **Mandatory disclaimer:** Every public page permanently displays a visible *"not legal advice"* disclaimer footer.
- **Zero cookies on public routes:** Public routes never set cookies, never read admin sessions, and never track visitors. Admin sessions use a single `HttpOnly`, `SameSite=Strict`, `Path=/admin` cookie (`Secure` over HTTPS).
- **Strict privacy boundary:** Public routes, public APIs (`tree.json`, `graph.json`, `node.json`), `sitemap.xml`, JSON-LD, and `llms.txt` may expose only published Tree content, public Author display names (never Administrator), and public Lab display fields — **never** email addresses, account IDs, password hashes, deactivated-account secrets, or hidden Tree existence.
- **Hidden-Tree invisibility:** Hidden Trees return identical `404` / unavailable responses to nonexistent Trees on every public route, dataset endpoint, graph topology endpoint, node detail endpoint, cross-tree resolution (emitting zero `themeColours` or titles), and findability document.
- **Server-side authorization:** Every write and admin read enforces authentication and per-Tree RBAC server-side inside both the route handler and the store seam.
- **Live data protection:** Deployments push code only and never overwrite, restore, or delete live `ELSA_DATA_DIR` data; pre-swap snapshots protect live deployments.
- **Interoperability & resilience:** Any valid third-party `elsa-graph/1` Tree (single-language or non-`en`/`nl`) renders without error. Unpublished or deleted external cross-tree targets degrade gracefully to an explicit unavailable badge without breaking the source Tree.
- **Lazy media loading:** The Spatial Canvas never loads all image bytes or full descriptions of a Tree up front; `graph.json` carries only lightweight metadata and relative image filenames rendered with `loading="lazy"`, while focused Node bodies load on demand via SSR / `node.json`.

---

## 7. V2.1 Specification Map

| Document | Scope & Authority |
|---|---|
| `docs/CORE_DOCUMENT.md` | Product vision, scope, canonical domain vocabulary, and non-negotiable invariants (this document). |
| `docs/specs/tree-format.md` | `elsa-graph/1` JSON format, JSON Schema contract (`schemas/elsa-graph-1.json`), relaxed ceilings, canonical byte form, and validity rules. |
| `docs/specs/application.md` | V2.1 runtime architecture: URLs, consistent header & context-aware back navigation, seamless target-Tree-coloured cross-tree routing, Starting Page, V2.1 three-zone Bubble interior, Fourier shape algorithm, Unified Spatial Canvas & conflict-free side-bubble placement, Theme delivery, Editor, Store, Security, Findability, and Formal Verification Model. |
| `docs/specs/labs-and-discovery.md` | Labs storage & APIs, Account-to-Lab association, multi-lab collaboration logos, Overview tiles, and multi-facet search/filters *(owned by #282)*. |
| `docs/specs/design-system.md` | Tailwind CSS v4, Radix UI / shadcn/ui primitives, Motion Primitives choreography, `--elsa-*` token bridge, V2.1 consistent thicker header & outer-right Logout, universal Start-Page-grade surface standards, and accessibility *(owned by #283, extended by #306)*. |
| `docs/adrs/ADR-281-*.md`, `ADR-282-*.md`, `ADR-283-*.md`, `ADR-306-*.md` | Boundary decisions and rejected alternatives for the V2 / V2.1 architecture (superseded V2 ADRs overwritten cleanly in place by #306). |
