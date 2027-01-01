# Application Contracts — ELSA-Decisiontree V2.1

> Status: FROZEN — 2027-01-01 (Version 2.1 refinement, issue #306; builds on Version 2 clean-slate foundation, issue #281)
> Companion specifications:
> - Knowledge graph data format: `docs/specs/tree-format.md` (`elsa-graph/1`)
> - Labs, multi-lab collaboration logos & overview discovery: `docs/specs/labs-and-discovery.md` *(owned by #282)*
> - Design system, Tailwind v4, Radix/shadcn, Motion Primitives & V2.1 Start-Page-grade surfaces: `docs/specs/design-system.md` *(owned by #283, extended by #306)*
> - Historical Version 1 contracts & ADRs: git branch `version-1.x` and `docs/adrs/v1-archive/`

This document freezes the runtime architecture, module seams, TypeScript contracts, URL grammar, seamless cross-tree navigation semantics, Starting Page, V2.1 three-zone Bubble interior, parametric Fourier bubble generator, Unified Seamless Spatial Canvas, conflict-free side-bubble placement, consistent header & context-aware back navigation, security/privacy boundaries, findability contracts, and formal verification model for **ELSA-Decisiontree Version 2.1**.

---

## 1. Framework, Rendering, and Runtime Invariants

- **Runtime:** Next.js 16 (App Router, `output: "standalone"`), React 19, TypeScript (strict), Node.js `>= 22.18`.
- **Vendor neutrality:** Runs on a plain Linux server with Node.js alone — no external database server, no cloud-provider-specific services, and **zero third-party runtime fetches** (no CDN fonts, icons, scripts, or images).
- **Environment variables (`src/config.ts`):**
  - `ELSA_DATA_DIR` (required): writable data directory holding trees, accounts, sessions, and labs. Production refuses to start if unset or unwritable; `next dev` creates it if missing.
  - `ELSA_ADMIN_EMAIL` & `ELSA_ADMIN_PASSWORD` (required on first start; reconciled on every start): bootstraps or rotates the single Administrator account credential.
  - `ELSA_BASE_URL` (optional; strongly recommended in production): bare public origin (`https://elsa.example.org`, no path/query/fragment) used for canonical links, `sitemap.xml`, `robots.txt`, JSON-LD, and `llms.txt`. Falls back to validated request origin when unset.
  - `ELSA_SEED_DIR` (optional; defaults to `trees/`): read only on first start when `<ELSA_DATA_DIR>/trees/` does not exist yet.
- **Live data protection:** Releases push application code only and never overwrite, restore, or delete live `ELSA_DATA_DIR` contents. Production swaps take a snapshot of `ELSA_DATA_DIR` first (`deploy/shared-box/snapshot.sh`).
- **Permanent legal disclaimer:** Every public page permanently renders a visible *"not legal advice"* disclaimer footer.

---

## 2. Data Directory and Store (`src/store/`)

`src/store/` is the single filesystem seam for `ELSA_DATA_DIR`. Route handlers and Server Components access data solely through the `Store` interface; `src/tree/` knows nothing of `ELSA_DATA_DIR`.

### 2.1 Directory Layout

```text
<ELSA_DATA_DIR>/
  lock                        PID of the owning server process (single process per data dir)
  accounts.json               Account records (email, scrypt hash, name, labId, active, administrator)
  sessions.json               Active admin sessions (SHA-256 token hashes + expiry timestamps)
  labs.json                   Admin-managed Labs (contract in docs/specs/labs-and-discovery.md)
  labs/<lab-id>/<file>        Uploaded Lab logo images (contract in docs/specs/labs-and-discovery.md)
  trees/
    <tree-id>/
      tree.json               Published elsa-graph/1 copy (present iff Tree is published)
      draft.json              Editable elsa-graph/1 working copy
      meta.json               Roles (creator, collaborators, joined), timestamps, publishCount, revision, panelLogo
      images/<file>           Node images & Starting Page cover image
      theme/<file>            Logo, icon, WOFF2 fonts, background image
```

### 2.2 Atomicity, Concurrency, and Clean-Slate Startup

- **Single-process lock:** Startup acquires `lock` (taking over stale locks from dead PIDs; refusing to start if another live PID holds it) and cleans leftover `*.tmp` artifacts.
- **Atomic writes:** Every JSON and asset write writes to `<target>.tmp` and atomically renames into place (`src/store/write.ts`). Writes to any Tree serialize through that Tree's in-memory FIFO queue.
- **First-start seeding:** When `trees/` does not yet exist, valid `elsa-graph/1` seed folders from `ELSA_SEED_DIR` are staged and imported as published Trees owned by the Administrator.
- **Clean-slate V2 format:** The store reads **`elsa-graph/1` only** — obsolete V1 `elsa-tree/4..9` startup migration converters are removed. One invalid Tree at startup is recorded in `store.refused()` and not served; it never blocks valid Trees from serving.

### 2.3 `Store` Public & Admin Seam (`src/store/index.ts`)

```ts
export interface Store {
  /** Servable published Tree, or null for hidden, refused, unknown, or reserved id. */
  published(id: string): Tree | null
  /** Every servable published Tree id, sorted lexicographically. */
  publishedIds(): TreeId[]
  /** Public Author display names in first-joined order (never Administrator, never emails); [] if not served. */
  authors(id: string): string[]
  /** Live cross-tree target lookup against servable published Trees ONLY (includes safe ExternalThemePreview when available). Never throws or leaks hidden Trees. */
  resolveCrossTreeTarget(ref: { treeId: TreeId; nodeId: NodeId }): CrossTreeResolution
  /** Lightweight full-fidelity GraphTopology projection for a servable published Tree, or null if not served. */
  graphTopology(id: string): GraphTopology | null
  /** Single-Node detail payload (Node + its option asides + resolved externalTargets) for zero-reload Spatial Canvas zoom-in; null if hidden/unknown. */
  nodeDetail(treeId: string, nodeId: string): Promise<NodeDetailPayload | null>
  /** Published Trees refused at startup due to blocking validation errors. */
  refused(): Refused[]
  /** Updates the in-memory served set atomically on publish, unpublish, delete, or live autosave. */
  swap(id: string, tree: Tree | null): void
  accounts: Accounts
  sessions: Sessions
  loginLimit: LoginLimit
  drafts: Drafts
  /** Labs store seam defined in docs/specs/labs-and-discovery.md (#282 / #285). */
}
```

---

## 3. Languages, Chrome, and Fallback (`src/chrome.ts`)

### 3.1 Language Resolution Rule

- **UI chrome languages:** `CHROME_LANGUAGES = ['en', 'nl'] as const`, stored as strongly typed `Record<ChromeLanguage, Chrome>` so a missing translation is a TypeScript compile error.
- **Tree pages (`/<tree-id>`, `/<tree-id>/<node-id>`):**
  - Content language = requested `?lang` if declared in `tree.manifest.languages`, otherwise `tree.manifest.defaultLanguage`.
  - `<html lang>` is set to the **content language**.
  - UI chrome uses the content language when it is in `CHROME_LANGUAGES`, otherwise falls back to `'en'` without affecting Tree content.
- **Overview, Admin, and 404 pages:**
  - Language = requested `?lang` if in `CHROME_LANGUAGES`, otherwise `'en'`.
  - `<html lang>` is set to that chrome language.

### 3.2 V2 / V2.1 Chrome Keys (`en` and `nl`)

In addition to retained core keys (sources, options, images, enlarge, close, credit, share, copied, copyFailed, disclaimer, auth/editor chrome), V2.1 freezes these exact `Chrome` keys (and **retires** V2's popup-only `crossTreeConfirmTitle`, `crossTreeConfirmBody`, `crossTreeContinue` and two-mode toggle `bubbleView`, `graphView`, `graphViewSwitch`):

| Key | Type | English (`en`) | Dutch (`nl`) |
|---|---|---|---|
| `brandTitle` | `string` | `"ELSA Decisiontree"` | `"ELSA Decisiontree"` |
| `back` | `string` | `"Back"` | `"Terug"` |
| `backTo` | `(destination: string) => string` | `` `Back to ${destination}` `` | `` `Terug naar ${destination}` `` |
| `startTree` | `string` | `"Start tree"` | `"Start boom"` |
| `crossTreeUnavailable` | `string` | `"External tree unavailable"` | `"Externe boom niet beschikbaar"` |
| `crossTreeRelationHint` | `(targetTreeTitle: string) => string` | `` `Opens another decision tree: ${targetTreeTitle}` `` | `` `Opent een andere beslisboom: ${targetTreeTitle}` `` |
| `fitGraph` | `string` | `"Fit whole graph"` | `"Hele grafiek tonen"` |
| `centerCurrentNode` | `string` | `"Center current step"` | `"Huidige stap centreren"` |
| `toggleMinimap` | `string` | `"Toggle minimap"` | `"Minikaart tonen/verbergen"` |
| `searchInGraph` | `string` | `"Jump to step…"` | `"Ga naar stap…"` |
| `sideBubblesCount` | `(n: number) => string` | `` n === 1 ? '1 side bubble' : `${n} side bubbles` `` | `` n === 1 ? '1 zijbubbel' : `${n} zijbubbels` `` |
| `bubbleShape` | `string` | `"Bubble shape"` | `"Bubbelvorm"` |
| `bubbleShapeCircle` | `string` | `"Classic circle (default)"` | `"Klassieke cirkel (standaard)"` |
| `bubbleShapeCustom` | `string` | `"Custom seed shape"` | `"Aangepaste vorm op basis van seed"` |
| `bubbleShapeSeed` | `string` | `"Shape seed"` | `"Vorm-seed"` |
| `bubbleShapeRandomize` | `string` | `"Randomize seed"` | `"Willekeurige seed"` |
| `bubbleShapeStyle` | `string` | `"Contour style"` | `"Vormstijl"` |
| `bubbleShapeOrganic` | `string` | `"Organic"` | `"Organisch"` |
| `bubbleShapePuffy` | `string` | `"Puffy cloud"` | `"Wolkachtig"` |
| `startPage` | `string` | `"Starting page"` | `"Startpagina"` |
| `enableStartPage` | `string` | `"Enable starting page"` | `"Startpagina inschakelen"` |
| `disableStartPage` | `string` | `"Disable starting page"` | `"Startpagina uitschakelen"` |
| `startPageButtonLabel` | `string` | `"Start button label"` | `"Tekst op startknop"` |
| `startPageCoverImage` | `string` | `"Cover image"` | `"Omslagafbeelding"` |
| `relationTargetNew` | `string` | `"New node"` | `"Nieuwe stap"` |
| `relationTargetExisting` | `string` | `"Existing node"` | `"Bestaande stap"` |
| `relationTargetExternal` | `string` | `"External tree"` | `"Externe boom"` |
| `chooseExternalTree` | `string` | `"Choose a published tree"` | `"Kies een gepubliceerde boom"` |
| `chooseExternalNode` | `string` | `"Choose a step in that tree"` | `"Kies een stap in die boom"` |
| `noExternalTrees` | `string` | `"No other published trees available."` | `"Geen andere gepubliceerde bomen beschikbaar."` |

*(Note: `siteTitle` (`"ELSA decision trees"` / `"ELSA-beslisbomen"`) remains dedicated to `<title>` metadata and `llms.txt` H1 so findability contracts stay byte-identical; `brandTitle` (`"ELSA Decisiontree"`) is the clickable top-left header wordmark across all routes. Labs and multi-facet overview filter chrome keys remain frozen in `docs/specs/labs-and-discovery.md`.)*

---

## 4. URL Grammar, Shareable Links, and Cross-Tree Trail (`src/url.ts`)

### 4.1 Route Table

| Route | Response & Behaviour |
|---|---|
| `GET /` | Public Overview of published Trees (multi-facet query params `?q=&creator=&lab=&contentLang=&tag=` in `docs/specs/labs-and-discovery.md`, plus `?lang=<chromeLang>`). |
| `GET /<tree-id>` | If `manifest.startPage` is **present**: `200 OK` rendering the non-bubble Starting Page (`<StartPage />`). If `startPage` is **absent**: `307 Temporary Redirect` to `/<tree-id>/<root>` (preserving non-default `?lang`). `307` (never `301`/`308`) ensures browsers never cache a permanent redirect if the creator later enables `startPage`. |
| `GET /<tree-id>/<node-id>` | Always `200 OK` opening the Unified Spatial Canvas zoomed directly into `<node-id>` (`cameraMode: 'focused'`, bypassing `startPage` even when enabled). Optional `?lang=<tag>` selects content language; optional `?trail=...` carries back-navigation history. Legacy `?view=graph` bookmarks are tolerated gracefully by initializing the camera in `overview` state, though no UI control emits `?view=graph`. |
| `GET /<tree-id>/tree.json` | Byte-identical published `elsa-graph/1` file (Section 15). |
| `GET /<tree-id>/graph.json` | Lightweight full-fidelity `GraphTopology` JSON for the Unified Spatial Canvas (Section 5.3). |
| `GET /<tree-id>/node.json?id=<node-id>` | On-demand single-Node `NodeDetailPayload` (full description, Sources, Explainers, Images, option asides, and live external targets) for zero-reload zoom-in transitions inside `<SpatialTreeCanvas />` (Section 5.3). |
| `GET /<tree-id>/images/<file>` | Image file referenced by a Node or `startPage.image` of the published Tree. |
| `GET /<tree-id>/theme/<file>` | Theme file referenced by `manifest.theme` of the published Tree. |
| `GET /schemas/elsa-graph-1.json` | Published JSON Schema (MIT licence). |
| `GET /labs/<lab-id>/<file>` | Public Lab logo image (contract in `docs/specs/labs-and-discovery.md`). |
| `GET /robots.txt`, `/sitemap.xml`, `/llms.txt` | Findability documents (Section 16). |
| `GET /admin`, `/admin/**` | Authenticated Admin area, Editor (`/admin/trees/<tree-id>` and `/admin/trees/<tree-id>/<node-id>`), Preview (`/admin/preview/<tree-id>` and `/admin/preview/<tree-id>/<node-id>`), Accounts, Labs, and JSON APIs (`/admin/api/**`). All carry `X-Robots-Tag: noindex, nofollow` and `Cache-Control: no-store`. |

### 4.2 Reserved Top-Level Tree IDs

```ts
export const RESERVED_TREE_IDS = ['admin', 'api', 'images', 'labs', 'login', 'schemas', 'theme'] as const
```

Any Tree directory named after a reserved word is refused at import and startup (`V-DIR` / reserved check).

### 4.3 Unique Shareable URLs and One-Click Share Button

- **Every Node** has a unique canonical URL:
  - Default language: `https://<origin>/<tree-id>/<node-id>`
  - Non-default language: `https://<origin>/<tree-id>/<node-id>?lang=<tag>`
- **Every enabled Starting Page** has its own unique canonical URL:
  - Default language: `https://<origin>/<tree-id>`
  - Non-default language: `https://<origin>/<tree-id>?lang=<tag>`
- **One-click Share / Copy Link button:**
  - Present in the chrome bar of every Node page AND every Starting Page.
  - Copies the clean unique canonical URL above — **never** includes `?trail=`, `?view=`, or `?from=`.
  - Writes via `navigator.clipboard.writeText(url)` with instant tactile confirmation (`copied`, announced in `aria-live="polite"`); falls back cleanly to an inline selectable URL field (`copyFailed`) if clipboard access is blocked.

### 4.4 Cross-Tree Trail Grammar (`?trail=`)

To support seamless back-navigation across Trees without cookies or server-side sessions while keeping pathnames strictly `/<tree-id>/<node-id>`:

- **Format:** `?trail=<tree-1>:<node-1>,<tree-2>:<node-2>,...` (ordered oldest-to-newest).
- **Bounded length:** `MAX_TRAIL_ENTRIES = 50`. Pushing a new entry when `trail.length === 50` evicts index `0` (oldest ancestor) so cycles can never cause unbounded URL growth.
- **Parsing (`parseTrailParam`):**
  - Splits on `,`, validates each entry strictly against `^[a-z0-9]+(-[a-z0-9]+)*:[a-z0-9]+(-[a-z0-9]+)*$` (each half `<= 64` chars), drops any malformed entries, and keeps the last 50 valid entries.
  - **Resilience rule:** Malformed, nonexistent, or unpublished entries in `?trail=` **never** cause the current live Node page to return 404. They are skipped safely during back-target resolution (Section 10.3).

### 4.5 Language Rewrite and Request Path Header (`src/proxy.ts`)

`next.config.ts` rewrites incoming requests internally into the `[lang]` route segment from `?lang` (using a sentinel segment when `?lang` is absent) so the App Router passes the requested language cleanly to Server Components and layouts. `src/proxy.ts` records the original public pathname + search on `x-elsa-request-path` (overwriting any client-supplied value) and attaches `ADMIN_HEADERS` to every `/admin` response.

### 4.6 Consistent Header Bar and Context-Aware Page Back Button (`src/navigation/back-context.ts`)

Authoritative ADR: `docs/adrs/ADR-306-consistent-header-and-back-navigation.md` and `docs/specs/design-system.md` Section 10.

- **One consistent thicker Start-Page-grade header across every route** (`/`, `/<tree-id>`, `/<tree-id>/<node-id>`, `/admin`, `/admin/account`, `/admin/accounts`, `/admin/labs`, `/admin/new`, `/admin/trees/*`, `/admin/preview/*`, and `<LoginPage />`):
  - **Top-left:** clickable brand link (`ELSA Decisiontree`, `data-brand-home=""`) routing to `/` (preserving non-default chrome `?lang`). On Tree pages, the Tree's `<Logo />` / Tree title sits to the right of a subtle hairline divider. **Zero** back arrow inside `<header>`.
  - **Authenticated navigation:** Every signed-in header (admin and non-admin alike) includes an explicit `Editor` (`/admin`) dashboard link beside `Account` (`/admin/account`), admin-only `Accounts` (`/admin/accounts`) and `Labs` (`/admin/labs`), and `Website` (`/`), guaranteeing non-admin users on `/admin/account` an intuitive one-click return to `/admin`.
  - **Outer-right coloured Logout (`data-logout-button=""`):** Whenever signed in, `<LogoutButton />` is strictly the **final element on the outer right edge** of `<header>`, styled as a distinct danger-tinted pill (`bg-elsa-wash-danger border-elsa-danger/35 text-elsa-danger-read`, WCAG AA contrast).
- **Separate page top-left context-aware Back button (`<PageBackButton />`, `data-page-back=""`):**
  - Mounted **outside `<header>`** in the **page top-left** on all sub-pages (absent on `/` and `/admin` root entry pages).
  - Backed by the pure module `src/navigation/back-context.ts` (`sanitizeReturnPath`, `withFromParam`, `resolvePageBackTarget`):
    - Rejects non-relative URLs (`//`, protocols, backslashes, control chars), `/admin/api/**`, and same-pathname language-switch self-loops.
    - Enforces route-context boundaries: on `/admin/**` sub-pages (`account`, `accounts`, `labs`, `new`, `trees/*`), only `/admin/**` return paths are accepted (so editor/account users return to their previous editor step or `/admin` and are **never** unexpectedly kicked back to the public website `/`).
    - Propagates `?from=<encoded-current-path>` on admin/editor sub-page navigation links so Back works deterministically across refreshes, language toggles, and zero-JS browsers.
    - On public Tree Canvas pages (`/<tree-id>/<node-id>`), prioritizes live `?trail=` ancestor -> Starting Page (at `root` when enabled) -> validated public previous path (e.g. filtered Overview) -> `/` overview fallback.

---

## 5. Loader Seam, Strict Discriminated Types, and Graph Topology API

### 5.1 Strict TypeScript Types (`src/tree/types.ts`)

Invalid states are made unrepresentable through branded IDs and discriminated unions:

```ts
export type TreeId = string & { readonly __brand: 'TreeId' }
export type NodeId = string & { readonly __brand: 'NodeId' }
export type LanguageTag = string & { readonly __brand: 'LanguageTag' }

export type LocalisedText = Record<string, string>

export type RelationTarget =
  | { readonly kind: 'local'; readonly nodeId: NodeId }
  | { readonly kind: 'external'; readonly treeId: TreeId; readonly nodeId: NodeId; readonly ref: `${TreeId}:${NodeId}` }

export interface Relation {
  readonly label: LocalisedText
  readonly target: RelationTarget
}

export interface ExternalThemePreview {
  readonly background: string
  readonly surface: string
  readonly text: string
  readonly accent: string
  readonly 'accent-secondary': string
  readonly onAccent: string
  readonly onAccentSecondary: string
}

export type CrossTreeResolution =
  | {
      readonly status: 'available'
      readonly treeId: TreeId
      readonly nodeId: NodeId
      readonly treeTitle: LocalisedText
      readonly nodeTitle: LocalisedText
      readonly languages: readonly LanguageTag[]
      readonly defaultLanguage: LanguageTag
      readonly themeColours: ExternalThemePreview
    }
  | {
      readonly status: 'unavailable'
      readonly treeId: TreeId
      readonly nodeId: NodeId
      readonly reason: 'tree-not-found' | 'node-not-found'
    }

export interface CanvasPosition {
  readonly x: number
  readonly y: number
}

export type BubbleShapeStyle = 'organic' | 'puffy'

export interface BubbleShapeConfig {
  readonly seed: number
  readonly style: BubbleShapeStyle
}

export interface StartPageImage {
  readonly file: string
  readonly description: LocalisedText
  readonly credit: string
}

export interface StartPage {
  readonly title: LocalisedText
  readonly description: LocalisedText
  readonly buttonLabel?: LocalisedText
  readonly image?: StartPageImage
  readonly explainers: readonly Explainer[]
}

export interface TerminalMarker {
  readonly label: LocalisedText
}

export interface NodeBase {
  readonly id: NodeId
  readonly title: LocalisedText
  readonly description: LocalisedText
  readonly metadata: Metadata
  readonly position?: CanvasPosition
  readonly sources: readonly Source[]
  readonly images: readonly Image[]
  readonly options: readonly Option[]
  readonly explainers: readonly Explainer[]
}

export type StepNode = NodeBase & {
  readonly kind: 'step'
  readonly relations: readonly [Relation, ...Relation[]]
}

export type TerminalNode = Omit<NodeBase, 'options'> & {
  readonly kind: 'terminal'
  readonly options: readonly []
  readonly terminal: TerminalMarker
}

export type ExplanationNode = NodeBase & {
  readonly kind: 'explanation'
}

export type DraftEmptyNode = NodeBase & {
  readonly kind: 'draft-empty'
  readonly relations: readonly []
}

export type Node = StepNode | TerminalNode | ExplanationNode
export type DraftNode = StepNode | TerminalNode | ExplanationNode | DraftEmptyNode
```

- Every consumer of `Relation.target` switches exhaustively on `target.kind` (`'local' | 'external'`).
- Every consumer of `Node` switches exhaustively on `node.kind` (`'step' | 'terminal' | 'explanation'`, plus `'draft-empty'` on drafts/served drafts).
- `CrossTreeResolution.reason` distinguishes only `'tree-not-found' | 'node-not-found'` — hidden Trees and nonexistent Trees both report `'tree-not-found'` (no existence oracle).

### 5.2 Loader Seam (`src/tree/loader.ts`)

`openTree(dir)` reads and validates `tree.json` once and exposes:
- `id: TreeId`, `manifest: Manifest` (including optional `startPage` and `theme.bubbleShape`)
- `getNode(id: string): Promise<Node | null>`
- `getTitle(id: string): LocalisedText | null`
- `nodeIds(): NodeId[]`
- `lastModified: Date | null`, `filePath: string`
- `imagePath(file: string): string | null` (covers both `nodes[*].images[*].file` and `manifest.startPage?.image?.file`)
- `themePath(file: string): string | null`

`openTree(dir, { draft: true })` returns `Draft` (adding `advisory: Violation[]`, `referrers(id: NodeId): NodeId[]`, and draft `imagePath` allowing unattached uploads in the Editor).

### 5.3 Full-Fidelity Lazy Graph Topology (`GET /<tree-id>/graph.json`) & Single-Node Detail Seam (`GET /<tree-id>/node.json`)

To render the entire Tree in full visual fidelity on the Unified Spatial Canvas without ever preloading 10,000-character descriptions, Sources, Explainers, or hundreds of full-resolution image blobs up front:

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

export type GraphTopologyExternalTarget =
  | {
      readonly kind: 'external'
      readonly treeId: TreeId
      readonly nodeId: NodeId
      readonly ref: `${TreeId}:${NodeId}`
      readonly status: 'available'
      readonly treeTitle: LocalisedText
      readonly nodeTitle: LocalisedText
      readonly languages: readonly LanguageTag[]
      readonly defaultLanguage: LanguageTag
      readonly themeColours: ExternalThemePreview
    }
  | {
      readonly kind: 'external'
      readonly treeId: TreeId
      readonly nodeId: NodeId
      readonly ref: `${TreeId}:${NodeId}`
      readonly status: 'unavailable'
    }

export interface GraphTopologyEdge {
  readonly id: string // deterministic `${source}:${index}`
  readonly source: NodeId
  readonly index: number
  readonly label: LocalisedText
  readonly target: { readonly kind: 'local'; readonly nodeId: NodeId } | GraphTopologyExternalTarget
}

export interface GraphTopology {
  readonly format: 'elsa-graph-topology/1'
  readonly treeId: TreeId
  readonly languages: readonly LanguageTag[]
  readonly defaultLanguage: LanguageTag
  readonly root: NodeId
  readonly hasStartPage: boolean
  readonly title: LocalisedText
  readonly bubbleShape?: BubbleShapeConfig
  readonly nodes: readonly GraphTopologyNode[]
  readonly edges: readonly GraphTopologyEdge[]
}

export interface NodeDetailPayload {
  readonly format: 'elsa-graph-node/1'
  readonly treeId: TreeId
  readonly node: Node | DraftNode
  readonly asides: Readonly<Record<NodeId, ExplanationNode>>
  readonly externalTargets: Readonly<Record<string, CrossTreeResolution>>
}
```

- **Included Nodes & Lazy Images:** All non-explanation Nodes (`step`, `terminal`, and `draft-empty` in drafts) in file order. `explanation` Nodes remain excluded from the top-level node list; each host Node's `options` array supplies lightweight side-bubble titles and optional relative `mainImageFile` filenames rendered lazily (`loading="lazy" decoding="async"`). Full descriptions, Sources, Explainers, secondary Carousel images, and `explanation` Node bodies are excluded from `graph.json`.
- **Public topology endpoint (`GET /<tree-id>/graph.json`):**
  - Serves `GraphTopology` for servable published Trees only; returns `404` for hidden, refused, or unknown Trees.
  - Headers: `Content-Type: application/json; charset=utf-8`, `Cache-Control: public, max-age=60`, `Access-Control-Allow-Origin: *`, `X-Content-Type-Options: nosniff`. Never sets a cookie.
- **Public on-demand Node detail endpoint (`GET /<tree-id>/node.json?id=<node-id>`):**
  - Serves `NodeDetailPayload` for any servable published Tree's non-explanation Node (returning `404` for hidden, refused, or unknown Trees or missing/invalid `id`), using the same public cacheable zero-cookie JSON headers. Initial SSR load of `/<tree-id>/<node-id>` passes `initialNodePayload` directly as props so first paint requires zero extra fetch; clicking another Node on the canvas fetches `node.json?id=<target>` lazily and caches it in memory.
- **Admin draft equivalents (`GET /admin/api/trees/<tree-id>/graph` & `GET /admin/api/trees/<tree-id>/nodes/<node-id>`):**
  - Require authenticated session + `'read'` permission on `<tree-id>` and carry `ADMIN_HEADERS` (`noindex, nofollow`, `no-store`).
  - Emit the identical `GraphTopology` and `NodeDetailPayload` contracts from `draft.json`, so `<SpatialTreeCanvas />` operates over one unified data interface across Public View, Preview, and Editor.

### 5.4 Read-Only External Target Picker API (Editor Cross-Tree Chooser)

Used by the Tree Editor's relation target chooser (#291) so any creator can link to a Node in any other creator's **published** Tree without exposing hidden drafts or private account fields:

- **`GET /admin/api/external-targets?exclude=<tree-id>`** (authenticated active account; `ADMIN_HEADERS`):
  - Lists every **servable published** Tree (excluding `exclude` when given), sorted by `treeId`:
  ```ts
  export interface ExternalTargetTree {
    readonly treeId: TreeId
    readonly title: LocalisedText
    readonly languages: readonly LanguageTag[]
    readonly defaultLanguage: LanguageTag
    readonly authors: readonly string[] // public display names only
    readonly labs: readonly { readonly id: string; readonly name: string }[] // public Lab summaries from #282/#285; [] if none
    readonly nodeCount: number // count of non-explanation Nodes
  }
  // Response: { trees: ExternalTargetTree[] }
  ```
- **`GET /admin/api/external-targets/<tree-id>/nodes`** (authenticated active account; `ADMIN_HEADERS`):
  - Returns `404` if `<tree-id>` is not a servable published Tree (never leaks hidden drafts!).
  - Returns all non-explanation Nodes (`step` and `terminal`) in file order:
  ```ts
  export interface ExternalTargetNode {
    readonly nodeId: NodeId
    readonly kind: 'step' | 'terminal'
    readonly title: LocalisedText
  }
  // Response: { treeId: TreeId; title: LocalisedText; languages: LanguageTag[]; defaultLanguage: LanguageTag; nodes: ExternalTargetNode[] }
  ```

---

## 6. Optional Starting Page (`startPage`)

- **Presentation:** A spacious, non-bubble editorial cover layout at `/<tree-id>` (not enclosed in a Bubble or Fourier contour; natural document vertical scroll; comfortable reading measure ~65–72ch).
- **Content hierarchy:**
  1. Unified thicker header bar (`ADR-306`): clickable `ELSA Decisiontree` brand link (`/`), Tree logo (from Theme), public Author mention, language switcher, **one-click Share / Copy Link button** copying `/<tree-id>` (with non-default `?lang`), and `Editor` button — with the separate context-aware `<PageBackButton />` placed cleanly at page top-left below the header.
  2. Optional cover image (`startPage.image`), clickable to open Enlarged View displaying accessible `description` and mandatory `credit`.
  3. Large editorial display title (`startPage.title`), participating Lab/Author attribution.
  4. Scrollable rich-text introduction (`startPage.description`), supporting the CommonMark subset and optional portalled Explainer popovers (`startPage.explainers`).
  5. **Exactly one primary CTA button** displaying `startPage.buttonLabel[lang]` when provided, or chrome `startTree` (*"Start tree"* / *"Start boom"*) when omitted. Clicking enters `/<tree-id>/<root>` (preserving non-default `?lang`).
  6. Permanent *"not legal advice"* disclaimer footer.
- **Theming:** Styled with the Tree's Theme (`--elsa-*` colours, custom fonts, optional background image + opacity).
- **Direct Node bypass:** Opening `/<tree-id>/<node-id>` directly always opens the Unified Spatial Canvas zoomed straight onto that Node (`cameraMode: 'focused'`) and never redirects back to the Starting Page.

---

## 7. Focused Node Bubble Interior, Bigger Main Text Box, and Unbounded Relations

Authoritative ADR: `docs/adrs/ADR-281-scroll-limits-and-bubble-interior.md`.

### 7.1 V2.1 Three-Zone Flex Bubble & Side-Bubble Overlay Interior

Inside `<BubbleShape />`'s safe content area (`safeInsetPct` when Fourier shape is active, or the circular inscribed box by default) — and inside every Side-Bubble Overlay — `<Interior />` renders a strict vertical three-zone flex column (`display: flex; flex-direction: column; height: 100%; min-height: 0;`) giving the main text box maximum vertical room in **both normal reader view and Editor view**:

1. **Top Zone (`shrink-0`, `data-bubble-zone="top"`):**
   - Pinned cleanly at the top edge: compact **main image** (`images[0]`, `<= 14%` of interior height on desktop, clickable for Enlarged View; collapses cleanly with zero empty spacer void when a public Node has no images) immediately above the **Node `title`** (`<h1>` in Bubble, `<h2>` link in Overlay, or inline title `<Field>` in Editor).
2. **Middle Zone (`flex-1 min-h-0`, `data-bubble-zone="middle"`, `data-description-box=""`, `data-scroll-body="true"`):**
   - Claims **all remaining vertical height** between top and bottom zones in both normal view and Editor view.
   - Smooth independent vertical scroll (`overflow-y: auto; overscroll-behavior: contain; tabIndex={0}`) with subtle top/bottom overflow fade cues; in Editor mode, the description `<Field>` / `<textarea>` stretches to `height: 100%` of the middle zone with no artificial 8-line cap.
   - Marked with `data-scroll-body="true"` (and React Flow's `nowheel`/`nodrag` isolation) so scrolling inside a long description scrolls text smoothly and never accidentally triggers Spatial Canvas zoom-out (Section 9.2).
3. **Bottom Zone (`shrink-0 mt-auto`, `data-bubble-zone="bottom"`):**
   - Inline **Sources** (`Sources` / `Bronnen`, grouped/labelled by `legal`, `case-law`, `literature`, links opening in a new tab, plus Editor `add-source` control) pinned cleanly at the bottom edge of the Bubble interior (with bounded `max-height` + internal scroll for huge source lists so Zone 2 always retains `>= 45%` of interior height; collapses cleanly when empty on public pages).
   - **Carousel & Enlarged View:** Secondary images (`images[1..]`) sit cleanly as a horizontal strip anchored below the Bubble's lower rim without stealing middle-zone height (`description` is `alt`, `credit` is accessible description). Clicking any image opens the Enlarged View modal showing full image, description, and complete `credit`.
- **Portalled Explainer popovers:**
  - Every `[words](#id)` mark renders an interactive trigger (`hover`, `focus`, and `tap`/click) whose Radix Popover renders inside a **React Portal** at the document root (`z-40`), so scroll containers and Fourier SVG contours can **never** clip an open Explainer popover.
- **Side-Bubble Overlays (`options`):**
  - Placed automatically around the host Node in unobstructed angular sectors by `placeSideBubbles()` (`src/tree/side-bubble-placement.ts`, Section 9.3) so they never collide with incoming or outgoing relationship lines.
  - Clicking an Option opens the `explanation` Node in an accessible Radix Dialog/Overlay sharing the exact same three-zone `<Interior />` layout — closed by its close button, `Escape`, or backdrop click without changing the URL.

### 7.2 Unbounded Named Relations & Target-Tree-Coloured External Links

- Outgoing `relations` (unbounded: 1, 2, 5, 12, 25+) appear both as **visible labelled relationship lines** radiating in the creator's dragged directions on the Unified Spatial Canvas AND as accessible relation controls anchored to the focused Node:
  - Displays each relation's localised `label` text cleanly, with an accessible label combining the relation label and target title.
  - **Local relations (`target.kind === 'local'`):** Smoothly pan & zoom along the relationship line to `<targetNodeId>` inside `<SpatialTreeCanvas />`, updating URL (`/<tree-id>/<targetNodeId>?trail=<updatedTrail>` plus non-default `&lang`).
  - **Available external relations (`target.kind === 'external'`, `status === 'available'`):** Styled in **the target external Tree's own colour scheme** (`ExternalThemePreview`, Section 10.1) displaying both the relation label and the target Tree's localised title + `ArrowSquareOut` icon (`crossTreeRelationHint`); clicking performs a **seamless live-verified cross-tree jump with NO confirmation popup**.
  - **Unavailable external relations (`status === 'unavailable'`):** Rendered as a disabled control (`disabled`, `aria-disabled="true"`) carrying the `crossTreeUnavailable` badge — never a broken link or 404.
- **Terminal Node:** Shows the `terminal.label` badge and a `"Start again"` control leading back to `/<tree-id>` (when `startPage` is enabled) or `/<tree-id>/<root>` (when disabled), clearing the Trail.

### 7.3 Viewport & Overflow Guarantee

- **Zero horizontal document overflow:** `document.documentElement.scrollWidth <= window.innerWidth` holds on every public and admin route at mobile (`390x844`), laptop (`1280x720`), and desktop (`1440x900`).
- **No artificial minimum-size lockout:** Small viewports stack cleanly (options below bubble, relation tray wrapping cleanly) instead of replacing the app with a minimum-size error wall.

---

## 8. Parametric Fourier Thought-Bubble Shape (`src/tree/bubble-shape.ts`)

### 8.1 Default vs. Seed-Based Shape

- When `theme.bubbleShape` is **absent**, `<BubbleShape />` renders the classic round circle/pill default.
- When `theme.bubbleShape` is **present** (`{ seed, style: 'organic' | 'puffy' }`), `<BubbleShape />` renders an inline SVG shell generated deterministically by `generateBubbleShape` in `src/tree/bubble-shape.ts` (styled with `--elsa-surface`, `--elsa-accent`, and elevation shadow).

### 8.2 Exact Deterministic Polar Harmonic Algorithm

Pure TypeScript module (`src/tree/bubble-shape.ts`, zero DOM or `node:` imports) guaranteeing byte-identical SVG output in Node.js SSR and browser hydration:

```ts
export interface GeneratedBubbleShape {
  readonly path: string
  readonly viewBox: string
  readonly bounds: { readonly minX: number; readonly minY: number; readonly width: number; readonly height: number }
  readonly rMin: number
  readonly rMax: number
  readonly safeBox: { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
  readonly safeInsetPct: { readonly top: number; readonly right: number; readonly bottom: number; readonly left: number }
}

export interface BubbleShapeOptions {
  readonly baseRadius?: number      // default 100
  readonly points?: number          // default 120 (must be >= 24)
  readonly strokePad?: number       // default 4 (viewBox stroke margin)
  readonly innerMarginRatio?: number // default 0.06 (safety margin inside rMin)
}

export function generateBubbleShape(
  config: BubbleShapeConfig,
  options?: BubbleShapeOptions,
): GeneratedBubbleShape
```

**Exact equations (frozen):**

1. Normalize `seed = Math.trunc(config.seed)` (valid range `[-2147483648, 2147483647]`).
2. Deterministic seeded PRNG:
   ```ts
   const random = (offset: number): number => {
     const x = Math.sin(seed + offset) * 10000
     return x - Math.floor(x)
   }
   ```
3. Four decaying `1/f` integer-frequency harmonic layers (`R = baseRadius`, default `100`):
   - Layer 1: `freq = Math.floor(random(1) * 3) + 3` (`3..5`), `amp = R * 0.12`, `phase = random(2) * 2π`
   - Layer 2: `freq = Math.floor(random(3) * 4) + 6` (`6..9`), `amp = R * 0.07`, `phase = random(4) * 2π`
   - Layer 3: `freq = Math.floor(random(5) * 6) + 10` (`10..15`), `amp = R * 0.03`, `phase = random(6) * 2π`
   - Layer 4: `freq = Math.floor(random(7) * 8) + 16` (`16..23`), `amp = R * 0.015`, `phase = random(8) * 2π`
4. Polar radius for sample `i = 0 .. points - 1`, `theta = (i / points) * 2π`:
   - `'organic'`: `r(theta) = R + sum_k (amp_k * Math.sin(freq_k * theta + phase_k))`
   - `'puffy'`: `r(theta) = R + sum_k (amp_k * Math.abs(Math.sin(freq_k * theta + phase_k)))`
   - Cartesian coordinates: `x = r * Math.cos(theta)`, `y = r * Math.sin(theta)`.
5. Formatting: format every number with `fmt(n) = Math.abs(n) < 0.005 ? '0.00' : n.toFixed(2)` (eliminates `-0.00` hydration mismatch and locale drift). Path commands: `M x0 y0 L x1 y1 ... Z`.
6. **Mathematical guarantees (for every integer seed):**
   - Closed-loop continuity: every `freq_k` is a positive integer, so `r(0) === r(2π)` identically.
   - Strictly positive radius: `sum(amp_k) = 0.235 * R`, so `'organic'` satisfies `0.765R <= r <= 1.235R` and `'puffy'` satisfies `1.0R <= r <= 1.235R`.
   - Tight padded `viewBox`: `[minX - strokePad, minY - strokePad, (maxX - minX) + 2*strokePad, (maxY - minY) + 2*strokePad]`.
   - **Inscribed safe content box:** With `rSafe = rMin - R * innerMarginRatio`, the centered square of side `s = Math.SQRT2 * rSafe` (`x = -s/2`, `y = -s/2`, `width = s`, `height = s`) lies strictly inside the polar contour for every angle `theta`. `safeInsetPct` expresses the top, right, bottom, and left percentage offsets of `safeBox` within `bounds` (the `viewBox`), allowing `<BubbleShape />` to position its scrollable interior safely without ever clipping text or scrollbars.

---

## 9. Unified Seamless Spatial Canvas (`<SpatialTreeCanvas />`) & Conflict-Free Side-Bubble Placement

Authoritative ADR: `docs/adrs/ADR-281-graph-topology-and-picker-api.md`.

### 9.1 Single Continuous Canvas (NO Top-Bar Mode Toggle)

- **Library & SSR seam:** Built on `@xyflow/react` (MIT) strictly inside a `'use client'` module boundary (`src/components/SpatialTreeCanvas.tsx`, evolving `GraphCanvas.tsx`) with zero SSR/hydration errors, paired with deterministic cycle-safe automatic layout (`src/tree/graph-layout.ts` / `@dagrejs/dagre`) for any Node lacking persisted `position: { x, y }`.
- **No Bubble/Graph Toggle in Top Header:** `ViewModeToggle`, `EditorViewToggle`, `MotionViewTogglePill`, and `.view-toggle-slot` are removed completely from public and editor headers. Navigation between zoomed-in focus and full-tree overview happens naturally through click-to-zoom-in and scroll/pinch-to-zoom-out (plus optional subtle canvas HUD controls for Zoom In, Zoom Out, Fit Whole Graph, Center Current Step, MiniMap, and Jump-to-Step search).
- **Data source:** Consumes full-fidelity lazy `GraphTopology` (`GET /<tree-id>/graph.json` or `GET /admin/api/trees/<tree-id>/graph`) plus `initialNodePayload` (SSR) and on-demand `NodeDetailPayload` (`GET /<tree-id>/node.json?id=<node-id>` or `GET /admin/api/trees/<tree-id>/nodes/<node-id>`).
- **Full-fidelity visual elements:**
  - **Spatial Nodes:** Styled in the Tree's `--elsa-*` palette, custom fonts, and classic circle or Fourier `<BubbleShape />` silhouette; display title, lazy-loaded main image (`loading="lazy"`), **auto-placed conflict-free side bubbles** (`options`), terminal badge when applicable, and — for `activeNodeId` in `cameraMode: 'focused'` — the complete interactive V2.1 three-zone Bubble interior (or in-place Editor fields when `editable = true`).
  - **Visible Labelled Relationship Lines:** Directed edges carrying localised `relation.label` pills connecting every Node to its parents, children, and external Portals in the **exact spatial orientation the creator dragged them into**. Cyclic and parallel edges route cleanly without hiding labels.
  - **Target-Tree-Coloured External Portals:** External targets (`target.kind === 'external'`) render in the **target external Tree's colour scheme** (`ExternalThemePreview`, Section 10.1) displaying target Tree title + target Node title for `'available'`, or a muted disabled `crossTreeUnavailable` badge for `'unavailable'`.

### 9.2 Bidirectional Camera Zoom & Wheel-vs-Scroll Disambiguation

- **Camera states:**
  - `cameraMode: 'focused'`: camera centered & zoomed smoothly (~420ms easing, `0ms` under `prefers-reduced-motion: reduce`) onto `activeNodeId` so the focused Bubble fills the primary reading viewport while surrounding visible relationship lines and neighbour directions remain clear. Direct URL entry (`/<tree-id>/<node-id>`) starts immediately in `focused` state on first paint.
  - `cameraMode: 'overview'`: zoomed-out view showing the full tree. Clicking any Node in `overview` (or clicking a relationship line / target neighbour in `focused`) smoothly pans & zooms onto that Node and updates the browser URL via `history.pushState` (`/<tree-id>/<target-node-id>`).
- **Hysteresis thresholds:** Zooming out below `CAMERA_OVERVIEW_ZOOM_THRESHOLD` (`0.65 * focusedZoom`) transitions smoothly into `overview`; zooming in past `CAMERA_FOCUS_ZOOM_THRESHOLD` (`0.82 * focusedZoom`) or clicking a Node re-enters `focused`.
- **Wheel-vs-scroll disambiguation (`shouldScrollCaptureWheel`):**
  1. Pinch-to-zoom (`event.ctrlKey === true`) ALWAYS zooms the canvas.
  2. Wheel events targeting any `[data-scroll-body="true"]` container (description box or overflowing Sources list, carrying `overscroll-behavior: contain` and React Flow's `nowheel` class) scroll that container whenever `scrollHeight > clientHeight + 1` and scroll room remains in `deltaY`'s direction — NEVER zooming the canvas out mid-read.
  3. A short boundary dwell cooldown (`~250ms`) at the top/bottom of a scrollable box prevents vigorous scrolling from accidentally snapping the camera out.
  4. Wheel scrolling outside scrollable boxes (canvas background, bubble rim, non-overflowing card) smoothly zooms the canvas.

### 9.3 Pure Geometric Conflict-Free Side-Bubble Placement (`src/tree/side-bubble-placement.ts`)

Pure TypeScript module (zero DOM, React, or `node:` imports) computing unobstructed perimeter positions around every Node:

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
  readonly orbitRadius?: number
  readonly sideBubbleRadius?: number
  readonly edgeClearanceRad?: number
}

export interface PlacedSideBubble {
  readonly index: number
  readonly angleRad: number
  readonly dx: number
  readonly dy: number
  readonly x: number
  readonly y: number
  readonly ring: number
  readonly side: 'right' | 'left'
}

export function placeSideBubbles(input: SideBubblePlacementInput): readonly PlacedSideBubble[]
```

- Computes all incoming and outgoing edge angles `[0, 2π)` around `nodeCenter`, merges blocked angular intervals `[theta_i - edgeClearanceRad, theta_i + edgeClearanceRad]` (default `π/9` = 20° per side), extracts the widest unobstructed angular sectors, and allocates `count` side bubbles proportionally across them with guaranteed clearance from every edge ray and every sibling side bubble (falling back to concentric outer rings `ring >= 1` on saturated 360° hubs).
- Recomputes live in Editor mode as the creator drags nodes, so side bubbles glide automatically out of the path of moved edges.

### 9.4 Unified Public, Preview & Editor Seam (`SpatialTreeCanvasProps`)

```ts
export interface SpatialTreeCanvasProps {
  topology: GraphTopology
  initialNodePayload: NodeDetailPayload
  lang: string
  activeNodeId: NodeId
  initialCameraMode?: 'focused' | 'overview'
  editable?: boolean
  onActiveNodeChange: (nodeId: NodeId, viaRelation?: boolean) => void
  onExternalTargetSelect: (target: Extract<GraphTopologyExternalTarget, { status: 'available' }>) => Promise<void>
  onNodePositionCommit?: (nodeId: NodeId, position: CanvasPosition) => void
}
```

- In public/preview mode (`editable = false`), node dragging is disabled; clicking a local Node smoothly pans & zooms to it, and clicking an external Portal executes the seamless live-verified cross-tree jump (Section 10).
- In Editor mode (`editable = true`), dragging a Node invokes `onNodePositionCommit` on drag stop to persist `position: { x, y }` through the autosave queue, and clicking a Node flushes pending autosaves (`await api.settle()`) before zooming into in-place Bubble editing.

---

## 10. Seamless Cross-Tree Routing, Target-Tree Colour Preview, Trail, and Unavailable Targets

Authoritative ADR: `docs/adrs/ADR-281-cross-tree-routing-and-popup.md`.

### 10.1 Seamless Cross-Tree Navigation & Target-Tree Palette Styling (NO Confirmation Popup)

`<CrossTreeConfirmDialog />` is retired in V2.1. Instead, every external cross-tree link is visually unmistakable in **the target external Tree's own colour scheme** and navigates seamlessly on click:

- **Target colour derivation (`externalThemePreview(theme)` in `src/theme.ts`):**
  - Single sink computing `ExternalThemePreview` (`background`, `surface`, `text`, `accent`, `accent-secondary`, `onAccent`, `onAccentSecondary`) by re-validating each role against `/^#[0-9a-f]{6}$/` with fallback to `DEFAULT_COLOURS` and WCAG AA foreground selection via `readableOn()`.
  - Carried on `CrossTreeResolution` (`status: 'available'`) and `GraphTopologyExternalTarget` (`status: 'available'`).
- **Visual rendering:**
  - Available external relation controls and Spatial Canvas external Portals bind scoped inline CSS custom properties (`--ext-bg`, `--ext-surface`, `--ext-text`, `--ext-accent`, `--ext-accent-secondary`, `--ext-on-accent`, `--ext-on-accent-secondary`) from `themeColours`, visibly displaying both the relation label, the localised **target external Tree's title**, and an `ArrowSquareOut` (`weight="light"`) icon — ensuring WCAG 2.2 AA contrast independent of the source Tree's palette.
- **Click behaviour (live-verified single-click jump):**
  1. Re-verifies live availability of `<targetTreeId>:<targetNodeId>` (`GET /<targetTreeId>/graph.json`) to guard against mid-session unpublish TOCTOU races. If the target became unavailable, aborts cleanly in place and transitions the link/portal to the disabled `crossTreeUnavailable` state with zero state mutation and zero 404.
  2. Appends `<currentTreeId>:<currentNodeId>` to `?trail=` (evicting index `0` if length exceeds `MAX_TRAIL_ENTRIES = 50`).
  3. Negotiates target language (keeps current `lang` if declared by target Tree, omitting `?lang` if equal to target `defaultLanguage`; otherwise falls back to target `defaultLanguage`).
  4. Navigates directly to `/<targetTreeId>/<targetNodeId>?trail=<updatedTrail>` in the target Tree's Theme and focused Spatial Canvas state.

### 10.2 Back Navigation (`?trail=` & Page Back Button)

- When the Trail has at least one **live** ancestor (checked from newest to oldest via `Store.resolveCrossTreeTarget`):
  - The focused Node's up/back control (and page top-left `<PageBackButton />`) carries the accessible ancestor title (`up(ancestorNodeTitle)`).
  - Clicking pops everything after that live ancestor and navigates to `/<ancestorTreeId>/<ancestorNodeId>` with the remaining Trail (preserving language if declared by the ancestor Tree).
  - Any intermediate ancestor whose Tree or Node was unpublished/deleted mid-session is skipped automatically so the reader is never sent to a 404.
- When the Trail has no live ancestors AND the reader is on `tree.manifest.root` AND `tree.manifest.startPage` is enabled:
  - Back navigation returns cleanly to the Starting Page `/<tree-id>` (preserving non-default `?lang`).
- Otherwise on public Tree pages, the page top-left `<PageBackButton />` returns to the previous public overview context (`/`).

### 10.3 Privacy & Resilience Guarantee

- `Store.resolveCrossTreeTarget` queries **servable published Trees only** (`published(treeId)`).
- Hidden drafts, refused Trees, and nonexistent Tree IDs all return `{ status: 'unavailable', treeId, nodeId, reason: 'tree-not-found' }` with **zero** `themeColours`, `treeTitle`, or `nodeTitle` leaked — zero existence oracle and zero draft content leak.

---

## 11. Theme Delivery and Editor UI Isolation (`src/theme.ts`)

- **Single `<style>` emission (`ThemeStyle`) & cross-tree colour preview sink (`externalThemePreview`):** Emits `@font-face` rules for Tree WOFF2 fonts and `:root` custom properties:
  - `--elsa-background`, `--elsa-surface`, `--elsa-text`, `--elsa-text-muted`, `--elsa-accent`, `--elsa-accent-secondary`, `--elsa-danger`
  - Derived contrast/luminance tokens: `--elsa-on-accent`, `--elsa-on-accent-secondary`, `--elsa-on-danger`, `--elsa-scrim`, `color-scheme`
  - Font stacks: `--elsa-font-body`, `--elsa-font-heading`
  - Background layer: `--elsa-background-image`, `--elsa-background-image-opacity`
  - `externalThemePreview(theme)` validates and derives the safe 7-token `ExternalThemePreview` palette used to paint cross-tree links/portals in their target Tree's colour scheme (Section 10.1).
- **Sink escaping:** Every colour, opacity, background filename, and font family name is re-validated/escaped at `src/theme.ts`; if `</style` could ever appear in output, `themeStyle` falls back completely to `DEFAULT_COLOURS`.
- **Editor UI isolation (`[data-editor-ui]`):** In Editor mode, `themeStyle` prefixes draft `@font-face` family names with `DRAFT_FAMILY_PREFIX` and re-declares `DEFAULT_COLOURS` and `DEFAULT_FONT_STACK` on `[data-editor-ui]`, ensuring custom Tree Themes style the Bubble/Start Page/Graph preview while Editor chrome, drawers, dialogs, and to-do bubbles always remain high-contrast and legible.
- **Design system integration:** Tailwind v4 `@theme` tokens map onto `--elsa-*` variables as specified in `docs/specs/design-system.md` (#283).

---

## 12. Accounts, Sessions, Permissions, and Security

All V1 security and privacy invariants remain strictly enforced in V2:

- **Accounts (`src/store/accounts.ts`):**
  - Stored in `<ELSA_DATA_DIR>/accounts.json`: `id` (16 random bytes hex), `name` (1..80 chars, unique), `email` (lowercase, unique, max 254 chars), `labId: string | null` (defined in `docs/specs/labs-and-discovery.md`), `passwordHash` (`scrypt$16$8$2$<salt>$<key>`, `N=2^16, r=8, p=2`), `active`, `administrator` (exactly one account), `createdAt`.
  - Passwords: 12..256 chars. Unknown-email login attempts run `scrypt` against `DUMMY_HASH` to prevent timing enumeration.
  - Emails are visible only to the account holder and the Administrator — never logged, never returned on public routes.
- **Sessions (`src/store/sessions.ts`):**
  - Stored in `sessions.json` as SHA-256 hashes of opaque random tokens (never raw tokens).
  - Single cookie `elsa-admin-session`: `HttpOnly; SameSite=Strict; Path=/admin` (+ `Secure` whenever served over HTTPS / `x-forwarded-proto: https` / `https://` `ELSA_BASE_URL`).
  - Expiry: 12 hours idle, 14 days absolute. Password change or deactivation terminates all other sessions immediately.
- **Zero cookies on public routes:** No public page, JSON endpoint, image route, theme route, or findability route may ever set a cookie or read the admin session.
- **CSRF & Rate Limiting:** All state-changing `/admin/api/**` requests verify same-origin `Origin` / `Referer`; login enforces per-email and per-IP failure lockouts (`src/store/login-limit.ts`).
- **Admin headers:** Every `/admin` response carries `X-Robots-Tag: noindex, nofollow` and `Cache-Control: no-store`.
- **Server-enforced RBAC (`src/store/permissions.ts`):** Checked in both route handlers AND inside `Store.drafts`:
  - Active accounts may create Trees (`mayCreate`).
  - `read`, `edit`, `upload`: Creator, current Collaborators, Administrator.
  - `invite`, `publish`, `hand-over`, `delete` (hidden Trees only): Creator, Administrator.
  - Account management & Lab management: Administrator only.
- **Upload safety (`src/store/images.ts`):** Max 5 MiB per file; MIME type determined strictly by magic-byte sniffing (PNG/JPEG/GIF/WebP for Node/StartPage images; PNG/WebP for Logos; PNG/JPEG/WebP for Background images; WOFF2 for Fonts; SVG refused in uploads); deterministic server-generated safe filenames `<slug>-<sha256-8>.<ext>`.
- **Public Author mention:** Displays `store.authors(treeId)` (Creator + current Collaborators in first-joined order, display names only, **never** the Administrator, **never** emails or account IDs).

---

## 13. Drafts, Publishing, and Knowledge Graph Editor (`src/editor/`)

### 13.1 Draft Lifecycle & "To-Do Is Support Only"

- Every write mutates an in-memory clone of `draft.json`, runs `validateTree(clone, 'draft')`, rejects (`422`) if **any blocking violation** exists, and otherwise atomically writes `draft.json` and `meta.json` (incrementing `revision`).
- **Advisory violations are support only:** Publishing copies `draft.json` to `tree.json` and swaps the public set immediately regardless of open advisory to-dos. While a Tree is published, every accepted autosave copies straight to `tree.json` and swaps live immediately.
- Creators may unpublish a published Tree and delete any hidden Tree they own (Administrator may delete any hidden Tree).

### 13.2 Editor Write Contracts (`/admin/api/trees/<tree-id>/...` & `src/store/edits.ts`)

| Endpoint | Purpose |
|---|---|
| `PATCH /admin/api/trees/<t>` | Manifest field writes (`title.<lang>`, `description.<lang>`, `root`, `tags`, `theme.logo`, `theme.fonts`, `theme.colours`, `theme.background-image`, `theme.bubbleShape`, `startPage.title.<lang>`, `startPage.description.<lang>`, `startPage.buttonLabel.<lang>`, `startPage.image`, `startPage.explainers`) and manifest operations (`add-language`, `remove-language`, `default-language`, `use-library-font`, `enable-start-page`, `disable-start-page`, plus `panelLogo` ops from #282). |
| `PATCH /admin/api/trees/<t>/nodes/<n>` | Node field writes (`title.<lang>`, `description.<lang>`, `position`, `sources[*]`, `images[*]`, `explainers[*]`, `options[*]`, `relations[*].label.<lang>`, `terminal.label.<lang>`) and structural operations (`add-relation`, `repoint-relation`, `reorder-relations`, `remove-relation`, `set-terminal`, `clear-terminal`, `add-option`, `remove-option`, `add-source`, `remove-source`, `attach-image`, `reorder-images`, `remove-image`, `add-explainer`, `remove-explainer`). |
| `POST /admin/api/trees/<t>/nodes` | Atomically creates a new Node and attaches either a new outgoing `relation` (local target) or a new `option` (side-bubble) from `from.node`, leaving the editor cleanly positioned (staying on current step when adding a relation; opening the side-bubble overlay when adding an option). |
| `DELETE /admin/api/trees/<t>/nodes/<n>` | Deletes a non-root Node and strips incoming local `relations` and `options` referencing it within the same Tree. |
| `GET /admin/api/trees/<t>/graph` | Draft full-fidelity `GraphTopology` for Editor & Preview `<SpatialTreeCanvas />`. |
| `GET /admin/api/trees/<t>/nodes/<n>` | Single-Node draft `NodeDetailPayload` for zero-reload canvas zoom-in inside Editor & Preview (`ADMIN_HEADERS`, `'read'` RBAC). |
| `GET /admin/api/external-targets` & `/<t>/nodes` | Published external Tree & Node picker for cross-tree relations (Section 5.4). |

### 13.3 Editor UX & Concurrency Guarantees

- **Autosave flush before navigation/focus switch:** Clicking another Node on the Unified Spatial Canvas, opening the Starting Page editor, entering Preview, or leaving the Editor MUST `await api.settle()` (`queue.flushAll()`) first so zero typed edits are lost.
- **Relation Target Chooser (`RelationChooserSheet.tsx`):** Three tabs — **New node**, **Existing node in this graph** (supporting convergence & cycles, excluding self), and **External tree node** (searchable published Tree list with Lab + Author + title -> searchable Node list saving `<tree-id>:<node-id>`) — alongside the `"Tree ends here"` toggle when the step has no relations yet.
- **Preview (`/admin/preview/<tree-id>` and `/admin/preview/<tree-id>/<node-id>`):** Authenticated admin-only view rendering a hidden Tree's Starting Page and Unified Spatial Canvas in the Tree's Theme, with a clear `"Back to the editor"` control and page top-left `<PageBackButton />` returning to the exact step being inspected.

---

## 14. Integration Seams: Labs, Overview Discovery, and Design System

To keep specifications strictly modular with zero overlap:

- **Labs & Overview Discovery (`docs/specs/labs-and-discovery.md`, `ADR-282-*`):** Owns `labs.json`, `ELSA_DATA_DIR/labs/`, `GET /labs/<lab-id>/<file>`, `/admin/api/labs/**`, `/admin/labs`, `Account.labId`, multi-lab Tree participation resolution, `panelLogo` selection/upload & serving, Overview `Tile` layout (Lab/collaboration logo on top, authors beside language badges), and multi-facet Overview search/filters (`?q=&creator=&lab=&contentLang=&tag=`).
  - Shared seam with this spec: `RESERVED_TREE_IDS` reserves `'labs'`; `ExternalTargetTree.labs` reads the safe public Lab summary (`{ id, name }`); `Store` exposes `labs` beside `accounts`/`drafts`.
- **Design System (`docs/specs/design-system.md`, `ADR-283-*`, `ADR-306-*`):** Owns Tailwind CSS v4 setup, `@theme inline` mapping onto `--elsa-*` tokens, Radix UI / shadcn/ui owned primitives in `src/components/ui/` (`AlertDialog` for destructive editor confirmations, `ScrollArea` for expanded Bubble interiors), `motion` (`motion/react`) + `MotionPrimitives` with `<MotionConfig reducedMotion="user">`, Phosphor Light icons, Double-Bezel card surfaces, V2.1 consistent thicker header & outer-right coloured Logout, universal Start-Page-grade styling for Login/Editor/Admin/Bubbles, and WCAG 2.2 AA contrast / reduced-motion rules.

---

## 15. Dataset Endpoint and Published Schema

- **`GET /<tree-id>/tree.json`:** Streams the exact bytes of `<ELSA_DATA_DIR>/trees/<tree-id>/tree.json` for servable published Trees (`404` for hidden/unknown).
  - Headers: `Content-Type: application/json; charset=utf-8`, `Link: <https://creativecommons.org/licenses/by/4.0/>; rel="license"`, `Access-Control-Allow-Origin: *`, `Cache-Control: public, max-age=300`, `X-Content-Type-Options: nosniff`. Never sets a cookie.
- **`GET /<tree-id>/graph.json`:** Serves full-fidelity lazy `GraphTopology` JSON (Section 5.3) with `Access-Control-Allow-Origin: *` and no cookies.
- **`GET /<tree-id>/node.json?id=<node-id>`:** Serves single-Node `NodeDetailPayload` JSON (Section 5.3) with `Access-Control-Allow-Origin: *` and no cookies.
- **`GET /schemas/elsa-graph-1.json`:** Streams `schemas/elsa-graph-1.json` with `Content-Type: application/schema+json; charset=utf-8`, MIT licence link header, `Access-Control-Allow-Origin: *`, `Cache-Control: public, max-age=3600`.

---

## 16. Findability

Every findability endpoint reads **servable published Trees only** — hidden Trees never appear in `sitemap.xml`, JSON-LD, `llms.txt`, or dataset downloads. All absolute URLs resolve against `ELSA_BASE_URL` (falling back to validated request origin).

### 16.1 `robots.txt`

`GET /robots.txt`, `text/plain; charset=utf-8`, `Cache-Control: public, max-age=3600`.

```text
User-agent: *
Allow: /

User-agent: GPTBot
Allow: /

...one block per agent in the table below...

Sitemap: <base>/sitemap.xml
```

- **Nothing is disallowed.** Wildcard `User-agent: *` with `Allow: /` permits all crawlers; explicit named blocks declare intent for search engines and AI-assistant crawlers.
- Admin routes are kept out of search indexes via `X-Robots-Tag: noindex, nofollow` (Section 12), not via `robots.txt` `Disallow` lines.

| Operator | Tokens | What each is |
|---|---|---|
| OpenAI | `GPTBot`, `OAI-SearchBot`, `ChatGPT-User` | training; ChatGPT Search's index; a fetch a user asked for |
| Anthropic | `ClaudeBot`, `Claude-SearchBot`, `Claude-User`, `Claude-Web` | training; Claude's search index; a fetch a user asked for; the older token the owner named |
| Perplexity | `PerplexityBot`, `Perplexity-User` | the answer index; a fetch a user asked for |
| Google | `Googlebot`, `Google-Extended` | Search; the AI-training control token, which has no crawler behind it |
| Microsoft | `Bingbot` | Search |
| Apple | `Applebot`, `Applebot-Extended` | Siri, Spotlight and Safari; the AI-training control token |
| Meta | `meta-externalagent`, `meta-externalfetcher` | training; a fetch for a product feature |
| Common Crawl | `CCBot` | the open crawl many models and researchers read |
| Amazon | `Amazonbot` | Amazon's assistants |
| ByteDance | `Bytespider` | training |
| DuckDuckGo | `DuckDuckBot` | Search |

The table above and `CRAWLERS` in `src/findability/robots.ts` are verified identical by `tests/findability/robots.test.ts`.

### 16.2 `sitemap.xml`

`GET /sitemap.xml`, `application/xml; charset=utf-8`, `Cache-Control: public, max-age=3600`.

- Lists:
  1. Overview addresses (`/` and `/?lang=nl`) with `hreflang` alternates + `x-default`.
  2. For each servable published Tree (sorted by `treeId`):
     - If `manifest.startPage` is present: its Starting Page canonical URL (`/<tree-id>` per declared language, with `hreflang` alternates + `x-default`).
     - Every Node's canonical URL (`/<tree-id>/<node-id>` per declared language, in file order, with `hreflang` alternates + `x-default`).
- Single-language Trees emit **zero** `xhtml:link` alternates.
- `lastmod` is the `YYYY-MM-DD` UTC mtime of `tree.json` (omitted if unreadable or in the future).
- Fails loudly if total URLs exceed the sitemap protocol ceiling (`50,000`).
- Never includes `?trail=`, `?view=graph`, `/images/`, `/theme/`, `/labs/`, or `/admin/`.

### 16.3 `hreflang`, Address Sets, and Meta Description

- `src/url.ts` owns `overviewAddressSet`, `startPageAddressSet`, and `addressSet` (per Node) so `<head>` `<link rel="canonical">` / `<link rel="alternate" hreflang>` and `sitemap.xml` always emit byte-identical URLs.
- `plainDescription(text)` (`src/markdown.ts`) reduces rich text to `reduced` (full plain text, Markdown stripped) and `cut` (at most 155 Unicode code points, cut cleanly at a sentence or word boundary with `…`). `<meta name="description">` and JSON-LD `WebPage.description` use `cut`.

### 16.4 JSON-LD (`src/findability/jsonld.ts`)

- Emitted as `<script type="application/ld+json">` with `<` escaped as `\u003c` and a sink assertion dropping any payload matching `/<\/script|<!--/i`.
- `@context: "https://schema.org"` with `@graph`:
  - **`Dataset`** (emitted on the Tree's entry page: the Starting Page `/<tree-id>` when `startPage` is present, else the root Node page `/<tree-id>/<root>`): stable language-independent `@id: <base>/<tree-id>#dataset`, `name`, `description` (full `reduced`), `url`, `license` (CC BY 4.0), `creator` (`Wageningen University & Research`), `version`, `inLanguage`, `isAccessibleForFree: true`, `distribution` (`/<tree-id>/tree.json` as `application/json`), and optional `isBasedOn` (most-cited `legal` Source URL).
  - **`WebPage`** (every Starting Page and Node page): `@id` and `url` matching canonical URL, `name`, `description` (`cut`), `inLanguage`, `isPartOf: { "@id": "<base>/<tree-id>#dataset" }`.
  - **`Question`** (`mainEntity` on `StepNode` pages only): `name` (Node title), `text` (full `reduced` description), `inLanguage`, and `suggestedAnswer` containing one `Answer` (`{ "@type": "Answer", text, url }`) for each outgoing named `relation` whose target is local OR an **available** external cross-tree target (unavailable external targets are omitted so JSON-LD never publishes broken URLs).

### 16.5 `llms.txt` (`src/findability/llms.ts`)

`GET /llms.txt`, `text/plain; charset=utf-8`, `Cache-Control: public, max-age=3600`.
Signpost listing site summary, disclaimer, every published Tree (linking to its entry page `/<tree-id>` when `startPage` is enabled or `/<tree-id>/<root>` otherwise), each Tree's dataset URL (`/<tree-id>/tree.json`) and lightweight topology URL (`/<tree-id>/graph.json`), `/schemas/elsa-graph-1.json`, the V2.1 URL grammar (`/<tree-id>`, `/<tree-id>/<node-id>`, `?lang=<tag>`), declared languages, and MIT / CC BY 4.0 licences.

---

## 17. Formal Verification Model (`tests/models/test_graph_navigation_model.py`)

Authoritative ADR: `docs/adrs/ADR-281-formal-graph-navigation-model.md`.
Implemented initially by #284 and updated for V2.1 seamless cross-tree navigation & unified spatial canvas camera states by #309 (automatically executed by `.github/workflows/agent-pipeline.yml`'s `python3 -m unittest discover -s tests/models -p "test_*.py" -v`), following `.agents/skills/formal-verification/SKILL.md`.

### 17.1 Abstract State (`NavState`)

Frozen dataclass with minimal abstract state:
- `current_tree: str`, `current_node: str` (`"__start__"` when on Starting Page)
- `camera_state: Literal["start", "focused", "overview"]` (Starting Page, zoomed-in focused Node, or zoomed-out Unified Spatial Canvas)
- `trail: tuple[tuple[str, str], ...]` (bounded `<= MAX_TRAIL`, using `MAX_TRAIL = 4` during exhaustive BFS to force eviction coverage in tractable state space)
- `published_trees: frozenset[str]` (concurrently toggled by environment actions)

### 17.2 Fixture Topology & Nondeterministic Actions

Multi-tree fixture containing:
- Tree `A`: has `startPage`, root `a1`, cycle `a1 <-> a2`, diamond convergence `a1 -> a3` and `a2 -> a3`, cross-tree relations `a2 -> B:b1` and `a1 -> C:c1`.
- Tree `B`: no `startPage`, root `b1`, local relation `b1 -> b2`, cross-tree return `b2 -> A:a1`.
- Tree `C`: root `c1` (subject to concurrent `env_unpublish` / `env_publish`).

Nondeterministic actions explored from every reachable state:
1. `enter_from_start_page` (`start` -> `(current_tree, root)` in `focused`)
2. `direct_open_node(tree, node)` (always lands in `focused` on `node` with empty trail, bypassing `startPage`, iff `tree in published_trees`)
3. `zoom_out_to_overview` (`focused` -> `overview`, preserving `(current_tree, current_node, trail)`)
4. `click_canvas_node(target_node)` (`overview` -> `focused` on `target_node` in `current_tree`, iff `current_tree in published_trees`)
5. `click_local_relation(target_node)` (pushes `(current_tree, current_node)` with FIFO eviction at `MAX_TRAIL`, transitions immediately to `focused` on `target_node`)
6. `click_external_relation(target_tree, target_node)` (re-checks live availability `target_tree in published_trees and target_node in TREES[target_tree].nodes` at click time; if live, jumps **seamlessly in one step** to `(target_tree, target_node)` in `focused` while pushing `(current_tree, current_node)` onto `trail` with FIFO eviction; if unavailable / stale after concurrent `env_unpublish`, aborts cleanly as a no-op with zero state mutation)
7. `go_back` (scans `trail` newest-to-oldest, skips any entry whose tree is not in `published_trees`, jumps to first live ancestor in `focused`; or returns to Starting Page `start` if at `root` with `startPage` and empty live trail)
8. `env_unpublish(tree)` / `env_publish(tree)` (concurrent external publish/unpublish of Trees `A`, `B`, `C`)

### 17.3 Mandatory Safety & Liveness Invariants

Checked on **every** reachable state in exhaustive BFS:
- **`INV-1` (Bounded Trail under Cycles):** `len(state.trail) <= MAX_TRAIL` always holds, even through unbounded cycles `a1 -> a2 -> a1 -> ...`.
- **`INV-2` (Seamless Live-Verified Cross-Tree Jump):** Clicking an available external cross-tree target jumps directly in one step to `(target_tree, target_node)` in `focused` (with NO confirmation popup) while enforcing live-availability re-check and pushing `(prev_tree, prev_node)` onto `trail`; clicking an unavailable/stale external target never mutates `current_tree` or `current_node`.
- **`INV-3` (No Navigation to Unpublished Target):** No navigation transition (`enter_from_start_page`, `direct_open_node`, `click_canvas_node`, `click_local_relation`, `click_external_relation`, `go_back`) ever lands on `(tree, node)` where `tree not in published_trees`.
- **`INV-4` (Direct Node URL Bypasses Start Page into Focused Node):** `direct_open_node(A, a2)` always lands in `camera_state == "focused"`, `current_node == "a2"`, `trail == ()`.
- **`INV-5` (Unavailable External Click Preserves Exact State):** A blocked or TOCTOU-aborted `click_external_relation` preserves `(current_tree, current_node, camera_state, trail)` identically.
- **`INV-6` (Round-Trip Back Fidelity):** When originating Tree remains published and Trail has not evicted, a seamless `click_external_relation` followed immediately by `go_back` returns to the exact originating `(tree, node)` in `focused`.
- **`INV-7` (Cycle Reachability Termination):** Cycle-safe BFS reachability (`V-REACH`) over `A` terminates in `<= |V|` steps without revisiting nodes.

### 17.4 Mandatory Bug-Replay Tests (Prove-It-Fails First)

1. `test_bug_replay_unbounded_cycle_trail`: Proves naive traversal without FIFO Trail eviction violates `INV-1` on `a1 -> a2 -> a1 -> ...` and emits a concrete counterexample trace.
2. `test_bug_replay_stale_external_jump_without_recheck`: Proves naive seamless cross-tree jump trusting stale render-time availability without live re-check violates `INV-2`/`INV-3` under concurrent `env_unpublish(C)`.
3. `test_bug_replay_go_back_to_unpublished_ancestor`: Proves blind `go_back` without skipping unpublished ancestors violates `INV-3`.
4. `test_bug_replay_naive_reachability_loops_on_cycle`: Proves reachability without a visited set fails `INV-7`.
5. `test_v21_seamless_navigation_protocol_exhaustive_bfs`: Proves `INV-1..INV-7` pass across 100% of reachable states of the hardened V2.1 protocol.

---

## 18. Prevention Hierarchy, Testing, and CI Gates

Every V2.1 invariant is enforced at the highest effective layer of the Prevention Hierarchy:

1. **Architecture:** Separate public vs. `/admin` routes, portalled Explainer popovers outside scroll containers, presence-based `startPage`, lazy `GraphTopology` + on-demand `node.json` without image bytes, `externalThemePreview()` single colour sink in `src/theme.ts`, `<SiteHeader />` slot layout (no back arrow inside header, Logout strictly outermost right), `src/navigation/back-context.ts` context-boundary sanitizer, `src/tree/side-bubble-placement.ts` unobstructed angular placement, and `Store` encapsulation of `ELSA_DATA_DIR`.
2. **Types:** Branded IDs (`TreeId`, `NodeId`), discriminated unions (`RelationTarget`, `CrossTreeResolution`, `GraphTopologyExternalTarget`, `Node`, `DraftNode`, `RouteContext`), exhaustive `switch` checks, typed `Record<ChromeLanguage, Chrome>`.
3. **Formal Model:** `tests/models/test_graph_navigation_model.py` (plus `tests/models/test_labs_panel_logo_model.py` and `tests/models/test_dispatcher_failover_model.py`) running in deterministic CI.
4. **Real Filesystem & Browser E2E Tests:** Vitest unit & real-temp-`ELSA_DATA_DIR` suites (including `side-bubble-placement`, `back-context`, `header-navigation`, `design-system`, `stylesheet`) + Playwright E2E suites verifying zero cookies on public routes, zero external runtime requests, zero horizontal overflow across `390x844` / `1280x720` / `1440x900`, accessibility & `prefers-reduced-motion`, Starting Page, Fourier bubbles, bigger three-zone Node interior (reader & editor), seamless target-Tree-coloured cross-tree links, Unified Spatial Canvas zoom/click/scroll-disambiguation/conflict-free side bubbles, consistent thicker Header & top-left context-aware Back button, Start-Page-grade surface styling, Labs & multi-facet Overview filters, and Editor workflows.

---

## 19. Repository Layout and Module Seams

```text
schemas/
  elsa-graph-1.json                  Published JSON Schema (Draft 2020-12)
src/
  tree/                              Pure knowledge-graph domain module (zero filesystem store coupling)
    types.ts                         Strict discriminated unions, ExternalThemePreview, NodeDetailPayload, branded IDs
    grammar.ts                       ID, relation target, language tag, filename, URL, countedText
    validate.ts                      Schema pass + draftSchema() + content rules
    serialise.ts                     Canonical byte-form writer
    loader.ts                        openTree(), draftOf(), GraphTopology projector
    bubble-shape.ts                  Deterministic 4-harmonic polar Fourier SVG generator
    graph-layout.ts                  Deterministic cycle-safe node/portal layout respecting persisted positions
    side-bubble-placement.ts         Pure geometric conflict-free angular side-bubble placement (#311)
  navigation/
    back-context.ts                  Context-aware Back target resolution & open-redirect/self-loop guard (#310)
  store/                             Single filesystem seam for ELSA_DATA_DIR
    index.ts                         Store interface, openStore(), resolveCrossTreeTarget(), graphTopology(), nodeDetail()
    drafts.ts                        Queued atomic writes, publish/unpublish, Drafts interface
    edits.ts                         Pure field & structural operation reducers
    accounts.ts                      Accounts, scrypt hashing, labId association
    sessions.ts                      Admin sessions & cookie attributes
    permissions.ts                   Server-side RBAC permit()
    authors.ts                       Public Authors resolution (first-joined order, never Administrator)
    labs.ts / panel-logo.ts          Labs & multi-lab collaboration logos (#282 / #285)
    images.ts / woff2.ts / write.ts  Magic-byte upload sniffing & atomic writes
  findability/                       robots.ts, sitemap.ts, jsonld.ts, llms.ts
  components/                        Public & shared UI (Bubble, BubbleShape, StartPage, SpatialTreeCanvas /
                                     GraphCanvas, PageBackButton, Overview, Tile, ui/*)
  editor/                            In-place Editor, RelationChooserSheet, ThemePanel, Panel, queue
  app/[lang]/                        Next.js App Router pages and route handlers (incl. graph.json, node.json)
  url.ts / chrome.ts / theme.ts / markdown.ts / proxy.ts / config.ts
trees/                               Fresh V2 seed Trees (EU AI Act Agrifood + companion tree)
tests/
  models/                            Executable Python formal verification models
  browser/                           Playwright E2E suites
  store/ / findability/ / ...        Vitest unit & real-filesystem integration suites
```

---

## 20. Decision Index

- `docs/adrs/ADR-281-clean-slate-v2-baseline.md`
- `docs/adrs/ADR-281-elsa-graph-1.md`
- `docs/adrs/ADR-281-graph-topology-and-picker-api.md` *(V2.1 Unified Spatial Canvas & side-bubble placement, overwritten by #306)*
- `docs/adrs/ADR-281-cross-tree-routing-and-popup.md` *(V2.1 seamless target-Tree-coloured cross-tree routing, overwritten by #306)*
- `docs/adrs/ADR-281-start-page-and-shareable-urls.md` *(V2.1 URL & Share contract, updated by #306)*
- `docs/adrs/ADR-281-scroll-limits-and-bubble-interior.md` *(V2.1 bigger three-zone Node interior, overwritten by #306)*
- `docs/adrs/ADR-281-fourier-bubble-shape.md`
- `docs/adrs/ADR-281-formal-graph-navigation-model.md` *(V2.1 seamless navigation & camera-state model, updated by #306)*
- `docs/adrs/ADR-306-consistent-header-and-back-navigation.md` *(V2.1 consistent thicker header, outer-right Logout, top-left context-aware Back button)*
