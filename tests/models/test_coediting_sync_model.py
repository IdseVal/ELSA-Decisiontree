"""Executable formal state-machine model for ELSA-Decisiontree V2.1 real-time co-editing.

Implements docs/specs/realtime-coediting.md Section 6 & ADR-307-realtime-coediting,
following `.agents/skills/formal-verification/SKILL.md`:
  1. Replays four naive/pre-V2.1 bugs FIRST and proves the model catches each with a
     concrete counterexample trace (`INV-1`, `INV-2`, `INV-3`, `INV-4`).
  2. Exhaustively explores 100% of reachable states of the hardened V2.1 protocol across
     two collaborators, two fields, out-of-order SSE delivery, bounded ring-buffer delta
     replay vs. full-snapshot fallback, active/dirty field protection, blur reconciliation,
     and immediate revocation eviction.
"""

from __future__ import annotations

import unittest
from collections import deque
from dataclasses import dataclass

CLIENTS: tuple[str, str] = ("A", "B")
MAX_REV = 2
RING_CAP = 1


@dataclass(frozen=True)
class ClientState:
    connected: bool
    revoked: bool
    seen_rev: int
    display: tuple[str, str]
    server_cache: tuple[str, str]
    focused: int | None
    dirty: tuple[bool, bool]
    in_flight: tuple[int, str] | None
    in_transit: tuple[tuple[int, tuple[str, str], str], ...]


@dataclass(frozen=True)
class SyncState:
    server_rev: int
    server_fields: tuple[str, str]
    history: tuple[tuple[int, tuple[str, str], str], ...]
    permitted: frozenset[str]
    active_presence: frozenset[str]
    clients: tuple[ClientState, ClientState]


def _set_pair(pair: tuple[str, str], idx: int, val: str) -> tuple[str, str]:
    return (val, pair[1]) if idx == 0 else (pair[0], val)


def _set_bool_pair(pair: tuple[bool, bool], idx: int, val: bool) -> tuple[bool, bool]:
    return (val, pair[1]) if idx == 0 else (pair[0], val)


def _replace_client(
    clients: tuple[ClientState, ClientState],
    ci: int,
    updated: ClientState,
) -> tuple[ClientState, ClientState]:
    return (updated, clients[1]) if ci == 0 else (clients[0], updated)


def _apply_remote_fields(
    client: ClientState,
    ev_rev: int,
    ev_fields: tuple[str, str],
    *,
    enforce_monotonic_rev: bool,
    protect_active_field: bool,
) -> tuple[ClientState, bool]:
    if enforce_monotonic_rev and ev_rev <= client.seen_rev:
        return client, True

    next_display = list(client.display)
    for f in (0, 1):
        if (not protect_active_field) or (client.focused != f and not client.dirty[f]):
            next_display[f] = ev_fields[f]

    return (
        ClientState(
            connected=client.connected,
            revoked=client.revoked,
            seen_rev=ev_rev,
            display=(next_display[0], next_display[1]),
            server_cache=ev_fields,
            focused=client.focused,
            dirty=client.dirty,
            in_flight=client.in_flight,
            in_transit=client.in_transit,
        ),
        False,
    )


def _check_state_invariants(state: SyncState) -> str | None:
    for ci, cid in enumerate(CLIENTS):
        c = state.clients[ci]
        if c.seen_rev > state.server_rev:
            return f"INV-1:SEEN_EXCEEDS_SERVER({cid}:seen={c.seen_rev},server={state.server_rev})"
        if cid not in state.permitted:
            if c.connected:
                return f"INV-3:REVOKED_CLIENT_STILL_CONNECTED({cid})"
            if cid in state.active_presence:
                return f"INV-3:REVOKED_CLIENT_IN_PRESENCE({cid})"
            if len(c.in_transit) > 0:
                return f"INV-3:REVOKED_CLIENT_HAS_IN_TRANSIT({cid})"
        if (
            cid in state.permitted
            and c.connected
            and c.in_flight is None
            and len(c.in_transit) == 0
            and c.focused is None
            and c.dirty == (False, False)
        ):
            if c.seen_rev != state.server_rev or c.display != state.server_fields:
                return (
                    f"INV-4:QUIESCENT_DIVERGENCE({cid}:seen={c.seen_rev}/{state.server_rev},"
                    f"display={c.display},server={state.server_fields})"
                )
    return None


