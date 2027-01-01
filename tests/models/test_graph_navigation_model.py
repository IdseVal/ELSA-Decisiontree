"""Executable formal state-machine model for ELSA-Decisiontree V2.1 graph navigation.

Implements docs/specs/application.md Section 17 & ADR-281-formal-graph-navigation-model,
following `.agents/skills/formal-verification/SKILL.md`:
  1. Replays four real naive-design bugs FIRST and proves the model catches each with
     concrete counterexample traces (`INV-1`, `INV-2`/`INV-3`, `INV-3`, `INV-7`).
  2. Exhaustively explores 100% of reachable states of the hardened V2.1 navigation protocol
     across cycles, diamond convergence, Starting Page bypass, unified Spatial Canvas
     camera transitions (`start` / `focused` / `overview`), seamless single-click
     live-verified cross-tree jumps (no confirmation popup), and concurrent
     `env_unpublish` / `env_publish` races.
"""

from __future__ import annotations

import unittest
from collections import deque
from dataclasses import dataclass
from typing import Literal

CameraState = Literal["start", "focused", "overview"]

START_SENTINEL = "__start__"
MAX_TRAIL = 4


@dataclass(frozen=True)
class NodeSpec:
    local: tuple[str, ...] = ()
    external: tuple[tuple[str, str], ...] = ()


@dataclass(frozen=True)
class TreeSpec:
    root: str
    has_start_page: bool
    nodes: dict[str, NodeSpec]


TREES: dict[str, TreeSpec] = {
    "A": TreeSpec(
        root="a1",
        has_start_page=True,
        nodes={
            "a1": NodeSpec(local=("a2", "a3"), external=(("C", "c1"),)),
            "a2": NodeSpec(local=("a1", "a3"), external=(("B", "b1"),)),
            "a3": NodeSpec(),
        },
    ),
    "B": TreeSpec(
        root="b1",
        has_start_page=False,
        nodes={
            "b1": NodeSpec(local=("b2",)),
            "b2": NodeSpec(external=(("A", "a1"),)),
        },
    ),
    "C": TreeSpec(
        root="c1",
        has_start_page=False,
        nodes={
            "c1": NodeSpec(),
        },
    ),
}


@dataclass(frozen=True)
class NavState:
    current_tree: str
    current_node: str
    camera_state: CameraState
    trail: tuple[tuple[str, str], ...]
    published_trees: frozenset[str]


def push_trail(
    trail: tuple[tuple[str, str], ...],
    entry: tuple[str, str],
    *,
    bounded: bool,
    max_trail: int = MAX_TRAIL,
) -> tuple[tuple[str, str], ...]:
    nxt = trail + (entry,)
    if bounded and len(nxt) > max_trail:
        return nxt[-max_trail:]
    return nxt


def resolve_go_back(state: NavState, *, skip_unpublished: bool = True) -> NavState | None:
    """Scan trail newest-to-oldest, skipping unpublished trees when hardened; return to StartPage at root if enabled."""
    if not skip_unpublished and state.trail:
        t_id, n_id = state.trail[-1]
        return NavState(
            current_tree=t_id,
            current_node=n_id,
            camera_state="focused",
            trail=state.trail[:-1],
            published_trees=state.published_trees,
        )

    for idx in range(len(state.trail) - 1, -1, -1):
        t_id, n_id = state.trail[idx]
        if t_id in state.published_trees and n_id in TREES[t_id].nodes:
            return NavState(
                current_tree=t_id,
                current_node=n_id,
                camera_state="focused",
                trail=state.trail[:idx],
                published_trees=state.published_trees,
            )

    tree = TREES[state.current_tree]
    if (
        state.current_tree in state.published_trees
        and state.current_node == tree.root
        and tree.has_start_page
        and state.camera_state != "start"
    ):
        return NavState(
            current_tree=state.current_tree,
            current_node=START_SENTINEL,
            camera_state="start",
            trail=(),
            published_trees=state.published_trees,
        )
    return None


def compute_reachable_bfs(tree_id: str, *, cycle_safe: bool, step_cap: int = 100) -> tuple[set[str], int, bool]:
    """Run reachability traversal from `tree.root`. Returns `(visited, steps, terminated)`."""
    tree = TREES[tree_id]
    queue: deque[str] = deque([tree.root])
    visited: set[str] = {tree.root} if cycle_safe else set()
    steps = 0
    while queue:
        steps += 1
        if steps > step_cap:
            return visited, steps, False
        node_id = queue.popleft()
        visited.add(node_id)
        for target in tree.nodes[node_id].local:
            if not cycle_safe or target not in visited:
                if cycle_safe:
                    visited.add(target)
                queue.append(target)
    return visited, steps, True


