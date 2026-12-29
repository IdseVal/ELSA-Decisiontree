# ADR-282-multi-lab-trees-and-collaboration-logo: participating Labs are derived in join order from creator and collaborators, `panelLogo` lives in `meta.json` + `trees/<id>/panel-logo/` (never `tree.json`), and Overview panels show logo on top with creator names beside Tree languages

- **Status:** ACCEPTED (frozen) — V2 clean-slate baseline
- **Issue:** `#282` — V2 Architecture: Labs entity, multi-lab collaboration logos, account-to-lab association, and multi-facet overview search/filter contracts
- **Spec:** `docs/specs/labs-and-discovery.md` (Sections 1, 4, 6, 7)
- **Depends on:** `ADR-282-labs-entity-and-storage.md`, `ADR-282-account-lab-and-privacy-boundary.md`
- **Built by:** `#285` (store & routes), `#290` (Overview `Tile` UI), `#291` (Editor collaboration-logo picker/uploader)

## Context

In ELSA-Decisiontree V2, a single decision tree can be authored either within one ELSA Lab or as a **multi-lab collaboration** across collaborators from 2+ Labs. The owner confirmed:
1. A Tree carries Lab metadata derived from its creator and collaborators so visitors can filter by any associated Lab.
2. For a **Single-Lab Tree**, the overview panel automatically displays that Lab's logo at the top.
3. For a **Multi-Lab Collaboration Tree** (collaborators from 2+ Labs), the creator/editor either **picks one of the participating Labs' logos** OR **uploads a custom collaboration logo** (for example, a collage combining all participating Labs' logos) to display at the top of the overview panel.
4. Each Overview panel (`Tile`) displays the Lab/collaboration logo at the top, Tree title & summary, creator/author names right next to the Tree's languages, participating Lab badge(s), and tags.

Two architectural seams must be frozen cleanly before `#285`, `#290`, and `#291` open:
- **Where `panelLogo` and custom collaboration logo files live** (`meta.json` + Tree subfolder vs. `tree.json` `manifest.theme`).
- **How `panelLogo` behaves across dynamic collaborator changes** (e.g., a 2-Lab Tree before any logo is chosen, or after a collaborator is removed leaving 1 Lab or invalidating a selected Lab).

## Decision

1. **Participating Labs are derived dynamically from `meta.json` + `accounts.json` + `labs.json` (`labsOf`).**
   - One pure function `labsOf(meta, accounts, labs)` walks `new Set(meta.joined)` in join order, filters to current role-holders (`creator` or in `collaborators`), excludes the Administrator, resolves `account.labId` -> `Lab`, and deduplicates by `Lab.id`.
   - Deactivated accounts and archived Labs remain represented while the account holds a role on the Tree (consistent with `authorsOf`); removing a collaborator drops their Lab unless another remaining author shares it.
   - All participating Labs are returned in join order and indexed by the overview's `lab` filter.

2. **`panelLogo` lives in `TreeMeta` (`meta.json`) and custom uploads live in `ELSA_DATA_DIR/trees/<tree-id>/panel-logo/<file>` — NEVER in `tree.json` or `theme/`.**
   - `TreeMeta` gains an optional discriminated union field (defaulting to `{ kind: 'auto' }` when absent):
     ```ts
     export type PanelLogoChoice =
       | { readonly kind: 'auto' }
       | { readonly kind: 'lab'; readonly labId: string }
       | { readonly kind: 'custom'; readonly file: string; readonly alt?: string }
     ```
   - Custom collaboration logo files are validated by the shared raster-only `validateLogoUpload` (PNG/JPEG/WebP, max 5 MiB, max 4096x4096, server-generated content-hashed filename matching `LAB_IMAGE_FILE`), stored atomically under `ELSA_DATA_DIR/trees/<tree-id>/panel-logo/<file>`, and cleaned up only after `meta.json` commits atomically.
   - Public serving route `GET /<tree-id>/panel-logo/<file>` gates strictly on `store.published(treeId)` (404 for hidden/unservable/unknown Trees), exact `meta.panelLogo.kind === 'custom' && meta.panelLogo.file === file`, regex validation, path containment, and `SHARED_HEADERS`.
   - Admin preview route `GET /admin/api/trees/<tree-id>/panel-logo/<file>` gates on `permit(account, meta, 'read')` and adds `ADMIN_HEADERS` (`no-store`).
   - Admin write routes:
     - `PUT /admin/api/trees/<tree-id>/panel-logo` (`permit(..., 'edit')`): accepts `{ kind: 'auto' }`, `{ kind: 'lab', labId }`, or `{ kind: 'custom', alt? }`. Selecting `kind: 'lab'` requires `participatingLabs.length >= 2`, `labId` in `participatingLabs`, and that Lab having an uploaded image.
     - `POST /admin/api/trees/<tree-id>/panel-logo/image` (`permit(..., 'upload')`): requires `participatingLabs.length >= 2`, validates & stores image, sets `{ kind: 'custom', file, alt? }`, and cleans up any prior custom file.

