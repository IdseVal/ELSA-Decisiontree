# ADR-282-labs-entity-and-storage: administrator-managed Labs live in `ELSA_DATA_DIR/labs.json` and `labs/<lab-id>/<file>` with immutable slug IDs, raster-only magic-byte validation, archive-or-unused-delete semantics, and `/labs/<lab-id>/<file>` serving

- **Status:** ACCEPTED (frozen) — V2 clean-slate baseline
- **Issue:** `#282` — V2 Architecture: Labs entity, multi-lab collaboration logos, account-to-lab association, and multi-facet overview search/filter contracts
- **Spec:** `docs/specs/labs-and-discovery.md` (Sections 1, 2, 6, 7)
- **Built by:** `#285`

## Context

In V1, a Lab had no first-class representation in `ELSA_DATA_DIR`: each Tree carried its own ad-hoc logo file inside `theme/`, and users had no structured affiliation with a Lab. For V2, the owner confirmed that the administrator must be able to create and manage Labs (each with a display name and uploaded Lab logo image), associate user accounts with Labs, and filter published Trees by Lab on the overview.

This requires freezing:
1. Where Lab records and Lab logo images live under `ELSA_DATA_DIR` and how concurrent/interrupted writes remain crash-safe.
2. How Lab IDs are generated and stabilized across renames and URL queries (`/?lab=...`).
3. How image uploads are validated against XSS/path-traversal/DoS threats without departing from the repository's established security rules (`src/store/images.ts`, `src/assets.ts`).
4. How archiving (`active: false`) and deletion (`DELETE /admin/api/labs/<id>`) interact so an administrator cannot accidentally destroy live attributions on published Trees.
5. How public Lab image URLs (`GET /labs/<lab-id>/<file>`) avoid colliding with Tree routes (`/<tree-id>/...`).

## Decision

1. **First-class `labs.json` + per-Lab image folder under `ELSA_DATA_DIR`.**
   - Metadata is stored as a JSON array in `ELSA_DATA_DIR/labs.json`:
     `{ id, name, image, active, createdAt }`.
   - Uploaded logo bytes live in `ELSA_DATA_DIR/labs/<lab-id>/<file>`.
   - All mutations serialize through one promise queue in `src/store/labs.ts` and write through `writeAtomic` (`<target>.tmp` + POSIX `rename`). Startup cleanup (`removeTemporaries`) sweeps `ELSA_DATA_DIR/labs/` and `ELSA_DATA_DIR/labs/<lab-id>/` for stale `.tmp` files.

2. **Server-generated immutable slug IDs (`isId`).**
   - On `POST /admin/api/labs`, the server derives `id` from `name` (NFKD fold, strip combining marks, lowercase, non-`[a-z0-9]` to `-`, trim, max 56 chars, fallback `'lab'`, collision suffix `-2`, `-3`, ...), always satisfying `isId` (`^[a-z0-9]+(-[a-z0-9]+)*$`, `<= 64` chars).
   - Once created, `id` is immutable: renaming `name` never changes `id`, so `Account.labId`, `TreeMeta.panelLogo`, `GET /labs/<id>/<file>`, and shared `/?lab=<id>` URLs never break.
   - Display names (`1..80` trimmed code points, no control chars) are unique across all Labs (active and archived) under `labNameKey` (NFC, collapsed whitespace, lowercased).

3. **Strict raster-only image upload validation (`validateLogoUpload`) & crash-safe replacement.**
   - Accepts PNG, JPEG, and WebP **only**, determined strictly by magic-byte sniffing (`sniff(bytes)` in `src/store/images.ts`). Client `Content-Type` and filename extensions are ignored. **SVG is refused** (can execute script; matches existing V1 security rule) and **GIF is refused** (animated brand marks are inappropriate on overview headers).
   - Streaming byte cap `MAX_IMAGE_BYTES = 5 MiB` (`413`), pixel dimension cap `1..4096` per axis (`422`), and server-generated content-hashed filename `<stem>-<8-hex-sha256>.<ext>` matching `LAB_IMAGE_FILE = /^[a-z0-9]+([._-][a-z0-9]+)*\.(png|jpg|webp)$/`.
   - **Write-before-cleanup order:** write new image bytes atomically -> commit updated `labs.json` atomically -> best-effort `rm` previous filename if different. A crash mid-upload never leaves `labs.json` referencing a missing file.
   - Removing a Lab's logo uses `PATCH /admin/api/labs/<id>` with `{ image: null }`; `PATCH` refuses any non-null `image` string (`422`), so only `POST /admin/api/labs/<id>/image` can set image filenames.

