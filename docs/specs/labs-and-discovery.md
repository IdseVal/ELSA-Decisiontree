# ELSA-Decisiontree V2 Specification: Labs, Multi-Lab Collaborations & Overview Discovery

- **Status:** FROZEN — V2 Clean-Slate Baseline
- **Owning issue:** `#282`
- **ADRs:**
  - [ADR-282-labs-entity-and-storage.md](../adrs/ADR-282-labs-entity-and-storage.md)
  - [ADR-282-account-lab-and-privacy-boundary.md](../adrs/ADR-282-account-lab-and-privacy-boundary.md)
  - [ADR-282-multi-lab-trees-and-collaboration-logo.md](../adrs/ADR-282-multi-lab-trees-and-collaboration-logo.md)
  - [ADR-282-multi-facet-overview-search.md](../adrs/ADR-282-multi-facet-overview-search.md)
- **Companion V2 specs:**
  - `docs/CORE_DOCUMENT.md`, `docs/specs/tree-format.md` (`elsa-graph/1`), `docs/specs/application.md` (owned by `#281`)
  - `docs/specs/design-system.md` (owned by `#283`)
- **Downstream build issues:** `#285` (Labs store, APIs, admin UI), `#290` (Overview panels & multi-facet search/filter bar), `#291` (Editor collaboration-logo picker/uploader)

This specification freezes the V2 contracts for administrator-managed **Labs**, **Account-to-Lab associations**, **Multi-Lab Trees & Collaboration Panel Logos**, the **Overview Panel (`Tile`) hierarchy**, and **Multi-Facet Overview Search & Filters**. Because V2 starts from a clean baseline (V1 is archived on branch `version-1.x`), no migration from V1 test data is required; defaults for absent optional fields on freshly seeded stores are still specified so startup is deterministic.

---

## 1. Domain Model & Module Seams

Every contract in this specification sits behind a **deep module** with a narrow interface. Callers (routes and React components) never read `ELSA_DATA_DIR` directly, never assemble filesystem paths, and never filter raw `Account` or `TreeMeta` records on public routes.

| Module | Role & Seam | Who calls it |
| --- | --- | --- |
| `src/store/labs.ts` | Owns `ELSA_DATA_DIR/labs.json`, `ELSA_DATA_DIR/labs/<lab-id>/`, Lab CRUD, image validation/storage, atomic writes, and safe path resolution. | `src/store/index.ts`, admin Lab API routes, `GET /labs/[lab]/[file]` (through `Store`). |
| `src/store/panel-logo.ts` | Pure participating-Lab derivation (`labsOf`), `resolvePanelLogo` state machine, and custom collaboration logo storage helper under `trees/<tree-id>/panel-logo/`. | `src/store/index.ts`, `src/store/drafts.ts`, admin & public panel-logo routes. |
| `src/store/accounts.ts` | Extended with `Account.labId: string | null`, admin-only validation against `Labs`, and `listActive()` returning `{ id, name, labId, labName }`. | `src/store/index.ts`, admin Account routes. |
| `src/store/authors.ts` | Pure author resolution (`authorsOf`, `publicAuthorsOf`) returning safe public display records only — never account IDs, emails, or hashes. | `src/store/index.ts`, `/admin` overview. |
| `src/store/index.ts` | Single store facade (`Store`). Public read methods (`published`, `publishedIds`, `publicLab`, `authorsOfTree`, `labsOfTree`, `panelLogoOfTree`, `labImagePath`, `panelLogoImagePath`) enforce the privacy seam by construction. | Public pages/routes and admin pages/routes. |
| `src/discovery.ts` | Pure multi-facet search & filter engine (`parseDiscoveryQuery`, `serializeDiscoveryQuery`, `buildDiscoveryFacets`, `filterDiscoveryItems`, `hasActiveFilters`). Zero store or DOM imports so SSR and client execute the exact same logic. | `src/app/[lang]/page.tsx`, `src/components/OverviewSearch.tsx`. |
| `src/search.ts` | Extended `searchText` folding titles, plain descriptions, tags (all declared languages), author names, and participating Lab names. | `src/app/[lang]/page.tsx`, `src/discovery.ts`. |
| `src/url.ts` | Adds `labImageHref`, `panelLogoHref`, `adminPanelLogoHref`, and `discoveryHref`. | Components and routes. |

**Architectural separation invariant:** `src/tree/` (`elsa-graph/1` loader, validator, serializer) MUST remain completely oblivious to `Labs`, `Accounts`, `TreeMeta.panelLogo`, and `ELSA_DATA_DIR`. All Lab and collaboration-logo metadata is deployment-scoped store state, never embedded into `tree.json`.

---

## 2. Lab Entity & `ELSA_DATA_DIR` Storage

### 2.1 `labs.json` Schema

Stored at `ELSA_DATA_DIR/labs.json` as a UTF-8 JSON array terminated with `\n`, written atomically via `writeAtomic`:

```ts
export interface Lab {
  /** Immutable server-generated slug matching `isId` (`^[a-z0-9]+(-[a-z0-9]+)*$`, 1..64 chars). */
  readonly id: string
  /** Display name, plain text, 1..80 Unicode code points, trimmed; unique by `labNameKey`. */
  name: string
  /** Safe filename under `ELSA_DATA_DIR/labs/<id>/<file>`, or `null` when no logo is uploaded. */
  image: string | null
  /** `false` when archived: hidden from new assignments, retained for existing attributions. */
  active: boolean
  /** ISO 8601 UTC timestamp (`new Date().toISOString()`). */
  readonly createdAt: string
}

/** What admin APIs return for a Lab (adds resolved URL and live reference counts). */
export interface AdminLab extends Lab {
  readonly imageHref: string | null
  readonly accountCount: number
  readonly treeCount: number
}

/** Safe public projection of a Lab. Never carries internal counts or admin flags. */
export interface PublicLab {
  readonly id: string
  readonly name: string
  readonly imageHref: string | null
}
```

#### Rules & Grammars

- **Name (`name`):** Trimmed plain string, `1` to `80` Unicode code points (`[...trimmed].length`), no ASCII control characters (`[\x00-\x1f\x7f]`).
- **Name uniqueness (`labNameKey`):**
  ```ts
  export function labNameKey(name: string): string {
    return name.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase()
  }
  ```
  Two Labs (active or archived) may never share the same `labNameKey`. Attempting to create or rename to an existing key fails with `422` (`field: 'name'`, `error: 'name-taken'`).
