# ADR-281-cross-tree-routing-and-popup: cross-tree confirmation popup, query-based cross-tree Trail, and graceful unavailable-target handling

- Status: ACCEPTED (frozen) — 2026-12-29
- Issue: #281 — V2 Architecture: Clean-slate V2 ADRs, knowledge graph format (`elsa-graph/1`), cross-tree popup routing, start page, scroll limits, and Fourier bubble
- Specs: `docs/specs/application.md` Sections 3.2, 4.4, 5.1, 10, 17
- Built by: #284 (`resolveCrossTreeTarget`, URL trail parser/formatter, formal model), #287 (`<CrossTreeConfirmDialog />` & Bubble View), #288 (Graph Canvas portal popup)

## Context

In Version 2, a creator can route an outgoing relation to a Node inside another creator's published Tree (`<tree-id>:<node-id>`). Three concrete UX, architectural, and privacy risks arise immediately:
1. **Context shock:** Jumping silently into another Tree changes the visual Theme, Logo, Authors, and legal/ethical domain. The owner explicitly required a small confirmation popup before leaving the current Tree (*"You will move to a different decision tree (<Target Tree Title>), but you can always go back."*).
2. **Cross-tree back-navigation without cookies:** Public routes are strictly cookie-free and stateless. V1 encoded the Trail as URL path segments `/<tree-id>/<id-1>/.../<id-n>`, which assumed every ancestor belonged to the same `<tree-id>`, prevented a Node's path from staying a clean unique `/<tree-id>/<node-id>`, and broke on cycles without an explicit cap.
3. **Independent publication lifecycles & TOCTOU races:** Another creator can unpublish or delete their Tree at any time — either before a reader visits the source Node, while the confirmation popup is open, or after the reader crossed into Tree B and tries to press Back to Tree A. Returning a 404 or leaking `"tree-hidden"` vs. `"tree-not-found"` would either trap the reader or create a hidden-Tree existence oracle.

## Decision

1. **Freeze `<CrossTreeConfirmDialog />` copy and behaviour across Bubble View and Graph Canvas View.**
   - Built on Radix `AlertDialog` (`src/components/ui/`), shared between #287 and #288.
   - Copy (`src/chrome.ts`):
     - `en`: *"Leave this decision tree?"* / *"You will move to a different decision tree (`<Target Tree Title>`), but you can always go back."* / *"Continue"* / *"Cancel"*.
     - `nl`: *"Deze beslisboom verlaten?"* / *"U gaat naar een andere beslisboom (`<Target Tree Title>`), maar u kunt altijd terug."* / *"Doorgaan"* / *"Annuleren"*.
   - **Cancel / Escape:** closes with zero URL or state change and returns focus to the triggering control.
   - **Continue:** re-verifies target availability (guarding against TOCTOU unpublish while the popup was open), pushes `<currentTreeId>:<currentNodeId>` onto `?trail=`, negotiates the target Tree's language (keeping `lang` if declared by target Tree, else falling back to target `defaultLanguage`), and navigates to `/<targetTreeId>/<targetNodeId>?trail=...` in the target Tree's Theme.
2. **Move Trail from pathname segments into a bounded query parameter `?trail=<tree-1>:<node-1>,<tree-2>:<node-2>,...`.**
   - Pathname stays strictly `/<tree-id>/<node-id>` everywhere, avoiding `:` inside URL path segments (which proxies and Windows paths can mishandle) and keeping every Node's unique URL clean.
   - Hard cap `MAX_TRAIL_ENTRIES = 50` with FIFO eviction of the oldest entry on overflow, preventing unbounded URL growth across cycles.
   - Every entry is validated strictly against `<tree-id>:<node-id>`; malformed or unpublished entries are silently ignored when computing the back target and **never** cause the live destination Node to return 404.
3. **Graceful unavailable-target and unavailable-ancestor handling without existence oracles.**
   - `Store.resolveCrossTreeTarget` queries `published(treeId)` only and returns the discriminated union `CrossTreeResolution` (`status: 'available'` vs `status: 'unavailable'`, with `reason: 'tree-not-found' | 'node-not-found'` — identical for hidden and nonexistent Trees).
   - Unavailable outgoing cross-tree relations render as disabled controls with an explicit badge (`"External tree unavailable"` / `"Externe boom niet beschikbaar"`), never throwing or breaking the source Tree.
   - Back/up arrow resolution scans `?trail=` newest-to-oldest and skips any ancestor whose Tree or Node is no longer published, landing cleanly on the nearest live ancestor (or the Starting Page if at `root` with `startPage` enabled).

## Alternatives rejected

- **Storing cross-tree back history in `sessionStorage` or a cookie.** Rejected because public routes must never set cookies (`CORE_DOCUMENT.md` Section 6), and `sessionStorage` breaks when opening links in a new tab or refreshing across browser contexts. Carrying `?trail=` in the URL is stateless, zero-cookie, and works natively with browser history.
- **Keeping multi-segment pathnames `/<tree-id>/<a:n1>/<b:n2>/<node-id>`.** Rejected because embedding colons in URL path segments causes routing/encoding friction across reverse proxies and Next.js catch-all matchers, makes canonical Node URLs inconsistent with direct links, and breaks `parseUrl`'s 404 semantics if an ancestor Tree is unpublished mid-session.
- **Relying solely on `window.history.back()` for the up arrow.** Rejected because `window.history.back()` fails when a user navigates via a link or opens a URL with `?trail=` directly, cannot skip an ancestor Tree that was unpublished mid-session, and cannot show the accessible ancestor Node title (`up(title)`).
- **Navigating directly on cross-tree click with a post-hoc toast banner instead of a confirmation popup.** Rejected because the owner explicitly specified a confirmation popup *before* moving to a different decision tree so readers can cancel without leaving their current context.

## Consequences

- #284 implements `Store.resolveCrossTreeTarget`, `?trail=` parsing/formatting with `MAX_TRAIL_ENTRIES = 50`, and proves all safety invariants (including TOCTOU unpublish during popup and cycle trail bounds) in `tests/models/test_graph_navigation_model.py`.
- #287 and #288 share one `<CrossTreeConfirmDialog />` component so Bubble View and Graph Canvas View behave identically.
- Unpublishing any Tree never breaks or 404s any other creator's Tree.
