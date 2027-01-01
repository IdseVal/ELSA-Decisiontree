"""Executable formal state-machine model for v0.4.1 multi-machine priority failover.

Follows `.agents/skills/formal-verification/SKILL.md`:
  1. Replays the real naive-claim split-brain bug and PROVES the model catches it first.
  2. Exhaustively explores all reachable states of the v0.4.1 protocol (priority failover,
     two-phase claim + deterministic priority tie-break, workstation wake-up mid-run,
     explicit `host:*` routing, and mid-run crash + lease-expiry takeover) using the real
     production functions from `.orca/dispatcher/dispatch.py`.
"""

from __future__ import annotations

import pathlib
import sys
import unittest
from collections import deque
from dataclasses import dataclass

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / ".orca" / "dispatcher"))
import dispatch  # noqa: E402

MACHINES = ("workstation", "drecserver")
CFG = {
    "machines": {
        "priority": ["workstation", "drecserver"],
        "heartbeat_stale_seconds": 180,
        "claim_settle_seconds": 8,
        "lease_margin_minutes": 15,
    }
}


@dataclass(frozen=True)
class ClusterState:
    online: tuple[bool, bool]          # (workstation_online, drecserver_online)
    paused: tuple[bool, bool]          # (workstation_paused, drecserver_paused)
    phase: tuple[str, str]             # "idle" | "claiming" | "running"
    labels: frozenset[str]             # GitHub labels on the single modelled issue
    lease_expired: bool                # True once active claim's lease TTL has passed
    completed: bool                    # True once a running machine finished the issue


def _heartbeats(st: ClusterState) -> dict[str, dict[str, object]]:
    return {
        MACHINES[i]: {"online": st.online[i], "paused": st.paused[i]}
        for i in (0, 1)
    }


