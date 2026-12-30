"""Executable formal state-machine model for Labs, Account-Lab, and Multi-Lab Panel Logo lifecycle.

Replays two real buggy designs first to prove the model catches them:
  1. Cascade-deleting a Lab in use breaks live Account/Tree attribution.
  2. Deleting the previous image before committing JSON leaves a dangling image reference on crash.

Then exhaustively verifies via BFS that the V2 contract (write-before-cleanup, 409 lab-in-use
delete guard, stale panelLogo read-side ignore) satisfies all safety invariants across every
reachable interleaving.
"""

from __future__ import annotations

import unittest
from collections import deque
from dataclasses import dataclass


@dataclass(frozen=True)
class LabState:
    status: str  # "absent" | "active" | "archived"
    image: str | None  # None | "a" | "b"
    files: frozenset[str]


@dataclass(frozen=True)
class SystemState:
    labs: tuple[LabState, LabState]
    account_labs: tuple[int | None, int | None]  # (A0.labId, A1.labId)
    collab_on: bool  # A0 is creator; A1 is collaborator iff True
    panel_logo: tuple[str, ...]  # ("auto",) | ("lab", 0|1) | ("custom", "ca"|"cb")
    custom_files: frozenset[str]


def participating_labs(st: SystemState) -> list[int]:
    result: list[int] = []
    holders = (0, 1) if st.collab_on else (0,)
    for acc in holders:
        lab_id = st.account_labs[acc]
        if lab_id is None:
            continue
        if st.labs[lab_id].status == "absent":
            continue
        if lab_id not in result:
            result.append(lab_id)
    return result


def resolve_panel_logo(st: SystemState) -> tuple[str, str | None, int | None, bool]:
    """Mirror of `resolvePanelLogo` in `src/store/panel-logo.ts` (without theme-logo)."""
    part = participating_labs(st)
    choice = st.panel_logo
    if len(part) >= 2:
        if choice[0] == "custom" and choice[1] in st.custom_files:
            return ("custom-collaboration", f"custom:{choice[1]}", None, False)
        if choice[0] == "lab":
            chosen = int(choice[1])
            if chosen in part and st.labs[chosen].image is not None:
                return ("selected-lab", f"lab:{chosen}:{st.labs[chosen].image}", chosen, False)
        for lid in part:
            if st.labs[lid].image is not None:
                return ("multi-lab-fallback", f"lab:{lid}:{st.labs[lid].image}", lid, True)
        return ("none", None, None, True)
    if len(part) == 1:
        only = part[0]
        if st.labs[only].image is not None:
            return ("single-lab", f"lab:{only}:{st.labs[only].image}", only, False)
        return ("none", None, None, False)
    return ("none", None, None, False)


def check_invariants(st: SystemState) -> str | None:
    # 1. No dangling Lab image reference in labs.json
    for i, lab in enumerate(st.labs):
        if lab.status != "absent" and lab.image is not None and lab.image not in lab.files:
            return f"DANGLING_LAB_IMAGE:lab={i},image={lab.image},files={sorted(lab.files)}"

    # 2. No dangling custom collaboration logo reference in meta.json
    if st.panel_logo[0] == "custom" and st.panel_logo[1] not in st.custom_files:
        return f"DANGLING_CUSTOM_LOGO:file={st.panel_logo[1]},files={sorted(st.custom_files)}"

    # 3. No deleted Lab referenced by an account
    for a, lid in enumerate(st.account_labs):
        if lid is not None and st.labs[lid].status == "absent":
            return f"DELETED_LAB_REFERENCED_BY_ACCOUNT:account={a},lab={lid}"

    # 4. Resolved image must exist on disk & single-lab / stale-choice guarantees must hold
    part = participating_labs(st)
    source, image_ref, resolved_lab, needs_selection = resolve_panel_logo(st)
    if image_ref is not None:
        if image_ref.startswith("custom:"):
            fname = image_ref.split(":", 1)[1]
            if fname not in st.custom_files:
                return f"RESOLVED_CUSTOM_MISSING:{fname}"
        elif image_ref.startswith("lab:"):
            _, lid_s, fname = image_ref.split(":")
            lid = int(lid_s)
            if st.labs[lid].status == "absent" or fname not in st.labs[lid].files:
                return f"RESOLVED_LAB_IMAGE_MISSING:lab={lid},file={fname}"

    if len(part) == 1:
        only = part[0]
        if st.labs[only].image is not None:
            if source != "single-lab" or resolved_lab != only or needs_selection:
                return f"SINGLE_LAB_RESOLUTION_BROKEN:part={part},res={(source, image_ref, resolved_lab, needs_selection)}"

    if st.panel_logo[0] == "lab":
        pinned = int(st.panel_logo[1])
        if pinned not in part:
            if source == "selected-lab" or resolved_lab == pinned:
                return f"STALE_LAB_CHOICE_RENDERED:pinned={pinned},part={part},res={(source, resolved_lab)}"
            if len(part) >= 2 and not needs_selection:
                return f"STALE_MULTI_LAB_MISSING_NUDGE:pinned={pinned},part={part}"

    return None