def explore_coediting(
    *,
    protect_active_field: bool = True,
    enforce_monotonic_rev: bool = True,
    evict_on_revoke: bool = True,
    reconcile_on_blur: bool = True,
    max_states: int = 300_000,
) -> tuple[int, tuple[str, SyncState, list[str]] | None, set[SyncState], set[str]]:
    """Exhaustive BFS across all nondeterministic co-editing interleavings.

    Returns `(visited_count, violation_or_None, seen_states, observed_events)`.
    """
    init_client = ClientState(
        connected=True,
        revoked=False,
        seen_rev=0,
        display=("init0", "init1"),
        server_cache=("init0", "init1"),
        focused=None,
        dirty=(False, False),
        in_flight=None,
        in_transit=(),
    )
    init = SyncState(
        server_rev=0,
        server_fields=("init0", "init1"),
        history=(),
        permitted=frozenset(CLIENTS),
        active_presence=frozenset(CLIENTS),
        clients=(init_client, init_client),
    )

    queue: deque[tuple[SyncState, list[str]]] = deque([(init, [])])
    seen: set[SyncState] = {init}
    observed: set[str] = set()

    while queue:
        if len(seen) >= max_states:
            raise RuntimeError(f"State space exceeded {max_states} without finishing")
        st, trace = queue.popleft()

        state_err = _check_state_invariants(st)
        if state_err is not None:
            return len(seen), (state_err, st, trace), seen, observed

        transitions: list[tuple[str, SyncState, str, int, tuple[int, tuple[str, str], str] | None]] = []

        for ci, cid in enumerate(CLIENTS):
            c = st.clients[ci]

            if c.connected and cid in st.permitted and c.focused is None:
                for f in (0, 1):
                    nc = ClientState(
                        connected=c.connected,
                        revoked=c.revoked,
                        seen_rev=c.seen_rev,
                        display=c.display,
                        server_cache=c.server_cache,
                        focused=f,
                        dirty=c.dirty,
                        in_flight=c.in_flight,
                        in_transit=c.in_transit,
                    )
                    nxt = SyncState(
                        server_rev=st.server_rev,
                        server_fields=st.server_fields,
                        history=st.history,
                        permitted=st.permitted,
                        active_presence=st.active_presence,
                        clients=_replace_client(st.clients, ci, nc),
                    )
                    transitions.append((f"focus_field({cid}, f={f})", nxt, "focus", ci, None))

            if c.connected and cid in st.permitted and c.focused is not None and c.in_flight is None and st.server_rev < MAX_REV:
                f = c.focused
                val = f"{cid}{st.server_rev + 1}"
                nc = ClientState(
                    connected=c.connected,
                    revoked=c.revoked,
                    seen_rev=c.seen_rev,
                    display=_set_pair(c.display, f, val),
                    server_cache=c.server_cache,
                    focused=c.focused,
                    dirty=_set_bool_pair(c.dirty, f, True),
                    in_flight=(f, val),
                    in_transit=c.in_transit,
                )
                nxt = SyncState(
                    server_rev=st.server_rev,
                    server_fields=st.server_fields,
                    history=st.history,
                    permitted=st.permitted,
                    active_presence=st.active_presence,
                    clients=_replace_client(st.clients, ci, nc),
                )
                transitions.append((f"local_type({cid}, f={f}, val={val})", nxt, "type", ci, None))

            if c.in_flight is not None:
                f, val = c.in_flight
                if cid not in st.permitted:
                    nc = ClientState(
                        connected=False,
                        revoked=True,
                        seen_rev=c.seen_rev,
                        display=c.display,
                        server_cache=c.server_cache,
                        focused=c.focused,
                        dirty=_set_bool_pair(c.dirty, f, False),
                        in_flight=None,
                        in_transit=(),
                    )
                    nxt = SyncState(
                        server_rev=st.server_rev,
                        server_fields=st.server_fields,
                        history=st.history,
                        permitted=st.permitted,
                        active_presence=st.active_presence - {cid},
                        clients=_replace_client(st.clients, ci, nc),
                    )
                    transitions.append((f"server_commit_rejected({cid}, 403)", nxt, "commit_reject", ci, None))
                elif st.server_rev < MAX_REV:
                    new_rev = st.server_rev + 1
                    new_fields = _set_pair(st.server_fields, f, val)
                    event = (new_rev, new_fields, cid)
                    new_history = (st.history + (event,))[-RING_CAP:]

                    new_dirty = _set_bool_pair(c.dirty, f, False)
                    author_display = list(c.display)
                    for k in (0, 1):
                        if c.focused != k and not new_dirty[k]:
                            author_display[k] = new_fields[k]
                    author_client = ClientState(
                        connected=c.connected,
                        revoked=c.revoked,
                        seen_rev=max(c.seen_rev, new_rev),
                        display=(author_display[0], author_display[1]),
                        server_cache=new_fields,
                        focused=c.focused,
                        dirty=new_dirty,
                        in_flight=None,
                        in_transit=c.in_transit,
                    )

                    other_idx = 1 - ci
                    other_id = CLIENTS[other_idx]
                    other = st.clients[other_idx]
                    if other.connected and (other_id in st.permitted or not evict_on_revoke):
                        other_updated = ClientState(
                            connected=other.connected,
                            revoked=other.revoked,
                            seen_rev=other.seen_rev,
                            display=other.display,
                            server_cache=other.server_cache,
                            focused=other.focused,
                            dirty=other.dirty,
                            in_flight=other.in_flight,
                            in_transit=other.in_transit + (event,),
                        )
                    else:
                        other_updated = other

                    next_clients = (author_client, other_updated) if ci == 0 else (other_updated, author_client)
                    nxt = SyncState(
                        server_rev=new_rev,
                        server_fields=new_fields,
                        history=new_history,
                        permitted=st.permitted,
                        active_presence=st.active_presence,
                        clients=next_clients,
                    )
                    transitions.append((f"server_commit({cid}, f={f}, rev={new_rev})", nxt, "commit", ci, event))

            for idx, ev in enumerate(c.in_transit):
                ev_rev, ev_fields, ev_actor = ev
                remaining = c.in_transit[:idx] + c.in_transit[idx + 1 :]
                applied, dropped = _apply_remote_fields(
                    ClientState(
                        connected=c.connected,
                        revoked=c.revoked,
                        seen_rev=c.seen_rev,
                        display=c.display,
                        server_cache=c.server_cache,
                        focused=c.focused,
                        dirty=c.dirty,
                        in_flight=c.in_flight,
                        in_transit=remaining,
                    ),
                    ev_rev,
                    ev_fields,
                    enforce_monotonic_rev=enforce_monotonic_rev,
                    protect_active_field=protect_active_field,
                )
                if dropped:
                    observed.add("out_of_order_drop")
                else:
                    if c.focused is not None:
                        other_f = 1 - c.focused
                        if (
                            not c.dirty[other_f]
                            and ev_fields[other_f] != c.display[other_f]
                            and applied.display[other_f] == ev_fields[other_f]
                            and applied.display[c.focused] == c.display[c.focused]
                        ):
                            observed.add("cross_field_live_sync")
                nxt = SyncState(
                    server_rev=st.server_rev,
                    server_fields=st.server_fields,
                    history=st.history,
                    permitted=st.permitted,
                    active_presence=st.active_presence,
                    clients=_replace_client(st.clients, ci, applied),
                )
                transitions.append(
                    (f"deliver_sse_event({cid}, rev={ev_rev}, from={ev_actor}, idx={idx})", nxt, "deliver", ci, ev)
                )

            if c.focused is not None:
                f = c.focused
                next_display = c.display
                if reconcile_on_blur and not c.dirty[f]:
                    if c.display[f] != c.server_cache[f]:
                        observed.add("blur_reconciled")
                    next_display = _set_pair(c.display, f, c.server_cache[f])
                nc = ClientState(
                    connected=c.connected,
                    revoked=c.revoked,
                    seen_rev=c.seen_rev,
                    display=next_display,
                    server_cache=c.server_cache,
                    focused=None,
                    dirty=c.dirty,
                    in_flight=c.in_flight,
                    in_transit=c.in_transit,
                )
                nxt = SyncState(
                    server_rev=st.server_rev,
                    server_fields=st.server_fields,
                    history=st.history,
                    permitted=st.permitted,
                    active_presence=st.active_presence,
                    clients=_replace_client(st.clients, ci, nc),
                )
                transitions.append((f"blur_field({cid}, f={f})", nxt, "blur", ci, None))

            if c.connected:
                nc = ClientState(
                    connected=False,
                    revoked=c.revoked,
                    seen_rev=c.seen_rev,
                    display=c.display,
                    server_cache=c.server_cache,
                    focused=c.focused,
                    dirty=c.dirty,
                    in_flight=c.in_flight,
                    in_transit=(),
                )
                nxt = SyncState(
                    server_rev=st.server_rev,
                    server_fields=st.server_fields,
                    history=st.history,
                    permitted=st.permitted,
                    active_presence=st.active_presence - {cid},
                    clients=_replace_client(st.clients, ci, nc),
                )
                transitions.append((f"disconnect({cid})", nxt, "disconnect", ci, None))

            if not c.connected and not c.revoked:
                if cid not in st.permitted:
                    nc = ClientState(
                        connected=False,
                        revoked=True,
                        seen_rev=c.seen_rev,
                        display=c.display,
                        server_cache=c.server_cache,
                        focused=c.focused,
                        dirty=c.dirty,
                        in_flight=c.in_flight,
                        in_transit=(),
                    )
                    nxt = SyncState(
                        server_rev=st.server_rev,
                        server_fields=st.server_fields,
                        history=st.history,
                        permitted=st.permitted,
                        active_presence=st.active_presence - {cid},
                        clients=_replace_client(st.clients, ci, nc),
                    )
                    transitions.append((f"reconnect_rejected({cid}, 403)", nxt, "reconnect_reject", ci, None))
                else:
                    reconnected = ClientState(
                        connected=True,
                        revoked=False,
                        seen_rev=c.seen_rev,
                        display=c.display,
                        server_cache=c.server_cache,
                        focused=c.focused,
                        dirty=c.dirty,
                        in_flight=c.in_flight,
                        in_transit=(),
                    )
                    if c.seen_rev < st.server_rev:
                        needed_start = c.seen_rev + 1
                        ring_covers = (
                            len(st.history) > 0
                            and st.history[0][0] <= needed_start
                            and st.history[-1][0] == st.server_rev
                        )
                        if ring_covers:
                            observed.add("ring_buffer_delta_replay")
                            for ev_rev, ev_fields, _ in st.history:
                                if ev_rev >= needed_start:
                                    reconnected, _ = _apply_remote_fields(
                                        reconnected,
                                        ev_rev,
                                        ev_fields,
                                        enforce_monotonic_rev=enforce_monotonic_rev,
                                        protect_active_field=protect_active_field,
                                    )
                        else:
                            observed.add("snapshot_fallback")
                            reconnected, _ = _apply_remote_fields(
                                reconnected,
                                st.server_rev,
                                st.server_fields,
                                enforce_monotonic_rev=enforce_monotonic_rev,
                                protect_active_field=protect_active_field,
                            )
                    nxt = SyncState(
                        server_rev=st.server_rev,
                        server_fields=st.server_fields,
                        history=st.history,
                        permitted=st.permitted,
                        active_presence=st.active_presence | {cid},
                        clients=_replace_client(st.clients, ci, reconnected),
                    )
                    transitions.append((f"reconnect({cid}, since={c.seen_rev})", nxt, "reconnect", ci, None))

            if cid in st.permitted:
                if evict_on_revoke:
                    observed.add("revocation_eviction")
                    nc = ClientState(
                        connected=False,
                        revoked=True,
                        seen_rev=c.seen_rev,
                        display=c.display,
                        server_cache=c.server_cache,
                        focused=c.focused,
                        dirty=c.dirty,
                        in_flight=c.in_flight,
                        in_transit=(),
                    )
                    next_presence = st.active_presence - {cid}
                else:
                    nc = c
                    next_presence = st.active_presence - {cid}
                nxt = SyncState(
                    server_rev=st.server_rev,
                    server_fields=st.server_fields,
                    history=st.history,
                    permitted=st.permitted - {cid},
                    active_presence=next_presence,
                    clients=_replace_client(st.clients, ci, nc),
                )
                transitions.append((f"env_revoke({cid})", nxt, "revoke", ci, None))

        # Check transition invariants INV-1..INV-6
        for action, nxt, kind, ci, ev in transitions:
            next_trace = trace + [action]
            prev_c = st.clients[ci]
            next_c = nxt.clients[ci]

            for idx_c, cid_c in enumerate(CLIENTS):
                if nxt.clients[idx_c].seen_rev < st.clients[idx_c].seen_rev:
                    return (
                        len(seen),
                        (
                            f"INV-1:REVISION_ROLLBACK({cid_c}:{st.clients[idx_c].seen_rev}->{nxt.clients[idx_c].seen_rev})",
                            nxt,
                            next_trace,
                        ),
                        seen,
                        observed,
                    )
                if nxt.clients[idx_c].seen_rev > nxt.server_rev:
                    return (
                        len(seen),
                        (
                            f"INV-1:SEEN_EXCEEDS_SERVER({cid_c}:{nxt.clients[idx_c].seen_rev}>{nxt.server_rev})",
                            nxt,
                            next_trace,
                        ),
                        seen,
                        observed,
                    )

            if kind in ("deliver", "reconnect"):
                for f in (0, 1):
                    if prev_c.focused == f or prev_c.dirty[f]:
                        if next_c.display[f] != prev_c.display[f]:
                            return (
                                len(seen),
                                (
                                    f"INV-2:CLOBBERED_ACTIVE_FIELD({CLIENTS[ci]},f={f}:{prev_c.display[f]}->{next_c.display[f]})",
                                    nxt,
                                    next_trace,
                                ),
                                seen,
                                observed,
                            )

            if kind == "reconnect":
                if next_c.seen_rev != nxt.server_rev or next_c.server_cache != nxt.server_fields:
                    return (
                        len(seen),
                        (f"INV-5:INCOMPLETE_RECONNECT_CATCHUP({CLIENTS[ci]})", nxt, next_trace),
                        seen,
                        observed,
                    )

            if kind == "deliver" and ev is not None:
                ev_rev, ev_fields, _ = ev
                if ev_rev > prev_c.seen_rev and prev_c.focused is not None:
                    f_local = prev_c.focused
                    f_other = 1 - f_local
                    if not prev_c.dirty[f_other]:
                        if next_c.display[f_other] != ev_fields[f_other] or next_c.display[f_local] != prev_c.display[f_local]:
                            return (
                                len(seen),
                                (f"INV-6:CROSS_FIELD_SYNC_FAILED({CLIENTS[ci]})", nxt, next_trace),
                                seen,
                                observed,
                            )

            state_err = _check_state_invariants(nxt)
            if state_err is not None:
                return len(seen), (state_err, nxt, next_trace), seen, observed

            if nxt not in seen:
                seen.add(nxt)
                queue.append((nxt, next_trace))

    return len(seen), None, seen, observed


