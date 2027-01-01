# ADR-306-consistent-header-and-back-navigation: unified thicker Start-Page-grade Header, clickable `ELSA Decisiontree` brand link, outer-right danger-tinted Logout, and separate page top-left context-aware Back button

- Status: ACCEPTED (frozen) — 2027-01-01
- Issue: #306 — V2.1 Architecture: Overwrite conflicting ADRs for Unified Spatial Canvas, bigger Node interior, seamless theme-coloured cross-tree links, and consistent Header
- Specs: `docs/specs/application.md` Sections 3.2, 4.6, 12, 13, `docs/specs/design-system.md` Sections 3, 6, 9, 10
- Built by: #310 (unified thicker Header across all public/admin/editor/preview/login routes, outer-right coloured Logout, non-admin `/admin/account` return to `/admin`, `src/navigation/back-context.ts` + `<PageBackButton />`), #313 (universal Start-Page-grade styling across Login, Editor side panels & sheets, Admin forms, and Tree Bubbles)

## Context

Testing ELSA-Decisiontree V2 live exposed four interrelated header and navigation defects across the public site, admin area, account pages, and Editor:

1. **Inconsistent, thin headers:** The Starting Page (`StartPage.tsx`) achieved a spacious, elevated header bar (`bg-elsa-bg/92 backdrop-blur-md`), whereas the public Overview (`/`), Node pages, Login, `/admin`, `/admin/account`, `/admin/accounts`, `/admin/labs`, `/admin/new`, and the Editor still rendered thin, visually uneven V1 bars.
2. **Back arrow crammed inside the header logo & wrong destination:** `<BackToOverview />` sat jammed inside `.page-brand` right beside `<Logo />` or the site title. Visually it collided with the brand mark, and functionally it hardcoded a static overview link that frequently kicked editor/account users back to the public website instead of returning them to the actual previous page/context they navigated from.
3. **Non-admin users trapped on `/admin/account`:** Because `AdminChrome` only showed `Accounts` and `Labs` for administrators and offered no explicit `/admin` dashboard link inside `.admin-nav`, a non-admin creator visiting `/admin/account` lacked an obvious, intuitive path back to `/admin`.
4. **Logout buried in the middle of header controls:** In `AdminChrome.tsx`, `<LogoutButton />` sat inside `<nav className="admin-nav">` *before* the `Website` link and looked visually identical to ordinary navigation links instead of standing out clearly at the **outer right edge** of the header.

## Decision

### 1. One Consistent Thicker Start-Page-Grade Header Across Every Route (`<SiteHeader />` seam)

Harmonize all headers across public Overview (`/`), Starting Page (`/<tree-id>`), Unified Spatial Canvas (`/<tree-id>/<node-id>`), Admin Dashboard (`/admin`), Account (`/admin/account`), Accounts (`/admin/accounts`), Labs (`/admin/labs`), New Tree (`/admin/new`), Tree Editor (`/admin/trees/*`), Hidden Tree Preview (`/admin/preview/*`), and Login (`<LoginPage />` / `/login`):

- **Consistent dimensions & elevation:**
  - Minimum height **`64px` (`min-h-16`)** on desktop (`>= 640px`) and **`56px` (`min-h-14`)** on mobile (`< 640px`).
  - Sticky top band (`sticky top-0 z-30`), translucent backdrop (`bg-elsa-bg/92 backdrop-blur-md`), crisp lower structural hairline (`border-b border-elsa-rule-soft`), generous horizontal padding (`px-5 sm:px-6 lg:px-8`).
  - **Editor palette isolation preserved:** Every `/admin/**`, Editor, and Login header carries `data-editor-ui=""` so controls always render in the crisp default admin palette regardless of any draft Tree's Theme; public Tree headers inherit the Tree's `--elsa-*` Theme tokens.
