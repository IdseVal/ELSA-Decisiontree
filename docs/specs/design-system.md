# V2.1 Design System Specification

> Authoritative styling, token, component, header, iconography, motion, and accessibility contract for ELSA-Decisiontree V2.1.
> Frozen by issue #283 (`docs/adrs/ADR-283-v2-ui-design-system.md`) and extended for V2.1 by issue #306 (`docs/adrs/ADR-306-consistent-header-and-back-navigation.md`).
> All UI work (#285--#292, #308--#313) builds on the modules and tokens defined here.

## 1. Architecture and Module Seams

The V2 UI foundation exposes three narrow seams that isolate styling, primitives, and motion from domain features:

| Module / File | Role | Consumers |
|---|---|---|
| `postcss.config.mjs` | Loads `@tailwindcss/postcss` for Next.js 16 CSS compilation | Build pipeline (`next dev`, `next build`) |
| `src/app/[lang]/globals.css` | Imports Tailwind CSS v4 (`@import "tailwindcss";`), derives theme shades on `:root, [data-editor-ui]`, and publishes the `@theme inline` token bridge | Every Next.js route via `src/app/[lang]/layout.tsx` |
| `src/lib/cn.ts` | Class-name composition helper (`clsx` + `tailwind-merge`) | `src/components/ui/*` and all V2 feature UI |
| `src/components/ui/*` | Owned Radix UI + Tailwind v4 + Motion Primitives component suite (`Button`, `Dialog`/`Sheet`, `AlertDialog`, `Popover`, `Tooltip`, `Input`/`Textarea`, `Badge`, `ScrollArea`, `Select`/`Combobox`, `Switch`, `Slider`, `MotionPrimitives`) | All Wave 1--3 public and admin UI |

### Dependency Stack (All Permissive Open Source, Zero External Runtime Fetches)

- **Styling:** `tailwindcss` (v4, MIT), `@tailwindcss/postcss` (v4, MIT), `clsx` (MIT), `tailwind-merge` (MIT), `class-variance-authority` (Apache-2.0)
- **Headless Accessible Primitives:** `radix-ui` (MIT, unified React 19 native package)
- **Motion:** `motion` (`motion/react`, MIT, React 19 native)
- **Iconography:** `@phosphor-icons/react` (MIT, inline SVG React components, zero CDN fetches)

## 2. Token Bridge (`@theme inline` -> `--elsa-*`)

### 2.1 Single Source of Truth for Colours and Fonts

`src/theme.ts` remains the **only** module in the application permitted to write a hex colour literal or font family name (`ADR-38-theme-delivery.md`). Every page emits a `<style>` element via `src/components/ThemeStyle.tsx` defining:

- The seven colour roles: `--elsa-background`, `--elsa-surface`, `--elsa-text`, `--elsa-text-muted`, `--elsa-accent`, `--elsa-accent-secondary`, `--elsa-danger`
- The four contrast/luminance derivations: `--elsa-on-accent`, `--elsa-on-accent-secondary`, `--elsa-on-danger`, `--elsa-scrim`
- The two font stacks: `--elsa-font-body`, `--elsa-font-heading`
- The background image properties: `--elsa-background-image`, `--elsa-background-image-opacity`

In the editor (`editor: true`), `src/theme.ts` emits the draft's Theme on `:root` and re-emits `DEFAULT_COLOURS` and `DEFAULT_FONT_STACK` on `[data-editor-ui]` (`ADR-180-editor-interface-not-themed.md`).

### 2.2 Derived Shades on `:root, [data-editor-ui]`

Every shade beyond the seven roles is computed in `src/app/[lang]/globals.css` exclusively with `color-mix()` and declared on **both** `:root` and `[data-editor-ui]` so editor panels never inherit derived colours computed against a dark or high-chroma draft Theme:

| CSS Variable | Formula | Purpose |
|---|---|---|
| `--rule` | `color-mix(in srgb, var(--elsa-text) 18%, transparent)` | Standard interactive border / divider |
| `--rule-soft` | `color-mix(in srgb, var(--elsa-text) 9%, transparent)` | Subtle structural hairline |
| `--wash` | `color-mix(in srgb, var(--elsa-accent) 14%, var(--elsa-background))` | Soft primary-accent tint |
| `--wash-secondary` | `color-mix(in srgb, var(--elsa-accent-secondary) 14%, var(--elsa-background))` | Soft secondary-accent tint (hover pills, active states) |
| `--wash-danger` | `color-mix(in srgb, var(--elsa-danger) 12%, var(--elsa-background))` | Soft danger tint (warning banners, destructive hover) |
| `--veil` | `color-mix(in srgb, var(--elsa-scrim) 72%, transparent)` | Modal/sheet backdrop scrim (never brightens a dark page) |
| `--accent-read` | `color-mix(in srgb, var(--elsa-accent) 45%, var(--elsa-text))` | Readable accent ink on `background`/`surface` |
| `--accent-secondary-read` | `color-mix(in srgb, var(--elsa-accent-secondary) 65%, var(--elsa-text))` | Readable secondary ink & keyboard focus ring |
| `--danger-read` | `color-mix(in srgb, var(--elsa-danger) 70%, var(--elsa-text))` | Readable danger ink |
| `--bezel-shell` | `color-mix(in srgb, var(--elsa-text) 4%, var(--elsa-background))` | Double-Bezel outer tray background |
| `--bezel-ring` | `color-mix(in srgb, var(--elsa-text) 10%, transparent)` | Double-Bezel outer hairline ring |
| `--bezel-highlight` | `color-mix(in srgb, var(--elsa-surface) 75%, transparent)` | Double-Bezel inner top specular hairline |
| `--elevation-soft` | Dual diffused scrim-mixed shadow (`18%` / `10%`) | Cards, popovers, floating toolbars |
| `--elevation-float` | Deep diffused scrim-mixed shadow (`26%` / `12%`) | Dialogs, sheets, alert modals |

### 2.3 Tailwind v4 `@theme inline` Contract

`src/app/[lang]/globals.css` bridges these variables into Tailwind utilities using `@theme inline` and resets Tailwind's built-in palette with `--color-*: initial;`:

- **Why `--color-*: initial;`:** Default Tailwind colours (`bg-white`, `text-slate-700`, `border-gray-200`, `bg-blue-600`) do not exist in generated utilities. Every V2 colour utility must be one of the semantic `elsa-*` tokens below (or `transparent` / `current`).
- **Why `@theme inline`:** Utility classes compile directly to `var(--elsa-*)` / `var(--rule)` rather than an intermediate `:root` alias. Therefore any Tailwind utility rendered inside `[data-editor-ui]` automatically resolves to the editor's isolated default palette, while the same primitive outside `[data-editor-ui]` renders in the Tree's Lab Theme.

| Tailwind Token | CSS Binding | Example Utilities |
|---|---|---|
| `elsa-bg` | `var(--elsa-background)` | `bg-elsa-bg`, `ring-offset-elsa-bg` |
| `elsa-surface` | `var(--elsa-surface)` | `bg-elsa-surface` |
| `elsa-text` | `var(--elsa-text)` | `text-elsa-text` |
| `elsa-text-muted` | `var(--elsa-text-muted)` | `text-elsa-text-muted` |
| `elsa-accent` | `var(--elsa-accent)` | `bg-elsa-accent`, `border-elsa-accent` |
| `elsa-accent-secondary` | `var(--elsa-accent-secondary)` | `bg-elsa-accent-secondary`, `ring-elsa-accent-secondary` |
| `elsa-danger` | `var(--elsa-danger)` | `bg-elsa-danger`, `border-elsa-danger` |
| `elsa-on-accent` | `var(--elsa-on-accent)` | `text-elsa-on-accent` |
| `elsa-on-accent-secondary` | `var(--elsa-on-accent-secondary)` | `text-elsa-on-accent-secondary` |
| `elsa-on-danger` | `var(--elsa-on-danger)` | `text-elsa-on-danger` |
| `elsa-scrim` | `var(--elsa-scrim)` | `bg-elsa-scrim` |
| `elsa-rule` | `var(--rule)` | `border-elsa-rule`, `ring-elsa-rule` |
| `elsa-rule-soft` | `var(--rule-soft)` | `border-elsa-rule-soft` |
| `elsa-wash` | `var(--wash)` | `bg-elsa-wash` |
| `elsa-wash-secondary` | `var(--wash-secondary)` | `bg-elsa-wash-secondary` |
| `elsa-wash-danger` | `var(--wash-danger)` | `bg-elsa-wash-danger` |
| `elsa-veil` | `var(--veil)` | `bg-elsa-veil` |
| `elsa-accent-read` | `var(--accent-read)` | `text-elsa-accent-read` |
| `elsa-accent-secondary-read` | `var(--accent-secondary-read)` | `text-elsa-accent-secondary-read`, `outline-elsa-accent-secondary-read` |
| `elsa-danger-read` | `var(--danger-read)` | `text-elsa-danger-read` |
| `elsa-bezel-shell` | `var(--bezel-shell)` | `bg-elsa-bezel-shell` |
| `elsa-bezel-ring` | `var(--bezel-ring)` | `ring-elsa-bezel-ring`, `border-elsa-bezel-ring` |
| `elsa-bezel-highlight` | `var(--bezel-highlight)` | `shadow-[inset_0_1px_0_var(--bezel-highlight)]` |
| `font-elsa-body` | `var(--elsa-font-body)` | `font-elsa-body` |
| `font-elsa-heading` | `var(--elsa-font-heading)` | `font-elsa-heading` |
| `rounded-bezel-outer` / `rounded-bezel-inner` | `1.75rem` / `1.375rem` | Double-Bezel cards and modals (`p-1.5`) |
| `rounded-panel-outer` / `rounded-panel-inner` | `1.25rem` / `0.875rem` | Compact Double-Bezel popovers & side panels (`p-1.5`) |
| `shadow-elsa-soft` / `shadow-elsa-float` | `var(--elevation-soft)` / `var(--elevation-float)` | Ambient diffused shadows |
| `ease-elsa` / `ease-elsa-tactile` | `cubic-bezier(0.32, 0.72, 0, 1)` / `cubic-bezier(0.2, 0.8, 0.2, 1)` | Fluid & tactile CSS transitions |

### 2.4 Cascade Layer Discipline

In `src/app/[lang]/globals.css`:

1. `@import "tailwindcss";` loads Tailwind's `theme`, `base` (Preflight), `components`, and `utilities` layers in order.
2. `@theme inline { ... }` registers ELSA tokens.
3. Base element defaults (`*, *::before, *::after`, `html, body`, `body`, `body::before`, `main`, `a`, `:focus-visible`) live in `@layer base` immediately after `@import "tailwindcss";` so they preserve V1 layout defaults while permitting `@layer utilities` classes on V2 primitives to override them cleanly.
4. Existing V1 semantic class selectors remain intact until Wave 1--3 issues migrate each screen.

## 3. Surface Architecture: Double-Bezel & Soft Structuralism

ELSA-Decisiontree V2 adopts a **Soft Structuralism** visual language tuned for multi-theme academic tools (working cleanly in both light editorial palettes and dark lab themes):

- **Double-Bezel (Nested Tray + Core):** Major surfaces (cards, dialogs, sheets, alert modals, explainer popovers) render inside a two-layer enclosure (`SurfaceBezel` or built into `DialogContent`, `AlertDialogContent`, `PopoverContent`):
  - **Outer Shell:** `bg-elsa-bezel-shell ring-1 ring-elsa-bezel-ring p-1.5 rounded-bezel-outer shadow-elsa-float` (or `rounded-panel-outer shadow-elsa-soft` for compact popovers).
  - **Inner Core:** `bg-elsa-surface rounded-bezel-inner border border-elsa-rule-soft shadow-[inset_0_1px_0_var(--bezel-highlight)]` (concentric radius: `outer - padding`, i.e. `1.75rem - 0.375rem = 1.375rem` and `1.25rem - 0.375rem = 0.875rem`).
- **Tactile Pill & Island Controls:** Primary navigation and CTA buttons use pill geometry (`rounded-full`) with tactile active compression (`active:scale-[0.98]`). Trailing directional icons on primary CTAs sit inside a subtle circular island wrapper (`Button`'s `trailingIcon` slot) rather than naked beside text.
- **No Harsh Shadows or Flat Gray Borders:** Drop shadows always mix from `--elsa-scrim` at low opacity (`shadow-elsa-soft`, `shadow-elsa-float`). Borders always use `--rule`, `--rule-soft`, or `--bezel-ring`.
- **Blur Performance Guardrail:** `backdrop-blur-md` / `backdrop-blur-xl` is restricted strictly to fixed modal/sheet backdrops and floating sticky chrome -- never applied to scrolling content containers or the infinite graph canvas.
- **Z-Index Layers:** Standardized systemic layers only (no arbitrary `z-[9999]`):
  - `z-10`: sticky/floating local controls
  - `z-30`: floating chrome bar / graph HUD
  - `z-40`: popovers, select dropdowns, comboboxes
  - `z-50`: modal backdrops, dialogs, sheets, alert dialogs
  - `z-60`: tooltips above modals

## 4. Typography and Iconography

### 4.1 Typography
- Body copy uses `font-elsa-body` (`var(--elsa-font-body)`), headings use `font-elsa-heading` (`var(--elsa-font-heading)`).
- No CSS file or component may reference `Inter`, `Roboto`, `Arial`, `Helvetica`, `Open Sans`, `system-ui`, or generic family keywords directly; font fallback resolution stays solely in `src/theme.ts`.
- Eyebrow labels (`Badge variant="eyebrow"`) use `text-[11px] uppercase tracking-[0.16em] font-medium`.

### 4.2 Ultra-Thin Stroke Iconography (`@phosphor-icons/react`)
- All UI icons are imported from `@phosphor-icons/react` (MIT, bundled inline SVG, zero external network fetches).
- Every icon defaults to `weight="light"` for crisp, technical ultra-thin strokes that harmonize with academic typography and light/dark themes.
- Decorative icons inside labelled buttons/badges must set `aria-hidden="true"`. Icon-only buttons (`size="icon"`) must provide `aria-label`.

## 5. Motion Choreography and Reduced Motion

All V2 motion primitives live in `src/components/ui/MotionPrimitives.tsx` on top of `motion/react`:

### 5.1 Spring and Easing Presets

| Preset | Parameters | Use Case |
|---|---|---|
| `ELSA_SPRINGS.tactile` | `{ type: 'spring', stiffness: 460, damping: 32, mass: 0.7 }` | Button press/release, Switch thumb, pill selection |
| `ELSA_SPRINGS.panel` | `{ type: 'spring', stiffness: 360, damping: 30, mass: 0.85 }` | Dialogs, Sheets, Popovers, Explainer cards |
| `ELSA_SPRINGS.fluid` | `{ type: 'spring', stiffness: 280, damping: 28, mass: 1 }` | `layoutId` segmented switches, Bubble-to-Graph transitions |
| `ELSA_SPRINGS.gentle` | `{ type: 'spring', stiffness: 210, damping: 26, mass: 1 }` | Staggered card lists, Overview tile reveals, Starting Page entrance |
| `ELSA_EASE.fluid` | `[0.32, 0.72, 0, 1]` | Non-spring opacity/colour fades, CSS `--ease-elsa` |
| `ELSA_EASE.tactile` | `[0.2, 0.8, 0.2, 1]` | Hover colour/border transitions, CSS `--ease-elsa-tactile` |

### 5.2 Hard Motion Rules
1. **GPU-Safe Only:** Animate exclusively `transform` (`x`, `y`, `scale`, `rotate`) and `opacity`. Never animate `top`, `left`, `width`, `height`, or `box-shadow` across frames.
2. **No Default Curves:** Never use CSS `linear` or `ease-in-out` for interactive UI transitions; use `ease-elsa`, `ease-elsa-tactile`, or `ELSA_SPRINGS`.
3. **Reduced Motion (`prefers-reduced-motion: reduce`):**
   - `MotionProvider` wraps `<MotionConfig reducedMotion="user">` so every `motion.*` transition automatically suppresses spatial movement when the user prefers reduced motion.
   - `globals.css` includes a `@media (prefers-reduced-motion: reduce)` rule collapsing CSS transition/animation durations on `.elsa-motion` primitives.

## 6. Owned UI Primitives Contract (`src/components/ui/`)

Every primitive in `src/components/ui/` follows three shared interface rules:
- Accepts standard HTML/Radix props plus `className` merged through `cn()`.
- Overlay/portal primitives (`DialogContent`, `SheetContent`, `AlertDialogContent`, `PopoverContent`, `TooltipContent`, `SelectContent`, `Combobox`) accept an optional `editorUi?: boolean` prop that sets `data-editor-ui=""` on the portaled surface so editor modals/dropdowns always stay in the default palette even when portaled to `document.body` outside the editor container (`ADR-180`).
- Zero hardcoded colours or fonts; every visual token comes from `@theme inline` (`elsa-*`).

| Module | Exported Symbols | Key Contract |
|---|---|---|
| `src/lib/cn.ts` | `cn` | `clsx` + `tailwind-merge` utility |
| `src/components/ui/Button.tsx` | `Button`, `buttonVariants` | Variants: `primary`, `secondary`, `outline`, `ghost`, `danger`; Sizes: `sm`, `md`, `lg`, `icon`; `asChild` via Radix `Slot`; optional `trailingIcon` circular island; tactile `active:scale-[0.98]` |
| `src/components/ui/Dialog.tsx` | `Dialog`, `DialogTrigger`, `DialogPortal`, `DialogOverlay`, `DialogContent`, `DialogHeader`, `DialogFooter`, `DialogTitle`, `DialogDescription`, `DialogClose`, `Sheet`, `SheetTrigger`, `SheetContent`, `SheetClose` | Double-Bezel modal & side-drawer (`side="right" \| "left" \| "bottom"`); `--veil` backdrop; Phosphor `X` light close button; focus-trapped; Escape & outside-click dismissal; `editorUi` portal isolation |
| `src/components/ui/AlertDialog.tsx` | `AlertDialog`, `AlertDialogTrigger`, `AlertDialogPortal`, `AlertDialogOverlay`, `AlertDialogContent`, `AlertDialogHeader`, `AlertDialogFooter`, `AlertDialogTitle`, `AlertDialogDescription`, `AlertDialogAction`, `AlertDialogCancel` | Dedicated confirmation modal for destructive editor/admin confirmations (unpublish, delete Tree/step/side-bubble/Lab); Double-Bezel surface; explicit action/cancel focus order; `editorUi` support *(note: cross-tree navigation is seamless in V2.1 and no longer uses `AlertDialog`)* |
| `src/components/ui/Popover.tsx` | `Popover`, `PopoverTrigger`, `PopoverAnchor`, `PopoverContent`, `PopoverClose` | Compact Double-Bezel floating surface for Explainers, filter menus, and node metadata; collision-aware positioning; `editorUi` support |
| `src/components/ui/Tooltip.tsx` | `TooltipProvider`, `Tooltip`, `TooltipTrigger`, `TooltipContent` | Crisp accessible hint bubble using `bg-elsa-text text-elsa-bg` (high contrast in both light and dark Themes); `editorUi` support |
| `src/components/ui/Input.tsx` | `Input`, `Textarea` | Theme-aware text entry with `border-elsa-rule`, `bg-elsa-surface`, `text-elsa-text`, `placeholder:text-elsa-text-muted`, `aria-invalid` danger ring |
| `src/components/ui/Badge.tsx` | `Badge`, `badgeVariants` | Variants: `default`, `accent`, `secondary`, `outline`, `danger`, `eyebrow`; pill shape |
| `src/components/ui/ScrollArea.tsx` | `ScrollArea`, `ScrollBar` | Radix ScrollArea with `overscroll-behavior: contain` and thin `--rule` / `--elsa-accent-secondary` thumb; ready for bounded Bubble description & relation scrolling (#287) |
| `src/components/ui/Select.tsx` | `Select`, `SelectGroup`, `SelectValue`, `SelectTrigger`, `SelectContent`, `SelectItem`, `SelectLabel`, `SelectSeparator`, `Combobox` | Accessible Radix Select plus a Kibo-inspired searchable `Combobox` (Popover + keyboard-navigable listbox, zero extra deps) for Lab/tag/font pickers; `editorUi` support |
| `src/components/ui/Switch.tsx` | `Switch` | Accessible Radix toggle using `bg-elsa-accent-secondary` checked track and crisp `bg-elsa-surface` thumb |
| `src/components/ui/Slider.tsx` | `Slider` | Accessible Radix range input using `bg-elsa-accent-secondary` active track and elevated thumb (for Theme opacity & Fourier seed controls) |
| `src/components/ui/MotionPrimitives.tsx` | `MotionProvider`, `ELSA_SPRINGS`, `ELSA_EASE`, `SurfaceBezel`, `FluidPanel`, `TactileButton`, `StaggerList`, `StaggerItem` | Root `<MotionConfig reducedMotion="user">`, reusable Double-Bezel container, animated panel entrance, tactile spring button wrapper, and staggered list container/item |
| `src/components/ui/index.ts` | Barrel re-export | Single import surface for Wave 1--3 feature modules |

## 7. Selective MIT Cherry-Pick Policy

Wave 1--3 issues may incorporate focused MIT-licensed patterns from:
- **Kibo UI:** Functional shadcn-compatible widgets (e.g. Lab/collaboration logo file dropzone in #285, multi-select filter comboboxes).
- **Magic UI:** Subtle, restrained MIT accents (e.g. optional shimmer/beam on a Tree Starting Page primary CTA in #289 or cross-tree portal indicator in #288).

Every cherry-picked pattern must satisfy four gates before merge:
1. **MIT-only source:** No paid Pro templates, no proprietary licences.
2. **Owned in `src/components/ui/`:** Copied and adapted into this repo with zero third-party styling runtime.
3. **100% `--elsa-*` tokens:** Every colour/gradient/shadow rewritten via `elsa-*` or `color-mix()`.
4. **Reduced-motion safe:** Continuous decorative animations stop completely under `prefers-reduced-motion: reduce`.

## 8. Accessibility and WCAG 2.2 AA Contrast

- **Contrast floor:** `src/contrast.ts` remains the single mathematical definition (`>= 4.5:1` for `text` and `text-muted` on `background` and `surface`; `>= 3:1` for large/interactive `on-accent-secondary` on `accent-secondary`).
- **On-fill contrast:** Filled buttons and badges always pair `bg-elsa-accent` with `text-elsa-on-accent`, `bg-elsa-accent-secondary` with `text-elsa-on-accent-secondary`, and `bg-elsa-danger` with `text-elsa-on-danger`.
- **Keyboard focus:** Every interactive primitive renders a visible `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-elsa-accent-secondary-read` ring.
- **No external requests:** Zero external font/icon/script URLs anywhere in `src/` or `globals.css`.

## 9. Prevention Hierarchy & Automated Verification

| Invariant | Prevention Layer | Automated Gate |
|---|---|---|
| No raw Tailwind palette colours (`bg-white`, `text-gray-500`, etc.) | **Architecture** (`--color-*: initial;` in `@theme inline`) + **Lint/Test** | `tests/design-system.test.tsx` rejects forbidden palette utilities and names the exact `elsa-*` replacement |
| No colour literals or hardcoded font names in `globals.css` | **Test** | `tests/stylesheet.test.ts` |
| Every `var(--elsa-*)` read in CSS is emitted by `src/theme.ts` | **Test** | `tests/stylesheet.test.ts` |
| Zero external CDN font/icon/script fetches | **Architecture** (bundled `@phosphor-icons/react`, local `/theme/` fonts) + **Test** | `tests/design-system.test.tsx` + `tests/browser/theme.spec.ts` |
| `[data-editor-ui]` isolation across Tailwind utilities & portaled overlays | **Architecture** (`@theme inline` + `editorUi` prop) + **DOM Test** | `tests/design-system.test.tsx` |
| `prefers-reduced-motion` respected by all motion primitives | **Architecture** (`MotionProvider` -> `<MotionConfig reducedMotion="user">`) + **DOM Test** | `tests/design-system.test.tsx` |
| Header contains zero back arrows; outer-right Logout uses danger tokens | **Architecture** (`<SiteHeader />` slot structure) + **DOM Test** | `tests/header-navigation.test.tsx` (#310) |
| External cross-tree links render in target Tree's validated `ExternalThemePreview` tokens | **Architecture** (`externalThemePreview()` sink in `src/theme.ts`) + **Type** (`GraphTopologyExternalTarget` union) | `tests/theme.test.ts` + #309 Playwright tests |

## 10. V2.1 Consistent Header, Back Button & Universal Start-Page-Grade Surface Standards (#306, #310, #313)

V2.1 closes the remaining visual gap between the Starting Page (`StartPage.tsx` / `StartPageCover.tsx`) and every other surface in the application, guaranteeing one cohesive, Start-Page-grade aesthetic across public, admin, account, labs, login, and editor routes.

### 10.1 Unified Thicker Header (`ADR-306-consistent-header-and-back-navigation.md`)

Every route (`/`, `/<tree-id>`, `/<tree-id>/<node-id>`, `/admin`, `/admin/account`, `/admin/accounts`, `/admin/labs`, `/admin/new`, `/admin/trees/*`, `/admin/preview/*`, and `<LoginPage />`) shares one unified header shell:

- **Dimensions & Surface:** Minimum height `64px` (`min-h-16`) on desktop (`>= 640px`) and `56px` (`min-h-14`) on mobile (`< 640px`); `sticky top-0 z-30 bg-elsa-bg/92 backdrop-blur-md border-b border-elsa-rule-soft px-5 sm:px-6 lg:px-8`.
- **Palette Isolation:** Admin, Editor, Preview chrome controls, and Login headers carry `data-editor-ui=""` (always default palette); public Tree headers inherit the Tree's `--elsa-*` tokens.
- **Top-Left Clickable Brand (`data-brand-home=""`):** Displays `ELSA Decisiontree` (`chrome.brandTitle`) linking cleanly to the main public overview page (`/` with non-default chrome `?lang`). Contains **zero** back arrow. On Tree pages, a subtle vertical hairline separates the brand link from the Tree's `<Logo />` / Tree title.
- **No View-Mode Toggle:** The header never contains a Bubble View / Graph View segmented toggle (`ADR-281-graph-topology-and-picker-api.md`).
- **Authenticated Control Order & Outer-Right Coloured Logout (`data-logout-button=""`):**
  - Order left-to-right: `[Brand (+ Tree Logo)]` ... `[LanguageSwitch] [SaveIndicator (Editor)] [Admin Nav: Editor/Dashboard (-> /admin, visible to ALL signed-in accounts including non-admins), Account, (admin-only: Accounts, Labs), Website (-> /)] [LogoutButton]`.
  - `<LogoutButton />` is ALWAYS the **outermost right-edge element** whenever signed in, styled as a distinct danger-tinted tactile pill (`rounded-full px-3.5 py-1.5 bg-elsa-wash-danger border border-elsa-danger/35 text-elsa-danger-read hover:bg-elsa-danger hover:text-elsa-on-danger hover:border-elsa-danger active:scale-[0.98]`) with Phosphor `SignOut` (`weight="light"`, `aria-hidden="true"`).

### 10.2 Separate Page Top-Left Context-Aware Back Button (`<PageBackButton />`)

- Placed **outside `<header>`** at the **page top-left** inside the page content/canvas area (`data-page-back=""`) on all sub-pages (absent on `/` and `/admin` root dashboards).
- Styled as a clean Start-Page-grade tactile pill (`rounded-full border border-elsa-rule bg-elsa-surface/95 px-3.5 py-1.5 text-sm font-medium text-elsa-text shadow-elsa-soft hover:bg-elsa-wash-secondary hover:border-elsa-accent-secondary/40 active:scale-[0.98]`) with Phosphor `ArrowLeft` (`weight="light"`, `aria-hidden="true"`).
- Destination computed exclusively by `resolvePageBackTarget()` (`src/navigation/back-context.ts`) — preserves editor/admin context and never kicks editor or `/admin/account` users back to the public website.

### 10.3 Universal Start-Page-Grade Surface Contracts (#313)

Every surface below must match the Starting Page's visual craft (Double-Bezel elevated enclosures, generous typography & whitespace, tactile pills, Phosphor `weight="light"` iconography, `ELSA_SPRINGS` physics under `<MotionConfig reducedMotion="user">`, and 100% `elsa-*` semantic tokens):

| Surface | Target Modules | Mandatory V2.1 Visual Contract |
|---|---|---|
| **Login Window** | `LoginPage.tsx`, `LoginForm.tsx` | Centred Double-Bezel card (`SurfaceBezel`, `rounded-bezel-outer` + `rounded-bezel-inner` with inset `--bezel-highlight`), eyebrow `Badge variant="eyebrow"`, editorial `font-elsa-heading` display title, owned `Input` primitives with crisp focus rings, inline `role="alert"` danger wash banner (`bg-elsa-wash-danger border-elsa-danger/30 text-elsa-danger-read`), full-width tactile primary `Button`, calm helper text below card, `FluidPanel` entrance. |
| **Editor Side Panels & Sheets** | `Panel.tsx`, `ThemePanel.tsx`, `Todo.tsx`, `ExplainerSheet.tsx`, `AttachSheet.tsx`, `RelationChooserSheet.tsx`, `PanelLogoSection.tsx` | Cohesive Double-Bezel containers (`rounded-panel-outer` / `rounded-panel-inner`), section eyebrow headers with `border-elsa-rule-soft` dividers, owned `Button`, `Input`, `Textarea`, `Select`, `Switch`, `Slider`, `Badge`, `ScrollArea`, `Sheet` primitives, `ELSA_SPRINGS.panel` transitions, Phosphor `weight="light"` icons, and strict `[data-editor-ui]` isolation (inline and on every portaled sheet/popover via `editorUi={true}`). |
| **Admin Forms & Lists** | `NewTreeForm.tsx`, `AccountForms.tsx`, `AccountsList.tsx`, `LabsList.tsx` | Structured page header band (`font-elsa-heading` + primary action `Button`), Double-Bezel card containers (`SurfaceBezel`), crisp table/card rows with `--rule-soft` hairlines and subtle hover washes (`bg-elsa-wash-secondary/40`), semantic status `Badge` pills, zero unstyled raw browser form controls or flat V1 borders. |
| **Individual Tree Bubbles & Overlays** | `Bubble.tsx`, `BubbleShape.tsx`, `Sheet.tsx`, `Explainer.tsx` | Layered Double-Bezel-inspired rim elevation on both classic circular Bubbles and Fourier SVG contours (soft outer `--bezel-ring` halo + crisp `--elsa-surface` core + `--elevation-float` shadow from `--elsa-scrim`), clear editorial hierarchy across the V2.1 three-zone interior (compact top image+title, expanded `flex-1 min-h-0` middle scrollable text box with subtle overflow fades, bottom-pinned Sources), polished Side-Bubble Overlays and portalled Explainer cards, verified for WCAG 2.2 AA contrast across both light and dark Lab Themes. |
| **External Cross-Tree Links & Portals** | `RelationTray.tsx`, `SpatialTreeCanvas.tsx` / `GraphCanvas.tsx` | Styled in the **target external Tree's own colour scheme** via scoped inline CSS variables (`--ext-bg`, `--ext-surface`, `--ext-text`, `--ext-accent`, `--ext-accent-secondary`, `--ext-on-accent`, `--ext-on-accent-secondary`) emitted exclusively by `externalThemePreview()` in `src/theme.ts`, visibly showing the target Tree's localised title + `ArrowSquareOut` (`weight="light"`), with WCAG 2.2 AA contrast preserved independently of the source Tree's palette. |