4. **Public Lab image route `GET /labs/<lab-id>/<file>` and reserved Tree ID `'labs'`.**
   - `'labs'` is added to `RESERVED_TREE_IDS` (`['images', 'theme', 'schemas', 'admin', 'labs']`), making `/labs/...` vs `/<tree-id>/...` collisions impossible by construction.
   - `GET /labs/<lab-id>/<file>` validates `isId(labId)`, `LAB_IMAGE_FILE.test(file)`, exact match `lab.image === file` in `labs.json`, and `path.resolve` containment within `ELSA_DATA_DIR/labs/<lab-id>/`, returning uniform empty `404` on any failure.
   - Serves with `SHARED_HEADERS` (`Content-Type` from resolved extension, `Cache-Control: public, max-age=3600`, `Content-Security-Policy: default-src 'none'; sandbox`, `X-Content-Type-Options: nosniff`, `Content-Disposition: inline`) and never sets cookies.

5. **Administrator-only CRUD routes with Archive (`active: false`) vs. Unused-Only Delete (`DELETE`).**
   - Five routes under `/admin/api/labs`: `GET /admin/api/labs`, `POST /admin/api/labs`, `PATCH /admin/api/labs/<id>`, `DELETE /admin/api/labs/<id>`, and `POST /admin/api/labs/<id>/image`.
   - Every route enforces session authentication, 3-layer CSRF protection on writes, `session.account.administrator === true` (checked at both route and `Labs` store seam), and `ADMIN_HEADERS` (`noindex, nofollow`, `no-store`).
   - **Archive (`PATCH { active: false }`):** always allowed and reversible (`active: true`); hides the Lab from new Account assignments while preserving existing attributions and published Lab logos.
   - **Delete (`DELETE /admin/api/labs/<id>`):** permanently deletes the Lab entry and `labs/<id>/` directory **only when zero accounts reference `labId === id` and zero Trees actively pin `panelLogo: { kind: 'lab', labId: id }`**. Otherwise refuses with `409 Conflict` (`{ error: 'lab-in-use', accounts, trees }`).

## Alternatives rejected

- **32-character random hex IDs (like `Account.id`):** Safe from traversal, but produces opaque, unreadable shareable filter URLs (`/?lab=a3f8c291e04b...`) when Labs are public organizations rather than private login accounts. Immutable server-derived slugs matching `isId` give both path safety and clean URLs (`/?lab=elsa-lab-agrifood`).
- **Mutable slug IDs tracking `name` renames:** Renaming a Lab would either break existing `Account.labId` / `meta.json` / `/?lab=` links or require a multi-file cascading rewrite across `accounts.json` and every `trees/*/meta.json`.
- **Allowing SVG uploads with server-side sanitization:** Sanitization libraries add supply-chain surface and subtle parser differentials; ELSA's established security baseline (`src/store/images.ts`) rejects SVG uploads unconditionally and serves all assets under `Content-Security-Policy: default-src 'none'; sandbox`.
- **Cascading hard delete on `DELETE /admin/api/labs/<id>`:** One accidental click in `/admin/labs` would silently clear `labId` on accounts and strip Lab logos/badges from published Trees across the deployment. Blocking deletion with `409 lab-in-use` while offering one-click reversible archiving prevents accidental data loss by construction.
- **SQLite or external database for Labs:** Violates ELSA's zero-external-service `ELSA_DATA_DIR` flat-file architecture (`accounts.json`, `sessions.json`), where the whole deployment backup is a single directory copy.

## Consequences

- `#285` implements `src/store/labs.ts`, updates `RESERVED_TREE_IDS` in `src/store/drafts.ts`, extends `removeTemporaries` in `src/store/index.ts`, adds `validateLogoUpload` to `src/store/images.ts`, adds `labImageHref` to `src/url.ts`, adds the five `/admin/api/labs` routes, adds `GET /labs/[lab]/[file]`, and builds `/admin/labs`.
- `#285` ships an executable formal model (`tests/models/test_labs_panel_logo_model.py`) proving crash-safe image replacement and referential integrity across Lab delete/archive/upload interleavings, plus real filesystem integration tests covering oversized files, disguised SVGs, pixel bombs, path traversal, and `409 lab-in-use`.
- `src/tree/` remains untouched and has zero dependency on Labs.
