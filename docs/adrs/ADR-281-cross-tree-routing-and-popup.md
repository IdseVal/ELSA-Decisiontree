# ADR-281-cross-tree-routing-and-popup: seamless cross-tree navigation, target-Tree colour-scheme styling, query-based cross-tree Trail, and graceful unavailable-target handling

- Status: ACCEPTED (frozen — overwritten for V2.1 by issue #306) — 2027-01-01
- Issue: #306 — V2.1 Architecture: Overwrite conflicting ADRs for Unified Spatial Canvas, bigger Node interior, seamless theme-coloured cross-tree links, and consistent Header *(supersedes the V2 confirmation popup from #281)*
- Specs: `docs/specs/application.md` Sections 3.2, 4.4, 5.1, 5.3, 10, 17
- Built by: #284 (URL trail parser/formatter & `Store.resolveCrossTreeTarget`), #309 (retire `<CrossTreeConfirmDialog />`, add `ExternalThemePreview` to `Store` & `GraphTopology`, style external links/portals in target Tree's palette, update formal model), #311 (unified spatial canvas external portal rendering & seamless navigation)

## Context

In Version 2 (`#281`, `#287`, `#288`), clicking an outgoing relation targeting another creator's published Tree (`<tree-id>:<node-id>`) opened `<CrossTreeConfirmDialog />` (*"You will move to a different decision tree..."*) before navigating, while the relation button itself was painted in the *source* Tree's palette.

After testing V2 live, the project owner decided that the confirmation popup adds unnecessary friction and interrupts the flow of exploring interconnected ELSA knowledge graphs. For **V2.1**, cross-tree transitions MUST be **completely seamless (no confirmation popup)**, while visual signposting moves directly onto the control itself: **every external cross-tree relation button and Spatial Canvas portal is styled in the target external Tree's own colour scheme and displays the target Tree's localised name**, so visitors recognize immediately before clicking that a link leads into another Tree — while keeping seamless back-navigation via `?trail=` and resilient unavailable-target handling.

Three non-negotiable architectural and privacy invariants remain strictly enforced:
1. **Zero-cookie stateless cross-tree back-navigation:** Public routes never set cookies or read admin sessions; cross-tree Trail lives in `?trail=` with a hard FIFO cap (`MAX_TRAIL_ENTRIES = 50`).
2. **Independent publication lifecycles & live-availability TOCTOU safety:** Another creator may unpublish or delete their Tree at any moment — before page render, between page render and click, or while sitting inside the reader's Trail. Clicking a link whose target became unpublished mid-session must never land the reader on a 404.
3. **Zero hidden-Tree existence oracles and zero colour/CSS injection:** Hidden drafts, refused Trees, and nonexistent Trees return identical unavailable responses with zero leaked titles or Theme colours; every target colour emitted to the browser passes through `src/theme.ts`'s strict hex sink validator and WCAG contrast calculator.

## Decision

1. **Retire `<CrossTreeConfirmDialog />` completely (seamless single-click cross-tree jump).**
   - Delete `src/components/CrossTreeConfirmDialog.tsx` and remove the obsolete popup chrome keys (`crossTreeConfirmTitle`, `crossTreeConfirmBody`, `crossTreeContinue`) from `src/chrome.ts`.
   - Retain `crossTreeUnavailable` (`"External tree unavailable"` / `"Externe boom niet beschikbaar"`) and `crossTreeRelationHint` (`"Opens another decision tree: ${targetTreeTitle}"` / `"Opent een andere beslisboom: ${targetTreeTitle}"`).
   - Clicking any **available** external cross-tree relation button or Spatial Canvas portal navigates **immediately and seamlessly** (zero confirmation dialog):
     1. Performs a lightweight live-availability re-check against the target Tree's public topology endpoint (`GET /<targetTreeId>/graph.json`) to guard against mid-session unpublish TOCTOU races between render and click. If the target became unavailable, navigation aborts safely in place and the button/portal updates immediately to the disabled `crossTreeUnavailable` state with zero state mutation and zero 404.
     2. Pushes `<currentTreeId>:<currentNodeId>` onto `?trail=` (evicting index `0` if length exceeds `MAX_TRAIL_ENTRIES = 50`).
     3. Negotiates target language (preserving current `lang` if declared by the target Tree, omitting `?lang` if it equals target `defaultLanguage` or falling back to target `defaultLanguage`).
     4. Navigates directly to `/<targetTreeId>/<targetNodeId>?trail=<updatedTrail>` in the target Tree's Theme and focused Spatial Canvas state.

2. **Freeze the safe public `ExternalThemePreview` contract derived through `src/theme.ts` (Prevention Hierarchy: Architecture & Types).**
   - Define `ExternalThemePreview` in `src/tree/types.ts`:
     ```ts
     export interface ExternalThemePreview {
       readonly background: string
       readonly surface: string
       readonly text: string
       readonly accent: string
       readonly 'accent-secondary': string
       readonly onAccent: string
       readonly onAccentSecondary: string
     }
     ```
   - Export one single pure derivation seam `externalThemePreview(theme: Theme | undefined): ExternalThemePreview` from `src/theme.ts`. It validates each colour role (`background`, `surface`, `text`, `accent`, `accent-secondary`) against the sink hex regex `/^#[0-9a-f]{6}$/` with fallback to `DEFAULT_COLOURS`, and computes WCAG-compliant `onAccent = readableOn(palette.accent, palette)` and `onAccentSecondary = readableOn(palette['accent-secondary'], palette)`. No other module may hardcode fallback hex colours or duplicate contrast math.
   - Extend `CrossTreeResolution` (`status: 'available'`) and narrow `GraphTopologyExternalTarget` into a strict discriminated union on `status: 'available' | 'unavailable'` so an available external target **always** carries `themeColours: ExternalThemePreview`, `treeTitle`, `nodeTitle`, `languages`, and `defaultLanguage`, while an unavailable target carries **none** of them:
     ```ts
     export type CrossTreeResolution =
       | {
           readonly status: 'available'
           readonly treeId: TreeId
           readonly nodeId: NodeId
           readonly treeTitle: LocalisedText
           readonly nodeTitle: LocalisedText
           readonly languages: readonly LanguageTag[]
           readonly defaultLanguage: LanguageTag
           readonly themeColours: ExternalThemePreview
         }
       | {
           readonly status: 'unavailable'
           readonly treeId: TreeId
           readonly nodeId: NodeId
           readonly reason: 'tree-not-found' | 'node-not-found'
         }

     export type GraphTopologyExternalTarget =
       | {
           readonly kind: 'external'
           readonly treeId: TreeId
           readonly nodeId: NodeId
           readonly ref: `${TreeId}:${NodeId}`
           readonly status: 'available'
           readonly treeTitle: LocalisedText
           readonly nodeTitle: LocalisedText
           readonly languages: readonly LanguageTag[]
           readonly defaultLanguage: LanguageTag
           readonly themeColours: ExternalThemePreview
         }
       | {
           readonly kind: 'external'
           readonly treeId: TreeId
           readonly nodeId: NodeId
           readonly ref: `${TreeId}:${NodeId}`
           readonly status: 'unavailable'
         }
     ```

3. **Style every external link and portal in the target external Tree's colour scheme.**
   - Every available external relation button (on a focused Node and on the Spatial Canvas) and every external Portal node applies scoped inline CSS custom properties from `themeColours`:
     `--ext-bg`, `--ext-surface`, `--ext-text`, `--ext-accent`, `--ext-accent-secondary`, `--ext-on-accent`, `--ext-on-accent-secondary`.
   - The button/portal renders with the target Tree's `surface` / `accent` / `accent-secondary` styling, crisp readable foreground (`text` on `surface`, `onAccent` on `accent`, `onAccentSecondary` on `accent-secondary`), a visible **target external Tree name badge** (`treeTitle`), the relation's localised `label`, and a subtle `ArrowSquareOut` (`weight="light"`) icon — making cross-tree routing visually unmistakable without blocking the user with a modal.
   - Because inline values are strictly validated `#rrggbb` strings from `src/theme.ts`, CSS injection is impossible and `tests/stylesheet.test.ts`'s zero-colour-literal rule in `globals.css` remains 100% intact.

4. **Preserve bounded query-based `?trail=` and graceful unavailable-target / unavailable-ancestor handling.**
   - Pathnames stay strictly `/<tree-id>/<node-id>` everywhere; Trail stays in `?trail=<tree-1>:<node-1>,...` capped at `MAX_TRAIL_ENTRIES = 50` with FIFO eviction on overflow.
   - `Store.resolveCrossTreeTarget` queries `published(treeId)` only: hidden drafts, refused Trees, and nonexistent Trees all return `{ status: 'unavailable', treeId, nodeId, reason: 'tree-not-found' }` with zero leaked metadata or colours.
   - Unavailable outgoing external relations render as disabled controls (`disabled`, `aria-disabled="true"`) carrying the `crossTreeUnavailable` badge.
   - Back/up navigation scans `?trail=` newest-to-oldest, skips any unpublished ancestor cleanly, and lands on the nearest live ancestor (or the Starting Page if at `root` with `startPage` enabled).

## Alternatives rejected

- **Keeping `<CrossTreeConfirmDialog />` alongside target-Tree colour styling.** Rejected because the project owner explicitly directed removing the confirmation popup completely for V2.1; colour-coding the button/portal in the target Tree's palette paired with seamless back navigation already eliminates context shock without an extra modal click.
- **Skipping the live-availability re-check on click now that the confirmation modal is gone.** Rejected because a creator can still unpublish Tree B while a visitor sits reading Tree A; verifying live availability before navigating preserves `INV-2` / `INV-3` in the formal model so a reader is never dropped onto a 404.
- **Fetching the entire target Tree's `Theme` CSS or `tree.json` from the browser on hover/render to paint external buttons.** Rejected because N external links would trigger N extra network fetches and leak unvalidated CSS rules; projecting the 7-field `ExternalThemePreview` server-side inside `Store.resolveCrossTreeTarget` and `GET /<tree-id>/graph.json` delivers validated colours in zero extra round-trips.
- **Leaving `themeColours` optional on `GraphTopologyExternalTarget` instead of using a discriminated union.** Rejected because optional fields allow callers to forget fallback handling or accidentally attempt to render colours for an unavailable target; discriminating on `status: 'available' | 'unavailable'` enforces exact presence at compile time.

## Consequences

- **#309** adds `ExternalThemePreview` to `src/tree/types.ts`, adds `externalThemePreview()` to `src/theme.ts`, wires it into `Store.resolveCrossTreeTarget` and `projectGraphTopology`, deletes `src/components/CrossTreeConfirmDialog.tsx` and obsolete popup chrome keys/tests, styles external relation buttons and portals in the target Tree's colour scheme, and updates `tests/models/test_graph_navigation_model.py` per `ADR-281-formal-graph-navigation-model.md`.
- **#311** renders external portals and zoomed-in external relation links on the Unified Spatial Canvas using the exact same `ExternalThemePreview` tokens and seamless navigation seam.
- Unpublishing any Tree never breaks, crashes, or leaks metadata into any other creator's Tree.
