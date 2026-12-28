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