def explore_navigation(
    *,
    bounded_trail: bool = True,
    recheck_on_external_click: bool = True,
    skip_unpublished_ancestors: bool = True,
    max_trail: int = MAX_TRAIL,
    max_states: int = 200_000,
) -> tuple[int, tuple[str, NavState, list[str]] | None, set[NavState], set[str]]:
    """Exhaustive BFS across all nondeterministic user and publication interleavings.

    Returns `(visited_count, violation_or_None, seen_states, observed_events)`.
    """
    init = NavState(
        current_tree="A",
        current_node=START_SENTINEL,
        camera_state="start",
        trail=(),
        published_trees=frozenset({"A", "B", "C"}),
    )
    queue: deque[tuple[NavState, list[str]]] = deque([(init, [])])
    seen: set[NavState] = {init}
    observed_events: set[str] = set()

    while queue:
        if len(seen) >= max_states:
            raise RuntimeError(f"State space exceeded {max_states} without finishing")
        st, trace = queue.popleft()

        if len(st.trail) > max_trail:
            return len(seen), ("INV-1:UNBOUNDED_TRAIL", st, trace), seen, observed_events

        transitions: list[tuple[str, NavState, str]] = []

        # 1. Enter from Starting Page -> root in focused Node state
        if st.camera_state == "start":
            tree = TREES[st.current_tree]
            if st.current_tree in st.published_trees:
                nxt = NavState(
                    current_tree=st.current_tree,
                    current_node=tree.root,
                    camera_state="focused",
                    trail=(),
                    published_trees=st.published_trees,
                )
                transitions.append(("enter_from_start_page", nxt, "nav"))

        # 2. Direct open of a published Node URL (always bypasses Starting Page into focused)
        for t_id, t_spec in TREES.items():
            if t_id not in st.published_trees:
                continue
            for n_id in t_spec.nodes:
                if (
                    t_id == st.current_tree
                    and n_id == st.current_node
                    and st.camera_state == "focused"
                    and st.trail == ()
                ):
                    continue
                nxt = NavState(
                    current_tree=t_id,
                    current_node=n_id,
                    camera_state="focused",
                    trail=(),
                    published_trees=st.published_trees,
                )
                transitions.append((f"direct_open_node({t_id}:{n_id})", nxt, "direct"))

        # 3. Zoom out from focused Node to bird's-eye overview
        if st.camera_state == "focused":
            nxt = NavState(
                current_tree=st.current_tree,
                current_node=st.current_node,
                camera_state="overview",
                trail=st.trail,
                published_trees=st.published_trees,
            )
            transitions.append(("zoom_out_to_overview", nxt, "zoom"))

        # 4. Click any local node in overview -> focused on that node
        if st.camera_state == "overview" and st.current_tree in st.published_trees:
            for target_node in TREES[st.current_tree].nodes:
                nxt = NavState(
                    current_tree=st.current_tree,
                    current_node=target_node,
                    camera_state="focused",
                    trail=st.trail,
                    published_trees=st.published_trees,
                )
                observed_events.add(f"canvas_focus({st.current_tree}:{target_node})")
                transitions.append((f"click_canvas_node({st.current_tree}:{target_node})", nxt, "canvas_select"))

        # 5 & 6. Click local or external relation (in either focused or overview)
        if st.camera_state in ("focused", "overview"):
            node_spec = TREES[st.current_tree].nodes[st.current_node]

            for local_target in node_spec.local:
                if st.current_tree not in st.published_trees:
                    continue
                new_trail = push_trail(
                    st.trail,
                    (st.current_tree, st.current_node),
                    bounded=bounded_trail,
                    max_trail=max_trail,
                )
                nxt = NavState(
                    current_tree=st.current_tree,
                    current_node=local_target,
                    camera_state="focused",
                    trail=new_trail,
                    published_trees=st.published_trees,
                )
                transitions.append((f"click_local_relation({st.current_tree}:{local_target})", nxt, "nav"))

            for ext_tree, ext_node in node_spec.external:
                still_live = ext_tree in st.published_trees and ext_node in TREES[ext_tree].nodes
                if still_live or not recheck_on_external_click:
                    new_trail = push_trail(
                        st.trail,
                        (st.current_tree, st.current_node),
                        bounded=bounded_trail,
                        max_trail=max_trail,
                    )
                    nxt = NavState(
                        current_tree=ext_tree,
                        current_node=ext_node,
                        camera_state="focused",
                        trail=new_trail,
                        published_trees=st.published_trees,
                    )
                    observed_events.add(f"seamless_cross_tree({st.current_tree}:{st.current_node}->{ext_tree}:{ext_node})")
                    transitions.append((f"click_external_relation({ext_tree}:{ext_node})", nxt, "ext_jump"))
                else:
                    observed_events.add(f"toctou_aborted({ext_tree}:{ext_node})")
                    transitions.append((f"click_external_relation_aborted({ext_tree}:{ext_node})", st, "ext_abort"))

        # 7. Back navigation (skips unpublished ancestors cleanly when hardened, or returns to StartPage at root)
        back = resolve_go_back(st, skip_unpublished=skip_unpublished_ancestors)
        if back is not None:
            if st.trail and st.trail[-1][0] not in st.published_trees and skip_unpublished_ancestors:
                observed_events.add(f"go_back_skipped_unpublished({st.trail[-1][0]})")
            transitions.append((f"go_back({back.current_tree}:{back.current_node})", back, "back"))

        # 8. Concurrent publish / unpublish events for any Tree A, B, or C
        for env_tree in ("A", "B", "C"):
            if env_tree in st.published_trees:
                nxt = NavState(
                    current_tree=st.current_tree,
                    current_node=st.current_node,
                    camera_state=st.camera_state,
                    trail=st.trail,
                    published_trees=st.published_trees - {env_tree},
                )
                transitions.append((f"env_unpublish({env_tree})", nxt, "env"))
            else:
                nxt = NavState(
                    current_tree=st.current_tree,
                    current_node=st.current_node,
                    camera_state=st.camera_state,
                    trail=st.trail,
                    published_trees=st.published_trees | {env_tree},
                )
                transitions.append((f"env_publish({env_tree})", nxt, "env"))

        # Verify all V2.1 invariants on every transition before enqueuing
        for action, nxt, kind in transitions:
            next_trace = trace + [action]

            # INV-1: Bounded Trail under Cycles
            if len(nxt.trail) > max_trail:
                return len(seen), ("INV-1:UNBOUNDED_TRAIL", nxt, next_trace), seen, observed_events

            # INV-2: Seamless Live-Verified Cross-Tree Jump (no popup, live availability enforced, origin recorded)
            if kind == "ext_jump":
                if nxt.current_tree not in nxt.published_trees:
                    return (
                        len(seen),
                        (f"INV-2/INV-3:STALE_EXTERNAL_JUMP_TO_UNPUBLISHED({nxt.current_tree}:{nxt.current_node})", nxt, next_trace),
                        seen,
                        observed_events,
                    )
                if nxt.camera_state != "focused" or (max_trail > 0 and nxt.trail[-1] != (st.current_tree, st.current_node)):
                    return len(seen), ("INV-2:SEAMLESS_CROSS_TREE_STATE_MISMATCH", nxt, next_trace), seen, observed_events

            # INV-3: No Navigation to Unpublished Target
            if kind in ("nav", "direct", "canvas_select", "ext_jump", "back"):
                if nxt.current_tree not in nxt.published_trees:
                    return (
                        len(seen),
                        (f"INV-3:LANDED_ON_UNPUBLISHED({nxt.current_tree}:{nxt.current_node})", nxt, next_trace),
                        seen,
                        observed_events,
                    )

            # INV-4: Direct Node URL Bypasses Start Page into Focused Node with empty trail
            if kind == "direct":
                if nxt.camera_state != "focused" or nxt.current_node == START_SENTINEL or nxt.trail != ():
                    return len(seen), ("INV-4:DIRECT_NODE_FAILED_BYPASS", nxt, next_trace), seen, observed_events

            # INV-5: Unavailable / TOCTOU-aborted External Click Preserves Exact State
            if kind == "ext_abort":
                if (nxt.current_tree, nxt.current_node, nxt.camera_state, nxt.trail) != (
                    st.current_tree,
                    st.current_node,
                    st.camera_state,
                    st.trail,
                ):
                    return len(seen), ("INV-5:UNAVAILABLE_CLICK_MUTATED_STATE", nxt, next_trace), seen, observed_events

            # INV-6: Round-Trip Cross-Tree Back Fidelity immediately after seamless external jump
            if kind == "ext_jump" and st.current_tree in nxt.published_trees:
                returned = resolve_go_back(nxt, skip_unpublished=True)
                if (
                    returned is None
                    or returned.camera_state != "focused"
                    or (returned.current_tree, returned.current_node) != (st.current_tree, st.current_node)
                ):
                    return len(seen), ("INV-6:ROUND_TRIP_BACK_MISMATCH", nxt, next_trace), seen, observed_events

            if nxt not in seen:
                seen.add(nxt)
                queue.append((nxt, next_trace))

    return len(seen), None, seen, observed_events