3. **Deterministic resolution state machine (`resolvePanelLogo`) with crisp fallback & non-blocking editor nudge.**
   - Returns an exhaustive `ResolvedPanelLogo`:
     `{ source: 'single-lab' | 'selected-lab' | 'custom-collaboration' | 'multi-lab-fallback' | 'theme-logo' | 'none', imageHref, alt, labId, needsSelection }`.
   - **Single-Lab (`participatingLabs.length === 1`):** Automatically resolves to that Lab's logo (`source: 'single-lab'`, `needsSelection: false`), falling back to the Tree's Theme logo (`'theme-logo'`) or `'none'` if that Lab has no uploaded image. Even if a Tree previously had 2 Labs and dropped to 1 Lab, read-side resolution automatically shows the remaining Lab's logo cleanly.
   - **Multi-Lab (`participatingLabs.length >= 2`):**
     - Valid custom upload on disk -> `'custom-collaboration'`, `needsSelection: false`.
     - Valid selected participating Lab with image -> `'selected-lab'`, `needsSelection: false`.
     - Otherwise (unselected `auto`, stale `labId` from removed collaborator, or chosen Lab's image removed) -> **crisp fallback** to the first participating Lab in join order with an uploaded image (`source: 'multi-lab-fallback'`, `needsSelection: true`), else Theme logo (`'theme-logo'`, `needsSelection: true`), else `'none'` (`needsSelection: true`).
   - **Editor nudge:** When `needsSelection === true`, the Tree Settings / Theme panel displays a non-blocking prompt (`multiLabLogoNudge`) inviting the creator/editor to pick one participating Lab's logo or upload a custom collaboration logo. Publishing is never blocked (V2 support-only to-do principle).

4. **Overview Panel (`Tile`) visual & semantic hierarchy.**
   - Both `/` and `/admin` share one `Tile` component hierarchy:
     1. **Top header band:** `ResolvedPanelLogo` image (`object-contain`, light card surface, no distortion) or neutral emblem when `source === 'none'` (plus publish/draft status pill on `/admin`).
     2. **Body:** Tree title and concise plain-text description in the Tree's `shown` language.
     3. **Attribution & Languages row:** Tree language badges (`EN`, `NL`, ...) placed **directly next to** creator/author name(s) in one wrapping horizontal row.
     4. **Participating Lab badge(s) row:** Every Lab in `labsOfTree` rendered as a badge in join order (crediting all participating Labs on multi-lab collaborations).
     5. **Tags row:** Localised tag chips in the `shown` language (capped visually at 4 visible chips + `+N` overflow).

## Alternatives rejected

- **Storing `panelLogo` inside `tree.json` (`manifest.theme` in `elsa-graph/1`):** Couples the portable CC BY 4.0 knowledge-graph format (owned by `#281`) to deployment-local `labs.json` IDs, breaks imports across deployments, modifies `tree.json` bytes/ETag when an admin reassigns a user's Lab, and creates merge conflicts with `#281`. Keeping `panelLogo` in `meta.json` mirrors how `creator`, `collaborators`, and `joined` already live in `meta.json`.
- **Storing custom collaboration logo files inside `trees/<tree-id>/theme/`:** `src/tree/loader.ts` and `validateTree` own `theme/` and only validate/serve files referenced by `manifest.theme`. Putting a `meta.json`-owned asset in `theme/` would force `src/tree/` to know about `meta.json` or break `themePath` containment. A dedicated `trees/<tree-id>/panel-logo/` subfolder keeps `src/tree/` 100% pure.
- **Auto-generating server-side image collages with `sharp` / `canvas`:** Adds heavy native C++/Cairo dependencies into the standalone Node deployment (`Dockerfile` / shared-box deploy) and produces unpredictable crops for logos with varying aspect ratios. Letting creators pick one Lab's logo or upload a crafted collage gives superior brand fidelity with zero native dependencies.
- **Blocking Publish until a multi-lab Tree picks a collaboration logo:** Violates ELSA's established rule (`ADR-279-to-do-is-support.md`) that publish is never blocked by optional polish; falling back to the first participating Lab's logo with `needsSelection: true` keeps public tiles visually complete while nudging editors cleanly.
- **Showing only a single Lab badge matching the chosen logo:** Hides the other participating Labs of a collaboration from visitors scanning the overview. Displaying all participating Labs as badges while placing the chosen/custom logo on top satisfies both visual clarity and fair multi-lab attribution.

## Consequences

- `src/store/panel-logo.ts` (new, `#285`) encapsulates `labsOf`, `resolvePanelLogo`, and `panel-logo/` file storage/cleanup behind one deep module.
- `src/tree/` (`elsa-graph/1`) remains completely independent of Labs and `meta.json`.
- `#285`'s formal state-machine model (`tests/models/test_labs_panel_logo_model.py`) verifies all transitions between 0-Lab, 1-Lab, and 2+-Lab states across collaborator additions/removals, account Lab reassignments, Lab archiving/deletion, and custom logo uploads/crashes.
- `#290` rebuilds `Tile.tsx` to match the 5-band hierarchy above on both `/` and `/admin`.
- `#291` integrates the Collaboration Logo selector & uploader (and `needsSelection` nudge) into the Editor's Tree Settings / Theme panel using `PUT /admin/api/trees/<t>/panel-logo` and `POST /admin/api/trees/<t>/panel-logo/image`.
