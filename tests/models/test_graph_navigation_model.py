"""Executable formal state-machine model for ELSA-Decisiontree V2 graph navigation.

Implements docs/specs/application.md Section 17 & ADR-281-formal-graph-navigation-model,
following `.agents/skills/formal-verification/SKILL.md`:
  1. Replays four real naive-design bugs FIRST and proves the model catches each with
     concrete counterexample traces (`INV-1`, `INV-2`, `INV-3`, `INV-7`).
  2. Exhaustively explores 100% of reachable states of the hardened V2 navigation protocol
     across cycles, diamond convergence, Starting Page bypass, Bubble/Graph view toggling,
     two-step cross-tree confirmation, and concurrent `env_unpublish` / `env_publish` races.
"""

from __future__ import annotations

import unittest
from collections import deque
from dataclasses import dataclass
from typing import Literal

ViewMode = Literal["start", "bubble", "graph"]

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
    view_mode: ViewMode
    trail: tuple[tuple[str, str], ...]
    pending_confirm: tuple[str, str] | None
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


def resolve_go_back(state: NavState) -> NavState | None:
    """Scan trail newest-to-oldest, skipping unpublished trees; return to StartPage at root if enabled."""
    for idx in range(len(state.trail) - 1, -1, -1):
        t_id, n_id = state.trail[idx]
        if t_id in state.published_trees and n_id in TREES[t_id].nodes:
            return NavState(
                current_tree=t_id,
                current_node=n_id,
                view_mode="bubble",
                trail=state.trail[:idx],
                pending_confirm=None,
                published_trees=state.published_trees,
            )
    tree = TREES[state.current_tree]
    if (
        state.current_tree in state.published_trees
        and state.current_node == tree.root
        and tree.has_start_page
        and state.view_mode != "start"
    ):
        return NavState(
            current_tree=state.current_tree,
            current_node=START_SENTINEL,
            view_mode="start",
            trail=(),
            pending_confirm=None,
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
    require_confirm: bool = True,
    recheck_on_confirm: bool = True,
    max_trail: int = MAX_TRAIL,
    max_states: int = 200_000,
) -> tuple[int, tuple[str, NavState, list[str]] | None, set[NavState], set[str]]:
    """Exhaustive BFS across all nondeterministic user and publication interleavings.

    Returns `(visited_count, violation_or_None, seen_states, observed_events)`.
    """
    init = NavState(
        current_tree="A",
        current_node=START_SENTINEL,
        view_mode="start",
        trail=(),
        pending_confirm=None,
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

        # 1. Enter from Starting Page -> root in Bubble View
        if st.view_mode == "start" and st.pending_confirm is None:
            tree = TREES[st.current_tree]
            if st.current_tree in st.published_trees:
                nxt = NavState(
                    current_tree=st.current_tree,
                    current_node=tree.root,
                    view_mode="bubble",
                    trail=(),
                    pending_confirm=None,
                    published_trees=st.published_trees,
                )
                transitions.append(("enter_from_start_page", nxt, "nav"))

        # 2. Direct open of a published Node URL (always bypasses Starting Page)
        if st.pending_confirm is None:
            for t_id, t_spec in TREES.items():
                if t_id not in st.published_trees:
                    continue
                for n_id in t_spec.nodes:
                    if t_id == st.current_tree and n_id == st.current_node and st.view_mode == "bubble" and st.trail == ():
                        continue
                    nxt = NavState(
                        current_tree=t_id,
                        current_node=n_id,
                        view_mode="bubble",
                        trail=(),
                        pending_confirm=None,
                        published_trees=st.published_trees,
                    )
                    transitions.append((f"direct_open_node({t_id}:{n_id})", nxt, "direct"))

        # 3. Toggle Bubble <-> Graph view
        if st.view_mode in ("bubble", "graph") and st.pending_confirm is None:
            toggled: ViewMode = "graph" if st.view_mode == "bubble" else "bubble"
            nxt = NavState(
                current_tree=st.current_tree,
                current_node=st.current_node,
                view_mode=toggled,
                trail=st.trail,
                pending_confirm=None,
                published_trees=st.published_trees,
            )
            transitions.append((f"toggle_view({st.view_mode}->{toggled})", nxt, "view"))

        # 4 & 5. Click local or external relation (in either Bubble or Graph view)
        if st.view_mode in ("bubble", "graph") and st.pending_confirm is None:
            node_spec = TREES[st.current_tree].nodes[st.current_node]
            for local_target in node_spec.local:
                if st.current_tree not in st.published_trees:
                    continue
                new_trail = push_trail(st.trail, (st.current_tree, st.current_node), bounded=bounded_trail, max_trail=max_trail)
                nxt = NavState(
                    current_tree=st.current_tree,
                    current_node=local_target,
                    view_mode="bubble",
                    trail=new_trail,
                    pending_confirm=None,
                    published_trees=st.published_trees,
                )
                transitions.append((f"click_local_relation({st.current_tree}:{local_target})", nxt, "nav"))

            for ext_tree, ext_node in node_spec.external:
                if ext_tree not in st.published_trees or ext_node not in TREES[ext_tree].nodes:
                    # Unavailable portal is disabled -> safe no-op
                    observed_events.add(f"blocked_unavailable({ext_tree}:{ext_node})")
                    continue
                if require_confirm:
                    nxt = NavState(
                        current_tree=st.current_tree,
                        current_node=st.current_node,
                        view_mode=st.view_mode,
                        trail=st.trail,
                        pending_confirm=(ext_tree, ext_node),
                        published_trees=st.published_trees,
                    )
                    transitions.append((f"click_external_relation({ext_tree}:{ext_node})", nxt, "click_ext"))
                else:
                    new_trail = push_trail(st.trail, (st.current_tree, st.current_node), bounded=bounded_trail, max_trail=max_trail)
                    nxt = NavState(
                        current_tree=ext_tree,
                        current_node=ext_node,
                        view_mode="bubble",
                        trail=new_trail,
                        pending_confirm=None,
                        published_trees=st.published_trees,
                    )
                    transitions.append((f"click_external_relation({ext_tree}:{ext_node})", nxt, "click_ext"))

        # 6 & 7. Confirm or cancel pending cross-tree modal
        if st.pending_confirm is not None:
            ext_tree, ext_node = st.pending_confirm
            still_live = ext_tree in st.published_trees and ext_node in TREES[ext_tree].nodes
            if still_live or not recheck_on_confirm:
                new_trail = push_trail(st.trail, (st.current_tree, st.current_node), bounded=bounded_trail, max_trail=max_trail)
                nxt = NavState(
                    current_tree=ext_tree,
                    current_node=ext_node,
                    view_mode="bubble",
                    trail=new_trail,
                    pending_confirm=None,
                    published_trees=st.published_trees,
                )
                transitions.append((f"confirm_cross_tree({ext_tree}:{ext_node})", nxt, "confirm"))
            else:
                observed_events.add(f"toctou_aborted({ext_tree}:{ext_node})")
                nxt = NavState(
                    current_tree=st.current_tree,
                    current_node=st.current_node,
                    view_mode=st.view_mode,
                    trail=st.trail,
                    pending_confirm=None,
                    published_trees=st.published_trees,
                )
                transitions.append((f"confirm_cross_tree_aborted({ext_tree}:{ext_node})", nxt, "abort_confirm"))

            cancelled = NavState(
                current_tree=st.current_tree,
                current_node=st.current_node,
                view_mode=st.view_mode,
                trail=st.trail,
                pending_confirm=None,
                published_trees=st.published_trees,
            )
            transitions.append(("cancel_cross_tree", cancelled, "cancel"))

        # 8. Back navigation (skips unpublished ancestors cleanly, or returns to StartPage at root)
        if st.pending_confirm is None:
            back = resolve_go_back(st)
            if back is not None:
                if st.trail and st.trail[-1][0] not in st.published_trees:
                    observed_events.add(f"go_back_skipped_unpublished({st.trail[-1][0]})")
                transitions.append((f"go_back({back.current_tree}:{back.current_node})", back, "back"))

        # 9. Environment publish/unpublish events for any Tree A, B, or C
        for env_tree in ("A", "B", "C"):
            if env_tree in st.published_trees:
                nxt = NavState(
                    current_tree=st.current_tree,
                    current_node=st.current_node,
                    view_mode=st.view_mode,
                    trail=st.trail,
                    pending_confirm=st.pending_confirm,
                    published_trees=st.published_trees - {env_tree},
                )
                transitions.append((f"env_unpublish({env_tree})", nxt, "env"))
            else:
                nxt = NavState(
                    current_tree=st.current_tree,
                    current_node=st.current_node,
                    view_mode=st.view_mode,
                    trail=st.trail,
                    pending_confirm=st.pending_confirm,
                    published_trees=st.published_trees | {env_tree},
                )
                transitions.append((f"env_publish({env_tree})", nxt, "env"))

        # Verify all transition invariants before enqueuing
        for action, nxt, kind in transitions:
            next_trace = trace + [action]

            # INV-1: Bounded Trail
            if len(nxt.trail) > max_trail:
                return len(seen), ("INV-1:UNBOUNDED_TRAIL", nxt, next_trace), seen, observed_events

            # INV-2: No unconfirmed cross-tree jump
            if kind == "click_ext" and nxt.current_tree != st.current_tree:
                return len(seen), ("INV-2:UNCONFIRMED_CROSS_TREE_JUMP", nxt, next_trace), seen, observed_events

            # INV-3: No navigation transition ever lands on an unpublished Tree
            if kind in ("nav", "direct", "confirm", "back"):
                if nxt.current_tree not in nxt.published_trees:
                    return (
                        len(seen),
                        (f"INV-3:LANDED_ON_UNPUBLISHED({nxt.current_tree}:{nxt.current_node})", nxt, next_trace),
                        seen,
                        observed_events,
                    )

            # INV-4: Direct Node URL always bypasses StartPage into Bubble View with empty trail
            if kind == "direct":
                if nxt.view_mode != "bubble" or nxt.current_node == START_SENTINEL or nxt.trail != ():
                    return len(seen), ("INV-4:DIRECT_NODE_FAILED_BYPASS", nxt, next_trace), seen, observed_events

            # INV-5: Cancel preserves exact position, view mode, and trail
            if kind == "cancel":
                if (
                    nxt.current_tree != st.current_tree
                    or nxt.current_node != st.current_node
                    or nxt.view_mode != st.view_mode
                    or nxt.trail != st.trail
                    or nxt.pending_confirm is not None
                ):
                    return len(seen), ("INV-5:CANCEL_MUTATED_STATE", nxt, next_trace), seen, observed_events

            # INV-6: Round-trip Back fidelity immediately after confirmed cross-tree jump
            if kind == "confirm" and st.current_tree in nxt.published_trees:
                returned = resolve_go_back(nxt)
                if returned is None or (returned.current_tree, returned.current_node) != (st.current_tree, st.current_node):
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

    def test_bug_replay_unpublish_toctou_race(self) -> None:
        """Prove-it-fails-first: skipping live re-check on confirm violates INV-3 under concurrent unpublish."""
        _, violation, _, _ = explore_navigation(recheck_on_confirm=False)
        self.assertIsNotNone(violation, "Expected TOCTOU unpublish race to trigger an INV-3 counterexample!")
        code, bad_state, trace = violation
        self.assertTrue(code.startswith("INV-3:LANDED_ON_UNPUBLISHED"), f"Unexpected violation: {code}")
        self.assertNotIn(bad_state.current_tree, bad_state.published_trees)
        self.assertTrue(any(step.startswith("env_unpublish(") for step in trace))
        self.assertTrue(trace[-1].startswith("confirm_cross_tree("))

    def test_bug_replay_unconfirmed_cross_tree_jump(self) -> None:
        """Prove-it-fails-first: direct jump on external click without pending_confirm violates INV-2."""
        _, violation, _, _ = explore_navigation(require_confirm=False)
        self.assertIsNotNone(violation, "Expected unconfirmed external click to trigger an INV-2 counterexample!")
        code, _, trace = violation
        self.assertEqual(code, "INV-2:UNCONFIRMED_CROSS_TREE_JUMP")
        self.assertTrue(trace[-1].startswith("click_external_relation("))

    def test_bug_replay_naive_reachability_loops_on_cycle(self) -> None:
        """Prove-it-fails-first: reachability without a visited set fails to terminate on cyclic Tree A (INV-7)."""
        _, steps, terminated = compute_reachable_bfs("A", cycle_safe=False, step_cap=25)
        self.assertFalse(terminated, "Expected naive reachability to loop on cyclic graph A!")
        self.assertGreater(steps, len(TREES["A"].nodes))

    def test_v2_navigation_protocol_exhaustive_bfs(self) -> None:
        """Exhaustively prove INV-1..INV-7 across 100% of reachable states of the hardened V2 protocol."""
        # INV-7: Cycle-safe BFS reachability terminates in <= |V| steps on cyclic Tree A
        visited_nodes, steps, terminated = compute_reachable_bfs("A", cycle_safe=True)
        self.assertTrue(terminated)
        self.assertLessEqual(steps, len(TREES["A"].nodes))
        self.assertEqual(visited_nodes, {"a1", "a2", "a3"})

        visited, violation, states, events = explore_navigation(
            bounded_trail=True,
            require_confirm=True,
            recheck_on_confirm=True,
        )
        self.assertIsNone(violation, f"V2 protocol violated invariant: {violation}")
        self.assertGreater(visited, 500)

        # Liveness 1: Direct open of A:a2 bypasses StartPage into Bubble View
        self.assertTrue(
            any(s.current_tree == "A" and s.current_node == "a2" and s.view_mode == "bubble" and s.trail == () for s in states)
        )
        # Liveness 2: Trail reaches full MAX_TRAIL under cycle without violating INV-1
        self.assertTrue(any(len(s.trail) == MAX_TRAIL for s in states))
        # Liveness 3: Cross-tree round trip A -> B -> A reached
        self.assertTrue(
            any(
                s.current_tree == "A"
                and s.current_node == "a1"
                and any(t == "B" for t, _ in s.trail)
                for s in states
            )
        )
        # Liveness 4: TOCTOU race (unpublish while popup open) was exercised and safely aborted
        self.assertTrue(
            any(ev.startswith("toctou_aborted(") for ev in events),
            "Expected exhaustive BFS to exercise TOCTOU abort when target unpublishes mid-dialog.",
        )
        # Liveness 5: Back-navigation skipping an unpublished intermediate tree was exercised
        self.assertTrue(
            any(ev.startswith("go_back_skipped_unpublished(") for ev in events),
            "Expected exhaustive BFS to exercise go_back skipping an unpublished intermediate tree.",
        )


if __name__ == "__main__":
    unittest.main()
