# ADR-281-formal-graph-navigation-model: strict discriminated unions and executable formal state-machine verification for cyclic cross-tree navigation

- Status: ACCEPTED (frozen) — 2026-12-29
- Issue: #281 — V2 Architecture: Clean-slate V2 ADRs, knowledge graph format (`elsa-graph/1`), cross-tree popup routing, start page, scroll limits, and Fourier bubble
- Specs: `docs/specs/application.md` Sections 5.1, 10, 17, 18
- Built by: #284 (`src/tree/types.ts` discriminated unions + `tests/models/test_graph_navigation_model.py`)

## Context

Version 2 combines three features that produce subtle, hard-to-test interleavings:
1. **Cyclic knowledge graphs** (`A -> B -> A` and multi-parent convergence) where naive reachability loops forever and naive Trails grow without bound.
2. **Two-step cross-tree confirmation** (`click_external_relation` -> `pending_confirm` modal -> `confirm_cross_tree` / `cancel_cross_tree`) across Bubble View and Graph Canvas View.
3. **Concurrent independent Tree lifecycles** where another creator can unpublish or delete an external Tree *at any moment* — before click, while the confirmation popup is open (TOCTOU race), or after the reader crossed into another Tree and clicks Back.

Conventional example-based unit tests check only the handful of paths the author thought of. Applying the repository's Prevention Hierarchy (`types` + `formal-verification`), we freeze both strict TypeScript discriminated unions and an executable formal state-machine model that proves safety invariants across 100% of reachable interleavings in CI.

## Decision

1. **Encode navigation targets, cross-tree availability, and Node kinds as strict TypeScript discriminated unions (`src/tree/types.ts`).**
   - Branded `TreeId`, `NodeId`, `LanguageTag` prevent accidentally passing a `TreeId` where a `NodeId` is expected.
   - `RelationTarget = { kind: 'local'; nodeId } | { kind: 'external'; treeId; nodeId; ref }` forces every consumer (Bubble View, Graph Canvas, Findability, Editor) to handle external targets explicitly via exhaustive switching.
   - `CrossTreeResolution = { status: 'available'; ... } | { status: 'unavailable'; treeId; nodeId; reason: 'tree-not-found' | 'node-not-found' }` makes unhandled missing-target crashes and hidden-Tree existence oracles unrepresentable.
2. **Freeze an executable Python formal state-machine model at `tests/models/test_graph_navigation_model.py` (implemented by #284, auto-run by deterministic CI).**
   - Uses Python 3 stdlib `unittest` + exhaustive BFS (`collections.deque`, frozen `NavState` dataclass) — zero external toolchain beyond Python 3, matching the pattern established by `tests/models/test_dispatcher_failover_model.py` and `.github/workflows/agent-pipeline.yml`.
   - Models `NavState(current_tree, current_node, view_mode, trail, pending_confirm, published_trees)` over a multi-tree fixture with cycles, diamond convergence, Starting Page, and concurrent `env_unpublish`/`env_publish` events.
   - Exhaustively checks 7 invariants (`INV-1`..`INV-7`, `application.md` Section 17.3): bounded Trail under cycles, no unconfirmed cross-tree jump, no landing on an unpublished Tree/Node (even under TOCTOU unpublish while popup is open), direct Node URLs bypassing Starting Page, Cancel state preservation, round-trip Back fidelity, and cycle-safe reachability termination.
3. **Require mandatory prove-it-fails-first bug-replay tests.**
   - Following `.agents/skills/formal-verification/SKILL.md`, #284 MUST include bug-replay tests proving the model catches and produces concrete counterexample traces for:
     - Unbounded cycle Trail growth (violates `INV-1`),
     - Unpublish TOCTOU race during open confirmation popup (violates `INV-3`),
     - Direct unconfirmed cross-tree jump (violates `INV-2`),
   - before proving the hardened V2 transition rules pass exhaustive BFS cleanly across all reachable states.

## Alternatives rejected

- **Relying only on unit tests and Playwright E2E tests for cross-tree and cycle safety.** Rejected because E2E tests cover 2–3 scripted paths and easily miss concurrent unpublish races (such as an external Tree disappearing between opening `<CrossTreeConfirmDialog />` and clicking Continue, or disappearing while sitting in the middle of a 3-tree Trail).
- **Writing the model in TLA+ / Quint requiring a Java/Node extra binary install in CI.** Rejected because `.github/workflows/agent-pipeline.yml` already runs `python3 -m unittest discover -s tests/models -p "test_*.py" -v` with zero extra runtime dependencies; a Python stdlib exhaustive BFS explorer runs deterministically in milliseconds on every PR.
- **Checking only single-tree cycles without modelling concurrent `env_unpublish` / `env_publish`.** Rejected because the hardest real-world failure mode of cross-tree routing is independent publication state changes across creators' Trees.

## Consequences

- #284 implements the strict discriminated unions in `src/tree/types.ts` and the full formal verification model + bug-replay proofs in `tests/models/test_graph_navigation_model.py`, pasting the bug-replay counterexample traces into its PR body (`mistake-caught-proof`).
- Every subsequent V2 PR automatically re-runs the formal graph navigation model in deterministic GitHub Actions CI.