def explore(*, block_delete_in_use: bool, write_before_cleanup: bool, max_states: int = 80_000):
    empty_lab = LabState(status="absent", image=None, files=frozenset())
    init = SystemState(
        labs=(empty_lab, empty_lab),
        account_labs=(None, None),
        collab_on=False,
        panel_logo=("auto",),
        custom_files=frozenset(),
    )
    q: deque[tuple[SystemState, list[str]]] = deque([(init, [])])
    seen = {init}
    violation = None

    while q and len(seen) < max_states:
        st, trace = q.popleft()
        err = check_invariants(st)
        if err is not None:
            violation = (err, st, trace)
            break

        next_steps: list[tuple[str, SystemState]] = []
        part = participating_labs(st)

        for i in (0, 1):
            lab = st.labs[i]
            # CreateLab
            if lab.status == "absent":
                nl = list(st.labs)
                nl[i] = LabState(status="active", image=None, files=frozenset())
                next_steps.append((f"CreateLab({i})", SystemState(tuple(nl), st.account_labs, st.collab_on, st.panel_logo, st.custom_files)))
                continue

            # ArchiveLab / ReactivateLab
            toggled_status = "archived" if lab.status == "active" else "active"
            nl = list(st.labs)
            nl[i] = LabState(status=toggled_status, image=lab.image, files=lab.files)
            next_steps.append((f"{'Archive' if toggled_status == 'archived' else 'Reactivate'}Lab({i})", SystemState(tuple(nl), st.account_labs, st.collab_on, st.panel_logo, st.custom_files)))

            # UploadLabImage (alternating image token "a" -> "b" -> "a")
            next_img = "b" if lab.image == "a" else "a"
            if write_before_cleanup:
                # Crash after atomic write of new image (before JSON commit): old JSON still valid
                nl_crash1 = list(st.labs)
                nl_crash1[i] = LabState(status=lab.status, image=lab.image, files=lab.files | {next_img})
                next_steps.append((f"UploadLabImage({i},{next_img})+CrashBeforeCommit", SystemState(tuple(nl_crash1), st.account_labs, st.collab_on, st.panel_logo, st.custom_files)))
                # Crash after JSON commit (before old file cleanup): new JSON valid, both files exist
                nl_crash2 = list(st.labs)
                nl_crash2[i] = LabState(status=lab.status, image=next_img, files=lab.files | {next_img})
                next_steps.append((f"UploadLabImage({i},{next_img})+CrashAfterCommit", SystemState(tuple(nl_crash2), st.account_labs, st.collab_on, st.panel_logo, st.custom_files)))
                # Full completion: old file removed
                nl_done = list(st.labs)
                nl_done[i] = LabState(status=lab.status, image=next_img, files=frozenset({next_img}))
                next_steps.append((f"UploadLabImage({i},{next_img})", SystemState(tuple(nl_done), st.account_labs, st.collab_on, st.panel_logo, st.custom_files)))
            else:
                # Buggy delete-before-commit: removes old file before committing new JSON
                if lab.image is not None:
                    nl_bug = list(st.labs)
                    nl_bug[i] = LabState(status=lab.status, image=lab.image, files=lab.files - {lab.image})
                    next_steps.append((f"BuggyDeleteBeforeCommit({i})+Crash", SystemState(tuple(nl_bug), st.account_labs, st.collab_on, st.panel_logo, st.custom_files)))
                nl_done = list(st.labs)
                nl_done[i] = LabState(status=lab.status, image=next_img, files=frozenset({next_img}))
                next_steps.append((f"UploadLabImage({i},{next_img})", SystemState(tuple(nl_done), st.account_labs, st.collab_on, st.panel_logo, st.custom_files)))

            # DeleteLab
            account_refs = sum(1 for lid in st.account_labs if lid == i)
            active_tree_ref = st.panel_logo == ("lab", str(i)) and i in part
            can_delete = (account_refs == 0 and not active_tree_ref) if block_delete_in_use else True
            if can_delete:
                nl_del = list(st.labs)
                nl_del[i] = LabState(status="absent", image=None, files=frozenset())
                new_panel = ("auto",) if (block_delete_in_use and st.panel_logo == ("lab", str(i))) else st.panel_logo
                next_steps.append((f"DeleteLab({i})", SystemState(tuple(nl_del), st.account_labs, st.collab_on, new_panel, st.custom_files)))

        # AssignAccountLab
        for a in (0, 1):
            for target in (None, 0, 1):
                if st.account_labs[a] == target:
                    continue
                if target is not None and st.labs[target].status != "active":
                    continue
                na = list(st.account_labs)
                na[a] = target
                next_steps.append((f"AssignAccountLab({a},{target})", SystemState(st.labs, tuple(na), st.collab_on, st.panel_logo, st.custom_files)))

        # AddCollaborator / RemoveCollaborator
        next_steps.append((
            "RemoveCollaborator" if st.collab_on else "AddCollaborator",
            SystemState(st.labs, st.account_labs, not st.collab_on, st.panel_logo, st.custom_files),
        ))

        # SelectLabLogo (multi-lab only, participating lab with image)
        if len(part) >= 2:
            for lid in part:
                if st.labs[lid].image is not None:
                    new_custom_files = frozenset() if st.panel_logo[0] == "custom" else st.custom_files
                    next_steps.append((
                        f"SelectLabLogo({lid})",
                        SystemState(st.labs, st.account_labs, st.collab_on, ("lab", str(lid)), new_custom_files),
                    ))

            # UploadCustomLogo
            next_c = "cb" if st.panel_logo == ("custom", "ca") else "ca"
            if write_before_cleanup:
                next_steps.append((
                    f"UploadCustomLogo({next_c})+CrashBeforeCommit",
                    SystemState(st.labs, st.account_labs, st.collab_on, st.panel_logo, st.custom_files | {next_c}),
                ))
                next_steps.append((
                    f"UploadCustomLogo({next_c})+CrashAfterCommit",
                    SystemState(st.labs, st.account_labs, st.collab_on, ("custom", next_c), st.custom_files | {next_c}),
                ))
                next_steps.append((
                    f"UploadCustomLogo({next_c})",
                    SystemState(st.labs, st.account_labs, st.collab_on, ("custom", next_c), frozenset({next_c})),
                ))
            else:
                if st.panel_logo[0] == "custom":
                    next_steps.append((
                        "BuggyCustomDeleteBeforeCommit+Crash",
                        SystemState(st.labs, st.account_labs, st.collab_on, st.panel_logo, st.custom_files - {st.panel_logo[1]}),
                    ))
                next_steps.append((
                    f"UploadCustomLogo({next_c})",
                    SystemState(st.labs, st.account_labs, st.collab_on, ("custom", next_c), frozenset({next_c})),
                ))

        # ResetPanelLogoAuto
        if st.panel_logo != ("auto",):
            next_steps.append((
                "ResetPanelLogoAuto",
                SystemState(st.labs, st.account_labs, st.collab_on, ("auto",), frozenset()),
            ))

        for action, nxt in next_steps:
            if nxt not in seen:
                seen.add(nxt)
                q.append((nxt, trace + [action]))

    return len(seen), violation, seen