- **Top-left clickable brand link — ZERO back arrow inside `<header>`:**
  - Remove `<BackToOverview />` from `.page-brand` and `<header>` on every route in the application.
  - Top-left ALWAYS renders a clean clickable brand link (`<a href={overviewHref(chromeLang)} data-brand-home="">`) showing the canonical brand title **`ELSA Decisiontree`** (`chrome.brandTitle`, distinct from `chrome.siteTitle` used for `<title>` and `llms.txt` H1 so existing findability contracts remain byte-identical).
  - Clicking `ELSA Decisiontree` always routes cleanly to the **main public overview page** (`/` with non-default `?lang`).
  - On Tree pages (`/<tree-id>`, `/<tree-id>/<node-id>`, `/admin/trees/*`, `/admin/preview/*`), the Tree's own `<Logo />` / Tree title sits cleanly to the right of a subtle vertical hairline divider beside the clickable `ELSA Decisiontree` brand link, preserving `ADR-38` Tree logo attribution without crowding the home link.
- **Consistent left-to-right control order & non-admin `/admin` link:**
  - **Public Overview (`/`):** `[ELSA Decisiontree -> /]` ... `[LanguageSwitch] [Editor -> /admin]`
  - **Public Tree (`/<tree-id>`, `/<tree-id>/<node-id>`):** `[ELSA Decisiontree -> /] | [Tree Logo/Title]` — `[Authors]` ... `[LanguageSwitch] [ShareButton] [Editor -> /admin]` *(NO Bubble/Graph mode toggle!)*
  - **Login (`<LoginPage />`):** `[ELSA Decisiontree -> /]` ... `[LanguageSwitch] [Website -> /]`
  - **Authenticated Admin (`/admin`, `/admin/account`, `/admin/accounts`, `/admin/labs`, `/admin/new`):**
    `[ELSA Decisiontree -> /]` ... `[LanguageSwitch] [Nav: Editor/Dashboard (-> /admin, visible to BOTH admin and non-admin accounts, aria-current="page" when active), Account (-> /admin/account), (admin-only: Accounts, Labs), Website (-> /)] [LogoutButton (OUTER RIGHT EDGE)]`
  - **Tree Editor (`/admin/trees/<tree-id>/**`):**
    `[ELSA Decisiontree -> /] | [Draft Tree Logo/Title]` ... `[LanguageSwitch] [SaveIndicator] [Nav: Editor/Dashboard (-> /admin), Account (-> /admin/account), (admin-only: Accounts, Labs)] [LogoutButton (OUTER RIGHT EDGE)]` *(NO Bubble/Graph mode toggle!)*
  - **Hidden Tree Preview (`/admin/preview/<tree-id>/**`):**
    `[ELSA Decisiontree -> /] | [Draft Tree Logo/Title]` — `[Authors]` ... `[LanguageSwitch] [Back to editor (-> /admin/trees/...)] [LogoutButton (OUTER RIGHT EDGE)]`
- **Distinct outer-right coloured Logout button (`data-logout-button=""`):**
  - Whenever an account is signed in, `<LogoutButton />` is architecturally rendered as the **final element in `<header>`** (outer right edge — never followed by `Website` or any other link).
  - Styled exclusively through semantic ELSA tokens (zero hardcoded hex):
    `bg-elsa-wash-danger border border-elsa-danger/35 text-elsa-danger-read hover:bg-elsa-danger hover:text-elsa-on-danger hover:border-elsa-danger` as a tactile rounded pill (`rounded-full px-3.5 py-1.5 text-sm font-medium inline-flex items-center gap-1.5 active:scale-[0.98]`) paired with Phosphor `SignOut` (`weight="light"`, `aria-hidden="true"`).
  - Passes WCAG 2.2 AA contrast (`>= 4.5:1`) in both resting and hover states via `src/theme.ts` (`--danger-read` on `--wash-danger`, `--elsa-on-danger` on `--elsa-danger`).
  - Remains a `<button type="button">` posting `POST /admin/api/logout` (preserving CSRF & no-GET-mutation security invariants).

### 2. Separate Context-Aware Back Button in Page Top-Left (`src/navigation/back-context.ts` + `src/components/PageBackButton.tsx`)

- **Placement (unambiguous):**
  - Rendered **outside `<header>`**, anchored cleanly in the **page top-left** inside the page content/canvas area (`data-page-back=""`) — never embedded inside `<header>` and never placed at the top-right where Logout sits.
  - Omitted on top-level root entry pages (`/` public Overview and `/admin` dashboard when visited directly).
  - Present on all sub-pages: Starting Page (`/<tree-id>`), Public Tree Spatial Canvas (`/<tree-id>/<node-id>`), `/admin/account`, `/admin/accounts`, `/admin/labs`, `/admin/new`, `/admin/trees/*`, and `/admin/preview/*`.
