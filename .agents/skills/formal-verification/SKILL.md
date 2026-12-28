---
name: formal-verification
description: >-
  Build executable formal state-machine models for concurrency, retries, ordering,
  migrations, and lifecycle bugs. Always replay a real past bug so the model fails on
  the buggy design first, then verify the fix and run the model in CI.
---

# Formal Verification for State Machines, Retries & Concurrency

Unit tests check the handful of paths you thought of. Concurrency, retries, timers,
autosave/navigation races, reconciliation loops, and multi-step migrations fail on the
interleavings you did *not* think of. Model them formally and check them in CI.

## When to Use This Skill

Use whenever a change or recurring bug involves:
- Concurrency or interleaving async operations (e.g., autosave vs. navigation, parallel workers, file/DB writes).
- Retries, backoff, circuit breakers, timeouts, or idempotency (e.g., dispatcher reconciliation, webhook/API retries).
- Lifecycle state machines (e.g., draft -> published -> deleted, auth/session transitions, PR/issue state transitions).
- Multi-step data or deployment swaps (e.g., backup -> migrate -> atomic swap -> rollback).

## Mandatory Protocol (Prove-It-Fails First)

1. **Mine the real bug.**
   Read `git log`, past bug issues, and `state:blocked` PR comments to capture the exact
   failing interleaving or invariant violation (quote the commit/issue number).

2. **Choose the lightest executable model engine that runs deterministically in CI:**
   - **Quint** (TLA+-grade specification & model checker with TypeScript-like syntax; ideal for protocol/reconciler/distributed state machines: `quint verify` / `quint run`).
   - **Exhaustive BFS/DFS state-space explorer or `fast-check` model-based testing** in TypeScript (`vitest`) or Python (`pytest`/`unittest`) when the model should live directly next to the runtime code with zero extra toolchain beyond Node/Python.
   - Either way, the model MUST be wired into the repository's deterministic CI script (e.g. `npm run verify:models` or `python -m unittest ...`).

3. **Write the state, transitions, and safety/liveness invariants.**
   - State variables: minimal abstract state (no UI/rendering/IO noise).
   - Actions: every nondeterministic event the real world can deliver (out-of-order responses, crash/restart mid-step, duplicate delivery, concurrent user click, timeout).
   - Invariants: the properties that must *never* be violated (e.g., "unsaved edits are never silently discarded on navigation", "an escalated PR is never re-escalated without human action", "production swap never deletes live user data").

4. **Replay the past bug FIRST and prove the model FAILS on it.**
   - Run the model against the pre-fix transition rules (or include a dedicated `bug_replay` test/run that asserts the buggy transition triggers a counterexample trace matching the real incident).
   - Paste the failing counterexample trace into the PR body under **Bug Replay Proof**. A model that has never caught a real bug is not trusted.

5. **Fix the design, prove the model PASSES, and mirror the structure in code.**
   - Update the production state machine to match the verified transitions (prefer making invalid transitions unrepresentable in types/architecture).
   - Verify the model passes cleanly in CI (`npm run verify:models`).
   - Pair the formal model with real DB/storage and E2E tests covering the concrete wiring — replacing brittle mock-heavy unit tests that merely pinned old implementation details.
   - **Never remove or weaken tests guarding security, auth, privacy, or legal behavior.**

## Deliverables Checklist

- Executable model under `specs/models/` or `tests/models/` (wired into CI).
- A reproducible bug-replay check (or documented counterexample trace in the PR body) proving the model catches the real past mistake.
- One verifiable PR per hardened state machine.