- **ID generation (`slugifyLabId`):** Generated once by the server on `POST /admin/api/labs` from `name`:
  1. `name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()`
  2. Replace every run outside `[a-z0-9]` with `-`, strip leading/trailing `-`, slice to at most `56` characters, strip trailing `-`.
  3. If empty, use `'lab'`.
  4. If the candidate ID already exists in `labs.json`, append `-2`, `-3`, ... until unused.
  5. Result MUST pass `isId` (`^[a-z0-9]+(-[a-z0-9]+)*$`, length `<= 64`).
  6. Once assigned, `Lab.id` is **immutable** (renaming `Lab.name` never changes `Lab.id`, preserving `Account.labId`, `TreeMeta.panelLogo`, `GET /labs/<id>/<file>`, and shared `/?lab=<id>` URLs).
- **Missing `labs.json`:** Treated as `[]` on startup (never fails boot). A corrupt non-JSON or non-array `labs.json` fails startup loudly with a clear error message.

### 2.2 Filesystem Layout & Atomic Persistence

```text
ELSA_DATA_DIR/
├── lock
├── accounts.json
├── sessions.json
├── labs.json
├── labs/
│   └── <lab-id>/
│       └── <stem>-<8hex>.<ext>
└── trees/
    └── <tree-id>/
        ├── tree.json
        ├── draft.json
        ├── meta.json
        ├── images/
        ├── theme/
        └── panel-logo/
            └── <stem>-<8hex>.<ext>
```

- **Write serialization:** All mutations to `labs.json` and `ELSA_DATA_DIR/labs/<lab-id>/` execute through a single promise queue in `src/store/labs.ts`, and every file write uses `writeAtomic` (`<target>.tmp` + POSIX `rename`).
- **Startup temporary cleanup:** `removeTemporaries` in `src/store/index.ts` sweeps `ELSA_DATA_DIR/labs/`, every `ELSA_DATA_DIR/labs/<lab-id>/`, and every `ELSA_DATA_DIR/trees/<tree-id>/panel-logo/` for stale `*.tmp` files left by an interrupted crash.
- **Crash-safe image replacement order:**
  1. Validate bytes (size cap, magic-byte sniff, pixel dimensions).
  2. Compute content-hashed safe filename `<stem>-<8hex>.<ext>`.
  3. `mkdir(labDir, { recursive: true })` and `writeAtomic(path.join(labDir, nextFile), bytes)`.
  4. Update `lab.image = nextFile` and `writeAtomic(labsJsonPath, serialized)`.
  5. **Only after step 4 resolves**, if `previousFile && previousFile !== nextFile`, best-effort `rm(path.join(labDir, previousFile), { force: true })`.
  A crash at any step leaves `labs.json` pointing exclusively to an existing, complete image file.
- **Reserved Tree IDs:** `RESERVED_TREE_IDS` in `src/store/drafts.ts` MUST include `'labs'`:
  ```ts
  export const RESERVED_TREE_IDS: readonly string[] = ['images', 'theme', 'schemas', 'admin', 'labs']
  ```
  This prevents any Tree from ever claiming the `/labs/...` URL prefix.

### 2.3 Strict Image Upload Validation (Shared by Lab Logos & Custom Collaboration Logos)

Both `POST /admin/api/labs/<id>/image` and `POST /admin/api/trees/<tree>/panel-logo/image` enforce one shared pure validator (`validateLogoUpload` in `src/store/images.ts`):

| Check | Rule | Refusal |
| --- | --- | --- |
| Byte size | Read via streaming `readCapped(request, MAX_IMAGE_BYTES + MULTIPART_OVERHEAD)`; file payload `1 <= bytes.length <= 5 * 1024 * 1024` (5 MiB). | `413` `{ error: 'too-large', field: 'file' }` |
| Format (magic bytes only) | Sniffed via `sniff(bytes)`. Accepted extensions: **`'png' \| 'jpg' \| 'webp'`** ONLY. **SVG and GIF are strictly refused** (SVG can execute script; animated GIFs are disallowed for brand marks). Client `Content-Type` and extension are ignored. | `415` `{ error: 'unsupported-media-type', field: 'file' }` |
| Pixel dimensions | `1 <= width <= 4096` and `1 <= height <= 4096` (parsed from IHDR / SOF / VP8 header). | `422` `{ error: 'image-dimensions', field: 'file' }` |
| Filename grammar | Server-generated `<stem>-<8-hex-sha256>.<ext>` (fallback stem `'logo'`), verified against `LAB_IMAGE_FILE = /^[a-z0-9]+([._-][a-z0-9]+)*\.(png\|jpg\|webp)$/`. | Internal invariant error if violated (impossible by construction). |

### 2.4 Public Lab Image Serving (`GET /labs/<lab-id>/<file>`)

- **Next.js route location:** `src/app/[lang]/labs/[lab]/[file]/route.ts` (lives under `[lang]` because `next.config.ts` rewrites every non-`_next` path to `/<lang>/<path>`; the route ignores `[lang]`).
- **URL helper (`src/url.ts`):**
  ```ts
  export function labImageHref(labId: string, file: string): string {
    return `/labs/${encodeURIComponent(labId)}/${encodeURIComponent(file)}`
  }
  ```
- **Path-traversal & exposure defense (all four checks required):**
  1. `isId(labId)` MUST be true.
  2. `LAB_IMAGE_FILE.test(file)` MUST be true.
  3. `lab = labs.get(labId)` MUST exist AND `lab.image === file` (arbitrary files in the directory are never served).
  4. Resolved path `abs = path.resolve(labsDir, labId, file)` MUST satisfy `abs.startsWith(path.resolve(labsDir, labId) + path.sep)`.
  Any failed check returns uniform `404 Not Found` with empty body (`null`), identical to `assetResponse(null, ...)`.
- **Response headers (identical to `SHARED_HEADERS` in `src/assets.ts`):**
  - `Content-Type`: from resolved extension (`png` -> `image/png`, `jpg` -> `image/jpeg`, `webp` -> `image/webp`)
  - `Cache-Control: public, max-age=3600`
  - `Content-Security-Policy: default-src 'none'; sandbox`
  - `X-Content-Type-Options: nosniff`
  - `Content-Disposition: inline`
  - **NEVER** sets `Set-Cookie`.

### 2.5 Admin Lab API Routes

Every route below:
1. Calls `authenticated(request, { upload })` first (enforcing session + 3-layer CSRF protection, returning `401` or `403`).
2. Requires `session.account.administrator === true` (returns `403` `{ error: 'forbidden', field: null }` for non-administrators — enforced both at the route and inside `Labs` store methods).
3. Returns `ADMIN_HEADERS` (`X-Robots-Tag: noindex, nofollow`, `Cache-Control: no-store`).