class TestGraphNavigationFormalModel(unittest.TestCase):
    def test_bug_replay_unbounded_cycle_trail(self) -> None:
        """Prove-it-fails-first: naive traversal without Trail eviction violates INV-1 on cycle a1 <-> a2."""
        _, violation, _, _ = explore_navigation(bounded_trail=False)
        self.assertIsNotNone(violation, "Expected naive unbounded trail to trigger an INV-1 counterexample!")
        code, bad_state, trace = violation
        self.assertEqual(code, "INV-1:UNBOUNDED_TRAIL")
        self.assertGreater(len(bad_state.trail), MAX_TRAIL)
        self.assertGreaterEqual(len(trace), MAX_TRAIL + 1)

    def test_bug_replay_stale_external_jump_without_recheck(self) -> None:
        """Prove-it-fails-first: seamless jump trusting stale render availability violates INV-2/INV-3 under env_unpublish."""
        _, violation, _, _ = explore_navigation(recheck_on_external_click=False)
        self.assertIsNotNone(violation, "Expected stale external jump to trigger an INV-2/INV-3 counterexample!")
        code, bad_state, trace = violation
        self.assertTrue(
            code.startswith("INV-2/INV-3:STALE_EXTERNAL_JUMP_TO_UNPUBLISHED"),
            f"Unexpected violation: {code}",
        )
        self.assertNotIn(bad_state.current_tree, bad_state.published_trees)
        self.assertTrue(any(step.startswith("env_unpublish(") for step in trace))
        self.assertTrue(trace[-1].startswith("click_external_relation("))

    def test_bug_replay_go_back_to_unpublished_ancestor(self) -> None:
        """Prove-it-fails-first: blind go_back popping an unpublished ancestor violates INV-3."""
        _, violation, _, _ = explore_navigation(skip_unpublished_ancestors=False)
        self.assertIsNotNone(violation, "Expected blind go_back to trigger an INV-3 counterexample!")
        code, bad_state, trace = violation
        self.assertTrue(code.startswith("INV-3:LANDED_ON_UNPUBLISHED"), f"Unexpected violation: {code}")
        self.assertNotIn(bad_state.current_tree, bad_state.published_trees)
        self.assertTrue(any(step.startswith("env_unpublish(") for step in trace))
        self.assertTrue(trace[-1].startswith("go_back("))

    def test_bug_replay_naive_reachability_loops_on_cycle(self) -> None:
        """Prove-it-fails-first: reachability without a visited set fails to terminate on cyclic Tree A (INV-7)."""
        _, steps, terminated = compute_reachable_bfs("A", cycle_safe=False, step_cap=25)
        self.assertFalse(terminated, "Expected naive reachability to loop on cyclic graph A!")
        self.assertGreater(steps, len(TREES["A"].nodes))

    def test_v21_seamless_navigation_protocol_exhaustive_bfs(self) -> None:
        """Exhaustively prove INV-1..INV-7 across 100% of reachable states of the hardened V2.1 protocol."""
        # INV-7: Cycle-safe BFS reachability terminates in <= |V| steps on cyclic Tree A
        visited_nodes, steps, terminated = compute_reachable_bfs("A", cycle_safe=True)
        self.assertTrue(terminated)
        self.assertLessEqual(steps, len(TREES["A"].nodes))
        self.assertEqual(visited_nodes, {"a1", "a2", "a3"})

        visited, violation, states, events = explore_navigation(
            bounded_trail=True,
            recheck_on_external_click=True,
            skip_unpublished_ancestors=True,
        )
        self.assertIsNone(violation, f"V2.1 protocol violated invariant: {violation}")
        self.assertGreater(visited, 500)

        # Liveness 1: Direct open of A:a2 bypasses StartPage into focused Node
        self.assertTrue(
            any(
                s.current_tree == "A"
                and s.current_node == "a2"
                and s.camera_state == "focused"
                and s.trail == ()
                for s in states
            )
        )
        # Liveness 2: Trail reaches full MAX_TRAIL under cycle without violating INV-1
        self.assertTrue(any(len(s.trail) == MAX_TRAIL for s in states))
        # Liveness 3: Seamless cross-tree round trip A -> B -> A reached with zero confirmation popup
        self.assertTrue(
            any(
                s.current_tree == "A"
                and s.current_node == "a1"
                and any(t == "B" for t, _ in s.trail)
                for s in states
            )
        )
        # Liveness 4: Unified spatial canvas zoom-out to overview and click-to-focus exercised
        self.assertTrue(any(s.camera_state == "overview" for s in states))
        self.assertTrue(any(ev.startswith("canvas_focus(") for ev in events))
        # Liveness 5: Stale-render TOCTOU unpublish on external click was exercised and safely aborted
        self.assertTrue(
            any(ev.startswith("toctou_aborted(") for ev in events),
            "Expected exhaustive BFS to exercise TOCTOU abort when target unpublishes before external click.",
        )
        # Liveness 6: Back-navigation skipping an unpublished intermediate tree was exercised
        self.assertTrue(
            any(ev.startswith("go_back_skipped_unpublished(") for ev in events),
            "Expected exhaustive BFS to exercise go_back skipping an unpublished intermediate tree.",
        )


if __name__ == "__main__":
    unittest.main()
