# ADR-281-fourier-bubble-shape: optional deterministic 4-harmonic polar Fourier thought-bubble generator and mathematically inscribed safe content area

- Status: ACCEPTED (frozen) — 2026-12-29
- Issue: #281 — V2 Architecture: Clean-slate V2 ADRs, knowledge graph format (`elsa-graph/1`), cross-tree popup routing, start page, scroll limits, and Fourier bubble
- Specs: `docs/specs/tree-format.md` Section 4.3, `docs/specs/application.md` Section 8
- Built by: #284 (`theme.bubbleShape` schema & types), #286 (`src/tree/bubble-shape.ts`, `<BubbleShape />`, Theme Panel controls), #287 (Bubble View), #288 (Graph Canvas miniature silhouettes)

## Context

In Version 1, every Node Bubble rendered as a plain CSS circle/rounded pill. For Version 2, the owner requested that the **default** remain the classic round circle, while giving each Tree's creator an optional numeric **seed** (plus optional **organic** vs. **puffy** contour style) in the Theme to deterministically give their decision tree a distinctive organic/cloud-like "thought bubble" SVG silhouette via polar harmonics:

```text
r(theta) = R + sum_{k=1..n} A_k * sin(f_k * theta + phi_k)     (organic)
r(theta) = R + sum_{k=1..n} A_k * |sin(f_k * theta + phi_k)|   (puffy)
```

Without freezing the exact harmonic parameters, PRNG, coordinate formatting, and inner safe content box upfront, two serious defects could arise:
1. **SSR / hydration mismatch:** Floating-point formatting differences (such as `-0.00` vs `0.00` or locale formatting) or unseeded randomness would cause React 19 hydration errors.
2. **Text / scrollbar clipping:** An undulating organic contour dips inward below `baseRadius` at certain angles; placing text in a guessed CSS padding box risks clipping headings, Sources, or scrollbars on specific seeds.

## Decision

1. **Optional `theme.bubbleShape: { seed: number, style: 'organic' | 'puffy' }` in `elsa-graph/1`.**
   - Absent = classic round circle/pill default.
   - `seed`: JSON integer in `[-2147483648, 2147483647]` (supports `0`, negative, and large integers cleanly within exact IEEE 754 integer precision).
   - `style`: `'organic'` (`Math.sin`) or `'puffy'` (`Math.abs(Math.sin)`).
2. **Pure deterministic generator module `src/tree/bubble-shape.ts` (`generateBubbleShape`).**
   - Zero DOM or `node:` imports so SSR, client React components, Theme Panel previews, and Graph Canvas miniatures execute the exact same pure function.
   - Deterministic PRNG: `random(offset) = frac(Math.sin(seed + offset) * 10000)`.
   - Four decaying `1/f` integer-frequency layers (`R = baseRadius`, default `100`):
     - `k=1`: `freq = floor(random(1)*3) + 3` (`3..5`), `amp = 0.12 * R`, `phase = random(2) * 2π`
     - `k=2`: `freq = floor(random(3)*4) + 6` (`6..9`), `amp = 0.07 * R`, `phase = random(4) * 2π`
     - `k=3`: `freq = floor(random(5)*6) + 10` (`10..15`), `amp = 0.03 * R`, `phase = random(6) * 2π`
     - `k=4`: `freq = floor(random(7)*8) + 16` (`16..23`), `amp = 0.015 * R`, `phase = random(8) * 2π`
   - Closed loop sampled at `points = 120` (default) for `theta = (i / points) * 2π`, closed with `Z`. Because all `freq_k` are positive integers, `r(0) === r(2π)` identically with zero seam gap.
   - Coordinate formatter normalizes `Math.abs(n) < 0.005 ? '0.00' : n.toFixed(2)` (no locale formatting, no `-0.00`), guaranteeing byte-identical SSR and browser hydration strings.
3. **Mathematically guaranteed strictly positive radius and inscribed safe content box.**
   - Maximum harmonic deviation is `sum(amp_k) = (0.12 + 0.07 + 0.03 + 0.015) * R = 0.235 * R`.
   - Therefore `r(theta) >= 0.765 * R > 0` for `'organic'` and `r(theta) >= 1.0 * R > 0` for `'puffy'` for every integer seed — self-intersection through the origin is mathematically impossible.
   - Tight `viewBox` adds `strokePad` (default `4` units) around `[minX, maxX] x [minY, maxY]` so the SVG outline never clips.
   - From the exact sampled minimum radius `rMin`, compute `rSafe = rMin - R * innerMarginRatio` (default `0.06`), the centered inscribed square `safeBox` of side `s = Math.SQRT2 * rSafe`, and percentage insets `safeInsetPct: { top, right, bottom, left }` relative to the `viewBox`. `<BubbleShape />` places the scrollable interior inside `safeInsetPct`, making text/scrollbar clipping impossible by construction for any seed.

## Alternatives rejected

- **Storing raw SVG path strings inside `tree.json`.** Rejected because raw SVG paths bloat `tree.json`, invite arbitrary SVG injection risk (violating security invariants), and cannot be tweaked cleanly with a seed slider/randomizer in the Theme Panel. Storing `{ seed, style }` is 40 bytes, 100% safe, and infinitely reproducible.
- **CSS `border-radius` blobs (8-value organic radii) instead of polar Fourier SVG.** Rejected because CSS `border-radius` cannot represent 4-harmonic fractal/cloud-like thought-bubble contours (`puffy` mode with 6–20 lobes), and cannot render identical miniature silhouettes inside `<GraphCanvas />`.
- **Fixed hardcoded CSS padding (e.g., `padding: 15%`) instead of computed `safeInsetPct`.** Rejected because asymmetric harmonic lobes shift `minX/maxX/minY/maxY` off-center relative to `(0, 0)`; per-seed `safeInsetPct` keeps the content box centered inside the true inscribed safe region regardless of lobe asymmetry.
- **Non-integer harmonic frequencies.** Rejected because non-integer frequencies satisfy `r(0) != r(2π)`, creating a jagged discontinuity where the path closes (`Z`).

## Consequences

- #286 implements `src/tree/bubble-shape.ts`, `<BubbleShape />` (plus miniature variant for Graph Canvas), Theme Panel seed/randomize/style controls with live preview, and unit + Playwright visual tests covering `0`, negative, and large integer seeds.
- #287 wraps the scrollable Individual Bubble interior inside `<BubbleShape />` using `safeInsetPct`.
- #288 reuses the miniature `<BubbleShape />` variant for Graph Canvas Node silhouettes.