class TestCoeditingSyncFormalModel(unittest.TestCase):
    def test_bug_replay_naive_remote_clobbers_dirty_field(self) -> None:
        _, violation, _, _ = explore_coediting(protect_active_field=False)
        self.assertIsNotNone(violation, "Expected naive active-field overwrite to violate INV-2")
        code, _, trace = violation
        self.assertTrue(code.startswith("INV-2:CLOBBERED_ACTIVE_FIELD"), f"Unexpected code: {code}")
        self.assertTrue(len(trace) >= 3)

    def test_bug_replay_stale_out_of_order_revision_rollback(self) -> None:
        _, violation, _, _ = explore_coediting(enforce_monotonic_rev=False)
        self.assertIsNotNone(violation, "Expected unguarded out-of-order delivery to violate INV-1")
        code, _, trace = violation
        self.assertTrue(code.startswith("INV-1:REVISION_ROLLBACK"), f"Unexpected code: {code}")
        self.assertTrue(any(step.startswith("deliver_sse_event(") for step in trace))

    def test_bug_replay_revoked_client_keeps_receiving_events(self) -> None:
        _, violation, _, _ = explore_coediting(evict_on_revoke=False)
        self.assertIsNotNone(violation, "Expected missing revocation eviction to violate INV-3")
        code, _, trace = violation
        self.assertTrue(code.startswith("INV-3:REVOKED_CLIENT_STILL_CONNECTED"), f"Unexpected code: {code}")
        self.assertTrue(any(step.startswith("env_revoke(") for step in trace))

    def test_bug_replay_blur_without_reconcile_leaves_stale_field(self) -> None:
        _, violation, _, _ = explore_coediting(reconcile_on_blur=False)
        self.assertIsNotNone(violation, "Expected pre-V2.1 Field.tsx blur gap to violate INV-4")
        code, _, trace = violation
        self.assertTrue(code.startswith("INV-4:QUIESCENT_DIVERGENCE"), f"Unexpected code: {code}")
        self.assertTrue(any(step.startswith("blur_field(") for step in trace))

    def test_v2_1_coediting_protocol_exhaustive_bfs(self) -> None:
        visited, violation, states, observed = explore_coediting(
            protect_active_field=True,
            enforce_monotonic_rev=True,
            evict_on_revoke=True,
            reconcile_on_blur=True,
        )
        self.assertIsNone(violation, f"Hardened V2.1 protocol violated invariant: {violation}")
        self.assertGreater(visited, 1_000)

        for witness in (
            "out_of_order_drop",
            "ring_buffer_delta_replay",
            "snapshot_fallback",
            "cross_field_live_sync",
            "blur_reconciled",
            "revocation_eviction",
        ):
            self.assertIn(witness, observed, f"Expected exhaustive BFS to exercise witness {witness!r}")

        self.assertTrue(
            any(
                s.server_rev == MAX_REV
                and all(
                    c.connected and c.seen_rev == MAX_REV and c.display == s.server_fields
                    for c in s.clients
                )
                for s in states
            ),
            "Expected quiescent converged state at MAX_REV with both clients connected",
        )


if __name__ == "__main__":
    unittest.main()