class TestLabsPanelLogoFormalModel(unittest.TestCase):
    def test_bug_replay_cascade_delete_breaks_live_attribution(self) -> None:
        """Proof-before-trust 1: unrestricted Lab delete MUST fail referential integrity."""
        _, violation, _ = explore(block_delete_in_use=False, write_before_cleanup=True)
        self.assertIsNotNone(violation, "Expected cascade-delete baseline to produce a counterexample!")
        err, _, trace = violation
        self.assertIn("DELETED_LAB_REFERENCED_BY_ACCOUNT", err)
        self.assertTrue(any(step.startswith("DeleteLab") for step in trace))

    def test_bug_replay_delete_before_commit_leaves_dangling_image(self) -> None:
        """Proof-before-trust 2: deleting previous image before JSON commit MUST fail on crash."""
        _, violation, _ = explore(block_delete_in_use=True, write_before_cleanup=False)
        self.assertIsNotNone(violation, "Expected delete-before-commit baseline to produce a counterexample!")
        err, _, trace = violation
        self.assertIn("DANGLING_", err)
        self.assertTrue(any("Crash" in step for step in trace))

    def test_v2_labs_and_panel_logo_protocol_satisfies_all_invariants(self) -> None:
        """Exhaustive BFS proves zero violations across all reachable interleavings."""
        visited, violation, states = explore(block_delete_in_use=True, write_before_cleanup=True)
        self.assertIsNone(violation, f"Safety violation found: {violation}")
        self.assertGreater(visited, 1000)

        # Liveness / coverage checks: prove all key multi-lab & single-lab transitions were explored.
        sources = {resolve_panel_logo(s)[0] for s in states}
        self.assertTrue(
            {"single-lab", "selected-lab", "custom-collaboration", "multi-lab-fallback", "none"}.issubset(sources),
            f"Missing resolved sources in reachable state space: {sources}",
        )
        # Prove stale panelLogo after collaborator removal was reached and safely handled.
        self.assertTrue(
            any(
                s.panel_logo == ("lab", "1") and 1 not in participating_labs(s) and resolve_panel_logo(s)[0] == "single-lab"
                for s in states
            ),
            "Expected stale multi-lab pin after collaborator removal to fall back cleanly to single-lab.",
        )


if __name__ == "__main__":
    unittest.main()