- **Deep Pure Context-Resolution Module (`src/navigation/back-context.ts`):**
  Centralizes all back-target sanitization and context resolution behind one narrow, unit-testable seam (high **depth** and **locality**):
  ```ts
  export type RouteContext = 'public' | 'admin' | 'editor' | 'preview'

  export interface BackResolutionInput {
    readonly currentPath: string
    readonly fromParam?: string | null
    readonly referrerPath?: string | null
    readonly fallbackHref: string
    readonly fallbackLabel: string
    readonly context: RouteContext
  }

  export interface ResolvedBackTarget {
    readonly href: string
    readonly ariaLabel: string
    readonly source: 'from-param' | 'referrer' | 'fallback'
  }

  export function sanitizeReturnPath(raw: string | null | undefined): string | null
  export function withFromParam(targetHref: string, currentPath: string): string
  export function resolvePageBackTarget(input: BackResolutionInput): ResolvedBackTarget
  ```
- **Security & Open-Redirect Prevention (Prevention Hierarchy: Architecture & Types):**
  - `sanitizeReturnPath` accepts ONLY single-leading-slash relative paths (`/[^/\\]...`), rejecting protocol URLs (`http:`, `https:`, `javascript:`), protocol-relative URLs (`//evil.example`), backslashes, control characters, and `/admin/api/**` endpoints.
  - **Self-loop rejection:** Rejects candidates whose pathname equals `currentPath`'s pathname, so toggling `?lang=en` <-> `?lang=nl` on `/admin/account` NEVER traps the Back button in an infinite loop on `/admin/account`.
  - **Context-boundary preservation (fixes the "kicked back to public site" bug):**
    - On `context: 'admin' | 'editor'` routes (`/admin/account`, `/admin/accounts`, `/admin/labs`, `/admin/new`, `/admin/trees/*`), `resolvePageBackTarget` accepts `fromParam` / `referrerPath` ONLY when the candidate stays within `/admin/**` (excluding `/admin/api/**` and `/admin/preview/**` unless explicitly passed as `from`). Thus an editor or non-admin user clicking `Account` from `/admin/trees/<id>/<node>` returns straight to `/admin/trees/<id>/<node>`; clicking from `/admin` returns to `/admin`; and opening `/admin/account` directly (or from an external/public referrer) falls back deterministically to `/admin` — **never** kicking them out to the public website `/`.
    - On `context: 'preview'` (`/admin/preview/<tree>/**`), fallback is always the exact corresponding Editor step (`/admin/trees/<tree>/**`).
    - On `context: 'public'` (`/<tree-id>`, `/<tree-id>/<node-id>`), `PageBackButton` prioritizes live `?trail=` ancestor (for Tree Nodes) -> Starting Page (when at `root` and `startPage` is enabled) -> validated public `fromParam` / `referrerPath` (preserving Overview discovery query params like `/?lab=...&q=...`!) -> `/` Overview fallback. Public routes never read cookies or link to `/admin/**`.
- **Deterministic Propagation & Progressive Enhancement:**
  - Admin/Editor header links to sub-pages (`Account`, `Accounts`, `Labs`, `New tree`, `Preview`) append `?from=<encoded-currentPath>` via `withFromParam` so context survives page loads, language switches, and zero-JavaScript browsers deterministically.
  - `<PageBackButton />` renders a semantic `<a href={resolved.href} data-page-back="">` pill with Phosphor `ArrowLeft` (`weight="light"`, `aria-hidden="true"`) and localised `chrome.back` (`"Back"` / `"Terug"`) + contextual `aria-label`. Never relies on fragile blind `window.history.back()`.

### 3. Universal Start-Page-Grade Surface Polish (`docs/specs/design-system.md` Section 10)