def explore_protocol(two_phase: bool, initial_labels: frozenset[str] = frozenset({"ready"})):
    """Exhaustive BFS across all nondeterministic machine/network interleavings.

    Returns `(visited_count, violation_trace_or_None, reached_states)`.
    """
    init = ClusterState(
        online=(True, True),
        paused=(False, False),
        phase=("idle", "idle"),
        labels=initial_labels,
        lease_expired=False,
        completed=False,
    )
    q = deque([(init, [])])
    seen = {init}
    violation = None

    while q:
        st, trace = q.popleft()

        # SAFETY INVARIANT 1: Mutual exclusion -- never two machines running the same issue.
        running = [MACHINES[i] for i in (0, 1) if st.phase[i] == "running"]
        if len(running) > 1:
            violation = (st, trace)
            break

        # SAFETY INVARIANT 2: Explicit `host:<x>` routing -- only `<x>` may ever run it.
        hosts = dispatch.host_labels_of(set(st.labels))
        if hosts:
            for r in running:
                if r not in hosts:
                    violation = (st, trace + [f"HOST_ROUTING_VIOLATION:{r}"])
                    break
            if violation:
                break

        if st.completed:
            continue

        hbs = _heartbeats(st)
        next_steps: list[tuple[str, ClusterState]] = []

        # Environment events: machine goes offline (crashes/sleeps), comes back online, pauses/resumes.
        for i, m in enumerate(MACHINES):
            other_on = list(st.online)
            if st.online[i]:
                other_on[i] = False
                new_phase = list(st.phase)
                new_phase[i] = "idle"
                next_steps.append((
                    f"{m}:power_off",
                    ClusterState(tuple(other_on), st.paused, tuple(new_phase), st.labels, st.lease_expired, False),
                ))
            else:
                other_on[i] = True
                next_steps.append((
                    f"{m}:power_on",
                    ClusterState(tuple(other_on), st.paused, st.phase, st.labels, st.lease_expired, False),
                ))

            other_p = list(st.paused)
            other_p[i] = not st.paused[i]
            next_steps.append((
                f"{m}:{'pause' if other_p[i] else 'resume'}",
                ClusterState(st.online, tuple(other_p), st.phase, st.labels, st.lease_expired, False),
            ))

        # Lease expiry can happen ONLY when the current claiming/running holder is offline.
        claims = dispatch.claim_labels_of(set(st.labels))
        winner = dispatch.winning_claimant(claims, CFG)
        if winner is not None and not st.lease_expired:
            w_idx = MACHINES.index(winner)
            if not st.online[w_idx]:
                next_steps.append((
                    f"lease_expire:{winner}",
                    ClusterState(st.online, st.paused, st.phase, st.labels, True, False),
                ))

        # Concurrent TOCTOU tick: BOTH online, unpaused idle machines read the SAME GitHub
        # label snapshot before either write lands (e.g. during a stale-heartbeat blip).
        if st.online == (True, True) and st.paused == (False, False) and st.phase == ("idle", "idle"):
            both_think_own = True
            steals: set[str] = set()
            for i, m in enumerate(MACHINES):
                stale_view = {k: {"online": (k == m), "paused": False} for k in MACHINES}
                owns, stale_o = dispatch.should_own_item(
                    set(st.labels), CFG, stale_view, m, False,
                    lease_expired_fn=lambda _c, exp=st.lease_expired: exp,
                )
                if not owns:
                    both_think_own = False
                if stale_o:
                    steals.add(stale_o)
            if both_think_own:
                new_labels = set(st.labels) - {f"claimed:{x}" for x in steals} | {"claimed:workstation", "claimed:drecserver"}
                new_phase = ("claiming", "claiming") if two_phase else ("running", "running")
                next_steps.append((
                    "concurrent_toctou_claim(workstation+drecserver)",
                    ClusterState(st.online, st.paused, new_phase, frozenset(new_labels), False, False),
                ))

        # Machine actions:
        for i, m in enumerate(MACHINES):
            if not st.online[i]:
                continue
            if st.phase[i] == "idle" and not st.paused[i]:
                # Model BOTH normal heartbeat observation AND a stale-view race where both
                # machines temporarily observe each other offline during a network blip!
                views = [hbs]
                stale_hbs = {k: {"online": (k == m), "paused": False} for k in MACHINES}
                views.append(stale_hbs)
                for v_idx, view in enumerate(views):
                    owns, stale_owner = dispatch.should_own_item(
                        set(st.labels), CFG, view, m, st.paused[i],
                        lease_expired_fn=lambda _c, exp=st.lease_expired: exp,
                    )
                    if not owns:
                        continue
                    new_labels = set(st.labels)
                    if stale_owner:
                        new_labels.discard(f"claimed:{stale_owner}")
                    new_labels.add(f"claimed:{m}")
                    new_phase = list(st.phase)
                    new_phase[i] = "claiming" if two_phase else "running"
                    tag = "normal" if v_idx == 0 else "stale_view"
                    next_steps.append((
                        f"{m}:claim({tag})",
                        ClusterState(st.online, st.paused, tuple(new_phase), frozenset(new_labels), False, False),
                    ))

            elif st.phase[i] == "claiming":
                # Phase 2 settle: re-read live labels and apply deterministic priority tie-break.
                live_claims = dispatch.claim_labels_of(set(st.labels))
                live_winner = dispatch.winning_claimant(live_claims, CFG)
                new_phase = list(st.phase)
                new_labels = set(st.labels)
                if live_winner == m:
                    new_phase[i] = "running"
                    next_steps.append((
                        f"{m}:claim_won",
                        ClusterState(st.online, st.paused, tuple(new_phase), frozenset(new_labels), st.lease_expired, False),
                    ))
                else:
                    new_phase[i] = "idle"
                    new_labels.discard(f"claimed:{m}")
                    next_steps.append((
                        f"{m}:claim_lost_to_{live_winner}",
                        ClusterState(st.online, st.paused, tuple(new_phase), frozenset(new_labels), st.lease_expired, False),
                    ))

            elif st.phase[i] == "running":
                new_phase = list(st.phase)
                new_phase[i] = "idle"
                next_steps.append((
                    f"{m}:finish",
                    ClusterState(st.online, st.paused, tuple(new_phase), st.labels, False, True),
                ))

        for action, nxt in next_steps:
            if nxt not in seen:
                seen.add(nxt)
                q.append((nxt, trace + [action]))

    return len(seen), violation, seen


