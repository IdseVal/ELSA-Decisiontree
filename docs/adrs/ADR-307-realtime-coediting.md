# ADR-307-realtime-coediting: Server-Sent Events + Presence POST, in-process Store-attached broker, cursor-safe client merge, and executable formal sync verification

- **Status:** ACCEPTED (frozen) — V2.1 Architecture Baseline
- **Issue:** `#307` — V2.1 Architecture: Real-time Editor co-editing protocol (live updates, typing presence, and formal sync model)
- **Spec:** `docs/specs/realtime-coediting.md`
- **Built by:** `#312` (`V2.1: Real-time Editor co-editing listener`)

---

## Context

In ELSA-Decisiontree V2, collaborators from one or more ELSA labs can edit the same decision Tree concurrently, but `src/editor/Editor.tsx` only discovers another collaborator's edits lazily after the local user sends a write (`changedElsewhere`) or reloads the page.

For V2.1, the project owner wants seamless real-time co-editing in the Editor:
1. Live updates pushed immediately to every active collaborator editing the same Tree (covering text fields, node canvas `position` drags, relations, side bubbles, sources, images, explainers, tags, Theme, Starting Page, and publish state) with zero manual reloads.
2. Live collaborator presence & typing indicators showing who else is editing the Tree and which Node/field they are typing in, without clobbering the local user's cursor mid-keystroke.
3. Strict preservation of ELSA's operational and security invariants: Next.js 16 `output: 'standalone'` (`node .next/standalone/server.js`) with `next dev` parity, single-process `ELSA_DATA_DIR` store (no external database or Redis broker), zero extra runtime server processes, reverse-proxy compatibility (nginx, Caddy, Tailscale), session + per-Tree RBAC enforcement, zero leakage of emails/password hashes/sessions, and immediate eviction on permission revocation or account deactivation.

Additionally, inspecting `src/editor/Field.tsx#L164-L169` surfaced a real pre-existing concurrency gap: when a collaborator's updated value arrived while a field was focused (`focused === true`), the repaint effect skipped updating `text`, and because `focused` was omitted from the effect's dependency list, blurring the field without typing left the stale pre-edit value stuck on screen until an unrelated write bumped `api.version`.

---

## Decision

1. **Transport: Server-Sent Events (`GET /admin/api/trees/[tree]/events`) + Presence POST (`POST /admin/api/trees/[tree]/presence`) + `X-ELSA-Client-Id` on existing REST writes.**
   - Server-to-client push uses a standard Next.js App Router streaming `Response(ReadableStream)` (`text/event-stream; charset=utf-8`, `Cache-Control: no-store, no-cache, no-transform`, `X-Robots-Tag: noindex, nofollow`, `X-Accel-Buffering: no`, no hop-by-hop `Connection` header for HTTP/2 safety) with `: ping\n\n` keepalives every 25s.
   - Client-to-server focus/typing heartbeats and unload leave notifications use `POST /admin/api/trees/[tree]/presence` protected by the existing `authenticated(request)` CSRF + session door (`fetch(..., { keepalive: true })` on `pagehide`/unmount, backed up by immediate server-side cleanup on SSE `request.signal` abort and a 15s presence TTL sweep).
   - Existing write endpoints remain unchanged in payload schema and carry an optional `X-ELSA-Client-Id` header read by one shared helper (`clientIdOf(request)` in `src/admin/requests.ts`) so the originating tab suppresses its own echo cleanly across JSON and `multipart/form-data` routes alike.

2. **In-process per-Tree broker (`src/store/realtime.ts`) attached strictly to admin `Store` (never `PublicStoreSurface`).**
   - `openStore()` (`src/store/index.ts`) instantiates one `RealtimeBroker` on `Store` (excluded from `PublicStoreSurface`, enforced by extending `tests/store/public-surface.test.ts`), which already persists across Next.js route bundles via `globalThis[Symbol.for('elsa.store')]` (`src/config.ts`) while remaining fully isolated per `openStore(tmpDir)` in Vitest integration tests.
   - Every draft mutation (including unpublish, which now increments `meta.revision += 1` to preserve strict monotonicity), collaborator removal, tree deletion, account deactivation, and session termination notifies `store.realtime` **inside the `Store` seam**, making it architecturally impossible for a route handler to forget to broadcast or evict.
   - Per-Tree bounded ring buffer (`64` events) + full-snapshot catch-up fallback handles SSR-to-SSE races (client always connects with `?since=<seenRevision>`), brief network drops (`Last-Event-ID` / `since` delta replay), and long outages or server restarts (`scope: 'snapshot'`).

