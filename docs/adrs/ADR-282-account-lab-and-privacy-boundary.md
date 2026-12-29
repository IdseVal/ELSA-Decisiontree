# ADR-282-account-lab-and-privacy-boundary: `Account.labId` is administrator-managed, shown beside user names in admin views and public attributions, and strictly isolated behind `Store`'s narrow public projection seam

- **Status:** ACCEPTED (frozen) — V2 clean-slate baseline
- **Issue:** `#282` — V2 Architecture: Labs entity, multi-lab collaboration logos, account-to-lab association, and multi-facet overview search/filter contracts
- **Spec:** `docs/specs/labs-and-discovery.md` (Sections 1, 3, 6, 7)
- **Depends on:** `ADR-282-labs-entity-and-storage.md`
- **Built by:** `#285`, `#290`

## Context

In V2, user accounts belong to a Lab managed by the administrator, and each user's Lab appears next to their name so colleagues in the admin area and visitors on public pages know which ELSA Lab(s) authored a Tree.

At the same time, ELSA enforces a strict privacy boundary (established in V1 by `ADR-195-names-on-public-routes.md`):
- Personal credentials and account internals (`Account.email`, `Account.passwordHash`, `Account.id`, `Account.active`, `Account.createdAt`) MUST NEVER reach any public route, HTML response, SSR hydration payload, `tree.json`, JSON-LD, `llms.txt`, `sitemap.xml`, or public query URL.
- The Administrator account is a deployment role, not a content author, and MUST NEVER appear in public attributions or public Lab participation.
- Hidden or unservable Trees MUST NEVER leak their authors, Labs, or assets onto any public route.

Adding `labId` to `Account` creates new cross-module touchpoints between `accounts.json`, `labs.json`, `meta.json`, and public pages. Without a strict architectural seam, a route could easily read `store.accounts` directly or pass raw `Account` objects into public components.

## Decision

1. **`Account.labId: string | null` in `accounts.json`.**
   - Every account record holds `labId: string | null`, defaulting to `null` (including on freshly seeded Administrator accounts and any pre-existing record missing the key on startup).
   - `POST /admin/api/accounts` accepts optional `labId?: string | null` (defaults to `null`).
   - `PATCH /admin/api/accounts/<id>` accepts optional `labId?: string | null`.
   - `PublicAccount` (`Omit<Account, 'passwordHash'>`, used exclusively on admin account responses) includes `labId`.

2. **Administrator-only assignment and active-Lab validation.**
   - Only `by.administrator === true` may set or change `labId` (mirroring `email` in `src/store/accounts.ts`). A non-admin attempting to patch their own `labId` receives `403` (`field: 'labId'`, `error: 'forbidden'`).
   - `null` always clears the association.
   - Any non-null `labId` MUST reference an existing Lab in `labs.json` with `active === true` (unless `change.labId === account.labId` on an update to other fields, so editing an account whose Lab was later archived does not break unrelated edits). Unknown Lab -> `422` (`field: 'labId'`, `error: 'lab-not-found'`); archived Lab -> `422` (`field: 'labId'`, `error: 'lab-inactive'`).
   - Changing `labId` does **not** invalidate active sessions.
   - Audit logs record the fixed key name `'labId'` only — never user-supplied values.

3. **Lab display next to user names across admin and public surfaces.**
   - **`/admin/accounts`:** Each row displays the account's Lab badge directly beside their display name (or muted `noLab` if `null`). The "New account" Sheet and each row's "Set lab" Sheet provide a Lab `<select>` populated with active Labs plus "No lab".
   - **`/admin/account`:** Displays the signed-in user's assigned Lab read-only with `labHelp` ("Ask your administrator to change your lab."), and updates `nameShownPublicly` so non-admin creators know both their name and associated Lab appear on public pages of Trees they author.
   - **Collaborator invitation list (`GET /admin/api/accounts` / `accounts.listActive()`):** Returns `{ id, name, labId, labName }[]` for active accounts only (still excluding emails, password hashes, and deactivated accounts), so Tree creators see each colleague's Lab beside their name when inviting collaborators or viewing the Tree's Collaborators panel.
   - **Public pages:** Author attribution uses `PublicAuthor` (`{ name, lab: { id, name } | null }`) — never `Account.id`, never `email`. The Administrator is excluded unconditionally (even if the admin account has a `labId` set in `accounts.json`), so the deployment's administrative account never contaminates public authorship or Lab participation.

