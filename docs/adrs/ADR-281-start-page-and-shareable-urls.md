# ADR-281-start-page-and-shareable-urls: optional non-bubble Starting Page, direct Node URLs, `?view=graph` toggle, and one-click Share contract

- Status: ACCEPTED (frozen) — 2026-12-29
- Issue: #281 — V2 Architecture: Clean-slate V2 ADRs, knowledge graph format (`elsa-graph/1`), cross-tree popup routing, start page, scroll limits, and Fourier bubble
- Specs: `docs/specs/tree-format.md` Section 4.1, `docs/specs/application.md` Sections 4, 6, 16.2–16.5
- Built by: #284 (format, URLs, findability), #287 (Node Share button), #288 (`?view=graph` sync), #289 (`<StartPage />` & Editor Starting Page controls)

## Context

Version 1 opened every Tree immediately on its root Node Bubble (`GET /<tree-id>` redirected to `/<tree-id>/<root>`), leaving creators with no dedicated space for editorial framing, methodology notes, or introductory context before a reader enters the first question. For Version 2, the owner asked for:
1. An **optional Starting Page (`startPage`)** that is **not** inside a Bubble — large display title, generous scrollable rich text, optional cover image, and **one primary CTA button whose label is customizable per language** (defaulting to *"Start tree"* / *"Start boom"*).
2. **Unique shareable links everywhere:** `/<tree-id>` for the Starting Page and `/<tree-id>/<node-id>` for every individual Node, each with a one-click **Share / Copy Link** button, where direct Node links ALWAYS open that exact Node directly (never forcing the recipient through the Starting Page).
3. Seamless URL representation for switching between **Individual Bubble View** and **Graph Canvas View**.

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
   - `GET /<tree-id>/<node-id>`: **always** returns `200 OK` rendering that exact Node directly (bypassing `startPage`), establishing every Node's unique direct link.
   - `?view=graph`: selects Graph Canvas View centered/highlighted on `<node-id>` without allocating a reserved Node id (`graph`) or duplicating canonical URLs (`<link rel="canonical">` always strips `?view=graph` and `?trail=`).
3. **One-click Share / Copy Link button on every Node AND every Starting Page.**
   - On a Starting Page: copies `https://<origin>/<tree-id>` (with `?lang=<tag>` only when non-default).
   - On a Node page: copies `https://<origin>/<tree-id>/<node-id>` (with `?lang=<tag>` only when non-default) — **never** includes `?trail=` or `?view=graph`, so shared Node links are short, canonical, and jump straight to that Node.
4. **Findability alignment.**
   - When `startPage` is enabled, `sitemap.xml` includes `/<tree-id>` (per language with `hreflang` alternates) alongside every Node URL, `llms.txt` links to `/<tree-id>`, and JSON-LD places the Tree's `Dataset` object (`@id: <base>/<tree-id>#dataset`) on `/<tree-id>` (instead of duplicating it across Starting Page and root Node). When `startPage` is absent, `Dataset` stays on `/<tree-id>/<root>`.

## Alternatives rejected

- **Representing the Starting Page as a special Node (`kind: "start"`) inside `nodes[]`.** Rejected because a Starting Page is explicitly *not* a Bubble, has no outgoing graph relations or Canvas position, sits at `/<tree-id>` rather than `/<tree-id>/<node-id>`, and mixing it into `nodes[]` would pollute Graph Canvas View, `V-REACH`, and Node type unions.
- **Using `301`/`308` permanent redirect on `/<tree-id>` when `startPage` is absent.** Rejected because enabling `startPage` later in the Editor would be silently ignored by visitors whose browsers cached the permanent redirect.
- **Giving Graph Canvas View a path route `/<tree-id>/graph`.** Rejected because `graph` is a valid Node id in existing/third-party Trees, and a path route would lose the currently highlighted Node context when toggling between Bubble View and Graph View.
- **Including `?trail=` in the Node Share button URL.** Rejected because the owner explicitly asked for every Node to have its own clean unique direct link (`/<tree-id>/<node-id>`) that opens that specific Node directly; Trail stays purely for in-session back-navigation.

## Consequences

- #284 adds `startPage` to `schemas/elsa-graph-1.json`, `StartPage` types, `startPageAddressSet` in `src/url.ts`, and `sitemap.xml` / JSON-LD / `llms.txt` support.
- #287 ensures every Node's Share button copies canonical `/<tree-id>/<node-id>`.
- #289 builds `<StartPage />`, route wiring (`200` vs `307`), and Editor Starting Page toggle/in-place editing/Preview controls.