Extend the Starting Page's visual craft (Double-Bezel elevated enclosures, generous typography & whitespace, tactile pills, Phosphor `weight="light"` iconography, `ELSA_SPRINGS` motion with `<MotionConfig reducedMotion="user">`) uniformly to:
- **Login window** (`LoginPage.tsx`, `LoginForm.tsx`)
- **Editor side panels, Theme panel, To-do panel, and Sheets** (`Panel.tsx`, `ThemePanel.tsx`, `Todo.tsx`, `ExplainerSheet.tsx`, `AttachSheet.tsx`, `RelationChooserSheet.tsx`, `PanelLogoSection.tsx`) — strictly keeping `[data-editor-ui]` isolated in the default palette
- **Admin forms & management lists** (`NewTreeForm.tsx`, `AccountForms.tsx`, `AccountsList.tsx`, `LabsList.tsx`)
- **Individual Tree Bubbles & Side-Bubble Overlays** (`Bubble.tsx`, `BubbleShape.tsx`, `Sheet.tsx`, `Explainer.tsx`) — preserving full per-Tree `--elsa-*` theming and WCAG AA contrast across light & dark Lab themes.

### 4. Prevention Hierarchy Guards

- **Architecture:** `<SiteHeader />` renders `<LogoutButton />` strictly as the final slot outside `<nav>`, making misplaced Logout buttons unconstructable; `<SiteHeader />` exposes no slot for a back arrow, making back-arrow-in-logo unconstructable.
- **Types:** `RouteContext = 'public' | 'admin' | 'editor' | 'preview'` enforces context-aware fallback typing at compile time.
- **Automated Unit & DOM Guards (`#310`):**
  - `tests/back-context.test.ts` proves `sanitizeReturnPath` rejects open redirects (`//evil.com`, `https://evil.com`, `javascript:alert(1)`, `/admin/api/logout`), rejects language-toggle self-loops, preserves `/admin/trees/<id>/<node>` return paths from `/admin/account`, and never kicks `/admin/**` users to `/`.
  - `tests/header-navigation.test.tsx` asserts across every route's header markup that: (a) `<header>` contains zero `[data-page-back]` / `.back-to-overview` elements, (b) `[data-brand-home]` links to `/`, (c) every authenticated header places `[data-logout-button]` as the final focusable control with danger-tinted tokens, and (d) non-admin `/admin/account` includes an explicit `/admin` link in the header AND a page top-left `[data-page-back]` pointing to `/admin` (or prior `/admin/trees/*` path).

## Alternatives rejected

- **Using `window.history.back()` inside `<PageBackButton />`.** Rejected because `window.history.back()` breaks on direct links / new tabs, can navigate off-site to an external search engine, and loops back through `?lang=en` <-> `?lang=nl` toggles instead of returning to the previous page/context.
- **Keeping the back arrow inside `<header>` on the far left and moving the logo right.** Rejected because the project owner explicitly requested removing the back arrow from inside the header logo, keeping top-left of the header strictly as the clickable brand title (`ELSA Decisiontree`), and placing a separate Back button cleanly in the page top-left outside the header.
- **Making `ELSA Decisiontree` link to `/admin` on admin pages and `/` on public pages.** Rejected because a brand mark whose destination silently changes depending on the route violates user predictability; keeping `ELSA Decisiontree` consistently linked to `/` while providing an explicit `Editor` (`/admin`) nav link in every authenticated header + context-aware Back button makes both destinations crystal clear.
- **Renaming `chrome.siteTitle` directly to `"ELSA Decisiontree"` everywhere.** Rejected because existing findability contracts (`llms.txt` H1 `# ELSA decision trees` and `<title>` in `en`/`nl`) depend on `siteTitle`; introducing `chrome.brandTitle` (`"ELSA Decisiontree"`) keeps the header brand mark uniform without breaking findability tests.

## Consequences

- **#310** implements `src/navigation/back-context.ts`, `src/components/PageBackButton.tsx`, the unified thicker Start-Page-grade header across every public/admin/editor/preview/login route, outer-right danger-tinted `<LogoutButton />`, explicit `/admin` navigation for non-admin users, and unit + Playwright tests (updating superseded V1/V2 header-bar assertions in their own clean commit while preserving every auth/CSRF/session test).
- **#313** elevates Login, Editor side panels & sheets, Admin forms, and Individual Tree Bubbles to the exact Start-Page-grade design language frozen in `docs/specs/design-system.md` Section 10.
