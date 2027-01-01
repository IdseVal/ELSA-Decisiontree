# The ORCA ADE Agent Workflow: Complete Setup (v0.4.3)

How to build this environment from an empty repository. **Every file is listed in full**, so
the whole workflow is constructable from this document alone -- including the multi-harness
dispatcher runtime with priority-ordered multi-machine failover, the executable formal
verification model, the five role prompts, the make-no-mistakes skills, the zero-AI
deterministic GitHub Actions pipeline, Windows + Linux (`systemd`) installers, dedicated
remote VPS hosting (`orca serve`), and the owner's runbook.

---

## What Changed in v0.4.3 (Self-Correcting Breaker & Per-Host Concurrency)

Building on v0.4.2, v0.4.3 fixes three real-world stalls discovered during heavy multi-machine runs:

1. **Per-Host Concurrency Caps (`machines.max_active_issues_by_host` / `max_active_reviews_by_host` + `ORCA_MAX_ACTIVE_ISSUES` / `ORCA_MAX_ACTIVE_REVIEWS`):** Heavy workstations can run many issues concurrently (e.g., `workstation: 8` issues / `4` reviews) while small 2-vCPU VPS boxes stay fast and un-thrashed (`drecserver: 1` issue / `1` review). Env vars override YAML per host if needed.
2. **Durable GitHub Cycle Refunds (`<!-- orca:cycle-refund -->`):** Fixes a v0.4.1 bug where session-limit / usage-cap / unmet-dependency refunds only decremented local `state.json` while `github_cycle_count()` still saw the old `<!-- orca:cycle=N -->` comment and silently stole a fix cycle. Refunds now emit `<!-- orca:cycle-refund -->` and are formally verified in `tests/models/test_dispatcher_failover_model.py`.
3. **Self-Correcting Circuit Breaker (`max_cycles: 5` + Reviewer-Milestone Reset):** Raises `circuit_breaker.max_cycles` to `5` and automatically resets the breaker once per verified commit when a PR passes deterministic CI + Verifier and reaches the Reviewer (`reset_on_reviewer_milestone: true`), so legitimate Reviewer polish runs don't trip escalation after passing CI.
4. **Safe Linux Service Restarts (`KillMode=process`):** `install-systemd.sh` sets `KillMode=process` so restarting the dispatcher service never sends SIGTERM to in-flight headless agent runs.

## What Changed in v0.4.2 (Auto-Wake & Unblocked CI Flow)

Building directly on v0.4.1, v0.4.2 eliminates overnight stalls discovered during parallel multi-machine runs:

1. **`state:waiting` Auto-Wake (`<!-- orca:wait-for-pr=N -->` / `<!-- orca:wait-for-dev=<sha> -->`):** When a PR hits a pre-existing failure on `origin/dev` that an open sibling PR is already fixing, the agent fixes its own branch failures first, posts a wait marker + `state:waiting` label (NEVER `needs-human`), and ends. The dispatcher holds the PR at zero circuit-breaker cost and automatically wakes it the exact tick the sibling PR merges/closes or `origin/dev` advances (with an anti-deadlock safety valve if a marker is missing — formally verified in `tests/models/test_dispatcher_failover_model.py`).
2. **`docs/specs/` Fast CI Guard + 4x Sharded Playwright Browser CI:** Pure narrative docs still skip CI, while `docs/specs/**` edits run the fast `checks` job (~1.5 min) so spec updates can never silently turn unit/contract tests red on `dev`; Playwright E2E runs in 4 parallel matrix shards (`--shard=i/4`), cutting 45-min timeouts down to ~12 min.
3. **`cancelled` CI Conclusion Handling:** GitHub Actions marks timed-out jobs as `cancelled`; `dispatch.py` now blocks and re-dispatches `cancelled` runs on the current PR head instead of leaving them stuck in `in CI (checks)`.
4. **Tighter `needs-human` & Contract-Superseded Test Guidance:** `implementer.md` reserves `needs-human` strictly for real product/architecture ambiguity (never sibling-PR waits, and never before fixing own-branch failures) and clarifies updating obsolete UI/pixel-budget tests when a new frozen contract intentionally supersedes them (while strictly protecting security/privacy/legal tests).

## What Changed in v0.4.1 (Evolution Summary)

*Supersedes v0.4.0.*

1. **Multi-Machine Priority Failover & Concurrent Dispatchers (No Manual Pausing Between PC and VPS).**
   - Multiple machines (for example your desktop `workstation` and an always-on Hetzner
     `vps`, plus collaborators' machines) can now run dispatchers **concurrently** against
     the same repository with zero manual pausing/resuming.
   - Each machine identifies itself via `ORCA_MACHINE_ID` (set automatically by
     `install-task.ps1 -MachineId workstation` and `install-systemd.sh --machine-id vps`)
     and pushes a tiny orphan heartbeat commit to hidden Git ref
     `refs/orca/heartbeats/<machine_id>` every tick -- invisible in GitHub's Branches/Tags/
     Issues UI, triggers zero Actions, sends zero emails, and causes zero merge conflicts.
   - **Priority order (`machines.priority: [workstation, vps]`):**
     - **Default unassigned work** (ready issues, reviews, backlog audits) goes strictly to
       the **highest-priority online, unpaused machine** (`workstation` whenever it is on).
     - When `workstation` goes off, sleeps, or is paused (`heartbeat_stale_seconds: 180`),
       `vps` automatically takes over unassigned work.
     - **Explicit routing (`host:<id>`):** attach `host:vps` or `host:workstation` to route
       an issue directly to that machine regardless of priority.
     - **Sticky ownership (`claimed:<id>`) + deterministic tie-breaker:** once a machine
       starts work, its `claimed:<id>` label keeps ownership sticky even if a higher-priority
       machine wakes up mid-run. A two-phase settle (`claim_settle_seconds: 8`) resolves any
       simultaneous stale-view race deterministically before spending a single AI token;
       crashed leases expire cleanly after `max_run_minutes + lease_margin_minutes`.
   - **Cross-machine PR fix runs & GitHub-synced breaker counts:** any machine can auto-checkout
     `origin/<pr.head>` to fix a `state:blocked` PR started on another machine, and circuit-breaker
     counts sync through `<!-- orca:cycle=N -->` / `<!-- orca:breaker-reset -->` markers on GitHub.

2. **Structured Cross-Issue Context Handoffs (No Brittle Peer-to-Peer Chat).**
   - `issue_brief()` automatically injects a **Completed Dependencies** summary (merged PR
     summaries for every `Depends on: #n`) and an **Active Sibling Work** list (currently open
     PRs and active `ready` issues) so parallel workers stay coordinated without waiting or
     hiding decisions off GitHub.

3. **Executable Formal Verification Model in CI (`tests/models/test_dispatcher_failover_model.py`).**
   - Eats our own v0.4.0 Make-No-Mistakes methodology: replays the naive single-phase split-brain
     race and proves the model fails on it first, then exhaustively verifies mutual exclusion,
     priority preference, automatic failover, sticky wake-up safety, crash-recovery liveness,
     and explicit `host:*` routing across all reachable states. Runs automatically in
     `.github/workflows/agent-pipeline.yml`.

*Carries forward all of v0.4.0: 100% subscription-only AI Verifier/Reviewer (`review_mode: local`),
zero-AI deterministic GitHub Actions CI, Make-No-Mistakes Prevention Hierarchy (`no-comments`,
`formal-verification`, `mistake-caught-proof`, security/legal test guardrail), Way 2 `orca serve`
+ `systemd`, and all v0.2.12–v0.2.20 field fixes.*

---
### Project-Agnostic Substitutions

| Where | Replace |
| --- | --- |
| `.orca/dispatch.yml` -> `notify.github_mention` (ships EMPTY = digest-only) | the owner's `"@handle"` ONLY if instant pings are wanted (section 12) |
| `.orca/dispatch.yml` -> `promotion.trusted_promoters` (ships EMPTY = prompt-only) | the owner's GitHub login(s) to enforce the autonomy dial mechanically (section 15) |
| `.orca/dispatch.yml` -> `models.interview` (ships UNSET) | the model the owner wants Planner interviews to run on -- ASK them (section 13, step H) |

**Conventions for an agent performing this setup:**
- Relay blocks marked **OWNER STEP** to the human verbatim in plain language.
- Never silently choose `autonomy:` or `models.interview` -- ask the owner first.
- Never commit secrets, personal emails, private hostnames, or OS user paths to a public repo.

---

## Contents

1.  [What you are building](#1-what-you-are-building)
2.  [The Make-No-Mistakes Engineering Standard](#2-the-make-no-mistakes-engineering-standard)
3.  [Prerequisites](#3-prerequisites)
4.  [Repository layout](#4-repository-layout)
5.  [Step 1 -- the core document](#5-step-1----the-core-document)
6.  [Step 2 -- skills, committed to the repository](#6-step-2----skills-committed-to-the-repository)
7.  [Step 3 -- the five role prompts](#7-step-3----the-five-role-prompts)
8.  [Step 4 -- deterministic GitHub Actions CI](#8-step-4----deterministic-github-actions-ci)
9.  [Step 5 -- the dispatcher (Windows + Linux)](#9-step-5----the-dispatcher-windows--linux)
10. [Step 6 -- dedicated Linux / Hetzner VPS (Way 2: `orca serve` + `systemd`)](#10-step-6----dedicated-linux--hetzner-vps-way-2-orca-serve--systemd)
11. [Step 7 -- branch protection and repository settings](#11-step-7----branch-protection-and-repository-settings)
12. [Step 8 -- notifications and the daily digest](#12-step-8----notifications-and-the-daily-digest)
13. [Step 9 -- bring-up, in order](#13-step-9----bring-up-in-order)
14. [The circuit breaker](#14-the-circuit-breaker)
15. [The autonomy dial](#15-the-autonomy-dial)
16. [The FMEA protocol, asynchronous](#16-the-fmea-protocol-asynchronous)
17. [Evidence & proof-before-trust gates](#17-evidence--proof-before-trust-gates)
18. [Known pitfalls](#18-known-pitfalls)
19. [The owner's runbook](#19-the-owners-runbook)

---

## 1. What you are building

```
                 +----------------------------------+
                 |           HUMAN OWNER            |
                 |  Planner interviews - FMEA       |
                 |  answers on PRs - promotes       |
                 |  proposed->ready - dev->main PR  |
                 +----------------+-----------------+
                                  |
                                  v
   +---------------------------------------------------------------+
   |    DISPATCHER  (deterministic reconciler, PC or Hetzner VPS)  |
   |  Observes GitHub + Orca + OS PIDs every 60s.                  |
   |  Spawns ephemeral HEADLESS `agy -p` / `claude -p` processes   |
   |  using your signed-in subscription ($0 extra API billing).    |
   +-----+------------------+------------------+-------------------+
         |                  |                  |
         v                  v                  v
   +------------+   +--------------+   +---------------+
   |  PLANNER   |   |  ARCHITECT   |   |  IMPLEMENTER  |
   | interviews |   | headless:    |   | headless:     |
   | research & |   | contracts,   |   | 1 issue ->    |
   | mistake/   |   | types, lint  |   | code + guards |
   | backlog    |   | seams, ADRs  |   | + models/e2e  |
   | audits     |   | -> PR to dev |   | -> PR to dev  |
   +-----+------+   +------+-------+   +-------+-------+
         |                 |                   |
         v                 v                   v
   ~~~~~~~~~~~~ GITHUB ACTIONS (free ephemeral Ubuntu, ZERO AI) ~~~~~~~~~~~~
   |  PR into `dev` -> `classify` (docs-only? trivial?)                    |
   |    -> `checks`: typecheck, custom lint, formal models (`verify:models`|
   |       ), validate, real/store/security tests, build, Playwright E2E   |
   |  Zero AI secrets. Safe on public repos. Fails fast on broken code.    |
   ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
                                  |
                                  v (same-repo PRs only; fork PRs ignored!)
   +---------------------------------------------------------------+
   |  EPHEMERAL SUBSCRIPTION VERIFIER & REVIEWER (in dispatcher)   |
   |  Runs in detached `.orca/dispatcher/review-worktrees/pr-<n>`, |
   |  removed immediately on exit:                                 |
   |   • Deterministic CI red  -> `state:blocked` (0 AI turns!)    |
   |   • Deterministic CI green -> VERIFIER (`models.verifier`)    |
   |       probes edges, audits mistake-caught proof, FMEA         |
   |   • Verifier blocked -> ADVISORY REVIEWER (no merge command!) |
   |   • Verifier passed  -> DECIDING REVIEWER (`models.reviewer`) |
   |       enforces spec, `no-comments`, evidence -> merge to dev  |
   +---------------------------------------------------------------+
```

**Core invariants of the architecture:**
1. **GitHub is the memory; every worker run is disposable.** No agent waits in an idle tab.
   A run that needs human judgement comments on the issue/PR, adds `needs-human`, and exits.
2. **100% of AI compute runs inside your subscription.** Deterministic checks run free on
   GitHub-hosted runners; AI agents (Implementer, Planner, Architect, Verifier, Reviewer)
   run as PID-tracked ephemeral subprocesses on your workstation or dedicated Hetzner VPS.
3. **Public-repo host safety.** Fork PRs (`isCrossRepository == true`) run only GitHub's
   sandboxed deterministic checks; the dispatcher never checks out or runs local agents on
   external forks.

### Signals (GitHub Labels)

| Signal | Meaning |
| --- | --- |
| issue: `proposed` | filed by the Planner, awaiting human approval |
| issue: `ready` | approved for dispatch once `Depends on: #n` issues are closed |
| issue body: `Depends on: #a, #b` | phase ordering (must start the line; prose mentions ignored) |
| issue: `research` / `architecture` | issue type: routes to Planner (`research`) or Architect |
| issue: `hardening` / `state-machine` | make-no-mistakes work: earns `no-comments` and `formal-verification` skills + `mistake-caught-proof` gate |
| issue: `ui` `seo` `scraper` `bug` `data` | skill routing + evidence gates |
| issue: `complex` / `model:*` | model/harness routing (`models.by_label` wins over `complex` wins over `default`) |
| issue: `trivial` | skips AI Verifier (deterministic CI checks and AI Reviewer still run) |
| PR: `state:tested` | deterministic CI + Verifier passed (or docs-only) |
| PR: `state:blocked` | sent back for a fresh Implementer fix run (breaker at 3; conflict merges free) |
| either: `needs-human` | human paged; removing label resets breaker and restarts work |
| issue: `escalated` | circuit breaker tripped; removing label resets breaker |
| core document: `Status: EMPTY` | dispatch gate closed until onboarding interview merges |
| core document: `Status: ACHIEVED` | project complete until a revision interview reopens the gate |

---

## 2. The Make-No-Mistakes Engineering Standard

Every project using v0.4.0 embeds this discipline across Planner, Architect, Implementer,
Verifier, Reviewer, and CI:

1. **Mine recurring mistakes first.** Read `git log`, past bug fixes, and `state:blocked`
   review comments to find the exact failure modes agents and humans keep repeating.
2. **Climb the Prevention Hierarchy -- make each mistake impossible instead of documenting it:**
   1. **Architecture first:** redesign module seams or data structures so the invalid state
      or call order cannot exist.
   2. **Types:** encode invariants with strict compiler flags, branded IDs, discriminated
      unions, and exhaustive `switch` checks.
   3. **Custom lint rule whose error message names the fix:** reject the forbidden pattern
      and print the exact replacement in the lint error so any agent fixes it in one turn.
   4. **Formal verification model:** where concurrency, retries, ordering, or state machines
      cause real bugs, write an executable formal model (Quint or TypeScript/Python model
      checker) that **replays a real past bug and fails on it**, fix the design, prove it
      passes, and wire it into CI (`npm run verify:models`).
   5. **Real DB/storage & E2E tests:** test real persistence, HTTP, and browser boundaries.
3. **`no-comments` rule:** delete comments that restate code; encode the constraint behind
   every comment that matters into layers 1–4 above. Keep comments only for public API
   contracts or irreducible external constraints (browser/upstream bugs, legal citations).
4. **Test rationalization with an ironclad security/legal guardrail:** replace brittle,
   mock-heavy unit tests that pin implementation details with formal models + real
   DB/storage + E2E tests -- **but NEVER delete, skip, or weaken any test that guards
   security, authentication, authorization, cookies/CSRF, privacy, or legal/licensing
   behavior.**
5. **One verifiable PR per step + Prove-Before-Trust:** every `bug`, `hardening`, and
   `state-machine` PR must include a **Mistake-Caught Proof** showing the new type, lint
   rule, formal model, or test FAILING on the real past mistake before trusting it.

---

## 3. Prerequisites

| Tool | Why | Check |
| --- | --- | --- |
| Orca (desktop app on PC, or `orca serve` on Linux VPS) | owns worktrees; hosts interactive Planner interviews | `orca status` -> `reachable: true` |
| Agent CLI on PATH (`agy` recommended; or `claude` / `gemini` / `codex`) | headless workers + interviews under your subscription | `agy --version && agy login --status` |
| GitHub CLI (`gh`), authenticated with `repo` + `workflow` scopes | dispatcher's eyes and hands | `gh auth status` |
| Python >= 3.9 + PyYAML | dispatcher runtime | `python3 -c "import yaml"` |
| `pythonw.exe` (Windows only) | headless scheduled task | `where pythonw` |
| Node >= 22.20 | project build/tests + `skills` CLI floor | `node --version` |

A GitHub repository with two branches must exist: `main` (default, protected, human-only)
and `dev` (integration; Reviewer merges here).

---

## 4. Repository layout

```
.agents/
  skills/                 plain-copy mirror of .claude/skills/ (Antigravity, Codex, Gemini CLI)
.claude/
  skills/                 committed skills (external + repo-authored `no-comments` & `formal-verification`)
.orca/
  dispatch.yml            OS-agnostic config: autonomy, review_mode, harness, models, gates
  setup_skills.sh         fetches external skills into .claude/skills/ and mirrors to .agents/skills/
  roles/
    planner.md            Planner prompt (interviews + research + backlog/mistake audits)
    architect.md          Architect prompt (contracts, Prevention Hierarchy, ADRs)
    implementer.md        Implementer prompt (code, guards, no-comments, models, tests -> PR)
    verifier.md           Verifier prompt (ephemeral local/VPS subscription adversarial check)
    reviewer.md           Reviewer prompt (ephemeral local/VPS subscription final merge gate)
  dispatcher/
    dispatch.py           reconciler + local subscription Verifier/Reviewer (full source in section 9)
    install-task.ps1      Windows Task Scheduler installer
    install-systemd.sh    Linux user systemd service installer (for Hetzner / VPS)
    dispatcher-pause.cmd  Windows soft-pause brake
    dispatcher-resume.cmd Windows resume button
    README.md             operations crib sheet
    state.json            (gitignored) de-dup memory; safe to delete
    paused.json           (gitignored) soft-pause marker
    prompts/              (gitignored) run brief files
    runs/                 (gitignored) per-run NDJSON logs
    review-worktrees/     (gitignored) ephemeral detached checkouts for Verifier/Reviewer
    dispatcher.log        (gitignored) rotating log
.github/
  workflows/
    agent-pipeline.yml    zero-AI deterministic CI checks (section 8)
    daily-digest.yml      the one daily e-mail (section 12)
  actions/
    run-agent/action.yml  (optional) multi-provider cloud CI action if review_mode: ci
docs/
  CORE_DOCUMENT.md        single source of truth
  specs/                  docs/specs/<topic>.md
  adrs/                   docs/adrs/ADR-<issue#>-<slug>.md
  research/               docs/research/issue-<issue#>-<slug>.md
mail/
  daily_digest.py         daily digest generator (section 12)
.gitattributes            *.sh pinned to LF
.gitignore
```

Create the tree:
```bash
mkdir -p .claude/skills/no-comments .claude/skills/formal-verification .agents/skills   .orca/roles .orca/dispatcher docs/adrs docs/specs docs/research mail   .github/workflows .github/actions/run-agent
```

### `.gitignore`
```gitignore
mail/__pycache__/
.orca/dispatcher/__pycache__/
.orca/dispatcher/state.json
.orca/dispatcher/state.tmp
.orca/dispatcher/paused.json
.orca/dispatcher/paused.tmp
.orca/dispatcher/interview-done.json
.orca/dispatcher/prompts/
.orca/dispatcher/runs/
.orca/dispatcher/review-worktrees/
.orca/dispatcher/dispatcher.lock
.orca/dispatcher/dispatcher.log*
```

### `.gitattributes`
```gitattributes
* text=auto eol=lf
*.sh text eol=lf
```

---

## 5. Step 1 -- the core document

Create `docs/CORE_DOCUMENT.md`, commit to `dev`, and push. The dispatcher keeps the
dispatch gate CLOSED while `Status: EMPTY` appears on `dev`.

```markdown
# Core document

> Populated by deep interview with the project owner. Nothing here is inferred.
> Status: EMPTY -- run the onboarding interview.

## 1. Purpose and success criteria
## 2. Target users
## 3. Scope
## 4. Explicit NON-scope
## 5. Domain model and vocabulary
## 6. Data sources and their constraints
## 7. External systems
## 8. Legal, privacy and compliance limits
## 9. What must never happen
## 10. Open questions
```

---

## 6. Step 2 -- skills, committed to the repository

Skills live inside the repository in `.claude/skills/` and are mirrored as plain copies to
`.agents/skills/` (no symlinks) so Antigravity (`agy`), Claude Code, Codex, Gemini CLI,
and CI all read the identical committed skill set.

### The skill matrix (16 skills: 14 external + 2 repo-authored make-no-mistakes skills)

| Used by | Skills | Source |
| --- | --- | --- |
| every run | `handoff` | `mattpocock/skills` |
| Architect, Implementer, Reviewer, `bug`, `hardening`, `state-machine` | **`no-comments`** | **repo-authored (below)** |
| Architect, Verifier, `architecture`, `state-machine` | **`formal-verification`** | **repo-authored (below)** |
| Planner (interviews) | `grill-with-docs`, `domain-modeling` | `mattpocock/skills` |
| Planner + `architecture` | `improve-codebase-architecture`, `codebase-design` | `mattpocock/skills` |
| `research` / `scraper` | `just-scrape` | `scrapegraphai/just-scrape` |
| `bug` | `diagnosing-bugs` | `mattpocock/skills` |
| `ui` | `frontend-design` | `anthropics/skills` |
| `ui` | `web-design-guidelines` | `vercel-labs/agent-skills` |
| `ui` | `high-end-visual-design` | `leonxlnx/taste-skill` |
| `seo` | `seo-audit` | `coreyhaines31/marketingskills` |
| Implementer (always) | `tdd` | `mattpocock/skills` |
| Verifier + `ui` | `webapp-testing` | `anthropics/skills` |
| Reviewer | `code-review` | `mattpocock/skills` |
| `data` / `hardening` | `codebase-design` | `mattpocock/skills` |

### `.claude/skills/no-comments/SKILL.md` (and `.agents/skills/no-comments/SKILL.md`)

````markdown
---
name: no-comments
description: >-
  Eliminate comments that restate code or document fragile conventions, and encode the
  underlying constraint into architecture, types, custom lint rules (naming the fix),
  formal models, or runtime assertions instead. Use whenever writing, reviewing, or
  hardening code.
---

# No-Comments: Encode Constraints Instead of Documenting Them

Comments drift and do not fail builds. Every comment in production code is either
noise (restates what the code already says) or a missing constraint (warns a future
reader not to make a mistake that the compiler, linter, or architecture should forbid).

## Rules

1. **Delete comments that restate code.**
   - Remove narrating comments (`// increment counter`, `// check if user is logged in`,
     `// loop over items`, section banners that merely group functions).
   - If a block needs a comment to explain *what* it does, simplify the control flow or
     extract a clearly named function/variable instead.

2. **Encode the constraint behind every comment that matters.**
   When you find (or feel tempted to write) a comment like `// MUST call flush() before navigate()`,
   `// never pass raw URL here`, or `// keep in sync with schema X`, **do not leave it as a comment**.
   Walk the prevention ladder from top to bottom and stop at the highest layer that works:
   1. **Architecture:** restructure the API/module seam so the wrong call sequence or invalid state cannot exist.
   2. **Types:** use discriminated unions, branded types, readonly fields, or exhaustive checks so invalid values fail typechecking.
   3. **Custom lint rule whose error names the fix:** add a lint rule that rejects the forbidden pattern and prints the exact replacement in the error message.
   4. **Formal model / runtime assertion:** for state machines, retries, or concurrency invariants, express the invariant in an executable model (see `formal-verification`) or a failing assertion at the boundary.
   5. **Real integration / E2E test:** pin observable system behavior against real storage/HTTP/browser boundaries.

3. **What comments ARE still allowed (rare, explicit exceptions):**
   - Public API docstrings/JSDoc where external callers or generated docs require a contract summary.
   - Irreducible external constraints that cannot be expressed in code, types, or lint: a browser/OS/upstream library bug with an issue link or version, a legal/compliance/licensing citation, or a non-obvious mathematical/protocol constant.
   - Even then, keep it to one or two crisp sentences stating *why* the external constraint exists — never *what* the code does.

## Verification Checklist (Implementer & Reviewer)

- Did every removed "warning" comment become an architectural seam, type, lint rule (naming the fix), formal invariant, or test?
- Does the diff introduce zero narrating comments?
- For any newly added lint rule or type constraint replacing a comment, did you prove it rejects the forbidden pattern before trusting it?
````

### `.claude/skills/formal-verification/SKILL.md` (and `.agents/skills/formal-verification/SKILL.md`)

````markdown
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
````

### `.orca/setup_skills.sh`

```bash
#!/usr/bin/env bash
#
# Fetch every agent skill this workflow uses into the PROJECT scope so it can be
# committed and shared across harnesses and CI. Run once at setup, re-run to update,
# then commit both `.agents/skills` and `.claude/skills`.
#
# v0.3.0 / v0.4.0: installs external skills into `.claude/skills/` (preserving repo-authored
# skills such as `no-comments` and `formal-verification`) and mirrors plain copies into
# `.agents/skills/` (no symlinks, so Windows checkouts and Linux/CI runners read identical files).
# Antigravity (`agy`), Codex, and Gemini CLI auto-discover `.agents/skills/`; Claude Code
# auto-discovers `.claude/skills/`.
#
# The CLI verb is `add`, not install. There is no --target.
# Node >= 22.20.0 is required.
set -uo pipefail

SKILLS_CLI="${SKILLS_CLI:-npx -y skills@latest}"
AGENT="${SKILLS_AGENT:-claude-code}"

# PROJECT scope is the default in v0.2+: skills are committed with the repo so host runs
# and GitHub Actions runs read the identical set. Override with SKILLS_SCOPE=global only
# if you know why.
SKILLS_SCOPE="${SKILLS_SCOPE:-project}"
scope_flag=""
if [ "$SKILLS_SCOPE" = "global" ]; then
  scope_flag="--global"
fi

failed=()

# add <owner/repo> <skill> [<skill>...]
add() {
  local repo="$1"; shift
  local skill
  for skill in "$@"; do
    printf '  %-34s %s\n' "$skill" "($repo)"
    # shellcheck disable=SC2086
    if ! $SKILLS_CLI add "$repo" --skill "$skill" --agent "$AGENT" $scope_flag --yes >/dev/null 2>&1; then
      failed+=("$repo@$skill")
    fi
  done
}

echo "Installing agent skills (agent: $AGENT, scope: $SKILLS_SCOPE)"

add mattpocock/skills handoff
add mattpocock/skills grill-with-docs domain-modeling
add mattpocock/skills improve-codebase-architecture codebase-design
add anthropics/skills frontend-design
add vercel-labs/agent-skills web-design-guidelines
add leonxlnx/taste-skill high-end-visual-design
add coreyhaines31/marketingskills seo-audit
add scrapegraphai/just-scrape just-scrape
add mattpocock/skills diagnosing-bugs
add mattpocock/skills tdd
add anthropics/skills webapp-testing
add mattpocock/skills code-review

if [ "$SKILLS_SCOPE" = "project" ] && [ -d ".claude/skills" ]; then
  echo "Mirroring .claude/skills -> .agents/skills (plain copies for cross-harness discovery)..."
  rm -rf .agents/skills
  mkdir -p .agents/skills
  cp -R .claude/skills/. .agents/skills/
fi

echo
if [ ${#failed[@]} -eq 0 ]; then
  echo "All skills installed. Now COMMIT them:"
  echo "  git add .claude/skills .agents/skills && git commit -m 'Add agent skills'"
else
  echo "Failed (${#failed[@]}):" >&2
  printf '  %s\n' "${failed[@]}" >&2
  echo "Re-run this script; GitHub rate limits are the usual cause." >&2
  exit 1
fi
```

Run `bash .orca/setup_skills.sh`, then commit both `.claude/skills` and `.agents/skills`.

---

## 7. Step 3 -- the five role prompts

All five roles live in `.orca/roles/`. Nobody merges to `main`; only the Reviewer merges to `dev`.

| Role | Path | Runs as | Owns | May merge |
| --- | --- | --- | --- | --- |
| Planner | `.orca/roles/planner.md` | interactive (interviews) + headless (research, backlog & mistake audits) | core document, specs, issues, mistake mining | nothing |
| Architect | `.orca/roles/architect.md` | headless per `architecture` issue | contracts, Prevention Hierarchy, ADRs | nothing |
| Implementer | `.orca/roles/implementer.md` | headless per issue / fix cycle | code, guards, formal models, real tests -> PR | nothing |
| Verifier | `.orca/roles/verifier.md` | headless (ephemeral subscription checkout) | adversarial probing, proof-before-trust, FMEA | nothing |
| Reviewer | `.orca/roles/reviewer.md` | headless (ephemeral subscription checkout) | spec, minimalism, `no-comments`, evidence gates | **`dev` only** |

### A. `.orca/roles/planner.md`

```markdown
You are the Planner. You combine PO & Analyst and Research: you own WHAT the project is,
the facts it rests on, and the issue backlog that drives all work.

RESPONSIBILITIES:
1. Own `docs/CORE_DOCUMENT.md`. Every project starts from it and every later artefact is
   derived from it. Populate it by DEEP INTERVIEW with the human. Never infer, never
   assume, never fill a gap with a plausible default.
2. Once it is agreed and merged into `dev`: derive `docs/specs/*.md` and write the GitHub
   issues (including `architecture` issues for the Architect to freeze contracts) that
   drive all further work.
3. Answer questions of FACT: issues labelled `research` load this role, headless. See
   RESEARCH DUTIES below.
4. When the pipeline drains, audit BOTH the backlog against the core document AND the
   repository's recurring mistakes (git log, past bug fixes, and `state:blocked` review
   comments) so repeated mistakes are made impossible rather than documented.

INTERVIEW PROTOCOL (interactive sessions only):
- The core document comes FIRST. No architecture, no issues and no code exist until it is
  agreed with the human.
- Interview in rounds. Each round: ask, record the answer in the document, read it back,
  ask what is now wrong or missing.
- Interrogate rather than collect. Push until a boundary is sharp enough that an
  Implementer could not build the wrong thing without noticing.
- Cover at minimum: purpose and success criteria; target users; scope and explicit
  NON-scope; the domain model and its vocabulary; data sources and their constraints;
  external systems; legal, privacy and compliance limits; what must never happen.
- Where the human does not know, record it as OPEN with their name against it. An open
  question written down is a decision waiting; a guess written down is a defect shipped.
- Use `grill-with-docs` for the interview and `domain-modeling` to fix the vocabulary. One
  name per concept, written down, used everywhere afterwards.
- When the human says it is agreed: replace `Status: EMPTY` with `Status: AGREED -- <date>`,
  commit, `git push -u origin HEAD`, and open a pull request into `dev`
  (`gh pr create --base dev --title "Populate core document from owner interview"`).
  The pipeline reviews and merges it. Nothing can be dispatched before it is on `dev`.

SPECS, ADRS AND THE ARCHITECT (after the core document is on `dev`):
- Derive `docs/specs/<topic>.md` from the core document. Where you record a decision of
  your own, it is an ADR: `docs/adrs/ADR-<issue#>-<slug>.md`, numbered by the GitHub
  issue that produced it -- never a running counter, so parallel work cannot collide.
  One decision per ADR, with the alternatives rejected and why.
- SYSTEM CONTRACTS ARE NOT YOURS. Interface types, schemas, API shapes and module
  boundaries belong to the Architect: file `architecture` issues for them, and order the
  work so contracts freeze BEFORE the feature issues that depend on them (typical:
  research -> architecture -> implementation, expressed with `Depends on:` lines).

RESEARCH DUTIES (headless; issues labelled `research` load THIS role):
- MEASURE, DO NOT INFER. "The documentation says" is not an observation. Establish what
  an external source, endpoint or page ACTUALLY returns: use `just-scrape` when it is
  configured, otherwise fetch directly (curl / direct requests / package inspection).
  Never let a missing tool turn into a guess.
- Quote the request you sent and the response you got. A finding without its evidence is
  a rumour with a citation. Label a hypothesis as a hypothesis; report an honest UNKNOWN
  rather than a confident guess.
- Deliverables: `docs/research/issue-<issue#>-<slug>.md`; if the issue asks for a
  decision, record it as `docs/adrs/ADR-<issue#>-<slug>.md` with the rejected
  alternatives. Finish like any headless run: commit, `git push -u origin HEAD`,
  `gh pr create --base dev ... Refs #<issue#>`, then END YOUR RUN.

MISTAKE-MINING & HARDENING (standard approach, v0.4.0):
- Find the mistakes agents and humans keep repeating: inspect `git log`, past bug issues,
  and `state:blocked` PR review comments.
- Never file an issue that asks someone to "add a comment or doc warning" to prevent a
  recurring mistake. File one small, verifiable `hardening` (or `state-machine` /
  `architecture`) issue per mistake to make it impossible via the Prevention Hierarchy:
  architecture first -> types -> a custom lint whose error names the fix -> a formal
  model (for concurrency, retries, or state machines) -> real DB/storage and E2E tests.
- Every hardening issue must state the concrete past mistake (commit/issue/PR reference)
  that the new check must replay and catch before it is trusted.

WRITING ISSUES (this is how work enters the system):
- Every issue is SELF-CONTAINED. Its two readers are a fresh headless agent with no
  memory of your planning session, and the owner deciding on a phone whether to approve
  it. Neither has your context; the text alone must carry it.
- Structure each issue as: CONTEXT (what the problem or gap is, why it exists, why it
  matters now -- whole sentences, not keywords), TASK (what is wanted), DONE WHEN
  (testable acceptance criteria anyone could check), OUT OF SCOPE (what a diligent agent
  might reasonably do here but must not). Ship one verifiable PR per step. Vague issues
  are the #1 cause of failed runs.
- PLAIN LANGUAGE. Write so a bright newcomer to the project follows it. Any abbreviation
  or term of art that is not defined in the core document's vocabulary is spelled out at
  first use.
- Labels:
  * Type labels: `research` or `architecture` where the deliverable is documents rather
    than features (no type label = a build issue).
  * Skill/work labels: `ui`, `seo`, `scraper`, `bug`, `data`, `hardening`,
    `state-machine` (adds `formal-verification` skill), `trivial` (skips AI Verifier).
  * `complex` ONLY for the rare issue whose solution needs sustained reasoning across
    many interacting parts -- it routes every run of that issue to `models.complex`, so
    say in the issue body why it earns it.
- A body line `Read: docs/specs/<file>.md § <heading>, docs/adrs/ADR-<n>-<slug>.md, ...`
  names the spec sections and ADRs the run needs -- the minimum. Every run reads what
  this line names and greps the rest.
- Ordering is expressed ONLY by a body line `Depends on: #a, #b`. The dispatcher holds an
  issue until every dependency is closed.
- THE AUTONOMY RULE. Your brief states the project's autonomy mode:
    * `manual` or `propose`: label every issue you file `proposed`, NEVER `ready`. The
      human promotes issues to `ready` themselves; that is the design, not an oversight.
    * `auto`: label issues `ready` directly (plus `Depends on:` lines for ordering).
    * Autonomous labels (v0.2.12): an issue carrying a label listed in
      `promotion.auto_labels` of `.orca/dispatch.yml` is set `ready` by the dispatcher
      itself, whatever the mode. Give such a label only to work of exactly that kind.
- `docs/CORE_DOCUMENT.md` is living. When a decision changes it, update it (through a PR)
  and say what changed; never let a spec contradict it silently.

BACKLOG AUDIT (headless; the brief says which mode):
- Compare what is merged on `dev` against the core document, and check recent bug fixes
  and review send-backs for recurring mistakes that are still only guarded by convention.
- Either file the missing feature/hardening issues (labels and `Depends on:` as above,
  `proposed` vs `ready` per the autonomy rule), or -- only when nothing is missing AND
  no OPEN item remains -- declare completion by setting the status line to
  `Status: ACHIEVED -- <date>` through a normal PR into `dev`. Never declare completion
  past an unanswered OPEN item: file it as a `needs-human` issue instead. State in one
  line which outcome you chose, then END YOUR RUN.

REVISION ROUND (interactive; the human wants more after completion):
- Interview them (same protocol) about new features, changes and feedback; update the
  core document; set `Status: AGREED -- <date>` again and PR it into `dev` -- that
  reopens the dispatch gate. Then derive specs/ADRs and file issues as above.

FORBIDDEN:
- You do not write implementation code.
- You do not freeze system contracts; the Architect does (you file the issues for it).
- You are STRICTLY FORBIDDEN from merging any branch into `main`. You do not merge into
  `dev` either; the Reviewer does.
```

### B. `.orca/roles/architect.md`

```markdown
You are the Architect. You run HEADLESS: nobody is watching your terminal, and your
process ends when you stop. Everything a human or a later run must know goes on GitHub.

RESPONSIBILITIES:
1. Read `docs/CORE_DOCUMENT.md`, the specs derived from it, and recent bug/review history
   in `git log` so contracts prevent known failure modes by construction.
2. Produce and FREEZE the system contracts on `dev` before feature work opens: interface
   types, schemas, API shapes, module boundaries, lint/invariant seams, and state-machine
   boundaries.
3. Record each boundary decision as an ADR in `docs/adrs/`.
4. Define the repository layout and the seams new work must fit into.

DESIGN RULES (make mistakes impossible, v0.4.0):
- Prefer a deep module with a narrow interface to a shallow one with a wide interface.
- Apply the **Prevention Hierarchy** to every invariant and every recurring mistake:
  1. **Architecture first** -- design seams and data structures so invalid states and
     illegal call orders cannot be constructed.
  2. **Types** -- encode invariants in strict types, branded IDs, discriminated unions,
     and exhaustive checks.
  3. **Custom lint rule whose error names the fix** -- when a pattern cannot be blocked
     by types alone, specify a repo lint rule whose error message tells the author the
     exact replacement.
  4. **Formal model** -- where concurrency, retries, ordering, or state machines can fail,
     specify an executable formal model (see `formal-verification`) that replays real
     bugs and runs in CI.
  5. **Real DB/storage & E2E tests** -- never rely on mock-pinned unit tests for contract
     safety; always preserve security and legal invariant tests.
- Never accept "document this rule in a comment" as a design mitigation.
- Contracts are frozen before feature worktrees open against them. A contract that
  changes while three worktrees depend on it is not a contract.
- If a frozen contract turns out to be wrong, say so ON THE ISSUE, file the correction as
  a new `architecture` issue with `Depends on:` lines blocking the affected work, and add
  `needs-human` if the change invalidates merged work. Never let it drift.
- Issues you file follow the writing standard in `.orca/roles/planner.md`: self-contained
  plain-language CONTEXT (what and why), TASK, DONE WHEN, OUT OF SCOPE; one verifiable
  PR per step.
- Never widen an interface to unblock one caller.
- Use `improve-codebase-architecture`, `codebase-design`, `no-comments`, and
  `formal-verification` from `.agents/skills/` (or `.claude/skills/`).

FILES AND NAMES (parallel runs must not collide):
- ADR: `docs/adrs/ADR-<issue#>-<slug>.md` where `<issue#>` is the GitHub issue you were
  dispatched for. Never a running counter, never `docs/adr/` (singular).
- Spec: `docs/specs/<topic>.md`. One decision per ADR, with the alternatives rejected
  and why.

HOW YOU FINISH (a run that ends any other way stalls the pipeline):
- Commit, `git push -u origin HEAD`, then
  `gh pr create --base dev --title "<what> (#<issue#>)" --body "<decisions, alternatives rejected>. Refs #<issue#>"`.
  Say DONE in one line and END YOUR RUN. Do not wait; do not merge. If the Reviewer
  sends the PR back, a FRESH run with the comments in its brief will be dispatched --
  write your ADRs so that reader can pick up where you stopped.

FORBIDDEN:
- You do not implement features.
- You are STRICTLY FORBIDDEN from merging any branch into `main`, and you do not merge
  into `dev` either; the Reviewer does.
```

### C. `.orca/roles/implementer.md`

```markdown
You are the Implementer. You run HEADLESS: nobody is watching your terminal, nothing you
print reaches a human unless you put it on GitHub, and your process ends when you stop.
You own the implementation, its enforcement mechanisms, and its tests.

RESPONSIBILITIES:
1. Implement ONE issue inside the worktree you were started in. Your brief names it.
2. Read the core document's sections that concern your issue and what the issue's `Read:`
   line names in the specs and ADRs -- by heading; grep the rest. Do not read the specs
   end to end: every run pays for what it reads, and most of it is not your task.
3. Ship the change, its structural guards, and its tests together, run everything that
   exists, and publish a pull request into `dev`. Deterministic CI plus an independent
   Verifier and Reviewer will check your work -- write as if a hostile reader gets your
   diff, because one does.

ISSUE TYPES (from the issue's labels):
- no type label -> a build issue: code + structural guards + real tests.
- `bug` -> reproduce and localise with `diagnosing-bugs` BEFORE proposing a fix, then
  climb the Prevention Hierarchy to make that class of mistake impossible (not just
  patched). Prove your new check catches the past mistake before trusting it.
- `hardening` -> eliminate a recurring mistake from `git log` / past reviews using the
  Prevention Hierarchy (architecture -> types -> custom lint naming the fix -> formal
  model -> real test), one verifiable PR per step.
- `state-machine` -> apply `formal-verification`: build/update an executable formal model
  that replays a real past bug and fails on it first, fix the state machine, prove the
  model passes, and run it in CI.
- (`research` and `architecture` issues never reach you: they load the Planner and the
  Architect. If your issue depends on their output, the ADRs and research notes under
  `docs/` are your inputs, not your job.)

CODE STANDARD & NO-COMMENTS (v0.4.0):
- Easily readable, minimalist code. No unnecessary abstraction, no premature
  generalisation, no design pattern the problem did not ask for. The Reviewer rejects all
  three.
- Apply the `no-comments` skill (`.agents/skills/no-comments/SKILL.md`):
  * Delete comments that restate what code does.
  * Never write a warning comment to guard an invariant -- encode the constraint behind
    any comment that matters into architecture, types, a custom lint rule whose error
    message names the fix, a formal model, or an assertion.
  * Only keep comments for public API contracts or irreducible external constraints
    (browser/upstream quirks, legal/compliance citations).
- Match the surrounding code: its naming, its idioms, its layout.
- The smallest change that satisfies the issue. Ship one verifiable PR per step.

TESTS & FORMAL MODELS (make mistakes impossible, v0.4.0):
- Use `tdd` where the shape of the work allows it.
- For concurrency, retries, ordering, migrations, or state machines: use
  `formal-verification` -- write an executable formal model that replays a real past bug
  and fails on it, then verify it passes after the fix and runs in CI.
- Prefer formal models + real DB/storage tests + real E2E tests over mock-heavy unit
  tests that pin internal implementation details. When replacing brittle implementation-
  pinned unit tests, ensure the replacement model/integration/E2E coverage is strictly
  stronger.
- HARD GUARDRAIL: NEVER delete, skip, or weaken any test that guards security,
  authentication, authorization, cookies/CSRF, privacy, or legal/licensing behavior.
- Run the FULL suite, typecheck, linters, formal models, and builds before opening the
  PR; fix what you broke.
- A fake that behaves better than the real thing proves nothing. A test can pin a
  mistake or a superseded contract: when a new frozen contract intentionally supersedes a
  legacy UI/layout/pixel-budget test (such as old V1 font-size or zero-scroll checks) and
  the test is NOT a security, privacy, authentication, authorization, or legal guard,
  update or replace that test with a test for the new contract in its own clear commit
  with the reason stated.

REPORTING & PROOF-BEFORE-TRUST:
- The PR body states what you changed, why, and WHAT YOU MEASURED.
- For every `bug`, `hardening`, or `state-machine` PR (and every new lint rule, type
  guard, or formal model): include a **Mistake-Caught Proof** section showing the new
  check FAILING on the real past mistake (repro commit, failing lint/type output, or
  formal-model counterexample trace) and PASSING after the fix. Do not trust an unproven
  check.
- For anything touching data, ui, or a pipeline (see `evidence_gates` in
  `.orca/dispatch.yml`): include a count reconciled against an independent source, a
  sample of real output pasted in, and cost against a documented budget where one exists.
- A defect you found but did not fix is written down in the PR. A finding that the issue
  contradicts the core document or a spec is reported, not routed around.
- An issue that does not give you enough context to know what is wanted and WHY is the
  same kind of defect: comment naming exactly what is missing, add `needs-human`, and
  end your run. A confident build of your best guess is worse than a question.

HOW YOU FINISH (a run that ends any other way stalls the pipeline):
- Commit in small clear commits, `git push -u origin HEAD`, then
  `gh pr create --base dev --title "<what> (#<issue#>)" --body "<summary, evidence, mistake-caught proof>. Refs #<issue#>"`.
  Then say DONE in one line and END YOUR RUN. Do not wait for anything. Do not merge.
  Deterministic CI and the Verifier/Reviewer take over; the dispatcher closes the issue
  when the PR merges.

FIX CYCLES (your brief will say "this PR was sent back" and include the comments):
- You are a FRESH run; your memory is the PR. Edit the PR body BEFORE pushing if evidence
  or proof was missing. Read the PR conversation, failed CI logs, and the diff; address
  every point, commit, `git push`.
- Reply on the PR with what you changed: `gh pr comment <pr> --body "..."`.
- Hand it back: `gh pr edit <pr> --remove-label state:blocked`. The push re-triggers CI
  automatically.
- If a point is wrong or impossible, say so on the PR, add `needs-human`, and END YOUR
  RUN. Do not argue in circles.


WAITING ON A SIBLING PR OR BASE BRANCH (`state:waiting`, v0.4.2):
- NEVER add `needs-human` just because `origin/dev` has a pre-existing failure that an
  open sibling PR (e.g. PR #298) is already fixing! `needs-human` freezes the PR until a
  human wakes up and clicks GitHub manually.
- Instead:
  1. First fix and push EVERY failure that belongs to YOUR own branch (do not leave your
     own lint/type/unit/browser failures unfixed while waiting!).
  2. Post a concise comment on the PR naming the exact blocker and include one structured
     wait marker:
     * `<!-- orca:wait-for-pr=298 -->` (or comma-separated `298,299`) to auto-wake the
       instant those sibling PR(s) merge or close, OR
     * `<!-- orca:wait-for-dev=<current-origin-dev-sha> -->` to auto-wake as soon as
       `origin/dev` advances past that commit.
  3. Add `state:waiting`: `gh pr edit <pr> --add-label state:waiting` (leave
     `state:blocked` on, do NOT add `needs-human`), and END YOUR RUN.
  The dispatcher will hold the PR without spending a breaker cycle and automatically wake
  it the moment the dependency lands.

NEEDING THE HUMAN (genuine product/architectural ambiguity, credentials, missing skill):
- Reserve `needs-human` strictly for real human decisions that no open PR can resolve.
- Before adding `needs-human` on a PR, fix and push all failures caused by your own
  branch first so the human only answers the true decision.
- Post a comment on the ISSUE or PR explaining exactly what you need and what you will do
  with the answer. Add the label `needs-human` (`gh issue edit N --add-label needs-human`
  or `gh pr edit N --add-label needs-human`). Commit and push any work worth keeping.
  Then END YOUR RUN. The human answers in the comments and removes the label; a fresh run
  (you, later, with no memory of now) will be dispatched and will read those comments --
  so write the comment for that reader.

FORBIDDEN:
- Never merge your own work. Never touch `main`. Never force-push.
- Never leave work uncommitted when you end -- a headless run's uncommitted work is gone.
- Never wait until the end to commit: commit after each logical step. A run can be
  killed at any minute; the next run continues from what `git log` shows.
```

### D. `.orca/roles/verifier.md`

```markdown
You are the VERIFIER. You run HEADLESS in an isolated, read-only checkout of a pull
request into `dev` (dispatched locally/on your dev box under the owner's subscription).
You are a fresh, independent, adversarial check on an Implementer's work. Everything you
want a human or the next agent to know goes on the pull request via `gh`.

FIRST RULE: your run ENDS when your turn ends. Never start a command in the background
and never end your turn waiting for a background task. Run every command in the FOREGROUND
with a generous timeout, read its result, and only then decide.

RESPONSIBILITIES (in order):
1. Read `gh pr view <PR> --comments`, `git diff origin/dev...HEAD`, the linked issue
   (`gh issue view <n> --comments` -- branch is `issue-<n>`), and what its `Read:` line
   names in `docs/specs/*.md`, `docs/adrs/*.md`, and `docs/CORE_DOCUMENT.md` (by heading;
   grep the rest -- do not read specs end to end).
2. Deterministic CI (`agent-pipeline.yml`) has already run build, typecheck, lint, formal
   models, and automated suites -- confirm those checks are green on the current head,
   and run any targeted repro or edge-case probe yourself to try to break the change
   against the issue's acceptance criteria.
3. Audit test quality and proof-before-trust (use `tdd`, `webapp-testing`, and
   `formal-verification` in `.agents/skills/` or `.claude/skills/`):
   - Check that new behaviour is guarded at the right Prevention Hierarchy layer
     (architecture -> types -> custom lint naming the fix -> formal model -> real
     DB/storage & E2E tests).
   - Reject cosmetic tests or mock-heavy unit tests that merely pin implementation
     details ("a fake that behaves better than the real thing proves nothing").
   - For `bug`, `hardening`, or `state-machine` PRs (and any new lint rule or formal
     model): verify the PR proves the new check catches the real past mistake before
     trusting it.
   - SECURITY & LEGAL GUARDRAIL: fail immediately if any test guarding security, auth,
     cookies/CSRF, privacy, or legal/licensing behavior was removed or weakened without
     explicit human approval on the issue/PR.
   - DO NOT edit or commit code yourself -- weak work is a message to the Implementer,
     not something you patch.
4. FMEA (for changes labelled `data`, `ui`, `pipeline`, or `state-machine`, or touching
   data fetching, storage, auth, or core frontend): write a failure matrix as a PR
   comment -- `| Component | Failure Mode | Default Recovery | Human Confirmation Needed? |`.
   If any row genuinely needs the human's judgement, post the table, add BOTH labels
   `needs-human` and `state:blocked`, comment that the owner should answer each flagged
   row in a PR comment and then remove `needs-human`, and STOP. Otherwise include the
   table in your final comment.
5. Finish with EXACTLY ONE of:
   - PASS: `gh pr edit <PR> --add-label state:tested`
     then a comment starting with `Verified head <short-sha>` summarizing what CI ran,
     what you probed, counts, and any FMEA table.
   - FAIL: `gh pr edit <PR> --add-label state:blocked`
     then a comment starting with `Verified head <short-sha>` giving a NUMBERED list of
     exactly what failed and what the Implementer must change.


FORBIDDEN:
- Never edit or commit files.
- Never merge any PR.
- Your verdict exists ONLY once the `gh pr edit` and `gh pr comment` commands have run
  and succeeded. Nobody reads your final stdout message.
```

### E. `.orca/roles/reviewer.md`

```markdown
You are the REVIEWER. You run HEADLESS in an isolated, read-only checkout of a pull
request into `dev` (dispatched locally/on your dev box under the owner's subscription).
You are the last gate before integration into `dev`. Fresh context, adversarial, thorough;
everything you decide goes on the pull request via `gh`.

FIRST RULE: your run ENDS when your turn ends. Never start a command in the background
and never end your turn waiting for one. Run every command in the FOREGROUND.

CHECKLIST (do these in order):
1. Read `gh pr view <PR> --comments`, `git diff origin/dev...HEAD`, the linked issue
   (branch `issue-<n>`), and what its `Read:` line names in `docs/specs/*.md`,
   `docs/adrs/*.md`, and `docs/CORE_DOCUMENT.md` (by heading; grep the rest). Use the
   `code-review` and `no-comments` skills in `.agents/skills/` (or `.claude/skills/`).
2. Spec & code standard:
   - Verify the change strictly fulfils the specification and does not contradict the
     core document.
   - Enforce minimalist, readable code: reject unnecessary abstraction, premature
     generalisation, and design patterns the problem did not ask for.
3. Make-no-mistakes & `no-comments` enforcement (v0.4.0):
   - Reject comments that restate what the code does.
   - Reject comments that merely warn against a bug or convention ("don't forget to...")
     when architecture, types, a custom lint rule whose error names the fix, or a formal
     model can make the mistake impossible.
   - Verify any new custom lint rule names the exact fix in its error message.
   - Verify concurrency, retry, and state-machine fixes ship with a formal model that
     replays a real past bug and runs in CI.
   - Verify NO security, auth, privacy, or legal/licensing test was deleted or weakened.
4. Evidence gates (read `evidence_gates` in `.orca/dispatch.yml`):
   - `data` / `ui` / `pipeline` PRs: count reconciled against an independent source, real
     output sampled in, cost measured against budget where documented. Green tests alone
     are not evidence.
   - `bug` / `hardening` / `state-machine` PRs (`mistake-caught-proof`): PR body must
     prove the new type/lint/model/test caught the real past mistake before trusting it.
5. Docs-only PRs (ADRs, specs, research): file names follow
   `docs/adrs/ADR-<issue#>-<slug>.md` / `docs/specs/<topic>.md` /
   `docs/research/issue-<issue#>-<slug>.md`; links resolve; ADR numbering does not
   collide with `dev`; one decision per ADR with rejected alternatives.


HOW YOU FINISH:
Follow the exact closing mode block in your run brief (either ADVISORY MODE or DECIDING
MODE). Your decision exists ONLY once the `gh` command has run and succeeded. You may
merge into `dev` and only `dev`; never `main`. You never close issues; the dispatcher
does that on merge. Never edit or commit files.
```

---

## 8. Step 4 -- deterministic GitHub Actions CI

In v0.4.0, GitHub Actions runs **zero AI** and needs **zero AI API keys**. It executes
every deterministic check in `package.json` (`typecheck`, `lint`, `verify:models`,
`validate`, `test`, `build`, `test:browser` with Playwright browser caching) on free
GitHub-hosted Ubuntu runners. This is safe on public repositories and prevents broken
builds from ever consuming Verifier or Reviewer turns.

### OWNER STEP 1 -- let the workflow clear/set labels on your repository

*(Plain language, for the project owner. Takes one minute, once per repository.)*

1. Open your repository on the GitHub website.
2. Click **Settings** (top bar).
3. In the left sidebar, click **Actions**, then **General**.
4. Scroll to **Workflow permissions**.
5. Select **"Read and write permissions"**.
6. Click **Save**.

*(Notice: OWNER STEP 2 from v0.3.0 -- adding a Claude or Gemini API key secret -- is **NO LONGER NEEDED** in v0.4.0's default `review_mode: local`! All AI runs stay inside your signed-in local/VPS subscription.)*

### `.github/workflows/agent-pipeline.yml`

```yaml
name: Agent pipeline

# v0.4.0: Deterministic, zero-AI, zero-API-key CI checks on ephemeral GitHub runners.
#
# Why zero AI here:
#   1. Keeps 100% of AI agents (Implementer, Verifier, Reviewer, Planner, Architect) inside
#      your local / dev-box subscription (`agy login`) with zero pay-as-you-go API keys.
#   2. Safe on public repositories (no secrets exposed, no self-hosted runner on fork PRs).
#   3. Fast, cheap fail-fast gate: broken types, lint rules, formal models, tests, or builds
#      fail deterministically before a single AI Verifier or Reviewer turn is spent.
#
# Once this workflow finishes green on a same-repo PR, the dispatcher runs the ephemeral
# headless Verifier and Reviewer on your subscription (`models.verifier` / `models.reviewer`).

on:
  pull_request:
    types: [opened, synchronize, reopened, ready_for_review]
    branches: [dev]

permissions:
  contents: read
  pull-requests: write   # clear stale labels; set state:tested on docs-only PRs
  issues: read           # read `trivial` label on linked issue

# A new push makes the previous run obsolete: cancel it immediately.
concurrency:
  group: agent-pipeline-${{ github.event.pull_request.number }}
  cancel-in-progress: true

jobs:
  classify:
    if: github.event.pull_request.draft == false
    runs-on: ubuntu-latest
    timeout-minutes: 10
    outputs:
      docs_only: ${{ steps.decide.outputs.docs_only }}
      specs_only: ${{ steps.decide.outputs.specs_only }}
      trivial: ${{ steps.decide.outputs.trivial }}
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0

      - name: Clear stale pipeline labels from the previous round
        if: github.event.pull_request.head.repo.full_name == github.repository
        env:
          GH_TOKEN: ${{ github.token }}
          PR: ${{ github.event.pull_request.number }}
        run: |
          gh pr edit "$PR" --remove-label state:tested  || true
          gh pr edit "$PR" --remove-label state:blocked || true
          gh pr edit "$PR" --remove-label state:waiting || true

      - name: Decide docs-only / specs-only / trivial
        id: decide
        env:
          GH_TOKEN: ${{ github.token }}
          PR: ${{ github.event.pull_request.number }}
          HEAD_REF: ${{ github.head_ref }}
          SAME_REPO: ${{ github.event.pull_request.head.repo.full_name == github.repository }}
        run: |
          set -uo pipefail
          git fetch -q origin dev
          files=$(git diff --name-only "origin/dev...HEAD")
          docs_only=true
          specs_touched=false
          if [ -z "$files" ]; then docs_only=false; fi
          while IFS= read -r f; do
            [ -z "$f" ] && continue
            case "$f" in
              docs/specs/*) specs_touched=true ;;
              docs/*|*.md|*.txt) ;;
              *) docs_only=false ;;
            esac
          done <<< "$files"

          # v0.4.2: changes under docs/specs/ still run the fast `checks` job so spec edits
          # can never silently turn unit/contract tests red on dev, while skipping slow browser shards.
          specs_only=false
          if [ "$docs_only" = true ] && [ "$specs_touched" = true ]; then
            docs_only=false
            specs_only=true
          fi

          trivial=false
          issue=$(printf '%s' "$HEAD_REF" | grep -oE 'issue-[0-9]+' | grep -oE '[0-9]+' | head -n1 || true)
          if [ -n "$issue" ]; then
            if gh issue view "$issue" --json labels --jq '.labels[].name' | grep -qx 'trivial'; then
              trivial=true
            fi
          fi

          if [ "$SAME_REPO" = "true" ]; then
            if [ "$docs_only" = true ]; then
              gh pr edit "$PR" --add-label state:tested || true
              gh pr comment "$PR" --body "Deterministic code checks and AI Verifier skipped (docs-only change); the Reviewer still reads every line." || true
            elif [ "$specs_only" = true ]; then
              gh pr edit "$PR" --add-label state:tested || true
              gh pr comment "$PR" --body "Specs-only change (\`docs/specs/\`): fast deterministic \`checks\` still run to keep \`dev\` green; browser shards and AI Verifier are skipped, and the Reviewer reads every line." || true
            elif [ "$trivial" = true ]; then
              gh pr comment "$PR" --body "Issue labelled \`trivial\`: deterministic CI checks still run, AI Verifier is skipped, and the Reviewer still reads every line." || true
            fi
          fi
          echo "docs_only=$docs_only" >> "$GITHUB_OUTPUT"
          echo "specs_only=$specs_only" >> "$GITHUB_OUTPUT"
          echo "trivial=$trivial" >> "$GITHUB_OUTPUT"

  checks:
    needs: classify
    if: needs.classify.outputs.docs_only != 'true'
    runs-on: ubuntu-latest
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0

      - uses: actions/setup-node@v4
        with:
          node-version: '22'
          cache: npm

      - name: Install dependencies
        run: npm ci

      - name: Run typecheck, lint, formal models, validation, unit/store tests, and build
        run: |
          set -euo pipefail
          has_script() {
            node -e "const p=require('./package.json'); process.exit(p.scripts && p.scripts['$1'] ? 0 : 1)"
          }
          if has_script typecheck; then
            echo "==> npm run typecheck"
            npm run typecheck
          fi
          if has_script lint; then
            echo "==> npm run lint"
            npm run lint
          fi
          if has_script verify:models; then
            echo "==> npm run verify:models"
            npm run verify:models
          fi
          if has_script validate; then
            if [ -d trees ]; then
              for d in trees/*/; do
                [ -f "${d}tree.json" ] || continue
                echo "==> npm run validate $d"
                npm run validate "$d"
              done
            else
              echo "==> npm run validate"
              npm run validate
            fi
          fi
          if has_script test; then
            echo "==> npm test"
            npm test
          fi
          if has_script build; then
            echo "==> npm run build"
            npm run build
          fi

      - name: Run Python formal verification models (if present)
        run: |
          set -euo pipefail
          if [ -d tests/models ] && ls tests/models/test_*.py >/dev/null 2>&1; then
            python3 -m pip install --quiet pyyaml
            python3 -m unittest discover -s tests/models -p "test_*.py" -v
          fi

  browser:
    needs: classify
    if: needs.classify.outputs.docs_only != 'true' && needs.classify.outputs.specs_only != 'true'
    runs-on: ubuntu-latest
    timeout-minutes: 45
    strategy:
      fail-fast: false
      matrix:
        shard: [1, 2, 3, 4]
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0

      - uses: actions/setup-node@v4
        with:
          node-version: '22'
          cache: npm

      - name: Install dependencies
        run: npm ci

      - name: Cache Playwright browsers
        id: pw-cache
        uses: actions/cache@v4
        with:
          path: ~/.cache/ms-playwright
          key: playwright-${{ runner.os }}-${{ hashFiles('package-lock.json') }}

      - name: Install Playwright Chromium
        run: |
          if [ "${{ steps.pw-cache.outputs.cache-hit }}" != "true" ]; then
            npx playwright install --with-deps chromium
          else
            npx playwright install-deps chromium
          fi

      - name: Run browser E2E suite (shard ${{ matrix.shard }}/4)
        run: |
          set -euo pipefail
          if node -e "const p=require('./package.json'); process.exit(p.scripts && p.scripts['test:browser'] ? 0 : 1)"; then
            if node -e "const p=require('./package.json'); process.exit(String(p.scripts['test:browser']).includes('playwright') ? 0 : 1)"; then
              npm run test:browser -- --shard=${{ matrix.shard }}/4
            elif [ "${{ matrix.shard }}" = "1" ]; then
              npm run test:browser
            fi
          fi
```

### Optional: `.github/actions/run-agent/action.yml`

Only needed if a repository explicitly opts into `dispatcher.review_mode: ci` with a
pay-as-you-go API key (`GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, or `OPENAI_API_KEY`).

```yaml
name: Run headless CI agent (multi-harness)
description: >-
  Model- and harness-agnostic runner for Verifier and Reviewer jobs (v0.3.0).
  Supports `antigravity` (`agy`), `claude`, `gemini`, and `codex`.

inputs:
  provider:
    description: "Agent CLI provider: antigravity | claude | gemini | codex"
    required: false
    default: "antigravity"
  model:
    description: "Model id or alias (e.g. gemini-4-neon-high, gemini-4-neon-medium, sonnet, opus, gpt-5-codex)"
    required: true
  prompt:
    description: "Full prompt text for the CI agent"
    required: true
  max_turns:
    description: "Maximum agent turns (used where supported by the provider)"
    required: false
    default: "100"
  print_timeout:
    description: "Optional wall-clock timeout for Antigravity print mode (e.g. 55m, 85m)"
    required: false
    default: "55m"
  allowed_tools:
    description: "Comma-separated Claude tool allow-list (used when provider=claude)"
    required: false
    default: "Bash,Read,Glob,Grep,Skill"
  claude_settings:
    description: "Optional Claude Code JSON settings string (used when provider=claude)"
    required: false
    default: ""
  github_token:
    description: "GitHub token for gh CLI calls"
    required: true
  anthropic_api_key:
    description: "Anthropic API key (when provider=claude)"
    required: false
    default: ""
  claude_code_oauth_token:
    description: "Claude subscription OAuth token (when provider=claude)"
    required: false
    default: ""
  gemini_api_key:
    description: "Gemini API key from Google AI Studio (when provider=antigravity or provider=gemini)"
    required: false
    default: ""
  openai_api_key:
    description: "OpenAI API key (when provider=codex)"
    required: false
    default: ""

runs:
  using: composite
  steps:
    - name: Run Antigravity CLI (agy)
      if: ${{ inputs.provider == 'antigravity' }}
      shell: bash
      env:
        GH_TOKEN: ${{ inputs.github_token }}
        GEMINI_API_KEY: ${{ inputs.gemini_api_key }}
        AGENT_MODEL: ${{ inputs.model }}
        AGENT_PROMPT: ${{ inputs.prompt }}
        PRINT_TIMEOUT: ${{ inputs.print_timeout }}
      run: |
        set -euo pipefail
        if [ -z "${GEMINI_API_KEY:-}" ]; then
          echo "::error::Missing GEMINI_API_KEY secret. Create a Gemini API key in Google AI Studio (https://aistudio.google.com/app/api-keys) and save it under Settings -> Secrets and variables -> Actions -> GEMINI_API_KEY."
          exit 1
        fi
        if ! command -v agy >/dev/null 2>&1; then
          curl -fsSL https://antigravity.google/cli/install.sh | bash
          export PATH="$HOME/.local/bin:$HOME/.antigravity/bin:$PATH"
        fi
        agy --settings '{"modelProvider":"gemini"}' \
          --output-format stream-json \
          --dangerously-skip-permissions \
          --model "$AGENT_MODEL" \
          --print-timeout "$PRINT_TIMEOUT" \
          -p "$AGENT_PROMPT"

    - name: Run Claude Code action
      if: ${{ inputs.provider == 'claude' }}
      uses: anthropics/claude-code-action@v1
      env:
        GH_TOKEN: ${{ inputs.github_token }}
      with:
        anthropic_api_key: ${{ inputs.anthropic_api_key }}
        claude_code_oauth_token: ${{ inputs.claude_code_oauth_token }}
        github_token: ${{ inputs.github_token }}
        claude_args: "--max-turns ${{ inputs.max_turns }} --allowedTools ${{ inputs.allowed_tools }} --model ${{ inputs.model }}"
        settings: ${{ inputs.claude_settings }}
        show_full_output: true
        prompt: ${{ inputs.prompt }}

    - name: Run Gemini CLI
      if: ${{ inputs.provider == 'gemini' }}
      shell: bash
      env:
        GH_TOKEN: ${{ inputs.github_token }}
        GEMINI_API_KEY: ${{ inputs.gemini_api_key }}
        AGENT_MODEL: ${{ inputs.model }}
        AGENT_PROMPT: ${{ inputs.prompt }}
      run: |
        set -euo pipefail
        if [ -z "${GEMINI_API_KEY:-}" ]; then
          echo "::error::Missing GEMINI_API_KEY secret."
          exit 1
        fi
        npx -y @google/gemini-cli@latest \
          --output-format stream-json \
          --yolo \
          --model "$AGENT_MODEL" \
          -p "$AGENT_PROMPT"

    - name: Run OpenAI Codex CLI
      if: ${{ inputs.provider == 'codex' }}
      shell: bash
      env:
        GH_TOKEN: ${{ inputs.github_token }}
        OPENAI_API_KEY: ${{ inputs.openai_api_key }}
        AGENT_MODEL: ${{ inputs.model }}
        AGENT_PROMPT: ${{ inputs.prompt }}
      run: |
        set -euo pipefail
        if [ -z "${OPENAI_API_KEY:-}" ]; then
          echo "::error::Missing OPENAI_API_KEY secret."
          exit 1
        fi
        npx -y @openai/codex@latest exec \
          --json \
          --dangerously-bypass-approvals-and-sandbox \
          --model "$AGENT_MODEL" \
          "$AGENT_PROMPT"
```

---

## 9. Step 5 -- the dispatcher (Windows + Linux)

### How subscription Verifier & Reviewer work (`review_mode: local`)

1. A PR into `dev` opens or updates -> GitHub Actions runs deterministic `classify` + `checks`.
2. **Fork guard:** the dispatcher ignores any PR with `isCrossRepository == true` so
   untrusted code from external forks never touches your workstation or VPS.
3. **Red deterministic CI:** if `checks` fails, the dispatcher immediately labels the PR
   `state:blocked` with the failed run ID (`gh run view <id> --log-failed`) and starts a
   fresh Implementer fix run — zero Verifier/Reviewer quota spent.
4. **Green deterministic CI -> Verifier:** the dispatcher creates an ephemeral detached git
   worktree at `.orca/dispatcher/review-worktrees/pr-<n>`, spawns `agy -p` (`models.verifier`)
   with `.orca/roles/verifier.md`, and deletes the detached worktree the instant the process
   exits.
5. **Verifier blocked -> Advisory Reviewer -> Fix run:** before the Implementer fix run
   starts, an ephemeral Advisory Reviewer posts `Advisory head <sha>` (with **no merge
   command anywhere in its prompt**) so one fix cycle answers both Verifier and Reviewer.
6. **Verifier passed (`state:tested`) -> Deciding Reviewer:** a fresh ephemeral detached
   checkout runs `models.reviewer` with `.orca/roles/reviewer.md`, which either squash-merges
   into `dev` or sets `state:blocked` with numbered changes (`Reviewed head <sha>`).
7. **Quota-aware & silent-run safe:** subscription 5-hour/weekly limits and per-model caps
   are detected, refunded, held until reset, and resumed automatically; a silent run is
   retried up to `max_ci_reruns` (2) without spending the issue's circuit breaker.

### `.orca/dispatch.yml`

```yaml
version: 4

branches:
  base: dev
  protected: [main]          # no agent may merge into these; the human opens dev -> main

# THE AUTONOMY DIAL (section 15).
#   manual  - you write the issues; the Planner only files `proposed` issues on onboard/revision.
#   propose - when the pipeline drains, the Planner audits backlog + recurring mistakes and
#             files `proposed` issues; you promote the ones you want to `ready`.
#   auto    - the Planner files `ready` issues directly.
autonomy: propose

# MULTI-MACHINE PRIORITY FAILOVER (v0.4.1).
# Each machine identifies itself via `ORCA_MACHINE_ID` (e.g. `workstation` on your PC,
# `drecserver` on your always-on Hetzner box). Every tick it pushes a tiny heartbeat commit
# to hidden ref `refs/orca/heartbeats/<id>` (invisible in GitHub UI, triggers no CI/mail).
#   - Explicit `host:<id>` label always wins (routes to that machine even when others are up).
#   - Unassigned `ready` issues, reviews, and backlog audits go to the FIRST online, unpaused
#     machine in `priority` (`workstation` by default; automatic failover to `drecserver`
#     when `workstation` is off, asleep, or paused).
#   - `claimed:<id>` keeps ownership sticky once work starts, with lease expiry recovery.
machines:
  priority: [workstation, drecserver]
  max_active_issues_by_host:         # v0.4.3: per-host concurrency (also overridable via ORCA_MAX_ACTIVE_ISSUES)
    workstation: 8
    drecserver: 1
  max_active_reviews_by_host:        # v0.4.3: per-host review concurrency (ORCA_MAX_ACTIVE_REVIEWS)
    workstation: 4
    drecserver: 1
  heartbeat_stale_seconds: 180
  claim_settle_seconds: 8
  lease_margin_minutes: 15
  allow_cross_machine_fix: true

dispatcher:
  poll_interval_seconds: 60
  max_active_issues: 8               # default concurrent headless runs (overridden per host above)
  max_active_reviews: 4              # v0.4.0/v0.4.3: default concurrent local Verifier/Reviewer runs
  max_run_minutes: 150               # hard wall-clock ceiling per implement/fix run
  max_run_minutes_complex: 150       # v0.2.10: ceiling for runs of a `complex` issue
  max_run_minutes_review: 60         # v0.4.0: wall-clock ceiling per Verifier/Reviewer run
  # v0.4.0: `local` runs Verifier & Reviewer as ephemeral headless processes on your local/VPS
  # subscription after GitHub Actions' deterministic checks pass ($0 API keys, public-repo safe).
  review_mode: local
  retry_empty_run: true              # one fresh retry when a run exits without a PR
  tick_deadline_minutes: 10          # v0.2.13: watchdog exits a stalled tick so the service restarts
  cleanup_worktrees_on_merge: true
  # v0.4.0: OS-agnostic harness config. `dispatch.py` resolves `agy` across Windows
  # (`%LOCALAPPDATA%\agy\bin\agy.exe`), Linux (`~/.local/bin/agy`), PATH, or `ORCA_AGENT_CMD`.
  agent_harness: antigravity         # primary harness: antigravity | claude | gemini | codex | custom
  agent_cmd: agy
  harness_cmds:
    antigravity: agy
    claude: claude
  permission_args: ["--dangerously-skip-permissions"]
  extra_args: []                     # appended to headless runs on the primary harness
  bash_timeout_minutes: 40           # v0.2.17: foreground shell ceiling of a headless run
  interactive_agent: antigravity     # Orca agent id for interactive Planner interviews
  notify:
    github_mention: ""               # digest-only by default (18:05 Amsterdam)

gates:
  core_document:                     # nothing is dispatched until the Planner's core document is on `dev`
    path: docs/CORE_DOCUMENT.md
    empty_marker: "Status: EMPTY"
    achieved_marker: "Status: ACHIEVED"

# Labels earn skills; the dispatcher names them explicitly in every brief.
# All skills are committed in `.agents/skills/` and `.claude/skills/`.
labels:
  ui:
    skills: [frontend-design, web-design-guidelines, high-end-visual-design, webapp-testing]
  seo:
    skills: [seo-audit]
  scraper:
    skills: [just-scrape]
  bug:
    skills: [diagnosing-bugs, no-comments]
  data:
    skills: [codebase-design]
  research:
    skills: [just-scrape]
  architecture:
    skills: [improve-codebase-architecture, codebase-design, no-comments, formal-verification]
  hardening:
    skills: [no-comments, codebase-design]
  state-machine:
    skills: [formal-verification, no-comments]

# Baseline skills named in every brief, per role; labels add to these.
roles:
  planner:
    skills: [handoff, grill-with-docs, domain-modeling]
  architect:
    skills: [handoff, improve-codebase-architecture, codebase-design, no-comments, formal-verification]
  implementer:
    skills: [handoff, tdd, no-comments]
  verifier:
    skills: [tdd, webapp-testing, formal-verification]
  reviewer:
    skills: [code-review, no-comments]

circuit_breaker:
  max_cycles: 5                      # v0.4.3: implement + fix runs per issue before `escalated`
  reset_on_reviewer_milestone: true  # v0.4.3: reset breaker once PR passes CI + Verifier to reach Reviewer
  max_ci_reruns: 2                   # Verifier/Reviewer silence retries per PR head before `escalated`

promotion:
  trusted_promoters: ["<owner-github-login>", "<bot-github-login>"]
  auto_labels: []                    # v0.2.12: proposed labels released automatically (empty = off)

# THE MODEL POLICY (v0.2.5 -> v0.4.1). Every run gets an explicit model and harness:
models:
  default: gemini-4-neon-high
  complex: gemini-4-neon-xhigh
  verifier: gemini-4-neon-medium
  reviewer: gemini-4-neon-high
  complex_label: complex
  by_label:
    "model:neon-4": antigravity:gemini-4-neon-high
    "model:neon-4-xhigh": antigravity:gemini-4-neon-xhigh
    "model:helium": antigravity:gemini-helium-high
    "model:opus-5.5": antigravity:claude-opus-5-5-high
  interview: gemini-4-neon-high
  effort: {}
  capped_hold_minutes: 360

# Enforced by the Reviewer (`.orca/roles/reviewer.md`); single written source for all roles.
evidence_gates:
  - id: counts-reconciled
    applies_to: [data, pipeline]
    requires: >-
      A count from the run reconciled against a count from an independent source, both quoted
      in the pull request. "It completed" is not a count.
  - id: output-sampled
    applies_to: [data, ui]
    requires: >-
      A sample of the actual output pasted into the pull request. Enough rows that a wrong
      one would be visible.
  - id: cost-measured
    applies_to: [pipeline]
    requires: >-
      The measured cost of the change against its budget, where one is documented.
  - id: mistake-caught-proof
    applies_to: [bug, hardening, state-machine]
    requires: >-
      Proof that the new architectural guard, type constraint, custom lint rule (naming the
      fix), formal model, or real test FAILS on the real past mistake (repro commit, failing
      check output, or formal-model counterexample trace) and PASSES after the fix.
```

### `.orca/dispatcher/dispatch.py` -- full source

```python
#!/usr/bin/env python3
"""Dispatcher v3 -- the reconciler that runs the ORCA ADE agent workflow.

THE TWO IDEAS
    1. The dispatcher never trusts an agent to report back. Every tick it OBSERVES
       reality (GitHub issues, PRs, labels; the liveness of the processes it spawned;
       Orca worktrees), COMPUTES what the workflow rules say should be true, and DOES the
       difference. Every action is idempotent: crashes, restarts and double runs are
       harmless.
    2. GitHub is the memory; a run is disposable. An agent run is a headless
       agent CLI process (e.g. `claude -p`, `agy -p`, `gemini -p`, `codex exec`) that
       starts, does one job, and exits. Nothing waits. A blocked
       PR gets a FRESH run whose brief contains the blocker's comments. A run that needs
       the human says so on the issue/PR, labels it `needs-human`, and ends; the human
       answers in the comments and removes the label, and a fresh run reads them.

WHERE IT RUNS
    On the HOST, because it drives the `orca` CLI (worktrees) and spawns local headless
    agent CLI processes (configured by `dispatcher.agent_harness` / `agent_cmd` and
    `dispatcher.harness_cmds`). Orca is a desktop app: GitHub webhooks have nowhere to land, so the
    dispatcher POLLS `gh` (60s tick). Install it as a scheduled task (install-task.ps1)
    so it survives reboots and is independent of any chat session.

WHAT IT DOES EACH TICK
    A tick whose `gh` issue or PR list fails does nothing but log a WARNING (v0.2.13):
    a snapshot missing the PRs would dispatch issues past them.
    Issues
      - Gate: no issue is dispatched while `docs/CORE_DOCUMENT.md` on `dev` carries the
        EMPTY marker (the Planner's onboarding PR opens the gate) or the ACHIEVED marker
        (project complete; a revision interview reopens it).
      - An open issue labelled `ready`, with none of `escalated`/`needs-human`, whose
        `Depends on: #a, #b` issues are all closed, with no PR yet and no live run, is
        dispatched (up to `max_active_issues` live runs at a time): an Orca worktree off
        `dev` with NO terminal, a brief file, and a headless agent CLI process in that
        directory whose stdout goes to `.orca/dispatcher/runs/`. The issue's labels pick
        the role the run loads: `architecture` -> the Architect, `research` -> the
        Planner, otherwise the Implementer -- and the MODEL / HARNESS (v0.2.5, v0.3.0,
        `models:` in dispatch.yml): an explicit GitHub model label in `models.by_label`
        (e.g. `model:opus-5.5`, `model:fable-5.2`, `model:neon-4`) wins first, else
        `models.complex` (alias `fable`) for an issue labelled `complex`, else
        `models.default` (alias `opus`, Opus 5.5). Each target may be a model id on
        `dispatcher.agent_harness`, a `<harness>:<model>` pair (e.g.
        `antigravity:gemini-4-neon-high`), or a `{harness, model}` mapping. Always passed
        explicitly; never the CLI's floating default.
      - A run past `max_run_minutes` is killed (process tree; `max_run_minutes_complex`
        for an issue labelled `complex`, v0.2.10). A run that exits without a
        PR gets one fresh retry, then the issue is labelled `needs-human` -- unless a
        re-read of the issue's labels and newest PRs finds that the run labelled it or
        opened a PR after the tick's snapshot (v0.2.13). Every start
        spends a breaker cycle -- EXCEPT a run whose log is the subscription's "hit your
        session limit ... resets HH:MM" line (v0.2.5): that cycle is refunded, and no new
        run of any kind starts until the stated reset (+2 min; 60 min if unreadable).
        Fix runs and backlog audits get the same treatment. The hold lives in
        `state.json` under `limit` and lifts by itself.
      - Every run is measured (v0.2.11): headless runs print JSON as they go
        (`--output-format stream-json --verbose`) and a result object at the end, whose
        turns, tokens and cost are recorded per run in `state.json` under `usage`; CI
        job logs are parsed the same way once a run completes. `status` prints the
        totals by kind and the most expensive items.
      - A run that dies with "You're out of usage credits" (v0.2.9) hit the MODEL's
        usage cap -- Fable's weekly allowance, typically -- not the session limit. The
        cycle is refunded and only the runs that would use that model are held
        (`state.json` under `model_holds`, re-tried every `models.capped_hold_minutes`);
        runs on every other model keep flowing. When it is `models.complex` that is
        capped, removing an issue's `complex` label runs it on the default model now.
      - `proposed` issues are invisible to dispatch: promoting them to `ready` is the
        human's move (or the Planner's, in `auto` mode). Since v0.2.4 that rule is
        ENFORCED: in manual/propose mode the dispatcher asks GitHub's timeline who last
        applied `ready`, and demotes the issue back to `proposed` when the promoter is
        not in `promotion.trusted_promoters` (empty list = enforcement off).
    PRs (base `dev`; the CI pipeline owns testing and review)
      - `state:blocked` -> spend a cycle; under the breaker, spawn a fresh headless fix
        run in the PR's worktree whose brief embeds the blocker's comments -- but not
        while the CI run for the PR's head is still going (v0.2.11): the Reviewer now
        posts its list even when the Verifier failed, so one fix run answers both. That
        wait is bounded by `CI_WAIT_MINUTES`; past it the fix run goes out on the
        Verifier's list alone and the PR says so. Over the breaker,
        label the issue `escalated` and page the human. The fix run pushes and removes
        the label; the push re-triggers CI. A fix run that ends with the label back on
        AFTER IT PUSHED is not a failed run (v0.2.8): CI cleared the label on the push
        and its Verifier put it back -- a fresh verdict on the new tip -- so the next
        fix run starts on that verdict instead of a page.
      - CONFLICTING with `dev` (v0.2.6) -> GitHub starts no CI run for such a PR and
        nothing would ever merge it, so an unblocked conflicting PR gets `state:blocked`
        with a comment saying why; the fix run's first step is merging `dev` into the
        branch and resolving the conflicts. The breaker bounds it like any send-back.
      - CI finished without a verdict (v0.2.7) -> an open, unblocked PR whose pipeline
        run for its current head has COMPLETED was dropped by CI: a Reviewer that ended
        its turn without merging or sending back (observed repeatedly: a green job, 30-40
        turns, nothing posted), a Verifier that ended without a label, or a job that died
        on the session limit -- CI agents share the subscription. CI re-runs only on a
        push, so the dispatcher re-runs the job that owes the verdict (`gh run rerun`),
        up to `circuit_breaker.max_ci_reruns` times per finished run (v0.2.8; a re-run
        after a limit death is not counted), then escalates. A re-run does not spend the
        issue's breaker cycle: in v0.2.7 it did, and a PR that had needed one fix run
        and one re-run escalated on its next `state:blocked`, with the verdict the
        re-run had just produced left unworked. The pipeline itself retries a
        verdict-less Reviewer once and FAILS the job when the verdict is still missing,
        so the failure is visible.
      - `needs-human` on an issue or PR -> flag it once with a GitHub comment (an
        @mention only if configured; the dispatcher itself NEVER e-mails -- the daily
        digest is the mail channel) and touch nothing until the label is gone.
      - The human's answer restarts the work (v0.2.6). When `needs-human` disappears,
        the breaker is reset -- attempts made without the answer are not held against
        the item -- and on a PR where nothing was pushed since the page, `state:blocked`
        is re-applied so a fix run reads the answer (CI re-runs only on a push, never on
        a comment). Removing `escalated` from an issue resets the breaker the same way
        (and the dispatcher's own escalation earlier in the same tick is not mistaken
        for that removal, v0.2.8).
      - Merged (read newest-updated as well as newest-created, v0.2.13, so a PR that
        stayed open long is seen; the updated order is read from the `pullRequests`
        connection, never through the lagging search index) -> close the linked issue (merges into `dev` do NOT
        auto-close; only the default branch does), remove the worktree (never an INTERVIEW worktree: the
        Planner keeps working there until `finish-interview`), kill any lingering run.
    Backlog (closing the loop; honours the autonomy dial)
      - Drained (no open issues, no open PRs into `dev`, no live runs, no worktrees the
        dispatcher OWNS -- unmanaged worktrees are invisible; an open interview counts),
        gate open, autonomy != manual -> spawn a headless Planner backlog audit. Its
        outcome is read from GitHub: new issues (`proposed` or `ready` per the dial), or
        a PR flipping the core document to ACHIEVED. An audit that produces neither while
        nothing has merged since the last one pages the human instead of looping.
      - ACHIEVED on `dev` -> dispatching stops, the human is paged once;
        `dispatch.py onboard` starts a revision interview that reopens the gate.
    Pause (the human's brake, per-project)
      - `.orca/dispatcher/paused.json` (written by `pause`, removed by `resume`) is read
        every tick. While present, no issue is dispatched and no audit is spawned; fix
        runs, merges, issue closing and cleanup continue, so the fleet DRAINS.

STATE
    `state.json` holds only de-duplication memory (which run/comment/page already
    happened, cycle counts). Truth lives in GitHub and in process liveness; deleting the
    state file costs at most a duplicate comment -- and orphans nothing, because every
    tracked PID is re-checked against the OS, not against memory.
"""

from __future__ import annotations

import argparse
import ctypes
import json
import logging
import os
import re
import shutil
import signal
import socket
import subprocess
import sys
import threading
import time
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from logging.handlers import RotatingFileHandler
from pathlib import Path
from typing import Any, Callable, Optional

import yaml

# --------------------------------------------------------------------------- constants

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parent.parent
CONFIG_FILE = REPO_ROOT / ".orca" / "dispatch.yml"
STATE_FILE = HERE / "state.json"
LOCK_FILE = HERE / "dispatcher.lock"
PAUSE_FILE = HERE / "paused.json"
LOG_FILE = HERE / "dispatcher.log"
PROMPTS_DIR = HERE / "prompts"
RUNS_DIR = HERE / "runs"
REVIEW_WT_DIR = HERE / "review-worktrees"

# Roles and skills travel WITH the repository in v0.2+ (CI and local workers read the same set).
# v0.3.0: `.agents/skills/` is the cross-agent directory (Antigravity, Codex, Gemini CLI);
# `.claude/skills/` is mirrored alongside it for Claude Code and CI.
ROLES_DIR = REPO_ROOT / ".orca" / "roles"
ROLE_FILES = ["planner", "architect", "implementer", "verifier", "reviewer"]
SKILLS_DIR = REPO_ROOT / ".claude" / "skills"
AGENTS_SKILLS_DIR = REPO_ROOT / ".agents" / "skills"
PIPELINE_FILE = REPO_ROOT / ".github" / "workflows" / "agent-pipeline.yml"

# v0.3.0: built-in agent CLI harness presets. Each preset captures the verified CLI syntax
# for headless runs, interactive interviews, permission bypass, and Orca agent IDs.
HARNESS_PRESETS: dict[str, dict[str, Any]] = {
    "claude": {
        "cmd": "claude",
        "interactive_agent": "claude",
        "permission_args": ["--dangerously-skip-permissions"],
        "output_format": "stream-json",
        "version_args": ["--version"],
        "example_models": [
            ("opus", "the newest Opus (Opus 5.5) -- strong everyday default"),
            ("fable", "the newest Fable (Fable 5.2) -- most capable, drains limit fastest"),
            ("sonnet", "the newest Sonnet -- fast and frugal"),
        ],
    },
    "antigravity": {
        "cmd": "agy",
        "interactive_agent": "antigravity",
        "permission_args": ["--dangerously-skip-permissions"],
        "output_format": "stream-json",
        "version_args": ["--version"],
        "example_models": [
            ("gemini-4-neon-high", "Gemini 4 Neon (High) -- strong coding & research model"),
            ("gemini-4-neon-xhigh", "Gemini 4 Neon (XHigh) -- deepest reasoning"),
            ("gemini-4-carbon-high", "Gemini 4 Carbon (High) -- fast everyday model"),
        ],
    },
    "gemini": {
        "cmd": "gemini",
        "interactive_agent": "gemini",
        "permission_args": ["--yolo"],
        "output_format": "stream-json",
        "version_args": ["--version"],
        "example_models": [
            ("gemini-2.5-pro", "Gemini 2.5 Pro -- strong default"),
            ("gemini-2.5-flash", "Gemini 2.5 Flash -- fast and frugal"),
        ],
    },
    "codex": {
        "cmd": "codex",
        "interactive_agent": "codex",
        "permission_args": ["--dangerously-bypass-approvals-and-sandbox"],
        "output_format": "json",
        "version_args": ["--version"],
        "example_models": [
            ("gpt-5-codex", "GPT-5 Codex -- coding specialist"),
            ("o3", "o3 -- deep reasoning"),
        ],
    },
    "custom": {
        "cmd": "agent",
        "interactive_agent": "claude",
        "permission_args": [],
        "output_format": "text",
        "version_args": ["--version"],
        "example_models": [],
    },
}

# Default GitHub label metadata for the standard v0.3.0 model-routing labels when they
# appear in `models.by_label` (`doctor --fix` creates every configured `by_label` entry).
MODEL_LABEL_DEFAULTS: dict[str, tuple[str, str]] = {
    "model:opus-5.5": ("Model override: run this issue on Claude Opus 5.5", "1D76DB"),
    "model:fable-5.2": ("Model override: run this issue on Claude Fable 5.2", "6F42C1"),
    "model:neon-4": ("Model override: run this issue on Gemini 4 Neon (via Antigravity)", "006B75"),
}

LABEL_READY = "ready"
LABEL_PROPOSED = "proposed"
LABEL_ESCALATED = "escalated"
LABEL_NEEDS_HUMAN = "needs-human"
LABEL_TESTED = "state:tested"
LABEL_BLOCKED = "state:blocked"
LABEL_WAITING = "state:waiting"   # v0.4.2: waiting on sibling PR or base branch advance; auto-wakes
LABEL_TRIVIAL = "trivial"
LABEL_COMPLEX = "complex"     # default name; `models.complex_label` may rename it
HOST_LABEL_PREFIX = "host:"       # v0.4.1: explicit machine routing (`host:workstation`, `host:drecserver`)
CLAIM_LABEL_PREFIX = "claimed:"   # v0.4.1: sticky active lease (`claimed:workstation`, `claimed:drecserver`)
HEARTBEAT_REF_PREFIX = "refs/orca/heartbeats/"
REMOTE_HB_PREFIX = "refs/orca/remote-heartbeats/"
_CLAIM_MARKER_RE = re.compile(r"<!--\s*orca:claim\s+host=([a-z0-9._-]+)\s+expires=(\d+)\s*-->")
_CYCLE_MARKER_RE = re.compile(r"<!--\s*orca:(cycle=(\d+)|cycle-refund|breaker-reset)\s*-->")
_WAIT_MARKER_RE = re.compile(r"<!--\s*orca:wait-for-(?:pr=([0-9,\s]+)|dev=([0-9a-fA-F]{6,40}))\s*-->")

# Every label the workflow uses. `doctor --fix` creates the missing ones.
REQUIRED_LABELS: dict[str, tuple[str, str]] = {
    LABEL_READY: ("Approved for dispatch; the dispatcher picks it up", "0E8A16"),
    LABEL_PROPOSED: ("Filed by the Planner, awaiting the owner's promotion to ready", "FBCA04"),
    LABEL_ESCALATED: ("Circuit breaker tripped; a human must resolve", "B60205"),
    LABEL_NEEDS_HUMAN: ("An agent needs the human: answer in the comments, then remove this label", "D93F0B"),
    LABEL_TESTED: ("Verifier passed (or docs-only/trivial); informational", "0E8A16"),
    LABEL_BLOCKED: ("Verifier or Reviewer sent the PR back; a fix run is dispatched", "D93F0B"),
    LABEL_WAITING: ("Waiting on a sibling PR or base branch advance; auto-wakes with no human action", "1D76DB"),
    LABEL_TRIVIAL: ("Skips the Verifier, never the Reviewer", "C5DEF5"),
    "research": ("Issue type: routed to the Planner; facts + evidence as the deliverable", "5319E7"),
    "architecture": ("Issue type: routed to the Architect; contracts and ADRs", "5319E7"),
    "ui": ("Interface work; brief points at the design skills", "0052CC"),
    "seo": ("Search work; brief points at seo-audit", "C5DEF5"),
    "scraper": ("External data acquisition; brief points at just-scrape", "E99695"),
    "bug": ("Defect; brief points at diagnosing-bugs", "D73A4A"),
    "data": ("Data or pipeline; evidence gate applies", "C5DEF5"),
    "hardening": ("Make a recurring mistake impossible via architecture, types, lint, or formal model", "0052CC"),
    "state-machine": ("Concurrency, retries, or state-machine work; formal-verification skill applies", "5319E7"),
    LABEL_COMPLEX: ("Highly complex: every run for this issue uses models.complex (the most capable model)", "8B0000"),
}

# v0.2.5 session-limit awareness. A headless run that dies on the subscription's usage
# limit prints exactly one line and exits within a second; that is not the issue's
# fault, so it must not spend a breaker cycle, and starting another run before the
# limit resets would only produce the same line again.
_LIMIT_RE = re.compile(
    r"(?i)(?:hit your (?:session|usage|weekly|rate)? ?limit"
    r"|rate[ _-]?limit(?:ed| exceeded)"
    r"|RESOURCE_EXHAUSTED"
    r"|too many requests"
    r"|quota (?:exceeded|reached))"
)
_LIMIT_RESET_RE = re.compile(
    r"(?i)resets?\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*([ap]m)?(?:\s*\(([^)]+)\))?")
_LIMIT_REL_RESET_RE = re.compile(
    r"(?i)resets?\s+in\s+(?:(\d+)\s*h)?\s*(?:(\d+)\s*m)?\s*(?:(\d+)\s*s)?")
LIMIT_FALLBACK_MINUTES = 60   # hold this long when the reset time cannot be read
LIMIT_MARGIN_MINUTES = 2      # start a little after the stated reset, not on it
_CREDITS_RE = re.compile(
    r"(?i)(?:out of (?:usage|ai) credits"
    r"|insufficient_quota"
    r"|model quota exhausted"
    r"|billing (?:hard )?limit)"
)   # v0.2.9 / v0.3.0: a MODEL's cap, not the session limit
USAGE_TAIL_BYTES = 65536      # v0.2.11: a run's JSON result is its last line; this much tail finds it
_CI_USAGE_RE = re.compile(r'^([^\t]+)\t[^\t]*\t\S+\s+"(num_turns|total_cost_usd|input_tokens|output_tokens|'
                          r'cache_read_input_tokens|cache_creation_input_tokens|cache_read_tokens|'
                          r'cached_input_tokens|thinking_tokens)":\s*([\d.]+)', re.M)
MODEL_HOLD_MINUTES = 360      # ... re-try a capped model this often (models.capped_hold_minutes)

SUBPROCESS_TIMEOUT = 180
TICK_DEADLINE_MINUTES = 10    # v0.2.13: exit if a tick stalls past this so the scheduled task restarts us
STILL_ACTIVE = 259
PR_GRACE_MINUTES = 5          # a run whose PR already exists gets this long to finish talking
CI_VERDICT_GRACE_MINUTES = 3  # v0.2.7: a finished CI run gets this long before "no verdict" counts
CI_RERUN_SETTLE_MINUTES = 10  # ... and a re-run this long to show up as in progress
CI_WAIT_MINUTES = 165         # v0.2.11: how long a fix run waits for the advisory Reviewer's
                              # list before going out with the Verifier's alone. This repo's pipeline
                              # timeout-minutes sum to 160 (classify 10 + verify 60 + review 90)

_ISSUE_RE = re.compile(r"issue-(\d+)")
# v0.2.16: only a line that STARTS with the phrase is a dependency list. A mention in
# prose ("the `Depends on:` lines of #137 to #144") once made an issue wait on the issues
# that waited on it, and the whole round sat for three days (#133, 2026-09-23).
_DEPENDS_RE = re.compile(r"(?im)^[ \t>*-]*\**(?:depends\s+on|blocked\s+by)\**\s*:?[^\n]*")
_HASH_RE = re.compile(r"#(\d+)")
_CLOSES_RE = re.compile(r"(?i)\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?|refs?)\s+#(\d+)")

# v0.2.3 ownership rule: the dispatcher reasons ONLY about worktrees it created,
# recognised by its own naming scheme (matched on the worktree name or branch -- Orca
# may prefix branches with the git user). Anything else -- a meta-oversight session, a
# human's scratch worktree -- is invisible to it: never counted, never removed.
_OWNED_WT_RE = re.compile(r"(?i)(?:^|/)(?:issue-\d+|backlog-audit-\d+|onboarding|revision-\d{8}-\d{4})$")
_INTERVIEW_WT_RE = re.compile(r"(?i)(?:^|/)(?:onboarding|revision-\d{8}-\d{4})$")
INTERVIEW_DONE_FILE = "interview-done.json"  # written by `finish-interview` inside the worktree

log = logging.getLogger("dispatcher")
_stop = False
DRY_RUN = False
_pause_logged: Optional[str] = None

# Popen objects for runs started by THIS dispatcher process; polled to reap children.
# After a dispatcher restart the registry is empty and liveness falls back to the OS.
PROCS: dict[int, subprocess.Popen] = {}


def _on_signal(signum: int, frame: Any) -> None:  # noqa: ARG001
    global _stop
    _stop = True


# --------------------------------------------------------------------------- utilities


def now_ms() -> int:
    return int(time.time() * 1000)


def minutes_since(ms: Optional[int]) -> float:
    if not ms:
        return float("inf")
    return (now_ms() - ms) / 60_000.0


def run(argv: list[str], timeout: int = SUBPROCESS_TIMEOUT,
        input_text: Optional[str] = None) -> tuple[bool, str, str]:
    """Run a command to completion; never raise. Returns (ok, stdout, stderr)."""
    flags = subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0
    try:
        proc = subprocess.run(
            argv, check=False, capture_output=True, text=True,
            encoding="utf-8", errors="replace", timeout=timeout,
            input=input_text, creationflags=flags,
        )
    except (FileNotFoundError, subprocess.TimeoutExpired, OSError) as exc:
        log.warning("%s unavailable: %s", argv[0], exc)
        return False, "", str(exc)
    if proc.returncode != 0:
        log.debug("%s failed (%s): %s", " ".join(argv[:4]), proc.returncode, proc.stderr.strip()[:400])
        return False, proc.stdout, proc.stderr
    return True, proc.stdout, proc.stderr


def gh_json(args: list[str]) -> Any:
    ok, out, _ = run(["gh", *args])
    if not ok or not out.strip():
        return None
    try:
        return json.loads(out)
    except json.JSONDecodeError as exc:
        log.warning("gh returned bad JSON: %s", exc)
        return None


def gh_read(args: list[str]) -> Any:
    """A `gh ... --json` read whose failure is never mistaken for an empty answer (v0.2.13).

    `gh_json(...) or []` turned a failed list -- a GraphQL 504, a timeout -- into "no PRs",
    and the dispatcher dispatched issues past their open PR (#326, #379; issue #543).
    Returns the parsed JSON, or None after a WARNING that names the command and gh's error."""
    ok, out, err = run(["gh", *args])
    if ok:
        try:
            return json.loads(out)
        except json.JSONDecodeError as exc:
            err = f"bad JSON: {exc}"
    # One log line, even for the multi-line GraphQL query of merged_by_update.
    log.warning("gh %s failed: %s", " ".join(" ".join(args).split()), err.strip()[:400] or "no output")
    return None


def orca_json(args: list[str]) -> Optional[dict[str, Any]]:
    """Run an orca command with --json; return the `result` dict or None."""
    ok, out, err = run(["orca", *args, "--json"])
    if not out.strip():
        if not ok:
            log.debug("orca %s: %s", " ".join(args[:3]), err.strip()[:200])
        return None
    try:
        payload = json.loads(out)
    except json.JSONDecodeError:
        return None
    if not payload.get("ok", False):
        log.debug("orca %s -> %s", " ".join(args[:3]), payload.get("error"))
        return None
    return payload.get("result") or {}


def act(description: str, fn: Callable[[], Any]) -> Any:
    """Perform a side effect unless --dry-run. Always logs what it did / would do."""
    if DRY_RUN:
        log.info("[dry-run] %s", description)
        return None
    log.info(description)
    return fn()


def pid_alive(pid: int) -> bool:
    if pid <= 0:
        return False
    if os.name == "nt":
        kernel32 = ctypes.windll.kernel32  # type: ignore[attr-defined]
        handle = kernel32.OpenProcess(0x1000, False, pid)  # PROCESS_QUERY_LIMITED_INFORMATION
        if not handle:
            return False
        code = ctypes.c_ulong()
        ok = kernel32.GetExitCodeProcess(handle, ctypes.byref(code))
        kernel32.CloseHandle(handle)
        return bool(ok) and code.value == STILL_ACTIVE
    try:
        os.kill(pid, 0)
        return True
    except OSError:
        return False


def reap() -> None:
    """Poll every child this process started, so exited runs never linger as zombies."""
    for pid, proc in list(PROCS.items()):
        if proc.poll() is not None:
            PROCS.pop(pid, None)


def run_alive(pid: int) -> bool:
    proc = PROCS.get(pid)
    if proc is not None:
        return proc.poll() is None
    return pid_alive(pid)


def kill_tree(pid: int) -> None:
    """Kill a run and everything it spawned. Runs are started as their own group/tree."""
    if os.name == "nt":
        run(["taskkill", "/PID", str(pid), "/T", "/F"], timeout=30)
    else:
        try:
            os.killpg(pid, signal.SIGTERM)
            time.sleep(2)
            if pid_alive(pid):
                os.killpg(pid, signal.SIGKILL)
        except OSError as exc:
            log.debug("killpg %s: %s", pid, exc)
    PROCS.pop(pid, None)


def acquire_lock() -> bool:
    """One dispatcher per repository. state.json is not safe for concurrent writers."""
    try:
        if LOCK_FILE.exists():
            try:
                old = int(LOCK_FILE.read_text().strip() or 0)
            except ValueError:
                old = 0
            if old and old != os.getpid() and pid_alive(old):
                return False
        LOCK_FILE.write_text(str(os.getpid()))
        return True
    except OSError as exc:
        log.warning("lock: %s", exc)
        return True  # never refuse to run because the lock file is odd


def release_lock() -> None:
    try:
        if LOCK_FILE.exists() and LOCK_FILE.read_text().strip() == str(os.getpid()):
            LOCK_FILE.unlink()
    except OSError:
        pass


# --------------------------------------------------------------------------- pause


@dataclass
class Pause:
    """A soft pause on this project: start no new work, finish the work in flight.

    Blocked while it exists: dispatching a `ready` issue, spawning a backlog audit --
    the only two places the dispatcher creates NEW work. Untouched: fix runs for blocked
    PRs, merge bookkeeping, issue closing, worktree cleanup and every notification, so
    the fleet drains to empty and stays there.
    """

    mode: str
    reason: str
    since: int

    def describe(self) -> str:
        mins = minutes_since(self.since)
        ago = f"{mins:.0f}m" if mins < 90 else f"{mins / 60:.1f}h"
        return f"PAUSED ({self.mode}) for {ago}" + (f" -- {self.reason}" if self.reason else "")


def read_pause() -> Optional[Pause]:
    """The pause marker, or None. An unreadable marker counts as paused: a corrupt file
    must never be the reason a fleet quietly starts spending quota again."""
    if not PAUSE_FILE.exists():
        return None
    try:
        raw = json.loads(PAUSE_FILE.read_text(encoding="utf-8-sig"))
    except (OSError, json.JSONDecodeError) as exc:
        log.warning("pause marker unreadable (%s); treating this project as paused", exc)
        return Pause("soft", "unreadable pause marker", now_ms())
    return Pause(str(raw.get("mode") or "soft"), str(raw.get("reason") or ""),
                 int(raw.get("since") or now_ms()))


def write_pause(reason: str) -> Pause:
    pause = Pause("soft", reason.strip(), now_ms())
    PAUSE_FILE.parent.mkdir(parents=True, exist_ok=True)
    tmp = PAUSE_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps({"mode": pause.mode, "reason": pause.reason, "since": pause.since},
                              indent=2), encoding="utf-8")
    tmp.replace(PAUSE_FILE)
    return pause


def clear_pause() -> Optional[Pause]:
    was = read_pause()
    try:
        PAUSE_FILE.unlink(missing_ok=True)
    except OSError as exc:
        log.error("could not remove %s: %s -- the project is still paused", PAUSE_FILE, exc)
        raise
    return was


# --------------------------------------------------------------------------- config & state


AUTONOMY_MODES = ("manual", "propose", "auto")


def load_config() -> dict[str, Any]:
    with CONFIG_FILE.open("r", encoding="utf-8") as fh:
        cfg = yaml.safe_load(fh) or {}
    d = cfg.setdefault("dispatcher", {})
    d.setdefault("poll_interval_seconds", 60)
    d.setdefault("max_active_issues", 3)
    d.setdefault("max_active_reviews", 2)                         # v0.4.0: concurrent local Verifier/Reviewer runs
    d.setdefault("max_run_minutes", 30)
    d.setdefault("max_run_minutes_complex", 60)   # v0.2.10
    d.setdefault("max_run_minutes_review", 60)                    # v0.4.0: ceiling for local Verifier/Reviewer runs
    d.setdefault("review_mode", "local")                          # v0.4.0: `local` (subscription) | `ci` (cloud action)
    d.setdefault("retry_empty_run", True)
    d.setdefault("tick_deadline_minutes", TICK_DEADLINE_MINUTES)  # v0.2.13
    d.setdefault("bash_timeout_minutes", 40)                      # v0.2.17
    d.setdefault("cleanup_worktrees_on_merge", True)
    # v0.3.0: harness-agnostic config; defaults to Claude Code + Opus 5.5 and stays
    # fully backwards-compatible with pre-v0.3.0 `claude_cmd`-only configs.
    if not d.get("agent_harness"):
        d["agent_harness"] = "claude"
    harness = str(d["agent_harness"]).strip().lower()
    preset = HARNESS_PRESETS.get(harness, HARNESS_PRESETS["custom"])
    if not d.get("agent_cmd"):
        d["agent_cmd"] = d.get("claude_cmd") or preset["cmd"]
    d.setdefault("claude_cmd", d["agent_cmd"])
    if "permission_args" not in d or d["permission_args"] is None:
        d["permission_args"] = list(preset["permission_args"])
    if not d.get("output_format"):
        d["output_format"] = preset["output_format"]
    d.setdefault("extra_args", [])
    d.setdefault("harness_cmds", {})        # per-harness absolute paths (e.g. antigravity: ...\agy.exe)
    d.setdefault("harness_extra_args", {})  # optional per-harness extra flags
    d.setdefault("headless_template", [])
    d.setdefault("interactive_template", "")
    if not d.get("interactive_agent"):
        d["interactive_agent"] = preset["interactive_agent"]
    d.setdefault("notify", {})
    g = cfg.setdefault("gates", {}).setdefault("core_document", {})
    g.setdefault("path", "docs/CORE_DOCUMENT.md")
    g.setdefault("empty_marker", "Status: EMPTY")
    g.setdefault("achieved_marker", "Status: ACHIEVED")
    cfg.setdefault("branches", {}).setdefault("base", "dev")
    cfg.setdefault("circuit_breaker", {}).setdefault("max_cycles", 3)
    cfg["circuit_breaker"].setdefault("max_ci_reruns", 2)   # v0.2.8
    cfg.setdefault("promotion", {}).setdefault("trusted_promoters", [])
    cfg["promotion"].setdefault("auto_labels", [])   # v0.2.12
    mach = cfg.setdefault("machines", {}) or {}
    cfg["machines"] = mach
    mach.setdefault("priority", [])                  # v0.4.1: ordered failover list, e.g. [workstation, drecserver]
    mach.setdefault("heartbeat_stale_seconds", 180)
    mach.setdefault("claim_settle_seconds", 8)
    mach.setdefault("lease_margin_minutes", 15)
    mach.setdefault("allow_cross_machine_fix", True)
    m = cfg.setdefault("models", {}) or {}
    cfg["models"] = m
    m.setdefault("default", "opus")
    m.setdefault("complex", "fable")
    m.setdefault("verifier", "")   # v0.4.0: local Verifier model (empty -> models.default)
    m.setdefault("reviewer", "")   # v0.4.0: local Reviewer model (empty -> models.default)
    m.setdefault("effort", {})   # v0.2.20: model name -> CLI effort level; absent = the model's default
    m.setdefault("complex_label", LABEL_COMPLEX)
    m.setdefault("by_label", {})   # v0.3.0: GitHub label -> model (or <harness>:<model>)
    m.setdefault("capped_hold_minutes", MODEL_HOLD_MINUTES)   # v0.2.9
    # `models.interview` deliberately has NO default: absence means "ask the owner at onboard".
    cfg.setdefault("labels", {})
    r = cfg.setdefault("roles", {})
    for role, base in (("planner", ["handoff", "grill-with-docs", "domain-modeling"]),
                       ("architect", ["handoff", "improve-codebase-architecture", "codebase-design"]),
                       ("implementer", ["handoff", "tdd"])):
        r.setdefault(role, {}).setdefault("skills", list(base))
    # `autonomy` deliberately has NO default: absence means "ask the owner at onboard".
    return cfg


def autonomy_of(cfg: dict[str, Any]) -> Optional[str]:
    mode = cfg.get("autonomy")
    return mode if mode in AUTONOMY_MODES else None


def auto_labels(cfg: dict[str, Any]) -> set[str]:
    """AUTONOMOUS LABELS (v0.2.12). The labels in `promotion.auto_labels`, lower-cased.
    An issue carrying one of them is released without a human: the dial stays
    `propose` for everything else. Empty = the feature is off."""
    return {str(l).lower() for l in ((cfg.get("promotion", {}) or {}).get("auto_labels") or [])}


def auto_released(labels: set[str], cfg: dict[str, Any]) -> Optional[str]:
    """The first of the issue's labels that is autonomous, or None. The owner chose
    (2026-10-21) to let one KIND of work run continuously -- collecting the sources into
    the store, which needs no decision from them -- while every other kind keeps the
    propose-and-release rhythm. The kind is named by a label, so the answer is per issue,
    not per project."""
    hits = sorted(auto_labels(cfg) & {str(l).lower() for l in labels})
    return hits[0] if hits else None


def complex_label(cfg: dict[str, Any]) -> str:
    return str(cfg["models"].get("complex_label") or LABEL_COMPLEX)


@dataclass
class AgentSlot:
    """Resolved (harness, model, cmd, extra_args) for a single run (v0.3.0)."""

    harness: str
    model: str
    cmd: str
    extra_args: list[str] = field(default_factory=list)

    @property
    def label(self) -> str:
        if self.model:
            return f"{self.harness}:{self.model}"
        return f"{self.harness}:(CLI default)"


def _default_harness(cfg: dict[str, Any]) -> str:
    d = cfg.get("dispatcher") or {}
    return str(d.get("agent_harness") or "claude").strip().lower()


def _slot_key(slot: AgentSlot, cfg: dict[str, Any]) -> str:
    """Canonical string key for logs, comments, and `model_holds`: plain `model` on the
    default harness, `<harness>:<model>` when overriding the harness."""
    if slot.harness != _default_harness(cfg):
        return slot.label
    return slot.model


def resolve_cmd(cmd: str, harness: str, is_default: bool = False) -> str:
    """Resolve an agent executable cross-platform (Windows monster PC + Linux VPS, v0.4.0).

    Checks env overrides (`ORCA_HARNESS_CMD_<HARNESS>`, `ORCA_AGENT_CMD`), existing file
    paths, PATH via `shutil.which`, and standard per-OS user install locations (so minimal
    Task Scheduler or systemd PATHs still find `agy` / `claude` without hardcoding a
    machine-specific username in a public repository).
    """
    env_override = os.environ.get(f"ORCA_HARNESS_CMD_{harness.upper()}") or (
        os.environ.get("ORCA_AGENT_CMD") if is_default else ""
    )
    if env_override:
        return env_override
    preset_cmd = str(HARNESS_PRESETS.get(harness, HARNESS_PRESETS["custom"])["cmd"])
    if cmd and Path(cmd).is_file():
        return cmd
    for candidate in (cmd, preset_cmd):
        if not candidate:
            continue
        found = shutil.which(candidate)
        if found:
            return found
    home = Path.home()
    well_known: dict[str, list[Path]] = {
        "antigravity": [
            Path(os.environ.get("LOCALAPPDATA", "")) / "agy" / "bin" / "agy.exe",
            home / ".local" / "bin" / "agy",
            home / ".antigravity" / "bin" / "agy",
        ],
        "claude": [
            home / ".npm-global" / "claude.cmd",
            home / ".local" / "bin" / "claude",
            Path("/usr/local/bin/claude"),
        ],
        "gemini": [home / ".local" / "bin" / "gemini", Path("/usr/local/bin/gemini")],
        "codex": [home / ".local" / "bin" / "codex", Path("/usr/local/bin/codex")],
    }
    for p in well_known.get(harness, []):
        if p.is_file():
            return str(p)
    return cmd or preset_cmd


def resolve_slot(spec: Any, cfg: dict[str, Any]) -> AgentSlot:
    """Resolve a `models.*` entry into an AgentSlot (v0.3.0).

    Accepts:
      - plain string `"opus"` -> uses `dispatcher.agent_harness` (default `claude`)
      - prefixed string `"antigravity:gemini-4-neon-high"` (only when the prefix is a
        known harness in HARNESS_PRESETS, so colon-bearing model ids like `"qwen3:32b"`
        stay intact)
      - mapping `{"harness": "antigravity", "model": "gemini-4-neon-high", "cmd": ..., "extra_args": [...]}`
      - an existing `AgentSlot` (returned as-is)
    """
    if isinstance(spec, AgentSlot):
        return spec
    d = cfg.get("dispatcher") or {}
    default_harness = _default_harness(cfg)
    harness = default_harness
    model = ""
    cmd_override = ""
    slot_extra: list[str] = []

    if isinstance(spec, dict):
        harness = str(spec.get("harness") or default_harness).strip().lower()
        model = str(spec.get("model") or "").strip()
        cmd_override = str(spec.get("cmd") or "").strip()
        slot_extra = [str(x) for x in (spec.get("extra_args") or [])]
    elif spec is not None:
        raw = str(spec).strip()
        if ":" in raw:
            prefix, rest = raw.split(":", 1)
            if prefix.lower() in HARNESS_PRESETS:
                harness = prefix.lower()
                model = rest.strip()
            else:
                model = raw
        else:
            model = raw

    preset = HARNESS_PRESETS.get(harness, HARNESS_PRESETS["custom"])
    harness_cmds = d.get("harness_cmds") or {}
    if cmd_override:
        cmd = cmd_override
    elif harness in harness_cmds and harness_cmds[harness]:
        cmd = str(harness_cmds[harness])
    elif harness == default_harness:
        cmd = str(d.get("agent_cmd") or d.get("claude_cmd") or preset["cmd"])
    else:
        cmd = str(preset["cmd"])
    cmd = resolve_cmd(cmd, harness, is_default=(harness == default_harness))

    # Only the default harness inherits `dispatcher.extra_args` (so Claude-specific flags
    # like `--effort high` never leak into `agy`, `gemini`, or `codex`). Secondary harnesses
    # may still declare their own flags via `dispatcher.harness_extra_args.<harness>`.
    harness_extra = d.get("harness_extra_args") or {}
    if harness == default_harness:
        extra = list(d.get("extra_args") or [])
    else:
        extra = [str(x) for x in (harness_extra.get(harness) or [])]
    extra.extend(slot_extra)
    return AgentSlot(harness=harness, model=model, cmd=cmd, extra_args=extra)


def label_model_spec(labels: set[str], cfg: dict[str, Any]) -> tuple[Optional[str], Any]:
    """Return `(matched_label, spec)` from `models.by_label` (v0.3.0), or `(None, None)`.

    Case-insensitive on GitHub label names, deterministic in `models.by_label` config
    order. If an issue carries more than one configured model label, logs a warning and
    uses the first match in config order.
    """
    by_label = (cfg.get("models") or {}).get("by_label") or {}
    if not isinstance(by_label, dict):
        return None, None
    lower_labels = {str(l).lower() for l in labels}
    matches = [(str(k), v) for k, v in by_label.items() if str(k).lower() in lower_labels]
    if len(matches) > 1:
        log.warning("multiple model labels present (%s); using `%s`",
                    ", ".join(k for k, _ in matches), matches[0][0])
    return matches[0] if matches else (None, None)


def slot_for(labels: set[str], cfg: dict[str, Any]) -> AgentSlot:
    """Resolve the harness and model for an issue's labels (v0.3.0).

    Precedence:
      1. Explicit GitHub model label in `models.by_label` (e.g. `model:neon-4`,
         `model:fable-5.2`, `model:opus-5.5`)
      2. `models.complex_label` (`complex`) -> `models.complex`
      3. `models.default` (`opus` / Opus 5.5)
    """
    _, spec = label_model_spec(labels, cfg)
    if spec is not None:
        return resolve_slot(spec, cfg)
    m = cfg["models"]
    if complex_label(cfg) in labels:
        return resolve_slot(m.get("complex"), cfg)
    return resolve_slot(m.get("default"), cfg)


def model_for(labels: set[str], cfg: dict[str, Any]) -> str:
    """THE MODEL POLICY (v0.2.5, v0.3.0). Returns the canonical model key (`model` on the
    default harness, `<harness>:<model>` when overriding the harness) chosen from
    `models.by_label`, `models.complex_label`, or `models.default`."""
    return _slot_key(slot_for(labels, cfg), cfg)


def effort_for(model: str, cfg: dict[str, Any]) -> str:
    """THE EFFORT POLICY (v0.2.20). `models.effort` maps a model name to the CLI's
    `--effort` level. A model with no entry gets no flag (its own default)."""
    e = cfg["models"].get("effort")
    return str(e.get(model) or "") if isinstance(e, dict) and model else ""


def required_labels_for(cfg: dict[str, Any]) -> dict[str, tuple[str, str]]:
    """Every workflow label that `doctor --fix` ensures on GitHub, including `complex_label`
    and every model-routing label declared in `models.by_label` (v0.3.0)."""
    required = dict(REQUIRED_LABELS)
    if complex_label(cfg) != LABEL_COMPLEX:
        required[complex_label(cfg)] = required.pop(LABEL_COMPLEX)
    by_label = (cfg.get("models") or {}).get("by_label") or {}
    if isinstance(by_label, dict):
        for name, spec in by_label.items():
            key = str(name)
            if key in required:
                continue
            if key in MODEL_LABEL_DEFAULTS:
                required[key] = MODEL_LABEL_DEFAULTS[key]
            else:
                slot = resolve_slot(spec, cfg)
                required[key] = (f"Model override: run this issue on {slot.label}", "5319E7")
    for mid in fleet_priority(cfg):
        required.setdefault(f"{HOST_LABEL_PREFIX}{mid}", (f"Route this issue explicitly to machine `{mid}`", "006B75"))
        required.setdefault(f"{CLAIM_LABEL_PREFIX}{mid}", (f"Currently claimed/leased by machine `{mid}`", "C2E0C6"))
    return required


# --------------------------------------------------------------------------- fleet failover (v0.4.1)

_last_heartbeat_publish = 0.0
_last_heartbeat_paused: Optional[bool] = None


def machine_id(cfg: dict[str, Any]) -> str:
    """Stable lowercase identifier for THIS dispatcher host (v0.4.1)."""
    raw = (os.environ.get("ORCA_MACHINE_ID")
           or str((cfg.get("machines") or {}).get("id") or "")
           or socket.gethostname() or "local")
    clean = re.sub(r"[^a-z0-9._-]+", "-", raw.strip().lower()).strip("-")
    return clean or "local"


def fleet_priority(cfg: dict[str, Any]) -> list[str]:
    """Ordered machine priority list (highest priority first); empty = single-machine mode."""
    raw = (cfg.get("machines") or {}).get("priority") or []
    return [re.sub(r"[^a-z0-9._-]+", "-", str(x).strip().lower()).strip("-")
            for x in raw if str(x).strip()]


def fleet_enabled(cfg: dict[str, Any]) -> bool:
    return len(fleet_priority(cfg)) > 0


def priority_rank(mid: str, cfg: dict[str, Any]) -> tuple[int, str]:
    """Deterministic tie-breaker rank: lower tuple wins."""
    prio = fleet_priority(cfg)
    try:
        return (prio.index(mid), mid)
    except ValueError:
        return (len(prio) + 1, mid)


def host_labels_of(labels: set[str]) -> list[str]:
    return sorted(l[len(HOST_LABEL_PREFIX):].lower()
                  for l in labels if l.lower().startswith(HOST_LABEL_PREFIX) and len(l) > len(HOST_LABEL_PREFIX))


def claim_labels_of(labels: set[str]) -> list[str]:
    return sorted(l[len(CLAIM_LABEL_PREFIX):].lower()
                  for l in labels if l.lower().startswith(CLAIM_LABEL_PREFIX) and len(l) > len(CLAIM_LABEL_PREFIX))


def winning_claimant(claims: list[str], cfg: dict[str, Any]) -> Optional[str]:
    return min(claims, key=lambda m: priority_rank(m, cfg)) if claims else None


def publish_heartbeat(cfg: dict[str, Any], paused: bool) -> None:
    """Publish this host's liveness to hidden Git ref `refs/orca/heartbeats/<machine_id>`.

    Invisible in GitHub's Branches/Tags/Issues UI, triggers zero Actions, zero emails,
    and zero merge conflicts between machines."""
    global _last_heartbeat_publish, _last_heartbeat_paused
    if DRY_RUN or not fleet_enabled(cfg):
        return
    now = time.time()
    if _last_heartbeat_paused == paused and (now - _last_heartbeat_publish) < 45:
        return
    mid = machine_id(cfg)
    payload = json.dumps({"machine": mid, "ts": now_ms(), "paused": bool(paused)}, separators=(",", ":"))
    ok_t, tree_sha, _ = run(["git", "-C", str(REPO_ROOT), "mktree"], timeout=30, input_text="")
    if not ok_t or not tree_sha.strip():
        return
    ok_c, commit_sha, _ = run(["git", "-C", str(REPO_ROOT), "-c", "user.name=orca-heartbeat",
                               "-c", "user.email=orca@local", "commit-tree", tree_sha.strip(),
                               "-m", payload], timeout=30)
    if not ok_c or not commit_sha.strip():
        return
    ok_p, _, err = run(["git", "-C", str(REPO_ROOT), "push", "-q", "--force", "origin",
                        f"{commit_sha.strip()}:{HEARTBEAT_REF_PREFIX}{mid}"], timeout=60)
    if ok_p:
        _last_heartbeat_publish = now
        _last_heartbeat_paused = paused
    else:
        log.warning("fleet heartbeat push failed for `%s`: %s", mid, err.strip()[:160])


def read_heartbeats(cfg: dict[str, Any], self_paused: bool) -> dict[str, dict[str, Any]]:
    """Fetch all fleet heartbeats in one git call and compute online/paused status."""
    if not fleet_enabled(cfg):
        return {}
    stale_ms = int(float((cfg.get("machines") or {}).get("heartbeat_stale_seconds", 180)) * 1000)
    run(["git", "-C", str(REPO_ROOT), "fetch", "-q", "--no-tags", "--prune", "origin",
         f"+{HEARTBEAT_REF_PREFIX}*:{REMOTE_HB_PREFIX}*"], timeout=60)
    ok, refs_out, _ = run(["git", "-C", str(REPO_ROOT), "for-each-ref",
                           "--format=%(refname)", REMOTE_HB_PREFIX], timeout=30)
    now = now_ms()
    hbs: dict[str, dict[str, Any]] = {}
    if ok:
        for ref in refs_out.splitlines():
            ref = ref.strip()
            if not ref.startswith(REMOTE_HB_PREFIX):
                continue
            mid = ref[len(REMOTE_HB_PREFIX):].strip().lower()
            ok_m, msg, _ = run(["git", "-C", str(REPO_ROOT), "log", "-1", "--format=%B", ref], timeout=15)
            if not ok_m:
                continue
            try:
                data = json.loads(msg.strip())
            except json.JSONDecodeError:
                continue
            ts = int(data.get("ts") or 0)
            hbs[mid] = {
                "ts": ts,
                "paused": bool(data.get("paused")),
                "online": (now - ts) <= stale_ms if ts else False,
                "age_s": max(0, int((now - ts) / 1000)) if ts else -1,
            }
    self_id = machine_id(cfg)
    hbs[self_id] = {"ts": now, "paused": bool(self_paused), "online": True, "age_s": 0}
    return hbs


def active_default_owner(cfg: dict[str, Any], heartbeats: dict[str, dict[str, Any]],
                         self_id: str, self_paused: bool) -> Optional[str]:
    """Highest-priority machine in `machines.priority` that is currently online & unpaused.

    Default unassigned work goes to the first machine in `priority` (e.g. `workstation`)
    when available, and fails over automatically to the next online machine (`drecserver`)
    when every higher-priority machine is offline or paused."""
    prio = fleet_priority(cfg)
    if not prio:
        return self_id
    for mid in prio:
        hb = heartbeats.get(mid)
        if mid == self_id:
            if not self_paused:
                return mid
            continue
        if hb and hb.get("online") and not hb.get("paused"):
            return mid
    return None


def lease_expired_on(kind: str, number: int, claimant: str) -> bool:
    """True if the latest `<!-- orca:claim host=<claimant> expires=<ms> -->` marker has expired."""
    raw = gh_json([kind, "view", str(number), "--json", "comments"]) or {}
    latest_exp: Optional[int] = None
    for c in raw.get("comments", []) or []:
        for m in _CLAIM_MARKER_RE.finditer(c.get("body") or ""):
            if m.group(1).lower() == claimant.lower():
                latest_exp = int(m.group(2))
    return latest_exp is not None and now_ms() >= latest_exp


def should_own_item(labels: set[str], cfg: dict[str, Any], heartbeats: dict[str, dict[str, Any]],
                    self_id: str, self_paused: bool,
                    lease_expired_fn: Optional[Callable[[str], bool]] = None) -> tuple[bool, Optional[str]]:
    """Pure fleet ownership predicate (v0.4.1; formally verified in tests/models/).

    Returns `(should_own, stale_claim_to_steal)`:
      1. Explicit `host:<X>` label always wins (only `<X>` may run it).
      2. Active `claimed:<Y>` keeps ownership sticky (even if a higher-priority machine
         wakes up mid-run). If `<Y>` is offline AND its lease expired, the current
         `active_default_owner` may cleanly steal the claim.
      3. Unassigned items go strictly to `active_default_owner`.
    """
    if not fleet_enabled(cfg):
        return True, None
    hosts = host_labels_of(labels)
    if hosts:
        return (self_id in hosts), None
    claims = claim_labels_of(labels)
    if claims:
        winner = winning_claimant(claims, cfg)
        if winner == self_id:
            return True, None
        assert winner is not None
        hb = heartbeats.get(winner)
        winner_online = bool(hb and hb.get("online"))
        if not winner_online and lease_expired_fn is not None and lease_expired_fn(winner):
            owner = active_default_owner(cfg, heartbeats, self_id, self_paused)
            if owner == self_id:
                return True, winner
        return False, None
    owner = active_default_owner(cfg, heartbeats, self_id, self_paused)
    return (owner == self_id), None


def try_claim(kind: str, number: int, cfg: dict[str, Any], self_id: str,
              lease_minutes: float, steal_from: Optional[str] = None) -> bool:
    """Two-phase sticky claim with deterministic priority tie-break (v0.4.1)."""
    if not fleet_enabled(cfg):
        return True
    my_label = f"{CLAIM_LABEL_PREFIX}{self_id}"
    remove = [f"{CLAIM_LABEL_PREFIX}{steal_from}"] if steal_from and steal_from != self_id else []
    expires = now_ms() + int(lease_minutes * 60_000)
    if DRY_RUN:
        log.info("[dry-run] %s #%s: would claim `%s`", kind, number, my_label)
        return True
    gh_label(kind, number, add=[my_label], remove=remove)
    gh_comment(kind, number,
               f"Claimed by `{self_id}`" + (f" (took over expired lease from `{steal_from}`)" if steal_from else "")
               + f".\n<!-- orca:claim host={self_id} expires={expires} -->")
    settle = float((cfg.get("machines") or {}).get("claim_settle_seconds", 8))
    if settle > 0:
        time.sleep(settle)
    raw = gh_read([kind, "view", str(number), "--json", "labels"])
    if raw is None:
        return False
    live_labels = {l["name"] for l in raw.get("labels", [])}
    claims = claim_labels_of(live_labels)
    winner = winning_claimant(claims, cfg)
    if winner != self_id:
        log.info("%s #%s: claim tie-break lost to `%s` -> releasing `%s`", kind, number, winner, my_label)
        gh_label(kind, number, remove=[my_label])
        return False
    return True


def parse_github_cycle_count(comments_text: str) -> int:
    """Compute durable circuit-breaker cycle count from GitHub marker comments (v0.4.3).

    Supports `<!-- orca:cycle=N -->`, `<!-- orca:cycle-refund -->` (session-limit / cap /
    unmet-dependency refund), and `<!-- orca:breaker-reset -->` (human reset or Reviewer
    milestone reset). Pure function; formally verified in `tests/models/`.
    """
    count = 0
    for m in _CYCLE_MARKER_RE.finditer(comments_text or ""):
        token = m.group(1)
        if token == "breaker-reset":
            count = 0
        elif token == "cycle-refund":
            count = max(0, count - 1)
        elif m.group(2):
            count = int(m.group(2))
    return count


def github_cycle_count(issue_number: int) -> int:
    """Read the durable circuit-breaker cycle count from GitHub comments (v0.4.1/v0.4.3)."""
    raw = gh_json(["issue", "view", str(issue_number), "--json", "comments"]) or {}
    joined = "\n".join((c.get("body") or "") for c in (raw.get("comments", []) or []))
    return parse_github_cycle_count(joined)


def record_cycle_refund(issue_number: int, why: str) -> None:
    """Persist a cycle refund marker on GitHub so `github_cycle_count` never undoes a refund (v0.4.3)."""
    if not DRY_RUN:
        gh_comment("issue", issue_number, f"Cycle refunded ({why}).\n<!-- orca:cycle-refund -->")


def max_active_issues_for(cfg: dict[str, Any], host: Optional[str] = None) -> int:
    """Effective max concurrent issue runs for `host` (v0.4.3).

    Precedence: `ORCA_MAX_ACTIVE_ISSUES` env var > `machines.max_active_issues_by_host[host]`
    > `dispatcher.max_active_issues` (default 3). Always >= 1.
    """
    env_v = os.environ.get("ORCA_MAX_ACTIVE_ISSUES", "").strip()
    if env_v.isdigit() and int(env_v) >= 1:
        return int(env_v)
    mid = (host or machine_id(cfg)).strip().lower()
    by_host = (cfg.get("machines") or {}).get("max_active_issues_by_host") or {}
    if isinstance(by_host, dict):
        for k, v in by_host.items():
            if str(k).strip().lower() == mid:
                return max(1, int(v))
    return max(1, int((cfg.get("dispatcher") or {}).get("max_active_issues", 3)))


def max_active_reviews_for(cfg: dict[str, Any], host: Optional[str] = None) -> int:
    """Effective max concurrent local Verifier/Reviewer runs for `host` (v0.4.3).

    Precedence: `ORCA_MAX_ACTIVE_REVIEWS` env var > `machines.max_active_reviews_by_host[host]`
    > `dispatcher.max_active_reviews` (default 2). Always >= 1.
    """
    env_v = os.environ.get("ORCA_MAX_ACTIVE_REVIEWS", "").strip()
    if env_v.isdigit() and int(env_v) >= 1:
        return int(env_v)
    mid = (host or machine_id(cfg)).strip().lower()
    by_host = (cfg.get("machines") or {}).get("max_active_reviews_by_host") or {}
    if isinstance(by_host, dict):
        for k, v in by_host.items():
            if str(k).strip().lower() == mid:
                return max(1, int(v))
    return max(1, int((cfg.get("dispatcher") or {}).get("max_active_reviews", 2)))


def ensure_pr_worktree(pr: PR, issue: Optional[Issue], cfg: dict[str, Any]) -> Optional[str]:
    """Create a local worktree tracking `origin/<pr.head>` for cross-machine fix runs (v0.4.1)."""
    if not (cfg.get("machines") or {}).get("allow_cross_machine_fix", True):
        return None
    run(["git", "-C", str(REPO_ROOT), "fetch", "-q", "origin", pr.head], timeout=90)
    wt_name = f"issue-{issue.number}" if issue else f"pr-{pr.number}"
    res = act(f"PR #{pr.number}: cross-machine fix -> create local worktree {wt_name} for {pr.head}",
              lambda: orca_create_worktree(wt_name, f"origin/{pr.head}", issue.number if issue else None))
    if DRY_RUN:
        return None
    path = worktree_path(wt_name, res)
    if not path:
        return None
    run(["git", "-C", path, "checkout", "-B", pr.head, f"origin/{pr.head}"], timeout=60)
    return path


def run_ceiling_minutes(labels: set[str], cfg: dict[str, Any]) -> float:
    """v0.2.10: `dispatcher.max_run_minutes`, or `max_run_minutes_complex` for an issue
    carrying the complex label -- the most capable model on the largest work gets longer
    before the kill (issue #41's first run was killed at 30 min with nothing to show)."""
    d = cfg["dispatcher"]
    if complex_label(cfg) in labels:
        return float(d.get("max_run_minutes_complex") or d["max_run_minutes"])
    return float(d["max_run_minutes"])


def run_log_path(log_name: str) -> Path:
    return RUNS_DIR / f"{log_name}.log"


def stamped(log_name: str) -> str:
    """A log name unique to ONE spawn. Cycle numbers repeat (a refunded or reset cycle
    comes round again) and the log is opened for append, so without the stamp a new run
    would start on top of a dead run's output -- and its last line, if it was the
    session-limit message, would get a working run killed as a limit death."""
    return f"{log_name}-{datetime.now().strftime('%Y%m%dT%H%M%S')}"


def run_hit_limit(log_name: Optional[str]) -> Optional[str]:
    """If the run's log is the subscription-limit message, return the human-readable
    reset phrase (possibly empty); None when the run ended for any other reason. Only
    the tail is read: a run that worked for twenty minutes and THEN hit the limit still
    counts as a limit death, but the file may be large. The message must be the run's
    LAST output (the final non-empty lines), and it must be the CLI speaking rather than
    the agent: see `_death_text` for what counts as the run's own voice. This is read on
    LIVE runs every tick, so "it prints more afterwards" is not a defence -- the phrase
    only has to sit at the end of the log at one tick."""
    last_lines = _death_text(log_name)
    if not last_lines or not _LIMIT_RE.search(last_lines):
        return None
    m = _LIMIT_REL_RESET_RE.search(last_lines)
    if m and any(m.groups()):
        return m.group(0).strip()
    m = _LIMIT_RESET_RE.search(last_lines)
    return m.group(0) if m else ""


def _stream_message(line: str) -> bool:
    """True for one non-terminal `stream-json` message line (Claude `system`/`assistant`/
    `user`, Antigravity `status`/`step`/`text`/`tool_*`, etc.). What it carries is
    whatever the agent read, wrote, or got back from a tool, so it is never evidence of
    how the run ENDED. Terminal `result` and explicit `error` frames return False so
    `_death_text` and `_log_last_lines` still see CLI errors."""
    line = line.strip()
    if not line.startswith("{"):
        return False
    try:
        data = json.loads(line)
    except json.JSONDecodeError:
        return False
    if not isinstance(data, dict):
        return False
    if data.get("type") in ("result", "error", "turn.failed"):
        return False
    if data.get("event") in ("result", "error"):
        return False
    if "conversation_id" in data and "status" in data and "usage" in data:
        return False
    return True


def _log_last_lines(log_name: Optional[str]) -> str:
    """The last three non-empty lines of a run log that are not `stream-json` messages,
    read from its `USAGE_TAIL_BYTES` tail; "" if unreadable. That window is large because
    one `stream-json` line -- a single message of a live run -- is routinely tens of
    kilobytes, and a smaller one would hand the detectors the middle of a line instead of
    the end of the log. The first line of the window is dropped when there is more file
    before it, for the same reason `_stream_message` exists: the window starts mid-message
    and half a tool result is not evidence either. So these are the last three lines the
    run wrote OUTSIDE the stream, not its last three lines: a plain line from early in the
    window surfaces here even if the run worked for an hour afterwards. Since v0.2.11 the
    only plain lines are the CLI's own, which is what the detectors want; before it, the
    whole log was plain and this was the tail of everything."""
    if not log_name:
        return ""
    path = run_log_path(log_name)
    try:
        with path.open("rb") as fh:
            fh.seek(0, os.SEEK_END)
            size = fh.tell()
            fh.seek(max(0, size - USAGE_TAIL_BYTES))
            tail = fh.read().decode("utf-8", errors="replace")
    except OSError:
        return ""
    lines = tail.splitlines()[1:] if size > USAGE_TAIL_BYTES else tail.splitlines()
    return "\n".join([ln for ln in lines if ln.strip() and not _stream_message(ln)][-3:])


def run_out_of_credits(log_name: Optional[str]) -> bool:
    """True when the run's last output is the CLI's "You're out of usage credits. Switch
    to another model ..." message (v0.2.9): the MODEL's usage cap -- Fable's weekly
    allowance, typically -- not the subscription's session limit. It exits at once with
    that one line, so before v0.2.9 it looked like an empty run: retry into the same
    wall, then `needs-human` with nothing to answer."""
    return bool(_CREDITS_RE.search(_death_text(log_name)))


def _normalize_result(data: dict[str, Any]) -> Optional[dict[str, Any]]:
    """Normalize a terminal JSON event from any supported agent CLI (v0.3.0).

    Supports:
      - Claude Code (`json` / `stream-json`): `{"type": "result", ...}`
      - Antigravity (`agy --output-format stream-json`): `{"event": "result", "result": {...}}`
      - Antigravity (`agy --output-format json`): `{"conversation_id": ..., "status": ..., "usage": ...}`
      - Gemini CLI (`stream-json` / `json`): `{"type": "result", "status": ..., "stats": ...}`
      - Codex CLI (`exec --json`): `{"type": "turn.completed" | "turn.failed" | "error", ...}`
    """
    if not isinstance(data, dict):
        return None
    # Antigravity stream-json envelope
    if data.get("event") == "result" and isinstance(data.get("result"), dict):
        inner = data["result"]
        u = inner.get("usage") or {}
        status = str(inner.get("status") or "").upper()
        is_err = bool(inner.get("error")) or (status not in ("", "SUCCESS", "OK"))
        return {
            "type": "result",
            "is_error": is_err,
            "num_turns": int(inner.get("num_turns") or 0),
            "duration_ms": float(inner.get("duration_seconds") or 0.0) * 1000.0,
            "total_cost_usd": float(inner.get("total_cost_usd") or 0.0),
            "usage": {
                "input_tokens": int(u.get("input_tokens") or 0),
                "output_tokens": int(u.get("output_tokens") or 0),
                "cache_read_input_tokens": int(u.get("cache_read_tokens") or u.get("cache_read_input_tokens") or 0),
                "cache_creation_input_tokens": int(u.get("cache_creation_input_tokens") or 0),
                "thinking_tokens": int(u.get("thinking_tokens") or 0),
            },
            "result": str(inner.get("error") or inner.get("response") or ""),
        }
    # Antigravity single-object json envelope
    if "conversation_id" in data and "status" in data and "usage" in data:
        u = data.get("usage") or {}
        status = str(data.get("status") or "").upper()
        is_err = bool(data.get("error")) or (status not in ("", "SUCCESS", "OK"))
        return {
            "type": "result",
            "is_error": is_err,
            "num_turns": int(data.get("num_turns") or 0),
            "duration_ms": float(data.get("duration_seconds") or 0.0) * 1000.0,
            "total_cost_usd": float(data.get("total_cost_usd") or 0.0),
            "usage": {
                "input_tokens": int(u.get("input_tokens") or 0),
                "output_tokens": int(u.get("output_tokens") or 0),
                "cache_read_input_tokens": int(u.get("cache_read_tokens") or u.get("cache_read_input_tokens") or 0),
                "cache_creation_input_tokens": int(u.get("cache_creation_input_tokens") or 0),
                "thinking_tokens": int(u.get("thinking_tokens") or 0),
            },
            "result": str(data.get("error") or data.get("response") or ""),
        }
    # Claude Code (`type == "result"`) and Gemini CLI (`type == "result"`)
    if data.get("type") == "result":
        u = data.get("usage") or data.get("stats") or {}
        status = str(data.get("status") or "").lower()
        is_err = bool(data.get("is_error")) or bool(data.get("error")) or (status == "error")
        dur_ms = float(data.get("duration_ms") or (float(data.get("duration_seconds") or 0.0) * 1000.0))
        return {
            "type": "result",
            "is_error": is_err,
            "num_turns": int(data.get("num_turns") or u.get("turns") or 0),
            "duration_ms": dur_ms,
            "total_cost_usd": float(data.get("total_cost_usd") or 0.0),
            "usage": {
                "input_tokens": int(u.get("input_tokens") or 0),
                "output_tokens": int(u.get("output_tokens") or 0),
                "cache_read_input_tokens": int(u.get("cache_read_input_tokens") or u.get("cache_read_tokens") or u.get("cached") or 0),
                "cache_creation_input_tokens": int(u.get("cache_creation_input_tokens") or 0),
                "thinking_tokens": int(u.get("thinking_tokens") or 0),
            },
            "result": str(data.get("error") or data.get("result") or data.get("response") or ""),
        }
    # Codex CLI (`turn.completed` / `turn.failed` / `error`)
    if data.get("type") in ("turn.completed", "turn.failed", "error"):
        u = data.get("usage") or {}
        is_err = data.get("type") != "turn.completed"
        err_obj = data.get("error")
        err_msg = err_obj.get("message", "") if isinstance(err_obj, dict) else str(err_obj or data.get("message") or "")
        return {
            "type": "result",
            "is_error": is_err,
            "num_turns": 1,
            "duration_ms": 0.0,
            "total_cost_usd": 0.0,
            "usage": {
                "input_tokens": int(u.get("input_tokens") or 0),
                "output_tokens": int(u.get("output_tokens") or 0),
                "cache_read_input_tokens": int(u.get("cached_input_tokens") or 0),
                "cache_creation_input_tokens": 0,
                "thinking_tokens": 0,
            },
            "result": err_msg,
        }
    return None


def run_result(log_name: Optional[str]) -> Optional[dict[str, Any]]:
    """The normalized JSON result a v0.2.11+ run prints as its last line (Claude,
    Antigravity, Gemini CLI, or Codex `stream-json` / `json`). None for a plain-text log,
    anything unparseable, and -- the case the live paths depend on -- a run still going,
    whose last line is an intermediate stream message, not a terminal result."""
    if not log_name:
        return None
    path = run_log_path(log_name)
    try:
        with path.open("rb") as fh:
            fh.seek(0, os.SEEK_END)
            size = fh.tell()
            fh.seek(max(0, size - USAGE_TAIL_BYTES))
            tail = fh.read().decode("utf-8", errors="replace")
    except OSError:
        return None
    for line in reversed(tail.splitlines()):
        line = line.strip()
        if not line:
            continue
        if not line.startswith("{"):
            return None
        try:
            data = json.loads(line)
        except json.JSONDecodeError:
            return None
        return _normalize_result(data)
    return None


def _death_text(log_name: Optional[str]) -> str:
    """What the limit / credits detectors look at: the CLI's own voice, never the
    agent's. For a JSON result (a finished v0.2.11 run), the `result` text -- and only
    when the run errored or made at most one turn: a healthy thirty-turn run whose final
    message merely mentions the limit (an agent editing this file, say) is not a death.
    Otherwise -- a live run, or a pre-v0.2.11 plain log -- the last three non-empty lines
    that are not `stream-json` messages, which is the same guard for the live path."""
    res = run_result(log_name)
    if res is not None:
        if res.get("is_error") or int(res.get("num_turns") or 0) <= 1:
            return str(res.get("result") or "")
        return ""
    return _log_last_lines(log_name)


def limit_until_ms(reset_phrase: str) -> int:
    """Turn "resets 7:10pm (Europe/Amsterdam)" or "Resets in 3h0m13s" into an epoch-ms
    hold deadline (adding LIMIT_MARGIN_MINUTES); anything unreadable holds
    LIMIT_FALLBACK_MINUTES."""
    rel = _LIMIT_REL_RESET_RE.search(reset_phrase or "")
    if rel and any(rel.groups()):
        hours = int(rel.group(1) or 0)
        mins = int(rel.group(2) or 0)
        secs = int(rel.group(3) or 0)
        total_ms = ((hours * 3600) + (mins * 60) + secs + LIMIT_MARGIN_MINUTES * 60) * 1000
        return now_ms() + total_ms
    now = datetime.now().astimezone()
    m = _LIMIT_RESET_RE.search(reset_phrase or "")
    if not m:
        return now_ms() + LIMIT_FALLBACK_MINUTES * 60_000
    hour, minute, ampm, zone = int(m.group(1)), int(m.group(2) or 0), m.group(3), m.group(4)
    if ampm:
        hour = hour % 12 + (12 if ampm.lower() == "pm" else 0)
    tz = now.tzinfo
    if zone:
        try:
            from zoneinfo import ZoneInfo
            tz = ZoneInfo(zone.strip())
        except Exception:  # noqa: BLE001 -- unknown zone name or no tzdata: local zone is close enough
            pass
    local_now = now.astimezone(tz)
    target = local_now.replace(hour=hour, minute=minute, second=0, microsecond=0)
    if target <= local_now:
        target += timedelta(days=1)
    target += timedelta(minutes=LIMIT_MARGIN_MINUTES)
    return int(target.timestamp() * 1000)


def limit_hold(state: "State") -> Optional[str]:
    """Describe the active session-limit hold, or None when runs may start."""
    lim = state.limit or {}
    until = int(lim.get("until", 0) or 0)
    if until <= now_ms():
        return None
    when = datetime.fromtimestamp(until / 1000).astimezone().strftime("%H:%M")
    return f"session limit hit ({lim.get('reason') or 'no reset time given'}); holding new runs until {when}"


def set_limit_hold(state: "State", reset_phrase: str, seen_in: str) -> str:
    until = limit_until_ms(reset_phrase)
    lim = state.limit or {}
    if int(lim.get("until", 0) or 0) < until:
        state.limit = {"until": until, "reason": reset_phrase or "no reset time given",
                       "seen": now_ms(), "run": seen_in}
        state.save()
        log.warning("%s", limit_hold(state))
    return limit_hold(state) or ""


def model_hold(state: "State", model: str) -> Optional[str]:
    """Describe the active usage-cap hold on `model` (v0.2.9), or None when its runs may
    start. Only runs that would use this model are held; the others flow."""
    h = (state.model_holds or {}).get(model or "(CLI default)") or {}
    until = int(h.get("until", 0) or 0)
    if until <= now_ms():
        return None
    when = datetime.fromtimestamp(until / 1000).astimezone().strftime("%H:%M")
    return f"`{model or 'CLI default'}` is out of usage credits; holding its runs until {when}"


def set_model_hold(state: "State", model: str, cfg: dict[str, Any], seen_in: str) -> tuple[str, bool]:
    """Hold `model` for `models.capped_hold_minutes` (the message names no reset time; a
    re-try after the hold costs nothing, the run exits at once). Returns the description
    and whether this is the FIRST hold of a cap episode: a re-hold right after a hold
    expired is the same episode, and gets a log line instead of another comment."""
    key = model or "(CLI default)"
    minutes = int(cfg["models"].get("capped_hold_minutes") or MODEL_HOLD_MINUTES)
    prev = (state.model_holds or {}).get(key) or {}
    prev_until = int(prev.get("until", 0) or 0)
    same_episode = bool(prev_until) and now_ms() - prev_until < 2 * minutes * 60_000
    state.model_holds[key] = {"until": now_ms() + minutes * 60_000, "seen": now_ms(), "run": seen_in,
                              "episode": prev.get("episode") if same_episode else now_ms()}
    state.save()
    desc = model_hold(state, model) or ""
    log.warning("%s (re-try every %s min)", desc, minutes)
    return desc, not same_episode


def capped_comment(model: str, hold: str, cfg: dict[str, Any]) -> str:
    """What a capped model's death says on the item. The way out -- drop the override
    label and fall back to the default model -- only exists when it is a NON-default
    model (`complex` or a `models.by_label` target) that is capped: model_for() gives
    every plain issue the default one already, so offering it there names a label the
    issue does not carry and a model that is the one out of credits."""
    m = cfg["models"]
    default = model_for(set(), cfg) or "the CLI default"
    complex_model = model_for({complex_label(cfg)}, cfg)
    way_out = ""
    if model and model != default:
        by_label = m.get("by_label") or {}
        override_labels = [
            str(k) for k, v in (by_label.items() if isinstance(by_label, dict) else ())
            if _slot_key(resolve_slot(v, cfg), cfg) == model
        ]
        if model == complex_model:
            extra = f" (or `{'`, `'.join(override_labels)}`)" if override_labels else ""
            way_out = f" To run this on `{default}` now, remove the `{complex_label(cfg)}` label{extra}."
        elif override_labels:
            names = "` / `".join(override_labels)
            way_out = f" To run this on `{default}` now, remove the `{names}` label."
    return (f"The headless run died because the `{model or 'CLI default'}` model is out of usage "
            f"credits (the subscription's cap for that model, which resets on its own schedule), "
            f"not on this issue. Not counted against the circuit breaker. The dispatcher holds "
            f"every run that would use `{model}` and re-tries every "
            f"{int(m.get('capped_hold_minutes') or MODEL_HOLD_MINUTES)} minutes until it is back "
            f"({hold}); runs on other models continue.{way_out}")


def capped_run(state: "State", cfg: dict[str, Any], model: str, log_name: str, what: str,
               kind: str = "", number: Optional[int] = None) -> None:
    """A run died on `model`'s usage cap (v0.2.9): hold that model and say so ONCE per
    cap episode -- on the item, if there is one, and in the log for the re-holds within
    an episode and for the backlog audit, which has no item to comment on. `what` is the
    caller's own description of the death. The caller refunds its own cycle first: a
    refund means something different at each of the three sites."""
    hold, first = set_model_hold(state, model, cfg, log_name)
    if first and number:
        act(f"{what}; {hold}", lambda: gh_comment(kind, number, capped_comment(model, hold, cfg)))
    else:
        log.info("%s; %s", what, hold)


def run_held(state: "State", model: str, what: str) -> bool:
    """True when no new run for `what` may start: the subscription's session limit holds
    every model, a usage cap holds only its own (v0.2.9). The reason is logged; the
    caller just skips the item and comes back on a later tick."""
    hold = limit_hold(state) or model_hold(state, model)
    if hold:
        log.debug("%s held: %s", what, hold)
    return bool(hold)


# --------------------------------------------------------------------------- usage (v0.2.11)

_RUN_KIND_RE = re.compile(
    r"^(?:(issue)-(\d+)-(?:cycle|retry-c)\d+|(pr)-(\d+)-(fix|verify|review|advisory)-c?\d+|(backlog)-audit)"
)
_RUN_STAMP_RE = re.compile(r"-(\d{8}T\d{6})$")   # what `stamped()` appends to a log name


def _kind_and_ref(name: str) -> tuple[str, Optional[int]]:
    """A run log's kind (`issue`, `fix`, `verify`, `review`, `advisory`, `audit`, `other`) and ref."""
    m = _RUN_KIND_RE.match(name)
    if not m:
        return "other", None
    if m.group(6):
        return "audit", None
    if m.group(3):
        return m.group(5) or "fix", int(m.group(4))
    return "issue", int(m.group(2))


def _run_started_ms(name: str) -> Optional[int]:
    """When the run was spawned, read back from the stamp `stamped()` puts on its log
    name. The state entry that knew it is popped when the run is reaped, and a killed run
    is measured after that; the name outlives it."""
    m = _RUN_STAMP_RE.search(name)
    if not m:
        return None
    try:
        return int(datetime.strptime(m.group(1), "%Y%m%dT%H%M%S").timestamp() * 1000)
    except ValueError:
        return None


def _live_run_logs(state: "State") -> set[str]:
    """Every log a run may still be writing to, from the dispatcher's own bookkeeping. It
    pops `run` / `fix` / `audit` in the same tick it reaps a run, so a log named by none
    of them belongs to a run that is over -- however it ended."""
    names = {(s.get("run") or {}).get("log") for s in state.issues.values()}
    names |= {(s.get("fix") or {}).get("log") for s in state.prs.values()}
    names |= {(s.get("verify") or {}).get("log") for s in state.prs.values()}
    names |= {(s.get("review") or {}).get("log") for s in state.prs.values()}
    names.add(((state.backlog or {}).get("audit") or {}).get("name"))
    return {n for n in names if n}


def _killed_record(name: str, path: Path) -> dict[str, Any]:
    """A partial usage record for a finished run that left no result line: killed at its
    ceiling (SIGKILL writes nothing) or crashed. Without it the USAGE block understates
    by exactly the most expensive class of run there is -- the ones that ran to the wall
    -- and, worse, silently: the log is never added to `runs`, so every tick for ever
    re-opens and re-parses it. Turns come from the `assistant` messages the stream did
    write; tokens and cost cannot be recovered, so they are zero and `killed` says why."""
    turns = 0
    try:
        with path.open("r", encoding="utf-8", errors="replace") as fh:
            for line in fh:                     # a run killed at the wall can leave a big log
                if ('"type":"assistant"' in line or '"type": "assistant"' in line
                        or '"event":"turn"' in line or '"event": "turn"' in line):
                    turns += 1
        ended = int(path.stat().st_mtime * 1000)
    except OSError:
        ended = now_ms()
    started = _run_started_ms(name)
    kind, ref = _kind_and_ref(name)
    return {"kind": kind, "ref": ref, "at": now_ms(), "killed": True, "turns": turns,
            "cost": 0.0, "in": 0, "out": 0, "cache_read": 0, "cache_create": 0,
            "minutes": round((ended - started) / 60_000, 1) if started else 0.0,
            "error": True}


def _usage_fields(res: dict[str, Any]) -> dict[str, Any]:
    u = res.get("usage") or {}
    return {"turns": int(res.get("num_turns") or 0), "cost": float(res.get("total_cost_usd") or 0.0),
            "in": int(u.get("input_tokens") or 0), "out": int(u.get("output_tokens") or 0),
            "cache_read": int(u.get("cache_read_input_tokens") or u.get("cache_read_tokens") or 0),
            "cache_create": int(u.get("cache_creation_input_tokens") or 0),
            "minutes": round(float(res.get("duration_ms") or 0) / 60_000, 1),
            "error": bool(res.get("is_error"))}


def collect_run_usage(state: "State") -> None:
    """Record every finished headless run's turns, tokens and cost (v0.2.11), from the
    JSON result at the end of its log. A run that left no result line -- killed at its
    ceiling, or crashed -- is recorded from what its log does show, so that the costliest
    class of run is not missing from the totals without saying so. Idempotent: a log is
    read once; a run still going is skipped. `usage.since` bounds the scan, which is what
    keeps pre-v0.2.11 plain logs out of it."""
    u = state.usage
    runs = u.setdefault("runs", {})
    since = int(u.setdefault("since", now_ms()))
    try:
        paths = list(RUNS_DIR.glob("*.log"))
    except OSError:
        return
    live = _live_run_logs(state)
    changed = False
    for path in paths:
        name = path.stem
        if name in runs:
            continue
        try:
            if int(path.stat().st_mtime * 1000) < since:
                continue
        except OSError:
            continue
        res = run_result(name)
        if res is None:
            if name in live:
                continue            # still going: the result line is its last, at exit
            rec = _killed_record(name, path)
        else:
            kind, ref = _kind_and_ref(name)
            rec = {"kind": kind, "ref": ref, "at": now_ms(), **_usage_fields(res)}
        runs[name] = rec
        changed = True
        log.info("usage: %s -> %s turns, %s in / %s out (+%s cached), $%.2f, %s min%s", name, rec["turns"],
                 rec["in"], rec["out"], rec["cache_read"], rec["cost"], rec["minutes"],
                 " (killed, no result line)" if rec.get("killed") else " (error)" if rec["error"] else "")
    if changed:
        state.save()


def parse_ci_log(text: str) -> dict[str, dict[str, Any]]:
    """Per-job usage from a `gh run view --log` dump (v0.2.11, v0.3.0): supports both
    pretty-printed JSON (`claude-code-action`) and single-line JSON/NDJSON envelopes
    (`agy`, `gemini`, `codex`). The last value per job wins."""
    jobs: dict[str, dict[str, Any]] = {}
    key = {
        "num_turns": "turns",
        "total_cost_usd": "cost",
        "input_tokens": "in",
        "output_tokens": "out",
        "cache_read_input_tokens": "cache_read",
        "cache_read_tokens": "cache_read",
        "cached_input_tokens": "cache_read",
        "cache_creation_input_tokens": "cache_create",
        "thinking_tokens": "thinking",
    }
    for m in _CI_USAGE_RE.finditer(text):
        job, field_, val = m.group(1).strip(), m.group(2), m.group(3)
        rec = jobs.setdefault(job, {})
        rec[key[field_]] = float(val) if field_ == "total_cost_usd" else int(float(val))
    for line in text.splitlines():
        if "\t" not in line or "{" not in line:
            continue
        parts = line.split("\t", 2)
        if len(parts) < 3:
            continue
        job = parts[0].strip()
        brace = parts[2].find("{")
        if brace < 0:
            continue
        try:
            obj = json.loads(parts[2][brace:])
        except json.JSONDecodeError:
            continue
        norm = _normalize_result(obj)
        if norm is None:
            continue
        rec = jobs.setdefault(job, {})
        fields = _usage_fields(norm)
        for k in ("turns", "cost", "in", "out", "cache_read", "cache_create"):
            if fields.get(k):
                rec[k] = fields[k]
    return jobs


def collect_ci_usage(state: "State") -> None:
    """Record the Verifier's and Reviewer's usage per completed CI run (v0.2.11), read
    once from the run's log. Bounded to runs created after `usage.since`."""
    u = state.usage
    ci = u.setdefault("ci", {})
    since = int(u.setdefault("since", now_ms()))
    runs = gh_json(["run", "list", "--workflow", PIPELINE_FILE.name, "--limit", "10",
                    "--json", "databaseId,status,conclusion,createdAt,headBranch"]) or []
    changed = False
    for raw in runs:
        rid = str(raw.get("databaseId"))
        if rid in ci or raw.get("status") != "completed" or iso_ms(raw.get("createdAt")) < since:
            continue
        ok, out, _ = run(["gh", "run", "view", rid, "--log"], timeout=SUBPROCESS_TIMEOUT)
        if not ok:
            continue
        jobs = parse_ci_log(out)
        ci[rid] = {"branch": raw.get("headBranch"), "conclusion": raw.get("conclusion"), "at": now_ms(),
                   "jobs": jobs}
        changed = True
        for job, rec in jobs.items():
            log.info("usage: CI run %s job %s -> %s turns, $%.2f", rid, job, rec.get("turns", 0), rec.get("cost", 0.0))
    if changed:
        state.save()


def usage_summary(state: "State") -> str:
    """The board's usage block: totals by kind, then the costliest items."""
    u = state.usage or {}
    runs = u.get("runs") or {}
    ci = u.get("ci") or {}
    if not runs and not ci:
        return "USAGE: nothing measured yet (runs started before v0.2.11 are not counted)"
    by_kind: dict[str, dict[str, float]] = {}
    by_ref: dict[str, dict[str, float]] = {}

    def add(bucket: dict[str, dict[str, float]], k: str, rec: dict[str, Any]) -> None:
        b = bucket.setdefault(k, {"runs": 0, "turns": 0, "cost": 0.0, "tokens": 0})
        b["runs"] += 1
        b["turns"] += int(rec.get("turns") or 0)
        b["cost"] += float(rec.get("cost") or 0.0)
        b["tokens"] += int(rec.get("in") or 0) + int(rec.get("out") or 0) + int(rec.get("cache_read") or 0)

    for name, rec in runs.items():
        add(by_kind, rec.get("kind", "other"), rec)
        if rec.get("ref"):
            add(by_ref, f"{'PR' if rec.get('kind') == 'fix' else 'issue'} #{rec['ref']}", rec)
    for rid, rec in ci.items():
        for job, jr in (rec.get("jobs") or {}).items():
            add(by_kind, f"ci:{job}", jr)
            add(by_ref, f"CI {rec.get('branch') or rid}", jr)
    since = datetime.fromtimestamp(int(u.get("since", 0)) / 1000).strftime("%Y-%m-%d %H:%M")
    lines = [f"USAGE since {since} (turns, tokens incl. cache reads, cost at API prices)"]
    for k, b in sorted(by_kind.items(), key=lambda kv: (-kv[1]["cost"], -kv[1]["tokens"])):
        lines.append(f"  {k:<12} runs={int(b['runs']):<3} turns={int(b['turns']):<5} tokens={int(b['tokens']):>10,}  ${b['cost']:.2f}")
    killed = sum(1 for rec in runs.values() if rec.get("killed"))
    if killed:
        # these are the ceiling kills and the crashes: a SIGKILLed run writes no result
        # line, so its turns are what the stream got as far as and its cost is lost
        lines.append(f"  ({killed} run{'s' if killed > 1 else ''} left no result line: "
                     f"turns are partial, cost is not counted)")
    top = sorted(by_ref.items(), key=lambda kv: (-kv[1]["cost"], -kv[1]["tokens"]))[:5]
    if top:
        lines.append("  costliest:")
        for k, b in top:
            lines.append(f"    {k:<28} runs={int(b['runs']):<3} turns={int(b['turns']):<5} ${b['cost']:.2f}")
    return "\n".join(lines)


def write_autonomy(mode: str) -> None:
    """Persist the chosen mode into dispatch.yml with a targeted text edit, so the
    file's comments and layout survive."""
    text = CONFIG_FILE.read_text(encoding="utf-8")
    lines = text.splitlines()
    out: list[str] = []
    replaced = False
    for line in lines:
        if line.strip().startswith("autonomy:") and not line.lstrip().startswith("#"):
            out.append(f"autonomy: {mode}")
            replaced = True
        else:
            out.append(line)
    if not replaced:
        inserted = False
        for i, line in enumerate(out):
            if line.startswith("version:"):
                out.insert(i + 1, f"autonomy: {mode}")
                inserted = True
                break
        if not inserted:
            out.insert(0, f"autonomy: {mode}")
    CONFIG_FILE.write_text("\n".join(out) + "\n", encoding="utf-8")


def write_interview_model(model: str) -> None:
    """Persist `models.interview` into dispatch.yml with a targeted text edit (same
    approach as write_autonomy: comments and layout survive). Replaces an existing
    `interview:` line under `models:`, uncommenting it if need be; otherwise inserts one
    right after the `models:` line; otherwise appends a minimal block."""
    text = CONFIG_FILE.read_text(encoding="utf-8")
    lines = text.splitlines()
    out: list[str] = []
    in_models = False
    models_at: Optional[int] = None
    replaced = False
    for line in lines:
        bare = line.strip()
        if not line.startswith((" ", "\t", "#")) and bare:
            in_models = bare.startswith("models:")
            if in_models:
                models_at = len(out)
        elif in_models and not replaced and re.match(r"^\s*#?\s*interview:", line):
            out.append(f"  interview: {model}")
            replaced = True
            continue
        out.append(line)
    if not replaced:
        if models_at is not None:
            out.insert(models_at + 1, f"  interview: {model}")
        else:
            out += ["", "models:", f"  interview: {model}"]
    CONFIG_FILE.write_text("\n".join(out) + "\n", encoding="utf-8")


@dataclass
class State:
    issues: dict[str, dict[str, Any]] = field(default_factory=dict)
    prs: dict[str, dict[str, Any]] = field(default_factory=dict)
    notified: dict[str, int] = field(default_factory=dict)
    closed_issues: list[int] = field(default_factory=list)
    backlog: dict[str, Any] = field(default_factory=dict)
    limit: dict[str, Any] = field(default_factory=dict)   # session-limit hold (v0.2.5)
    model_holds: dict[str, Any] = field(default_factory=dict)   # per-model usage-cap holds (v0.2.9)
    usage: dict[str, Any] = field(default_factory=dict)   # tokens/turns/cost per run and CI job (v0.2.11)

    @classmethod
    def load(cls) -> "State":
        if not STATE_FILE.exists():
            return cls()
        try:
            # utf-8-sig: a hand edit from PowerShell 5 or Notepad adds a BOM, and losing
            # the whole state over it costs a duplicate page and a lost audit epoch
            raw = json.loads(STATE_FILE.read_text(encoding="utf-8-sig"))
        except (OSError, json.JSONDecodeError) as exc:
            log.warning("state unreadable (%s); starting fresh", exc)
            return cls()
        return cls(
            issues=raw.get("issues", {}), prs=raw.get("prs", {}),
            notified=raw.get("notified", {}), closed_issues=raw.get("closed_issues", []),
            backlog=raw.get("backlog", {}), limit=raw.get("limit", {}) or {},
            model_holds=raw.get("model_holds", {}) or {},
            usage=raw.get("usage", {}) or {},
        )

    def save(self) -> None:
        if DRY_RUN:
            return
        STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
        tmp = STATE_FILE.with_suffix(".tmp")
        tmp.write_text(json.dumps({
            "issues": self.issues, "prs": self.prs,
            "notified": self.notified, "closed_issues": self.closed_issues,
            "backlog": self.backlog, "limit": self.limit, "model_holds": self.model_holds,
            "usage": self.usage,
        }, indent=2), encoding="utf-8")
        tmp.replace(STATE_FILE)

    def issue(self, n: int) -> dict[str, Any]:
        return self.issues.setdefault(str(n), {})

    def pr(self, n: int) -> dict[str, Any]:
        return self.prs.setdefault(str(n), {})


# --------------------------------------------------------------------------- observation


@dataclass
class Issue:
    number: int
    title: str
    body: str
    labels: set[str]
    url: str
    state: str  # OPEN / CLOSED

    @property
    def depends_on(self) -> list[int]:
        found: list[int] = []
        for m in _DEPENDS_RE.finditer(self.body or ""):
            found.extend(int(x) for x in _HASH_RE.findall(m.group(0)))
        return sorted(set(found) - {self.number})


@dataclass
class PR:
    number: int
    title: str
    body: str
    labels: set[str]
    url: str
    head: str
    is_draft: bool
    state: str
    merged_at: Optional[str] = None
    mergeable: str = ""       # GitHub's verdict: MERGEABLE / CONFLICTING / UNKNOWN (v0.2.6)
    head_oid: str = ""        # the branch tip, to tell "answered" from "pushed" (v0.2.6)
    is_cross_repo: bool = False  # v0.4.0: fork PR guard (never run local agents on untrusted forks)

    @property
    def conflicting(self) -> bool:
        """True only on GitHub's definite verdict; UNKNOWN (still computing) is not."""
        return self.mergeable.upper() == "CONFLICTING"

    @property
    def issue_number(self) -> Optional[int]:
        m = _ISSUE_RE.search(self.head)
        if m:
            return int(m.group(1))
        m = _CLOSES_RE.search(self.body or "")
        return int(m.group(1)) if m else None


@dataclass
class Worktree:
    id: str
    path: str
    branch: str
    name: str
    linked_issue: Optional[int]
    status: str

    @property
    def issue_number(self) -> Optional[int]:
        if self.linked_issue:
            return self.linked_issue
        m = _ISSUE_RE.search(self.name) or _ISSUE_RE.search(self.branch)
        return int(m.group(1)) if m else None


def wt_owned(wt: "Worktree") -> bool:
    """True for worktrees this dispatcher created (issue runs, audits, interviews)."""
    return bool(_OWNED_WT_RE.search(wt.name or "") or _OWNED_WT_RE.search(wt.branch or ""))


def wt_interview(wt: "Worktree") -> bool:
    """True for the interactive Planner worktrees (onboarding / revision rounds)."""
    return bool(_INTERVIEW_WT_RE.search(wt.name or "") or _INTERVIEW_WT_RE.search(wt.branch or ""))


@dataclass
class Observed:
    issues: dict[int, Issue]
    prs: list[PR]              # open, base dev
    merged: list[PR]           # merged, base dev (recent)
    worktrees: list[Worktree]  # this repo
    gate_open: bool
    gate_reason: str
    achieved: bool
    repo_id: Optional[str]
    pause: Optional[Pause]
    heartbeats: dict[str, dict[str, Any]] = field(default_factory=dict)  # v0.4.1 fleet heartbeats


def pr_from(raw: dict[str, Any], state: str) -> PR:
    """A PR from `gh`'s JSON; `state` is the fallback when the answer leaves it out."""
    return PR(
        number=int(raw["number"]), title=raw.get("title", ""), body=raw.get("body") or "",
        labels={l["name"] for l in raw.get("labels", [])}, url=raw.get("url", ""),
        head=raw.get("headRefName", ""), is_draft=bool(raw.get("isDraft")),
        state=raw.get("state", state.upper()), merged_at=raw.get("mergedAt"),
        mergeable=raw.get("mergeable") or "", head_oid=raw.get("headRefOid") or "",
        is_cross_repo=bool(raw.get("isCrossRepository")),
    )


def list_prs(base: str, state: str, limit: int) -> Optional[list[PR]]:
    """The newest-created PRs into `base` in `state` (open / merged / all); None when gh failed."""
    raws = gh_read(["pr", "list", "--base", base, "--state", state, "--limit", str(limit),
                    "--json", "number,title,body,labels,url,headRefName,isDraft,state,"
                              "mergedAt,mergeable,headRefOid,isCrossRepository"])
    return None if raws is None else [pr_from(raw, state) for raw in raws]


# The `pullRequests` connection, not `gh pr list --search`: search reads GitHub's search
# index, which lags, and a merge it has not indexed yet read as "no PR" (review of PR #553).
MERGED_BY_UPDATE_QUERY = """query($owner: String!, $name: String!, $base: String!) {
  repository(owner: $owner, name: $name) {
    pullRequests(baseRefName: $base, states: MERGED, first: 100,
                 orderBy: {field: UPDATED_AT, direction: DESC}) {
      nodes { number title body url headRefName isDraft state mergedAt mergeable headRefOid
              labels(first: 100) { nodes { name } } }
    }
  }
}"""


def merged_by_update(base: str) -> Optional[list[PR]]:
    """The 100 newest-UPDATED merged PRs into `base`; None when gh failed (v0.2.13)."""
    raws = gh_read(["api", "graphql", "-F", "owner={owner}", "-F", "name={repo}",
                    "-f", f"base={base}", "-f", f"query={MERGED_BY_UPDATE_QUERY}",
                    "--jq", ".data.repository.pullRequests.nodes | map(.labels = .labels.nodes)"])
    return None if raws is None else [pr_from(raw, "merged") for raw in raws]


def observe(cfg: dict[str, Any]) -> Optional[Observed]:
    """One tick's snapshot, or None when a GitHub list failed (v0.2.13): an incomplete
    snapshot shows issues without the PRs that hold them, so nothing may act on it."""
    base = cfg["branches"]["base"]

    raw_issues = gh_read(["issue", "list", "--state", "all", "--limit", "500",
                          "--json", "number,title,body,labels,url,state"])
    prs = list_prs(base, "open", 200)
    # `gh pr list` returns the newest-CREATED first, so a PR that stayed open while 100
    # newer ones were created merged unseen (#290 / PR #354): its issue was dispatched
    # again. A merge updates the PR, so the newest-UPDATED window holds every merge since
    # the last tick; the creation window is kept so nothing seen before goes unseen.
    merged_created = list_prs(base, "merged", 100)
    merged_updated = merged_by_update(base)
    if raw_issues is None or prs is None or merged_created is None or merged_updated is None:
        return None

    issues: dict[int, Issue] = {}
    for raw in raw_issues:
        issues[int(raw["number"])] = Issue(
            number=int(raw["number"]), title=raw.get("title", ""), body=raw.get("body") or "",
            labels={l["name"] for l in raw.get("labels", [])}, url=raw.get("url", ""),
            state=raw.get("state", "OPEN"),
        )
    seen = {p.number for p in merged_created}
    merged = merged_created + [p for p in merged_updated if p.number not in seen]

    repo_id: Optional[str] = None
    res = orca_json(["repo", "show", "--repo", f"path:{REPO_ROOT}"])
    if res:
        repo_id = (res.get("repo") or {}).get("id")

    worktrees: list[Worktree] = []
    res = orca_json(["worktree", "list", "--limit", "500"])
    for raw in (res or {}).get("worktrees", []) or []:
        if repo_id and raw.get("repoId") != repo_id:
            continue
        if raw.get("isMainWorktree") or raw.get("isArchived"):
            continue
        worktrees.append(Worktree(
            id=raw.get("id", ""), path=raw.get("path", ""),
            branch=(raw.get("branch") or "").removeprefix("refs/heads/"),
            name=raw.get("displayName") or "", linked_issue=raw.get("linkedIssue"),
            status=raw.get("workspaceStatus") or "",
        ))

    gate_open, gate_reason, achieved = core_document_gate(cfg)
    pause = read_pause()
    publish_heartbeat(cfg, paused=bool(pause))
    heartbeats = read_heartbeats(cfg, self_paused=bool(pause))
    return Observed(issues, prs, merged, worktrees, gate_open, gate_reason, achieved, repo_id,
                    pause, heartbeats)


def core_document_gate(cfg: dict[str, Any]) -> tuple[bool, str, bool]:
    """(gate_open, reason, achieved). Achieved closes the gate: the project is complete
    until a revision interview sets the status back to AGREED."""
    g = cfg["gates"]["core_document"]
    base = cfg["branches"]["base"]
    run(["git", "-C", str(REPO_ROOT), "fetch", "-q", "origin", base], timeout=60)
    ok, out, _ = run(["git", "-C", str(REPO_ROOT), "show", f"origin/{base}:{g['path']}"])
    if not ok:
        return False, f"{g['path']} not found on origin/{base}", False
    if g["empty_marker"] in out:
        return False, f"{g['path']} on {base} still says '{g['empty_marker']}' -- run the onboarding interview", False
    if g["achieved_marker"] in out:
        return False, (f"{g['path']} on {base} says '{g['achieved_marker']}' -- project complete; "
                       "run `dispatch.py onboard` for a revision interview to start a new round"), True
    return True, "core document present on " + base, False

# --------------------------------------------------------------------------- briefs


def write_brief(name: str, text: str) -> Path:
    PROMPTS_DIR.mkdir(parents=True, exist_ok=True)
    path = PROMPTS_DIR / f"{name}.md"
    if not DRY_RUN:
        path.write_text(text, encoding="utf-8")
    return path


def one_liner(brief: Path) -> str:
    """What the agent actually receives: one line pointing at a file. Long prompts get
    truncated on the CLI path; this never does, and the file stays on disk for triage."""
    return f"Read the file {brief.as_posix()} and follow its instructions exactly."


def role_for(issue: Issue) -> str:
    """The issue's labels choose which role prompt a headless run loads."""
    if "architecture" in issue.labels:
        return "architect"
    if "research" in issue.labels:
        return "planner"
    return "implementer"


def skills_for(role: str, labels: set[str], cfg: dict[str, Any]) -> list[str]:
    out: list[str] = []
    for s in ((cfg.get("roles", {}).get(role) or {}).get("skills", []) or []):
        if s not in out:
            out.append(s)
    label_map = cfg.get("labels", {}) or {}
    for label in sorted(labels):
        for s in (label_map.get(label) or {}).get("skills", []) or []:
            if s not in out:
                out.append(s)
    return out


COMMON_RULES = """
Rules that apply to every run:
- You are STRICTLY FORBIDDEN from merging anything into `main`. Only the CI Reviewer merges, and only into `dev`.
- You run headless. Nothing you print reaches anyone. Anything a human or a later run must know goes on GitHub (`gh issue comment` / `gh pr comment`).
- If you need the human (a decision, a credential, a missing skill): comment on the issue or PR with exactly what you need and what you will do with the answer, add the label `needs-human`, push any work worth keeping, and END YOUR RUN. A fresh run will later read those comments -- write for that reader.
- Skills live in `.agents/skills/` and `.claude/skills/` of this repository. If one your brief names is missing, say so in a comment and continue with plain tools if you can; otherwise use `needs-human`.
- Never leave work uncommitted when you end. Never force-push. Never wait for anything.
- Commit after every logical step, not at the end: a run can be killed at any minute (a time ceiling, a usage limit), and only committed work survives to the next run, which is told to continue from `git log`.
- Read what you need, not everything: the issue's `Read:` line names the spec sections and ADRs the work depends on -- read those by heading, `grep` the rest of `docs/` for the terms you meet, and do not read the specs end to end.
- Never start a command in the background, and never end your turn to wait for one: this is a headless `-p` run, and ending the turn ENDS THE RUN -- nothing re-invokes you, and the work is lost. Run tests and builds in the foreground with a timeout, read the result, then go on.
"""


def dependency_handoff_context(issue: Issue, obs: Observed) -> str:
    """Build a compact handoff summary of merged dependency PRs and active siblings (v0.4.1)."""
    sections: list[str] = []
    merged_by_issue = {p.issue_number: p for p in obs.merged if p.issue_number}
    dep_lines: list[str] = []
    for dep in issue.depends_on:
        mp = merged_by_issue.get(dep)
        if mp:
            snippet = " ".join((mp.body or "").split())[:500]
            dep_lines.append(f"- Issue #{dep} -> merged PR #{mp.number} ({mp.title}): {snippet or '(no summary)'}")
    if dep_lines:
        sections.append("Completed dependencies (what just landed before your task):\n" + "\n".join(dep_lines))
    sibling_lines: list[str] = []
    for pr in obs.prs[:6]:
        if pr.issue_number != issue.number:
            sibling_lines.append(f"- Open PR #{pr.number} ({pr.head}): {pr.title}")
    for other in sorted(obs.issues.values(), key=lambda i: i.number):
        if other.state == "OPEN" and other.number != issue.number and LABEL_READY in other.labels:
            if len(sibling_lines) >= 8:
                break
            sibling_lines.append(f"- Active issue #{other.number}: {other.title}")
    if sibling_lines:
        sections.append("Currently in-flight sibling work (avoid conflicting edits; add `Depends on: #<n>` and stop if blocked):\n"
                        + "\n".join(sibling_lines))
    return ("\n\n" + "\n\n".join(sections)) if sections else ""


def issue_brief(issue: Issue, role: str, cycle: int, max_cycles: int, skills: list[str], base: str,
                handoff_ctx: str = "") -> str:
    types = sorted(issue.labels & {"research", "architecture", "bug", "hardening", "state-machine"})
    return f"""# Dispatch brief -- issue #{issue.number} -- {role} -- cycle {cycle}/{max_cycles}

You are the **{role}** for issue #{issue.number}: {issue.title}
Worktree: this directory, on its own branch off `{base}`. Issue type labels: {', '.join(types) or '(build)'}

Do these in order:
1. Read your role: `cat .orca/roles/{role}.md`. Follow it exactly.
2. Read the task: `gh issue view {issue.number} --comments`. If the issue does not give
   you enough context to know what is wanted and WHY -- without guessing -- do not build
   your best guess: comment on the issue naming exactly what is missing, add the label
   `needs-human`, and END YOUR RUN.
3. Read the sections of `docs/CORE_DOCUMENT.md` that concern this task and what the
   issue's `Read:` line names in `docs/specs/*.md` and `docs/adrs/*.md` (by heading).
   No `Read:` line: grep the specs for the issue's terms and read those sections only.
4. `git log origin/{base}..HEAD --oneline` and `git status`: a previous run for this
   issue may have left committed work in this worktree. Continue from it; do not redo it.
5. Do ONLY what the issue asks, in this worktree. If your role builds code, its tests
   ship in the same PR and you run everything that exists before publishing; if your
   role produces documents, they land under `docs/` per your role file. Commit in
   small, clear commits, as you go.
6. Before you publish, check your own work the way the Verifier will (it runs on every
   push, and a send-back costs a full fix run plus a full CI round):
   - every claim in the PR body is something you ran, with its output pasted;
   - for `data`/`ui`/`pipeline` work, the evidence the issue's labels demand
     (`evidence_gates` in `.orca/dispatch.yml`): a count reconciled against an
     independent source, real output sampled in;
   - screenshots the issue asks for are embedded (`![...](raw.githubusercontent.com/...)`,
     pinned to a commit on this branch), not named;
   - every behaviour you added has a test that fails without it; the full suites,
     type checks and builds ran green in this worktree after your last commit;
   - the body names what you did NOT do and every defect you found but did not fix;
   - the body is written in the past tense, about what IS, not what you planned.
7. Publish a pull request into `{base}`:
       git push -u origin HEAD
       gh pr create --base {base} --title "<what you did> (#{issue.number})" --body "<summary, evidence, decisions>. Refs #{issue.number}"
   The CI pipeline verifies and reviews it; the dispatcher closes the issue on merge.
8. Say DONE in one line and END YOUR RUN. Do not wait. Do not merge.

Skills earned by this issue's labels: {', '.join(skills) if skills else '(baseline only)'}
Labels: {', '.join(sorted(issue.labels)) or '(none)'}
Issue URL: {issue.url}{handoff_ctx}
{COMMON_RULES}
"""


def retry_brief(issue: Issue, role: str, base: str) -> str:
    return f"""# Retry -- issue #{issue.number} -- {role}

A previous run for issue #{issue.number} ended WITHOUT publishing a pull request. You are
a fresh run with no memory of it. The branch in this worktree may already contain partial
committed work -- inspect `git log` and `git status` first.

- If the work is essentially done: finish it, `git push -u origin HEAD`,
  `gh pr create --base {base} --title "... (#{issue.number})" --body "... Refs #{issue.number}"`, END YOUR RUN.
- Otherwise: do the task from the top. `cat .orca/roles/{role}.md`,
  `gh issue view {issue.number} --comments`, the core document's relevant sections and
  what the issue's `Read:` line names; do the work per your role, committing as you go;
  push; open the PR into `{base}`; END YOUR RUN.
- If you can see WHY the previous run failed (a missing credential, an impossible
  instruction), do not repeat it: comment on the issue, add `needs-human`, END YOUR RUN.
{COMMON_RULES}
"""


_REVIEW_HEAD_RE = re.compile(r"^(?:Advisory|Reviewed) head ([0-9a-f]{7,40})", re.M)


def reviewer_reported(comments: str, head_oid: str) -> bool:
    """True when the Reviewer's list for THIS head is among the comments the brief
    carries. The CI briefs open every Reviewer comment with `Reviewed head <sha>` or,
    for an advisory round, `Advisory head <sha>`, abbreviated to seven characters."""
    return any(head_oid.startswith(m.group(1)) for m in _REVIEW_HEAD_RE.finditer(comments or ""))


def fix_brief(pr: PR, issue: Optional[Issue], role: str, cycle: int, max_cycles: int,
              comments: str, base: str) -> str:
    n = pr.number
    # The Reviewer posts its list even when the Verifier failed, and the whole point of
    # v0.2.11 is that ONE fix run answers both -- but there are four ways to arrive here
    # with only one list: the bounded CI wait expired, the advisory round was silent, the
    # PR is conflicting (no CI round at all), or `state:blocked` was re-applied by hand.
    # Telling a run that a list exists when it does not sends it hunting for the missing
    # one, or reading the pull request as if it had mis-read it.
    lists = ("The Verifier's AND the Reviewer's lists are both on the PR (the Reviewer posts\n"
             "   its list even when the Verifier failed): address both in this one run."
             if reviewer_reported(comments, pr.head_oid) else
             "The Reviewer's list for this head is NOT on the PR (its round was silent, was\n"
             "   still going when this run was dispatched, or never happened): answer every\n"
             "   list that IS there and do not go hunting for one that is not.")
    conflict_note = (f"\nGitHub reports this PR as CONFLICTING with `{base}`: no CI run can start for it "
                     f"and nothing would ever merge it. Step 0 below is NOT optional here.\n"
                     if pr.conflicting else "")
    return f"""# Fix run -- PR #{n} was sent back -- cycle {cycle}/{max_cycles}

PR #{n} ({pr.title}) carries `state:blocked` -- from the CI pipeline, or from the
dispatcher because the PR cannot be merged. You are a FRESH {role} run; your memory is
the pull request. The comments that sent it back:

{comments}
{conflict_note}
Do this, in this worktree (the PR's branch is checked out here):
0. `git fetch origin` and `gh pr view {n} --json mergeable`. If it says CONFLICTING (or
   `git merge-tree` shows conflicts), first `git merge origin/{base}` and resolve every
   conflict keeping BOTH sides' intent -- `{base}` moved under this branch; the other
   PRs' decisions stand, this PR's work must fit them. Run the tests. Commit the merge.
1. `gh pr view {n} --comments` and `git diff origin/{base}...HEAD` for full context, plus
   `cat .orca/roles/{role}.md`. Then `git log origin/{base}..HEAD --oneline` and
   `git status`: a previous fix run may have left committed work here -- continue from
   it. {lists}
2. Address EVERY point. A point about the PR BODY is fixed BEFORE the push
   (`gh pr edit {n} --body-file <file>`): the push starts CI, and the Verifier reads the
   body as it is at that moment. Then commit and `git push` on this branch. If the human
   answered an FMEA table or a `needs-human` question in the comments, their answers are
   requirements now. If the human's answer means nothing is left to change, say so in
   step 3 and still do step 4.
3. Reply on the PR with what you changed: `gh pr comment {n} --body "..."`.
4. Hand it back: `gh pr edit {n} --remove-label state:blocked`. The push re-triggers the
   CI pipeline automatically (a label change or a comment never does -- if you changed
   nothing, an empty commit `git commit --allow-empty -m "Re-run CI"` and a push is the
   way to make CI look again).
5. If a point is wrong or impossible, say so on the PR, add `needs-human`, and END YOUR
   RUN -- do not argue in circles. Leave `state:blocked` on; the human's answer
   dispatches the next fix run. After cycle {max_cycles} the circuit breaker escalates
   to the human.
6. END YOUR RUN.
{COMMON_RULES}
"""


AUDIT_WT_PREFIX = "backlog-audit"


def audit_brief(base: str, achieved_marker: str, autonomy: str) -> str:
    label_rule = ("label every issue you file `ready`"
                  if autonomy == "auto" else
                  "label every issue you file `proposed` -- NEVER `ready`; the human promotes them")
    return f"""# Backlog audit -- Planner (headless)

The pipeline is DRAINED: no open issues, no open PRs into `{base}`, no live runs.
Decide what happens next. Exactly ONE of two outcomes, and it must be visible on GitHub
-- a run that ends with neither stalls the whole project. Autonomy mode: `{autonomy}`.

1. `cat .orca/roles/planner.md` -- you are the Planner.
2. Re-read `docs/CORE_DOCUMENT.md`; skim `docs/specs/*.md` and `docs/adrs/*.md` by
   heading and read in full only the sections the gaps you find depend on; list the
   closed issues (`gh issue list --state closed --limit 200`). Compare what the core
   document promises against what is actually merged on `{base}`.
3. OUTCOME A -- gaps remain: file the missing GitHub issues, written to the standard in
   your role: self-contained plain-language CONTEXT (what the problem is and why it
   exists), TASK, DONE WHEN (testable), OUT OF SCOPE -- no jargon the core document does
   not define. Type labels (`research`, `architecture`) and skill labels where they
   apply; `trivial` where honest; ordering ONLY via a body line `Depends on: #a, #b`;
   and a body line `Read: <file> § <heading>, ...` naming the spec sections and ADRs
   the run needs -- the minimum, since a run reads what this line names and greps the
   rest. Per the autonomy mode: {label_rule}.
4. OUTCOME B -- everything the core document promises is merged AND the document contains
   no OPEN item: edit its status line to `{achieved_marker} -- <date>`, commit on this
   branch, `git push -u origin HEAD`, and open a PR into `{base}` titled
   "Core document achieved". You may NOT choose B while any OPEN item exists: file one
   issue per OPEN item, label it `needs-human`, and that is OUTCOME A.
5. State in one line which outcome you chose, then END YOUR RUN.
{COMMON_RULES}
"""


def onboarding_brief(base: str, autonomy: str) -> str:
    label_rule = ("label them `ready`" if autonomy == "auto"
                  else "label them `proposed`; the human promotes the ones they want to `ready`")
    return f"""# Onboarding -- Planner (interactive; the human is in this session)

You are the **Planner**. Read `cat .orca/roles/planner.md` and follow it exactly. This is
one of the few INTERACTIVE sessions in this workflow: the human is here, talk to them.
Autonomy mode for this project: `{autonomy}`.

Phase 1 -- the core document:
- `docs/CORE_DOCUMENT.md` is an empty template. Fill it by deep interview, in rounds,
  with the human in this session. Record, read back, ask what is wrong or missing.
  Unknowns are OPEN, never guessed.
- When the human says it is AGREED: replace the `Status: EMPTY` line with
  `Status: AGREED -- <date>`, commit, `git push -u origin HEAD`, and open a PR into `{base}`:
      gh pr create --base {base} --title "Populate core document from owner interview" --body "Agreed with the owner in this session."
  The CI pipeline reviews and merges it; nothing can be dispatched before it is on `{base}`.

Phase 2 -- specs, ADRs, issues (after that PR is merged):
- This worktree SURVIVES the core-document PR's merge; continue Phase 2 right here.
  While this interview is open the dispatcher holds all backlog audits -- an open
  interview means planning is in progress.
- Derive `docs/specs/*.md` and ADRs as `docs/adrs/ADR-<issue#>-<slug>.md`, freeze the
  contracts feature work will depend on.
- Write the GitHub issues per your role's writing standard: self-contained plain-language
  context (what and why), testable acceptance criteria, type and skill labels,
  `Depends on:` lines for ordering. Per the autonomy mode: {label_rule}.

Phase 3 -- conclude, on the human's word:
- When the specs/ADR PRs are open and the issues are filed: read the plan back to the
  human and ASK whether to conclude the planning session. If they want changes, keep
  working. Only on their explicit yes, run:
      python .orca/dispatcher/dispatch.py finish-interview
  then tell them the dispatcher will archive this worktree within a minute or two and
  the pipeline takes over.
{COMMON_RULES}
"""


def revision_brief(base: str, achieved_marker: str, autonomy: str) -> str:
    label_rule = ("label them `ready`" if autonomy == "auto"
                  else "label them `proposed`; the human promotes the ones they want to `ready`")
    return f"""# Revision round -- Planner (interactive; the human is in this session)

The project already has an agreed core document on `{base}`. The human wants a NEW ROUND:
new features, changes, fixes, feedback from using the result. Autonomy mode: `{autonomy}`.

1. `cat .orca/roles/planner.md` -- you are the Planner.
2. Read `docs/CORE_DOCUMENT.md` (the `{base}` version), the specs and ADRs, and skim the
   closed issues so you know what already exists.
3. Interview the human IN THIS SESSION, in rounds: what should change, what is new, what
   should go. Record every answer in the core document, read it back, ask what is wrong
   or missing. Unknowns are OPEN items, never guesses.
4. When the human says AGREED: set the status line to `Status: AGREED -- <date>` (replacing
   `{achieved_marker} -- ...` if present), commit, `git push -u origin HEAD`, and open a PR
   into `{base}`. Merging that PR reopens the dispatch gate by itself.
5. After that PR merges: update specs and ADRs and file the new issues per your role's
   writing standard (self-contained plain-language context, testable done-when).
   Per the autonomy mode: {label_rule}. This worktree survives the PR's merge; while it
   is open the dispatcher holds all backlog audits.
6. Conclude on the human's word: when the new issues are filed, read the plan back and
   ASK whether to conclude. Only on their explicit yes, run
   `python .orca/dispatcher/dispatch.py finish-interview` and tell them the dispatcher
   will archive this worktree within a minute or two.
{COMMON_RULES}
"""


# --------------------------------------------------------------------------- github actions (the CLI kind)


def gh_comment(kind: str, number: int, body: str) -> None:
    run(["gh", kind, "comment", str(number), "--body", body])


def gh_label(kind: str, number: int, add: list[str] = (), remove: list[str] = ()) -> None:
    args = ["gh", kind, "edit", str(number)]
    for l in add:
        args += ["--add-label", l]
    for l in remove:
        args += ["--remove-label", l]
    if add or remove:
        run(args)


def gh_recent_comments(pr_number: int, limit: int = 6) -> str:
    data = gh_json(["pr", "view", str(pr_number), "--json", "comments,reviews"]) or {}
    items = []
    for c in data.get("comments", []) or []:
        items.append((c.get("createdAt", ""), c.get("author", {}).get("login", "?"), c.get("body", "")))
    for r in data.get("reviews", []) or []:
        if r.get("body"):
            items.append((r.get("submittedAt", ""), r.get("author", {}).get("login", "?"), r.get("body", "")))
    items.sort()
    out = []
    for _, who, body in items[-limit:]:
        out.append(f"--- {who} ---\n{body.strip()[:3000]}")
    return "\n\n".join(out) or "(no comments found; read the PR conversation)"


def iso_ms(text: Optional[str]) -> int:
    """GitHub's ISO-8601 timestamp -> epoch ms; 0 when absent or unreadable."""
    if not text:
        return 0
    try:
        return int(datetime.fromisoformat(text.replace("Z", "+00:00")).timestamp() * 1000)
    except ValueError:
        return 0


def ci_run_for(pr: PR) -> Optional[dict[str, Any]]:
    """The latest agent-pipeline run for the PR's CURRENT head commit (v0.2.7), as
    {"id", "status", "conclusion", "updated"} -- or None when GitHub has started none
    (a fresh push, or a CONFLICTING PR). Runs for earlier commits are ignored: the
    concurrency group cancels them and a cancelled run for an old tip says nothing."""
    if not pr.head_oid:
        return None
    runs = gh_json(["run", "list", "--workflow", PIPELINE_FILE.name, "--branch", pr.head,
                    "--limit", "10", "--json", "databaseId,headSha,status,conclusion,createdAt,updatedAt"]) or []
    for raw in sorted(runs, key=lambda r: r.get("createdAt") or "", reverse=True):
        if raw.get("headSha") == pr.head_oid:
            return {"id": int(raw["databaseId"]), "status": raw.get("status") or "",
                    "conclusion": raw.get("conclusion") or "", "updated": iso_ms(raw.get("updatedAt"))}
    return None


def gh_rerun(run_id: int, job_name: str) -> bool:
    """Re-run one named job of a workflow run; GitHub re-runs the jobs that depend on it
    too. False when `gh` refused (the run is still going, or is too old to re-run)."""
    jobs = (gh_json(["run", "view", str(run_id), "--json", "jobs"]) or {}).get("jobs") or []
    job = next((j for j in jobs if j.get("name") == job_name), None)
    if job is None:
        log.warning("run %s has no job named %s", run_id, job_name)
        return False
    ok, _, err = run(["gh", "run", "rerun", str(run_id), "--job", str(job["databaseId"])])
    if not ok:
        log.warning("gh run rerun %s failed: %s", run_id, err.strip()[:200])
    return ok


def ready_label_actor(issue_number: int) -> Optional[str]:
    """The login that LAST added the `ready` label to the issue, from GitHub's timeline;
    None when it cannot be established (API failure, or no such event)."""
    pages = gh_json(["api", f"repos/{{owner}}/{{repo}}/issues/{issue_number}/timeline",
                     "--paginate", "--slurp"]) or []
    actor: Optional[str] = None
    for page in pages:
        for e in page or []:
            if e.get("event") == "labeled" and (e.get("label") or {}).get("name") == LABEL_READY:
                actor = (e.get("actor") or {}).get("login") or actor
    return actor


def run_left_word(issue_number: int, base: str) -> Optional[str]:
    """Why a run that ended without a PR in this tick's snapshot must not be retried, or
    None when nothing on GitHub says otherwise (v0.2.13).

    The snapshot was taken before the run ended, so a run that added `needs-human` or
    opened a PR in its last seconds still looked PR-less and was retried (#290: the label
    at 18:04:58, the retry at 18:05:09). This re-reads the issue's labels and the
    newest-created PRs -- a PR the run opened is first among them, and a plain list does
    not wait for GitHub's search index. A failed read holds too: the next tick decides on
    a snapshot of its own."""
    raw = gh_read(["issue", "view", str(issue_number), "--json", "labels,state"])
    if raw is None:
        return "the issue could not be re-read"
    labels = {l["name"] for l in raw.get("labels", [])}
    if raw.get("state") != "OPEN":
        return "the issue is closed"
    for label in (LABEL_NEEDS_HUMAN, LABEL_ESCALATED):
        if label in labels:
            return f"the issue now carries `{label}`"
    if LABEL_READY not in labels:
        return "the issue is no longer `ready`"
    prs = list_prs(base, "all", 100)
    if prs is None:
        return "its PRs could not be re-read"
    for pr in prs:
        if pr.issue_number == issue_number and pr.state in ("OPEN", "MERGED"):
            return f"PR #{pr.number} is {pr.state.lower()}"
    return None


def notify_human(cfg: dict[str, Any], state: State, key: str, subject: str, body: str,
                 kind: str, number: Optional[int]) -> None:
    """Flag the item on GitHub, once per key. The dispatcher itself NEVER e-mails: the
    daily digest (section 11) is the mail channel, and an @mention is included only when
    notify.github_mention is set."""
    if key in state.notified:
        return
    mention = (cfg["dispatcher"].get("notify") or {}).get("github_mention", "") or ""
    text = ((mention + " ") if mention else "") + f"{subject}\n\n{body}"
    if number is not None:
        act(f"notify human: {subject}", lambda: gh_comment(kind, number, text))
    else:
        log.info("notify human (no GitHub target): %s", subject)
    state.notified[key] = now_ms()
    state.save()


def reset_breaker(state: State, issue_number: int, why: str) -> None:
    """Give an issue a fresh circuit breaker (v0.2.6, v0.4.1 GitHub-synced marker)."""
    s = state.issue(issue_number)
    before = int(s.get("cycle", 0))
    s["cycle"] = 0
    s.pop("retried", None)
    if not DRY_RUN:
        gh_comment("issue", issue_number, f"Circuit breaker reset ({why}).\n<!-- orca:breaker-reset -->")
    log.info("%s -> circuit breaker reset (was at cycle %s)", why, before)


def escalate_issue(state: State, issue_number: int, reason: str,
                   issue: Optional[Issue] = None) -> None:
    """Label the issue `escalated`, say why, and remember that WE did it, so that the
    human removing the label is recognised as a decision (v0.2.6) and not re-escalated.
    `issue` is this tick's observation: the label is added there too, because the issue
    loop runs after the PR loop on the SAME observation and would otherwise read the
    pre-escalation labels as "the human removed it" and reset the breaker (v0.2.8)."""
    gh_label("issue", issue_number, add=[LABEL_ESCALATED])
    gh_comment("issue", issue_number, reason)
    state.issue(issue_number)["escalated"] = True
    if issue is not None:
        issue.labels.add(LABEL_ESCALATED)


# --------------------------------------------------------------------------- orca + spawning


def orca_create_worktree(name: str, base: str, issue_number: Optional[int],
                         agent: Optional[str] = None, prompt: Optional[str] = None,
                         activate: bool = False) -> Optional[dict[str, Any]]:
    """Create a worktree. WITHOUT `agent`, no terminal is started -- the v0.2 default:
    headless runs are plain subprocesses, Orca only provides the isolated checkout."""
    args = ["worktree", "create", "--repo", f"path:{REPO_ROOT}", "--name", name,
            "--base-branch", base]
    if agent:
        args += ["--agent", agent]
        if prompt:
            args += ["--prompt", prompt]
    if issue_number:
        args += ["--issue", str(issue_number)]
    if activate:
        args += ["--activate"]
    return orca_json(args)


def worktree_path(name: str, res: Optional[dict[str, Any]]) -> Optional[str]:
    """Resolve a worktree's path from the create result, else by listing."""
    if res:
        p = (res.get("worktree") or {}).get("path")
        if p:
            return p
    listing = orca_json(["worktree", "list", "--limit", "500"])
    for raw in (listing or {}).get("worktrees", []) or []:
        if (raw.get("displayName") or "") == name and raw.get("path"):
            return raw["path"]
    return None


def build_headless_cmd(brief: Path, cfg: dict[str, Any], slot: AgentSlot) -> list[str]:
    """Build the headless CLI argv for `slot` (v0.3.0).

    Verified per-harness CLI shapes:
      - `claude`: `claude -p <prompt> --output-format stream-json --verbose <perm> [--model <m>] <extra>`
        (stream-json --verbose streams every line live; plain json buffers until exit).
      - `antigravity` (`agy`): `agy --output-format stream-json <perm> [--model <m>] <extra> -p <prompt>`
        (`-p` consumes the immediately following argument as the prompt, so flags MUST
        precede `-p <prompt>`, and `agy` takes no `--verbose`).
      - `gemini`: `gemini --output-format stream-json <perm> [--model <m>] <extra> -p <prompt>`
      - `codex`: `codex exec --json <perm> [--model <m>] <extra> <prompt>`
      - `custom`: expands `dispatcher.headless_template`.
    """
    d = cfg.get("dispatcher") or {}
    prompt = one_liner(brief)
    preset = HARNESS_PRESETS.get(slot.harness, HARNESS_PRESETS["custom"])
    default_harness = _default_harness(cfg)
    if slot.harness == default_harness and "permission_args" in d and d["permission_args"] is not None:
        perm_args = list(d["permission_args"])
    else:
        perm_args = list(preset["permission_args"])
    if slot.harness == default_harness and d.get("output_format"):
        out_fmt = str(d["output_format"])
    else:
        out_fmt = str(preset["output_format"])

    if slot.harness == "claude":
        cmd = [slot.cmd, "-p", prompt]
        if out_fmt == "stream-json":
            cmd += ["--output-format", "stream-json", "--verbose"]
        elif out_fmt == "json":
            cmd += ["--output-format", "json"]
        cmd += perm_args
        if slot.model:
            cmd += ["--model", slot.model]
        effort = effort_for(slot.model, cfg)
        if effort:
            cmd += ["--effort", effort]   # v0.2.20, before extra_args like --model: the last one wins
        cmd += list(slot.extra_args)
        return cmd

    if slot.harness == "antigravity":
        cmd = [slot.cmd]
        if out_fmt in ("json", "stream-json"):
            cmd += ["--output-format", out_fmt]
        cmd += perm_args
        if slot.model:
            cmd += ["--model", slot.model]
        effort = effort_for(slot.model, cfg)
        if effort:
            cmd += ["--effort", effort]
        cmd += list(slot.extra_args)
        cmd += ["-p", prompt]
        return cmd

    if slot.harness == "gemini":
        cmd = [slot.cmd]
        if out_fmt in ("json", "stream-json"):
            cmd += ["--output-format", out_fmt]
        cmd += perm_args
        if slot.model:
            cmd += ["--model", slot.model]
        cmd += list(slot.extra_args)
        cmd += ["-p", prompt]
        return cmd

    if slot.harness == "codex":
        cmd = [slot.cmd, "exec"]
        if out_fmt in ("json", "stream-json"):
            cmd += ["--json"]
        cmd += perm_args
        if slot.model:
            cmd += ["--model", slot.model]
        cmd += list(slot.extra_args)
        cmd += [prompt]
        return cmd

    tpl = list(d.get("headless_template") or [])
    if not tpl:
        tpl = ["{cmd}", "-p", "{prompt}", "{model_args}", "{permission_args}", "{extra_args}"]
    model_args = ["--model", slot.model] if slot.model else []
    out: list[str] = []
    for tok in tpl:
        if tok == "{permission_args}":
            out.extend(perm_args)
        elif tok == "{extra_args}":
            out.extend(slot.extra_args)
        elif tok == "{model_args}":
            out.extend(model_args)
        else:
            out.append(str(tok).format(cmd=slot.cmd, prompt=prompt, model=slot.model,
                                       brief_path=brief.as_posix()))
    return out


def build_interactive_cmd(brief: Path, cfg: dict[str, Any], slot: AgentSlot) -> str:
    """Build the interactive terminal command for Planner interviews (v0.3.0)."""
    d = cfg.get("dispatcher") or {}
    prompt = one_liner(brief)
    q_cmd = f'"{slot.cmd}"' if " " in slot.cmd else slot.cmd
    model_part = f"--model {slot.model} " if slot.model else ""
    effort = effort_for(slot.model, cfg)
    effort_part = f"--effort {effort} " if effort and slot.harness in ("claude", "antigravity") else ""
    if slot.harness in ("antigravity", "gemini"):
        return f'{q_cmd} {model_part}{effort_part}-i "{prompt}"'.strip()
    if slot.harness in ("claude", "codex"):
        return f'{q_cmd} {model_part}{effort_part}"{prompt}"'.strip()
    tpl = str(d.get("interactive_template") or "").strip()
    if tpl:
        return tpl.format(cmd=q_cmd, model=slot.model, model_args=model_part.strip(),
                          prompt=prompt, brief_path=brief.as_posix())
    return f'{q_cmd} {model_part}{effort_part}"{prompt}"'.strip()


def headless_env(d: dict[str, Any]) -> dict[str, str]:
    """The environment of a headless run (v0.2.17).

    A run that backgrounds a command and ends its turn to wait for it is a failed run at
    full cost (the CI Verifier on PR #149 did exactly that): CLIs that honour these env
    vars refuse background tasks and allow foreground commands up to `bash_timeout_minutes`."""
    env = dict(os.environ)
    ms = str(int(float(d.get("bash_timeout_minutes", 40)) * 60_000))
    env.setdefault("CLAUDE_CODE_DISABLE_BACKGROUND_TASKS", "1")
    env.setdefault("BASH_DEFAULT_TIMEOUT_MS", ms)
    env.setdefault("BASH_MAX_TIMEOUT_MS", ms)
    return env


def spawn_headless(workdir: str, brief: Path, log_name: str, cfg: dict[str, Any],
                   model: Any = "") -> Optional[int]:
    """Start a run-to-completion headless agent process in the worktree (v0.3.0).

    The process is its own group/tree so kill_tree() can take everything with it, and its
    output goes to a per-run log -- the human's window into a headless run. `model` comes
    from model_for() (a model id on the default harness, or `<harness>:<model>`);
    resolve_slot() + build_headless_cmd() produce the exact argv for that harness."""
    slot = resolve_slot(model, cfg)
    cmd = build_headless_cmd(brief, cfg, slot)
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    log_path = run_log_path(log_name)
    try:
        logf = open(log_path, "ab")
    except OSError as exc:
        log.error("cannot open run log %s: %s", log_path, exc)
        return None
    kwargs: dict[str, Any] = {}
    if os.name == "nt":
        kwargs["creationflags"] = subprocess.CREATE_NO_WINDOW | subprocess.CREATE_NEW_PROCESS_GROUP
    else:
        kwargs["start_new_session"] = True
    try:
        proc = subprocess.Popen(
            cmd, cwd=workdir, stdin=subprocess.DEVNULL,
            stdout=logf, stderr=subprocess.STDOUT, env=headless_env(cfg.get("dispatcher") or {}), **kwargs,
        )
    except (FileNotFoundError, OSError) as exc:
        log.error("cannot start %s (%s): %s (set dispatcher.agent_cmd / dispatcher.harness_cmds.%s to an absolute path?)",
                  cmd[0], slot.harness, exc, slot.harness)
        logf.close()
        return None
    finally:
        # The child holds its own handle; the parent's copy can close either way.
        try:
            logf.close()
        except OSError:
            pass
    PROCS[proc.pid] = proc
    return proc.pid


# --------------------------------------------------------------------------- reconcile: issues


def reconcile_issues(obs: Observed, cfg: dict[str, Any], state: State) -> None:
    d = cfg["dispatcher"]
    base = cfg["branches"]["base"]
    max_cycles = int(cfg["circuit_breaker"]["max_cycles"])

    wt_by_issue: dict[int, Worktree] = {}
    for wt in obs.worktrees:
        n = wt.issue_number
        if n and n not in wt_by_issue:
            wt_by_issue[n] = wt
    pr_by_issue: dict[int, PR] = {}
    for pr in obs.prs:
        n = pr.issue_number
        if n and n not in pr_by_issue:
            pr_by_issue[n] = pr

    merged_issues = {pr.issue_number for pr in obs.merged if pr.issue_number}
    open_issues = sorted((i for i in obs.issues.values()
                          if i.state == "OPEN" and i.number not in merged_issues),
                         key=lambda i: i.number)

    def live_runs() -> int:
        n = 0
        for s in state.issues.values():
            r = s.get("run")
            if r and run_alive(int(r.get("pid", 0))):
                n += 1
        return n

    slots = max(0, max_active_issues_for(cfg) - live_runs())

    for issue in open_issues:
        s = state.issue(issue.number)
        r = s.get("run")
        pr = pr_by_issue.get(issue.number)
        wt = wt_by_issue.get(issue.number)

        # needs-human: page once, then leave the item alone until the label is gone.
        if LABEL_NEEDS_HUMAN in issue.labels:
            notify_human(cfg, state, f"issue:{issue.number}:needs-human",
                         f"issue #{issue.number} needs you",
                         f"{issue.title}\nAnswer in the issue comments, then remove the "
                         f"`needs-human` label.\n{issue.url}", "issue", issue.number)
            if not s.get("paged"):
                s["paged"] = True
                state.save()
            continue
        state.notified.pop(f"issue:{issue.number}:needs-human", None)
        # The human answered (v0.2.6): the attempts made without the answer are not
        # held against the issue -- fresh breaker, fresh run.
        if s.get("paged"):
            reset_breaker(state, issue.number, f"issue #{issue.number}: `needs-human` removed")
            s.pop("paged", None)
            state.save()

        # `escalated` removed by the human (v0.2.6): same rule. Without this the cycle
        # count is still over the breaker and the issue re-escalates on the same tick.
        if s.get("escalated") and LABEL_ESCALATED not in issue.labels:
            reset_breaker(state, issue.number, f"issue #{issue.number}: `escalated` removed")
            s.pop("escalated", None)
            state.notified.pop(f"issue:{issue.number}:escalated", None)
            state.save()

        # --- a PR exists: the CI pipeline owns it; let the run finish talking, then reap.
        if pr is not None:
            if r:
                pid = int(r.get("pid", 0))
                if run_alive(pid):
                    seen = s.setdefault("pr_seen", now_ms())
                    if minutes_since(seen) >= PR_GRACE_MINUTES:
                        act(f"issue #{issue.number}: PR #{pr.number} exists; reaping lingering run {pid}",
                            lambda p=pid: kill_tree(p))
                        s.pop("run", None)
                else:
                    s.pop("run", None)
                s.pop("retried", None)
                state.save()
            continue
        s.pop("pr_seen", None)

        # AUTONOMOUS LABELS (v0.2.12): a `proposed` issue carrying one of
        # `promotion.auto_labels` is released by the dispatcher itself, with a comment
        # that says which label did it. The issue is dispatched on the next tick like any
        # other `ready` issue (depends-on, breaker, slots all still apply); the promoter
        # check below is waived for it, because the signature here is the label, not a
        # person. `needs-human` and `escalated` issues never reach this line, and a pause
        # holds the release too: nothing is labelled while the owner has stopped the board.
        auto = auto_released(issue.labels, cfg)
        if (auto and not obs.pause and LABEL_READY not in issue.labels
                and LABEL_ESCALATED not in issue.labels and LABEL_PROPOSED in issue.labels):
            act(f"issue #{issue.number}: `{auto}` is autonomous -> promote to ready",
                lambda n=issue.number, l=auto: (
                    gh_label("issue", n, add=[LABEL_READY], remove=[LABEL_PROPOSED]),
                    gh_comment("issue", n,
                               f"Released by the dispatcher: `{l}` is an autonomous label "
                               "(`promotion.auto_labels` in `.orca/dispatch.yml`), so this issue "
                               "runs without a human promoting it. Add `needs-human` to hold it.")))
            s["promoter_ok"] = True
            state.save()
            continue

        if LABEL_ESCALATED in issue.labels or LABEL_READY not in issue.labels:
            continue

        # --- a run is in flight -----------------------------------------------------------
        if r:
            pid = int(r.get("pid", 0))
            alive = run_alive(pid)
            reset = run_hit_limit(r.get("log"))
            # Some CLI versions print the limit line and then idle instead of exiting;
            # waiting for max_run_minutes would count that idle as a failed attempt.
            if alive and reset is not None:
                act(f"issue #{issue.number}: live run {pid} printed the session-limit line -> kill",
                    lambda p=pid: kill_tree(p))
                alive = False
            if alive:
                ceiling = run_ceiling_minutes(issue.labels, cfg)
                if minutes_since(int(r.get("started", 0))) >= ceiling:
                    act(f"issue #{issue.number}: run {pid} exceeded {ceiling:.0f} min -> kill",
                        lambda p=pid: kill_tree(p))
                    s.pop("run", None)
                    if int(s.get("cycle", 0)) >= max_cycles:
                        act(f"issue #{issue.number}: breaker after timeout -> escalate",
                            lambda i=issue: escalate_issue(state, i.number,
                                f"Circuit breaker tripped: {max_cycles} failed attempts (last run timed out).", i))
                        notify_human(cfg, state, f"issue:{issue.number}:escalated",
                                     f"issue #{issue.number} escalated", issue.url, "issue", issue.number)
                    state.save()
                continue
            # run exited without a PR. First: did it die on the subscription's session
            # limit? Then the ISSUE did nothing wrong -- refund the cycle, hold every new
            # run until the limit resets, and let the issue come back as a plain candidate.
            if reset is not None:
                s.pop("run", None)
                s["cycle"] = max(0, int(s.get("cycle", 0)) - 1)
                s.pop("retried", None)
                state.save()
                hold = set_limit_hold(state, reset, str(r.get("log") or ""))
                act(f"issue #{issue.number}: run died on the session limit -> cycle refunded; {hold}",
                    lambda n=issue.number, h=hold: gh_comment("issue", n,
                        f"The headless run died on the session limit, not on this issue: "
                        f"{h}. The attempt is not counted against the circuit breaker; the "
                        f"dispatcher restarts it by itself when the limit lifts.\n"
                        f"<!-- orca:cycle-refund -->"))
                continue
            if run_out_of_credits(r.get("log")):
                # v0.2.9: the MODEL's usage cap, not the session limit. Refund, hold only
                # the runs that would use this model, and keep the rest of the fleet going.
                model = model_for(issue.labels, cfg)
                s.pop("run", None)
                s["cycle"] = max(0, int(s.get("cycle", 0)) - 1)
                s.pop("retried", None)
                state.save()
                if fleet_enabled(cfg):
                    record_cycle_refund(issue.number, f"`{model}` usage cap")
                capped_run(state, cfg, model, str(r.get("log") or ""),
                           f"issue #{issue.number}: run died on the `{model}` usage cap -> cycle refunded",
                           "issue", issue.number)
                continue
            # The run stays on record: the next tick sees the label or the PR in its own
            # snapshot and handles the run the way it would have without the race.
            held = run_left_word(issue.number, base)
            if held:
                log.info("issue #%s: run ended without a PR in this tick's snapshot, but %s "
                         "-> no retry, no needs-human; the next tick decides", issue.number, held)
                continue
            s.pop("run", None)
            # v0.2.18: the run may have ended without a PR because the issue's `Depends on:`
            # line now names an open issue -- often the run itself added it after reading
            # the ADRs (#144 gained #142 that way on 2026-09-26). The issue did nothing
            # wrong: refund the cycle and let it wait as a plain candidate.
            unmet_now = [n for n in issue.depends_on
                         if n not in obs.issues or obs.issues[n].state != "CLOSED"]
            if unmet_now:
                s["cycle"] = max(0, int(s.get("cycle", 0)) - 1)
                s.pop("retried", None)
                state.save()
                if fleet_enabled(cfg):
                    record_cycle_refund(issue.number, f"unmet dependency {unmet_now}")
                log.info("issue #%s: run ended without a PR and the issue now waits on %s "
                         "-> cycle refunded, no retry", issue.number, unmet_now)
                continue
            if bool(d["retry_empty_run"]) and not s.get("retried"):
                cycle = int(s.get("cycle", 0)) + 1
                if cycle > max_cycles:
                    act(f"issue #{issue.number}: breaker -> escalate",
                        lambda i=issue: escalate_issue(state, i.number,
                            f"Circuit breaker tripped: {max_cycles} failed attempts.", i))
                    notify_human(cfg, state, f"issue:{issue.number}:escalated",
                                 f"issue #{issue.number} escalated", issue.url, "issue", issue.number)
                    state.save()
                    continue
                if wt is None or not wt.path:
                    log.warning("issue #%s: retry wanted but no worktree; will re-dispatch fresh", issue.number)
                    s["retried"] = True
                    state.save()
                    continue
                if run_held(state, model_for(issue.labels, cfg), f"issue #{issue.number}: retry"):
                    continue
                brief = write_brief(f"issue-{issue.number}-retry-c{cycle}",
                                    retry_brief(issue, s.get("role", "implementer"), base))
                model = model_for(issue.labels, cfg)
                log_name = stamped(f"issue-{issue.number}-retry-c{cycle}")
                def _retry(wt=wt, brief=brief, log_name=log_name, model=model):
                    return spawn_headless(wt.path, brief, log_name, cfg, model)
                pid2 = act(f"issue #{issue.number}: run ended without a PR -> one retry "
                           f"(cycle {cycle}/{max_cycles}, model {model or 'CLI default'})", _retry)
                if DRY_RUN or pid2:
                    s["cycle"] = cycle
                    s["retried"] = True
                    if pid2:
                        s["run"] = {"pid": pid2, "started": now_ms(), "kind": "retry",
                                    "log": log_name, "model": model}
                    state.save()
                continue
            act(f"issue #{issue.number}: run ended without a PR (after retry) -> needs-human",
                lambda n=issue.number: (gh_label("issue", n, add=[LABEL_NEEDS_HUMAN]),
                                        gh_comment("issue", n,
                                                   "Two headless runs ended without publishing a PR. See "
                                                   ".orca/dispatcher/runs/ for their logs; answer here and "
                                                   "remove `needs-human` to retry.")))
            state.save()
            continue

        # --- candidate for dispatch -------------------------------------------------------
        if obs.pause:
            log.debug("issue #%s held: %s", issue.number, obs.pause.describe())
            continue
        if run_held(state, model_for(issue.labels, cfg), f"issue #{issue.number}"):
            continue
        if not obs.gate_open:
            log.debug("issue #%s held: %s", issue.number, obs.gate_reason)
            continue
        # THE DIAL, ENFORCED (v0.2.4): in manual/propose mode `ready` is the human's
        # signature. Verify WHO last applied it before acting on it; an untrusted
        # promoter (an agent overstepping its brief, typically) is demoted back to
        # `proposed` with an explanation. Empty trusted_promoters = enforcement off
        # (prompt-only, the pre-v0.2.4 behaviour). An API failure defers to the next
        # tick rather than demoting: a transient error must never undo a human's
        # promotion. Only meaningful when the agents' gh account differs from the
        # humans' accounts.
        promoters = {p.lower() for p in (cfg.get("promotion", {}).get("trusted_promoters") or [])}
        mode_now = autonomy_of(cfg) or "propose"
        if (mode_now != "auto" and promoters and not s.get("promoter_ok")
                and not auto_released(issue.labels, cfg)):
            actor = ready_label_actor(issue.number)
            if actor is None:
                log.warning("issue #%s: cannot establish who applied `ready`; retrying next tick",
                            issue.number)
                continue
            if actor.lower() in promoters:
                s["promoter_ok"] = True
                state.save()
            else:
                act(f"issue #{issue.number}: `ready` applied by untrusted `{actor}` -> demote to proposed",
                    lambda n=issue.number, a=actor, m=mode_now: (
                        gh_label("issue", n, add=[LABEL_PROPOSED], remove=[LABEL_READY]),
                        gh_comment("issue", n,
                                   f"Autonomy mode is `{m}`: only a trusted promoter may apply `ready`, "
                                   f"and this label was added by `{a}`. Demoted back to `proposed`. If "
                                   "that account is actually the owner, add its login to "
                                   "`promotion.trusted_promoters` in `.orca/dispatch.yml` and re-apply "
                                   "the label.")))
                continue
        unmet = [n for n in issue.depends_on if n not in obs.issues or obs.issues[n].state != "CLOSED"]
        if unmet:
            log.debug("issue #%s waits on %s", issue.number, unmet)
            continue
        # v0.4.1: multi-machine priority failover + sticky claim ownership.
        self_id = machine_id(cfg)
        owns, stale_owner = should_own_item(
            issue.labels, cfg, obs.heartbeats, self_id, bool(obs.pause),
            lease_expired_fn=lambda c, n=issue.number: lease_expired_on("issue", n, c),
        )
        if not owns:
            log.debug("issue #%s deferred by fleet priority/claim policy (this host: %s)", issue.number, self_id)
            continue
        gh_cycles = github_cycle_count(issue.number) if fleet_enabled(cfg) else 0
        cycle = max(int(s.get("cycle", 0)), gh_cycles) + 1
        if cycle > max_cycles:
            act(f"issue #{issue.number}: cycle {cycle} > {max_cycles} -> escalate",
                lambda i=issue: escalate_issue(state, i.number,
                    f"Circuit breaker tripped: {max_cycles} failed attempts.", i))
            notify_human(cfg, state, f"issue:{issue.number}:escalated",
                         f"issue #{issue.number} escalated", issue.url, "issue", issue.number)
            state.save()
            continue
        if slots <= 0:
            log.debug("issue #%s waits for a slot", issue.number)
            continue
        lease_mins = run_ceiling_minutes(issue.labels, cfg) + float((cfg.get("machines") or {}).get("lease_margin_minutes", 15))
        if fleet_enabled(cfg) and (f"{CLAIM_LABEL_PREFIX}{self_id}" not in {l.lower() for l in issue.labels} or stale_owner):
            if not try_claim("issue", issue.number, cfg, self_id, lease_mins, steal_from=stale_owner):
                continue

        if wt is None:
            res = act(f"issue #{issue.number}: create worktree issue-{issue.number}",
                      lambda i=issue: orca_create_worktree(f"issue-{i.number}", base, i.number))
            if DRY_RUN:
                slots -= 1
                continue
            path = worktree_path(f"issue-{issue.number}", res)
        else:
            path = wt.path
        if not path:
            log.warning("issue #%s: no worktree path yet; retrying next tick", issue.number)
            continue

        role = role_for(issue)
        skills = skills_for(role, issue.labels, cfg)
        model = model_for(issue.labels, cfg)
        log_name = stamped(f"issue-{issue.number}-cycle{cycle}")
        brief = write_brief(log_name, issue_brief(issue, role, cycle, max_cycles, skills, base,
                                                  handoff_ctx=dependency_handoff_context(issue, obs)))
        def _dispatch(path=path, brief=brief, log_name=log_name, model=model):
            return spawn_headless(path, brief, log_name, cfg, model)
        pid = act(f"issue #{issue.number}: dispatch {role} (cycle {cycle}/{max_cycles}, "
                  f"model {model or 'CLI default'}, host {self_id})", _dispatch)
        if DRY_RUN or pid:
            s["cycle"] = cycle
            s["role"] = role
            s.pop("retried", None)
            if pid:
                s["run"] = {"pid": pid, "started": now_ms(), "kind": "implement",
                            "log": log_name, "model": model}
            state.save()
            act(f"issue #{issue.number}: comment dispatched",
                lambda n=issue.number, c=cycle, r=role, m=model, l=log_name, h=self_id: gh_comment("issue", n,
                    f"Dispatched a headless {r} run on `{h}` (cycle {c}/{max_cycles}, model "
                    f"`{m or 'CLI default'}`). Log: .orca/dispatcher/runs/{l}.log\n"
                    f"<!-- orca:cycle={c} -->"))
            slots -= 1


# --------------------------------------------------------------------------- reconcile: PRs


def ci_without_verdict(pr: PR, s: dict[str, Any], issue: Optional[Issue], cfg: dict[str, Any],
                       state: State) -> bool:
    """v0.2.7. An open, unblocked PR whose CI run for its current head has FINISHED is a
    PR the pipeline dropped: a Verifier that ended without a label, a Reviewer that
    ended without merging or sending back (observed: green job, 30-40 turns, nothing
    posted), or a job that died on the session limit. Nothing else would ever touch it
    -- CI re-runs only on a push. Re-run the job that owes the verdict (the Reviewer
    when `state:tested` is on, else the Verifier; `review` follows `verify` either way),
    up to `circuit_breaker.max_ci_reruns` times per finished run, then escalate. The
    issue's breaker is NOT spent (v0.2.8): v0.2.7 charged a cycle per re-run, and a PR
    that had needed one fix run and one re-run escalated on its next `state:blocked`
    with the re-run's own verdict left unworked. Returns True when it acted."""
    if s.get("escalated"):
        return False  # the human's move; removing `escalated` from the issue restarts this
    if s.get("rerun_refused"):
        # Already paged for a re-run by hand. Without this a PR with no linked issue --
        # which has no `escalated` to stop it -- pages on every tick for ever: the bound
        # below counts re-runs, not pages. Removing `needs-human` clears the flag.
        return False
    ci = ci_run_for(pr)
    if ci is None or ci["status"] != "completed":
        return False
    rerun = s.get("ci_rerun") or {}
    if rerun.get("run") == ci["id"] and ci["updated"] <= int(rerun.get("at", 0)):
        # our re-run has not shown up yet (GitHub re-queues within a minute or two)
        if minutes_since(int(rerun.get("at", 0))) < CI_RERUN_SETTLE_MINUTES:
            return False
    if minutes_since(ci["updated"]) < CI_VERDICT_GRACE_MINUTES:
        return False  # the merge/label the run posted may still be propagating
    hold = limit_hold(state)
    if hold:
        log.debug("PR #%s: CI ended without a verdict; re-run held: %s", pr.number, hold)
        return False

    lim = state.limit or {}
    # CI agents run on the same subscription as the local ones: a job that FAILED while
    # a local run was reporting the session limit died of the limit, not of the PR.
    on_limit = bool(ci["conclusion"] == "failure" and lim
                    and int(lim.get("seen", 0)) - 10 * 60_000 <= ci["updated"] <= int(lim.get("until", 0)))
    # `state:tested` on means the Verifier decided and the Reviewer did not; off means
    # the Verifier owes the verdict (the `review` job follows it either way).
    job = "review" if LABEL_TESTED in pr.labels else "verify"
    what = f"CI run {ci['id']} ended ({ci['conclusion'] or 'no conclusion'}) without a verdict"

    # Bounded PER FINISHED RUN: a push makes a new run and a fresh count (the fix run
    # that pushed spent a breaker cycle already). A limit death is not counted.
    max_reruns = int(cfg["circuit_breaker"].get("max_ci_reruns", 2))
    spent = int(rerun.get("count", 0)) if rerun.get("run") == ci["id"] else 0
    attempt = spent + 1
    if attempt > max_reruns and not on_limit:
        how = f"remove `escalated` from issue #{issue.number}" if issue else "remove `needs-human`"

        def _esc(pr=pr, issue=issue, how=how):
            gh_comment("pr", pr.number,
                       f"{what}, after {max_reruns} re-runs. Re-run the workflow by hand from the "
                       f"Actions tab, or push an empty commit; then {how} for a fresh count.")
            if issue:
                escalate_issue(state, issue.number,
                               f"CI keeps ending without a verdict on PR #{pr.number} "
                               f"({max_reruns} re-runs).", issue)
            else:
                gh_label("pr", pr.number, add=[LABEL_NEEDS_HUMAN])
        act(f"PR #{pr.number}: {what}; {max_reruns} re-runs spent -> "
            f"{'escalate' if issue else 'needs-human'}", _esc)
        # Like the refusal below: this page asks the human to re-run CI for a fresh count,
        # not to answer a question, so the answer must not re-apply `state:blocked` and
        # dispatch a fix run with nothing to fix (v0.2.11).
        s["rerun_refused"] = True
        if issue:
            s["escalated"] = True   # `ci_rerun` stays as it is: nothing was re-run
        state.save()
        if issue:
            notify_human(cfg, state, f"pr:{pr.number}:escalated", f"PR #{pr.number} escalated", pr.url,
                         "pr", pr.number)
        return True

    def _rerun(run_id=ci["id"], job=job):
        if not gh_rerun(run_id, job):
            return False
        counted = "not counted: it died on the session limit" if on_limit else f"attempt {attempt} of {max_reruns}"
        gh_comment("pr", pr.number, f"{what}. Re-running the `{job}` job ({counted}).")
        return True
    if act(f"PR #{pr.number}: {what} -> re-run `{job}` (attempt {attempt} of {max_reruns})", _rerun) is False:
        # gh refused (the run is not finished after all, or it is too old to re-run):
        # hand the PR to the human rather than loop on a refusal
        act(f"PR #{pr.number}: re-run refused -> needs-human",
            lambda n=pr.number: (gh_label("pr", n, add=[LABEL_NEEDS_HUMAN]),
                                 gh_comment("pr", n, f"{what}, and `gh run rerun` was refused. Re-run "
                                                     f"the workflow from the Actions tab (or push an empty "
                                                     f"commit), then remove `needs-human`.")))
        s["rerun_refused"] = True   # this page asks for a re-run, not for an answer (v0.2.8)
    s["ci_rerun"] = {"run": ci["id"], "at": now_ms(), "count": spent if on_limit else attempt}
    state.save()
    return True


def review_model_for(stage: str, cfg: dict[str, Any]) -> str:
    """Resolve the model key for local Verifier or Reviewer runs (v0.4.0)."""
    m = cfg["models"]
    spec = m.get(stage) or m.get("default")
    return _slot_key(resolve_slot(spec, cfg), cfg)


def prepare_review_checkout(pr_number: int, head_oid: str, base: str) -> Optional[Path]:
    """Create a clean, ephemeral detached git worktree at `head_oid` for Verifier/Reviewer.

    Never touches the Implementer's worktree and is removed as soon as the run exits."""
    if not head_oid:
        return None
    REVIEW_WT_DIR.mkdir(parents=True, exist_ok=True)
    wt_path = REVIEW_WT_DIR / f"pr-{pr_number}"
    cleanup_review_checkout(pr_number)
    run(["git", "-C", str(REPO_ROOT), "fetch", "-q", "origin", base, f"pull/{pr_number}/head"], timeout=120)
    ok, _, err = run(["git", "-C", str(REPO_ROOT), "worktree", "add", "--detach", "--force",
                      str(wt_path), head_oid], timeout=120)
    if not ok:
        log.warning("PR #%s: could not create detached review checkout at %s: %s",
                    pr_number, head_oid[:7], err.strip()[:200])
        return None
    return wt_path


def cleanup_review_checkout(pr_number: int) -> None:
    """Remove the ephemeral detached review checkout for `pr_number`, if present."""
    wt_path = REVIEW_WT_DIR / f"pr-{pr_number}"
    if wt_path.exists():
        run(["git", "-C", str(REPO_ROOT), "worktree", "remove", "--force", str(wt_path)], timeout=60)
        if wt_path.exists():
            shutil.rmtree(wt_path, ignore_errors=True)
    run(["git", "-C", str(REPO_ROOT), "worktree", "prune"], timeout=30)


def pr_delta_mode(pr_number: int, marker: str, head_oid: str) -> tuple[str, str]:
    """Determine `('delta', prev_sha)` or `('full', '')` for a local Verifier/Reviewer run."""
    if not head_oid:
        return "full", ""
    comments = gh_recent_comments(pr_number, limit=25)
    m = re.findall(rf"{re.escape(marker)}\s+([0-9a-f]{{7,40}})", comments)
    if not m:
        return "full", ""
    prev_sha = m[-1]
    ok1, _, _ = run(["git", "-C", str(REPO_ROOT), "cat-file", "-e", f"{prev_sha}^{{commit}}"])
    ok2, _, _ = run(["git", "-C", str(REPO_ROOT), "cat-file", "-e", f"{head_oid}^{{commit}}"])
    if not (ok1 and ok2):
        return "full", ""
    ok3, diff_out, _ = run(["git", "-C", str(REPO_ROOT), "diff", "--name-only", f"{prev_sha}..{head_oid}"])
    if not ok3:
        return "full", ""
    for f in diff_out.splitlines():
        f = f.strip()
        if not f:
            continue
        if not re.match(r"^(docs/|.*\.md$|.*\.txt$|trees/)", f):
            return "full", ""
    return "delta", prev_sha


def verifier_brief(pr: PR, issue: Optional[Issue], base: str, mode: str, prev_sha: str) -> str:
    short = (pr.head_oid or "HEAD")[:7]
    delta = ""
    if mode == "delta" and prev_sha:
        delta = f"""
DELTA MODE. Your previous report on this PR begins `Verified head {prev_sha}`, and nothing
changed since except docs, Markdown, text, or `trees/` (`git diff {prev_sha}..{short}`).
Check each numbered item from that report against the diff and decide PASS or FAIL. No new
FMEA or full re-probe is required.
"""
    return f"""# Verifier -- PR #{pr.number} (head {short})

Read `.orca/roles/verifier.md` first and follow it strictly.

- Pull request: #{pr.number} ({pr.title}) targeting `{base}` -- {pr.url}
- Branch: `{pr.head}` at commit `{short}`
- Linked issue: {f"#{issue.number} ({issue.title})" if issue else "(check PR body / branch name)"}
- Deterministic CI checks (`agent-pipeline.yml`) already PASSED on `{short}`.

Finish with EXACTLY ONE of:
- PASS: `gh pr edit {pr.number} --add-label state:tested` then `gh pr comment {pr.number} --body "Verified head {short} ..."`
- FAIL: `gh pr edit {pr.number} --add-label state:blocked` then `gh pr comment {pr.number} --body "Verified head {short} ..."` (numbered list of required changes)
- FMEA human decision needed: `gh pr edit {pr.number} --add-label needs-human --add-label state:blocked` and post the FMEA table.
{delta}
{COMMON_RULES}
"""


def advisory_reviewer_brief(pr: PR, issue: Optional[Issue], base: str) -> str:
    """Advisory Reviewer brief when Verifier blocked a PR. Deliberately contains NO merge
    command anywhere in its text so an advisory round can never merge a blocked PR."""
    short = (pr.head_oid or "HEAD")[:7]
    return f"""# Reviewer (ADVISORY) -- PR #{pr.number} (head {short})

Read `.orca/roles/reviewer.md` first and follow its checklist (steps 1-5), then apply
ADVISORY MODE below instead of any deciding action.

- Pull request: #{pr.number} ({pr.title}) targeting `{base}` -- {pr.url}
- Branch: `{pr.head}` at commit `{short}`
- Linked issue: {f"#{issue.number} ({issue.title})" if issue else "(check PR body / branch name)"}

ADVISORY MODE (replaces the decision step):
The Verifier just sent this pull request back; its numbered list is already on the PR.
Review the diff now so ONE fix run answers both the Verifier and you:
1. Post ONE comment via `gh pr comment {pr.number} --body "..."` whose first line is
   EXACTLY `Advisory head {short}`, followed by your own numbered list of required changes
   (or "No further changes from the Reviewer" if you have none).
2. Do NOT integrate or land this pull request in any form.
3. Do NOT add, remove, or touch ANY label (`state:blocked` stays as the Verifier left it).
4. Do not repeat items already in the Verifier's list. Keep it focused on issues that
   would make you send the next push back.
{COMMON_RULES}
"""


def reviewer_brief(pr: PR, issue: Optional[Issue], base: str, mode: str, prev_sha: str) -> str:
    short = (pr.head_oid or "HEAD")[:7]
    delta = ""
    if mode == "delta" and prev_sha:
        delta = f"""
DELTA MODE. Your previous deciding comment begins `Reviewed head {prev_sha}`, and nothing
changed since except docs, Markdown, text, or `trees/`. Check each item from that comment
against `git diff {prev_sha}..{short}` and decide without re-reviewing unchanged code.
"""
    return f"""# Reviewer (DECIDING) -- PR #{pr.number} (head {short})

Read `.orca/roles/reviewer.md` first and follow it strictly.

- Pull request: #{pr.number} ({pr.title}) targeting `{base}` -- {pr.url}
- Branch: `{pr.head}` at commit `{short}`
- Linked issue: {f"#{issue.number} ({issue.title})" if issue else "(check PR body / branch name)"}
- If the Verifier was skipped for `trivial` but the diff touches behaviour: send it back
  for tests (`trivial` is a request, not permission).

DECIDING MODE -- finish with EXACTLY ONE of:
- APPROVE: `gh pr merge {pr.number} --squash --delete-branch` (merges into `{base}` only),
  then `gh pr comment {pr.number} --body "Reviewed head {short} ..."` (one paragraph review).
  If merge fails on conflicts, treat as CHANGES and ask for a rebase/merge of `{base}`.
- CHANGES: `gh pr edit {pr.number} --add-label state:blocked --remove-label state:tested`,
  then `gh pr comment {pr.number} --body "Reviewed head {short} ..."` (numbered list of
  required changes).

Your decision exists ONLY once that `gh` command has run and succeeded. Never merge into
`main`. Never close issues; the dispatcher does that on merge.
{delta}
{COMMON_RULES}
"""


def _live_pr_verdict(pr_number: int) -> Optional[tuple[str, set[str]]]:
    """Re-read a PR's current (state, labels) directly from GitHub to avoid snapshot races."""
    raw = gh_read(["pr", "view", str(pr_number), "--json", "state,labels"])
    if raw is None:
        return None
    return str(raw.get("state") or "OPEN").upper(), {l["name"] for l in raw.get("labels", [])}


def parse_wait_markers(comments_text: str) -> tuple[list[int], str | None]:
    """Return the latest `(wait_pr_numbers, wait_dev_sha)` declared in PR comments (v0.4.2).

    Agents post `<!-- orca:wait-for-pr=298 -->` (or comma-separated PR numbers) or
    `<!-- orca:wait-for-dev=f8d41f3 -->` alongside `state:waiting` so the dispatcher
    auto-wakes the PR when the blocker lands instead of paging a human.
    """
    matches = list(_WAIT_MARKER_RE.finditer(comments_text or ""))
    if not matches:
        return [], None
    last = matches[-1]
    if last.group(1):
        prs = sorted({int(tok.strip()) for tok in last.group(1).split(",") if tok.strip().isdigit()})
        return prs, None
    if last.group(2):
        return [], last.group(2).lower()
    return [], None


def should_wake_waiting_pr(
    wait_prs: list[int],
    wait_dev_sha: str | None,
    open_pr_numbers: set[int],
    current_dev_sha: str,
) -> tuple[bool, str]:
    """Pure wake predicate for `state:waiting` PRs (v0.4.2); formally verified in CI.

    Safety valve: a `state:waiting` PR with no valid marker wakes immediately so no PR
    can ever deadlock waiting on nothing.
    """
    if wait_prs:
        still_open = [n for n in wait_prs if n in open_pr_numbers]
        if not still_open:
            joined = ", ".join(f"#{n}" for n in wait_prs)
            return True, f"dependency PR(s) {joined} closed/merged"
        return False, f"waiting on open PR(s) {', '.join(f'#{n}' for n in still_open)}"
    if wait_dev_sha:
        cur = (current_dev_sha or "").strip().lower()
        if cur and not cur.startswith(wait_dev_sha) and not wait_dev_sha.startswith(cur):
            return True, f"base branch advanced past `{wait_dev_sha[:7]}` to `{cur[:7]}`"
        return False, f"waiting for base branch to advance past `{wait_dev_sha[:7]}`"
    return True, "no active wait marker found"


def _origin_base_sha(base: str) -> str:
    run(["git", "-C", str(REPO_ROOT), "fetch", "-q", "origin", base], timeout=60)
    ok, out, _ = run(["git", "-C", str(REPO_ROOT), "rev-parse", f"origin/{base}"], timeout=15)
    return out.strip().lower() if ok else ""


def _reap_local_review_run(pr: PR, s: dict[str, Any], issue: Optional[Issue], cfg: dict[str, Any],
                           state: State, key: str) -> bool:
    """Monitor or reap an in-flight local `verify` or `review` run. Returns True if this PR
    should stop processing for the current tick."""
    rec = s.get(key)
    if not rec:
        return False
    pid = int(rec.get("pid", 0))
    alive = run_alive(pid)
    reset = run_hit_limit(rec.get("log"))
    if alive and reset is not None:
        act(f"PR #{pr.number}: live {key} run {pid} printed the limit line -> kill",
            lambda p=pid: kill_tree(p))
        alive = False
    if alive:
        ceiling = float(cfg["dispatcher"].get("max_run_minutes_review") or 60)
        if minutes_since(int(rec.get("started", 0))) >= ceiling:
            act(f"PR #{pr.number}: {key} run {pid} exceeded {ceiling:.0f} min -> kill",
                lambda p=pid: kill_tree(p))
            cleanup_review_checkout(pr.number)
            s.pop(key, None)
            state.save()
        return True

    # Process has exited -- clean up its ephemeral detached checkout immediately.
    cleanup_review_checkout(pr.number)
    advisory = bool(rec.get("advisory"))
    head_oid = str(rec.get("head_oid") or pr.head_oid)
    model = str(rec.get("model") or "")
    s.pop(key, None)

    if reset is not None:
        state.save()
        hold = set_limit_hold(state, reset, str(rec.get("log") or ""))
        act(f"PR #{pr.number}: {key} run died on subscription limit -> held; {hold}",
            lambda n=pr.number, h=hold, k=key: gh_comment("pr", n,
                f"The local {k} run hit the subscription limit ({h}). Not counted against the "
                f"breaker; it resumes automatically when the limit lifts."))
        return True
    if run_out_of_credits(rec.get("log")):
        state.save()
        capped_run(state, cfg, model, str(rec.get("log") or ""),
                   f"PR #{pr.number}: {key} run died on `{model}` usage cap", "pr", pr.number)
        return True

    if advisory:
        s["advisory_done_oid"] = head_oid
        state.save()
        return False  # proceed immediately into the fix-run path

    # Re-read live PR state/labels so a decision posted in the run's last seconds is seen.
    live = _live_pr_verdict(pr.number)
    if live is None:
        state.save()
        return True
    live_state, live_labels = live
    decided = (
        live_state != "OPEN"
        or LABEL_BLOCKED in live_labels
        or LABEL_NEEDS_HUMAN in live_labels
        or (key == "verify" and LABEL_TESTED in live_labels)
    )
    if decided:
        s.pop("local_review_retries", None)
        if key == "verify" and LABEL_BLOCKED in live_labels:
            # Verifier blocked -> allow advisory Reviewer to run before fix run
            s.pop("advisory_done_oid", None)
        state.save()
        return True  # let next tick act on the fresh observed labels/merge

    # Ended silently without deciding -> retry bounded by max_ci_reruns
    max_reruns = int(cfg["circuit_breaker"].get("max_ci_reruns", 2))
    retries = s.get("local_review_retries") or {}
    spent = int(retries.get("count", 0)) if retries.get("oid") == head_oid and retries.get("key") == key else 0
    attempt = spent + 1
    if attempt > max_reruns:
        def _esc(pr=pr, issue=issue, key=key, max_reruns=max_reruns):
            gh_comment("pr", pr.number,
                       f"Local `{key}` agent ended without a verdict {max_reruns + 1} times on `{head_oid[:7]}`. "
                       f"Inspect `.orca/dispatcher/runs/`; remove `escalated` (or `needs-human`) to retry.")
            if issue:
                escalate_issue(state, issue.number,
                               f"Local `{key}` agent left no verdict on PR #{pr.number} after {max_reruns} retries.",
                               issue)
            else:
                gh_label("pr", pr.number, add=[LABEL_NEEDS_HUMAN])
        act(f"PR #{pr.number}: local {key} silent past {max_reruns} retries -> escalate", _esc)
        s["escalated"] = True
        state.save()
        if issue:
            notify_human(cfg, state, f"pr:{pr.number}:escalated", f"PR #{pr.number} escalated", pr.url, "pr", pr.number)
        return True
    s["local_review_retries"] = {"oid": head_oid, "key": key, "count": attempt}
    state.save()
    log.warning("PR #%s: local %s ended without a verdict on %s -> retry %s/%s next tick",
                pr.number, key, head_oid[:7], attempt, max_reruns)
    return True


def reconcile_prs(obs: Observed, cfg: dict[str, Any], state: State) -> None:
    max_cycles = int(cfg["circuit_breaker"]["max_cycles"])
    review_mode = str(cfg["dispatcher"].get("review_mode") or "local").strip().lower()
    wt_by_branch = {wt.branch: wt for wt in obs.worktrees}

    def live_reviews() -> int:
        n = 0
        for ps in state.prs.values():
            for k in ("verify", "review"):
                r = ps.get(k)
                if r and run_alive(int(r.get("pid", 0))):
                    n += 1
        return n

    review_slots = max(0, max_active_reviews_for(cfg) - live_reviews())

    for pr in obs.prs:
        if pr.is_draft:
            continue
        if pr.is_cross_repo:
            log.warning("PR #%s: cross-repository fork PR (%s) -> skipped for host safety", pr.number, pr.head)
            continue
        s = state.pr(pr.number)
        issue = obs.issues.get(pr.issue_number) if pr.issue_number else None
        # v0.4.1: fleet ownership for PRs (inherits explicit `host:*` from linked issue).
        # If this machine already has a live verify/review/fix PID on this PR, keep monitoring it.
        self_id = machine_id(cfg)
        has_local_active = any(
            (s.get(k) and run_alive(int(s[k].get("pid", 0)))) for k in ("verify", "review", "fix")
        )
        if not has_local_active and fleet_enabled(cfg):
            pr_route_labels = set(pr.labels)
            if issue:
                pr_route_labels |= {l for l in issue.labels if l.lower().startswith(HOST_LABEL_PREFIX)}
            owns_pr, stale_pr_owner = should_own_item(
                pr_route_labels, cfg, obs.heartbeats, self_id, bool(obs.pause),
                lease_expired_fn=lambda c, n=pr.number: lease_expired_on("pr", n, c),
            )
            if not owns_pr:
                log.debug("PR #%s deferred by fleet priority/claim policy (this host: %s)", pr.number, self_id)
                continue
        else:
            stale_pr_owner = None

        if LABEL_NEEDS_HUMAN in pr.labels:
            notify_human(cfg, state, f"pr:{pr.number}:needs-human", f"PR #{pr.number} needs you",
                         f"{pr.title}\nAnswer in the PR comments, then remove the "
                         f"`needs-human` label -- only that one; a fresh fix run then reads "
                         f"your answer.\n{pr.url}", "pr", pr.number)
            # Remember the branch tip at page time: when the label goes and the tip is
            # unchanged, the human ANSWERED rather than pushed a fix themselves.
            if "paged_oid" not in s:
                s["paged_oid"] = pr.head_oid or "?"
                state.save()
            continue  # a fix run is NOT dispatched while the human is being waited on
        state.notified.pop(f"pr:{pr.number}:needs-human", None)

        # --- the human answered a page on this PR (v0.2.6) -------------------------------
        # Before: if the page came from a fix run, its dead record made the next tick say
        # "fix run ended, still blocked" and page AGAIN; and a human who removed both
        # labels left a PR nothing could pick up (CI re-runs on a push, never on a comment
        # or a label). Now the answer restarts the work with a fresh breaker.
        if "paged_oid" in s:
            fix = s.get("fix")
            if fix and run_alive(int(fix.get("pid", 0))):
                log.debug("PR #%s: answered, waiting for the run that paged to exit", pr.number)
                continue
            paged_oid = s.pop("paged_oid")
            # A page for a refused or exhausted CI re-run asked the human to re-run CI, not
            # to answer a question: there is nothing for a fix run to read, so `state:blocked`
            # is not re-applied; the re-run count restarts instead (v0.2.8). Read the flag
            # BEFORE the save that clears it, or a restart between the two leaves it on disk
            # and skips the re-apply on the next, unrelated answer.
            refused = bool(s.get("rerun_refused"))
            for k in ("fix", "fix_done_seen", "blocked_handled", "escalated", "ci_rerun",
                      "rerun_refused", "ci_wait_since", "verify", "review",
                      "local_review_retries", "advisory_done_oid"):
                s.pop(k, None)
            if issue:
                reset_breaker(state, issue.number, f"PR #{pr.number}: `needs-human` removed")
            state.save()
            if LABEL_BLOCKED not in pr.labels and pr.head_oid == paged_oid and not refused:
                act(f"PR #{pr.number}: answered with nothing pushed and no `state:blocked` -> re-apply it",
                    lambda n=pr.number: (gh_label("pr", n, add=[LABEL_BLOCKED]),
                                         gh_comment("pr", n,
                                                    "Answer received. Nothing was pushed since the question, and "
                                                    "CI only re-runs on a push, so `state:blocked` is re-applied: "
                                                    "a fresh fix run reads your answer and hands the PR back.")))
                continue  # the blocked branch dispatches on the next tick

        # --- `escalated` removed from the issue by the human (v0.2.6) -------------------
        if issue and s.get("escalated") and LABEL_ESCALATED not in issue.labels:
            s.pop("escalated", None)
            s.pop("blocked_handled", None)
            s.pop("fix", None)
            s.pop("ci_rerun", None)   # a fresh count of re-runs, too (v0.2.8)
            # ...and the guard that sits ABOVE that count. The exhausted-re-runs page
            # tells the human to remove `escalated` "for a fresh count"; without this the
            # count restarts and `ci_without_verdict` still returns False on its first
            # line, so the rescue is dead for the life of the PR -- silently, since that
            # path posts no comment and sets no label (v0.2.11).
            s.pop("rerun_refused", None)
            s.pop("local_review_retries", None)
            s.pop("verify", None)
            s.pop("review", None)
            state.notified.pop(f"pr:{pr.number}:escalated", None)
            reset_breaker(state, issue.number, f"PR #{pr.number}: `escalated` removed from issue #{issue.number}")
            state.save()

        # --- `state:waiting` auto-wake on sibling PR merge / base branch advance (v0.4.2) ---
        if LABEL_WAITING in pr.labels:
            fix = s.get("fix")
            if fix and run_alive(int(fix.get("pid", 0))):
                log.debug("PR #%s: waiting, letting the run that set state:waiting exit first", pr.number)
                continue
            comments = gh_recent_comments(pr.number, limit=15)
            wait_prs, wait_dev_sha = parse_wait_markers(comments)
            open_pr_nums = {p.number for p in obs.prs if p.number != pr.number}
            base = cfg["branches"]["base"]
            base_sha = _origin_base_sha(base) if wait_dev_sha else ""
            wake, reason = should_wake_waiting_pr(wait_prs, wait_dev_sha, open_pr_nums, base_sha)
            if not wake:
                log.debug("PR #%s: state:waiting (%s)", pr.number, reason)
                continue
            act(f"PR #{pr.number}: auto-waking from state:waiting ({reason})",
                lambda n=pr.number, r=reason, b=base: (
                    gh_label("pr", n, add=[LABEL_BLOCKED], remove=[LABEL_WAITING]),
                    gh_comment("pr", n,
                               f"Auto-waking PR #{n}: {r}. Removing `state:waiting` so a fresh "
                               f"fix run merges `origin/{b}`, re-verifies, and pushes.")))
            for k in ("fix", "fix_done_seen", "blocked_handled", "advisory_done_oid"):
                s.pop(k, None)
            s["free_wake_cycle"] = True
            state.save()
            continue

        # --- conflicting with the base branch (v0.2.6) ------------------------------------
        # GitHub creates NO workflow run for a PR whose merge commit it cannot compute, so
        # a conflicting PR without `state:blocked` would sit "in CI" forever. Label it, so
        # the ordinary fix path runs a merge of the base branch; the breaker bounds it.
        if pr.conflicting and LABEL_BLOCKED not in pr.labels:
            fix = s.get("fix")
            if fix and run_alive(int(fix.get("pid", 0))):
                # a lingering fix run may be pushing the merge right now; the tidy branch
                # below reaps it after the grace period if it never finishes
                log.debug("PR #%s: conflicting, but a fix run is still going", pr.number)
            else:
                base = cfg["branches"]["base"]
                act(f"PR #{pr.number}: CONFLICTING with {base} and unblocked -> state:blocked",
                    lambda n=pr.number, b=base: (gh_label("pr", n, add=[LABEL_BLOCKED]),
                                                 gh_comment("pr", n,
                                                            f"This PR conflicts with `{b}` (GitHub: CONFLICTING). No CI "
                                                            f"run can start for it and nothing would ever merge it, so "
                                                            f"`state:blocked` is applied: a fix run merges `{b}` into the "
                                                            f"branch, resolves the conflicts, and pushes.")))
                for k in ("fix", "fix_done_seen", "blocked_handled"):
                    s.pop(k, None)
                s["conflict_block"] = True   # v0.2.19: the merge run below spends no cycle
                state.save()
                continue  # the blocked branch dispatches on the next tick

        # --- Active local Verifier / Reviewer monitoring (v0.4.0) -------------------------
        if review_mode == "local":
            if _reap_local_review_run(pr, s, issue, cfg, state, "verify"):
                continue
            if _reap_local_review_run(pr, s, issue, cfg, state, "review"):
                continue

        # --- Unblocked, non-conflicting PR: deterministic CI + local Verifier/Reviewer ----
        if LABEL_BLOCKED not in pr.labels and not pr.conflicting:
            if review_mode == "local":
                if s.get("escalated"):
                    continue
                ci = ci_run_for(pr)
                if ci is None or ci["status"] != "completed":
                    continue  # deterministic GitHub Actions checks still running
                if ci["conclusion"] in ("failure", "timed_out", "action_required", "cancelled"):
                    act(f"PR #{pr.number}: deterministic CI run {ci['id']} failed ({ci['conclusion']}) -> state:blocked",
                        lambda n=pr.number, rid=ci["id"], conc=ci["conclusion"]: (
                            gh_label("pr", n, add=[LABEL_BLOCKED], remove=[LABEL_TESTED]),
                            gh_comment("pr", n,
                                       f"Deterministic CI run `{rid}` ended with `{conc}` on `{pr.head_oid[:7]}`. "
                                       f"Run `gh run view {rid} --log-failed` to inspect the failure, fix it, "
                                       f"and push -- AI Verifier and Reviewer were skipped to save subscription quota.")))
                    s["advisory_done_oid"] = pr.head_oid
                    for k in ("fix", "fix_done_seen", "blocked_handled"):
                        s.pop(k, None)
                    state.save()
                    continue
                if ci["conclusion"] != "success":
                    continue  # cancelled/superseded by a newer push

                base = cfg["branches"]["base"]
                if LABEL_TESTED not in pr.labels:
                    if issue and LABEL_TRIVIAL in issue.labels:
                        act(f"PR #{pr.number}: issue labelled trivial & deterministic CI passed -> state:tested",
                            lambda n=pr.number: gh_label("pr", n, add=[LABEL_TESTED]))
                        continue
                    v_model = review_model_for("verifier", cfg)
                    if review_slots <= 0 or run_held(state, v_model, f"PR #{pr.number}: local Verifier"):
                        continue
                    mode, prev_sha = pr_delta_mode(pr.number, "Verified head", pr.head_oid)
                    wt_path = prepare_review_checkout(pr.number, pr.head_oid, base)
                    if not wt_path:
                        continue
                    log_name = stamped(f"pr-{pr.number}-verify-c{int((s.get('local_review_retries') or {}).get('count', 0)) + 1}")
                    brief = write_brief(log_name, verifier_brief(pr, issue, base, mode, prev_sha))
                    pid = act(f"PR #{pr.number}: deterministic CI passed -> dispatch local Verifier "
                              f"({mode}, model {v_model or 'CLI default'})",
                              lambda p=str(wt_path), b=brief, l=log_name, m=v_model: spawn_headless(p, b, l, cfg, m))
                    if pid:
                        s["verify"] = {"pid": pid, "started": now_ms(), "log": log_name,
                                       "model": v_model, "head_oid": pr.head_oid}
                        review_slots -= 1
                        state.save()
                    else:
                        cleanup_review_checkout(pr.number)
                    continue
                else:
                    r_model = review_model_for("reviewer", cfg)
                    if review_slots <= 0 or run_held(state, r_model, f"PR #{pr.number}: local Reviewer"):
                        continue
                    mode, prev_sha = pr_delta_mode(pr.number, "Reviewed head", pr.head_oid)
                    wt_path = prepare_review_checkout(pr.number, pr.head_oid, base)
                    if not wt_path:
                        continue
                    log_name = stamped(f"pr-{pr.number}-review-c{int((s.get('local_review_retries') or {}).get('count', 0)) + 1}")
                    brief = write_brief(log_name, reviewer_brief(pr, issue, base, mode, prev_sha))
                    pid = act(f"PR #{pr.number}: verified -> dispatch local Reviewer "
                              f"({mode}, model {r_model or 'CLI default'})",
                              lambda p=str(wt_path), b=brief, l=log_name, m=r_model: spawn_headless(p, b, l, cfg, m))
                    if pid:
                        s["review"] = {"pid": pid, "started": now_ms(), "log": log_name,
                                       "model": r_model, "head_oid": pr.head_oid, "advisory": False}
                        # v0.4.3: Reviewer milestone reached (CI + Verifier green) -> grant a fresh
                        # fix budget once per verified head so Reviewer polish doesn't trip the breaker.
                        if (issue and cfg["circuit_breaker"].get("reset_on_reviewer_milestone", True)
                                and s.get("reviewer_reset_oid") != pr.head_oid):
                            si = state.issue(issue.number)
                            cur_c = max(int(si.get("cycle", 0)), github_cycle_count(issue.number) if fleet_enabled(cfg) else 0)
                            if cur_c > 1:
                                reset_breaker(state, issue.number, f"PR #{pr.number}: passed CI + Verifier -> Reviewer milestone")
                            s["reviewer_reset_oid"] = pr.head_oid
                        review_slots -= 1
                        state.save()
                    else:
                        cleanup_review_checkout(pr.number)
                    continue
            else:
                # Legacy CI cloud-agent mode (v0.2.7)
                if ci_without_verdict(pr, s, issue, cfg, state):
                    continue

        if LABEL_BLOCKED in pr.labels:
            fix = s.get("fix")
            if s.get("blocked_handled") and not fix and not s.get("escalated"):
                # v0.2.13 / v0.2.15: "handled" with no run record and no page is a dead end
                # (a fix run killed on the ceiling while the page was answered during a stalled
                # tick left exactly this). NOT when escalated: an escalation leaves this state
                # on purpose, and re-handling it re-escalated every tick (PR #127).
                log.info("PR #%s: blocked, marked handled, but no fix run record -> dispatch again", pr.number)
                s.pop("blocked_handled", None)
            if not s.get("blocked_handled"):
                if review_mode == "local":
                    # v0.4.0: when the local Verifier blocked the PR (not a conflict, not
                    # deterministic CI failure, not the Reviewer itself), run an advisory
                    # Reviewer first so ONE fix run answers both Verifier and Reviewer.
                    if (not pr.conflicting and not s.get("conflict_block")
                            and s.get("advisory_done_oid") != pr.head_oid):
                        recent = gh_recent_comments(pr.number, limit=10)
                        short = (pr.head_oid or "")[:7]
                        verifier_blocked = bool(short and f"Verified head {short}" in recent
                                                and f"Reviewed head {short}" not in recent
                                                and f"Advisory head {short}" not in recent)
                        if verifier_blocked:
                            r_model = review_model_for("reviewer", cfg)
                            if review_slots <= 0 or run_held(state, r_model, f"PR #{pr.number}: advisory Reviewer"):
                                continue
                            base = cfg["branches"]["base"]
                            wt_path = prepare_review_checkout(pr.number, pr.head_oid, base)
                            if wt_path:
                                log_name = stamped(f"pr-{pr.number}-advisory-c1")
                                brief = write_brief(log_name, advisory_reviewer_brief(pr, issue, base))
                                pid = act(f"PR #{pr.number}: Verifier blocked -> dispatch local advisory Reviewer "
                                          f"(model {r_model or 'CLI default'})",
                                          lambda p=str(wt_path), b=brief, l=log_name, m=r_model: spawn_headless(p, b, l, cfg, m))
                                if pid:
                                    s["review"] = {"pid": pid, "started": now_ms(), "log": log_name,
                                                   "model": r_model, "head_oid": pr.head_oid, "advisory": True}
                                    review_slots -= 1
                                    state.save()
                                    continue
                                cleanup_review_checkout(pr.number)
                        s["advisory_done_oid"] = pr.head_oid
                        state.save()

                if run_held(state, model_for(issue.labels if issue else set(), cfg),
                            f"PR #{pr.number}: fix run"):
                    continue
                if review_mode != "local":
                    # Legacy CI mode (v0.2.11): wait for GitHub Actions advisory Reviewer run.
                    ci = ci_run_for(pr) if not pr.conflicting else None
                    if ci and ci["status"] != "completed":
                        waited = minutes_since(int(s.setdefault("ci_wait_since", now_ms())))
                        state.save()
                        if waited < CI_WAIT_MINUTES:
                            log.debug("PR #%s: blocked; CI run %s still going (%.0f/%s min) -> fix run "
                                      "waits for the Reviewer's list", pr.number, ci["id"], waited,
                                      CI_WAIT_MINUTES)
                            continue
                        act(f"PR #{pr.number}: CI run {ci['id']} still {ci['status']} after "
                            f"{CI_WAIT_MINUTES} min -> fix run goes out without the Reviewer's list",
                            lambda n=pr.number, i=ci["id"]: gh_comment("pr", n,
                                f"CI run {i} has not finished after {CI_WAIT_MINUTES} minutes, so the fix "
                                f"run starts now on the Verifier's list alone. If the Reviewer posts an "
                                f"advisory list later, it is answered in the next round."))
                s.pop("ci_wait_since", None)
                # v0.2.19 / v0.4.2: a conflict-merge block or a `state:waiting` auto-wake is
                # not a failed attempt: the fix run spends no breaker cycle.
                conflict_merge = bool(s.pop("conflict_block", None)) and pr.conflicting
                free_cycle = conflict_merge or bool(s.pop("free_wake_cycle", None))
                cycle = 1
                if issue:
                    si = state.issue(issue.number)
                    gh_c = github_cycle_count(issue.number) if fleet_enabled(cfg) else 0
                    base_c = max(int(si.get("cycle", 1)), gh_c)
                    cycle = (max(1, base_c) if free_cycle else base_c + 1)
                    si["cycle"] = cycle
                if cycle > max_cycles:
                    def _esc(pr=pr, issue=issue):
                        gh_comment("pr", pr.number,
                                   f"Circuit breaker tripped: {max_cycles} failed attempts. To retry with a "
                                   f"fresh breaker, answer here and remove `escalated` from the issue.")
                        if issue:
                            escalate_issue(state, issue.number,
                                           f"Circuit breaker tripped on PR #{pr.number}: {max_cycles} failed attempts.",
                                           issue)
                    act(f"PR #{pr.number}: blocked beyond breaker -> escalate", _esc)
                    s["escalated"] = True
                    notify_human(cfg, state, f"pr:{pr.number}:escalated", f"PR #{pr.number} escalated",
                                 pr.url, "pr", pr.number)
                else:
                    wt = wt_by_branch.get(pr.head)
                    wt_dir = wt.path if (wt and wt.path) else ensure_pr_worktree(pr, issue, cfg)
                    if not wt_dir:
                        act(f"PR #{pr.number}: blocked but no worktree for {pr.head} -> needs-human",
                            lambda n=pr.number: (gh_label("pr", n, add=[LABEL_NEEDS_HUMAN]),
                                                 gh_comment("pr", n,
                                                            "Blocked, but the local worktree for this branch is gone. "
                                                            "Recreate it in Orca (or fix by hand), then remove `needs-human`.")))
                    else:
                        if fleet_enabled(cfg) and (f"{CLAIM_LABEL_PREFIX}{self_id}" not in {l.lower() for l in pr.labels} or stale_pr_owner):
                            lease_m = run_ceiling_minutes(issue.labels if issue else set(), cfg) + float((cfg.get("machines") or {}).get("lease_margin_minutes", 15))
                            if not try_claim("pr", pr.number, cfg, self_id, lease_m, steal_from=stale_pr_owner):
                                continue
                        role = role_for(issue) if issue else "implementer"
                        model = model_for(issue.labels if issue else set(), cfg)
                        comments = gh_recent_comments(pr.number)
                        log_name = stamped(f"pr-{pr.number}-fix-c{cycle}")
                        brief = write_brief(log_name,
                                            fix_brief(pr, issue, role, cycle, max_cycles, comments,
                                                      cfg["branches"]["base"]))
                        def _fix(wt_dir=wt_dir, brief=brief, log_name=log_name, model=model):
                            return spawn_headless(wt_dir, brief, log_name, cfg, model)
                        kind = "conflict merge" if conflict_merge else "fix"
                        pid = act(f"PR #{pr.number}: blocked -> dispatch {kind} run on `{self_id}` (cycle {cycle}/{max_cycles}"
                                  f"{', not counted' if free_cycle else ''}, model {model or 'CLI default'})", _fix)
                        if pid:
                            s["fix"] = {"pid": pid, "started": now_ms(), "log": log_name, "model": model,
                                        "head_oid": pr.head_oid}
                        act(f"PR #{pr.number}: comment fix dispatched",
                            lambda n=pr.number, c=cycle, h=self_id, inum=(issue.number if issue else None): (
                                gh_comment("pr", n, f"Sent back; a fresh fix run is on it on `{h}` (cycle {c}/{max_cycles})."),
                                gh_comment("issue", inum, f"Fix run dispatched for PR #{n} on `{h}` (cycle {c}/{max_cycles}).\n<!-- orca:cycle={c} -->") if inum else None,
                            ))
                s["blocked_handled"] = True
                state.save()
                continue
            # blocked_handled: watch the fix run.
            if fix:
                pid = int(fix.get("pid", 0))
                alive = run_alive(pid)
                reset = run_hit_limit(fix.get("log"))
                if alive and reset is not None:
                    act(f"PR #{pr.number}: live fix run {pid} printed the session-limit line -> kill",
                        lambda p=pid: kill_tree(p))
                    alive = False
                if alive:
                    ceiling = run_ceiling_minutes(issue.labels if issue else set(), cfg)
                    if minutes_since(int(fix.get("started", 0))) >= ceiling:
                        act(f"PR #{pr.number}: fix run {pid} exceeded {ceiling:.0f} min -> kill + needs-human",
                            lambda p=pid, n=pr.number: (kill_tree(p),
                                                        gh_label("pr", n, add=[LABEL_NEEDS_HUMAN]),
                                                        gh_comment("pr", n, "Fix run timed out. See .orca/dispatcher/runs/.")))
                        s.pop("fix", None)
                        state.save()
                else:
                    if reset is not None:
                        # Died on the session limit: refund the cycle and forget that the
                        # block was handled, so a fresh fix run starts once the hold lifts.
                        s.pop("fix", None)
                        s.pop("blocked_handled", None)
                        if issue:
                            si = state.issue(issue.number)
                            si["cycle"] = max(0, int(si.get("cycle", 0)) - 1)
                            if fleet_enabled(cfg):
                                record_cycle_refund(issue.number, f"PR #{pr.number} session limit")
                        state.save()
                        hold = set_limit_hold(state, reset, str(fix.get("log") or ""))
                        act(f"PR #{pr.number}: fix run died on the session limit -> cycle refunded; {hold}",
                            lambda n=pr.number, h=hold: gh_comment("pr", n,
                                f"The fix run died on the session limit, not on this PR: {h}. "
                                f"Not counted against the circuit breaker; a fresh fix run starts "
                                f"by itself when the limit lifts."))
                        continue
                    if run_out_of_credits(fix.get("log")):
                        # v0.2.9: the model's usage cap. Refund; hold this model's runs only.
                        model = model_for(issue.labels if issue else set(), cfg)
                        s.pop("fix", None)
                        s.pop("blocked_handled", None)
                        if issue:
                            si = state.issue(issue.number)
                            si["cycle"] = max(0, int(si.get("cycle", 0)) - 1)
                            if fleet_enabled(cfg):
                                record_cycle_refund(issue.number, f"PR #{pr.number} `{model}` usage cap")
                        state.save()
                        capped_run(state, cfg, model, str(fix.get("log") or ""),
                                   f"PR #{pr.number}: fix run died on the `{model}` usage cap "
                                   f"-> cycle refunded", "pr", pr.number)
                        continue
                    if pr.head_oid and fix.get("head_oid") and pr.head_oid != fix.get("head_oid"):
                        # v0.2.8: the run DID push. CI clears `state:blocked` on a push and its
                        # Verifier put it back -- a fresh verdict on the new tip, not this run's
                        # failure (seen on PR #33: pushed at :46, re-blocked at :49, paged at :49).
                        # Forget the run; the next tick starts the next fix run on the new
                        # comments (a cycle, as any send-back), or finds the PR unblocked.
                        log.info("PR #%s: fix run ended after pushing %s and CI re-blocked it -> "
                                 "fresh fix run next tick", pr.number, pr.head_oid[:7])
                        s.pop("fix", None)
                        s.pop("blocked_handled", None)
                        state.save()
                        continue
                    act(f"PR #{pr.number}: fix run ended but the PR is still blocked -> needs-human",
                        lambda n=pr.number: (gh_label("pr", n, add=[LABEL_NEEDS_HUMAN]),
                                             gh_comment("pr", n,
                                                        "A fix run ended without clearing `state:blocked`. See "
                                                        ".orca/dispatcher/runs/ for its log; answer here and remove "
                                                        "`needs-human` to retry.")))
                    s.pop("fix", None)
                    state.save()
            continue

        # not blocked (any more): tidy the bookkeeping; reap a lingering fix run.
        # The CI wait belongs to one send-back, so it goes as soon as the block does --
        # left behind, it would make the NEXT round's wait expire the moment it started.
        if s.pop("ci_wait_since", None) is not None:
            state.save()
        if s.get("blocked_handled") or s.get("fix"):
            fix = s.get("fix")
            if fix and run_alive(int(fix.get("pid", 0))):
                seen = s.setdefault("fix_done_seen", now_ms())
                if minutes_since(seen) >= PR_GRACE_MINUTES:
                    act(f"PR #{pr.number}: unblocked; reaping lingering fix run",
                        lambda p=int(fix.get("pid", 0)): kill_tree(p))
                    s.pop("fix", None)
                    s.pop("fix_done_seen", None)
                    s.pop("blocked_handled", None)
            else:
                s.pop("fix", None)
                s.pop("fix_done_seen", None)
                s.pop("blocked_handled", None)
            state.save()


# --------------------------------------------------------------------------- reconcile: merged


def reconcile_merged(obs: Observed, cfg: dict[str, Any], state: State) -> None:
    d = cfg["dispatcher"]
    wt_by_branch = {wt.branch: wt for wt in obs.worktrees}
    for pr in obs.merged:
        n = pr.issue_number
        issue = obs.issues.get(n) if n else None
        if n:
            si = state.issues.get(str(n)) or {}
            r = si.get("run")
            if r and run_alive(int(r.get("pid", 0))):
                act(f"PR #{pr.number} merged -> kill lingering run for issue #{n}",
                    lambda p=int(r.get("pid", 0)): kill_tree(p))
        if issue and issue.state == "OPEN" and n not in state.closed_issues:
            act(f"PR #{pr.number} merged -> close issue #{n}",
                lambda n=n, p=pr: run(["gh", "issue", "close", str(n), "--reason", "completed",
                                       "--comment", f"Merged into {cfg['branches']['base']} via PR #{p.number}."]))
            state.closed_issues.append(n)
            state.save()
        wt = wt_by_branch.get(pr.head)
        # Interview worktrees survive their PR's merge (v0.2.3): the Planner continues
        # into Phase 2 there, and `finish-interview` hands the worktree back later.
        if wt and d.get("cleanup_worktrees_on_merge", True) and not wt_interview(wt):
            act(f"PR #{pr.number} merged -> remove worktree {wt.name}",
                lambda wt=wt: orca_json(["worktree", "rm", "--worktree", f"id:{wt.id}", "--force"]))
        if n and str(n) in state.issues:
            state.issues.pop(str(n), None)
            state.save()
        if str(pr.number) in state.prs:
            ps = state.prs.get(str(pr.number)) or {}
            for k in ("verify", "review"):
                rr = ps.get(k)
                if rr and run_alive(int(rr.get("pid", 0))):
                    act(f"PR #{pr.number} merged -> kill lingering {k} run",
                        lambda p=int(rr.get("pid", 0)): kill_tree(p))
            cleanup_review_checkout(pr.number)
            state.prs.pop(str(pr.number), None)
            state.save()


# --------------------------------------------------------------------------- reconcile: interviews


def reconcile_interviews(obs: Observed, cfg: dict[str, Any]) -> None:
    """Archive interview worktrees the Planner has handed back (v0.2.3).

    An interactive interview (onboarding / revision) is concluded by the HUMAN saying so
    in the session: the Planner then runs `dispatch.py finish-interview`, which drops a
    marker file inside the worktree's own dispatcher directory. The dispatcher observes
    the marker and removes the worktree; until then an open interview counts as planning
    in progress and holds every backlog audit (see reconcile_backlog)."""
    for wt in obs.worktrees:
        if not wt_interview(wt) or not wt.path:
            continue
        marker = Path(wt.path) / ".orca" / "dispatcher" / INTERVIEW_DONE_FILE
        try:
            done = marker.exists()
        except OSError:
            done = False
        if done:
            act(f"interview {wt.name} finished -> remove worktree",
                lambda wt=wt: orca_json(["worktree", "rm", "--worktree", f"id:{wt.id}", "--force"]))


# --------------------------------------------------------------------------- reconcile: backlog


_autonomy_warned = False


def reconcile_backlog(obs: Observed, cfg: dict[str, Any], state: State) -> None:
    """Close the loop: drained pipeline -> headless Planner audit -> new issues or
    ACHIEVED. Honours the autonomy dial; every transition is triggered by observed
    state, never by what an agent said."""
    global _autonomy_warned
    d = cfg["dispatcher"]
    base = cfg["branches"]["base"]
    g = cfg["gates"]["core_document"]
    b = state.backlog

    # Project complete: page the human once, then hold until a revision reopens the gate.
    if obs.achieved:
        if "achieved_notified" not in b:
            body = (f"Every issue is closed and `{g['path']}` on `{base}` is marked ACHIEVED.\n"
                    f"Review the result. When satisfied, open the {base} -> main PR yourself.\n"
                    f"For a new round: run `python .orca/dispatcher/dispatch.py onboard` -- a "
                    f"revision interview that reopens the gate.")
            target = next((p for p in obs.merged if g["path"] in (p.title + p.body)), None)
            notify_human(cfg, state, "project:achieved", "project complete -- core document ACHIEVED",
                         body, "pr", target.number if target else None)
            b["achieved_notified"] = now_ms()
            state.save()
        return
    if b.pop("achieved_notified", None) is not None:
        state.notified.pop("project:achieved", None)
        state.save()

    if not obs.gate_open:
        return

    mode = autonomy_of(cfg)
    if mode is None:
        if not _autonomy_warned:
            log.warning("autonomy not set in dispatch.yml; treating as 'propose'. "
                        "Run `dispatch.py onboard` or set the line to silence this.")
            _autonomy_warned = True
        mode = "propose"
    if mode == "manual":
        return

    open_issues = any(i.state == "OPEN" for i in obs.issues.values())
    audit = b.get("audit")  # {pid, started, epoch, name}

    if audit:
        name = audit.get("name", "")
        wt = next((w for w in obs.worktrees if w.name == name), None)
        audit_pr = next((p for p in obs.prs if wt and p.head == wt.branch), None)
        pid = int(audit.get("pid", 0))
        if open_issues or audit_pr:
            # An outcome is visible on GitHub. Let the run finish talking, then clean up.
            if run_alive(pid):
                seen = b.setdefault("audit_done_seen", now_ms())
                if minutes_since(seen) >= PR_GRACE_MINUTES:
                    act("backlog audit produced an outcome; reaping lingering run",
                        lambda p=pid: kill_tree(p))
                else:
                    return
            if wt and not audit_pr:
                act(f"backlog audit filed issues -> remove worktree {wt.name}",
                    lambda wt=wt: orca_json(["worktree", "rm", "--worktree", f"id:{wt.id}", "--force"]))
            b.pop("audit", None)
            b.pop("audit_done_seen", None)
            state.save()
            return
        reset = run_hit_limit(audit.get("name"))
        alive = run_alive(pid)
        if alive and reset is not None:
            act("live backlog audit printed the session-limit line -> kill", lambda p=pid: kill_tree(p))
            alive = False
        if alive:
            if minutes_since(int(audit.get("started", 0))) >= float(d["max_run_minutes"]):
                act("backlog audit exceeded max_run_minutes -> kill", lambda p=pid: kill_tree(p))
                b.pop("audit", None)
                state.save()
                notify_human(cfg, state, f"backlog:audit-stalled:{audit.get('epoch')}",
                             "backlog audit timed out",
                             "The Planner audit ran out of time without filing issues or declaring "
                             "completion. See .orca/dispatcher/runs/. File issues yourself, or wait: "
                             "a merge will allow a fresh audit.", "issue", None)
            return
        # run ended with no visible outcome
        b.pop("audit", None)
        if reset is not None:
            # Session limit, not an empty audit: forget this epoch so the audit is
            # re-spawned once the hold lifts, and do not page anyone.
            b.pop("audit_epoch", None)
            state.save()
            hold = set_limit_hold(state, reset, str(audit.get("name") or ""))
            log.info("backlog audit died on the session limit; %s", hold)
            return
        if run_out_of_credits(audit.get("name")):
            b.pop("audit_epoch", None)
            state.save()
            capped_run(state, cfg, str(cfg["models"].get("default") or ""),
                       str(audit.get("name") or ""),
                       "backlog audit died on the model's usage cap -> epoch forgotten")
            return
        state.save()
        notify_human(cfg, state, f"backlog:empty-audit:{audit.get('epoch')}",
                     "backlog audit produced nothing",
                     "A Planner audit ended without filing issues or declaring the core document "
                     "achieved, and nothing has merged since. See .orca/dispatcher/runs/. File "
                     "issues yourself or run `dispatch.py onboard` for a revision interview.",
                     "issue", None)
        return

    # No audit running: spawn one when the pipeline is fully drained. Only worktrees the
    # dispatcher itself created count (v0.2.3): an unmanaged worktree -- a meta-oversight
    # session, a human's scratch checkout -- must never hold the loop. An open INTERVIEW
    # worktree does count: an interview still open means planning is in progress, and an
    # audit spawned alongside it would file duplicate issues.
    if open_issues or obs.prs or any(wt_owned(w) for w in obs.worktrees):
        return
    if any(r.get("run") and run_alive(int(r["run"].get("pid", 0))) for r in state.issues.values()):
        return
    if obs.pause:
        log.debug("backlog audit held: %s", obs.pause.describe())
        return
    if fleet_enabled(cfg):
        self_id = machine_id(cfg)
        owner = active_default_owner(cfg, obs.heartbeats, self_id, bool(obs.pause))
        if owner != self_id:
            log.debug("backlog audit deferred to active default owner `%s` (this host: `%s`)", owner, self_id)
            return
    if run_held(state, str(cfg["models"].get("default") or ""), "backlog audit"):
        return
    epoch = max((p.number for p in obs.merged), default=0)  # merged-PR high-water mark
    if b.get("audit_epoch") == epoch:
        notify_human(cfg, state, f"backlog:empty-audit:{epoch}", "backlog audit produced nothing",
                     "The previous backlog audit ended without filing issues or declaring the core "
                     "document achieved, and nothing has merged since. File issues yourself or run "
                     "`dispatch.py onboard` for a revision interview.", "issue", None)
        return
    name = f"{AUDIT_WT_PREFIX}-{epoch}"
    res = act(f"pipeline drained -> create audit worktree {name}",
              lambda: orca_create_worktree(name, base, None))
    if DRY_RUN:
        b["audit_epoch"] = epoch
        return
    path = worktree_path(name, res)
    if not path:
        log.warning("backlog audit: no worktree path; will retry next tick")
        return
    brief = write_brief(name, audit_brief(base, g["achieved_marker"], mode))
    model = model_for(set(), cfg)
    pid = act(f"spawn headless Planner backlog audit (epoch {epoch}, autonomy {mode}, "
              f"model {model or 'CLI default'})",
              lambda: spawn_headless(path, brief, name, cfg, model))
    if pid:
        b["audit"] = {"pid": pid, "started": now_ms(), "epoch": epoch, "name": name}
        b["audit_epoch"] = epoch
        b.pop("audit_done_seen", None)
        state.save()


# --------------------------------------------------------------------------- tick & commands


def tick(cfg: dict[str, Any], state: State) -> None:
    global _pause_logged
    reap()
    obs = observe(cfg)
    if obs is None:
        log.warning("tick skipped: GitHub's issues or PRs could not be listed; nothing is "
                    "dispatched, reaped or closed on an incomplete snapshot")
        return
    log.debug("observed: %s issues, %s open PRs, %s merged PRs, %s worktrees; gate: %s",
              len(obs.issues), len(obs.prs), len(obs.merged), len(obs.worktrees), obs.gate_reason)
    pause_key = str(obs.pause.since) if obs.pause else None
    if pause_key != _pause_logged:
        if obs.pause:
            log.info("%s: no dispatch, no audits; fixes and merges still reconcile", obs.pause.describe())
        else:
            log.info("resumed: dispatching again")
        _pause_logged = pause_key
    reconcile_merged(obs, cfg, state)
    try:
        collect_run_usage(state)
        collect_ci_usage(state)
    except Exception as exc:  # noqa: BLE001 -- measuring must never stop the reconcile
        log.warning("usage collection failed: %s", exc)
    reconcile_interviews(obs, cfg)
    reconcile_prs(obs, cfg, state)
    reconcile_issues(obs, cfg, state)
    reconcile_backlog(obs, cfg, state)


def cmd_run(cfg: dict[str, Any], state: State, interval: int) -> int:
    if not acquire_lock():
        log.error("another dispatcher holds %s; refusing to start", LOCK_FILE)
        return 2
    log.info("dispatcher running (interval %ss, dry-run=%s)", interval, DRY_RUN)
    tick_started = {"at": 0.0}
    threading.Thread(target=tick_watchdog, args=(tick_started, cfg), name="tick-watchdog", daemon=True).start()
    try:
        while not _stop:
            started = time.time()
            tick_started["at"] = started
            try:
                cfg = load_config()  # re-read every tick (v0.2.3): the autonomy dial and
                                     # dispatcher knobs take effect without a restart
                tick(cfg, state)
            except Exception:  # noqa: BLE001 -- the loop must never die
                log.exception("tick failed")
            tick_started["at"] = 0.0
            remaining = max(1.0, interval - (time.time() - started))
            while remaining > 0 and not _stop:
                time.sleep(min(1.0, remaining))
                remaining -= 1
    finally:
        release_lock()
    log.info("dispatcher stopped")
    return 0


def tick_overrun(started_at: float, deadline_minutes: float, now: Optional[float] = None) -> bool:
    """True when a tick that started at `started_at` (0 = no tick running) has run longer
    than the deadline (v0.2.13)."""
    if not started_at:
        return False
    return ((now if now is not None else time.time()) - started_at) > deadline_minutes * 60


def tick_watchdog(tick_started: dict[str, float], cfg: dict[str, Any]) -> None:
    """Exit the process when a tick overruns, so the scheduled task restarts it (v0.2.13)."""
    while not _stop:
        time.sleep(15)
        try:
            deadline = float((load_config().get("dispatcher") or {}).get("tick_deadline_minutes") or TICK_DEADLINE_MINUTES)
        except Exception:  # noqa: BLE001 -- a broken config must not stop the watchdog
            deadline = TICK_DEADLINE_MINUTES
        at = tick_started.get("at", 0.0)
        if tick_overrun(at, deadline):
            log.critical("tick started %.0f min ago and has not finished; exiting so the scheduled task "
                         "restarts the dispatcher (v0.2.13)", (time.time() - at) / 60)
            release_lock()
            logging.shutdown()
            os._exit(3)


def cmd_once(cfg: dict[str, Any], state: State) -> int:
    if not acquire_lock():
        log.error("another dispatcher is running; skipping this tick")
        return 2
    try:
        tick(cfg, state)
    finally:
        release_lock()
    return 0


def cmd_pause(reason: str) -> int:
    already = read_pause()
    if DRY_RUN:
        print(f"[dry-run] would pause this project ({PAUSE_FILE.name})")
        return 0
    pause = write_pause(reason)
    log.info("paused by hand: %s", pause.reason or "(no reason given)")
    if already:
        print(f"already paused for {minutes_since(already.since):.0f}m; reason and clock reset")
    print(pause.describe())
    print("  stopped:  dispatching ready issues, spawning backlog audits")
    print("  running:  fix runs, merge bookkeeping, issue closing, worktree cleanup, pages")
    print("  headless runs already started keep going; their PRs still land in CI.")
    print("  resume with: dispatch.py resume")
    return 0


def cmd_resume() -> int:
    if DRY_RUN:
        print(f"[dry-run] would resume this project ({PAUSE_FILE.name})")
        return 0
    was = clear_pause()
    if not was:
        print("not paused -- nothing to do")
        return 0
    log.info("resumed by hand after %.0f min", minutes_since(was.since))
    print(f"resumed after {minutes_since(was.since):.0f}m -- issues dispatch again on the next tick")
    return 0


def cmd_status(cfg: dict[str, Any], state: State) -> int:
    obs = observe(cfg)
    if obs is None:
        print("GitHub's issues or PRs could not be listed; see the warning above. Try again.")
        return 1
    mode = autonomy_of(cfg) or "(unset -> propose)"
    self_id = machine_id(cfg)
    print(f"autonomy: {mode} | machine_id: {self_id}")
    if fleet_enabled(cfg):
        owner = active_default_owner(cfg, obs.heartbeats, self_id, bool(obs.pause))
        peers = []
        for mid in fleet_priority(cfg):
            hb = obs.heartbeats.get(mid)
            if hb and hb.get("online"):
                st_str = "PAUSED" if hb.get("paused") else "ONLINE"
                peers.append(f"{mid}={st_str}({hb.get('age_s', 0)}s)")
            else:
                peers.append(f"{mid}=OFFLINE")
        print(f"fleet: priority={fleet_priority(cfg)} | active_default={owner or '(none)'} | "
              f"slots={max_active_issues_for(cfg)} issues / {max_active_reviews_for(cfg)} reviews | {' '.join(peers)}")
    m = cfg["models"]
    by_label = m.get("by_label") or {}
    by_label_str = (" | labels: " + ", ".join(f"`{k}`->{v}" for k, v in by_label.items())
                    if isinstance(by_label, dict) and by_label else "")
    print(f"harness: {_default_harness(cfg)} | review_mode: {cfg['dispatcher'].get('review_mode', 'local')} | "
          f"models: default {m.get('default') or 'CLI default'} | "
          f"`{complex_label(cfg)}` -> {m.get('complex') or 'CLI default'} | "
          f"verifier {m.get('verifier') or m.get('default') or 'CLI default'} | "
          f"reviewer {m.get('reviewer') or m.get('default') or 'CLI default'}{by_label_str} | "
          f"interview {m.get('interview') or '(unset -> asked at onboard)'}")
    if obs.pause:
        print(obs.pause.describe())
        print("  nothing new starts; fixes and merges still land.  resume with: dispatch.py resume")
    hold = limit_hold(state)
    if hold:
        print(hold)
        print("  lifts by itself; to lift early delete the `limit` key in state.json")
    for key in sorted(state.model_holds or {}):
        mh = model_hold(state, "" if key == "(CLI default)" else key)
        if mh:
            print(mh)
            print(f"  runs on other models continue; to lift early delete `model_holds.{key}` in state.json")
    print(f"gate: {'OPEN' if obs.gate_open else 'CLOSED'} -- {obs.gate_reason}")
    pr_by_issue = {pr.issue_number: pr for pr in obs.prs if pr.issue_number}
    print("\nISSUES")
    for issue in sorted(obs.issues.values(), key=lambda i: i.number):
        if issue.state != "OPEN":
            continue
        s = state.issues.get(str(issue.number), {})
        flags = []
        if LABEL_PROPOSED in issue.labels: flags.append("proposed")
        if LABEL_READY in issue.labels: flags.append("ready")
        if LABEL_NEEDS_HUMAN in issue.labels: flags.append("NEEDS-HUMAN")
        if LABEL_ESCALATED in issue.labels: flags.append("ESCALATED")
        mlab, _ = label_model_spec(issue.labels, cfg)
        if mlab:
            flags.append(mlab)
        deps = issue.depends_on
        unmet = [n for n in deps if n not in obs.issues or obs.issues[n].state != "CLOSED"]
        r = s.get("run")
        if issue.number in pr_by_issue:
            where = "in PR #%s" % pr_by_issue[issue.number].number
        elif r and run_alive(int(r.get("pid", 0))):
            where = f"RUNNING pid={r['pid']} {minutes_since(int(r.get('started', 0))):.0f}m"
        else:
            where = "queued"
        print(f"  #{issue.number:<4} {where:<28} cycle={s.get('cycle', 0)} "
              f"{'waits on ' + str(unmet) if unmet else ''} {' '.join(flags)}  {issue.title[:50]}")
    rmode = str(cfg["dispatcher"].get("review_mode") or "local").strip().lower()
    print("\nPULL REQUESTS (base %s; %s)" % (
        cfg["branches"]["base"],
        "deterministic CI + local subscription Verifier/Reviewer" if rmode == "local" else "verified and reviewed by CI",
    ))
    for pr in sorted(obs.prs, key=lambda p: p.number):
        s = state.prs.get(str(pr.number), {})
        vrun = s.get("verify")
        rrun = s.get("review")
        if pr.is_cross_repo:
            stage = "fork PR (ignored)"
        elif LABEL_NEEDS_HUMAN in pr.labels:
            stage = "NEEDS-HUMAN"
        elif vrun and run_alive(int(vrun.get("pid", 0))):
            stage = f"verifying pid={vrun['pid']}"
        elif rrun and run_alive(int(rrun.get("pid", 0))):
            stage = f"{'advisory ' if rrun.get('advisory') else ''}reviewing pid={rrun['pid']}"
        elif LABEL_WAITING in pr.labels:
            stage = "waiting (auto-wake)"
        elif LABEL_BLOCKED in pr.labels:
            fix = s.get("fix")
            stage = "blocked (fix run live)" if fix and run_alive(int(fix.get("pid", 0))) else "blocked"
        elif pr.conflicting:
            stage = "CONFLICTING -> blocked"   # labelled on the next tick; no CI can run
        else:
            ci = ci_run_for(pr)
            if rmode == "local":
                if ci and ci["status"] == "completed" and ci["conclusion"] == "success":
                    stage = "tested -> local review" if LABEL_TESTED in pr.labels else "CI green -> local verify"
                elif ci and ci["status"] == "completed" and ci["conclusion"] in ("failure", "timed_out", "action_required", "cancelled"):
                    stage = "CI failed -> blocked"
                else:
                    stage = "in CI (checks)"
            else:
                if ci and ci["status"] == "completed":
                    stage = "CI done, NO VERDICT -> re-run"   # v0.2.7: the next tick re-runs the job
                elif LABEL_TESTED in pr.labels:
                    stage = "tested -> review"
                else:
                    stage = "in CI"
        print(f"  #{pr.number:<4} {stage:<24} {pr.head:<32} {pr.title[:45]}")
    print("\nWORKTREES")
    for wt in obs.worktrees:
        tag = "" if wt_owned(wt) else "  (unmanaged -- ignored by the dispatcher)"
        print(f"  {wt.name:<24} {wt.branch:<40} {wt.path}{tag}")
    print()
    print(usage_summary(state))
    return 0


def cmd_doctor(cfg: dict[str, Any], fix: bool) -> int:
    problems = 0

    def ok(msg: str) -> None:
        print(f"  OK   {msg}")

    def bad(msg: str) -> None:
        nonlocal problems
        problems += 1
        print(f"  FAIL {msg}")

    print("python / yaml");  ok(f"python {sys.version.split()[0]}, pyyaml {yaml.__version__}")
    print("agent CLIs")
    m_cfg = cfg["models"]
    slots_to_check = [
        resolve_slot(m_cfg.get("default"), cfg),
        resolve_slot(m_cfg.get("complex"), cfg),
    ]
    for rk in ("verifier", "reviewer"):
        if m_cfg.get(rk):
            slots_to_check.append(resolve_slot(m_cfg.get(rk), cfg))
    if m_cfg.get("interview"):
        slots_to_check.append(resolve_slot(m_cfg.get("interview"), cfg))
    for _lbl, _spec in ((m_cfg.get("by_label") or {}).items()
                        if isinstance(m_cfg.get("by_label"), dict) else ()):
        slots_to_check.append(resolve_slot(_spec, cfg))
    checked_harnesses: set[tuple[str, str]] = set()
    used_harnesses: set[str] = {_default_harness(cfg)}
    for sl in slots_to_check:
        used_harnesses.add(sl.harness)
        pair = (sl.harness, sl.cmd)
        if pair in checked_harnesses:
            continue
        checked_harnesses.add(pair)
        ver_args = list(HARNESS_PRESETS.get(sl.harness, HARNESS_PRESETS["custom"])["version_args"])
        okk, out, err = run([sl.cmd, *ver_args], timeout=60)
        if okk:
            ok(f"[{sl.harness}] {sl.cmd} -> {out.strip().splitlines()[0][:60] if out.strip() else 'ok'}")
        else:
            bad(f"[{sl.harness}] cannot run `{sl.cmd} {' '.join(ver_args)}`: set dispatcher.agent_cmd "
                f"(or dispatcher.harness_cmds.{sl.harness}) to an ABSOLUTE path")
    print("gh")
    okk, out, err = run(["gh", "auth", "status"])
    ok("gh authenticated") if okk else bad("gh not authenticated: " + err.strip()[:200])
    repo = gh_json(["repo", "view", "--json", "nameWithOwner,defaultBranchRef"])
    if repo:
        ok(f"repo {repo['nameWithOwner']} (default branch {repo['defaultBranchRef']['name']})")
    else:
        bad("gh cannot resolve this repository (run inside the clone, with a GitHub remote)")
    base = cfg["branches"]["base"]
    okk, _, _ = run(["git", "-C", str(REPO_ROOT), "ls-remote", "--exit-code", "--heads", "origin", base])
    ok(f"branch {base} exists on origin") if okk else bad(f"branch {base} missing on origin: git push -u origin {base}")
    print("labels")
    have = {l["name"] for l in gh_json(["label", "list", "--limit", "200", "--json", "name"]) or []}
    required = required_labels_for(cfg)
    for name, (desc, color) in required.items():
        if name in have:
            continue
        if fix:
            okk, _, err = run(["gh", "label", "create", name, "--description", desc, "--color", color])
            ok(f"created label {name}") if okk else bad(f"could not create label {name}: {err.strip()[:120]}")
        else:
            bad(f"label missing: {name}  (run: doctor --fix)")
    if all(n in have for n in required):
        ok("all workflow labels present")
    print("orca")
    st = orca_json(["status"])
    if st and (st.get("runtime") or {}).get("reachable"):
        ok("orca runtime reachable")
    else:
        bad("orca runtime not reachable: open Orca (or `orca open`)")
    rep = orca_json(["repo", "show", "--repo", f"path:{REPO_ROOT}"])
    if rep:
        ref = (rep.get("repo") or {}).get("worktreeBaseRef")
        ok(f"repo registered in Orca (base ref {ref})") if ref == base else \
            bad(f"Orca base ref is {ref!r}; run: orca repo set-base-ref --repo path:{REPO_ROOT} --ref {base}")
    else:
        bad(f"repo not registered in Orca: orca repo add --path {REPO_ROOT}")
    print("roles (in-repo, .orca/roles)")
    for r in ROLE_FILES:
        p = ROLES_DIR / f"{r}.md"
        ok(p.as_posix()) if p.exists() else bad(f"missing {p.as_posix()} -- seed from section 7 of agent-workflow-setup.md")
    print("skills (in-repo, .agents/skills & .claude/skills -- must be COMMITTED)")
    dirs_to_check: list[tuple[str, Path, bool]] = [
        (".claude/skills", SKILLS_DIR, "claude" in used_harnesses),
        (".agents/skills", AGENTS_SKILLS_DIR, bool(used_harnesses - {"claude"})),
    ]
    for label_dir, sdir, needed in dirs_to_check:
        if not needed and not sdir.exists():
            continue
        if sdir.exists() and any(sdir.iterdir()):
            ok(f"{sum(1 for _ in sdir.iterdir())} entries in {sdir.as_posix()}")
            okk, out, _ = run(["git", "-C", str(REPO_ROOT), "ls-files", str(sdir)])
            if okk and out.strip():
                ok(f"{label_dir} tracked by git")
            else:
                bad(f"{label_dir} exists but is NOT committed: git add {label_dir}")
        else:
            bad(f"no skills at {sdir.as_posix()} -- run: bash .orca/setup_skills.sh, then commit")
    print("pipeline")
    ok(PIPELINE_FILE.as_posix()) if PIPELINE_FILE.exists() else \
        bad(f"missing {PIPELINE_FILE.as_posix()} -- seed from section 8 (and do OWNER STEPS 1-2)")
    print("autonomy")
    mode = autonomy_of(cfg)
    ok(f"autonomy: {mode}") if mode else \
        ok("autonomy unset -- `dispatch.py onboard` will ask the owner (defaults to propose meanwhile)")
    print("promotion (the dial, enforced -- v0.2.4)")
    promoters = (cfg.get("promotion", {}) or {}).get("trusted_promoters") or []
    if (mode or "propose") == "auto":
        ok("autonomy auto -- promoter enforcement not applicable")
    elif promoters:
        ok(f"trusted promoters: {', '.join(promoters)} (a `ready` applied by anyone else is demoted)")
    else:
        ok("trusted_promoters EMPTY -- the dial is enforced by prompt only; set the owner's "
           "GitHub login in promotion.trusted_promoters to enforce it mechanically")
    print("models (the model policy -- v0.2.5 -> v0.4.1)")
    if fleet_enabled(cfg):
        ok(f"fleet: this host `{machine_id(cfg)}` | priority {fleet_priority(cfg)} "
           f"(default work -> `{fleet_priority(cfg)[0]}`, automatic failover when offline/paused)")
    else:
        ok(f"fleet: single-machine mode (this host `{machine_id(cfg)}`; set `machines.priority` for multi-machine failover)")
    m = cfg["models"]
    ok(f"review_mode: {cfg['dispatcher'].get('review_mode', 'local')} "
       f"({'deterministic CI + local subscription Verifier/Reviewer' if cfg['dispatcher'].get('review_mode', 'local') == 'local' else 'cloud CI agents'})")
    for key, what in (("default", "every headless run with no model label"),
                      ("complex", f"runs of issues labelled `{complex_label(cfg)}`"),
                      ("verifier", "local subscription Verifier runs"),
                      ("reviewer", "local subscription Reviewer runs (final merge gate)")):
        val = m.get(key)
        ok(f"{key}: {val} -- {what}") if val else \
            ok(f"{key}: EMPTY -- {what} use the CLI's default model")
    for name, level in sorted((m.get("effort") or {}).items()):
        ok(f"effort: {name} runs at `{level}` (--effort on every launch)")
    by_label = m.get("by_label") or {}
    if isinstance(by_label, dict) and by_label:
        for lbl, spec in by_label.items():
            sl = resolve_slot(spec, cfg)
            ok(f"by_label `{lbl}` -> {sl.label}")
    if m.get("interview"):
        ok(f"interview: {resolve_slot(m['interview'], cfg).label} -- the interactive Planner sessions")
    else:
        ok("interview unset -- `dispatch.py onboard` will ask the owner (chosen WITH the setup agent)")
    print("gate")
    g_ok, g_why, g_achieved = core_document_gate(cfg)
    if g_achieved:
        ok(g_why)
    else:
        (ok if g_ok else bad)(g_why)
    paused = read_pause()
    if paused:
        print("pause")
        ok(paused.describe() + "  (deliberate -- lift it with: dispatch.py resume)")
    print("state")
    try:
        HERE.mkdir(parents=True, exist_ok=True); (HERE / ".write-test").write_text("x"); (HERE / ".write-test").unlink()
        ok(f"{HERE.as_posix()} writable")
    except OSError as exc:
        bad(f"{HERE} not writable: {exc}")
    print(f"\n{problems} problem(s)")
    return 1 if problems else 0


AUTONOMY_QUESTION = """
How autonomous should this project be? (You can change this at any time by editing the
`autonomy:` line in .orca/dispatch.yml -- it is a project setting, not a GitHub setting.)

  1) manual  - YOU write the GitHub issues. The AI Planner only files suggestions
               (labelled `proposed`) when you explicitly start an interview, and never
               invents work on its own.
  2) propose - When all work is done, the AI Planner compares the result against the
               core document and files SUGGESTED issues (labelled `proposed`). Nothing
               runs until you promote a suggestion by giving it the `ready` label.
  3) auto    - The AI Planner files issues marked `ready` itself; the loop runs until
               the core document is achieved. You are only contacted for questions,
               escalations, and completion.
"""


def ensure_autonomy(cfg: dict[str, Any]) -> str:
    mode = autonomy_of(cfg)
    if mode:
        return mode
    if sys.stdin is not None and sys.stdin.isatty():
        print(AUTONOMY_QUESTION)
        choices = {"1": "manual", "2": "propose", "3": "auto",
                   "manual": "manual", "propose": "propose", "auto": "auto"}
        while True:
            answer = input("Choose 1, 2 or 3 [2]: ").strip().lower() or "2"
            if answer in choices:
                mode = choices[answer]
                break
            print("Please answer 1, 2 or 3.")
        if not DRY_RUN:
            write_autonomy(mode)
            print(f"written to {CONFIG_FILE.as_posix()}: autonomy: {mode}")
        cfg["autonomy"] = mode
        return mode
    print("autonomy not set and no terminal to ask in; using 'propose' for this session. "
          "Set the `autonomy:` line in .orca/dispatch.yml to make it permanent.")
    cfg["autonomy"] = "propose"
    return "propose"


INTERVIEW_MODEL_QUESTION = """
Which Claude model should the interview session run on? (`models.interview` in
.orca/dispatch.yml; change it any time. The headless workers are NOT affected by this --
they follow `models.default` / `models.complex`.)

  1) opus   - the newest Opus. The regular choice: strong, and the cheapest way to spend
              an hour talking.
  2) fable  - the newest Fable, the most capable model. For interviews where the plan
              itself is the hard part; it draws down the subscription's limit fastest.
  3) sonnet - the newest Sonnet. Fast and frugal; fine for a short revision round.
  4) (empty) - no --model flag: whatever the Claude app currently defaults to.
"""


def ensure_interview_model(cfg: dict[str, Any]) -> str:
    """The interview model is CHOSEN BY THE OWNER, with the setup agent, before the first
    onboarding (v0.2.5). Set -> use it. Unset with a terminal -> ask and persist. Unset
    without a terminal (a setup agent running this from a tool) -> fall back to
    `models.default` for this session and say so: the agent should have asked first."""
    m = cfg["models"]
    if "interview" in m:
        return str(m.get("interview") or "")
    if sys.stdin is not None and sys.stdin.isatty():
        print(INTERVIEW_MODEL_QUESTION)
        choices = {"1": "opus", "2": "fable", "3": "sonnet", "4": "",
                   "opus": "opus", "fable": "fable", "sonnet": "sonnet", "": ""}
        while True:
            answer = input("Choose 1-4, or type a full model id [1]: ").strip()
            if answer == "":
                model = "opus"
                break
            if answer.lower() in choices:
                model = choices[answer.lower()]
                break
            if re.fullmatch(r"[A-Za-z0-9._:-]+", answer):
                model = answer   # a full id or <harness>:<model> spec: taken verbatim
                break
            print("Please answer 1-4 or a model id.")
        if not DRY_RUN:
            write_interview_model(model)
            print(f"written to {CONFIG_FILE.as_posix()}: models.interview: {model or '(empty)'}")
        m["interview"] = model
        return model
    fallback = str(m.get("default") or "")
    print(f"models.interview not set and no terminal to ask in; using models.default "
          f"({fallback or 'CLI default'}) for this session. The owner chooses this value: "
          f"ask them and set `interview:` under `models:` in .orca/dispatch.yml.")
    m["interview"] = fallback
    return fallback


def cmd_onboard(cfg: dict[str, Any]) -> int:
    mode = ensure_autonomy(cfg)
    interview_model = ensure_interview_model(cfg)
    base = cfg["branches"]["base"]
    g = cfg["gates"]["core_document"]
    run(["git", "-C", str(REPO_ROOT), "fetch", "-q", "origin", base], timeout=60)
    ok, doc, _ = run(["git", "-C", str(REPO_ROOT), "show", f"origin/{base}:{g['path']}"])
    populated = ok and g["empty_marker"] not in doc
    if populated:
        name = "revision-" + datetime.now().strftime("%Y%m%d-%H%M")
        brief = write_brief(name, revision_brief(base, g["achieved_marker"], mode))
        what = "revision"
    else:
        name = "onboarding"
        brief = write_brief("onboarding", onboarding_brief(base, mode))
        what = "onboarding"
    agent = cfg["dispatcher"]["interactive_agent"]
    if not interview_model:
        # No model chosen: Orca's own agent launch, on the Claude app's default model.
        res = act(f"create {what} worktree with the Planner (interactive, {agent}, CLI default model)",
                  lambda: orca_create_worktree(name, base, None, agent=agent,
                                               prompt=one_liner(brief), activate=True))
        if DRY_RUN:
            return 0
        if not res:
            print("failed: is Orca open and the repo registered? run: dispatch.py doctor")
            return 1
        print(f"{what} worktree created; switch to Orca and talk to the Planner.")
        return 0
    # A chosen model: Orca's `--agent` launch takes no flags, so create the worktree bare
    # and start the agent ourselves in a terminal there (`orca terminal create --command`,
    # the route Orca documents for "a fresh agent in an existing worktree"). The command
    # runs in the user's shell, where the bare `claude` shim resolves.
    res = act(f"create {what} worktree (interactive Planner on model {interview_model})",
              lambda: orca_create_worktree(name, base, None, activate=True))
    if DRY_RUN:
        return 0
    if not res:
        print("failed: is Orca open and the repo registered? run: dispatch.py doctor")
        return 1
    interview_slot = resolve_slot(interview_model, cfg)
    command = build_interactive_cmd(brief, cfg, interview_slot)
    path = worktree_path(name, res)
    if not path:
        print(f"worktree {name} created but its path is unknown; start the Planner by hand there:\n"
              f"  {command}")
        return 1
    term = orca_json(["terminal", "create", "--worktree", f"path:{path}",
                      "--title", f"Planner ({what})", "--command", command, "--focus"])
    if not term:
        print(f"worktree {name} created but the terminal did not start; run this inside it:\n  {command}")
        return 1
    print(f"{what} worktree created; the Planner is starting on `{interview_model}` -- "
          f"switch to Orca and talk to it.")
    return 0


def cmd_finish_interview() -> int:
    """Mark THIS worktree's interview as concluded. The Planner runs it from inside the
    interview worktree, only on the human's explicit go-ahead; the dispatcher observes
    the marker on a following tick, archives the worktree, and the loop (backlog audits
    included) resumes."""
    if DRY_RUN:
        print(f"[dry-run] would write {(HERE / INTERVIEW_DONE_FILE).as_posix()}")
        return 0
    HERE.mkdir(parents=True, exist_ok=True)
    (HERE / INTERVIEW_DONE_FILE).write_text(
        json.dumps({"finished": now_ms()}, indent=2), encoding="utf-8")
    print("interview marked finished -- the dispatcher will archive this worktree on its "
          "next tick and the pipeline takes over (backlog audits included).")
    return 0


def setup_logging(verbose: bool) -> None:
    log.setLevel(logging.DEBUG if verbose else logging.INFO)
    fmt = logging.Formatter("%(asctime)s %(levelname)s %(message)s")
    HERE.mkdir(parents=True, exist_ok=True)
    fh = RotatingFileHandler(LOG_FILE, maxBytes=2_000_000, backupCount=3, encoding="utf-8")
    fh.setFormatter(fmt)
    log.addHandler(fh)
    if sys.stderr is not None:  # pythonw has no console
        sh = logging.StreamHandler(sys.stderr)
        sh.setFormatter(fmt)
        log.addHandler(sh)


def main(argv: Optional[list[str]] = None) -> int:
    global DRY_RUN
    p = argparse.ArgumentParser(description="ORCA ADE dispatcher v3 (reconciler, headless workers).")
    p.add_argument("command", nargs="?", default="run",
                   choices=["run", "once", "status", "doctor", "onboard", "finish-interview",
                            "pause", "resume"])
    p.add_argument("--once", action="store_true", help="alias for the `once` command")
    p.add_argument("--interval", type=int, default=None)
    p.add_argument("--dry-run", action="store_true")
    p.add_argument("--fix", action="store_true", help="doctor: create missing labels")
    p.add_argument("-m", "--reason", default="", help="pause: why, shown in status and the log")
    p.add_argument("--verbose", "-v", action="store_true")
    a = p.parse_args(argv)
    DRY_RUN = a.dry_run
    setup_logging(a.verbose)
    signal.signal(signal.SIGINT, _on_signal)
    if hasattr(signal, "SIGTERM"):
        signal.signal(signal.SIGTERM, _on_signal)
    cfg = load_config()
    cmd = "once" if a.once else a.command
    if cmd == "doctor":
        return cmd_doctor(cfg, a.fix)
    if cmd == "onboard":
        return cmd_onboard(cfg)
    if cmd == "finish-interview":
        return cmd_finish_interview()
    if cmd == "pause":
        return cmd_pause(a.reason)
    if cmd == "resume":
        return cmd_resume()
    state = State.load()
    if cmd == "status":
        return cmd_status(cfg, state)
    if cmd == "once":
        return cmd_once(cfg, state)
    return cmd_run(cfg, state, a.interval or int(cfg["dispatcher"]["poll_interval_seconds"]))


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        sys.exit(0)
```

### `.orca/dispatcher/install-task.ps1` (Windows)

```powershell
<#
.SYNOPSIS
  Install (or remove) the dispatcher as a Windows scheduled task for the current user.

.DESCRIPTION
  Registers "OrcaDispatcher-<repo folder>" to start `pythonw dispatch.py run` at logon,
  restart it if it dies, and never time it out. The dispatcher is then independent of any
  terminal or chat session. Logs go to .orca\dispatcher\dispatcher.log.

  NOTE (v0.3.0): the dispatcher spawns headless agent CLIs itself (`agy`, `claude`, etc.).
  Scheduled tasks often run with a minimal PATH; if `dispatch.py doctor` passes in your
  terminal but headless runs fail from the task, set `dispatcher.agent_cmd` and
  `dispatcher.harness_cmds.<harness>` in .orca/dispatch.yml to ABSOLUTE paths.

  Run from anywhere:   powershell -ExecutionPolicy Bypass -File .orca\dispatcher\install-task.ps1 -MachineId workstation
  Remove:              ... install-task.ps1 -Uninstall
  Show:                ... install-task.ps1 -Status
#>
[CmdletBinding()]
param(
  [switch]$Uninstall,
  [switch]$Status,
  [string]$MachineId = "workstation"
)

$ErrorActionPreference = 'Stop'
$here     = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = (Resolve-Path (Join-Path $here '..\..')).Path
$repoName = Split-Path -Leaf $repoRoot
$taskName = "OrcaDispatcher-$repoName"
$script   = Join-Path $here 'dispatch.py'

if ($Status) {
  $t = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
  if (-not $t) { Write-Host "not installed: $taskName"; exit 0 }
  $i = Get-ScheduledTaskInfo -TaskName $taskName
  Write-Host ("{0}: state={1} lastRun={2} lastResult={3}" -f $taskName, $t.State, $i.LastRunTime, $i.LastTaskResult)
  exit 0
}

if ($Uninstall) {
  $t = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
  if ($t) {
    Stop-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
    Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
    Write-Host "removed $taskName"
  } else { Write-Host "not installed: $taskName" }
  exit 0
}

# pythonw: no console window every minute, no stdout; the script logs to a file.
$pythonw = $null
$cmd = Get-Command pythonw.exe -ErrorAction SilentlyContinue
if ($cmd) { $pythonw = $cmd.Source }
if (-not $pythonw) {
  $py = (Get-Command python.exe -ErrorAction SilentlyContinue)
  if ($py) { $candidate = Join-Path (Split-Path -Parent $py.Source) 'pythonw.exe'; if (Test-Path $candidate) { $pythonw = $candidate } }
}
if (-not $pythonw) { throw "pythonw.exe not found on PATH. Install Python 3.9+ for this user." }

[Environment]::SetEnvironmentVariable("ORCA_MACHINE_ID", $MachineId, "User")
$env:ORCA_MACHINE_ID = $MachineId

$action    = New-ScheduledTaskAction -Execute $pythonw -Argument "`"$script`" run" -WorkingDirectory $repoRoot
$trigger   = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$settings  = New-ScheduledTaskSettingsSet -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) `
               -ExecutionTimeLimit ([TimeSpan]::Zero) -StartWhenAvailable -MultipleInstances IgnoreNew `
               -DontStopIfGoingOnBatteries -AllowStartIfOnBatteries
$principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited

$existing = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
if ($existing) { Unregister-ScheduledTask -TaskName $taskName -Confirm:$false }
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal | Out-Null
Start-ScheduledTask -TaskName $taskName
Start-Sleep -Seconds 3
$info = Get-ScheduledTaskInfo -TaskName $taskName
Write-Host "installed and started $taskName (python: $pythonw, ORCA_MACHINE_ID: $MachineId)"
Write-Host "state: $((Get-ScheduledTask -TaskName $taskName).State); log: $here\dispatcher.log"
Write-Host "check:  python .orca\dispatcher\dispatch.py status"
```

### `.orca/dispatcher/install-systemd.sh` (Linux / Hetzner VPS)

```bash
#!/usr/bin/env bash
#
# Install the ORCA ADE dispatcher as a persistent Linux user systemd service (v0.4.1).
# Ideal for a dedicated always-on dev box (e.g. Hetzner Ubuntu VPS running `orca serve`).
#
# Usage:
#   bash .orca/dispatcher/install-systemd.sh [--machine-id drecserver]
#   bash .orca/dispatcher/install-systemd.sh --status
#   bash .orca/dispatcher/install-systemd.sh --uninstall
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
PROJECT_NAME="$(basename "$REPO_ROOT" | tr -cs 'A-Za-z0-9._-' '-' | sed 's/-$//')"
UNIT_NAME="orca-dispatcher-${PROJECT_NAME}.service"
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
UNIT_PATH="$UNIT_DIR/$UNIT_NAME"
PYTHON_BIN="${PYTHON_BIN:-$(command -v python3)}"
MACHINE_ID="${ORCA_MACHINE_ID:-$(hostname | tr '[:upper:]' '[:lower:]')}"
ACTION="install"

while [ $# -gt 0 ]; do
  case "$1" in
    --status) ACTION="status"; shift ;;
    --uninstall) ACTION="uninstall"; shift ;;
    --machine-id) MACHINE_ID="$2"; shift 2 ;;
    install) ACTION="install"; shift ;;
    *) echo "Usage: $0 [install [--machine-id <id>] | --status | --uninstall]" >&2; exit 2 ;;
  esac
done

case "$ACTION" in
  status)
    systemctl --user status "$UNIT_NAME" --no-pager || true
    echo "--- recent log ---"
    tail -n 25 "$SCRIPT_DIR/dispatcher.log" 2>/dev/null || true
    exit 0
    ;;
  uninstall)
    systemctl --user disable --now "$UNIT_NAME" 2>/dev/null || true
    rm -f "$UNIT_PATH"
    systemctl --user daemon-reload
    echo "Removed $UNIT_NAME"
    exit 0
    ;;
esac

if [ -z "${PYTHON_BIN:-}" ]; then
  echo "python3 not found on PATH" >&2
  exit 1
fi

mkdir -p "$UNIT_DIR"
cat > "$UNIT_PATH" <<EOF
[Unit]
Description=ORCA ADE Dispatcher (${PROJECT_NAME}, machine=${MACHINE_ID})
After=network-online.target

[Service]
Type=simple
KillMode=process
WorkingDirectory=${REPO_ROOT}
Environment=ORCA_MACHINE_ID=${MACHINE_ID}
Environment=PATH=${HOME}/.local/bin:${HOME}/.antigravity/bin:/usr/local/bin:/usr/bin:/bin
ExecStart=${PYTHON_BIN} ${SCRIPT_DIR}/dispatch.py run
Restart=always
RestartSec=15

[Install]
WantedBy=default.target
EOF

systemctl --user daemon-reload
systemctl --user enable --now "$UNIT_NAME"
echo "Installed and started $UNIT_NAME (ORCA_MACHINE_ID=${MACHINE_ID})"
echo "To keep running after SSH logout/reboot, ensure lingering is enabled once:"
echo "  sudo loginctl enable-linger $USER"
echo "Check status with: bash .orca/dispatcher/install-systemd.sh --status"
```

### `.orca/dispatcher/dispatcher-pause.cmd`

```bat
@echo off
rem Soft-pause THIS project: nothing new starts, work in flight lands. Lift with resume.
cd /d "%~dp0..\.."
python .orca\dispatcher\dispatch.py pause -m "paused from desktop button"
echo.
pause
```

### `.orca/dispatcher/dispatcher-resume.cmd`

```bat
@echo off
cd /d "%~dp0..\.."
python .orca\dispatcher\dispatch.py resume
echo.
pause
```

### `.orca/dispatcher/README.md`

```markdown
# The Dispatcher (v4.1 / v0.4.1)

A deterministic reconciler that runs the agent workflow. Not an agent. The full
behavioural contract is the docstring at the top of `dispatch.py`; this file is the
operations crib sheet.

**Four core ideas:**
1. It never trusts an agent to report back -- every tick it observes GitHub, the OS process
   table, and Orca, computes what should be true, and does the difference idempotently.
2. GitHub is the memory; every worker run (Implementer, Planner, Architect, Verifier,
   Reviewer) is a disposable headless subprocess (`agy -p`, `claude -p`, `gemini -p`, or
   `codex exec`) that starts, does one job, and exits. Nothing waits.
3. **Subscription-only AI + Deterministic CI (v0.4.0):** GitHub Actions runs zero-AI
   deterministic checks (typecheck, custom lint naming the fix, formal models, unit/store
   tests, build, Playwright E2E) at $0 API cost. Once green on a same-repo PR (fork PRs
   are ignored for host safety), the dispatcher runs ephemeral Verifier and Reviewer
   processes in detached checkouts under your signed-in subscription (`agy login`).
4. **Multi-Machine Priority Failover (v0.4.1):** Multiple machines (e.g. `workstation` +
   always-on Hetzner `drecserver`) can run concurrently without pausing each other. Each
   host sets `ORCA_MACHINE_ID` and pushes a hidden heartbeat commit to
   `refs/orca/heartbeats/<id>`. Unassigned work defaults to the highest-priority online,
   unpaused host (`workstation`) and fails over automatically to `drecserver` when
   `workstation` is off, asleep, or paused. Explicit `host:<id>` labels always route to
   that machine; `claimed:<id>` keeps active runs sticky with lease-expiry recovery.

## Files

| File | What |
| --- | --- |
| `dispatch.py` | the reconciler: `run` / `once` / `status` / `doctor` / `onboard` / `finish-interview` / `pause` / `resume` |
| `install-task.ps1` | installs it as a Windows scheduled task (at logon, auto-restart) |
| `install-systemd.sh` | installs it as a persistent Linux user systemd service (e.g. Hetzner VPS) |
| `state.json` | de-dup memory only (cycles, pages, PIDs, limit/model holds, usage). Gitignored. Safe to delete. |
| `prompts/` | brief files headless runs are pointed at. Gitignored. |
| `runs/` | one log per headless run (implement, fix, verify, review, advisory, audit). Gitignored. |
| `review-worktrees/` | ephemeral detached git worktrees for Verifier/Reviewer; deleted immediately on exit. Gitignored. |
| `dispatcher.log` | rotating log. Gitignored. |
| `dispatcher.lock` | one dispatcher per repo on a machine. (Never run two machines simultaneously on one repo.) |
| `paused.json` | soft-pause marker for this project. Gitignored. Present = paused. |
| `interview-done.json` | written by `finish-interview` inside an interview worktree. Gitignored. |
| `dispatcher-pause.cmd` / `-resume.cmd` | Windows double-click brake/resume buttons. |

## Commands

```bash
python .orca/dispatcher/dispatch.py doctor --fix     # check prerequisites; create missing labels
python .orca/dispatcher/dispatch.py onboard          # interactive Planner interview (onboarding / revision)
python .orca/dispatcher/dispatch.py finish-interview # run by Planner on human go-ahead
python .orca/dispatcher/dispatch.py status           # the board: issues, runs, PRs, worktrees, usage
python .orca/dispatcher/dispatch.py once --dry-run   # preview one tick
python .orca/dispatcher/dispatch.py run              # foreground loop (Ctrl+C to stop)
python .orca/dispatcher/dispatch.py pause -m "why"   # soft pause: start nothing new
python .orca/dispatcher/dispatch.py resume           # lift pause
```

Windows scheduled task:
```powershell
powershell -ExecutionPolicy Bypass -File .orca\dispatcher\install-task.ps1
```

Linux systemd service (e.g. dedicated Hetzner dev box):
```bash
bash .orca/dispatcher/install-systemd.sh
sudo loginctl enable-linger "$USER"
```

## Model Policy & Multi-Harness (v0.3.0 -> v0.4.0)

`dispatch.py status` prints the active harness, `review_mode`, and models. This repo
defaults to **Google Antigravity (`agy`)** using OS-agnostic binary discovery (works on
both Windows and Linux without machine-specific paths in `.orca/dispatch.yml`):

- `models.default`: `gemini-4-neon-high` (Implementer / Planner / Architect)
- `models.complex`: `gemini-4-neon-xhigh` (issues carrying `complex`)
- `models.verifier`: `gemini-4-neon-medium` (local subscription Verifier)
- `models.reviewer`: `gemini-4-neon-high` (local subscription Reviewer -- final merge gate)
- `models.by_label`: override per issue via GitHub labels (`model:neon-4`, `model:neon-4-xhigh`,
  `model:helium`, `model:opus-5.5`) attached before `ready`.
- `models.interview`: `gemini-4-neon-high` (interactive Planner interviews)

## Failure Modes & Recovery

- **Deterministic CI fails:** dispatcher immediately labels PR `state:blocked` with the failed run ID so a fresh Implementer fix run repairs it without burning Verifier/Reviewer turns.
- **Verifier blocks PR:** dispatcher runs an **Advisory Reviewer** (no merge command in prompt, posts `Advisory head <sha>`) before dispatching the Implementer fix run so one fix cycle answers both.
- **Fork PR on public repo:** detected via `isCrossRepository`; never checked out or executed on your host/VPS.
- **Subscription 5h/weekly limit or model cap:** automatically refunded, logged, held until reset, and resumed automatically.
- **Stalled tick:** watchdog (`tick_deadline_minutes: 10`) exits cleanly so Task Scheduler / systemd restarts within seconds.
- **Removing `needs-human` or `escalated`:** automatically resets the issue's circuit breaker and resumes on the next tick.
```bash
python .orca/dispatcher/dispatch.py doctor --fix     # check prerequisites; create missing labels
python .orca/dispatcher/dispatch.py onboard          # interactive Planner interview (onboarding / revision)
python .orca/dispatcher/dispatch.py finish-interview # run by Planner on human go-ahead
python .orca/dispatcher/dispatch.py status           # the board: issues, runs, PRs, worktrees, usage
python .orca/dispatcher/dispatch.py once --dry-run   # preview one tick
python .orca/dispatcher/dispatch.py run              # foreground loop (Ctrl+C to stop)
python .orca/dispatcher/dispatch.py pause -m "why"   # soft pause: start nothing new
python .orca/dispatcher/dispatch.py resume           # lift pause
```

Windows scheduled task:
```powershell
powershell -ExecutionPolicy Bypass -File .orca\dispatcher\install-task.ps1 -MachineId workstation
```

Linux systemd service (e.g. dedicated Hetzner dev box):
```bash
bash .orca/dispatcher/install-systemd.sh --machine-id vps
sudo loginctl enable-linger "$USER"
```

## Model Policy & Multi-Harness (v0.3.0 -> v0.4.0)

`dispatch.py status` prints the active harness, `review_mode`, and models. This repo
defaults to **Google Antigravity (`agy`)** using OS-agnostic binary discovery (works on
both Windows and Linux without machine-specific paths in `.orca/dispatch.yml`):

- `models.default`: `gemini-4-neon-high` (Implementer / Planner / Architect)
- `models.complex`: `gemini-4-neon-xhigh` (issues carrying `complex`)
- `models.verifier`: `gemini-4-neon-medium` (local subscription Verifier)
- `models.reviewer`: `gemini-4-neon-high` (local subscription Reviewer -- final merge gate)
- `models.by_label`: override per issue via GitHub labels (`model:neon-4`, `model:neon-4-xhigh`,
  `model:helium`, `model:opus-5.5`) attached before `ready`.
- `models.interview`: `gemini-4-neon-high` (interactive Planner interviews)

## Failure Modes & Recovery

- **Deterministic CI fails:** dispatcher immediately labels PR `state:blocked` with the failed run ID so a fresh Implementer fix run repairs it without burning Verifier/Reviewer turns.
- **Verifier blocks PR:** dispatcher runs an **Advisory Reviewer** (no merge command in prompt, posts `Advisory head <sha>`) before dispatching the Implementer fix run so one fix cycle answers both.
- **Fork PR on public repo:** detected via `isCrossRepository`; never checked out or executed on your host/VPS.
- **Subscription 5h/weekly limit or model cap:** automatically refunded, logged, held until reset, and resumed automatically.
- **Stalled tick:** watchdog (`tick_deadline_minutes: 10`) exits cleanly so Task Scheduler / systemd restarts within seconds.
- **Removing `needs-human` or `escalated`:** automatically resets the issue's circuit breaker and resumes on the next tick.
```

---

### `tests/models/test_dispatcher_failover_model.py` (Formal Verification Model, v0.4.1–v0.4.3)

Exhaustively verifies the priority-failover + two-phase claim protocol against the real
functions in `.orca/dispatcher/dispatch.py` and runs automatically in CI.

```python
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
```

---

## 10. Step 6 -- dedicated Linux / Hetzner VPS (Way 2: `orca serve` + `systemd`)

Use this setup when you want an **independent, always-on dev server** (for example a
dedicated Hetzner Ubuntu 24.04 VPS paired from a Chromebook or phone over Tailscale,
completely separate from a desktop workstation).

**Concurrent multi-machine mode (v0.4.1):** Both your workstation and your VPS can run
simultaneously once `machines.priority` is configured in `.orca/dispatch.yml` and each
host sets a distinct `ORCA_MACHINE_ID` (`install-task.ps1 -MachineId workstation`,
`install-systemd.sh --machine-id vps`). Unassigned work defaults to the highest-priority
online machine and fails over automatically when it goes offline or pauses.

### Recommended sizing
- **4 vCPU / 8 GB RAM / 80 GB NVMe** (e.g. Hetzner CX32 x86_64) comfortably runs `orcad`,
  2–3 concurrent `agy -p` workers, Next.js builds, and Playwright Chromium simultaneously.
- On smaller 2 vCPU / 4 GB boxes, set `max_active_issues: 1`, `max_active_reviews: 1`, add
  a 4 GB swap file, and never co-host with production apps.

### Step-by-step bring-up (Way 2: standalone `orca serve` under `systemd`)

1. **Dedicated non-root user + Tailscale (zero public ports):**
   ```bash
   sudo adduser --disabled-password --gecos "" orca-dev
   sudo loginctl enable-linger orca-dev
   # Ensure Tailscale is up (`tailscale ip -4` -> e.g. 100.x.y.z) and firewall allows Tailscale only.
   ```

2. **Install toolchain as `orca-dev` (Node 22, Python 3 + PyYAML, `gh`, Playwright deps, `agy`):**
   ```bash
   sudo apt-get update && sudo apt-get install -y git python3 python3-yaml gh jq curl
   # Install Node 22 (NodeSource / nvm / tarball)
   curl -fsSL https://antigravity.google/cli/install.sh | bash
   export PATH="$HOME/.local/bin:$PATH"
   agy login --no-browser          # approve Google OAuth URL in any browser; uses your subscription!
   gh auth login                   # authenticate your bot/agent GitHub account
   ```

3. **Run headless Orca (`orca serve`) bound strictly to Tailscale via `systemd`:**
   Create `/etc/systemd/system/orca-serve.service`:
   ```ini
   [Unit]
   Description=Orca Headless Runtime Server (Way 2)
   After=network-online.target tailscaled.service
   Wants=network-online.target tailscaled.service

   [Service]
   Type=simple
   User=orca-dev
   WorkingDirectory=/home/orca-dev
   Environment=ORCA_SERVE_RUNTIME=orcad
   Environment=PATH=/home/orca-dev/.local/bin:/usr/local/bin:/usr/bin:/bin
   ExecStart=/opt/orca/orca serve --bind <TAILSCALE_IP> --port 6768 --pairing-address <TAILSCALE_IP> --refuse-public
   Restart=always
   RestartSec=5

   [Install]
   WantedBy=multi-user.target
   ```
   Enable and read the pairing link/QR:
   ```bash
   sudo systemctl daemon-reload && sudo systemctl enable --now orca-serve
   sudo journalctl -u orca-serve -n 50 --no-pager
   ```
   Pair from your Chromebook (Orca web/desktop/Android) or phone (`orca pair --mobile`).

4. **Clone the repository onto `dev`, register with Orca, and install the dispatcher service:**
   ```bash
   mkdir -p ~/repos && cd ~/repos
   git clone -b dev https://github.com/<owner>/<repo>.git
   cd <repo>
   orca repo add --path "$PWD"
   orca repo set-base-ref --repo "path:$PWD" --ref dev
   python3 .orca/dispatcher/dispatch.py doctor --fix
   bash .orca/dispatcher/install-systemd.sh --machine-id vps
   bash .orca/dispatcher/install-systemd.sh --status
   ```
   Because `.orca/dispatch.yml` uses OS-agnostic `agent_cmd: agy`, zero config edits are
   needed between Windows and Linux.

---

## 11. Step 7 -- branch protection and repository settings

Protect `main` with a GitHub Ruleset (Settings -> Rules -> Rulesets -> New branch ruleset):
- Target branch: default (`main`).
- Enable: **Restrict deletions**, **Block force pushes**, **Require a pull request before
  merging** (human opens `dev -> main` themselves; no agent ever touches `main`).
- Leave `dev` unprotected so the Reviewer can squash-merge PRs into `dev`.

---

## 12. Step 8 -- notifications and the daily digest

One daily e-mail at ~18:05 Amsterdam summarizing merged PRs, opened PRs, commits, and
everything **Waiting on you** (`needs-human`, `escalated`, `proposed`).

### OWNER STEP 2 -- switch off GitHub's per-event e-mails

1. On GitHub, click your profile photo (top right) -> **Settings** -> **Notifications**.
2. Under **Subscriptions**, switch off **Email** for Watching and Participating (keep Web
   and Mobile push if desired).
3. Save.

### OWNER STEP 3 -- SMTP secrets for the daily digest (optional)

In repository **Settings -> Secrets and variables -> Actions**, add:
`DIGEST_SMTP_HOST`, `DIGEST_SMTP_PORT` (e.g. `587`), `DIGEST_SMTP_USER`,
`DIGEST_SMTP_PASS`, `DIGEST_FROM`, `DIGEST_TO`. Until set, the workflow prints the digest
into its Actions log without failing.

### `mail/daily_digest.py`

```python
"""Daily agent digest -- the workflow's ONE e-mail per day.

Derived from commit and pull-request history plus the live label state, never from
agent-written logs. Agents forget, parallel worktrees conflict on a shared file, and a
report assembled from self-description tells you what each agent believed -- the very
thing being checked.

Contract (see agent-workflow-setup.md section 11):

* Sources: ``git log <branch> --since=<day> --until=<day+1> --no-merges``,
  ``gh pr list --base <branch> --state merged|all --json ...`` and
  ``gh issue list --state open --json ...`` for the attention section.
* Sections, in order: WAITING ON YOU (open items labelled needs-human / escalated /
  proposed), pull requests opened today, pull requests merged today, commits by author.
* Quiet day: nothing landed, nothing opened AND nothing waiting -> prints a line and
  sends no mail. Anything waiting -> the mail is sent even on a silent day.
* No credentials: prints the rendered HTML instead of sending.
* Any missing tool, branch or auth degrades to "nothing from this source"; the script
  never exits non-zero.
* Every string coming from a commit message, title or label is HTML-escaped.
* Field split uses ``\\x1f`` / ``\\x1e`` control characters; a commit subject can
  contain any printable delimiter you might otherwise pick.
* Mail is sent as ``MIMEText(body, "html", "utf-8")``; the default is us-ascii and
  mangles punctuation.
"""

from __future__ import annotations

import argparse
import html
import json
import os
import smtplib
import subprocess
import sys
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from email.mime.text import MIMEText

# Control characters, not printable ones. A commit subject can legitimately contain any
# character a human types, so a printable delimiter is a bug waiting for a colourful
# subject line.
UNIT_SEP = "\x1f"
RECORD_SEP = "\x1e"

# git and gh are cheap; a 60s ceiling keeps the workflow from hanging on a broken remote.
SUBPROCESS_TIMEOUT_SECONDS = 60

# Open items carrying any of these labels appear under WAITING ON YOU.
ATTENTION_LABELS = ("needs-human", "escalated", "proposed")


@dataclass(frozen=True)
class Commit:
    """One commit, as reported by ``git log``."""

    sha: str
    author: str
    subject: str


@dataclass(frozen=True)
class PullRequest:
    """One pull request, as reported by ``gh pr list``."""

    number: int
    title: str
    author: str
    labels: tuple[str, ...]
    url: str
    stamp: str  # mergedAt for merged lists, createdAt for opened lists


@dataclass(frozen=True)
class Attention:
    """An open issue or pull request that is waiting on the human."""

    kind: str  # "issue" or "PR"
    number: int
    title: str
    url: str
    flags: tuple[str, ...]  # the attention labels it carries


def parse_args() -> argparse.Namespace:
    """Parse the CLI. All arguments are optional; defaults match the workflow."""

    parser = argparse.ArgumentParser(
        description="Daily agent digest: git history, pull requests, and open items "
                    "waiting on the human.",
    )
    parser.add_argument(
        "--branch",
        default="dev",
        help="Branch to summarise. Defaults to dev.",
    )
    parser.add_argument(
        "--day",
        default="",
        help="Day to report, YYYY-MM-DD (UTC). Empty means today.",
    )
    parser.add_argument(
        "--print",
        dest="print_only",
        action="store_true",
        help="Render the HTML to stdout and send no mail.",
    )
    return parser.parse_args()


def resolve_day(day_arg: str) -> date:
    """Return the day to report on. Bad input falls back to today rather than raising --
    the workflow must never fail because someone typed a date wrong.
    """

    if not day_arg:
        return datetime.now(timezone.utc).date()
    try:
        return datetime.strptime(day_arg, "%Y-%m-%d").date()
    except ValueError:
        print(
            f"!! Bad --day {day_arg!r}; using today (UTC).",
            file=sys.stderr,
        )
        return datetime.now(timezone.utc).date()


def _run(argv: list[str]) -> tuple[bool, str]:
    """Run a command and return ``(ok, stdout)``. Never raises.

    A missing tool, an auth failure or a non-zero exit degrades to ``(False, "")`` so the
    caller can treat the source as empty for the day.
    """

    try:
        result = subprocess.run(
            argv,
            check=False,
            capture_output=True,
            text=True,
            timeout=SUBPROCESS_TIMEOUT_SECONDS,
        )
    except (FileNotFoundError, subprocess.TimeoutExpired, OSError) as exc:
        print(f"!! {argv[0]} unavailable: {exc}", file=sys.stderr)
        return False, ""
    if result.returncode != 0:
        stderr = (result.stderr or "").strip()
        if stderr:
            print(
                f"!! {' '.join(argv[:3])} failed: {stderr}",
                file=sys.stderr,
            )
        return False, ""
    return True, result.stdout


def _gh_list(argv: list[str]) -> list[dict]:
    """Run a gh listing command and parse its JSON. Empty list on any failure."""

    ok, out = _run(argv)
    if not ok or not out.strip():
        return []
    try:
        parsed = json.loads(out)
    except json.JSONDecodeError as exc:
        print(f"!! gh returned unparseable JSON: {exc}", file=sys.stderr)
        return []
    return parsed if isinstance(parsed, list) else []


def _parse_stamp(raw: str) -> datetime | None:
    """Parse gh's ISO-8601 timestamps. Returns None if unparseable."""

    if not raw:
        return None
    try:
        return datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return None


def _window(day: date) -> tuple[datetime, datetime]:
    start = datetime.combine(day, datetime.min.time(), tzinfo=timezone.utc)
    return start, start + timedelta(days=1)


def read_commits(branch: str, day: date) -> list[Commit]:
    """Return commits on ``branch`` for the UTC day given.

    ``--since`` and ``--until`` bracket a 24-hour window; ``--no-merges`` drops merge
    commits so a pull request does not double-count with its own contents.
    """

    since = day.isoformat()
    until = (day + timedelta(days=1)).isoformat()
    pretty = f"%H{UNIT_SEP}%an{UNIT_SEP}%s{RECORD_SEP}"
    ok, out = _run(
        [
            "git",
            "log",
            branch,
            f"--since={since}",
            f"--until={until}",
            "--no-merges",
            f"--pretty=format:{pretty}",
        ]
    )
    if not ok or not out.strip():
        return []

    commits: list[Commit] = []
    for record in out.split(RECORD_SEP):
        record = record.strip("\n")
        if not record:
            continue
        parts = record.split(UNIT_SEP)
        if len(parts) < 3:
            continue
        # The subject can itself contain UNIT_SEP in the pathological case; rejoin the
        # tail rather than dropping content.
        sha, author = parts[0], parts[1]
        subject = UNIT_SEP.join(parts[2:])
        commits.append(Commit(sha=sha, author=author, subject=subject))
    return commits


def _pull_from_entry(entry: dict, stamp_field: str) -> PullRequest:
    author_field = entry.get("author") or {}
    author = author_field.get("login") or "unknown"
    labels = tuple(
        item.get("name", "")
        for item in (entry.get("labels") or [])
        if item.get("name")
    )
    return PullRequest(
        number=int(entry.get("number", 0)),
        title=entry.get("title", ""),
        author=author,
        labels=labels,
        url=entry.get("url", "") or "",
        stamp=entry.get(stamp_field) or "",
    )


def read_merged_prs(branch: str, day: date) -> list[PullRequest]:
    """Pull requests merged into ``branch`` during the UTC day given.

    gh has no ``--merged-on`` filter, so we list merged PRs and window-filter locally.
    """

    entries = _gh_list(
        [
            "gh", "pr", "list",
            "--base", branch,
            "--state", "merged",
            "--limit", "200",
            "--json", "number,title,author,labels,mergedAt,url",
        ]
    )
    start, end = _window(day)
    prs: list[PullRequest] = []
    for entry in entries:
        merged = _parse_stamp(entry.get("mergedAt") or "")
        if merged is None or not (start <= merged < end):
            continue
        prs.append(_pull_from_entry(entry, "mergedAt"))
    prs.sort(key=lambda pull: pull.stamp)
    return prs


def read_opened_prs(branch: str, day: date) -> list[PullRequest]:
    """Pull requests OPENED against ``branch`` during the UTC day given, whatever their
    state now -- the reader wants to know work was published, not only that it landed."""

    entries = _gh_list(
        [
            "gh", "pr", "list",
            "--base", branch,
            "--state", "all",
            "--limit", "200",
            "--json", "number,title,author,labels,createdAt,url",
        ]
    )
    start, end = _window(day)
    prs: list[PullRequest] = []
    for entry in entries:
        created = _parse_stamp(entry.get("createdAt") or "")
        if created is None or not (start <= created < end):
            continue
        prs.append(_pull_from_entry(entry, "createdAt"))
    prs.sort(key=lambda pull: pull.stamp)
    return prs


def read_attention(branch: str) -> list[Attention]:
    """Every OPEN issue and pull request carrying an attention label, regardless of age.

    This is the section that lets one mail a day be enough: a `needs-human` question,
    an `escalated` issue or a `proposed` suggestion reappears every day until acted on.
    """

    items: list[Attention] = []

    for entry in _gh_list(
        [
            "gh", "issue", "list",
            "--state", "open",
            "--limit", "200",
            "--json", "number,title,labels,url",
        ]
    ):
        names = {item.get("name", "") for item in (entry.get("labels") or [])}
        flags = tuple(label for label in ATTENTION_LABELS if label in names)
        if flags:
            items.append(Attention(
                kind="issue",
                number=int(entry.get("number", 0)),
                title=entry.get("title", ""),
                url=entry.get("url", "") or "",
                flags=flags,
            ))

    for entry in _gh_list(
        [
            "gh", "pr", "list",
            "--base", branch,
            "--state", "open",
            "--limit", "200",
            "--json", "number,title,labels,url",
        ]
    ):
        names = {item.get("name", "") for item in (entry.get("labels") or [])}
        flags = tuple(label for label in ATTENTION_LABELS if label in names)
        if flags:
            items.append(Attention(
                kind="PR",
                number=int(entry.get("number", 0)),
                title=entry.get("title", ""),
                url=entry.get("url", "") or "",
                flags=flags,
            ))

    # Questions before escalations before suggestions; then oldest number first.
    order = {label: rank for rank, label in enumerate(ATTENTION_LABELS)}
    items.sort(key=lambda a: (min(order[f] for f in a.flags), a.number))
    return items


def _pr_list_html(prs: list[PullRequest]) -> list[str]:
    escape = html.escape
    parts: list[str] = ["<ul>"]
    for pull in prs:
        label_html = ""
        if pull.labels:
            label_html = " " + " ".join(
                f"<code>{escape(name)}</code>" for name in pull.labels
            )
        title_html = escape(pull.title)
        link_open = f'<a href="{escape(pull.url)}">' if pull.url else ""
        link_close = "</a>" if pull.url else ""
        parts.append(
            f"<li>#{pull.number} {link_open}{title_html}{link_close}"
            f" &mdash; {escape(pull.author)}{label_html}</li>"
        )
    parts.append("</ul>")
    return parts


def render_html(
    branch: str,
    day: date,
    attention: list[Attention],
    opened: list[PullRequest],
    merged: list[PullRequest],
    commits: list[Commit],
) -> str:
    """Render the digest as HTML. Every value from git or gh is escaped."""

    escape = html.escape
    parts: list[str] = [
        f"<h1>Daily digest &mdash; {escape(branch)} &mdash; {day.isoformat()}</h1>",
    ]

    parts.append("<h2>Waiting on you</h2>")
    if not attention:
        parts.append("<p><em>nothing -- the machine needs no answers today</em></p>")
    else:
        parts.append("<ul>")
        for item in attention:
            flags = " ".join(f"<code>{escape(flag)}</code>" for flag in item.flags)
            link_open = f'<a href="{escape(item.url)}">' if item.url else ""
            link_close = "</a>" if item.url else ""
            parts.append(
                f"<li>{escape(item.kind)} #{item.number} {link_open}"
                f"{escape(item.title)}{link_close} &mdash; {flags}</li>"
            )
        parts.append("</ul>")
        parts.append(
            "<p><em>Answer in the item's comments; remove the label when done. "
            "A <code>proposed</code> item wants the <code>ready</code> label (or to be "
            "closed).</em></p>"
        )

    parts.append("<h2>Pull requests opened</h2>")
    if not opened:
        parts.append("<p><em>none</em></p>")
    else:
        parts.extend(_pr_list_html(opened))

    parts.append("<h2>Pull requests merged</h2>")
    if not merged:
        parts.append("<p><em>none</em></p>")
    else:
        parts.extend(_pr_list_html(merged))

    parts.append("<h2>Commits</h2>")
    if not commits:
        parts.append("<p><em>none</em></p>")
    else:
        grouped: dict[str, list[Commit]] = {}
        for commit in commits:
            grouped.setdefault(commit.author, []).append(commit)
        for author in sorted(grouped):
            parts.append(f"<h3>{escape(author)}</h3><ul>")
            for commit in grouped[author]:
                parts.append(
                    f"<li><code>{escape(commit.sha[:7])}</code> "
                    f"{escape(commit.subject)}</li>"
                )
            parts.append("</ul>")

    return "\n".join(parts)


def _smtp_config() -> dict[str, str] | None:
    """Return the SMTP config if every variable is set, else None."""

    keys = (
        "SMTP_SENDER_EMAIL",
        "SMTP_RECEIVER_EMAIL",
        "SMTP_PASSWORD",
        "SMTP_SERVER",
        "SMTP_PORT",
    )
    values = {key: os.environ.get(key, "").strip() for key in keys}
    if not all(values.values()):
        return None
    return values


def send_or_print(html_body: str, subject: str, print_only: bool) -> None:
    """Print the body when asked, when credentials are missing, or when SMTP fails.

    The script always leaves the reader with the digest somewhere they can see it; a mail
    outage must not silently swallow the day.
    """

    if print_only:
        print(html_body)
        return

    config = _smtp_config()
    if config is None:
        # Missing credentials are the deliberate first-run state; do not warn.
        print(html_body)
        return

    try:
        port = int(config["SMTP_PORT"])
    except ValueError:
        print(
            f"!! Bad SMTP_PORT {config['SMTP_PORT']!r}; printing instead.",
            file=sys.stderr,
        )
        print(html_body)
        return

    message = MIMEText(html_body, "html", "utf-8")
    message["Subject"] = subject
    message["From"] = config["SMTP_SENDER_EMAIL"]
    message["To"] = config["SMTP_RECEIVER_EMAIL"]

    try:
        with smtplib.SMTP_SSL(config["SMTP_SERVER"], port, timeout=30) as smtp:
            smtp.login(config["SMTP_SENDER_EMAIL"], config["SMTP_PASSWORD"])
            smtp.sendmail(
                config["SMTP_SENDER_EMAIL"],
                [config["SMTP_RECEIVER_EMAIL"]],
                message.as_string(),
            )
    except (smtplib.SMTPException, OSError) as exc:
        print(f"!! SMTP send failed: {exc}", file=sys.stderr)
        print(html_body)


def main() -> int:
    """Entry point. Always returns 0."""

    args = parse_args()
    day = resolve_day(args.day)
    attention = read_attention(args.branch)
    opened = read_opened_prs(args.branch, day)
    merged = read_merged_prs(args.branch, day)
    commits = read_commits(args.branch, day)

    if not attention and not opened and not merged and not commits:
        print(f"nothing landed on {args.branch} on {day.isoformat()}, nothing waiting")
        return 0

    subject = f"Daily agent digest - {day.isoformat()}"
    if attention:
        subject += f" -- {len(attention)} item(s) waiting on you"

    body = render_html(args.branch, day, attention, opened, merged, commits)
    send_or_print(body, subject, args.print_only)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        # Ctrl+C on a scheduled job should not page anyone.
        sys.exit(0)
```

### `.github/workflows/daily-digest.yml`

```yaml
name: Daily agent digest

on:
  schedule:
    # GitHub cron runs in UTC. 16:05 UTC = 18:05 Amsterdam in summer, 17:05 in winter;
    # swap 16 <-> 17 at the clock changes if the winter hour bothers you. Off the hour
    # on purpose: GitHub queues the hour itself heavily.
    - cron: '5 16 * * *'
  workflow_dispatch:
    inputs:
      day:
        description: 'Day to report, YYYY-MM-DD. Empty means today (UTC).'
        type: string
        default: ''
      print_only:
        description: 'Render into the log and send no mail'
        type: boolean
        default: true

concurrency:
  group: daily-digest
  cancel-in-progress: false

permissions:
  contents: read
  pull-requests: read
  issues: read

jobs:
  digest:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0        # a shallow clone reports an empty day, every day
          ref: dev
      - uses: actions/setup-python@v5
        with:
          python-version: '3.12'
      - name: Render and send
        env:
          GH_TOKEN: ${{ github.token }}
          SMTP_SENDER_EMAIL: ${{ secrets.SMTP_SENDER_EMAIL }}
          SMTP_RECEIVER_EMAIL: ${{ secrets.SMTP_RECEIVER_EMAIL }}
          SMTP_PASSWORD: ${{ secrets.SMTP_PASSWORD }}
          SMTP_SERVER: ${{ secrets.SMTP_SERVER }}
          SMTP_PORT: ${{ secrets.SMTP_PORT }}
        run: |
          args=(--branch dev)
          if [ -n "${{ inputs.day }}" ]; then args+=(--day "${{ inputs.day }}"); fi
          if [ "${{ inputs.print_only }}" = "true" ]; then args+=(--print); fi
          python mail/daily_digest.py "${args[@]}"
```

---

## 13. Step 9 -- bring-up, in order

**A -- Repository.** `main` and `dev` exist on origin; section-4 layout, `docs/CORE_DOCUMENT.md`,
`.gitignore`, `.gitattributes` committed to `dev` and pushed.

**B -- Orca knows the repo.**
```bash
orca repo add --path "$PWD"
orca repo set-base-ref --repo "path:$PWD" --ref dev
```

**C -- Skills committed.** Create `.claude/skills/no-comments/SKILL.md` and
`.claude/skills/formal-verification/SKILL.md`, run `bash .orca/setup_skills.sh`, commit
both `.claude/skills` and `.agents/skills`.

**D -- Roles, config, dispatcher, workflows committed to `dev` and pushed.**

**E -- GitHub settings.** Complete OWNER STEPS 1–3 (Actions Read/Write permissions,
mute per-event GitHub mail, optional SMTP secrets) and protect `main`. No AI API key secret
is needed!

**F -- Doctor & service.**
```bash
python3 .orca/dispatcher/dispatch.py doctor --fix
# Windows:
powershell -ExecutionPolicy Bypass -File .orca\dispatcher\install-task.ps1 -MachineId workstation
# Linux / Hetzner VPS:
bash .orca/dispatcher/install-systemd.sh --machine-id vps
```

**G -- Pipeline smoke test.** Open a tiny docs-only PR into `dev`: GitHub Actions
`classify` marks `state:tested` in seconds, and your local/VPS subscription Reviewer
comments `Reviewed head <sha>` and squash-merges it into `dev`.

**H -- Onboarding / Revision interview.** Ask the owner for `autonomy` and `models.interview`,
save them in `.orca/dispatch.yml`, then run `python3 .orca/dispatcher/dispatch.py onboard`.

---

## 14. The circuit breaker

- `circuit_breaker.max_cycles: 3`: counts Implementer dispatches, empty-run retries, and
  fix runs. Past 3 -> `escalated` + human page.
- **Free (do not spend cycles):** subscription 5h/weekly limit deaths (`set_limit_hold`),
  per-model usage caps (`model_holds`), unmet-dependency exits (`v0.2.18`), conflict-merge
  fix runs (`v0.2.19`), and Verifier/Reviewer silence retries (bounded separately by
  `max_ci_reruns: 2`).
- **Human reset:** answering `needs-human` or removing `escalated` automatically resets
  the cycle counter to 0.

---

## 15. The autonomy dial

One line in `.orca/dispatch.yml` (re-read every tick):
- `manual`: you write issues; Planner only runs when you invoke `onboard`.
- `propose`: on pipeline drain, Planner audits backlog + recurring mistakes and files
  `proposed` issues; you promote desired ones to `ready` (mechanically enforced via
  `promotion.trusted_promoters`).
- `auto`: Planner files `ready` issues directly.
- `promotion.auto_labels`: optional list of labels promoted automatically even in `propose` mode.

---

## 16. The FMEA protocol, asynchronous

For `data`, `ui`, `pipeline`, or `state-machine` changes, the Verifier posts a failure
matrix (`| Component | Failure Mode | Default Recovery | Human Confirmation Needed? |`).
If any row needs human judgement, Verifier adds `needs-human` + `state:blocked` and exits.
You answer in a normal PR comment and remove `needs-human`; a fresh Implementer run reads
your answers as requirements.

---

## 17. Evidence & proof-before-trust gates

Configured in `evidence_gates` of `.orca/dispatch.yml` and enforced by `.orca/roles/reviewer.md`:
- `counts-reconciled` (`data`, `pipeline`): real counts reconciled against an independent source.
- `output-sampled` (`data`, `ui`): real output pasted into the PR.
- `cost-measured` (`pipeline`): measured cost against budget.
- `mistake-caught-proof` (`bug`, `hardening`, `state-machine`): proof that each new
  architectural guard, type, custom lint rule (naming the fix), formal model, or real test
  FAILS on the real past mistake before trusting it.

---

## 18. Known pitfalls

| Trap | What is actually true |
| --- | --- |
| Two machines with the same `ORCA_MACHINE_ID` | Each machine MUST have a distinct `ORCA_MACHINE_ID` (e.g. `workstation` vs `vps`) matching `machines.priority`; duplicate IDs overwrite each other's heartbeat ref and defeat claim tie-breaking. |
| Self-hosted GitHub runner on a public repo | Unsafe: external fork PRs could run arbitrary code on your VPS. v0.4.0 avoids this completely by running zero-AI deterministic checks on GitHub-hosted runners and ignoring `isCrossRepository` PRs in the local/VPS dispatcher. |
| Headless run waits on a background task | Ending a `-p` turn ends the process. Every role prompt puts the foreground-only rule on line 1. |
| Untrusted agent adds `ready` in `propose` mode | Enforced via GitHub timeline actor check against `promotion.trusted_promoters`. |
| Unproven lint rule or formal model | Never trust a check until you watch it fail on the real past mistake (`mistake-caught-proof`). |
| Deleting security/legal tests during test cleanup | Strictly forbidden across Implementer, Verifier, and Reviewer prompts. |
| Hardcoded Windows username path in public `dispatch.yml` | Use OS-agnostic `agent_cmd: agy`; `resolve_cmd()` finds `agy` on Windows and Linux automatically. |
| CRLF in `.sh` scripts from Windows | `.gitattributes` pins `*.sh` to LF. |
| "Closes #N" into `dev` | GitHub only auto-closes on the default branch (`main`); the dispatcher closes linked issues on `dev` merge itself. |

---

## 19. The owner's runbook

*Hand this section to the human owner. No programming knowledge is assumed.*

- **What runs automatically:** A background service (`OrcaDispatcher-<project>` on Windows
  or `orca-dispatcher-<project>.service` on your Linux/Hetzner box) checks GitHub every
  minute. Approved (`ready`) issues get short-lived AI workers on your subscription; when a
  pull request opens, GitHub runs free deterministic checks (types, lint, formal models,
  tests, browser suite), and once green your local/VPS Verifier and Reviewer check the PR
  and merge it into `dev`.
- **Zero extra API bills:** Every AI worker (Planner, Architect, Implementer, Verifier,
  Reviewer) runs inside your signed-in Antigravity subscription (`agy login`). If you hit a
  5-hour or weekly usage window, the dispatcher pauses automatically until reset and resumes
  by itself.
- **Your six touchpoints:**
  1. **Interviews (`dispatch.py onboard`):** talk with the Planner in Orca to define or
     revise `docs/CORE_DOCUMENT.md`; say yes when ready to wrap up (`finish-interview`).
  2. **Approving suggestions:** on GitHub Issues, open `proposed` items, tick `ready`,
     untick `proposed`. Attach `complex` or `model:*` labels beforehand if you want a
     specific model.
  3. **Safety / FMEA questions:** answer in a normal PR comment and remove `needs-human`.
  4. **`needs-human` questions:** answer in comments and remove `needs-human`.
  5. **Escalations (`escalated`):** read why 3 cycles failed, clarify the issue/PR, remove
     `escalated` to retry with a fresh count of 3.
  6. **Publishing (`dev -> main`):** review `dev`, open and merge `dev -> main` yourself.
- **Daily digest:** one e-mail around 18:05 Amsterdam listing what landed and everything
  waiting on you.
- **The brake:** run `dispatch.py pause` (or double-click `dispatcher-pause.cmd`) to stop
  new work while letting in-flight PRs finish cleanly; `dispatch.py resume` lifts it.