| Method & Route | Request | Success | Error Responses |
| --- | --- | --- | --- |
| `GET /admin/api/labs` | — | `200` `AdminLab[]` (creation order) | `401`, `403` |
| `POST /admin/api/labs` | JSON `{ name: string }` | `201` `AdminLab` (`image: null`, `active: true`) | `401`, `403`, `422` (`malformed`, `name-length`, `name-taken`) |
| `PATCH /admin/api/labs/<id>` | JSON `{ name?: string, active?: boolean, image?: null }` | `200` `AdminLab` | `401`, `403`, `404` (`not-found`), `422` (`malformed`, `name-length`, `name-taken`) |
| `DELETE /admin/api/labs/<id>` | — | `204` (no body; deletes `labs/<id>/` recursively) | `401`, `403`, `404` (`not-found`), `409` `{ error: 'lab-in-use', accounts: number, trees: number }` |
| `POST /admin/api/labs/<id>/image` | `multipart/form-data` with single image file | `200` `AdminLab` (with updated `image` & `imageHref`) | `401`, `403`, `404` (`not-found`), `413` (`too-large`), `415` (`unsupported-media-type`), `422` (`malformed`, `image-dimensions`) |

#### Delete vs. Archive Semantics

- **Archive (`PATCH { active: false }`):** Always permitted, reversible (`PATCH { active: true }`). Archived Labs disappear from the "Assign Lab" dropdown for new account assignments and from multi-lab logo selection choices for newly selected logos, while preserving all existing attributions and image serving for published Trees.
- **Delete (`DELETE /admin/api/labs/<id>`):** Permanently removes the Lab record and `ELSA_DATA_DIR/labs/<id>/` **only when unused**: zero accounts have `account.labId === id` AND zero Trees actively pin `{ kind: 'lab', labId: id }` while `id` is in their participating Labs. If referenced, returns `409 Conflict` with `{ error: 'lab-in-use', accounts, trees }` so an administrator can never accidentally strip attribution off live Trees.
- **Image removal (`PATCH { image: null }`):** Clears `lab.image` atomically in `labs.json` and then removes the old file from disk. Sending a non-null `image` string via `PATCH` is rejected with `422` (`field: 'image'`, `error: 'malformed'`) — images may only be set via `POST /admin/api/labs/<id>/image`.

#### Admin UI (`/admin/labs`)

- Linked from `AdminChrome` for the administrator only (next to `Accounts`). Non-administrators visiting `/admin/labs` receive `403` (`forbidden()`).
- Displays every Lab (active and archived) with logo thumbnail (or clean placeholder), name, active/archived badge, assigned account count, and row actions: **Upload / Replace logo** (with live preview), **Remove logo** (when image exists), **Rename**, **Archive / Reactivate**, and **Delete** (enabled with confirmation only when `accountCount === 0 && treeCount === 0`, otherwise shows explanatory hint).

---

## 3. Account-to-Lab Association & Strict Privacy Boundary

### 3.1 `Account.labId` Schema & APIs

`Account` in `src/store/accounts.ts` gains one field:

```ts
export interface Account {
  id: string
  name: string
  email: string | null
  passwordHash: string
  active: boolean
  administrator: boolean
  /** Assigned Lab ID (`Lab.id`), or `null` when unaffiliated. Admin-only writable. */
  labId: string | null
  createdAt: string
}

export interface AccountChange {
  name?: string
  email?: string
  active?: boolean
  password?: string
  currentPassword?: string
  /** Administrator only. `null` clears; non-null must name an active Lab. */
  labId?: string | null
}
```

- **Default on read:** If an account object in `accounts.json` lacks `labId` (e.g., freshly seeded administrator), `openAccounts` normalizes `account.labId = account.labId ?? null`.
- **Creation (`POST /admin/api/accounts`):** Accepts optional `labId?: string | null` (defaults to `null`). Non-null value must exist in `labs` and have `active === true`; otherwise `422` (`field: 'labId'`, `error: 'lab-not-found'` or `'lab-inactive'`).
- **Update (`PATCH /admin/api/accounts/<id>`):**
  - If `change.labId !== undefined` and `!by.administrator`: `403` (`field: 'labId'`, `error: 'forbidden'`).
  - If `change.labId !== undefined` and `change.labId !== null`: must be a string naming an existing Lab; if `change.labId !== account.labId` and `!lab.active`, reject with `422` (`field: 'labId'`, `error: 'lab-inactive'`). If unknown ID, reject with `422` (`field: 'labId'`, `error: 'lab-not-found'`).
  - Changing `labId` does **not** end the account's sessions.
  - Audit log appends `'labId'` to the fixed-word key list (never logging the value).
- **Collaborator invitation list (`GET /admin/api/accounts` -> `accounts.listActive()`):**
  Returns:
  ```ts
  export interface ActiveAccountSummary {
    readonly id: string
    readonly name: string
    readonly labId: string | null
    readonly labName: string | null
  }
  ```
  Active accounts only; never emails, never password hashes, never deactivated accounts.

### 3.2 Displaying a User's Lab Next to Their Name

| Surface | Display Rule |
| --- | --- |
| `/admin/accounts` | Each account row displays the Lab badge (Lab name, muted `noLab` label when `null`) directly beside the account's display name. Both the "New account" Sheet and each row's "Set lab" / edit Sheet offer a `<select>` of active Labs (plus "No lab" option; if the account currently holds an archived Lab, that option stays selected until changed). |
| `/admin/account` | Shows the user's assigned Lab read-only beside/under their display name with `labHelp` ("Ask your administrator to change it."), and updates `nameShownPublicly` to inform non-admin users that their name and Lab appear on public pages of Trees they create or collaborate on. |
| Editor Collaborator picker & Collaborators list | Shows `Name` + Lab badge (e.g., `Anna de Vries · ELSA Lab Agrifood`) when `labName !== null`, so creators immediately see which Lab each collaborator represents. |
| Public Overview Panel (`Tile`) & Public Author Mentions | Displays Author display name(s) right next to the Tree's language badges, plus participating Lab badge(s) on the panel. Where individual author-to-lab pairing is rendered (e.g., accessible description / author chip in multi-lab contexts), uses `PublicAuthor` (`{ name, lab: { id, name } | null }`). |

### 3.3 Strict Privacy Boundary (Non-Negotiable Seam)

Public routes and components MUST ONLY call narrow public `Store` methods:

