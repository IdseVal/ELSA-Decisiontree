# ADR-281-elsa-graph-1: clean-slate knowledge graph format with unbounded named relations, cycles, cross-tree references, and canvas positions

- Status: ACCEPTED (frozen) — 2026-12-29
- Issue: #281 — V2 Architecture: Clean-slate V2 ADRs, knowledge graph format (`elsa-graph/1`), cross-tree popup routing, start page, scroll limits, and Fourier bubble
- Specs: `docs/specs/tree-format.md` (complete), `docs/specs/application.md` Section 5
- Built by: #284 (schema, types, validator, loader, serialiser, fresh seed trees), #287 (Bubble View), #288 (Graph Canvas), #291 (Editor)

## Context

Version 1's `elsa-tree/9` modelled decision trees with a fixed cap of 2–5 `answers`, forbade cross-tree links (`V-CROSS`), carried no canvas coordinate storage, and coupled text limits to an unscrollable 640px viewport. Version 2 promotes ELSA-Decisiontree to a true **knowledge graph** platform where:
- Any step Node can hold an **unbounded** number of named outgoing relations.
- Graphs may contain **multi-parent convergence** and **multi-node cycles**.
- A relation may target either a local Node (`<node-id>`) or a Node in another creator's published Tree (`<tree-id>:<node-id>`).
- Creators can optionally persist custom Node `position: { x, y }` coordinates from the Graph Canvas, attach an optional `startPage`, and set an optional `theme.bubbleShape`.

## Decision

1. **New format identifier `elsa-graph/1` and Draft 2020-12 JSON Schema `schemas/elsa-graph-1.json` (served at `/schemas/elsa-graph-1.json`).** Signals the clean break from `elsa-tree/1..9` and publishes a standalone machine-checkable interoperability contract with zero custom schema plugins.
2. **Replace bounded `answers` (2..5) with unbounded `relations` (`minItems: 1`, no `maxItems`).**
   - Each relation is `{ label: LocalisedText, target: RelationTargetString }`.
   - Allowing `minItems: 1` (not 2) lets a knowledge graph express linear bridge steps and single cross-tree handoff steps cleanly without dummy branches.
   - `label` allows up to 80 counted characters (plain, per language) so named relations read naturally on both Bubble buttons and Graph Canvas edge labels.
3. **Dual-grammar `target` strings parsed into a strict discriminated union at the loader seam.**
   - Local target: `<node-id>` (`^[a-z0-9]+(-[a-z0-9]+)*$`, max 64 chars) referencing an existing non-explanation Node in the same Tree.
   - External cross-tree target: `<tree-id>:<node-id>` (`^[a-z0-9]+(-[a-z0-9]+)*:[a-z0-9]+(-[a-z0-9]+)*$`, each half max 64 chars, `<tree-id> !== self.id`).
   - Direct self-loops (`local target === node.id`) and self-tree external references (`external treeId === self.id`) are rejected by `V-RELATIONS` (blocking) so there is one canonical representation of local vs. cross-tree edges and no accidental zero-progress self-clicks.
   - Single-Tree validation validates external reference syntax only; live availability of external Trees is resolved dynamically at runtime via `Store.resolveCrossTreeTarget`, so unpublishing Tree B never invalidates Tree A on disk.
4. **Explicitly allow multi-node cycles and multi-parent convergence.** `V-REACH` uses cycle-safe BFS with a visited set over local `relations` and `options`, terminating in `O(|V| + |E|)`.
5. **Keep three mutually exclusive published Node kinds (`step`, `terminal`, `explanation`), plus draft-only `draft-empty`.** `relations` and `terminal` remain mutually exclusive (`V-KIND`); `terminal` forbids `options` (`V-TERMINAL`). `explanation` Nodes remain local side-bubbles reached via `options` and opened in Side-Bubble Overlays.
6. **Allow native JSON numbers strictly for geometric fields.** `node.position: { x, y }` (finite numbers in `[-1000000, 1000000]`, rounded to 2 decimal places by `serialise.ts`) and `theme.bubbleShape.seed` (integer in `[-2147483648, 2147483647]`). All other defined scalar values keep their explicit string grammars.
7. **Programmatic `draftSchema(published)` with "to-do is support only" semantics.** Derive the draft JSON Schema in code (4 exact relaxations in `tree-format.md` Section 3.9) rather than maintaining a second schema file. Blocking rules (`schema`, `V-DIR`, `V-JSON`, `V-PLAIN`, `V-HTML`, `V-TAGS`, dangling local targets, self-loops, missing assets) reject writes (`422`); advisory rules populate the non-blocking creator to-do list and never block publishing.

## Alternatives rejected

- **Naming the format `elsa-tree/10` and keeping the `answers` key.** Rejected because `answers` implies binary/multiple-choice questionnaire prompts rather than general named knowledge-graph edges, and bumping to `/10` implies backward continuity with `elsa-tree/4..9` converters we intentionally dropped.
- **Encoding `target` as a nested object (`{ type: "external", treeId, nodeId }`) in JSON on disk.** Rejected because `<tree-id>:<node-id>` was reserved since V1, requested explicitly by the owner and #281/#284/#287/#288/#291, is compact and diff-friendly in JSON, and still achieves full type safety in code because `loader.ts` parses it once at the seam into the `RelationTarget` discriminated union.
- **Validating that external `<tree-id>:<node-id>` targets exist during `validateTree`.** Rejected because Trees belong to independent creators who can publish, unpublish, or delete Trees independently; coupling Tree A's static validity to Tree B's publication state would break Tree A whenever another creator hides Tree B.
- **Allowing a Node to carry both `terminal` and `relations` simultaneously.** Rejected because it collapses the clean 3-way `Node` discriminated union, creates ambiguous UI states ("Start again" plus next steps), and is unnecessary once `relations` permits `minItems: 1` for single cross-tree handoff steps.
- **Separate `edges` array at the top level instead of per-Node `relations`.** Rejected because per-Node `relations` keeps every Node self-contained for single-Node Bubble rendering and single-Node Editor writes without cross-referencing a global edge table on every field edit.

## Consequences

- #284 authors `schemas/elsa-graph-1.json`, updates `src/tree/{types,grammar,validate,serialise,loader}.ts`, removes `src/tree/convert.ts` and `schemas/elsa-tree-*.json`, and authors fresh V2 seed trees under `trees/`.
- Every caller in `src/` receives strongly typed `RelationTarget` and `Node` discriminated unions from `src/tree/loader.ts`.
- Any third-party tool generating valid `elsa-graph/1` JSON interoperates with both Bubble View and Graph Canvas View immediately.
