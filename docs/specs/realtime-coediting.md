# Specification: Real-Time Editor Co-Editing Protocol (V2.1)

> Status: FROZEN — V2.1 Architecture Baseline (Issue #307)
> ADR: [docs/adrs/ADR-307-realtime-coediting.md](../adrs/ADR-307-realtime-coediting.md)
> Implemented by: Issue #312 (`V2.1: Real-time Editor co-editing listener`)
> Scope boundary: This specification owns the real-time co-editing broker, SSE & presence endpoints, client sync/merge state machine, presence UI contract, and formal sync verification model. It does not modify `docs/CORE_DOCUMENT.md`, `docs/specs/application.md`, `docs/specs/design-system.md`, or `docs/adrs/ADR-281-*`.

---

## 1. Purpose, Scope, and Module Seams

In V2, `src/editor/Editor.tsx` discovers another collaborator's edits only after the local user submits their own write (`changedElsewhere`) or reloads the page. In V2.1, multiple authors (for example, domain experts from different ELSA labs) can edit the same Tree concurrently with:

1. **Live server push** of every accepted draft edit (text fields, node canvas `position`, relations, side bubbles, sources, images, explainers, tags, Theme, Starting Page, publish/unpublish state) without manual page reloads.
2. **Live collaborator presence & typing indicators** showing who else is editing the same Tree and which Node/field they are actively editing or typing in.
3. **Cursor-safe non-destructive merging** so incoming remote updates repaint every idle field, node position, and Tree property live while **never** clobbering the local user's active input or caret mid-keystroke.
4. **Immediate revocation eviction** when a collaborator is removed from a Tree, their account is deactivated, their session ends, or the Tree is deleted.
5. **Exhaustive formal verification** (`tests/models/test_coediting_sync_model.py`) proving monotonicity, active-field protection, immediate revocation eviction, and reconnect catch-up across 100% of reachable interleavings in CI.

### 1.1 Deep-Module Layout and Seams

Every module below follows `codebase-design` depth-as-leverage and respects the existing import boundary enforced by `tests/editor/imports.test.ts` (in particular: only `src/editor/writes.ts` / `request.ts` may call `fetch`, and client components in `src/editor/` import `src/store/realtime.ts` as **type-only** `import type`).

| Module | Role & Seam | Interface Depth |
|---|---|---|
| `src/store/realtime.ts` | **In-process per-Tree Real-Time Broker** attached strictly to admin `Store` (never `PublicStoreSurface`) in `src/store/index.ts`. Owns subscriptions, monotonic ring buffer, presence map + TTL sweep, SSE framing, and revocation eviction. | Narrow `RealtimeBroker` interface (`subscribe`, `publishDraftUpdate`, `updatePresence`, `removePresence`, `revokeAccountOnTree`, `revokeAccount`, `revokeSession`, `revokeTree`, `snapshotPresence`, `dispose`). |
| `src/store/index.ts`, `src/store/drafts.ts`, `src/store/sessions.ts`, `src/store/accounts.ts` | **Store lifecycle hooks.** Every draft commit, publish/unpublish, collaborator removal, tree deletion, account deactivation, and session end notifies `realtime` inside the `Store` seam — never left to individual route handlers to remember. | Single `realtime` member on `Store`; optional `originClientId?: ClientId | null` parameter on `Drafts` mutating methods. |
| `src/admin/requests.ts` | Adds `clientIdOf(request): ClientId \| null` reading and validating optional `X-ELSA-Client-Id` uniformly across all write routes. | One pure helper function. |
| `src/app/[lang]/admin/api/trees/[tree]/events/route.ts` | Authenticated SSE stream route (`GET /admin/api/trees/[tree]/events`). | `GET` Route Handler (`dynamic = 'force-dynamic'`, `runtime = 'nodejs'`). |
| `src/app/[lang]/admin/api/trees/[tree]/presence/route.ts` | Authenticated + CSRF-checked presence heartbeat/update/leave route (`POST /admin/api/trees/[tree]/presence`). | `POST` Route Handler (`dynamic = 'force-dynamic'`, `runtime = 'nodejs'`). |
| `src/editor/writes.ts` | Attaches `X-ELSA-Client-Id` on every `/admin/api/` write and adds `sendPresence`, `leavePresence`, and `probeTreeAccess`. | Sole `fetch()` adapter under `src/editor/`. |
| `src/editor/realtime-client.ts` | Browser-side `EventSource` lifecycle manager, exponential backoff + error probe, presence throttler (`400ms`), typing idle timer (`2.5s`), and heartbeat (`7.5s`). | Narrow `RealtimeClient` class / factory consumed by `Editor.tsx`. |
| `src/editor/Editor.tsx`, `src/editor/Field.tsx`, `src/editor/StartPageEditor.tsx`, `src/editor/PresenceBar.tsx`, `src/editor/EditorGraphStage.tsx` | Consumes `RealtimeClient`, merges remote `draft-updated` patches (`nodes`, `manifest`, `advisory`, `tree`) with active-field protection and blur/settle reconciliation across both Node fields and Starting Page inputs, renders `[data-editor-ui]` presence pills and per-node/per-field typing badges. | Extends `Editor` props with `initialManifest: Manifest` and `EditorApi` with `presence`, `presenceAt(nodeId, keyPath?)`, `connectionStatus`, `reportTyping(nodeId, keyPath)`, `manifest`, and `setDraggingNode(nodeId \| null)`. |
| `tests/models/test_coediting_sync_model.py` | Executable Python `unittest` formal state-machine model with prove-it-fails-first bug replays and exhaustive BFS verification. | Auto-discovered by `.github/workflows/agent-pipeline.yml`. |

---

## 2. Transport Protocol & HTTP Endpoints

Per [ADR-307-realtime-coediting.md](../adrs/ADR-307-realtime-coediting.md), V2.1 uses **Server-Sent Events (`EventSource`)** for server-to-client push, lightweight JSON **`POST`** for presence updates, and the existing serialized REST write endpoints with an optional **`X-ELSA-Client-Id`** header for echo suppression.

### 2.1 `GET /admin/api/trees/[tree]/events` (SSE Stream)

Because `next.config.ts` rewrites every non-`/_next/` path through `[lang]`, this handler lives at:
`src/app/[lang]/admin/api/trees/[tree]/events/route.ts`
and MUST export:

```ts
export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
```

#### Request Contract

- **Authentication:** Calls `authenticated(request)` (`src/admin/authenticated.ts`). Missing, expired, or deactivated session returns **`401`** `{ error: 'unauthenticated' }` with `ADMIN_HEADERS` (JSON, not `text/event-stream`).
- **Authorization:** Calls `drafts.permitted(session.account, tree, 'edit')` (`src/store/permissions.ts`). Lack of edit permission returns **`403`** `{ error: 'forbidden' }` (non-admin accounts receive `403` for nonexistent Trees too, preserving hidden-Tree invisibility; Administrator receives `404` `{ error: 'no-tree' }` if the Tree does not exist).
- **Query Parameters & Headers:**
  - `clientId` (optional query param): validated against `CLIENT_ID_PATTERN = /^[a-zA-Z0-9_-]{8,64}$/`. If provided and invalid, returns **`422`** `{ error: 'malformed', field: 'clientId' }`. If omitted, the server generates a fresh `ClientId` (`crypto.randomUUID()`) and reports it in the initial `connected` event.
  - `since` (optional query param) and `Last-Event-ID` (optional standard SSE request header): parsed as non-negative integer draft revision (`>= 0`). Precedence: if `Last-Event-ID` parses as a valid non-negative integer, use it; otherwise if `since` parses as a valid non-negative integer, use it; otherwise `null` (no historical catch-up requested). Invalid non-numeric values are ignored safely as `null` (never throw 500).
- **Connection Cap Enforcement:**
  - If the account already has `>= MAX_CONNECTIONS_PER_ACCOUNT_PER_TREE` (`8`) open streams on this Tree, the broker evicts the oldest stream for `(accountId, treeId)` cleanly before registering the new one.
  - If the account already has `>= MAX_CONNECTIONS_PER_ACCOUNT_TOTAL` (`32`) open streams across all Trees, returns **`429`** `{ error: 'too-many-connections' }` with `Retry-After: 5` and `ADMIN_HEADERS`.

#### Response Headers

```http
HTTP/1.1 200 OK
Content-Type: text/event-stream; charset=utf-8
Cache-Control: no-store, no-cache, no-transform
X-Robots-Tag: noindex, nofollow
X-Accel-Buffering: no
X-Content-Type-Options: nosniff
```

- **Why `Cache-Control: no-store, no-cache, no-transform`:** Preserves ELSA's `no-store` admin privacy/non-caching invariant while instructing reverse proxies and Next.js compression middleware never to cache, buffer, or gzip-transform the event stream. `src/proxy.ts` MUST NOT overwrite this header back to bare `no-store` on `/admin/api/trees/*/events` (it keeps `no-store` on all other `/admin/*` paths so every existing admin header test remains green).
- **HTTP/2 compliance:** The route handler MUST NOT manually set `Connection: keep-alive` (hop-by-hop headers are forbidden in HTTP/2 per RFC 9113 §8.2.2 and can trigger `ERR_HTTP2_PROTOCOL_ERROR` behind Caddy, nginx HTTP/2, or Tailscale Serve).
- **No cookies set:** The endpoint reads `elsa-admin-session` only and never emits `Set-Cookie`.

#### SSE Wire Format & Keepalive

Every event frame is encoded by `encodeSseFrame(event: RealtimeEvent): string` in `src/store/realtime.ts`:

```text
id: 42
event: draft-updated
data: {"type":"draft-updated","treeId":"ai-act-agrifood",...}

```

- `id:` is emitted on `connected` (`id: <serverRevision>`) and `draft-updated` (`id: <revision>`), so native `EventSource` automatic reconnects carry the last applied revision in `Last-Event-ID`. `presence` and `revoked` omit `id:` so they never overwrite the browser's `Last-Event-ID` revision cursor.
- Every `KEEPALIVE_MS = 25_000` ms, the stream writes the SSE comment frame:
  ```text
  : ping

  ```
  and performs an in-memory session & permission liveness check (zero disk I/O): if the session expired (12h idle / 14d absolute) or the account lost `edit` permission, the broker immediately emits `event: revoked` and closes the stream.

#### Catch-Up Sequence on Connect

Immediately upon stream open, the broker emits in exact order:

1. **`connected`** with `serverRevision`, current active `presence` (after sweeping expired entries), the assigned/validated `clientId`, and `catchUp`:
   - `'up-to-date'` when `since === null` or `since >= currentRevision`.
   - `'replayed'` when `since < currentRevision` AND every revision `(since + 1) .. currentRevision` is contiguous in the Tree's in-memory ring buffer (`RING_BUFFER_SIZE = 64`).
   - `'snapshot-required'` when `since < currentRevision` AND the gap cannot be satisfied from the ring buffer (more than 64 edits elapsed or the server restarted).
2. **If `catchUp === 'replayed'`:** emits each buffered `draft-updated` event for revisions `since + 1 .. currentRevision` in strict ascending order.
3. **If `catchUp === 'snapshot-required'`:** builds and emits one synthetic `draft-updated` event at `revision = currentRevision` with `scope: 'snapshot'`, `originClientId: null`, `actor` resolved from `meta.updatedBy` (display `id` & `name` only, falling back to `{ id: meta.updatedBy, name: '' }` if the account is unknown), `nodes` containing all current `DraftNode` snapshots of the draft, `manifest: draft.manifest`, `violationsByNode` containing all current `draft.advisory` violations grouped by `violation.file` (which the client applies by **replacing** its `advisory` map wholesale, clearing any violations resolved while disconnected), `changedNodeIds: Object.keys(nodes)`, `deletedNodeIds: []`, `structural: true`, and current `tree` summary.
4. **Presence registration:** Registers an initial presence entry for `{ clientId, accountId, name, nodeId: null, keyPath: null, typing: false, updatedAt: now() }` and broadcasts `presence` to all other open streams on `treeId`.

#### Reverse Proxy Compatibility

- **nginx:** `X-Accel-Buffering: no` disables proxy response buffering automatically without requiring users to edit nginx config; `: ping\n\n` every 25s stays well under nginx's default 60s `proxy_read_timeout`.
- **Caddy:** Automatically flushes `text/event-stream` responses with zero extra directives (`reverse_proxy 127.0.0.1:3000` works out of the box).
- **Tailscale Serve / Funnel:** Streams standard HTTP/1.1 & HTTP/2 responses without WebSocket upgrade quirks; 25s keepalives prevent idle NAT/tunnel drops.

---

### 2.2 `POST /admin/api/trees/[tree]/presence` (Presence Heartbeat, Focus & Leave)

Lives at `src/app/[lang]/admin/api/trees/[tree]/presence/route.ts` (`dynamic = 'force-dynamic'`, `runtime = 'nodejs'`).

#### Security & Validation

1. Calls `authenticated(request)` — enforces **CSRF** (`Sec-Fetch-Site: same-origin` or matching `Origin`, plus `Content-Type: application/json`) returning `403` on failure and `401` when unauthenticated.
2. Calls `drafts.permitted(session.account, tree, 'edit')` — returns `403` (or `404` for admin on missing Tree).
3. Reads JSON body capped at **`MAX_PRESENCE_BODY_BYTES = 4_096`** via `readCapped(request, 4_096)` (`413` if exceeded, `422` if not a JSON object).
4. Validates payload schema strictly:

```ts
export interface PresencePayload {
  readonly clientId: ClientId           // required, /^[a-zA-Z0-9_-]{8,64}$/
  readonly nodeId: string | null        // optional when leave=true; null, '__manifest__' (MANIFEST_PRESENCE_NODE_ID), or Node ID (1..64 chars)
  readonly keyPath: string | null       // optional when leave=true; string (1..128 chars) or null
  readonly typing: boolean              // optional when leave=true; defaults to false
  readonly leave?: boolean              // when true, immediately removes clientId's presence
}
```

- **Starting Page / manifest presence sentinel:** `Editor.tsx` and `StartPageEditor.tsx` represent manifest / Starting Page fields internally with `nodeId === ''`. Before posting to `/admin/api/trees/[tree]/presence` (and when matching `api.presenceAt('', keyPath)`), the client normalizes `''` to the frozen sentinel `MANIFEST_PRESENCE_NODE_ID = '__manifest__'`. Because `src/tree/grammar.ts` restricts `elsa-graph/1` `NodeId` values to `/^[a-z0-9]+(-[a-z0-9]+)*$/` (forbidding underscores), `'__manifest__'` can never collide with any real Node ID on the graph canvas while still enabling full per-field `"<Name> is typing…"` presence badges on Starting Page inputs.
- Invalid `clientId`, non-boolean `typing`, empty/overly long `nodeId` (`nodeId === ''` or `length > 64`), overly long `keyPath`, or non-null `keyPath` with `nodeId === null` returns **`422`** `{ error: 'malformed', field }`.
- Valid request updates (or removes, when `leave === true`) presence in `store.realtime` for `(treeId, session.account, payload)` and returns **`204 No Content`** with `ADMIN_HEADERS`.
- **Important privacy constraint:** The server ALWAYS derives `accountId` and `name` from the verified `session.account` — any client-supplied `accountId`, `name`, or `email` fields are ignored completely.

#### Unload Leave Delivery

On `pagehide` and Editor unmount, the client invokes `leavePresence(treeId, clientId)` in `src/editor/writes.ts` using:

```ts
fetch(`/admin/api/trees/${encodeURIComponent(treeId)}/presence`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ clientId, nodeId: null, keyPath: null, typing: false, leave: true }),
  credentials: 'same-origin',
  keepalive: true,
})
```

`fetch(..., { keepalive: true })` reliably sends `Content-Type: application/json`, `Sec-Fetch-Site: same-origin`, and the `HttpOnly` session cookie during page unload (unlike `navigator.sendBeacon` with JSON blobs, which suffers cross-browser CORS-safelist quirks). Independently, the server ALSO removes `clientId`'s presence immediately when the tab's SSE connection aborts (`request.signal`), and sweeps any orphaned entry after `PRESENCE_TTL_MS = 15_000` ms.

---

### 2.3 Origin Tab Echo Suppression (`X-ELSA-Client-Id`)

All existing Editor write calls routed through `src/editor/writes.ts`'s shared `send()` helper (`PATCH /admin/api/trees/[tree]`, `PATCH /admin/api/trees/[tree]/nodes/[node]`, `DELETE /admin/api/trees/[tree]/nodes/[node]`, `POST /admin/api/trees/[tree]/nodes`, `PUT /admin/api/trees/[tree]/published`, `POST /admin/api/trees/[tree]/images`, `DELETE /admin/api/trees/[tree]/images/[file]`, `POST /admin/api/trees/[tree]/theme`, `PUT /admin/api/trees/[tree]/panel-logo`, `POST /admin/api/trees/[tree]/panel-logo/image`) send an optional same-origin header:

```http
X-ELSA-Client-Id: <clientId>
```

- `src/admin/requests.ts` exports `clientIdOf(request: Request): ClientId | null`. If the header matches `CLIENT_ID_PATTERN`, it returns the branded `ClientId`; otherwise it returns `null` (never failing existing callers or API tests that omit the header).
- Route handlers for `draft-updated`-emitting writes (`PATCH /admin/api/trees/[tree]`, `PATCH/DELETE /admin/api/trees/[tree]/nodes/[node]`, `POST /admin/api/trees/[tree]/nodes`, `PUT /admin/api/trees/[tree]/published`) pass `originClientId` into `Drafts` mutating methods (`write`, `createNode`, `deleteNode`, `publish`), which echo it into `draft-updated.originClientId`. Non-`draft-updated` routes (media uploads/deletes and `panel-logo` endpoints) safely ignore the header.
- Existing JSON request/response schemas remain 100% unchanged and backward-compatible.

---

## 3. Server-Side Broker & Frozen Event Schema (`src/store/realtime.ts`)

### 3.1 Singleton Attachment & Test Isolation

`openStore(dataDir, env)` in `src/store/index.ts` constructs one `RealtimeBroker` instance and exposes it as `store.realtime`. Because `src/config.ts` stores the singleton `Promise<Store>` on `globalThis[Symbol.for('elsa.store')]`:

- In production (`node .next/standalone/server.js`) and `next dev`, every Next.js route bundle shares the **exact same** `RealtimeBroker` instance in memory.
- In Vitest integration suites, each `openStore(tmpDir, env)` call gets its **own isolated** `RealtimeBroker` with an injectable clock (`now: () => number`) — zero cross-test global state leakage.

### 3.2 Frozen Constants

```ts
export const CLIENT_ID_PATTERN = /^[a-zA-Z0-9_-]{8,64}$/
export const MANIFEST_PRESENCE_NODE_ID = '__manifest__' as const
export const KEEPALIVE_MS = 25_000
export const PRESENCE_TTL_MS = 15_000
export const PRESENCE_SWEEP_MS = 5_000
export const RING_BUFFER_SIZE = 64
export const MAX_CONNECTIONS_PER_ACCOUNT_PER_TREE = 8
export const MAX_CONNECTIONS_PER_ACCOUNT_TOTAL = 32
export const MAX_PRESENCE_BODY_BYTES = 4_096
```

### 3.3 Frozen TypeScript Types (`src/store/realtime.ts`)

```ts
import type { DraftNode, Manifest, Violation } from '../tree/types.ts'

export type ClientId = string & { readonly __brand: 'ClientId' }
export type ManifestPresenceNodeId = typeof MANIFEST_PRESENCE_NODE_ID

export interface ActorSummary {
  readonly id: string
  readonly name: string
}

export interface PresenceEntry {
  readonly clientId: ClientId
  readonly accountId: string
  readonly name: string
  readonly nodeId: string | null
  readonly keyPath: string | null
  readonly typing: boolean
  readonly updatedAt: number
}

export interface DraftTreeSummary {
  readonly advisory: number
  readonly published: boolean
  readonly servable: boolean
}

export type DraftUpdateScope =
  | 'node-field'
  | 'node-op'
  | 'node-create'
  | 'node-delete'
  | 'manifest'
  | 'publish'
  | 'snapshot'

export type RevokeReason =
  | 'collaborator-removed'
  | 'account-deactivated'
  | 'session-ended'
  | 'tree-deleted'

export type CatchUpMode = 'up-to-date' | 'replayed' | 'snapshot-required'

export type RealtimeEvent =
  | {
      readonly type: 'connected'
      readonly treeId: string
      readonly clientId: ClientId
      readonly serverRevision: number
      readonly catchUp: CatchUpMode
      readonly presence: readonly PresenceEntry[]
    }
  | {
      readonly type: 'draft-updated'
      readonly treeId: string
      readonly revision: number
      readonly scope: DraftUpdateScope
      readonly actor: ActorSummary
      readonly originClientId: ClientId | null
      readonly changedNodeIds: readonly string[]
      readonly deletedNodeIds: readonly string[]
      readonly nodes: Readonly<Record<string, DraftNode>>
      readonly violationsByNode: Readonly<Record<string, readonly Violation[]>>
      readonly manifest?: Manifest
      readonly tree: DraftTreeSummary
      readonly structural: boolean
      readonly at: number
    }
  | {
      readonly type: 'presence'
      readonly treeId: string
      readonly presence: readonly PresenceEntry[]
    }
  | {
      readonly type: 'revoked'
      readonly treeId: string
      readonly reason: RevokeReason
    }

export interface DraftUpdateInput {
  readonly treeId: string
  readonly revision: number
  readonly scope: Exclude<DraftUpdateScope, 'snapshot'>
  readonly actor: ActorSummary
  readonly originClientId: ClientId | null
  readonly changedNodeIds: readonly string[]
  readonly deletedNodeIds: readonly string[]
  readonly nodes: Readonly<Record<string, DraftNode>>
  readonly violationsByNode: Readonly<Record<string, readonly Violation[]>>
  readonly manifest?: Manifest
  readonly tree: DraftTreeSummary
  readonly structural: boolean
}

export interface RealtimeSubscription {
  readonly clientId: ClientId
  readonly unsubscribe: () => void
}

export interface SubscribeOptions {
  readonly treeId: string
  readonly account: ActorSummary
  readonly tokenHash: string
  readonly clientId: ClientId
  readonly sinceRevision: number | null
  readonly currentRevision: number
  readonly buildSnapshot: () => Promise<Extract<RealtimeEvent, { type: 'draft-updated' }>>
  readonly send: (event: RealtimeEvent) => void
  readonly close: () => void
}

export interface RealtimeBroker {
  subscribe(options: SubscribeOptions): Promise<RealtimeSubscription>
  publishDraftUpdate(update: DraftUpdateInput): void
  updatePresence(
    treeId: string,
    account: ActorSummary,
    patch: { clientId: ClientId; nodeId: string | null; keyPath: string | null; typing: boolean },
  ): void
  removePresence(treeId: string, clientId: ClientId): void
  revokeAccountOnTree(treeId: string, accountId: string, reason: RevokeReason): void
  revokeAccount(accountId: string, reason: RevokeReason, keepTokenHash?: string): void
  revokeSession(tokenHash: string, reason: RevokeReason): void
  revokeTree(treeId: string, reason: RevokeReason): void
  snapshotPresence(treeId: string): readonly PresenceEntry[]
  sweepExpiredPresence(): void
  dispose(): void
}
```

#### `violationsByNode` Clearing Contract

- **Incremental events (`scope !== 'snapshot'`):** The server MUST explicitly set `violationsByNode[id] = draft.advisory.filter((v) => v.file === id)` (emitting an empty array `[]` when the last advisory violation on `id` is resolved) for every `id` in `changedNodeIds`, AND MUST explicitly set `violationsByNode['manifest'] = draft.advisory.filter((v) => v.file === 'manifest')` (emitting `[]` when zero manifest violations remain) whenever `manifest` is included in the event. This guarantees that merging `{ ...held, ...event.violationsByNode }` in `Editor.tsx` always clears resolved advisory warnings instead of leaving stale keys behind.
- **Deleted nodes:** Keys in `deletedNodeIds` are explicitly deleted from the client's `advisory` map by `Editor.tsx`.
- **Snapshot events (`scope === 'snapshot'`):** The server populates `violationsByNode` with all current `draft.advisory` violations grouped by `violation.file`, and `Editor.tsx` replaces its `advisory` map wholesale (`{ ...event.violationsByNode }`), clearing every violation resolved prior to reconnect.

### 3.4 Store Mutation & Revocation Wiring (Mandatory Coverage)

Every write and permission change emits inside the `Store` layer (`src/store/drafts.ts`, `src/store/sessions.ts`, `src/store/accounts.ts`, `src/store/index.ts`), inside the Tree's serialized `serial(tree, ...)` critical section **after** atomic disk persistence succeeds (never before validation or `writeAtomic`):

| Store Operation | Event Emitted | `scope` | `structural` | Notes |
|---|---|---|---|---|
| `drafts.write` (Node field, including `position`) | `draft-updated` | `'node-field'` | `false` | `changedNodeIds: [nodeId]`, `nodes: { [nodeId]: updatedNode }`. |
| `drafts.write` (Node structural `op`: relations, options, sources, images, explainers, terminal) | `draft-updated` | `'node-op'` | `true` | Includes `nodeId` and all `also` nodes (e.g., new aside node created by `add-option`). |
| `drafts.write` (Manifest field — client-mergeable: `title.*`, `description.*`, `tags`, `startPage.*`, `theme.bubbleShape`) | `draft-updated` | `'manifest'` | `false` | Includes updated `manifest` snapshot and `violationsByNode['manifest']` (explicit `[]` when zero). `theme.bubbleShape` updates `LiveBubbleShapeContext` directly; `startPage.*` fields merge live into `StartPageEditor.tsx` (Rules R3–R5). |
| `drafts.write` (Manifest field — server-rendered / structural: `root`, `theme.logo`, `theme.fonts`, `theme.colours`, `theme.background-image`) | `draft-updated` | `'manifest'` | `true` | Includes updated `manifest` snapshot and `violationsByNode['manifest']`. Marked `structural: true` so Rule R6's focus-safe deferred `router.refresh()` re-renders Server Components `<ThemeStyle>` (`node:crypto` + `src/theme.ts` per `ADR-38-theme-delivery.md`) and `<Logo>` without violating `tests/editor/imports.test.ts`. |
| `drafts.write` (Manifest `op`: `add-language`, `remove-language`, `set-default-language` / `default-language`, `enable-start-page`, `disable-start-page`, `use-library-font`, `add-start-page-explainer`, `remove-start-page-explainer`) | `draft-updated` | `'manifest'` | `true` | Includes updated `manifest`, `violationsByNode['manifest']`, and any `also` touched `nodes` (with their `violationsByNode` entries). `use-library-font` is `structural: true` so `<ThemeStyle>` re-renders cleanly via deferred `router.refresh()`. |
| `drafts.setPanelLogo`, `drafts.uploadPanelLogo` | — (out of `draft-updated` scope) | — | — | `panelLogo` lives in `TreeMeta` (`meta.json`), not `Manifest` (`draft.json`), and `drafts.write` rejects `path: 'panelLogo'` with `422 V-KEYS`. Neither method increments `meta.revision` or emits `draft-updated`; `TopPanel` already re-fetches `GET /admin/api/trees/[tree]/panel-logo` when opened. |
| `drafts.createNode` | `draft-updated` | `'node-create'` | `true` | `changedNodeIds` includes created Node and parent Node (deduplicated for `link: 'end'`). |
| `drafts.deleteNode` | `draft-updated` | `'node-delete'` | `true` | `deletedNodeIds: [nodeId]`; `changedNodeIds` and `nodes` include all `referrers`. |
| `drafts.publish(by, id, true)` | `draft-updated` | `'publish'` | `false` | `commit()` already increments `revision`; broadcasts updated `tree: { advisory, published: true, servable }`. |
| `drafts.publish(by, id, false)` | `draft-updated` | `'publish'` | `false` | **Mandatory V2.1 invariant:** When transitioning `published: true -> false`, MUST increment `tree.meta.revision += 1` and persist `meta.json` before broadcasting so every `draft-updated` has a strictly monotonic `revision`. |
| `drafts.removeCollaborator(by, id, accountId)` | `revoked` + `presence` | — | — | If `!permit(removedAccount, tree.meta, 'edit')`, calls `realtime.revokeAccountOnTree(id, accountId, 'collaborator-removed')`. |
| `drafts.delete(by, id)` | `revoked` | — | — | Calls `realtime.revokeTree(id, 'tree-deleted')` and clears ring buffer + presence for `id`. |
| `accounts.update(..., { active: false })` | `revoked` + `presence` | — | — | Calls `realtime.revokeAccount(accountId, 'account-deactivated')` across every Tree. |
| `sessions.end(session)` (logout) | `revoked` + `presence` | — | — | Calls `realtime.revokeSession(session.tokenHash, 'session-ended')`. |
| `sessions.endAll(accountId, keep)` (password change / deactivation) | `revoked` + `presence` | — | — | Calls `realtime.revokeAccount(accountId, reason, keep?.tokenHash)`. |

- **Presence broadcast deduplication:** `updatePresence` broadcasts a `presence` event to subscribers on `treeId` whenever a `clientId` joins, leaves, or changes `(nodeId, keyPath, typing)`. Pure keepalive heartbeats that only bump `updatedAt` with identical `(nodeId, keyPath, typing)` update the TTL timestamp in memory **without** broadcasting redundant `presence` traffic!
- **Timer hygiene:** The broker's `PRESENCE_SWEEP_MS` (`5_000` ms) interval calls `.unref?.()` so it never prevents Node.js CLI scripts or Vitest workers from exiting cleanly.

---

## 4. Client Sync State Machine, Non-Destructive Merge & Presence UI

### 4.1 Client Transport Manager (`src/editor/realtime-client.ts`)

`Editor.tsx` instantiates one `RealtimeClient` per mount with a tab-unique `localClientId` (`crypto.randomUUID()`, persisted in a `useRef` for the tab's lifetime, never in `localStorage`):

- **Connection URL:** `/admin/api/trees/${encodeURIComponent(treeId)}/events?clientId=${encodeURIComponent(localClientId)}&since=${seenRevision}`
  - Passing the initial SSR `revision` as `since` closes the SSR-to-SSE race window: any edit committed between SSR render and `EventSource` open is replayed immediately on connect.
- **Connection States:** `'connecting' | 'connected' | 'reconnecting' | 'revoked' | 'offline'`
- **Reconnection & Auth Disambiguation:**
  - On `EventSource.onerror`: close the errored `EventSource` immediately (preventing unmanaged browser tight-loop retries), transition to `'reconnecting'`, and invoke `probeTreeAccess(treeId)` (`GET /admin/api/trees/[tree]` via `src/editor/writes.ts`):
    - **`401`:** Transition to `'offline'`, stop reconnecting, and trigger `Editor`'s existing `sessionExpired = true` (`LoginForm` Sheet). When `LoginForm.onSuccess` fires, resume `WriteQueue` AND reconnect `RealtimeClient` immediately!
    - **`403` / `404` / `409`:** Transition to `'revoked'`, stop reconnecting permanently, and set `notEditable` (`readOnly = true`).
    - **`200` or transient (`0` / `5xx`):** Schedule reconnect using capped exponential backoff `RECONNECT_LADDER_MS = [1_000, 2_000, 4_000, 8_000, 15_000, 30_000]` with ±20% jitter (resetting attempt counter to `0` on next `connected` event).
  - On `event: revoked`: close `EventSource` permanently (zero reconnect):
    - `reason === 'session-ended'` -> trigger `sessionExpired = true` (`LoginForm` Sheet; reconnects on re-login).
    - `reason === 'collaborator-removed' | 'account-deactivated' | 'tree-deleted'` -> set `notEditable = reason` (`readOnly = true`).
- **Presence Emission Discipline:**
  - `PRESENCE_THROTTLE_MS = 400`: during rapid typing in the same `(nodeId, keyPath)`, at most one presence POST per 400ms.
  - `TYPING_IDLE_MS = 2_500`: if no keystroke occurs for 2.5s while focused, sends `{ nodeId, keyPath, typing: false }`.
  - `PRESENCE_HEARTBEAT_MS = 7_500`: while `document.visibilityState === 'visible'` and connected, sends a heartbeat every 7.5s (half of the 15s server TTL).
  - Focus/blur transitions send immediately (cancelling pending typing throttle timers) so remote indicators appear and clear crisply.
  - `pagehide` and unmount send `leavePresence(treeId, localClientId)` via `fetch(..., { keepalive: true })` and close `EventSource`.

### 4.2 Non-Destructive Client Merge Rules (`Editor.tsx`, `Field.tsx`, `StartPageEditor.tsx`, `EditorGraphStage.tsx`)

Let `seen.current` be the highest draft `revision` accepted by this tab (initialized to SSR `revision` prop).

**SSR `initialManifest` Wiring:** Both `src/app/[lang]/admin/trees/[tree]/page.tsx` (Starting Page editor, where `Editor` mounts with `nodes={{}}`) and `src/app/[lang]/admin/trees/[tree]/[...path]/page.tsx` (Step / Graph editor) MUST pass `initialManifest={draft.manifest}` to `<Editor>`. `Editor.tsx` holds `manifest` in React state initialized from `initialManifest`, exposes `manifest` on `EditorApi`, and updates it whenever a local `WriteResponse` carries `response.manifest`, a remote `draft-updated` carries `event.manifest`, or a newer SSR render arrives (`revision > seen.current`).

1. **Rule R1 — Strict Monotonicity Gate:**
   - Any incoming `draft-updated` with `event.revision <= seen.current` is discarded immediately (zero state mutation, zero rollback from stale/out-of-order frames).
   - Otherwise, `seen.current = event.revision`.
2. **Rule R2 — Self-Echo Suppression:**
   - If `event.originClientId === localClientId`: update `seen.current`, `manifest` (if present), and `tree` summary (so out-of-queue writes like Theme/Panel/Publish stay synchronized), and do **not** trigger `changedElsewhere` highlights or overwrite local fields.
3. **Rule R3 — Active / Dirty / Refused Field Protection & Advisory Clearing (Zero Cursor Clobbering):**
   - For remote `draft-updated` (`event.originClientId !== localClientId`):
     - **Nodes & Advisory merge:**
       - When `event.scope === 'snapshot'`: replace `advisory` wholesale with `{ ...event.violationsByNode }`, update `nodes` from `event.nodes` (removing any cached node ID absent from `event.nodes` so offline deletions are reflected), and replace `manifest` (if present).
       - When `event.scope !== 'snapshot'`: merge every `DraftNode` in `event.nodes` into `nodes` and delete every `id` in `event.deletedNodeIds`; merge `advisory` via `{ ...held, ...event.violationsByNode }` and delete keys for every `id` in `event.deletedNodeIds`. Because incremental events explicitly include `[]` in `violationsByNode` for every `id` in `changedNodeIds` (and `'manifest'` whenever `manifest` is present) that now has zero violations, resolved advisory warnings clear immediately instead of sticking.
     - Update `manifest` (if present), update `tree` summary, and bump `version += 1`.
     - Diff `fieldValues(prevNode)` vs `fieldValues(nextNode)` for each updated node: for every `(nodeId, keyPath)` whose value changed and `!queue.hasWrite(nodeId, keyPath)`, set `changed[key] = now + SHOWN_MS` (`5_000` ms) and `changedUntil = now + SHOWN_MS`.
   - Inside `Field.tsx`: while **`focused === true` OR `api.hasWrite(nodeId, keyPath) === true` OR `refused === true`**, `Field.tsx` MUST NOT overwrite its local `text` state or disturb `selectionStart`/`selectionEnd`. The latest remote value remains safely buffered in `api.nodes[nodeId]`.
   - Inside `StartPageEditor.tsx`: reads `liveStartPage = api.manifest?.startPage ?? startPage` (instead of blindly resetting all controlled inputs from the SSR `startPage` prop). Tracks its locally focused `keyPath: string | null` and whether `description` has a local blocking refusal (`descriptionRefused`). For each Starting Page text field (`startPage.title.<lang>`, `startPage.description.<lang>`, `startPage.buttonLabel.<lang>`, `startPage.image.description.<lang>`, `startPage.image.credit`), reconciles local input state from `liveStartPage` ONLY when `focusedKeyPath !== path && !api.hasWrite('', path)` (and `!descriptionRefused` for `description`), never clobbering an active or dirty input. Updates `image` live from `liveStartPage.image` whenever `!uploading`, and passes `liveStartPage.explainers` into `richTextToHtml`. On each `onChange`, calls `api.reportTyping('', path)` (sent on the wire as `nodeId: '__manifest__'`).
4. **Rule R4 — Smooth Blur / Settle Reconciliation (Fixes Pre-V2.1 `Field.tsx` Gap & Applies Equally to `StartPageEditor.tsx`):**
   - In pre-V2.1 `src/editor/Field.tsx#L164-L169`, the repaint `useEffect` depended only on `[server, api.version]`, omitting `focused` and pending-write completion. Consequently, if Collaborator A edited a field while Collaborator B had simply clicked into it (focused, not dirty), B's blur left the stale value stuck on screen until an unrelated write bumped `api.version`.
   - In V2.1, `Field.tsx` reconciles whenever `!focused && !refused && !hasWrite` (subscribing to `[server, api.version, focused, hasWrite, refused]`), and `StartPageEditor.tsx` applies the identical blur/settle reconciliation per field (`onBlur` invokes `api.flush('', path)` synchronously before clearing `focusedKeyPath` and calling `api.setCurrent(null)`):
     - **Case 1 (B focused without typing, A edited, B blurs):** `hasWrite` is `false` on blur -> the buffered remote `server` / `liveStartPage` value applies immediately and smoothly on blur.
     - **Case 2 (B typed while focused, A edited the same field, B blurs):** `onBlur` calls `api.flush(nodeId, keyPath)` synchronously before state updates, so `hasWrite` remains `true` -> B's typed text is preserved, B's write commits on the server at `r+2` (last-write-wins), and both A and B converge to B's value at `r+2`.
     - **Case 3 (B typed a locally refused value like `<script>`):** `refused === true` keeps B's value visible per existing rule 29.4 until B fixes it.
5. **Rule R5 — Canvas Node Drag & `bubbleShape` Live Application:**
   - `Editor.tsx` updates `bubbleShape` live in React state when a remote `draft-updated` carries `manifest?.theme?.bubbleShape` (feeding `LiveBubbleShapeContext` and `EditorGraphStage.tsx` immediately with zero `router.refresh()`).
   - Server-rendered Theme changes (`theme.logo`, `theme.fonts`, `theme.colours`, `theme.background-image`, and `op: 'use-library-font'`) are NOT duplicated in client CSS generation; they carry `structural: true` and repaint Server Components `<ThemeStyle>` (`src/components/ThemeStyle.tsx`, `src/theme.ts` per `ADR-38-theme-delivery.md`) and `<Logo>` cleanly via Rule R6's focus-safe deferred `router.refresh()`, preserving `ADR-38` and `tests/editor/imports.test.ts` (which forbids `src/editor/` client components from importing `src/theme.ts` or `src/url.ts`).
   - `EditorGraphStage.tsx` merges live node `position`, `title`, and `terminalLabel` from `EditorApi.nodes` directly into `liveTopology` (complementing `api.bubbleShape`), while ignoring remote `position` updates ONLY for the specific `nodeId` currently being dragged locally (`draggingNodeId === nodeId`) until drop/cancel (never yanking a node out from under the pointer). When a remote `draft-updated` has `structural === true` (added/deleted nodes or relations), `EditorGraphStage` / `EditorViewShell` triggers a lightweight re-fetch of `GET /admin/api/trees/[tree]/graph` so newly added nodes and edges appear live on the canvas too.
6. **Rule R6 — Safe Deferred Structural Refresh, Deleted Current Node & Disabled Starting Page:**
   - Non-structural updates (`structural === false`: node text edits, node `position` drags, `theme.bubbleShape`, `title.*`/`description.*`/`tags`/`startPage.*` field writes, and `publish` toggles) apply 100% in client React state with **zero** `router.refresh()`.
   - Structural updates (`structural === true`: added/removed relations, options, sources, images, explainers, nodes, languages, `root`, `startPage` enable/disable, and server-rendered Theme changes `theme.logo`, `theme.fonts`, `theme.colours`, `theme.background-image`, `use-library-font`) update `EditorApi.nodes` / `manifest` immediately for client components AND schedule `router.refresh()` for Server-Component-rendered regions (`<ThemeStyle>`, `<Logo>`, navigation/panels):
     - If `focused === null` AND `!queue.busy()`: call `router.refresh()` immediately (debounced 150ms to coalesce bursts).
     - If `focused !== null` OR `queue.busy()`: set `pendingStructuralRefresh = true` and execute `router.refresh()` as soon as the active field blurs and the write queue drains to idle, so a structural refresh NEVER steals focus or interrupts an active keystroke.
   - If `event.deletedNodeIds.includes(currentNodeId)` (or on `scope === 'snapshot'`, `currentNodeId` is absent from `event.nodes`): surface a clear non-destructive notice (`collaboratorNodeDeleted`) in the status bar and redirect cleanly to the Tree's root Node (or parent) once any unrelated queued writes finish. Similarly, on `/admin/trees/[tree]`, if a collaborator disables the Starting Page (`api.manifest !== undefined && api.manifest.startPage === undefined`), Rule R6's deferred refresh (or direct navigation once idle) redirects cleanly to `rootEditorHref`.

### 4.3 Presence UI Contract & Chrome i18n Keys

All presence UI lives inside `[data-editor-ui]` (isolated in the neutral default admin palette per `application.md` 11, using Start-Page-grade Double-Bezel subtle pill styling and `<MotionConfig reducedMotion="user">` / `prefers-reduced-motion`):

1. **Editor Chrome Presence Bar (`src/editor/PresenceBar.tsx`):**
   - Placed beside `SaveIndicator` in `.editor-chrome`.
   - Lists active **remote** collaborators (`entry.clientId !== localClientId`), deduplicated by `accountId` (displaying each collaborator's initial avatar + `name`, e.g. `Anna`), with a subtle animated activity dot when any session of that collaborator has `typing === true`.
   - Displays a compact connection badge only when degraded (`coeditingReconnecting` / `coeditingOffline`), staying quiet and uncluttered during healthy `'connected'` state.
   - Never displays emails, account IDs, or `clientId` strings.
2. **Per-Field Typing Badge (`Field.tsx` & `StartPageEditor.tsx`):**
   - `api.presenceAt(nodeId, keyPath)` normalizes `nodeId === ''` to `MANIFEST_PRESENCE_NODE_ID` (`'__manifest__'`, typed via `import type { ManifestPresenceNodeId }` in `src/editor/` to preserve `tests/editor/imports.test.ts`). When one or more remote collaborators match `(normalizedNodeId, keyPath)`, renders a subtle non-interactive floating pill (`pointer-events: none`, outside text flow so zero layout shift) displaying `collaboratorTyping` (`"Anna is typing…"` / `"Anna typt…"`) if `typing === true`, else `collaboratorEditing` (`"Anna is editing"` / `"Anna bewerkt"`).
3. **Per-Node Canvas Presence Pill (`EditorGraphStage.tsx`):**
   - When one or more remote collaborators have `entry.nodeId === nodeId` (which never matches `'__manifest__'`), renders a compact name pill anchored on the Node card rim in the canvas showing who is currently working on that Node.
4. **Frozen Chrome Keys (`src/chrome.ts`, `en` and `nl`):**

| Key | `en` | `nl` |
|---|---|---|
| `coeditingLive` | `Live` | `Live` |
| `coeditingReconnecting` | `Reconnecting…` | `Opnieuw verbinden…` |
| `coeditingOffline` | `Offline` | `Offline` |
| `collaboratorTyping` | `{name} is typing…` | `{name} typt…` |
| `collaboratorEditing` | `{name} is editing` | `{name} bewerkt` |
| `collaboratorsActive` | `{count} editing` | `{count} actief` |
| `collaboratorNodeDeleted` | `This step was deleted by a collaborator` | `Deze stap is verwijderd door een medewerker` |

---

## 5. Security, Privacy & Lifecycle Guarantees

1. **Strict Auth & RBAC Matrix:**

| Endpoint | Session Required | CSRF Check | Permission Required | Unauthorized Response |
|---|---|---|---|---|
| `GET /admin/api/trees/[tree]/events` | Yes (`elsa-admin-session`) | No (`GET`, read-only, `SameSite=Strict` cookie) | `permit(account, meta, 'edit')` | `401` unauthenticated; `403` forbidden (`404` admin-only missing tree) |
| `POST /admin/api/trees/[tree]/presence` | Yes (`elsa-admin-session`) | Yes (`Sec-Fetch-Site: same-origin` / `Origin` + `application/json`) | `permit(account, meta, 'edit')` | `403` CSRF; `401` unauthenticated; `403` forbidden |

2. **Privacy Projection Allowlist:**
   - `src/store/realtime.ts` exports `toActorSummary(account: Pick<Account, 'id' | 'name'>): ActorSummary` returning `{ id: account.id, name: account.name }` exclusively.
   - `RealtimeEvent` payloads MUST NEVER contain `email`, `passwordHash`, `tokenHash`, `cookie`, `active`, or `administrator`.
   - `encodeSseFrame(event)` asserts structurally that serialized output contains zero forbidden account-secret keys before writing to the stream.
3. **Zero Public-Route Footprint:**
   - No public route (`src/app/[lang]/**` outside `admin/`) may import `store.realtime`, open an `EventSource`, or expose presence or draft revision streams.
4. **Clean Teardown & Memory Safety:**
   - Both `request.signal` `'abort'` and `ReadableStream` `cancel()` call one idempotent `cleanup()` function that clears the 25s keepalive `setInterval`, unsubscribes from `RealtimeBroker`, deletes `clientId`'s presence entry, and broadcasts updated `presence` to remaining peers.

---

## 6. Formal Verification Model Contract (`tests/models/test_coediting_sync_model.py`)

Issue #312 MUST implement an executable Python 3 stdlib `unittest` formal state-machine model at `tests/models/test_coediting_sync_model.py` (automatically executed in CI by `.github/workflows/agent-pipeline.yml`'s `python3 -m unittest discover -s tests/models -p "test_*.py" -v`), following `.agents/skills/formal-verification/SKILL.md`.

### 6.1 Abstract State (`SyncState` & `ClientState`)

Minimal frozen dataclasses explored via exhaustive BFS (`collections.deque`):

- **Domain bounds (for finite, CI-tractable exhaustive state space):**
  - Two collaborators: `CLIENTS = ("A", "B")`
  - Two fields on a Node: indices `0` (`title.en`) and `1` (`description.en`)
  - Bounded server revision ceiling: `MAX_REV = 2`
  - Bounded server ring buffer capacity: `RING_CAP = 1` (small enough that exhaustive BFS remains fast in CI while still exercising **both** contiguous ring-buffer delta replay on a 1-revision gap AND full-snapshot fallback on a 2-revision gap, as well as out-of-order delivery when both revisions are in flight!)
- **`ClientState` (frozen dataclass):**
  - `connected: bool`
  - `revoked: bool`
  - `seen_rev: int`
  - `display: tuple[str, str]` (visible input values)
  - `server_cache: tuple[str, str]` (latest server snapshot held in `Editor.nodes`)
  - `focused: int | None` (`0`, `1`, or `None`)
  - `dirty: tuple[bool, bool]` (uncommitted / in-flight local edit per field)
  - `in_flight: tuple[int, str] | None` (at most one write in flight, modelling `WriteQueue`)
  - `in_transit: tuple[tuple[int, tuple[str, str], str], ...]` (undelivered SSE `draft-updated` frames — delivered in **any** order, modelling out-of-order / delayed frames)
- **`SyncState` (frozen dataclass):**
  - `server_rev: int`
  - `server_fields: tuple[str, str]`
  - `history: tuple[tuple[int, tuple[str, str], str], ...]` (last `RING_CAP` committed revisions)
  - `permitted: frozenset[str]` (initially `frozenset({"A", "B"})`)
  - `active_presence: frozenset[str]`
  - `clients: tuple[ClientState, ClientState]` (for `"A"` and `"B"`)

### 6.2 Nondeterministic Actions Explored from Every Reachable State

1. `focus_field(c, f)`: connected, permitted client `c` with `c.focused is None` focuses field `f` (`0` or `1`) (modelling DOM blur-before-focus ordering so switching fields always passes through `blur_field(c)`).
2. `local_type(c, f, val)`: connected, permitted client `c` with `focused == f` and `in_flight is None` types a distinct value (`f"{c}{server_rev + 1}"`): sets `display[f] = val`, `dirty[f] = True`, `in_flight = (f, val)`.
3. `server_commit(c)`: server processes `c`'s `in_flight` write:
   - If `c not in permitted`: rejects (`403`), clears `in_flight`, marks `c.revoked = True`, `c.connected = False`.
   - If `c in permitted` and `server_rev < MAX_REV`: increments `server_rev`, updates `server_fields[f]`, appends to `history` (evicting oldest beyond `RING_CAP`), delivers HTTP write response to `c` (advancing `c.seen_rev = server_rev`, updating `c.server_cache = server_fields`, clearing `c.dirty[f] = False` and `c.in_flight = None`, and — matching real `Editor.tsx` `apply()` + `Field.tsx` repaint semantics — updating `c.display[k] = server_fields[k]` for every field `k` where `c.focused != k` and `not c.dirty[k]`), and appends `(server_rev, server_fields, c)` to `in_transit` of every other connected permitted client.
4. `deliver_sse_event(c, idx)`: nondeterministically delivers **any** element `idx` of `c.in_transit` (exercising out-of-order arrival!):
   - Monotonicity gate: if `enforce_monotonic_rev` and `ev.rev <= c.seen_rev`, drop cleanly.
   - Else update `c.seen_rev = ev.rev`, `c.server_cache = ev.fields`; for each field `f`: update `c.display[f]` iff `not protect_active_field` OR (`c.focused != f` AND `not c.dirty[f]`).
5. `blur_field(c)`: client `c` clears `focused = None`; if `reconcile_on_blur`, for the blurred field `f`, if `not c.dirty[f]`, reconciles `c.display[f] = c.server_cache[f]`.
6. `disconnect(c)`: network drop sets `c.connected = False`, drops `c.in_transit = ()`, removes `c` from `active_presence`.
7. `reconnect(c)`: disconnected client `c` reconnects with `since = c.seen_rev`:
   - If `c not in permitted`: rejects (`403`), sets `c.revoked = True`.
   - If `c in permitted`: sets `c.connected = True`, adds `c` to `active_presence`; if `c.seen_rev < server_rev`, catches up via ring-buffer replay (when `history` covers `c.seen_rev + 1 .. server_rev`) or full snapshot fallback, applying the same monotonicity and active-field protection rules.
8. `env_revoke(c)`: removes `c` from `permitted` and `active_presence`; if `evict_on_revoke`, immediately sets `c.connected = False`, `c.revoked = True`, `c.in_transit = ()`.

### 6.3 Mandatory Safety & Liveness Invariants

Checked on **100% of reachable states** during exhaustive BFS:

- **`INV-1` (Monotonic Revision High-Water Mark):** For every client `c`, `nxt.seen_rev >= prev.seen_rev` and `nxt.seen_rev <= nxt.server_rev` on every transition.
- **`INV-2` (Active / Dirty Field Protection):** On every `deliver_sse_event` and `reconnect`, for every field `f` where `prev.focused == f` OR `prev.dirty[f] == True`, `nxt.display[f] == prev.display[f]`.
- **`INV-3` (Immediate Revocation Eviction & Zero Post-Revocation Leakage):** In every state, if `c not in state.permitted`, then `c.connected == False`, `c not in state.active_presence`, and `c.in_transit == ()`.
- **`INV-4` (Quiescent Convergence):** For every permitted, connected client `c` in a quiescent state (`c.in_flight is None`, `c.in_transit == ()`, `c.focused is None`, `c.dirty == (False, False)`), `c.seen_rev == state.server_rev` AND `c.display == state.server_fields`.
- **`INV-5` (Reconnect Catch-Up Completeness):** After `reconnect(c)` for a permitted client `c`, `nxt.seen_rev == state.server_rev` and `nxt.server_cache == state.server_fields`, while preserving `INV-2`.
- **`INV-6` (Live Cross-Field Sync Without Clobber):** Delivering a remote edit to `f_other` while `c.focused == f_local` (`f_other != f_local`, `not c.dirty[f_other]`) updates `c.display[f_other]` immediately while leaving `c.display[f_local]` untouched.

### 6.4 Mandatory Prove-It-Fails-First Bug-Replay Tests

Issue #312 MUST include and pass all five test cases (and paste the failing counterexample traces into its PR body under `mistake-caught-proof`):

1. `test_bug_replay_naive_remote_clobbers_dirty_field`: `protect_active_field=False` -> fails with `INV-2:CLOBBERED_ACTIVE_FIELD` and concrete trace.
2. `test_bug_replay_stale_out_of_order_revision_rollback`: `enforce_monotonic_rev=False` -> fails with `INV-1:REVISION_ROLLBACK` and concrete trace.
3. `test_bug_replay_revoked_client_keeps_receiving_events`: `evict_on_revoke=False` -> fails with `INV-3:REVOKED_CLIENT_STILL_CONNECTED` and concrete trace.
4. `test_bug_replay_blur_without_reconcile_leaves_stale_field`: `reconcile_on_blur=False` (replaying the real pre-V2.1 gap in `src/editor/Field.tsx#L164-L169`) -> fails with `INV-4:QUIESCENT_DIVERGENCE` and concrete trace.
5. `test_v2_1_coediting_protocol_exhaustive_bfs`: All protections enabled -> proves `INV-1..INV-6` pass across 100% of reachable states AND asserts liveness witnesses confirming out-of-order drop, ring-buffer delta replay, snapshot fallback, simultaneous cross-field live sync, blur reconciliation, and revocation eviction were all exercised.

---

## 7. Prevention Hierarchy & Verification Matrix (for Issue #312)

| Layer | Enforcement Mechanism |
|---|---|
| **1. Architecture** | Broker lives inside `Store` (`src/store/index.ts`), so every draft commit, publish/unpublish, collaborator removal, account deactivation, and session end emits automatically; `clientIdOf(request)` centralizes header reading; `src/editor/writes.ts` remains the sole `fetch()` seam. |
| **2. Types** | Branded `ClientId`, strict 4-variant `RealtimeEvent` discriminated union, narrow `ActorSummary` (`{ id, name }`), exhaustive `switch` on `event.type` and `RevokeReason`. |
| **3. Static Checks (naming the fix)** | Extend the existing L3 static guard in `tests/store/public-surface.test.ts` (`FORBIDDEN_PUBLIC_PATTERNS`, including a proof-before-trust test) so public routes under `src/app/[lang]/` (outside `admin/`) cannot reference `store.realtime`, `src/store/realtime.ts`, or `EventSource` (fix: *"Use Store public surface ... instead of admin store members on public routes"*); extend `tests/editor/imports.test.ts` / `tests/store/realtime.test.ts` to assert: (a) `src/store/realtime.ts` never reads `.email`, `.passwordHash`, or `.tokenHash` into serialized event objects (fix: *"Use toActorSummary(account) so only { id, name } enter RealtimeEvent payloads"*); (b) `src/editor/realtime-client.ts` calls `writes.ts` rather than direct `fetch()`. |
| **4. Formal Model** | `tests/models/test_coediting_sync_model.py` running in deterministic CI on every PR. |
| **5. Real Store & Multi-Context E2E Tests** | Vitest real-`ELSA_DATA_DIR` tests (`tests/store/realtime.test.ts`) verifying auth (`401`/`403`), CSRF on presence POST, zero email/hash bytes in SSE frames, monotonic unpublish revision, ring-buffer + snapshot catch-up, immediate eviction on collaborator removal & account deactivation, and clean abort teardown; plus Playwright two-context E2E test (`tests/browser/coediting.spec.ts`) proving two simultaneous authenticated browser sessions see live edits, node drags, and `"<Name> is typing…"` presence without reload while preserving the local user's actively focused input and caret. |