```ts
export interface PublicAuthor {
  readonly name: string
  readonly lab: { readonly id: string; readonly name: string } | null
}

// Public read members on `Store` (src/store/index.ts):
export interface PublicStoreSurface {
  published(id: string): Tree | null
  publishedIds(): string[]
  /** Safe public Lab record (never counts or admin flags); null if unknown. */
  publicLab(id: string): PublicLab | null
  /** Authors of a servable published Tree in join order; `[]` for hidden/unknown/unservable. */
  authorsOfTree(id: string): PublicAuthor[]
  /** Backward-compatible name list (derived from `authorsOfTree(id).map(a => a.name)`). */
  authors(id: string): string[]
  /** Participating Labs of a servable published Tree, deduplicated in join order; `[]` if not served. */
  labsOfTree(id: string): PublicLab[]
  /** Resolved panel logo for a servable published Tree; `null` if not served. */
  panelLogoOfTree(id: string): ResolvedPanelLogo | null
  /** Safe filesystem path for `GET /labs/<lab-id>/<file>`, or `null`. */
  labImagePath(labId: string, file: string): string | null
  /** Safe filesystem path for `GET /<tree-id>/panel-logo/<file>` (servable published Trees only), or `null`. */
  panelLogoImagePath(treeId: string, file: string): string | null
}
```

#### Public Exposure Matrix

| Data | Public Overview (`/`) | Public Tree / Node Pages | `GET /labs/<id>/<file>` | `GET /<tree>/panel-logo/<file>` | `tree.json`, JSON-LD, `llms.txt`, `sitemap.xml` |
| --- | --- | --- | --- | --- | --- |
| Published Tree's Author `name` + Lab `{ id, name }` | Allowed | Allowed (mention) | Never | Never | **NEVER** |
| Published Tree's participating `PublicLab` (`id`, `name`, `imageHref`) | Allowed (tile + Lab filter) | Allowed | Image bytes only | Never | **NEVER** |
| Published Tree's custom collaboration logo | Allowed (`imageHref`) | Never needed | Never | Image bytes only | **NEVER** |
| Hidden / unservable Tree's authors, Labs, or custom logo | **NEVER** | **NEVER (404)** | N/A | **NEVER (404)** | **NEVER** |
| `Account.id`, `Account.email`, `Account.passwordHash`, `Account.active`, `Account.createdAt` | **NEVER** | **NEVER** | **NEVER** | **NEVER** | **NEVER** |
| Administrator's `name` or `labId` | **NEVER** | **NEVER** | **NEVER** | **NEVER** | **NEVER** |
| Unreferenced Lab (0 published Trees) | **NEVER in filter list** | **NEVER** | Allowed for valid `lab.image` (org asset; reveals no account or hidden Tree) | Never | **NEVER** |

---

## 4. Multi-Lab Trees, Collaboration Panel Logo & Overview Panel (`Tile`)

### 4.1 Participating Labs Derivation (`labsOf`)

One pure function in `src/store/panel-logo.ts` is the sole authority for which Labs participate in a Tree:

```ts
export function labsOf(
  meta: Pick<TreeMeta, 'creator' | 'collaborators' | 'joined'>,
  accounts: Pick<Accounts, 'get'>,
  labs: Pick<Labs, 'get'>,
): PublicLab[]
```

**Algorithm:**
1. Initialize `seen = new Set<string>()` and `result: PublicLab[] = []`.
2. Iterate `accountId` over `new Set(meta.joined)` (preserves first-join order; duplicates ignored).
3. Skip if `accountId !== meta.creator && !meta.collaborators.includes(accountId)`.
4. Look up `account = accounts.get(accountId)`.
5. Skip if `!account || account.administrator || account.labId === null`.
6. Look up `lab = labs.get(account.labId)`.
7. Skip if `!lab || seen.has(lab.id)`.
8. Add `lab.id` to `seen` and push `{ id: lab.id, name: lab.name, imageHref: lab.image ? labImageHref(lab.id, lab.image) : null }`.
9. Return `result`.

**Key properties:**
- **Single-Lab Tree (`result.length === 1`):** All affiliated role-holders belong to one Lab (whether one author or five collaborators from the same Lab).
- **Multi-Lab Collaboration Tree (`result.length >= 2`):** Role-holders span 2 or more distinct Labs. Every participating Lab is returned in join order and indexed for the overview's `lab` filter.
- **Deactivated accounts & archived Labs:** Retained while the account still holds a role on the Tree (consistent with `authorsOf`). Removing the collaborator drops their Lab unless another remaining author shares it.
- **Administrator:** Never contributes a Lab.

### 4.2 `TreeMeta.panelLogo` Storage Contract

Stored as an optional field on `TreeMeta` in `ELSA_DATA_DIR/trees/<tree-id>/meta.json` (defaulting to `{ kind: 'auto' }` when absent):

```ts
export type PanelLogoChoice =
  | { readonly kind: 'auto' }
  | { readonly kind: 'lab'; readonly labId: string }
  | { readonly kind: 'custom'; readonly file: string; readonly alt?: string }
```

Custom collaboration logo files are stored at `ELSA_DATA_DIR/trees/<tree-id>/panel-logo/<file>` using the exact same `validateLogoUpload` rules (PNG/JPEG/WebP, max 5 MiB, max 4096x4096, server-generated `<stem>-<8hex>.<ext>` matching `LAB_IMAGE_FILE`) and the same crash-safe write-before-cleanup sequence as Lab logos.

### 4.3 Panel Logo Resolution Algorithm (`resolvePanelLogo`)

```ts
export type PanelLogoSource =
  | 'single-lab'
  | 'selected-lab'
  | 'custom-collaboration'
  | 'multi-lab-fallback'
  | 'theme-logo'
  | 'none'

export interface ResolvedPanelLogo {
  readonly source: PanelLogoSource
  readonly imageHref: string | null
  readonly alt: string
  readonly labId: string | null
  /** True iff `participatingLabs.length >= 2` and no valid explicit multi-lab choice is active. */
  readonly needsSelection: boolean
}
```

#### Resolution Truth Table

Given `participatingLabs`, `choice = meta.panelLogo ?? { kind: 'auto' }`, optional `themeLogo` (`{ imageHref, alt }`), and `hrefMode: 'public' | 'admin'`:

