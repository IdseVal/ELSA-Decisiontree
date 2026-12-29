# ADR-281-clean-slate-v2-baseline: archive V1 ADRs, rewrite V2 specs cleanly, drop legacy V1 migrations, and partition Wave 0 specs

- Status: ACCEPTED (frozen) — 2026-12-29
- Issue: #281 — V2 Architecture: Clean-slate V2 ADRs, knowledge graph format (`elsa-graph/1`), cross-tree popup routing, start page, scroll limits, and Fourier bubble
- Specs: `docs/CORE_DOCUMENT.md`, `docs/specs/tree-format.md`, `docs/specs/application.md`, `docs/adrs/v1-archive/README.md`
- Companion Wave 0 specs: `docs/specs/labs-and-discovery.md` (#282), `docs/specs/design-system.md` (#283)
- Built by: #284 (removes legacy V1 converters and authors fresh V2 seed trees)

## Context

By the end of Version 1 (`elsa-tree/1` through `elsa-tree/9`), the specification layer had accumulated 136 ADRs, a 1,479-line `docs/CORE_DOCUMENT.md`, a 2,892-line `docs/specs/tree-format.md`, and an 8,268-line `docs/specs/application.md` where dozens of dated `[#nnn]` amendments overrode earlier passages in place. At the same time, the owner confirmed that all existing V1 server data was test data, that Version 1 is archived intact on git branch `version-1.x`, and that Version 2 introduces structural changes across the data model (knowledge graphs, cycles, unbounded named relations, cross-tree routing), layout (scrollable Bubbles, Starting Page, Graph Canvas), Labs/multi-lab collaboration, and the visual design system.

Stacking Version 2 footnotes onto an 8,268-line V1 specification — or maintaining nine legacy format converters (`elsa-tree/4..9` -> `elsa-graph/1`) for test data nobody needs migrated — would create chronic spec contradictions and unnecessary migration complexity for every Wave 1–3 implementer.

## Decision

1. **Archive all 136 V1 ADRs into `docs/adrs/v1-archive/`.** Preserve git rename history (`git mv`), add `docs/adrs/v1-archive/README.md` pointing at branch `version-1.x`, and keep active `docs/adrs/` strictly for Version 2 decisions (`ADR-281-*`, `ADR-282-*`, `ADR-283-*`, and subsequent V2 issues).
2. **Rewrite `docs/CORE_DOCUMENT.md`, `docs/specs/tree-format.md`, and `docs/specs/application.md` from a clean slate.** Every V2 invariant (including retained security, privacy, legal, hosting, and findability invariants from V1) is stated once in its canonical section with zero dated footnote chains or V1 contradictions.
3. **Drop legacy `elsa-tree/4..9` converters in Version 2.** The V2 loader and store accept `elsa-graph/1` exclusively and fail loudly (`V-FORMAT`) on legacy files. Issue #284 removes the obsolete V1 migration converters and authors fresh `elsa-graph/1` seed trees for the EU AI Act Agrifood Legal AI graph plus a published companion tree.
4. **Partition Wave 0 specifications cleanly across parallel architecture issues.**
   - `#281` owns `docs/CORE_DOCUMENT.md`, `docs/specs/tree-format.md`, `docs/specs/application.md`, `docs/adrs/v1-archive/`, and `docs/adrs/ADR-281-*.md`.
   - `#282` owns `docs/specs/labs-and-discovery.md` and `docs/adrs/ADR-282-*.md`.
   - `#283` owns `docs/specs/design-system.md` and `docs/adrs/ADR-283-*.md`.
   Cross-references use narrow explicit seams (`Store.labs`, `RESERVED_TREE_IDS`, `ExternalTargetTree.labs`, `--elsa-*` tokens, `[data-editor-ui]`) so all three Wave 0 PRs merge with zero file conflicts.

## Alternatives rejected

- **Appending V2 sections (`44..55`) onto the V1 `application.md` and `tree-format.md`.** Rejected because V2 supersedes foundational V1 assumptions (the 5-step cap, strict zero-scroll floor, YAML/JSON history, and 150/600-char line budgets). Keeping superseded text inline would cause implementers and agents to read contradictory rules.
- **Deleting V1 ADRs outright instead of archiving.** Rejected because `docs/adrs/v1-archive/` keeps historical design rationale locally searchable while removing V1 decisions from active `docs/adrs/`.
- **Carrying automatic `elsa-tree/4..9` -> `elsa-graph/1` converters on startup.** Rejected because the owner explicitly confirmed all V1 server data was test data and V1 is preserved on `version-1.x`. Keeping five chained startup converters in `src/store/index.ts` and `src/tree/convert.ts` would add maintenance burden and attack surface for zero live data.
- **Combining #281, #282, and #283 into one monolithic architecture PR.** Rejected because partitioning the three orthogonal domains (knowledge graph core, Labs/discovery, UI design system) into non-overlapping files allows parallel Wave 0 execution without merge conflicts.

## Consequences

- Active `docs/adrs/` contains only V2 decisions; V1 history remains inspectable in `docs/adrs/v1-archive/` and on branch `version-1.x`.
- `docs/specs/application.md` Section 16 (`### 16.1` / `### 16.2`) preserves the 20-token crawler table so `tests/findability/robots.test.ts` remains green immediately.
- Existing V1 `tests/migrate-tree.test.ts` asserts byte-equality between `tree-format.md` Section 8 and V1 `trees/ai-act-example/tree.json` (`elsa-tree/9`); that V1 migration test is retired by #284 when V1 converters and seed files are replaced by `elsa-graph/1`.