4. **Strict `PublicStoreSurface` privacy seam on `Store`.**
   - Public routes (`src/app/[lang]/page.tsx`, `src/app/[lang]/[tree]/...`, `src/app/[lang]/labs/...`) ONLY read through `Store`'s narrow public methods:
     - `publicLab(id): PublicLab | null` (`{ id, name, imageHref }`)
     - `authorsOfTree(id): PublicAuthor[]` (`[]` unless `served.has(id)`)
     - `authors(id): string[]` (derived from `authorsOfTree(id)`)
     - `labsOfTree(id): PublicLab[]` (`[]` unless `served.has(id)`)
     - `panelLogoOfTree(id): ResolvedPanelLogo | null` (`null` unless `served.has(id)`)
     - `labImagePath(labId, file): string | null`
     - `panelLogoImagePath(treeId, file): string | null` (`null` unless `served.has(treeId)`)
   - **Zero leakage outside HTML display:** Neither Author names nor Lab IDs/names are injected into `tree.json`, JSON-LD (`creator` stays the content-licence Organization), `llms.txt`, or `sitemap.xml`.
   - **Prevention Hierarchy enforcement:**
     - **Architecture & Types:** Narrow `readonly` interfaces (`PublicLab`, `PublicAuthor`) make returning `email`, `passwordHash`, or `accountId` a compile error on public route props.
     - **Static check (CI lint rule in `#285`):** Forbids public route files (`src/app/[lang]/**` excluding `admin/**`) from referencing `store.accounts`, `store.drafts`, or `store.labs` directly, printing the exact fix: *"Use Store public surface (`publicLab`, `authorsOfTree`, `labsOfTree`, `panelLogoOfTree`, `labImagePath`, `panelLogoImagePath`) instead of admin store members on public routes."*
     - **Real E2E sweep (`tests/browser/deployment.spec.ts`):** Extended in `#285` to assert across all public routes (`/`, `/?lab=...`, `/labs/<id>/<file>`, `/<tree>/panel-logo/<file>`, Node pages, `tree.json`, JSON-LD, `llms.txt`, `sitemap.xml`) that zero account emails, zero account IDs, zero password hashes, zero administrator names/labs, and zero hidden-Tree authors/labs/logos appear in any header or body byte.

## Alternatives rejected

- **Letting users self-select their Lab on `/admin/account`:** The owner explicitly required administrator-managed Labs and administrator assignment when creating or editing accounts; self-selection would let any account claim affiliation with another ELSA Lab and alter multi-lab panel branding without oversight.
- **Many-to-many `Account.labIds: string[]`:** The owner specified associating each user account with a Lab, while multi-lab Trees arise naturally from collaborators belonging to different Labs. A single `labId: string | null` keeps account UI and Lab resolution simple and unambiguous without blocking multi-lab Trees.
- **Passing `Account.id` in public `?creator=<account-id>` filter URLs or `PublicAuthor`:** Violates ELSA's privacy invariant (`ADR-195-names-on-public-routes.md`) that internal account IDs never leave the admin area; display names are unique by `nameKey` (`src/store/accounts.ts`), so matching `?creator=` by `nameKey` is both unique and privacy-preserving.
- **Exposing `store.accounts.get` to public pages with a comment saying "only read `.name` and `.labId`":** Comments drift and do not fail builds. Encoding the seam into `PublicStoreSurface`, narrow TypeScript interfaces, a CI static check, and the `deployment.spec.ts` byte sweep enforces the boundary mechanically.

## Consequences

- `src/store/accounts.ts` takes a Lab lookup dependency (`Pick<Labs, 'get'>`) in `openAccounts` so `labId` validation happens inside the `Accounts` module at write time (after async `scrypt` hashing, inside the same check window as `refuseTaken`).
- `src/store/authors.ts` exports `publicAuthorsOf(meta, accounts, labs)` alongside `authorsOf(meta, accounts)` so one pure module owns the author-exclusion and join-order rules.
- `src/editor/AccountsList.tsx` and `src/editor/AccountForms.tsx` are updated in `#285` to show and manage `labId` and display `nameShownPublicly` with Lab disclosure.
- `tests/browser/deployment.spec.ts` gains Lab, `PublicAuthor`, and hidden-Tree custom panel-logo leak checks in `#285`.