| `participatingLabs.length` | Active `choice` condition | `source` | `imageHref` | `alt` | `labId` | `needsSelection` |
| --- | --- | --- | --- | --- | --- | --- |
| `>= 2` (Multi-Lab) | `choice.kind === 'custom'` and `choice.file` exists in `panel-logo/` | `'custom-collaboration'` | `panelLogoHref(treeId, choice.file)` (or `adminPanelLogoHref` in admin mode) | `choice.alt?.trim() \|\| joinedLabNames` | `null` | `false` |
| `>= 2` (Multi-Lab) | `choice.kind === 'lab'` and `lab = participatingLabs.find(l => l.id === choice.labId)` has `lab.imageHref !== null` | `'selected-lab'` | `lab.imageHref` | `lab.name` | `lab.id` | `false` |
| `>= 2` (Multi-Lab) | Otherwise (`auto`, stale `labId`, or selected Lab has `image === null`): first `lab` in `participatingLabs` with `imageHref !== null` exists | `'multi-lab-fallback'` | `firstLabWithImage.imageHref` | `firstLabWithImage.name` | `firstLabWithImage.id` | **`true`** |
| `>= 2` (Multi-Lab) | Otherwise, and `themeLogo` exists | `'theme-logo'` | `themeLogo.imageHref` | `themeLogo.alt` | `null` | **`true`** |
| `>= 2` (Multi-Lab) | Otherwise | `'none'` | `null` | `joinedLabNames` | `null` | **`true`** |
| `1` (Single-Lab) | `onlyLab.imageHref !== null` | `'single-lab'` | `onlyLab.imageHref` | `onlyLab.name` | `onlyLab.id` | `false` |
| `1` (Single-Lab) | `onlyLab.imageHref === null` and `themeLogo` exists | `'theme-logo'` | `themeLogo.imageHref` | `themeLogo.alt` | `null` | `false` |
| `1` (Single-Lab) | Otherwise | `'none'` | `null` | `onlyLab.name` | `onlyLab.id` | `false` |
| `0` (No Lab) | `themeLogo` exists | `'theme-logo'` | `themeLogo.imageHref` | `themeLogo.alt` | `null` | `false` |
| `0` (No Lab) | Otherwise | `'none'` | `null` | `''` | `null` | `false` |

Where `joinedLabNames = participatingLabs.map(l => l.name).join(' & ')`.

