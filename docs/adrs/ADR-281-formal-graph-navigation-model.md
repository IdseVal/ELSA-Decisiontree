# ADR-281-formal-graph-navigation-model: strict discriminated unions and executable formal state-machine verification for cyclic seamless cross-tree navigation on the Unified Spatial Canvas

- Status: ACCEPTED (frozen — updated for V2.1 by issue #306) — 2027-01-01
- Issue: #306 — V2.1 Architecture: Overwrite conflicting ADRs for Unified Spatial Canvas, bigger Node interior, seamless theme-coloured cross-tree links, and consistent Header *(updates V2 `INV-2` and camera-state model from #281)*
- Specs: `docs/specs/application.md` Sections 5.1, 9, 10, 17, 18
- Built by: #284 (initial V2 discriminated unions & model), #309 (update `src/tree/types.ts` discriminated unions and update `tests/models/test_graph_navigation_model.py` for V2.1 seamless cross-tree routing & unified camera states)

## Context

ELSA-Decisiontree V2.1 combines three concurrency- and topology-sensitive behaviours that produce interleavings conventional example-based tests easily miss:
1. **Cyclic knowledge graphs** (`A -> B -> A` and multi-parent convergence) where naive reachability loops forever and naive Trails grow without bound.
2. **Seamless cross-tree routing without a confirmation popup** (`ADR-281-cross-tree-routing-and-popup.md`) across the **Unified Spatial Canvas** (`camera_state: "start" | "focused" | "overview"`), where clicking a live external relation jumps immediately into the target Tree while recording the originating `<tree-id>:<node-id>` on `?trail=`.
3. **Concurrent independent Tree lifecycles** where another creator can unpublish or delete an external Tree *at any moment* — before page render, between page render and click (stale-render TOCTOU race), or after the reader crossed into another Tree and clicks Back.

In V2 (`#281`), `INV-2` required a two-step confirmation modal (`pending_confirm` + `confirm_cross_tree`), and `view_mode` tracked the two-screen `"bubble" | "graph"` toggle. In V2.1 (`#306`), `<CrossTreeConfirmDialog />` and the top-bar Bubble/Graph toggle are both retired. Without updating the formal model contract, the formal specification would directly contradict V2.1 runtime behaviour.

## Decision

1. **Encode navigation targets, cross-tree availability + theme previews, and Node kinds as strict TypeScript discriminated unions (`src/tree/types.ts`).**
   - Branded `TreeId`, `NodeId`, `LanguageTag` prevent accidentally passing a `TreeId` where a `NodeId` is expected.
   - `RelationTarget = { kind: 'local'; nodeId } | { kind: 'external'; treeId; nodeId; ref }` forces every consumer (Spatial Canvas, Findability, Editor) to handle external targets explicitly via exhaustive switching.
   - `CrossTreeResolution` and `GraphTopologyExternalTarget` discriminate strictly on `status: 'available' | 'unavailable'`: available targets always carry `themeColours: ExternalThemePreview`, `treeTitle`, `nodeTitle`, `languages`, and `defaultLanguage`; unavailable targets carry only `{ treeId, nodeId, reason: 'tree-not-found' | 'node-not-found' }` (identical for hidden and nonexistent Trees — zero existence oracle).

2. **Freeze the V2.1 executable Python formal state-machine contract at `tests/models/test_graph_navigation_model.py` (updated by #309, auto-run by deterministic CI).**
   - Uses Python 3 stdlib `unittest` + exhaustive BFS (`collections.deque`, frozen `NavState` dataclass) — zero external toolchain beyond Python 3, matching `.github/workflows/agent-pipeline.yml`.
   - **V2.1 Abstract State:**
     `NavState(current_tree, current_node, camera_state, trail, published_trees)`
     - `camera_state: Literal["start", "focused", "overview"]` models the Starting Page (`"start"`), focused zoomed-in Node (`"focused"`), and zoomed-out Unified Spatial Canvas (`"overview"`). No `pending_confirm` field exists because V2.1 retires the confirmation popup.
     - `trail: tuple[tuple[str, str], ...]` bounded by `MAX_TRAIL` (`4` in exhaustive BFS to force FIFO eviction coverage in tractable state space; `50` in production `src/url.ts`).
     - `published_trees: frozenset[str]` concurrently mutated by `env_unpublish` / `env_publish` across Trees `A`, `B`, `C`.
   - **V2.1 Nondeterministic Actions:**
     1. `enter_from_start_page`: `"start"` -> `(current_tree, root)` in `"focused"` (when `current_tree in published_trees`).
     2. `direct_open_node(tree, node)`: direct URL jump into `"focused"` on `(tree, node)` with `trail = ()` (bypasses Starting Page iff `tree in published_trees`).
     3. `zoom_out_to_overview`: `"focused"` -> `"overview"` (preserving `current_tree`, `current_node`, `trail`).
     4. `click_canvas_node(target_node)`: from `"overview"` selects any local node in `current_tree` -> `"focused"` on `target_node` (when `current_tree in published_trees`).
     5. `click_local_relation(target_node)`: from `"focused"` or `"overview"`, pushes `(current_tree, current_node)` with FIFO eviction at `MAX_TRAIL` and transitions to `"focused"` on `(current_tree, target_node)`.
     6. `click_external_relation(target_tree, target_node)`: models the rendered external link (including links rendered *before* a concurrent `env_unpublish` occurred!). Executes live availability re-check (`target_tree in published_trees and target_node in TREES[target_tree].nodes`):
        - If **live**: transitions **seamlessly in one step** to `(target_tree, target_node)` in `"focused"` and pushes `(current_tree, current_node)` onto `trail` (FIFO eviction).
        - If **unavailable** (including stale-render TOCTOU unpublish): aborts safely in place as a no-op without mutating `(current_tree, current_node, camera_state, trail)`.
     7. `go_back`: scans `trail` newest-to-oldest, skips any unpublished ancestor Tree, and transitions to `"focused"` on the nearest live ancestor (or `"start"` if at `root` with `has_start_page` and no live ancestors).
     8. `env_unpublish(tree)` / `env_publish(tree)`: concurrent publication flips on `A`, `B`, `C`.

3. **Freeze V2.1 Safety & Liveness Invariants (`INV-1`..`INV-7`, `application.md` Section 17.3).**
   - **`INV-1` (Bounded Trail under Cycles):** `len(state.trail) <= MAX_TRAIL` always holds, even across unbounded cycles `a1 -> a2 -> a1 -> ...`.
   - **`INV-2` (Seamless Live-Verified Cross-Tree Jump):** Clicking an **available** external cross-tree target jumps **directly** (`current_tree == target_tree`, `current_node == target_node`, `camera_state == "focused"`) with **no confirmation popup** while recording `(prev_tree, prev_node)` onto `trail` and enforcing live availability re-check (`target_tree in published_trees`); clicking a stale/unpublished external target MUST NOT mutate `current_tree` or `current_node`.
   - **`INV-3` (No Navigation to Unpublished Target):** No navigation transition (`enter_from_start_page`, `direct_open_node`, `click_canvas_node`, `click_local_relation`, `click_external_relation`, `go_back`) ever lands on `(tree, node)` where `tree not in published_trees`.
   - **`INV-4` (Direct Node URL Bypasses Start Page into Focused Node):** `direct_open_node(A, a2)` always lands in `camera_state == "focused"`, `current_node == "a2"`, `trail == ()`.
   - **`INV-5` (Unavailable External Click Preserves Exact State):** A blocked or TOCTOU-aborted `click_external_relation` leaves `(current_tree, current_node, camera_state, trail)` bit-for-bit unchanged.
   - **`INV-6` (Round-Trip Cross-Tree Back Fidelity):** When the originating Tree remains published and `trail` has not evicted, a seamless `click_external_relation` followed immediately by `go_back` returns to the exact originating `(tree, node)` in `camera_state == "focused"`.
   - **`INV-7` (Cycle Reachability Termination):** Cycle-safe BFS reachability (`V-REACH`) over cyclic Tree `A` terminates in `<= |V|` steps without revisiting nodes.

4. **Require mandatory prove-it-fails-first bug-replay tests (`.agents/skills/formal-verification/SKILL.md`).**
   #309 MUST include prove-it-fails-first bug-replay tests in `tests/models/test_graph_navigation_model.py` proving the V2.1 model catches and emits concrete counterexample traces for:
   - Unbounded cycle Trail growth (violates `INV-1`),
   - Stale seamless cross-tree jump skipping the live availability re-check under concurrent `env_unpublish` (violates `INV-2` / `INV-3`),
   - Blind `go_back` popping an unpublished intermediate ancestor instead of skipping it (violates `INV-3`),
   - Naive reachability without a visited set looping on cyclic Tree `A` (violates `INV-7`),
   before proving the hardened V2.1 transition rules pass exhaustive BFS cleanly across 100% of reachable states (with liveness witnesses for seamless cross-tree round-trip `A -> B -> A`, zoom-out/click-to-focus cycle, TOCTOU stale-click abort, and `go_back` skipping an unpublished ancestor).

## Alternatives rejected

- **Deleting the formal graph navigation model once `<CrossTreeConfirmDialog />` is removed.** Rejected because removing the popup does NOT remove concurrency or topology hazards: unbounded cycles, stale-render TOCTOU unpublish races on direct clicks, and unpublished intermediate Trail ancestors remain real distributed-lifecycle failure modes that only exhaustive state-space exploration proves safe.
- **Keeping `pending_confirm` in the formal model as a "legacy" branch alongside seamless routing.** Rejected because a formal model that does not match the production state machine gives false confidence; updating `NavState` and `INV-2` directly keeps the model faithful to V2.1.
- **Adding a heavy TLA+/Quint binary dependency in CI.** Rejected for the same reason as V2: Python 3 stdlib exhaustive BFS runs in `< 1s` deterministically in `.github/workflows/agent-pipeline.yml` with zero extra runtime dependencies.

## Consequences

- **#309** updates `src/tree/types.ts` and `tests/models/test_graph_navigation_model.py` to implement this exact V2.1 state machine, prove-it-fails-first replays, and exhaustive BFS verification, pasting the bug-replay counterexample traces into its PR body (`mistake-caught-proof`).
- Every subsequent V2.1 PR automatically re-runs the updated formal model in deterministic GitHub Actions CI.
