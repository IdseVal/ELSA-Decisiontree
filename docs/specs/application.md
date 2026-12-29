# Application Contracts — ELSA-Decisiontree V2

> Status: FROZEN — 2026-12-29 (Version 2 clean-slate foundation, issue #281)
> Companion V2 specifications:
> - Knowledge graph data format: `docs/specs/tree-format.md` (`elsa-graph/1`)
> - Labs, multi-lab collaboration logos & overview discovery: `docs/specs/labs-and-discovery.md` *(owned by #282)*
> - Design system, Tailwind v4, Radix/shadcn & Motion Primitives: `docs/specs/design-system.md` *(owned by #283)*
> - Historical Version 1 contracts & ADRs: git branch `version-1.x` and `docs/adrs/v1-archive/`

This document freezes the runtime architecture, module seams, TypeScript contracts, URL grammar, cross-tree navigation semantics, Starting Page, scrollable Bubble View, parametric Fourier bubble generator, Graph Canvas View, security/privacy boundaries, findability contracts, and formal verification model for **ELSA-Decisiontree Version 2**.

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
  /** Live cross-tree target lookup against servable published Trees ONLY. Never throws or leaks hidden Trees. */
  resolveCrossTreeTarget(ref: { treeId: TreeId; nodeId: NodeId }): CrossTreeResolution
  /** Lightweight public GraphTopology projection for a servable published Tree, or null if not served. */
  graphTopology(id: string): GraphTopology | null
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

### 3.2 New V2 Chrome Keys (`en` and `nl`)

In addition to retained core keys (sources, options, images, enlarge, close, credit, share, copied, copyFailed, disclaimer, auth/editor chrome), V2 freezes these exact `Chrome` keys:

| Key | Type | English (`en`) | Dutch (`nl`) |
|---|---|---|---|
| `startTree` | `string` | `"Start tree"` | `"Start boom"` |
| `crossTreeConfirmTitle` | `string` | `"Leave this decision tree?"` | `"Deze beslisboom verlaten?"` |
| `crossTreeConfirmBody` | `(targetTreeTitle: string) => string` | `` `You will move to a different decision tree (${targetTreeTitle}), but you can always go back.` `` | `` `U gaat naar een andere beslisboom (${targetTreeTitle}), maar u kunt altijd terug.` `` |
| `crossTreeContinue` | `string` | `"Continue"` | `"Doorgaan"` |
| `crossTreeUnavailable` | `string` | `"External tree unavailable"` | `"Externe boom niet beschikbaar"` |
| `crossTreeRelationHint` | `(targetTreeTitle: string) => string` | `` `Opens another decision tree: ${targetTreeTitle}` `` | `` `Opent een andere beslisboom: ${targetTreeTitle}` `` |
| `bubbleView` | `string` | `"Bubble view"` | `"Bubbelweergave"` |
| `graphView` | `string` | `"Graph view"` | `"Grafiekweergave"` |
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

*(Labs and multi-facet overview filter chrome keys are frozen in `docs/specs/labs-and-discovery.md`.)*

---

## 4. URL Grammar, Shareable Links, and Cross-Tree Trail (`src/url.ts`)

### 4.1 Route Table

| Route | Response & Behaviour |
|---|---|
| `GET /` | Public Overview of published Trees (multi-facet query params `?q=&creator=&lab=&contentLang=&tag=` in `docs/specs/labs-and-discovery.md`, plus `?lang=<chromeLang>`). |
| `GET /<tree-id>` | If `manifest.startPage` is **present**: `200 OK` rendering the non-bubble Starting Page (`<StartPage />`). If `startPage` is **absent**: `307 Temporary Redirect` to `/<tree-id>/<root>` (preserving non-default `?lang`). `307` (never `301`/`308`) ensures browsers never cache a permanent redirect if the creator later enables `startPage`. |
| `GET /<tree-id>/<node-id>` | Always `200 OK` rendering that exact Node directly (bypasses `startPage` even when enabled). Default `?view` is `'bubble'`; `?view=graph` opens Graph Canvas View centered/highlighted on `<node-id>`. Optional `?lang=<tag>` selects content language; optional `?trail=...` carries back-navigation history. |
| `GET /<tree-id>/tree.json` | Byte-identical published `elsa-graph/1` file (Section 15). |
| `GET /<tree-id>/graph.json` | Lightweight `GraphTopology` JSON for Graph Canvas View (Section 5.3). |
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
  - Copies the clean unique canonical URL above — **never** includes `?trail=` and **never** includes `?view=graph`.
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

export type CrossTreeResolution =
  | {
      readonly status: 'available'
      readonly treeId: TreeId
      readonly nodeId: NodeId
      readonly treeTitle: LocalisedText
      readonly nodeTitle: LocalisedText
      readonly languages: readonly LanguageTag[]
      readonly defaultLanguage: LanguageTag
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

### 5.3 Lightweight Graph Topology Projection (`GET /<tree-id>/graph.json` & Admin Draft Equivalent)

To guarantee Graph Canvas View never preloads full descriptions, Sources, Explainers, or hundreds of full-resolution images:

```ts
export interface GraphTopologyNode {
  readonly id: NodeId
  readonly kind: 'step' | 'terminal' | 'draft-empty'
  readonly title: LocalisedText
  readonly position?: CanvasPosition
  readonly terminalLabel?: LocalisedText
  readonly optionCount: number
  readonly hasMainImage: boolean
}

export interface GraphTopologyEdge {
  readonly id: string // deterministic `${source}:${index}`
  readonly source: NodeId
  readonly index: number
  readonly label: LocalisedText
  readonly target:
    | { readonly kind: 'local'; readonly nodeId: NodeId }
    | {
        readonly kind: 'external'
        readonly treeId: TreeId
        readonly nodeId: NodeId
        readonly ref: string
        readonly status: 'available' | 'unavailable'
        readonly treeTitle?: LocalisedText
        readonly nodeTitle?: LocalisedText
      }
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
```

- **Included Nodes:** All non-explanation Nodes (`step`, `terminal`, and `draft-empty` in drafts) in file order. `explanation` Nodes (side-bubbles) are excluded from the main canvas graph; `optionCount` reports how many side-bubbles attach to each Node.
- **Public endpoint (`GET /<tree-id>/graph.json`):**
  - Serves `GraphTopology` for servable published Trees only; returns `404` for hidden, refused, or unknown Trees.
  - Headers: `Content-Type: application/json; charset=utf-8`, `Cache-Control: public, max-age=60`, `Access-Control-Allow-Origin: *`, `X-Content-Type-Options: nosniff`. Never sets a cookie.
- **Admin endpoint (`GET /admin/api/trees/<tree-id>/graph`):**
  - Requires authenticated session + `'read'` permission on `<tree-id>`.
  - Returns the identical `GraphTopology` shape projected from `draft.json` (with `ADMIN_HEADERS: noindex, no-store`), so `<GraphCanvas />` uses one single data contract across Public View, Preview, and Editor.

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
  1. Chrome bar: back-to-overview button, Tree logo (from Theme), public Author mention, language switcher, **one-click Share / Copy Link button** copying `/<tree-id>` (with non-default `?lang`), and `Editor` button.
  2. Optional cover image (`startPage.image`), clickable to open Enlarged View displaying accessible `description` and mandatory `credit`.
  3. Large editorial display title (`startPage.title`), participating Lab/Author attribution.
  4. Scrollable rich-text introduction (`startPage.description`), supporting the CommonMark subset and optional portalled Explainer popovers (`startPage.explainers`).
  5. **Exactly one primary CTA button** displaying `startPage.buttonLabel[lang]` when provided, or chrome `startTree` (*"Start tree"* / *"Start boom"*) when omitted. Clicking enters `/<tree-id>/<root>` (preserving non-default `?lang`).
  6. Permanent *"not legal advice"* disclaimer footer.
- **Theming:** Styled with the Tree's Theme (`--elsa-*` colours, custom fonts, optional background image + opacity).
- **Direct Node bypass:** Opening `/<tree-id>/<node-id>` directly always opens that Node's Individual Bubble View and never redirects back to the Starting Page.

---

## 7. Individual Bubble View, Scrollable Content, and Unbounded Relations

### 7.1 Bounded Scrollable Bubble & Side-Bubble Overlay Interior

V2 retires V1's brittle "zero scroll anywhere / minimum-size notice" constraint in favour of clean, predictable internal scrolling:

- **Bubble shell (`<BubbleShape />`):** Renders the Node inside either the classic round circle/pill (default) or the parametric Fourier thought-bubble SVG (`theme.bubbleShape`, Section 8).
- **Scrollable interior (`data-scroll-body="true"`):**
  - Placed strictly inside the Bubble's safe content bounds (`safeInsetPct` when Fourier shape is active).
  - Contains: main image (`images[0]`, clickable for Enlarged View), Node `title`, rich-text `description` (up to 10,000 chars), and inline **Sources** (`Sources` / `Bronnen`, grouped/labelled by `legal`, `case-law`, `literature`, links opening in a new tab).
  - Smooth vertical overflow scrolling with `tabIndex={0}` for keyboard scrolling and subtle top/bottom overflow fade masks indicating additional content.
- **Portalled Explainer popovers:**
  - Every `[words](#id)` mark renders an interactive trigger (`hover`, `focus`, and `tap`/click) whose Radix Popover/Tooltip renders inside a **React Portal** at the document root.
  - Because popovers are portalled, the Bubble's scroll container and Fourier SVG contour can **never** clip an open Explainer popover.
- **Side-Bubble Overlays (`options`):**
  - Option buttons display beside the Bubble (collapsing cleanly on narrow mobile viewports) with each target `explanation` Node's main image and title.
  - Clicking an Option opens the `explanation` Node in an accessible Radix Dialog/Overlay containing its main image, title, **scrollable** rich-text description (`data-scroll-body="true"`), Sources, Explainers, and Carousel — closed by its close button, `Escape`, or backdrop click without changing the URL.
- **Carousel & Enlarged View:**
  - Secondary images (`images[1..]`) appear as a horizontal strip at the Bubble's lower edge with no visible caption under thumbnails (`description` is `alt`, `credit` is accessible description).
  - Clicking any image (main image, Carousel thumbnail, or Starting Page cover image) opens the Enlarged View modal showing the full image, accessible description, and complete `credit`.

### 7.2 Unbounded Named Relation Tray

- Replaces V1's fixed 2–5 Answer row with a responsive, spring-animated relation tray below the Bubble accommodating **any number** of outgoing `relations` (1, 2, 5, 12, 25+):
  - Displays each relation's localised `label` text cleanly, with an accessible label combining the relation label and target title.
  - **Local relations (`target.kind === 'local'`):** Navigate immediately to `/<tree-id>/<targetNodeId>?trail=<updatedTrail>` (plus non-default `&lang`).
  - **Available external relations (`target.kind === 'external'`, `status === 'available'`):** Carry a subtle external-portal icon and hint (`crossTreeRelationHint`); clicking opens `<CrossTreeConfirmDialog />` (Section 10).
  - **Unavailable external relations (`status === 'unavailable'`):** Rendered as a disabled button (`disabled`, `aria-disabled="true"`) carrying the `crossTreeUnavailable` badge — never a broken link or 404.
- **Terminal Node:** Shows the `terminal.label` badge and a `"Start again"` button leading back to `/<tree-id>` (when `startPage` is enabled) or `/<tree-id>/<root>` (when disabled), clearing the Trail.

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

## 9. Knowledge Graph Canvas View (`<GraphCanvas />`)

- **Library & SSR seam:** Built on `@xyflow/react` (MIT) strictly inside a `'use client'` module boundary with zero SSR/hydration errors, paired with a deterministic cycle-safe automatic layout engine (`@dagrejs/dagre` or `elkjs`) for any Node lacking persisted `position`.
- **Data source:** Consumes `GraphTopology` (`GET /<tree-id>/graph.json` on public pages; `GET /admin/api/trees/<tree-id>/graph` in Preview and Editor) — never loads full descriptions or full-resolution images up front.
- **Visual elements:**
  - **Graph Nodes:** Styled with the Tree's `--elsa-*` palette, custom fonts, and classic circle or miniature Fourier `BubbleShape` silhouette; displays Node title, kind badge (step / terminal), optional side-bubble count badge (`optionCount > 0`), and a crisp highlight ring on `activeNodeId`.
  - **Named Relation Edges:** Directed connectors carrying the localised `relation.label` string as a legible pill label. Cyclic edges and parallel edges between two nodes route cleanly without hiding labels.
  - **Cross-Tree Portals:** External targets (`target.kind === 'external'`) render as distinct portal nodes (displaying target Tree title + target Node title for `'available'`, or muted dashed `crossTreeUnavailable` badge for `'unavailable'`). Clicking an available portal triggers `<CrossTreeConfirmDialog />` (Section 10).
- **Controls:** Mouse/trackpad pan & drag, wheel/pinch zoom, floating controls for Zoom In, Zoom Out, Fit Whole Graph, Center on Current Node, toggleable MiniMap, and quick in-graph step search jump.
- **Bubble / Graph View Toggle:** Segmented switch in the Tree chrome bar (`bubbleView` / `graphView`) synced with `?view=graph`. Switching from Bubble View centers/highlights the current Node on the canvas; clicking a local Node on the canvas switches to Individual Bubble View at `/<tree-id>/<node-id>` (preserving Trail).
- **Reusable Editor Seam (`GraphCanvasProps`):**
  ```ts
  export interface GraphCanvasProps {
    topology: GraphTopology
    lang: string
    activeNodeId: NodeId
    editable?: boolean
    onNodeSelect: (nodeId: NodeId) => void
    onExternalPortalSelect?: (edge: Extract<GraphTopologyEdge['target'], { kind: 'external' }>) => void
    onNodePositionCommit?: (nodeId: NodeId, position: CanvasPosition) => void
  }
  ```
  - In read-only public/preview mode (`editable = false`), node dragging is disabled (or non-persistent) and clicking a node invokes `onNodeSelect`.
  - In Editor mode (`editable = true`, #291), dragging a node invokes `onNodePositionCommit` on drag stop to persist `position: { x, y }` through the autosave queue, and clicking a node opens its Bubble editor.

---

## 10. Cross-Tree Confirmation Popup, Trail, and Unavailable Targets

### 10.1 Confirmation Popup (`<CrossTreeConfirmDialog />`)

Shared between Individual Bubble View (#287) and Graph Canvas View (#288), built on Radix `AlertDialog` (`src/components/ui/`):

- **Shown whenever** a reader clicks an **available** cross-tree relation button or Graph Canvas portal.
- **Copy:**
  - `en`: Title `"Leave this decision tree?"` / Body `"You will move to a different decision tree (<Target Tree Title>), but you can always go back."` / Actions `"Continue"`, `"Cancel"`.
  - `nl`: Title `"Deze beslisboom verlaten?"` / Body `"U gaat naar een andere beslisboom (<Target Tree Title>), maar u kunt altijd terug."` / Actions `"Doorgaan"`, `"Annuleren"`.
- **Cancel / Escape:** Closes dialog with zero state or URL change and returns keyboard focus to the triggering control.
- **Continue:**
  1. Re-verifies target availability (protects against mid-session unpublish while the dialog was open). If target became unavailable, closes dialog and updates the link to the disabled unavailable state without navigating to a 404.
  2. Appends `<currentTreeId>:<currentNodeId>` to the Trail (evicting oldest entry if length exceeds `MAX_TRAIL_ENTRIES = 50`).
  3. Negotiates target language: keeps current `lang` if declared by target Tree (omitting `?lang` if it equals target `defaultLanguage`), else omits `?lang` so the target Tree opens in its own `defaultLanguage`.
  4. Navigates to `/<targetTreeId>/<targetNodeId>?trail=<updatedTrail>` (entering Individual Bubble View in the target Tree's Theme).

### 10.2 Back / Up Arrow Navigation

- When the Trail has at least one **live** ancestor (checked from newest to oldest via `Store.resolveCrossTreeTarget`):
  - The back/up arrow displays above the Bubble (accessible name `up(ancestorNodeTitle)`).
  - Clicking pops everything after that live ancestor and navigates to `/<ancestorTreeId>/<ancestorNodeId>` with the remaining Trail (preserving language if declared by the ancestor Tree).
  - Any intermediate ancestor whose Tree or Node was unpublished/deleted mid-session is skipped automatically so the reader is never sent to a 404.
- When the Trail has no live ancestors AND the reader is on `tree.manifest.root` AND `tree.manifest.startPage` is enabled:
  - The back/up arrow returns cleanly to the Starting Page `/<tree-id>` (preserving non-default `?lang`).
- Otherwise (no live ancestors and no Starting Page to return to), no back arrow is shown.

### 10.3 Privacy & Resilience Guarantee

- `Store.resolveCrossTreeTarget` queries **servable published Trees only** (`published(treeId)`).
- Hidden drafts, refused Trees, and nonexistent Tree IDs all return `{ status: 'unavailable', reason: 'tree-not-found' }` — zero existence oracle and zero draft content leak.

---

## 11. Theme Delivery and Editor UI Isolation (`src/theme.ts`)

- **Single `<style>` emission (`ThemeStyle`):** Emits `@font-face` rules for Tree WOFF2 fonts and `:root` custom properties:
  - `--elsa-background`, `--elsa-surface`, `--elsa-text`, `--elsa-text-muted`, `--elsa-accent`, `--elsa-accent-secondary`, `--elsa-danger`
  - Derived contrast/luminance tokens: `--elsa-on-accent`, `--elsa-on-accent-secondary`, `--elsa-on-danger`, `--elsa-scrim`, `color-scheme`
  - Font stacks: `--elsa-font-body`, `--elsa-font-heading`
  - Background layer: `--elsa-background-image`, `--elsa-background-image-opacity`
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
| `GET /admin/api/trees/<t>/graph` | Draft `GraphTopology` for Editor & Preview `<GraphCanvas />`. |
| `GET /admin/api/external-targets` & `/<t>/nodes` | Published external Tree & Node picker for cross-tree relations (Section 5.4). |

### 13.3 Editor UX & Concurrency Guarantees

- **Autosave flush before mode/route switch:** Switching between Bubble editing, editable Graph Canvas View (`?view=graph`), Starting Page editor, Preview, or another Node MUST `await queue.flushAll()` first so zero typed edits are lost.
- **Relation Target Chooser (`RelationChooserSheet.tsx`):** Three tabs — **New node**, **Existing node in this graph** (supporting convergence & cycles, excluding self), and **External tree node** (searchable published Tree list with Lab + Author + title -> searchable Node list saving `<tree-id>:<node-id>`) — alongside the `"Tree ends here"` toggle when the step has no relations yet.
- **Preview (`/admin/preview/<tree-id>` and `/admin/preview/<tree-id>/<node-id>`):** Authenticated admin-only view rendering a hidden Tree's Starting Page, Individual Bubble View, and Graph Canvas View (`?view=graph`) in the Tree's Theme, with a floating `"Back to the editor"` button returning to the exact step being inspected.

---

## 14. Integration Seams: Labs, Overview Discovery, and Design System

To keep Wave 0 specifications strictly modular with zero overlap:

- **Labs & Overview Discovery (`docs/specs/labs-and-discovery.md`, `ADR-282-*`):** Owns `labs.json`, `ELSA_DATA_DIR/labs/`, `GET /labs/<lab-id>/<file>`, `/admin/api/labs/**`, `/admin/labs`, `Account.labId`, multi-lab Tree participation resolution, `panelLogo` selection/upload & serving, Overview `Tile` layout (Lab/collaboration logo on top, authors beside language badges), and multi-facet Overview search/filters (`?q=&creator=&lab=&contentLang=&tag=`).
  - Shared seam with this spec: `RESERVED_TREE_IDS` reserves `'labs'`; `ExternalTargetTree.labs` reads the safe public Lab summary (`{ id, name }`); `Store` exposes `labs` beside `accounts`/`drafts`.
- **Design System (`docs/specs/design-system.md`, `ADR-283-*`):** Owns Tailwind CSS v4 setup, `@theme` mapping onto `--elsa-*` tokens, Radix UI / shadcn/ui owned primitives in `src/components/ui/` (including `AlertDialog` used by `<CrossTreeConfirmDialog />` and `ScrollArea` used by `<Bubble />`), `motion` (`motion/react`) + `MotionPrimitives` with `<MotionConfig reducedMotion="user">`, icon library, double-bezel card surfaces, and WCAG AA contrast / reduced-motion rules.

---

## 15. Dataset Endpoint and Published Schema

- **`GET /<tree-id>/tree.json`:** Streams the exact bytes of `<ELSA_DATA_DIR>/trees/<tree-id>/tree.json` for servable published Trees (`404` for hidden/unknown).
  - Headers: `Content-Type: application/json; charset=utf-8`, `Link: <https://creativecommons.org/licenses/by/4.0/>; rel="license"`, `Access-Control-Allow-Origin: *`, `Cache-Control: public, max-age=300`, `X-Content-Type-Options: nosniff`. Never sets a cookie.
- **`GET /<tree-id>/graph.json`:** Serves `GraphTopology` JSON (Section 5.3) with `Access-Control-Allow-Origin: *` and no cookies.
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

### 16.5 `llms.txt` (`src/findability/llms.txt`)

`GET /llms.txt`, `text/plain; charset=utf-8`, `Cache-Control: public, max-age=3600`.
Signpost listing site summary, disclaimer, every published Tree (linking to its entry page `/<tree-id>` when `startPage` is enabled or `/<tree-id>/<root>` otherwise), each Tree's dataset URL (`/<tree-id>/tree.json`) and lightweight topology URL (`/<tree-id>/graph.json`), `/schemas/elsa-graph-1.json`, the V2 URL grammar (`/<tree-id>`, `/<tree-id>/<node-id>`, `?view=graph`, `?lang=<tag>`), declared languages, and MIT / CC BY 4.0 licences.

---

## 17. Formal Verification Model (`tests/models/test_graph_navigation_model.py`)

Issue #284 MUST implement an executable Python `unittest` formal state-machine model at `tests/models/test_graph_navigation_model.py` (automatically executed by `.github/workflows/agent-pipeline.yml`'s `python3 -m unittest discover -s tests/models -p "test_*.py" -v`), following `.agents/skills/formal-verification/SKILL.md`.

### 17.1 Abstract State (`NavState`)

Frozen dataclass with minimal abstract state:
- `current_tree: str`, `current_node: str` (`"__start__"` when on Starting Page)
- `view_mode: Literal["start", "bubble", "graph"]`
- `trail: tuple[tuple[str, str], ...]` (bounded `<= MAX_TRAIL`, using `MAX_TRAIL = 4` during exhaustive BFS to force eviction coverage in tractable state space)
- `pending_confirm: tuple[str, str] | None` (external `(tree_id, node_id)` awaiting confirmation dialog)
- `published_trees: frozenset[str]` (concurrently toggled by environment actions)

### 17.2 Fixture Topology & Nondeterministic Actions

Multi-tree fixture containing:
- Tree `A`: has `startPage`, root `a1`, cycle `a1 <-> a2`, diamond convergence `a1 -> a3` and `a2 -> a3`, cross-tree relations `a2 -> B:b1` and `a1 -> C:c1`.
- Tree `B`: no `startPage`, root `b1`, local relation `b1 -> b2`, cross-tree return `b2 -> A:a1`.
- Tree `C`: root `c1` (subject to concurrent `env_unpublish` / `env_publish`).

Nondeterministic actions explored from every reachable state:
1. `enter_from_start_page` (`start` -> `(current_tree, root)` in `bubble`)
2. `direct_open_node(tree, node)` (always lands in `bubble` on `node` with empty trail, bypassing `startPage`, iff `tree in published_trees`)
3. `toggle_view` (`bubble <-> graph`)
4. `click_local_relation(target_node)` (pushes `(current_tree, current_node)` with FIFO eviction at `MAX_TRAIL`, transitions immediately)
5. `click_external_relation(target_tree, target_node)` (if available: sets `pending_confirm`, does NOT jump yet; if unavailable: safe no-op)
6. `confirm_cross_tree` (re-checks `target_tree in published_trees` to guard TOCTOU race while popup was open; if still live, pushes trail with eviction and lands on `(target_tree, target_node)` in `bubble`; if unpublished during popup, clears `pending_confirm` and stays safely put)
7. `cancel_cross_tree` (clears `pending_confirm`, leaves position/view/trail untouched)
8. `go_back` (scans `trail` newest-to-oldest, skips any entry whose tree is not in `published_trees`, jumps to first live ancestor; or returns to Starting Page if at `root` with `startPage` and empty live trail)
9. `env_unpublish(tree)` / `env_publish(tree)` (concurrent external publish/unpublish of Trees other than initial anchor or any external Tree)

### 17.3 Mandatory Safety & Liveness Invariants

Checked on **every** reachable state in exhaustive BFS:
- **`INV-1` (Bounded Trail under Cycles):** `len(state.trail) <= MAX_TRAIL` always holds, even through unbounded cycles `a1 -> a2 -> a1 -> ...`.
- **`INV-2` (No Unconfirmed Cross-Tree Jump):** `click_external_relation` never mutates `current_tree` directly; crossing via a relation requires `pending_confirm` + `confirm_cross_tree`.
- **`INV-3` (No Navigation to Unpublished Target):** No `confirm_cross_tree`, `go_back`, or `direct_open_node` transition ever lands on `(tree, node)` where `tree not in published_trees`.
- **`INV-4` (Direct Node URL Bypasses Start Page):** `direct_open_node(A, a2)` always lands in `view_mode == "bubble"`, `current_node == "a2"`.
- **`INV-5` (Cancel Preserves State):** `cancel_cross_tree` preserves `(current_tree, current_node, view_mode, trail)` identically.
- **`INV-6` (Round-Trip Back Fidelity):** When all visited Trees remain published and Trail has not evicted, `confirm_cross_tree` followed immediately by `go_back` returns to the exact originating `(tree, node)`.
- **`INV-7` (Cycle Reachability Termination):** Cycle-safe BFS reachability (`V-REACH`) over `A` terminates in `<= |V|` steps without revisiting nodes.

### 17.4 Mandatory Bug-Replay Tests (Prove-It-Fails First)

1. `test_bug_replay_unbounded_cycle_trail`: Proves naive traversal without Trail eviction violates `INV-1` on `a1 -> a2 -> a1 -> ...` and emits a concrete counterexample trace.
2. `test_bug_replay_unpublish_toctou_race`: Proves naive confirmation without live availability re-check violates `INV-3` with trace `click_external_relation(C:c1) -> env_unpublish(C) -> confirm_cross_tree -> LANDED_ON_UNPUBLISHED(C:c1)`.
3. `test_bug_replay_unconfirmed_cross_tree_jump`: Proves skipping `pending_confirm` violates `INV-2`.
4. `test_v2_navigation_protocol_exhaustive_bfs`: Proves all 7 invariants pass across 100% of reachable states of the hardened V2 protocol.

---

## 18. Prevention Hierarchy, Testing, and CI Gates

Every V2 invariant is enforced at the highest effective layer of the Prevention Hierarchy:

1. **Architecture:** Separate public vs. `/admin` routes, portalled Explainer popovers outside scroll containers, presence-based `startPage`, read-only `GraphTopology` without images, and `Store` encapsulation of `ELSA_DATA_DIR`.
2. **Types:** Branded IDs (`TreeId`, `NodeId`), discriminated unions (`RelationTarget`, `CrossTreeResolution`, `Node`, `DraftNode`), exhaustive `switch` checks, typed `Record<ChromeLanguage, Chrome>`.
3. **Formal Model:** `tests/models/test_graph_navigation_model.py` (plus existing `tests/models/test_dispatcher_failover_model.py`) running in deterministic CI.
4. **Real Filesystem & Browser E2E Tests:** Vitest integration suites on real temp `ELSA_DATA_DIR` folders + Playwright E2E suites verifying zero cookies on public routes, zero external runtime requests, zero horizontal overflow across `390x844` / `1280x720` / `1440x900`, accessibility & `prefers-reduced-motion`, Starting Page, Fourier bubbles, cross-tree confirmation popup, Graph Canvas pan/zoom/portals, Labs & multi-facet Overview filters, and Editor workflows.

---

## 19. Repository Layout and Module Seams

```text
schemas/
  elsa-graph-1.json                  Published JSON Schema (Draft 2020-12)
src/
  tree/                              Pure knowledge-graph domain module (zero filesystem store coupling)
    types.ts                         Strict discriminated unions & branded IDs
    grammar.ts                       ID, relation target, language tag, filename, URL, countedText
    validate.ts                      Schema pass + draftSchema() + content rules
    serialise.ts                     Canonical byte-form writer
    loader.ts                        openTree(), draftOf(), GraphTopology projector
    bubble-shape.ts                  Deterministic 4-harmonic polar Fourier SVG generator
  store/                             Single filesystem seam for ELSA_DATA_DIR
    index.ts                         Store interface, openStore(), resolveCrossTreeTarget(), graphTopology()
    drafts.ts                        Queued atomic writes, publish/unpublish, Drafts interface
    edits.ts                         Pure field & structural operation reducers
    accounts.ts                      Accounts, scrypt hashing, labId association
    sessions.ts                      Admin sessions & cookie attributes
    permissions.ts                   Server-side RBAC permit()
    authors.ts                       Public Authors resolution (first-joined order, never Administrator)
    labs.ts                          Labs & multi-lab collaboration logos (#282 / #285)
    images.ts / woff2.ts / write.ts  Magic-byte upload sniffing & atomic writes
  findability/                       robots.ts, sitemap.ts, jsonld.ts, llms.ts
  components/                        Public & shared UI (Bubble, BubbleShape, StartPage, GraphCanvas,
                                     CrossTreeConfirmDialog, Overview, OverviewSearch, Tile, ui/*)
  editor/                            In-place Editor, RelationChooserSheet, ThemePanel, Panel, queue
  app/[lang]/                        Next.js App Router pages and route handlers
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
- `docs/adrs/ADR-281-graph-topology-and-picker-api.md`
- `docs/adrs/ADR-281-cross-tree-routing-and-popup.md`
- `docs/adrs/ADR-281-start-page-and-shareable-urls.md`
- `docs/adrs/ADR-281-scroll-limits-and-bubble-interior.md`
- `docs/adrs/ADR-281-fourier-bubble-shape.md`
- `docs/adrs/ADR-281-formal-graph-navigation-model.md`