3. **Frozen 4-variant discriminated `RealtimeEvent` union and narrow privacy allowlist.**
   - Events are strictly typed as `'connected' | 'draft-updated' | 'presence' | 'revoked'`.
   - Actor and presence identity is constructed solely through `toActorSummary(account)` (`{ id, name }`), structurally forbidding `email`, `passwordHash`, `tokenHash`, `active`, or `administrator` from ever entering an SSE frame.
   - Permission revocation, account deactivation, session end, or tree deletion immediately sends `event: revoked`, closes the stream, clears the account's presence, and broadcasts updated `presence` to remaining collaborators. On every 25s keepalive tick, the server also re-verifies session liveness and `edit` permission in memory.

4. **Cursor-safe non-destructive client merge with blur/settle reconciliation.**
   - `src/editor/realtime-client.ts` manages `EventSource` lifecycle, exponential backoff (`1s..30s` with jitter), error-probe disambiguation (`401` -> existing `LoginForm` Sheet; `403`/`404` -> `readOnly`), and presence throttling (`400ms` throttle, `2.5s` typing idle, `7.5s` heartbeat). All `fetch()` calls stay exclusively inside `src/editor/writes.ts`, preserving `tests/editor/imports.test.ts`.
   - `Editor.tsx` receives `initialManifest` on both editor pages (`/admin/trees/[tree]` and `/admin/trees/[tree]/[...path]`), enforces strict revision monotonicity (`event.revision <= seen.current` dropped) and self-echo suppression (`originClientId === localClientId`), and merges `violationsByNode` with explicit `[]` clearing on incremental events and wholesale replacement on `scope: 'snapshot'`.
   - `Field.tsx` and `StartPageEditor.tsx` never overwrite local input state or cursor selection while `focused || hasWrite || refused`, and reconcile buffered remote values smoothly as soon as `!focused && !hasWrite && !refused` (fixing the pre-V2.1 blur gap). Starting Page / manifest field presence (`nodeId === ''` internally) uses the collision-free sentinel `MANIFEST_PRESENCE_NODE_ID = '__manifest__'` on the wire.
   - Non-structural updates (node text fields, Starting Page fields, canvas node `position`, `theme.bubbleShape`, publish state) apply instantaneously in React state with zero `router.refresh()`; structural updates — including server-rendered Theme changes (`theme.logo`, `theme.fonts`, `theme.colours`, `theme.background-image`, `use-library-font`) so Server Components `<ThemeStyle>` (`src/theme.ts` per `ADR-38-theme-delivery.md`) and `<Logo>` re-render cleanly without violating `tests/editor/imports.test.ts` — defer `router.refresh()` until the local user blurs and the write queue settles.

5. **Mandatory executable formal verification model (`tests/models/test_coediting_sync_model.py`).**
   - Following `.agents/skills/formal-verification/SKILL.md` and matching `tests/models/test_graph_navigation_model.py`, `#312` builds a Python 3 stdlib `unittest` exhaustive BFS state-machine model that first replays four real/naive bugs (active-field clobber, out-of-order revision rollback, post-revocation event leak, and the real `Field.tsx` blur-without-reconcile divergence) and proves each fails with a counterexample trace, before exhaustively proving `INV-1..INV-6` across 100% of reachable interleavings in CI.

---

## Alternatives Rejected

### 1. Custom Node WebSocket Upgrade Server (`ws` + custom `server.js`)
- **Why rejected:** Next.js 16 `output: 'standalone'` generates its own self-contained `.next/standalone/server.js` and does not expose native WebSocket upgrade hooks inside App Router Route Handlers. Wrapping Next.js in a custom Node `http.Server` + `ws` breaks `standalone` packaging, diverges from `next dev` (Turbopack), adds runtime dependencies and custom lifecycle code, complicates reverse-proxy setups (requiring explicit `Upgrade`/`Connection` rules across nginx, Caddy, and Tailscale), and forces manual cookie parsing + CSRF/Origin validation outside `authenticated(request)`. SSE + `POST` runs natively in both `next dev` and `standalone` with zero extra dependencies or processes.

### 2. Short or Long HTTP Polling (`setInterval` against `GET /admin/api/trees/[tree]`)
- **Why rejected:** Short polling adds perceptible latency (2–5s lag on typing indicators and node drags), wastes CPU and request volume on idle editor tabs, and cannot deliver instantaneous eviction on collaborator removal or account deactivation. SSE delivers sub-50ms push updates and instant eviction over one idle-quiet connection.