**Editor nudge rule:** When `needsSelection === true` on a Multi-Lab Tree, the Tree Settings / Theme panel renders a gentle, non-blocking prompt (`multiLabLogoNudge`) explaining that collaborators belong to multiple Labs and offering two equal actions:
1. Pick one of the participating Labs' logos (shows each participating Lab with its thumbnail; Labs without an uploaded image are shown disabled with a muted `labHasNoLogo` note).
2. Upload a custom collaboration logo (e.g., a collage combining all participating Labs' logos), with optional custom alt text (`0..120` code points, defaulting to the joined Lab names).

Publishing is **never blocked** by `needsSelection === true` (consistent with V2's support-only to-do philosophy).

### 4.4 Collaboration Panel Logo Routes

| Method & Route | Auth / Permission | Behaviour |
| --- | --- | --- |
| `GET /<tree-id>/panel-logo/<file>` | Public (no auth) | Serves `ELSA_DATA_DIR/trees/<tree-id>/panel-logo/<file>` ONLY when `store.published(treeId)` is non-null AND `meta.panelLogo?.kind === 'custom'` AND `meta.panelLogo.file === file` AND `LAB_IMAGE_FILE.test(file)` AND path containment holds. Sends `SHARED_HEADERS`. Uniform `404` otherwise. |
| `GET /admin/api/trees/<tree-id>/panel-logo/<file>` | Authenticated + `permit(account, meta, 'read')` | Serves the draft/Tree's custom collaboration logo for editor & `/admin` overview preview with `SHARED_HEADERS` + `ADMIN_HEADERS` (`no-store`). Uniform `404` if not matching active custom file. |
| `PUT /admin/api/trees/<tree-id>/panel-logo` | Authenticated + CSRF + `permit(account, meta, 'edit')` | JSON body `{ kind: 'auto' }` or `{ kind: 'lab', labId: string }` or `{ kind: 'custom', alt?: string }` (to update alt text on an existing custom upload). For `kind: 'lab'`, requires `participatingLabs.length >= 2`, `labId` in `participatingLabs`, and that Lab has an uploaded image (`422`: `'multi-lab-required'`, `'lab-not-participating'`, `'lab-has-no-logo'`). Switching away from `'custom'` updates `meta.json` atomically first, then removes the old file in `panel-logo/`. Returns `200` `{ panelLogo: PanelLogoChoice, resolved: ResolvedPanelLogo, participatingLabs: PublicLab[] }`. |
| `POST /admin/api/trees/<tree-id>/panel-logo/image` | Authenticated + CSRF (`upload: true`) + `permit(account, meta, 'upload')` | `multipart/form-data` with single image file (and optional `alt` text field, `0..120` code points). Requires `participatingLabs.length >= 2` (`422` `'multi-lab-required'`). Validates via `validateLogoUpload` (`413` / `415` / `422`), writes atomically to `panel-logo/<file>`, updates `meta.panelLogo = { kind: 'custom', file, ...(alt ? { alt } : {}) }` atomically in `meta.json`, removes any prior custom file, returns `201` `{ panelLogo, resolved, participatingLabs }`. |

**Stale reference housekeeping:** When `removeCollaborator`, `handOver`, or `accounts.update(labId)` causes a Tree's `meta.panelLogo` (`kind: 'lab'`) to reference a Lab no longer in `participatingLabs`, `resolvePanelLogo` immediately ignores it on read (no broken image is ever served), and `DELETE /admin/api/labs/<id>` ignores stale non-participating references (clearing any stale `panelLogo` back to `{ kind: 'auto' }` during Lab deletion).

### 4.5 Overview Panel (`Tile`) Hierarchy

Both the public overview (`/`) and the creators' overview (`/admin`) render each Tree through one shared `Tile` contract (styled with the V2 design system from `#283`):

```text
┌──────────────────────────────────────────────────────────┐
│  [ Top Header Band: Lab / Collaboration Logo ]           │  <- 1. ResolvedPanelLogo (object-contain, full width light header; clean emblem if 'none')
│                                       [Status pill*]     │     (* /admin only: Published / Hidden / Not served)
├──────────────────────────────────────────────────────────┤
│  Tree Title (clamped, 2 lines max)                       │  <- 2. Title & Summary
│  Concise plain-text summary (clamped, 2-3 lines max)     │
│                                                          │
│  [EN] [NL]  By Anna de Vries and Bram Jansen             │  <- 3. Tree Languages + Creator / Author name(s) side-by-side
│                                                          │
│  [Lab: ELSA Lab Agrifood] [Lab: ELSA Lab Health]         │  <- 4. Participating Lab badge(s) in join order
│  [#AI Act] [#Agrifood] [#Compliance]                     │  <- 5. Localised Tag chips (in shown language)
└──────────────────────────────────────────────────────────┘
```

**Mandatory layout & semantic invariants:**
1. **Top logo band:** Always rendered at the top of the panel. Displays `resolved.imageHref` with `alt={resolved.alt}` (preserved aspect ratio via `object-contain`, never distorted or hard-cropped). When `resolved.source === 'none'`, displays a subtle neutral emblem so every card aligns cleanly in the grid. On `/admin`, hidden Trees fetch custom collaboration logos via `adminPanelLogoHref` and Theme logos via `adminThemeHref`.
2. **Title & summary:** Rendered in the Tree's `shown` language (page chrome language if declared by the Tree, else the Tree's `defaultLanguage`), with `lang` attribute marked when `shown !== pageLang`.
3. **Creator / author name(s) directly next to Tree languages:** Language badges (`EN`, `NL`, ...) and the author mention (`By ...` / `Door ...`) live in one horizontal metadata row (`flex-wrap: wrap` on narrow viewports so neither is crushed). A Tree with zero authors (e.g., administrator-only seed) renders the language badges alone.
4. **Participating Lab badge(s):** Every participating Lab in `labsOfTree` is rendered as a distinct badge in join order, so multi-lab collaborations explicitly credit all participating Labs even when one Lab's logo or a collage occupies the top band.
5. **Tag chips:** Tree tags rendered in the `shown` language (falling back to first non-empty language, matching `treeTagKeys`), capped visually at 4 visible chips + `+N` overflow indicator so card heights stay balanced.
6. **Card theme isolation:** Cards on `/` and `/admin` always render in the deployment's V2 overview theme, never per-Tree palettes.

---

## 5. Multi-Facet Overview Search & Filter Contract

### 5.1 Canonical Query Parameters

All filter state lives in the URL query string of `/`. No cookies, no `localStorage`, and no server round-trips while typing or toggling filters.

| Parameter | Cardinality | Value Encoding | Semantics |
| --- | --- | --- | --- |
| `lang` | 0..1 | `'en' \| 'nl'` | **UI chrome language only** (rewritten by `next.config.ts`). Completely independent of `contentLang`. Preserved across all filter updates and Clear All. |
| `q` | 0..1 | Free-text string (trimmed) | Full-text word search (AND across whitespace-separated words, case- and accent-folded). |
| `creator` | 0..N (repeated) | Author display name (matched by `nameKey`) | OR across selected creators. **Never** carries `Account.id`. |
| `lab` | 0..N (repeated) | `Lab.id` (immutable slug) | OR across selected Labs. Matches a Tree if **any** participating Lab has a selected `id`. |
| `contentLang` | 0..N (repeated) | Lowercase BCP 47 tag (e.g., `en`, `nl`, `de`) | OR across selected Tree content languages (`manifest.languages`). Distinct from `?lang`. |
| `tag` | 0..N (repeated) | Localised tag label (matched by `tagKey`) | OR across selected tags (compatible with V1 `#273`). |

### 5.2 Pure Discovery Module (`src/discovery.ts`)

Both the server page (`src/app/[lang]/page.tsx`) and the client bar (`src/components/OverviewSearch.tsx`) import and execute the exact same pure functions:

```ts
export const DISCOVERY_PARAMS = {
  query: 'q',
  creator: 'creator',
  lab: 'lab',
  contentLang: 'contentLang',
  tag: 'tag',
} as const

export interface FacetOption {
  /** Stable normalized key used for matching (`nameKey`, `Lab.id`, lowercase BCP 47, `tagKey`). */
  readonly key: string
  /** Human-readable label shown in dropdowns and active filter chips. */
  readonly label: string
  /** Optional small logo thumbnail URL (used by Lab options). */
  readonly imageHref?: string | null
  /** Count of all servable published Trees matching this option (for display in dropdown). */
  readonly count: number
}

export interface DiscoveryFacets {
  readonly creators: readonly FacetOption[]
  readonly labs: readonly FacetOption[]
  readonly contentLangs: readonly FacetOption[]
  readonly tags: readonly FacetOption[]
}

export interface DiscoveryQuery {
  readonly q: string
  /** Normalized keys (validated against current `DiscoveryFacets`). */
  readonly creators: readonly string[]
  readonly labs: readonly string[]
  readonly contentLangs: readonly string[]
  readonly tags: readonly string[]
}

export interface DiscoveryItem {
  readonly treeId: string
  /** Folded searchable text (titles + plain descriptions + tags in all declared langs + author names + Lab names). */
  readonly searchText: string
  /** `nameKey` of each Author of this Tree. */
  readonly creatorKeys: readonly string[]
  /** `Lab.id` of each participating Lab of this Tree. */
  readonly labIds: readonly string[]
  /** Lowercase BCP 47 tags declared in `manifest.languages`. */
  readonly contentLangs: readonly string[]
  /** `tagKey` of each tag of this Tree (in its `shown` language). */
  readonly tagKeys: readonly string[]
}
```

### 5.3 Extended Full-Text Search Indexing (`src/search.ts`)

`searchText` is extended (backward-compatibly with optional second argument) to index:
1. Every `manifest.title` value across all declared languages.
2. Every `manifest.description` value (reduced via `plainDescription(text).reduced`) across all declared languages.
3. Every `manifest.tags` entry across **all** declared languages (so searching a Dutch tag finds the Tree on the English overview too).
4. Every Author display name (`authorsOfTree(id).map(a => a.name)`).
5. Every participating Lab display name (`labsOfTree(id).map(l => l.name)`).

All folded through `foldForSearch` (NFKD, combining marks stripped, lowercased, whitespace collapsed). `matchesSearch(foldedText, query)` splits `foldForSearch(query)` on `' '` and returns `true` iff every token is a substring of `foldedText` (empty query matches all).

### 5.4 Composable Filtering Semantics

`filterDiscoveryItems(items, query)` returns items (preserving `id` sort order) where **ALL** five predicates hold (**AND across facets**, **OR within each facet**):

```ts
export function matchesDiscovery(item: DiscoveryItem, query: DiscoveryQuery): boolean {
  if (!matchesSearch(item.searchText, query.q)) return false
  if (query.creators.length > 0 && !item.creatorKeys.some((k) => query.creators.includes(k))) return false
  if (query.labs.length > 0 && !item.labIds.some((id) => query.labs.includes(id))) return false
  if (query.contentLangs.length > 0 && !item.contentLangs.some((l) => query.contentLangs.includes(l))) return false
  if (query.tags.length > 0 && !item.tagKeys.some((k) => query.tags.includes(k))) return false
  return true
}
```

#### Facet Option Construction & Stale Parameter Handling

- `buildDiscoveryFacets(trees, lang)` derives options **exclusively from servable published Trees**:
  - `creators`: deduplicated by `nameKey`, sorted by `label.localeCompare(other, lang, { sensitivity: 'base' })`.
  - `labs`: deduplicated by `Lab.id`, sorted by `label.localeCompare(other, lang, { sensitivity: 'base' })`, carrying `imageHref`.
  - `contentLangs`: deduplicated by lowercase BCP 47 tag, label is uppercase tag (`EN`, `NL`, ...) or localized display name when known, sorted alphabetically.
  - `tags`: deduplicated by `tagKey` using each Tree's `shown` language (first non-empty fallback), sorted by `localeCompare(lang, { sensitivity: 'base' })`.
- `parseDiscoveryQuery(rawSearchParams, facets)`:
  - Unknown or stale parameter values (e.g., an old bookmark naming a tag or creator no longer on any published Tree) are silently dropped from the parsed `DiscoveryQuery`, so stale links never trap visitors in an unremovable empty state.
  - Duplicate values within one parameter are deduplicated and ordered to match `facets`.
- `serializeDiscoveryQuery(basePath, lang, query, facets)`:
  - Preserves `?lang=<lang>` when `lang !== CHROME_LANGUAGES[0]`.
  - Appends `q` if `query.q.trim() !== ''`.
  - Appends `creator=<label>`, `lab=<id>`, `contentLang=<tag>`, `tag=<label>` for each active selection in canonical facet order.
  - Returns clean `'/'` (or `'/?lang=nl'`) when no filters are active.

### 5.5 Interaction, Progressive Enhancement & Empty States

- **URL synchronization:** Every filter toggle or search edit updates component state immediately and calls `window.history.replaceState(window.history.state, '', serializedHref)` so reloading or copying the address bar preserves the exact filter state without polluting browser Back history with every keystroke.
- **SSR & No-JS parity:** `Home` (`src/app/[lang]/page.tsx`) parses `searchParams` via `parseDiscoveryQuery` and renders the form (`<form role="search" method="get" action="/">`) with checked boxes and `<input type="hidden" name="lang" value={lang} />` when `lang !== 'en'`, plus a `<noscript>` submit button (`applyFilters`). Without JavaScript, submitting the form loads the server-filtered view identically.
- **Active filter chips & Clear All:** When `hasActiveFilters(query)` is true:
  - A compact chip row displays one removable chip per active facet selection (and for `q` when non-empty), each with an accessible remove button (`removeFilter(label)`).
  - A `clearFilters` button resets all facets and `q` in one click while keeping `?lang`.
  - A polite `role="status"` counter announces `showingTrees(shownCount, totalCount)`.
- **Empty states:**
  1. `totalCount === 0`: No search/filter bar is rendered; shows `ui.noTrees`.
  2. `totalCount > 0 && shownCount === 0`: Renders `ui.noMatch` inside `role="status"` together with a `clearFilters` action button/link (`/?` or `/?lang=nl`).
- **Admin overview (`/admin`):** Shares the redesigned `Tile` card (with Lab/collaboration logo header, creator names next to languages, participating Lab badges, tags, and status pill). The `+ New tree` tile always stays first; search/filter bar is scoped to `/` (reusable later if requested).

---

## 6. Required `en` & `nl` Chrome Keys (`src/chrome.ts`)

`Record<ChromeLanguage, Chrome>` enforces compile-time parity across `en` and `nl`. Every new key required by `#285`, `#290`, and `#291`:

| Key | `en` | `nl` | Used by |
| --- | --- | --- | --- |
| `labs` | `'Labs'` | `'Labs'` | `#285`, `#290` |
| `newLab` | `'New lab'` | `'Nieuw lab'` | `#285` |
| `labName` | `'Lab name'` | `'Naam van het lab'` | `#285` |
| `labNameLength` | `'A lab name is 1 to 80 characters.'` | `'Een labnaam is 1 tot 80 tekens.'` | `#285` |
| `labNameTaken` | `'Another lab has this name.'` | `'Een ander lab heeft deze naam.'` | `#285` |
| `labLogo` | `'Lab logo'` | `'Lablogo'` | `#285` |
| `uploadLabLogo` | `'Upload logo'` | `'Logo uploaden'` | `#285` |
| `replaceLabLogo` | `'Replace logo'` | `'Logo vervangen'` | `#285` |
| `removeLabLogo` | `'Remove logo'` | `'Logo verwijderen'` | `#285` |
| `labLogoTypeRefused` | `'This file type is refused: PNG, JPEG or WebP.'` | `'Dit bestandstype wordt geweigerd: PNG, JPEG of WebP.'` | `#285`, `#291` |
| `labLogoDimensionsRefused` | `'This image is too large in pixels: at most 4096 × 4096.'` | `'Deze afbeelding heeft te veel pixels: maximaal 4096 × 4096.'` | `#285`, `#291` |
| `archiveLab` | `'Archive'` | `'Archiveren'` | `#285` |
| `reactivateLab` | `'Reactivate'` | `'Heractiveren'` | `#285` |
| `archived` | `'Archived'` | `'Gearchiveerd'` | `#285` |
| `deleteLab` | `'Delete lab'` | `'Lab verwijderen'` | `#285` |
| `confirmDeleteLab` | `(name: string) => \`Delete "${name}" and its logo? This cannot be undone.\`` | `(name: string) => \`"${name}" en het bijbehorende logo verwijderen? Dit kan niet ongedaan worden gemaakt.\`` | `#285` |
| `labInUse` | `'This lab is still linked to accounts or trees. Archive it or unlink them first.'` | `'Dit lab is nog gekoppeld aan accounts of bomen. Archiveer het of ontkoppel ze eerst.'` | `#285` |
| `noLabs` | `'No labs created yet.'` | `'Nog geen labs aangemaakt.'` | `#285` |
| `lab` | `'Lab'` | `'Lab'` | `#285`, `#290` |
| `noLab` | `'No lab'` | `'Geen lab'` | `#285` |
| `setLab` | `'Set lab'` | `'Lab instellen'` | `#285` |
| `yourLab` | `(name: string) => \`Associated lab: ${name}.\`` | `(name: string) => \`Gekoppeld lab: ${name}.\`` | `#285` |
| `yourLabNone` | `'Not associated with a lab.'` | `'Niet gekoppeld aan een lab.'` | `#285` |
| `labHelp` | `'Ask your administrator to change your lab.'` | `'Vraag uw beheerder om uw lab te wijzigen.'` | `#285` |
| `labNotFound` | `'This lab does not exist.'` | `'Dit lab bestaat niet.'` | `#285` |
| `labInactive` | `'This lab is archived and cannot be assigned.'` | `'Dit lab is gearchiveerd en kan niet worden toegewezen.'` | `#285` |
| `nameShownPublicly` (updated) | `'Your name and associated lab are shown on the public pages of the trees you create or collaborate on.'` | `'Uw naam en gekoppelde lab worden getoond op de openbare pagina\'s van de bomen die u maakt of waaraan u meewerkt.'` | `#285` |
| `panelLogo` | `'Overview panel logo'` | `'Logo op het overzichtspaneel'` | `#291` |
| `participatingLabs` | `'Participating labs'` | `'Deelnemende labs'` | `#291` |
| `collaborationLogo` | `'Collaboration logo'` | `'Samenwerkingslogo'` | `#291` |
| `chooseLabLogo` | `'Use a participating lab logo'` | `'Kies het logo van een deelnemend lab'` | `#291` |
| `uploadCollaborationLogo` | `'Upload custom collaboration logo'` | `'Eigen samenwerkingslogo uploaden'` | `#291` |
| `replaceCollaborationLogo` | `'Replace collaboration logo'` | `'Samenwerkingslogo vervangen'` | `#291` |
| `resetPanelLogo` | `'Reset to automatic'` | `'Terug naar automatisch'` | `#291` |
| `collaborationLogoAlt` | `'Logo description (alt text)'` | `'Beschrijving van het logo (alt-tekst)'` | `#291` |
| `labHasNoLogo` | `'No logo uploaded for this lab'` | `'Geen logo geüpload voor dit lab'` | `#291` |
| `singleLabAutoLogo` | `'Shown automatically from the associated lab.'` | `'Wordt automatisch getoond vanuit het gekoppelde lab.'` | `#291` |
| `multiLabLogoNudge` | `'This tree involves multiple labs. Pick one lab\'s logo or upload a custom collaboration logo (such as a collage) for the overview panel.'` | `'Bij deze boom zijn meerdere labs betrokken. Kies het logo van één lab of upload een eigen samenwerkingslogo (bijvoorbeeld een collage) voor het overzichtspaneel.'` | `#291` |
| `filterByCreator` | `'Creator'` | `'Maker'` | `#290` |
| `filterByLab` | `'Lab'` | `'Lab'` | `#290` |
| `filterByLanguage` | `'Language'` | `'Taal'` | `#290` |
| `applyFilters` | `'Apply filters'` | `'Filters toepassen'` | `#290` |
| `clearFilters` | `'Clear all filters'` | `'Alle filters wissen'` | `#290` |
| `removeFilter` | `(label: string) => \`Remove filter ${label}\`` | `(label: string) => \`Verwijder filter ${label}\`` | `#290` |
| `showingTrees` | `(shown: number, total: number) => \`Showing ${shown} of ${total} decision trees\`` | `(shown: number, total: number) => \`${shown} van ${total} beslisbomen getoond\`` | `#290` |
| `noMatch` (updated) | `'No decision tree matches your search and filters.'` | `'Geen beslisboom past bij je zoekopdracht en filters.'` | `#290` |

---

## 7. Prevention Hierarchy & Verification Contract

Every critical invariant is enforced at the highest possible layer — never via prose comments alone.

| Invariant | L1: Architecture | L2: Types | L3: Static Check / Lint Rule | L4: Executable Formal Model | L5: Real FS & E2E Tests |
| --- | --- | --- | --- | --- | --- |
| **No PII / hidden-Tree leakage on public routes** | Public routes only access `PublicStoreSurface`; Tree-scoped methods gate on `served.has(id)`. `Account.id` never appears in `PublicAuthor` or `?creator=`. | `PublicLab` and `PublicAuthor` are readonly narrow interfaces omitting `email`, `passwordHash`, `accountId`, `active`, `administrator`. | Repo check in CI rejects importing `accounts.json` / `store.accounts` / `store.drafts` from public route files under `src/app/[lang]/` (outside `admin/`), printing: *"Use Store public surface (`authorsOfTree`, `labsOfTree`, `panelLogoOfTree`) instead of `store.accounts` or `store.drafts` on public routes."* | — | `tests/browser/deployment.spec.ts` sweeps every public route (including `/`, `/?lab=...`, `/labs/<id>/<file>`, `/<tree>/panel-logo/<file>`, `tree.json`, JSON-LD, `llms.txt`, `sitemap.xml`) asserting zero emails, zero account IDs, zero hashes, zero hidden-Tree authors/logos. |
| **No SVG XSS or path traversal on uploads/serving** | Shared `validateLogoUpload` (magic bytes only, PNG/JPEG/WebP) + `SHARED_HEADERS` (`CSP: default-src 'none'; sandbox`, `nosniff`) + exact-match filename lookup + path containment. `'labs'` added to `RESERVED_TREE_IDS`. | `LogoExtension = 'png' \| 'jpg' \| 'webp'` excludes `'svg'` and `'gif'` at compile time. | — | — | Real FS tests in `#285` upload disguised SVG-as-PNG, oversized >5 MiB, >4096px, `../` traversal, and unreferenced filenames; assert `413`/`415`/`422`/`404` and exact security headers. |
| **Crash-safe image replacement & referential integrity across Lab/Account/Collaborator lifecycle** | Serialized write queue per `labs.json` and per Tree; write-new-bytes -> atomic-JSON-commit -> cleanup-old-bytes ordering; `DELETE /labs/<id>` returns `409` if referenced; read-side ignores stale `panelLogo`. | `PanelLogoChoice` and `ResolvedPanelLogo` are exhaustive discriminated unions (`switch` with no `default`). | — | **Formal model (`tests/models/test_labs_panel_logo_model.py`, built in `#285`):** Exhaustive BFS over nondeterministic interleavings of `CreateLab`, `UploadLabImage`, `ArchiveLab`, `DeleteLab`, `AssignAccountLab`, `AddCollaborator`, `RemoveCollaborator`, `SelectLabLogo`, `UploadCustomLogo`, `CrashMidWrite`. Must replay two buggy baselines FIRST (cascade-delete breaking live attribution; delete-before-JSON-commit leaving dangling image reference) before proving all safety invariants pass (`no dangling image ref`, `single-lab always resolves to single lab`, `no deleted lab referenced by active account`, `stale lab choice never rendered`). | Real FS integration tests in `#285` covering concurrent Lab creation/renaming, `409 lab-in-use`, archive/reactivate, collaborator removal fallback, and custom logo replacement cleanup. |
| **No confusion between UI `?lang` and content `contentLang`** | Distinct query keys (`lang` vs `contentLang`); `next.config.ts` only rewrites `lang`; `serializeDiscoveryQuery` preserves `lang` unconditionally when clearing filters. | `ChromeLanguage` vs `contentLangs: readonly string[]` in `DiscoveryQuery`. | — | — | Unit tests + Playwright E2E tests in `#290` verifying `?lang=nl&contentLang=en` keeps Dutch chrome while showing English-declared Trees, and Clear All preserves `?lang=nl`. |
| **Zero `src/tree/` coupling to Labs or Store** | `panelLogo` lives in `meta.json` and `trees/<id>/panel-logo/`, never in `tree.json` or `theme/`. | `src/tree/types.ts` has zero Lab/Account types. | Existing/CI import boundary check ensures `src/tree/` never imports `src/store/`. | — | `npm run typecheck` + `tests/loader.test.ts` confirm `elsa-graph/1` loads without any `Store` or `Labs`. |