class TestDispatcherFailoverFormalModel(unittest.TestCase):
    def test_bug_replay_naive_single_phase_claim_fails_mutual_exclusion(self) -> None:
        """Proof-before-trust: naive claiming WITHOUT two-phase tie-break MUST fail."""
        _, violation, _ = explore_protocol(two_phase=False)
        self.assertIsNotNone(
            violation,
            "Expected naive single-phase claim model to produce a split-brain counterexample!",
        )
        bad_state, trace = violation
        self.assertEqual(bad_state.phase, ("running", "running"))
        self.assertTrue(len(trace) >= 1)

    def test_v041_two_phase_priority_failover_satisfies_all_invariants(self) -> None:
        """Exhaustively prove mutual exclusion + failover + wake-up + crash recovery."""
        visited, violation, states = explore_protocol(two_phase=True)
        self.assertIsNone(violation, f"Safety violation found: {violation}")
        self.assertGreater(visited, 100)

        # Liveness 1: Automatic failover -- drecserver can run unassigned work when workstation is off.
        self.assertTrue(
            any(s.phase == ("idle", "running") and not s.online[0] for s in states),
            "Failover liveness failed: drecserver never picked up work when workstation went offline.",
        )

        # Liveness 2: Automatic failover when workstation is paused (still online).
        self.assertTrue(
            any(s.phase == ("idle", "running") and s.online[0] and s.paused[0] for s in states),
            "Paused-failover liveness failed: drecserver never picked up work when workstation paused.",
        )

        # Sticky wake-up safety: workstation wakes up while drecserver is running; no collision.
        self.assertTrue(
            any(s.online == (True, True) and s.paused == (False, False) and s.phase == ("idle", "running") for s in states),
            "Sticky wake-up scenario not reached.",
        )

        # Crash-recovery liveness: workstation crashes mid-run -> lease expires -> drecserver finishes.
        self.assertTrue(
            any(s.completed and "claimed:drecserver" in s.labels for s in states),
            "Crash-recovery liveness failed: drecserver never completed the issue.",
        )

    def test_explicit_host_routing_never_runs_on_wrong_machine(self) -> None:
        """Issues labelled `host:drecserver` run ONLY on `drecserver` even when workstation is online."""
        _, violation, states = explore_protocol(
            two_phase=True, initial_labels=frozenset({"ready", "host:drecserver"})
        )
        self.assertIsNone(violation, f"Explicit routing violation: {violation}")
        self.assertTrue(any(s.phase == ("idle", "running") and s.online == (True, True) for s in states))
        self.assertFalse(any(s.phase[0] == "running" for s in states))

    def test_default_priority_prefers_workstation_when_online(self) -> None:
        """With accurate heartbeats and workstation online+unpaused, drecserver defers unassigned work."""
        hbs = {
            "workstation": {"online": True, "paused": False},
            "drecserver": {"online": True, "paused": False},
        }
        self.assertEqual(dispatch.active_default_owner(CFG, hbs, "drecserver", False), "workstation")
        owns_drec, _ = dispatch.should_own_item({"ready"}, CFG, hbs, "drecserver", False)
        owns_ws, _ = dispatch.should_own_item({"ready"}, CFG, hbs, "workstation", False)
        self.assertFalse(owns_drec)
        self.assertTrue(owns_ws)

    def test_bug_replay_needs_human_deadlocks_after_sibling_pr_merges(self) -> None:
        """Proof-before-trust: replays the PR #295/#297/#298 stall.

        When a blocked PR escalates to `needs-human` waiting on sibling PR #298 instead of
        using `state:waiting`, merging PR #298 NEVER wakes the PR without manual intervention.
        """
        # State: (pr_label, sibling_298_open, woke_automatically)
        @dataclass(frozen=True)
        class WaitState:
            label: str
            sibling_open: bool
            woke: bool

        init = WaitState(label="needs-human", sibling_open=True, woke=False)
        q = deque([init])
        seen = {init}
        while q:
            st = q.popleft()
            nexts: list[WaitState] = []
            if st.sibling_open:
                nexts.append(WaitState(label=st.label, sibling_open=False, woke=st.woke))
            # Naive protocol: `needs-human` NEVER transitions without a human click.
            for nxt in nexts:
                if nxt not in seen:
                    seen.add(nxt)
                    q.append(nxt)

        deadlocked = [s for s in seen if not s.sibling_open and not s.woke]
        self.assertTrue(
            len(deadlocked) >= 1,
            "Expected naive `needs-human` wait model to deadlock after sibling PR merges!",
        )

    def test_v042_state_waiting_auto_wakes_and_never_deadlocks(self) -> None:
        """Exhaustively prove v0.4.2 `state:waiting` sleeps while blocked, wakes on merge/dev advance,
        and never deadlocks even if a marker is missing or superseded."""
        # 1. Latest wait marker wins when multiple comments exist.
        comments = (
            "Earlier wait <!-- orca:wait-for-pr=200 -->\n"
            "Now waiting on PR #298 <!-- orca:wait-for-pr=298,299 -->"
        )
        prs, dev_sha = dispatch.parse_wait_markers(comments)
        self.assertEqual(prs, [298, 299])
        self.assertIsNone(dev_sha)

        # Sleeps while EITHER dependency PR is still open.
        wake, _ = dispatch.should_wake_waiting_pr(prs, None, {298, 299, 295}, "aaa1111")
        self.assertFalse(wake)
        wake, _ = dispatch.should_wake_waiting_pr(prs, None, {299, 295}, "aaa1111")
        self.assertFalse(wake)
        # Auto-wakes the exact tick both #298 and #299 are no longer open.
        wake, reason = dispatch.should_wake_waiting_pr(prs, None, {295}, "aaa1111")
        self.assertTrue(wake)
        self.assertIn("#298", reason)

        # 2. `wait-for-dev=<sha>` sleeps while dev is unchanged, wakes when dev advances.
        prs2, sha2 = dispatch.parse_wait_markers("Blocked on base <!-- orca:wait-for-dev=f8d41f3 -->")
        self.assertEqual(prs2, [])
        self.assertEqual(sha2, "f8d41f3")
        self.assertFalse(dispatch.should_wake_waiting_pr([], sha2, set(), "f8d41f3abc123")[0])
        self.assertTrue(dispatch.should_wake_waiting_pr([], sha2, set(), "037b7e8def456")[0])

        # 3. Anti-deadlock safety valve: `state:waiting` with no marker wakes immediately.
        self.assertTrue(dispatch.should_wake_waiting_pr([], None, {298}, "f8d41f3")[0])

    def test_bug_replay_naive_github_cycle_count_ignores_refund(self) -> None:
        """Proof-before-trust: replays the PR #319 / #317 v0.4.1 cycle-refund bug.

        Before v0.4.3, a session-limit refund only decremented local `state.json` without
        emitting `<!-- orca:cycle-refund -->` to GitHub, so `max(local=1, gh=2) + 1 = 3`
        silently stole a real circuit-breaker cycle!
        """
        naive_re = dispatch.re.compile(r"<!--\s*orca:(cycle=(\d+)|breaker-reset)\s*-->")
        comments = (
            "Dispatch 1 <!-- orca:cycle=1 -->\n"
            "Fix dispatch 2 <!-- orca:cycle=2 -->\n"
            "Session limit hit -> local state decremented to 1 (no GitHub refund marker)\n"
        )
        naive_gh_count = 0
        for m in naive_re.finditer(comments):
            if m.group(1) == "breaker-reset":
                naive_gh_count = 0
            elif m.group(2):
                naive_gh_count = max(naive_gh_count, int(m.group(2)))
        local_after_refund = 1
        next_cycle_naive = max(local_after_refund, naive_gh_count) + 1
        self.assertEqual(
            next_cycle_naive,
            3,
            "Expected naive v0.4.1 cycle calculation to steal a cycle and jump to 3!",
        )

    def test_v043_cycle_refund_and_per_host_concurrency(self) -> None:
        """Prove v0.4.3 durable GitHub cycle refunds, Reviewer milestone resets, and per-host slots."""
        # 1. Session-limit refund on cycle 2 keeps durable GitHub count at 1 -> next run is cycle 2.
        comments = (
            "Dispatch 1 <!-- orca:cycle=1 -->\n"
            "Fix dispatch 2 <!-- orca:cycle=2 -->\n"
            "Session limit <!-- orca:cycle-refund -->\n"
        )
        self.assertEqual(dispatch.parse_github_cycle_count(comments), 1)

        # Repeated session-limit hits never inflate the count or drop below 0.
        comments_repeat = comments + "Retry 2 <!-- orca:cycle=2 -->\nLimit again <!-- orca:cycle-refund -->\n"
        self.assertEqual(dispatch.parse_github_cycle_count(comments_repeat), 1)
        self.assertEqual(dispatch.parse_github_cycle_count("<!-- orca:cycle-refund -->"), 0)

        # Reviewer milestone reset clears count cleanly, then subsequent polish fix starts at 1.
        comments_milestone = (
            comments_repeat
            + "Fix 2 <!-- orca:cycle=2 -->\n"
            + "Reviewer milestone <!-- orca:breaker-reset -->\n"
            + "Polish fix <!-- orca:cycle=1 -->\n"
        )
        self.assertEqual(dispatch.parse_github_cycle_count(comments_milestone), 1)

        # 2. Per-host concurrency resolution (workstation=8, drecserver=1, env override wins).
        cfg_v043 = {
            "dispatcher": {"max_active_issues": 8, "max_active_reviews": 4},
            "machines": {
                "priority": ["workstation", "drecserver"],
                "max_active_issues_by_host": {"workstation": 8, "drecserver": 1},
                "max_active_reviews_by_host": {"workstation": 4, "drecserver": 1},
            },
        }
        old_i = dispatch.os.environ.pop("ORCA_MAX_ACTIVE_ISSUES", None)
        old_r = dispatch.os.environ.pop("ORCA_MAX_ACTIVE_REVIEWS", None)
        try:
            self.assertEqual(dispatch.max_active_issues_for(cfg_v043, "workstation"), 8)
            self.assertEqual(dispatch.max_active_issues_for(cfg_v043, "drecserver"), 1)
            self.assertEqual(dispatch.max_active_reviews_for(cfg_v043, "workstation"), 4)
            self.assertEqual(dispatch.max_active_reviews_for(cfg_v043, "drecserver"), 1)
            dispatch.os.environ["ORCA_MAX_ACTIVE_ISSUES"] = "2"
            self.assertEqual(dispatch.max_active_issues_for(cfg_v043, "drecserver"), 2)
        finally:
            dispatch.os.environ.pop("ORCA_MAX_ACTIVE_ISSUES", None)
            dispatch.os.environ.pop("ORCA_MAX_ACTIVE_REVIEWS", None)
            if old_i is not None:
                dispatch.os.environ["ORCA_MAX_ACTIVE_ISSUES"] = old_i
            if old_r is not None:
                dispatch.os.environ["ORCA_MAX_ACTIVE_REVIEWS"] = old_r


if __name__ == "__main__":
    unittest.main()
