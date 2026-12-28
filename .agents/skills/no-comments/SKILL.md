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
