# ADR-281-graph-topology-and-picker-api: lightweight Graph Topology projection (`graph.json`) and read-only external-target picker API

- Status: ACCEPTED (frozen) — 2026-12-29
- Issue: #281 — V2 Architecture: Clean-slate V2 ADRs, knowledge graph format (`elsa-graph/1`), cross-tree popup routing, start page, scroll limits, and Fourier bubble
- Specs: `docs/specs/application.md` Sections 5.3, 5.4, 9, 15
- Built by: #284 (topology projector & picker routes), #288 (`<GraphCanvas />`), #291 (Editor canvas & external-target chooser)

## Context

Two core Version 2 features require reading structural metadata across many Nodes or many Trees:
1. **Graph Canvas View (#288 & #291):** Zooming out displays all main Nodes, named relation edges, and cross-tree portals of a Tree. However, `docs/CORE_DOCUMENT.md` Section 6 forbids loading all images or full Node payloads up front (a large Tree may hold hundreds of images and 10,000-character descriptions).
2. **Editor External-Target Chooser (#291):** When adding an outgoing relation targeting another creator's Tree (`<tree-id>:<node-id>`), the creator must search across all published Trees (seeing Lab, Author names, and title) and then pick a Node inside the selected Tree — without ever seeing another creator's hidden drafts, private account emails, or downloading all Nodes of all Trees up front.

## Decision

1. **Freeze `GET /<tree-id>/graph.json` returning `GraphTopology` (`format: "elsa-graph-topology/1"`).**
   - Contains only lightweight graph structure: `treeId`, `languages`, `defaultLanguage`, `root`, `hasStartPage`, `title`, optional `bubbleShape`, `nodes` (non-explanation Nodes with `id`, `kind`, `title`, optional `position`, optional `terminalLabel`, `optionCount`, `hasMainImage`), and `edges` (deterministic `id`, `source`, `index`, `label`, local or live-resolved external target with `status`, optional `treeTitle`, `nodeTitle`).
   - Explicitly excludes `description`, `sources`, `explainers`, `images`, and `explanation` Nodes so zooming out never pulls prose blobs or hundreds of images over the wire.
   - Public headers: `Content-Type: application/json; charset=utf-8`, `Cache-Control: public, max-age=60`, `Access-Control-Allow-Origin: *`, `X-Content-Type-Options: nosniff`, zero cookies; `404` for hidden, refused, or unknown Trees.
2. **Freeze `GET /admin/api/trees/<tree-id>/graph` returning the exact same `GraphTopology` shape from `draft.json`.**
   - Requires authenticated session + `'read'` permission on `<tree-id>` and carries `ADMIN_HEADERS` (`noindex, nofollow`, `no-store`).
   - Allows `<GraphCanvas />` (#288) to render Public Graph View, hidden-Tree Preview, and Editable Editor Graph Canvas (#291) through one identical data interface (high depth and locality).
3. **Freeze a two-step read-only External-Target Picker API for the Editor:**
   - `GET /admin/api/external-targets?exclude=<tree-id>`: returns `{ trees: ExternalTargetTree[] }` listing only **servable published** Trees (excluding the currently edited Tree) with safe public metadata (`treeId`, `title`, `languages`, `defaultLanguage`, `authors`, `labs`, `nodeCount`).
   - `GET /admin/api/external-targets/<tree-id>/nodes`: returns `{ treeId, title, languages, defaultLanguage, nodes: ExternalTargetNode[] }` listing only non-explanation Nodes (`step`, `terminal`) of that published Tree, or `404` if hidden/unknown.
   - Available to any authenticated active account (with `ADMIN_HEADERS`), strictly enforcing the privacy seam: never returns hidden drafts, emails, account IDs, or password hashes.

## Alternatives rejected

- **Having `<GraphCanvas />` fetch `GET /<tree-id>/tree.json` directly.** Rejected because `tree.json` carries every 10,000-char description, all Sources, Explainers, image arrays, and side-bubble explanation Nodes, and does *not* include live `CrossTreeResolution` status/titles for external portals (forcing N+1 fetches on the client).
- **Returning all Nodes of all published Trees in one `/admin/api/external-targets` payload.** Rejected because a deployment with 50 published Trees and 100 Nodes each would push 5,000 Node records every time an author opens the relation dialog; two lightweight endpoints load the Node list lazily only for the Tree the author picks.
- **Allowing external relations to target hidden drafts of other creators.** Rejected because it violates the hidden-Tree privacy boundary (a hidden Tree must never leak its existence or titles to accounts without a role on it) and would encourage links that immediately render as unavailable to public readers.
- **Including `explanation` Nodes (side-bubbles) as top-level nodes on the Graph Canvas.** Rejected because side-bubbles are contextual asides opened in an Overlay over their parent Bubble rather than main graph steps; showing an `optionCount` badge keeps the bird's-eye graph readable while signalling side-bubbles exist.

## Consequences

- #284 implements `projectGraphTopology` in `src/tree/loader.ts` (with live external resolution via `Store.resolveCrossTreeTarget`), exposes `store.graphTopology(id)`, and adds the public `/<tree-id>/graph.json`, admin `/admin/api/trees/<tree-id>/graph`, and `/admin/api/external-targets` routes.
- #288's `<GraphCanvas />` consumes `GraphTopology` with zero image preloading and exports `editable` hooks reused directly by #291.
- #291's `RelationChooserSheet` consumes the two-step external-target picker API cleanly without ever exposing private drafts.
