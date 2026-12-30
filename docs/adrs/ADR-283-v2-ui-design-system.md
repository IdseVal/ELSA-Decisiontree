# ADR-283-v2-ui-design-system: Tailwind CSS v4 (`@theme inline`), Radix UI / shadcn/ui owned primitives, Motion Primitives (`motion/react`), and Phosphor Light icons for V2

- Status: ACCEPTED (frozen) -- 2026-12-29
- Issue: #283 -- V2 Architecture & Foundation: Styling overhaul with Tailwind CSS v4, Radix UI / shadcn/ui, and Motion Primitives design system
- Spec: `docs/specs/design-system.md`
- Related ADRs: `ADR-38-theme-delivery.md` (the one `<style>` block of `src/theme.ts`, zero colour/font literals in CSS), `ADR-180-editor-interface-not-themed.md` (`[data-editor-ui]` isolation in the default palette)
- Non-collision scope: This ADR and `docs/specs/design-system.md` are standalone V2 design-system contracts. They do not modify `docs/CORE_DOCUMENT.md`, `docs/specs/application.md`, `docs/specs/tree-format.md` (#281), or `docs/specs/labs-and-discovery.md` (#282).

## Context

ELSA-Decisiontree V2 transitions from V1's single-file hand-written CSS stylesheet (`src/app/[lang]/globals.css`, ~5,780 lines) to a clean, composable V2 component and styling foundation capable of supporting Wave 1--3 features: Lab management & multi-facet discovery (#285), Fourier thought-bubble renderer (#286), overhauled Bubble View with cross-tree confirmation popup (#287), interactive Knowledge Graph Canvas View (#288), and optional Tree Starting Pages (#289).

Any V2 UI stack must preserve ELSA-Decisiontree's non-negotiable architectural invariants:

1. **Multi-theme academic interoperability (`ADR-38-theme-delivery.md`):** Every colour and typeface on a public Tree page originates from the loaded Tree's `--elsa-*` CSS custom properties emitted by `src/theme.ts`. The frontend code must never hardcode a lab's palette or a third-party brand colour.
2. **Editor chrome isolation (`ADR-180-editor-interface-not-themed.md`):** Inside the editor, elements carrying `[data-editor-ui]` override `--elsa-*` with the application's crisp default palette so a dark or high-chroma draft Theme never obscures authoring controls.
3. **Zero third-party runtime requests:** No Google Fonts CDN, no icon CDN, no external script or telemetry fetch. All assets ship in the Next.js 16 standalone bundle or from the Tree's own `/theme/` route.
4. **MIT-compatible licensing:** The repository is MIT-licensed; no proprietary, freemium, or paid-tier UI template dependencies may enter the codebase.
5. **Accessibility and motion safety:** Full WAI-ARIA keyboard navigation, focus trapping in dialogs/popovers, WCAG 2.2 AA contrast (`4.5:1` body/muted text, `3:1` large/interactive), and strict `prefers-reduced-motion` respect.
6. **Stack compatibility:** Native support for Next.js 16 (standalone output), React 19, TypeScript 5.9 (`strict: true`), and Tailwind CSS v4.

The project owner requested an evaluation of six modern React UI ecosystems before freezing the V2 styling foundation.

### Evaluation of the Six Candidate UI Ecosystems

| Ecosystem | Licence | Visual Aesthetic & Theme Fit | Accessibility & React 19 | Verdict |
|---|---|---|---|---|
| **Radix UI & shadcn/ui** | MIT (both) | Neutral, token-driven; owned source in `src/components/ui/` maps directly onto `--elsa-*` via Tailwind v4 `@theme inline` with zero hardcoded palette | Industry-standard WAI-ARIA headless primitives (`radix-ui` unified package supports React 19 natively); full keyboard, focus-trap, and screen-reader semantics | **ADOPTED -- Core Foundation** |
| **Motion Primitives** (on `motion/react`) | MIT | Tactile spring physics, `layoutId` shared-element transitions, smooth modal/popover/filter choreography | Built on `motion` (`motion/react` v12+/v15+, React 19 compatible) with `<MotionConfig reducedMotion="user">` | **ADOPTED -- Motion & Micro-Interactions** |
| **Kibo UI** | MIT (shadcn-registry copy-paste widgets) | Clean functional widgets (searchable comboboxes, file/image dropzones for Lab logos) | Built directly on Radix UI + Tailwind CSS | **SELECTIVE MIT CHERRY-PICKS ONLY** (widgets that serve concrete V2 tasks) |
| **Magic UI** | MIT free tier + paid Pro templates | SaaS marketing accents (shimmer buttons, subtle border beams) | Visual accent layer only; not an accessible form/dialog primitive suite | **SELECTIVE MIT CHERRY-PICKS ONLY** (subtle MIT-only Starting Page CTA / cross-tree portal accents where they aid clarity; zero Pro code) |
| **Aceternity UI** | Mixed MIT / proprietary Pro tiers | Dark-mode flashy 3D SaaS hero effects; heavy gradients & neon glow baked into markup | Inconsistent keyboard/ARIA semantics; clashes with light-mode multi-theme academic reading | **REJECTED** |
| **Skiper UI / Skipper UI** | Freemium / paid tiers | Experimental portfolio cursor effects and kinetic page transitions | Mouse-centric effects degrade keyboard & reduced-motion accessibility; licence friction | **REJECTED** |
| **Cult UI** | Mixed MIT / paid boutique templates | Boutique shader & AI-chat marketing elements | Licence friction; decorative overhead incompatible with quiet academic precision | **REJECTED** |

## Decision

1. **Core Foundation: Tailwind CSS v4 + unified `radix-ui` + owned shadcn/ui primitives in `src/components/ui/`.**
   - Install `tailwindcss` and `@tailwindcss/postcss` (configured via `postcss.config.mjs`) and wire `@import "tailwindcss";` into `src/app/[lang]/globals.css`.
   - Use the unified `radix-ui` package (MIT, React 19 native, tree-shakable named exports) paired with `clsx`, `tailwind-merge`, and `class-variance-authority` behind a single `src/lib/cn.ts` helper.
   - Own every primitive's source in `src/components/ui/` (`Button`, `Dialog`/`Sheet`, `AlertDialog`, `Popover`, `Tooltip`, `Input`/`Textarea`, `Badge`, `ScrollArea`, `Select`/`Combobox`, `Switch`, `Slider`, and `MotionPrimitives`). Downstream Wave 1--3 work consumes these deep seams rather than importing raw Radix primitives or styling ad-hoc HTML controls.

2. **Token Bridge via `@theme inline` with `--color-*: initial;` (Prevention Hierarchy Level 1).**
   - Declare all semantic ELSA colour, font, radius, shadow, and easing tokens inside `@theme inline { ... }` in `src/app/[lang]/globals.css`, mapping directly to `var(--elsa-*)` and the `color-mix()` shades defined on `:root, [data-editor-ui]`.
   - Reset Tailwind's default colour palette inside `@theme inline` with `--color-*: initial;` (keeping only `transparent`, `currentColor`, and `elsa-*` semantic tokens). This makes raw palette utilities such as `bg-white`, `bg-slate-900`, or `text-blue-600` non-existent at build time -- preventing lab-brand leakage by architecture rather than convention.
   - Use **`@theme inline`** rather than plain `@theme` specifically because of `[data-editor-ui]` isolation. Plain `@theme` binds `--color-elsa-surface: var(--elsa-surface)` on `:root`, where the browser resolves the draft's value once and inherits that resolved colour into `[data-editor-ui]` descendants -- breaking editor isolation. `@theme inline` emits `var(--elsa-surface)` directly into each utility rule, so `[data-editor-ui]` automatically re-binds every Tailwind utility class to the default palette.
   - Wrap legacy base element rules (`*, html, body, body::before, main, a, :focus-visible`) in `@layer base` after `@import "tailwindcss";` so existing V1 layout and visual tests stay green while Tailwind `@layer utilities` cleanly override base defaults on V2 primitives.

3. **Surface Architecture: Double-Bezel Cards & Panels with Scrim-Derived Elevation.**
   - Major elevated containers (`Dialog`, `Sheet`, `AlertDialog`, `Popover`, and `SurfaceBezel`) use a nested Double-Bezel geometry: an outer hairline shell (`--bezel-shell`, `--bezel-ring`, outer radius `R`) enclosing an inner content core (`--elsa-surface`, inset top highlight `--bezel-highlight`, concentric inner radius `R - padding`).
   - All elevation shadows (`--elevation-soft`, `--elevation-float`) and bezel shades are derived via `color-mix(in srgb, var(--elsa-scrim) ...)` and `color-mix(in srgb, var(--elsa-text) ...)` inside `:root, [data-editor-ui]` -- zero hex literals, zero `rgba()`, and automatic dark/light theme parity.

4. **Motion & Micro-Interactions: `motion` (`motion/react`) + Motion Primitives.**
   - Export typed spring presets (`ELSA_SPRINGS`: `tactile`, `panel`, `fluid`, `gentle`) and custom cubic-bezier curves (`ELSA_EASE`) from `src/components/ui/MotionPrimitives.tsx`.
   - Wrap motion subtrees in `MotionProvider` (`<MotionConfig reducedMotion="user">`) and mirror reduced-motion disabling in CSS (`@media (prefers-reduced-motion: reduce)`).
   - Restrict all transitions to GPU-composited `transform` and `opacity`; ban `linear` and `ease-in-out` defaults and layout-thrashing animations (`top`, `left`, `width`, `height`).

5. **Iconography: `@phosphor-icons/react` (`weight="light"`).**
   - Adopt `@phosphor-icons/react` (MIT, React 19 compatible, tree-shakable inline SVG components, zero external CDN fetches) with `weight="light"` as the default stroke weight across all V2 primitives.
   - Decorative icons carry `aria-hidden="true"`; icon-only controls require an explicit accessible name.

6. **Selective MIT Cherry-Pick Policy (Kibo UI & Magic UI).**
   - Wave 1--3 issues may adopt self-contained MIT patterns from **Kibo UI** (e.g. searchable `Combobox`, Lab logo upload dropzone) or subtle MIT accents from **Magic UI** (e.g. Starting Page primary CTA shimmer or cross-tree portal border accent) **only** when copied into `src/components/ui/`, rewritten exclusively with `elsa-*` tokens, guarded by `prefers-reduced-motion`, and verified to add zero external fetches or paid/Pro code.

7. **Prevention Hierarchy Guards (Mechanical Enforcement).**
   - `tests/stylesheet.test.ts` continues to guarantee zero hex literals, zero channel colour functions (`rgb`, `rgba`, `hsl`, `oklch`, etc.), zero CSS named colours, zero hardcoded font stacks, and exact parity between `var(--elsa-*)` reads and `src/theme.ts` emissions.
   - `tests/design-system.test.tsx` adds deterministic guards that:
     1. Reject any external CDN URL (`fonts.googleapis.com`, `cdn.jsdelivr.net`, `unpkg.com`, `cdnjs.cloudflare.com`, `kit.fontawesome.com`, etc.) across `src/` and `globals.css`.
     2. Reject raw Tailwind palette utilities (`bg-white`, `text-gray-*`, `border-zinc-*`, arbitrary `[#...]` colours, etc.) in `src/components/ui/**`, naming the exact `elsa-*` replacement token in the failure message.
     3. Verify via real DOM rendering (jsdom) that every owned primitive renders accessible markup, respects default and custom `--elsa-*` themes, honours `[data-editor-ui]` isolation, and propagates `reducedMotion="user"`.

## Alternatives Rejected

- **Aceternity UI:** Rejected as a primary or secondary dependency due to mixed MIT/proprietary Pro licensing, dark-mode neon SaaS visual bias incompatible with light-mode academic reading, and weak WAI-ARIA guarantees.
- **Skiper UI / Skipper UI:** Rejected due to freemium licensing and pointer-centric experimental effects that conflict with keyboard accessibility, `prefers-reduced-motion`, and clear academic UX.
- **Cult UI:** Rejected due to mixed paid/boutique template licensing and decorative shader focus misaligned with multi-theme academic clarity.
- **Magic UI as primary library:** Rejected because it is a marketing-accent library with a paid Pro tier rather than an accessible application primitive suite; only carefully vetted MIT patterns are permitted on a cherry-pick basis.
- **Plain `@theme` instead of `@theme inline`:** Rejected because plain `@theme` resolves `var(--elsa-*)` on `:root` once and leaks the draft Tree's palette into `[data-editor-ui]` editor panels, breaking `ADR-180-editor-interface-not-themed.md`.
- **Leaving Tailwind's default colour palette enabled:** Rejected because any contributor or agent could accidentally write `bg-white` or `text-slate-600`, silently re-introducing hardcoded colours that break dark Themes and custom Lab palettes. Disabling default colours with `--color-*: initial;` prevents the mistake at the architecture layer.
- **Thick-stroked Lucide, FontAwesome, or Material Icons (or CDN icon sheets):** Rejected. CDN sheets violate the zero-external-fetch invariant (`application.md` 13.5), and heavy uniform 2px strokes clash with the refined ultra-thin stroke aesthetic requested for V2; `@phosphor-icons/react` (`weight="light"`) is MIT, bundled inline, and optically crisp.
- **Runtime CSS-in-JS (Emotion, styled-components, Chakra UI, MUI):** Rejected due to React Server Component friction in Next.js 16 App Router, client bundle bloat, and theme-runtime duplication alongside `src/theme.ts`.

## Consequences

- Wave 1--3 issues (#285, #286, #287, #288, #289 and subsequent editor/overview issues) share a single frozen token vocabulary (`bg-elsa-*`, `text-elsa-*`, `border-elsa-*`, `font-elsa-*`, `shadow-elsa-*`) and a complete suite of accessible, theme-aware primitives in `src/components/ui/`.
- Every existing V1 stylesheet rule, `ThemeStyle` server emission, `tests/stylesheet.test.ts` invariant, unit test, standalone build, and Playwright browser test remains green during the incremental V2 migration.
- Adding a new derived colour shade requires adding it to `:root, [data-editor-ui]` (via `color-mix()` from `--elsa-*`) and exposing it inside `@theme inline` in `src/app/[lang]/globals.css`, keeping `src/theme.ts` as the sole authority for colour literals.
