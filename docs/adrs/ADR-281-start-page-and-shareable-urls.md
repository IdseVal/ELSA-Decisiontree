# ADR-281-start-page-and-shareable-urls: optional non-bubble Starting Page, direct Node URLs into the Unified Spatial Canvas, and one-click Share contract

- Status: ACCEPTED (frozen — updated for V2.1 by issue #306) — 2027-01-01
- Issue: #306 — V2.1 Architecture: Overwrite conflicting ADRs for Unified Spatial Canvas, bigger Node interior, seamless theme-coloured cross-tree links, and consistent Header *(aligns V2 URL contract from #281 with the V2.1 Unified Spatial Canvas — retires the `?view=graph` mode toggle)*
- Specs: `docs/specs/tree-format.md` Section 4.1, `docs/specs/application.md` Sections 4, 6, 9, 16.2–16.5
- Built by: #284 (format, URLs, findability), #287 (Node Share button), #289 (`<StartPage />` & Editor Starting Page controls), #311 (Unified Spatial Canvas direct-Node zoom entry & retirement of top-bar mode toggle)

## Context

Version 1 opened every Tree immediately on its root Node Bubble (`GET /<tree-id>` redirected to `/<tree-id>/<root>`), leaving creators with no dedicated space for editorial framing, methodology notes, or introductory context before a reader enters the first question. For Version 2 / V2.1, the owner required:
1. An **optional Starting Page (`startPage`)** that is **not** inside a Bubble — large display title, generous scrollable rich text, optional cover image, and **one primary CTA button whose label is customizable per language** (defaulting to *"Start tree"* / *"Start boom"*).
2. **Unique shareable links everywhere:** `/<tree-id>` for the Starting Page and `/<tree-id>/<node-id>` for every individual Node, each with a one-click **Share / Copy Link** button, where direct Node links ALWAYS open focused directly on that exact Node inside the Unified Spatial Canvas (never forcing the recipient through the Starting Page).
3. Clean canonical URLs with **zero top-bar view-mode toggle** (`ADR-281-graph-topology-and-picker-api.md`): readers explore seamlessly by zooming out to the full tree and clicking any Node to zoom in, while URLs stay strictly `/<tree-id>/<node-id>`.

## Decision

1. **Presence-based `manifest.startPage` object in `elsa-graph/1`.**
   - Present when enabled (`{ title, description, buttonLabel?, image?, explainers? }`); omitted when disabled (no `enabled: false` dead payload in published JSON).
   - `buttonLabel` is optional plain `LocalisedText` (max 60 chars); when omitted (or empty in a served draft), the UI falls back cleanly to chrome `startTree` (`"Start tree"` in `en`, `"Start boom"` in `nl`).
   - `image` carries mandatory accessible `description` and mandatory `credit` attribution (`StartPageImage`), preserving the copyright invariant for cover images.
   - `description` permits up to 20,000 counted characters of CommonMark rich text plus optional `explainers`, rendered in a spacious editorial non-bubble cover layout (`~65–72ch` measure, natural document scroll).

2. **Clean URL grammar with `307 Temporary Redirect` when `startPage` is absent.**
   - `GET /<tree-id>`:
     - When `startPage` is **present**: returns `200 OK` rendering `<StartPage />` at its own unique canonical URL `/<tree-id>` (plus `?lang=<tag>` when non-default).
     - When `startPage` is **absent**: returns **`307 Temporary Redirect`** to `/<tree-id>/<root>` (preserving non-default `?lang`). Using `307` — **never** `301` or `308` — ensures browsers and proxies never permanently cache a redirect that would break if the creator later enables `startPage`.
   - `GET /<tree-id>/<node-id>`: **always** returns `200 OK` opening the Unified Spatial Canvas in **`cameraMode: 'focused'`** zoomed directly onto `<node-id>` (bypassing `startPage`), establishing every Node's unique direct link.
   - **No top-bar `?view=graph` toggle:** In V2.1, no UI button emits `?view=graph`. If a legacy V2 bookmark arrives with `?view=graph`, the Unified Spatial Canvas honours it gracefully by initializing the camera in zoomed-out `overview` state without breaking the URL; `<link rel="canonical">` and Share links always strip `?view=` and `?trail=`.

3. **One-click Share / Copy Link button on every Node AND every Starting Page.**
   - On a Starting Page: copies `https://<origin>/<tree-id>` (with `?lang=<tag>` only when non-default).
   - On a Node page (Unified Spatial Canvas): copies `https://<origin>/<tree-id>/<node-id>` (with `?lang=<tag>` only when non-default) — **never** includes `?trail=` or `?view=`, so shared Node links are short, canonical, and zoom straight into that Node.

4. **Findability alignment.**
   - When `startPage` is enabled, `sitemap.xml` includes `/<tree-id>` (per language with `hreflang` alternates) alongside every Node URL, `llms.txt` links to `/<tree-id>`, and JSON-LD places the Tree's `Dataset` object (`@id: <base>/<tree-id>#dataset`) on `/<tree-id>` (instead of duplicating it across Starting Page and root Node). When `startPage` is absent, `Dataset` stays on `/<tree-id>/<root>`.

## Alternatives rejected

- **Representing the Starting Page as a special Node (`kind: "start"`) inside `nodes[]`.** Rejected because a Starting Page is explicitly *not* a Bubble, has no outgoing graph relations or Canvas position, sits at `/<tree-id>` rather than `/<tree-id>/<node-id>`, and mixing it into `nodes[]` would pollute Spatial Canvas layout, `V-REACH`, and Node type unions.
- **Using `301`/`308` permanent redirect on `/<tree-id>` when `startPage` is absent.** Rejected because enabling `startPage` later in the Editor would be silently ignored by visitors whose browsers cached the permanent redirect.
- **Giving the zoomed-out canvas a path route `/<tree-id>/graph` or maintaining a top-bar `?view=graph` toggle.** Rejected because `graph` is a valid Node id in existing/third-party Trees, and V2.1 unifies focused reading and bird's-eye overview into one continuous zoomable canvas where scrolling out and clicking nodes replaces any explicit view-mode switch.
- **Including `?trail=` in the Node Share button URL.** Rejected because every Node must have its own clean unique direct link (`/<tree-id>/<node-id>`) that opens focused directly on that Node; Trail stays purely for in-session back-navigation.

## Consequences

- #284 and #289 implemented `startPage`, `startPageAddressSet`, `200` vs `307` routing, and Starting Page findability & Editor controls.
- #311 wires `/<tree-id>/<node-id>` straight into the Unified Spatial Canvas's focused camera state, keeps `?view=graph` solely as a graceful compatibility alias for initial overview zoom, and removes all `?view=graph` toggle links from top headers.
