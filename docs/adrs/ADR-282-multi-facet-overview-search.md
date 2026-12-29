# ADR-282-multi-facet-overview-search: composable public overview discovery (`q`, `creator`, `lab`, `contentLang`, `tag`) with AND-across-facets / OR-within-facet semantics, strict separation from chrome `?lang`, URL round-trip, and shared pure SSR/client engine

- **Status:** ACCEPTED (frozen) — V2 clean-slate baseline
- **Issue:** `#282` — V2 Architecture: Labs entity, multi-lab collaboration logos, account-to-lab association, and multi-facet overview search/filter contracts
- **Spec:** `docs/specs/labs-and-discovery.md` (Sections 1, 5, 6, 7)
- **Depends on:** `ADR-282-labs-entity-and-storage.md`, `ADR-282-account-lab-and-privacy-boundary.md`, `ADR-282-multi-lab-trees-and-collaboration-logo.md`
- **Built by:** `#290`

## Context

In V1, the public overview (`/` — `ADR-272-overview-search.md`, `ADR-273-tags.md`) supported a free-text search field (`?q`, matching titles and descriptions) and a single Tag dropdown (`?tag`). For V2, as multiple ELSA Labs and authors publish multilingual knowledge graphs, the owner requested a composable **multi-facet discovery bar** supporting:
- Free-text search (`q`) matching titles, descriptions, tags, creator names, and Lab names
- Filter by **Creator**
- Filter by **Associated Lab** (matching any participating Lab of a multi-lab Tree)
- Filter by **Language** (Tree content languages, without interfering with the page's UI chrome language `?lang`)
- Filter by **Tags**

Because `next.config.ts` rewrites `?lang=<tag>` into the `/[lang]` route segment to control `<html lang>` and UI chrome strings (`en` / `nl`), reusing `lang` for Tree content-language filtering would corrupt UI language routing. Meanwhile, filtering must remain fast (zero per-keystroke server round-trips), privacy-preserving (zero cookies, zero `localStorage`, zero `Account.id` in URLs), shareable by URL, and progressively enhanced without JavaScript.

## Decision

1. **Five orthogonal discovery parameters alongside untouched chrome `?lang`.**
   - `lang` remains exclusively the UI chrome language (`en` | `nl`).
   - Discovery parameters on `/`:
     - `q` (0..1): free-text query string.
     - `creator` (0..N, repeated): Author display name, matched via `nameKey` (never `Account.id`).
     - `lab` (0..N, repeated): immutable `Lab.id` slug.
     - `contentLang` (0..N, repeated): lowercase BCP 47 tag from `manifest.languages` (distinct from `?lang`).
     - `tag` (0..N, repeated): localised tag label, matched via `tagKey` (preserves V1 `#273` links).

2. **Exact boolean semantics: AND across facets, OR within each facet.**
   - A servable published Tree is shown iff it satisfies **every** active facet simultaneously:
     - `q`: every whitespace-separated word of `foldForSearch(q)` appears in the Tree's folded `searchText` (which combines titles in all declared languages, plain-text descriptions in all declared languages, tags in all declared languages, Author display names, and participating Lab display names).
     - `creator`: empty OR any of the Tree's Authors matches a chosen `creator` key.
     - `lab`: empty OR **any participating Lab** of the Tree (including any Lab on a multi-lab collaboration) matches a chosen `lab` ID.
     - `contentLang`: empty OR any language declared in `manifest.languages` matches a chosen `contentLang`.
     - `tag`: empty OR any of the Tree's tags matches a chosen `tag` key.
   - Ordering: matching Trees preserve their deterministic `id` sort order.

3. **One pure shared discovery module (`src/discovery.ts`) driving both SSR and client.**
   - `buildDiscoveryFacets`, `parseDiscoveryQuery`, `serializeDiscoveryQuery`, `filterDiscoveryItems`, `matchesDiscovery`, and `hasActiveFilters` live in `src/discovery.ts` with zero DOM or `Store` imports.
   - Facet options are computed **exclusively from servable published Trees** (never hidden Trees, never unreferenced Labs, never non-author accounts, never the Administrator). A facet control with 0 options is omitted; when 0 Trees are published, the entire discovery bar is omitted and `noTrees` is shown.
   - Stale or unknown query values (e.g., an old shared URL naming a deleted tag or unpublished creator) are silently ignored by `parseDiscoveryQuery` so bookmarks never trap visitors in an unremovable filter state.

4. **URL round-trip, active filter chips, clear-all, and progressive enhancement.**
   - On the client (`OverviewSearch.tsx`), every search keystroke or facet toggle updates filtered tiles immediately with zero network requests and syncs the browser URL via `window.history.replaceState` using `serializeDiscoveryQuery` (preserving `?lang` when non-default).
   - Without JavaScript, the bar is a plain `<form role="search" method="get" action="/">` containing `<input type="hidden" name="lang" value={lang} />` (when non-default) and a `<noscript>` submit button (`applyFilters`), so the server (`src/app/[lang]/page.tsx`) returns the exact same filtered tiles.
   - Active selections render as removable filter chips plus a single `clearFilters` action that resets `q`, `creator`, `lab`, `contentLang`, and `tag` while preserving `?lang`.
   - A polite `role="status"` counter announces `showingTrees(shown, total)`. When published Trees exist (`total > 0`) but active filters match zero (`shown === 0`), `noMatch` is displayed alongside an inline `clearFilters` button/link.
   - Zero cookies, zero `localStorage`, zero analytics pings.

5. **Complete `en` and `nl` chrome keys frozen in `docs/specs/labs-and-discovery.md` Section 6.**
   - `filterByCreator`, `filterByLab`, `filterByLanguage`, `applyFilters`, `clearFilters`, `removeFilter`, `showingTrees`, and updated `noMatch` are added to `Chrome` (`Record<ChromeLanguage, Chrome>`), guaranteeing compile-time parity in both languages.

## Alternatives rejected

- **Reusing `?lang=` for Tree content-language filtering:** Collides directly with `next.config.ts`'s `beforeFiles` `?lang` rewrite and makes it impossible for a Dutch visitor (`?lang=nl`) to filter for English-only Trees without losing Dutch UI chrome. Using `contentLang` makes the two concepts orthogonal by construction.
- **AND within a facet (e.g., selecting two Labs requires a Tree to belong to both Labs):** Selecting two creators or two Labs would empty the overview on almost every click. Standard faceted search uses OR within a facet (broadening choices inside one dimension) and AND across facets (narrowing across dimensions), matching V1 `ADR-273-tags.md` decision 5.
- **Encoding `?creator=` with `Account.id`:** Leaks internal account IDs into public URLs and breaks `ADR-195-names-on-public-routes.md` / `ADR-282-account-lab-and-privacy-boundary.md`. Matching by `nameKey` is unambiguous because account names are unique across the store (`src/store/accounts.ts`).
- **Server-side search API (`GET /api/trees/search?...`) on every keystroke/click:** Adds latency, network error states, and an extra public endpoint for a catalog of tens-to-hundreds of Trees whose tile metadata is already rendered by SSR. Pure client filtering over SSR-serialized `DiscoveryItem[]` is instant and works offline once loaded, while SSR handles initial URL loads and no-JS forms identically.
- **Storing filter preferences in cookies or `localStorage`:** Violates ELSA's zero-cookie public browsing policy and breaks clean URL sharing between colleagues.

## Consequences

- `#290` implements `src/discovery.ts`, extends `src/search.ts` (`searchText` indexing tags across all languages, author names, and Lab names), upgrades `src/components/Overview.tsx` and `src/components/OverviewSearch.tsx` using V2 Radix/Motion primitives from `#283`, updates `src/app/[lang]/page.tsx`, and adds the frozen `en`/`nl` chrome keys to `src/chrome.ts`.
- `src/tags.ts` (`TAG_PARAMETER = 'tag'`, `tagKey`, `treeTagKeys`) stays backward-compatible and feeds into `src/discovery.ts`.
- `#290` ships unit tests for `src/discovery.ts` and `src/search.ts` (AND across facets, OR within facet, multi-lab matching on any participating Lab, `?lang` vs `?contentLang` independence, stale query pruning, URL round-trip) and Playwright E2E tests covering desktop/mobile overview filtering and reload persistence.