### 3. External Pub/Sub Broker (Redis / PostgreSQL `LISTEN/NOTIFY`)
- **Why rejected:** Violates ELSA's core non-scope constraint (`docs/CORE_DOCUMENT.md` Section 4: no external database server; plain Linux server with Node.js alone). ELSA already enforces a strict single-process lock per `ELSA_DATA_DIR` (`<ELSA_DATA_DIR>/lock` in `src/store/index.ts`), so an in-process broker attached to `Store` sees 100% of writes and subscribers with zero external infrastructure.

### 4. Character-Level CRDT / Operational Transformation (Yjs / Automerge)
- **Why rejected:** ELSA's `elsa-graph/1` store validates every write atomically against JSON Schema, `V-HTML` (blocking raw HTML), grapheme-capped `countedLength` ceilings, and canonical JSON serialization (`draft.json` + live `tree.json` swap). Character-level CRDT merges can synthesize intermediate states that violate `V-HTML` or character caps across concurrent edits, add substantial binary/state-vector persistence complexity to `ELSA_DATA_DIR`, and break the single-file `draft.json` simplicity. Field-granularity last-write-wins serialized in `Drafts.serial()` + active/dirty-field cursor protection + live per-field `"<Name> is typing…"` presence gives collaborators immediate awareness to avoid colliding on the same sentence while preserving 100% atomic schema validation.

### 5. Module-Level Singleton Broker Outside `Store`
- **Why rejected:** Next.js bundles `instrumentation.ts` and route handlers separately (the exact reason `src/config.ts` holds `Store` on `globalThis[Symbol.for('elsa.store')]`), so a plain module-level `Map` risks split-brain between write routes and the SSE route; conversely, a global mutable broker outside `Store` leaks subscriptions and timers across parallel Vitest `openStore(tmpDir)` runs. Attaching `realtime` directly to `Store` solves both problems simultaneously.

### 6. Relying on `navigator.sendBeacon` Alone for Leave Cleanup
- **Why rejected:** `navigator.sendBeacon` with an `application/json` `Blob` exhibits cross-browser CORS/preflight inconsistencies, and browser crashes or network drops never fire `pagehide` anyway. Pairing `fetch(..., { method: 'POST', keepalive: true })` (which reliably satisfies `authenticated(request)`'s CSRF and `application/json` checks) with immediate server-side cleanup on SSE `request.signal` abort and a 15s TTL sweep handles clean exits, abrupt kills, and half-open proxy sockets alike.

### 7. Documenting Privacy & Merge Rules in Comments Only
- **Why rejected:** Per `.agents/skills/no-comments/SKILL.md` and the Prevention Hierarchy, comments drift and never fail builds. Privacy is enforced by `ActorSummary` types, `toActorSummary()`, static L3 guards in `tests/store/public-surface.test.ts` / `tests/editor/imports.test.ts` / `tests/store/realtime.test.ts`, and byte-level assertions; sync correctness is enforced by the executable formal verification model in CI and a real two-context Playwright E2E test.

---

## Consequences

- **Issue `#312`** implements `src/store/realtime.ts`, wires `Store` (`index.ts`, `drafts.ts`, `sessions.ts`, `accounts.ts`), adds `GET /admin/api/trees/[tree]/events` and `POST /admin/api/trees/[tree]/presence`, updates `src/proxy.ts` to preserve `Cache-Control: no-store, no-cache, no-transform` on the SSE route, adds `X-ELSA-Client-Id` + presence/probe calls in `src/editor/writes.ts`, builds `src/editor/realtime-client.ts` + `src/editor/PresenceBar.tsx`, passes `initialManifest` into `<Editor>` from both editor pages, hardens `Editor.tsx` / `Field.tsx` / `StartPageEditor.tsx` / `EditorGraphStage.tsx`, adds the 7 `en`/`nl` chrome keys in `src/chrome.ts`, and delivers `tests/models/test_coediting_sync_model.py`, `tests/store/realtime.test.ts`, and `tests/browser/coediting.spec.ts`.
- **`drafts.publish(by, id, false)`** increments `meta.revision += 1` when transitioning a Tree from published to hidden, ensuring strict revision monotonicity across all `draft-updated` events. `drafts.setPanelLogo` and `drafts.uploadPanelLogo` mutate `TreeMeta.panelLogo` in `meta.json` (not `Manifest`) and remain out of `draft-updated` scope because `TopPanel` re-reads `/admin/api/trees/[tree]/panel-logo` on open.
- **Zero conflict with parallel Wave 0 architecture issue (`#306`):** No files owned by `#306` (`docs/CORE_DOCUMENT.md`, `docs/specs/application.md`, `docs/specs/design-system.md`, `docs/adrs/ADR-281-*`) are modified.
