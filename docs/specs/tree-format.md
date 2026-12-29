# Knowledge Graph Format — `elsa-graph/1`

> Status: FROZEN — 2026-12-29 (Version 2 clean-slate foundation, issue #281)
> Published JSON Schema: `schemas/elsa-graph-1.json` (served at `/schemas/elsa-graph-1.json`)
> Historical V1 formats (`elsa-tree/1`..`/9`): archived on git branch `version-1.x`. No legacy V1 converters are carried in Version 2.

This document is the public interoperability contract for **ELSA-Decisiontree Version 2**. Any third-party ELSA lab or tool that produces a valid `elsa-graph/1` folder loads cleanly in the application without code changes. Changing the structural shape of `elsa-graph/1` requires a new `architecture` issue and a new format identifier (`elsa-graph/2`).

---

## 1. Overview

A **Tree** (knowledge graph) is a directory holding one JSON file and up to two flat asset directories:

```text
trees/
  <tree-id>/
    tree.json          the whole Tree: manifest, optional Starting Page, Theme, and Nodes
    images/            Node images and optional Starting Page cover image (optional folder)
      <file>
    theme/             Theme assets: logo, icon, WOFF2 fonts, background image (optional folder)
      <file>
```

- `tree.json` is a single UTF-8 JSON object (RFC 8259) carrying `$schema`, `format`, top-level manifest fields, optional `startPage`, optional `theme`, and `nodes` (an ordered array of Node objects).
- The structure is a **directed knowledge graph**:
  - Any `step` Node may hold **any number** (1 or more, unbounded) of named outgoing `relations`.
  - Relations target either a **local Node** (`<node-id>`) in the same Tree — supporting **multi-parent convergence** and **multi-node cycles** — or an **external Node** (`<tree-id>:<node-id>`) in another published Tree.
  - Explanation-only side-bubbles are attached via `options` and open in a Side-Bubble Overlay.
  - Endings are marked explicitly via `terminal: { label }`.
- Every piece of user-facing text is a **localised text** mapping each declared language tag to a string.
- Content limits are **generous sanity ceilings** paired with internal scrolling inside Bubbles and Side-Bubble Overlays (no rigid 8-line cap).
- The file is written and read by tools, carries no comments, and is served byte-identically as a public dataset at `GET /<tree-id>/tree.json`.

---

## 2. Files and Names

| Path | Meaning | Rule |
|---|---|---|
| `<trees-dir>/<tree-id>/` | One Tree folder. | `<tree-id>` must match the `id` grammar (3.1) and must not be a reserved route word (`admin`, `api`, `images`, `labs`, `login`, `schemas`, `theme`). The folder name *is* the Tree's id; there is no `id` key in the manifest. |
| `<trees-dir>/<tree-id>/tree.json` | Published Tree file (sections 4–5). | Required, exact filename. |
| `<trees-dir>/<tree-id>/images/<file>` | Image asset referenced by a Node or `startPage.image`. | Flat directory only (sub-folders ignored). `<file>` matches 3.5. Folder may be absent if no images are used. |
| `<trees-dir>/<tree-id>/theme/<file>` | Theme asset referenced by `theme`. | Flat directory only. `<file>` matches 3.6. Folder may be absent if no theme files are used. |

Beside the Tree folders, the application publishes:

| Path | Public URL | Meaning |
|---|---|---|
| `schemas/elsa-graph-1.json` | `/schemas/elsa-graph-1.json` | JSON Schema (Draft 2020-12) for `elsa-graph/1` (3.9). |

Any other files inside a Tree folder (such as `NOTES.md`, font licence texts in `theme/`, or the store's own `draft.json`, `meta.json`, and collaboration logo assets defined in `docs/specs/labs-and-discovery.md`) are ignored by the `elsa-graph/1` format loader.

---

## 3. Conventions and Grammars

### 3.1 Identifiers (`id`)

```text
^[a-z0-9]+(-[a-z0-9]+)*$        length 1..64
```

Lowercase ASCII letters and digits with single hyphens between groups (e.g., `start`, `prohibited-practices`, `annex-iii-area-5`). Disallowed: uppercase letters, spaces, underscores, dots, leading/trailing/consecutive hyphens, and `:`. Used for `<tree-id>`, Node `id`, Source `id`, and Explainer `id`.

### 3.2 Relation Targets and Local References

- **Local Node reference (`localRef`):** a bare Node `id` (`^[a-z0-9]+(-[a-z0-9]+)*$`, length 1..64). Used for `manifest.root`, `option.target`, and local `relation.target`.
- **External cross-tree reference (`externalRef`):** `<tree-id>:<node-id>`, where both segments match `id` (1..64 chars each, total length 3..129):

```text
^[a-z0-9]+(-[a-z0-9]+)*:[a-z0-9]+(-[a-z0-9]+)*$
```

- **Relation target (`relationTarget`):** either `localRef` or `externalRef`.
  - An `externalRef` whose `<tree-id>` equals the current Tree's own folder id is rejected (`V-RELATIONS`, blocking): intra-tree links must always use the local `<node-id>` form so there is exactly one representation for local vs. cross-tree edges.
  - Single-Tree validation checks the syntax and non-self-tree rule of `externalRef` and does **not** require the external Tree to exist on disk; cross-tree availability is resolved dynamically at runtime (`docs/specs/application.md` Section 10).

### 3.3 Languages and Localised Text

`languages` is a non-empty array of unique lowercase [BCP 47](https://www.rfc-editor.org/info/bcp47) language tags:

```text
^[a-z]{2,3}(-[a-z0-9]{2,8})*$
```

Examples: `en`, `nl`, `de`, `fr`, `pt-br`. The first declared tag is the Tree's **default language**.

A **localised text** (`LocalisedText`) is a JSON object mapping each declared language tag to a non-empty string, with no keys for undeclared languages:

```json
"title": {
  "en": "Jurisdictional scope of the EU AI Act",
  "nl": "Territoriale werkingssfeer van de EU AI-verordening"
}
```

Non-localised values: ids, file names, URLs, image credits, font family names, font licence lines, hex colours, opacity strings, numeric coordinates/seeds, and arbitrary keys under `metadata`.

### 3.4 Plain Text and Rich Text

- **Plain text fields** (`title`, `startPage.title`, `startPage.buttonLabel`, `relation.label`, `option.title`, `terminal.label`, `source.label`, `image.description`, `logo.alt`, `explainer.term`, `explainer.text`, `tags[]`): single-line strings containing no `\n` or `\r` (`V-PLAIN`). Markdown is not interpreted.
- **Rich text fields** (`manifest.description`, `startPage.description`, `node.description`): single JSON strings using `\n` for line breaks and supporting this safe CommonMark subset:
  - Paragraphs separated by a blank line (`\n\n`)
  - `*emphasis*` and `**strong**`
  - Bulleted lists (`- ` or `* `) and numbered lists (`1. `)
  - External links `[text](https://...)` or `[text](http://...)` (opened in a new tab with `rel="noopener noreferrer"`)
  - **Explainer marks** `[words](#explainer-id)` referencing an Explainer declared on the same Node (or on `startPage` for `startPage.description`). Marks may not be nested inside `*emphasis*` or `**strong**` (`V-MARK`).
- Raw HTML (`<` followed by an ASCII letter, `/`, or `!`) is forbidden in all rich text (`V-HTML`, blocking). Headings, tables, footnotes, and inline images are not part of the subset; images belong in `images` or `startPage.image`.

### 3.5 Image File Names (`imageFileName`)

```text
^[a-z0-9]+([._-][a-z0-9]+)*\.(png|jpg|jpeg|gif|webp|svg)$        length 5..128
```

Lowercase ASCII only (case-safe between Windows and Linux), no path separators, no `..`. Resolved exclusively inside `<tree-id>/images/`. Note: web Editor uploads accept raster PNG, JPEG, GIF, and WebP only (magic-byte sniffed; SVG uploads are refused by the Editor for script safety; hand-packaged seed Trees may include `.svg` served exclusively via `<img>`).

### 3.6 Theme File Names

Three role-specific grammars (lowercase ASCII, max 128 chars), resolved exclusively inside `<tree-id>/theme/`:

```text
logoFileName              ^[a-z0-9]+([._-][a-z0-9]+)*\.(svg|png|webp|ico)$
fontFileName              ^[a-z0-9]+([._-][a-z0-9]+)*\.woff2$
backgroundImageFileName   ^[a-z0-9]+([._-][a-z0-9]+)*\.(png|jpg|jpeg|webp)$
```

### 3.7 JSON Rules and Canonical Byte Form

`tree.json` must be valid RFC 8259 JSON (UTF-8 without BOM, single top-level object, no comments, no trailing commas):

- **No duplicate keys (`V-JSON`, blocking):** Checked by a raw-text lexical scan *before* handing the parsed value to schema validation, because `JSON.parse` silently keeps the last key on duplicates.
- **No `null` values (`V-NULL`, blocking)** and **no empty arrays or empty objects (`V-EMPTY`, blocking)** on any key defined by `elsa-graph/1`. Absent optional fields are omitted. Both rules exempt arbitrary author keys inside `metadata`.
- **No unknown keys (`V-KEYS`, blocking):** Enforced via `additionalProperties: false` at every object level except `metadata`.
- **No all-digit keys inside `metadata` (`V-META`, blocking):** Matches `^(?![0-9]+$).+` so JavaScript object serialization preserves `version` first and author key order deterministically.
- **Numeric fields:** Native JSON numbers are used strictly for geometric parameters:
  - `node.position.x` and `node.position.y`: finite JSON numbers in `[-1000000, 1000000]`. The canonical writer rounds coordinates to at most 2 decimal places (`Math.round(n * 100) / 100`, normalizing `-0` to `0`) so canvas drags produce clean diffs.
  - `theme.bubbleShape.seed`: integer in `[-2147483648, 2147483647]`.
  - All other defined scalar fields (`version`, `opacity`, `weight`, colours, ids, text) remain strings.

**Canonical writer byte form (`src/tree/serialise.ts`):**

- Serialized with `JSON.stringify(canonicalObject, null, 2) + '\n'` (2-space indent, `\n` LF, no trailing spaces, UTF-8 without BOM, unescaped non-ASCII characters).
- Fixed object key order matching Sections 4 and 5:
  - `tree`: `$schema`, `format`, `languages`, `root`, `startPage`, `title`, `description`, `tags`, `metadata`, `theme`, `nodes`
  - `startPage`: `title`, `description`, `buttonLabel`, `image`, `explainers`
  - `startPageImage`: `file`, `description`, `credit`
  - `theme`: `logo`, `fonts`, `colours`, `background-image`, `bubbleShape`
  - `logo`: `light`, `dark`, `icon`, `alt`, `url`
  - `fontFamily`: `family`, `role`, `files`, `licence`
  - `fontFile`: `file`, `weight`, `style`
  - `colours`: `background`, `surface`, `text`, `text-muted`, `accent`, `accent-secondary`, `danger`
  - `backgroundImage`: `file`, `opacity`
  - `bubbleShape`: `seed`, `style`
  - `node`: `id`, `title`, `description`, `metadata`, `position`, `sources`, `images`, `relations`, `options`, `explainers`, `terminal`
  - `position`: `x`, `y`
  - `source`: `id`, `kind`, `label`, `url`
  - `image`: `file`, `description`, `credit`, `source`
  - `relation`: `label`, `target`
  - `option`: `title`, `target`
  - `explainer`: `id`, `term`, `text`
  - `terminal`: `label`
  - `metadata`: `version` first, remaining author keys in insertion order
  - `LocalisedText`: language keys in the exact order declared by `manifest.languages`
- **Idempotence:** Reading a canonical `tree.json` and writing it back changes zero bytes. Readers accept any valid JSON formatting; writers emit the canonical byte form.

### 3.8 Text Length Measurement

Text length (`V-LENGTH`) is measured on **counted text** (`src/tree/grammar.ts`):

1. Trim leading and trailing whitespace.
2. Replace every Markdown link `[text](url)` and explainer mark `[text](#id)` with its visible `text`.
3. Count Unicode code points (`[...counted].length`, NFC recommended).

Because V2 Bubbles, Side-Bubble Overlays, and Starting Pages scroll cleanly, V1's estimated line-count check (`V-LINES`) is **retired** in `elsa-graph/1`.

### 3.9 JSON Schema (`schemas/elsa-graph-1.json`) and Draft Schema Derivation

The structural contract is published as a standalone Draft 2020-12 JSON Schema at `schemas/elsa-graph-1.json` (served at `/schemas/elsa-graph-1.json`). It uses `pattern` and structural keywords only (no custom `format` plugins) so any standard JSON Schema validator checks shape independently.

Validation runs in two sequential passes (`src/tree/validate.ts`):
1. **Schema pass:** Checks types, required keys, `additionalProperties: false` (`V-KEYS`), enums, regex patterns, non-null (`V-NULL`), non-empty arrays/objects (`V-EMPTY`), numeric bounds (`V-POSITION`, `V-THEME`), `$schema` (`V-SCHEMA`), `format` (`V-FORMAT`), and single-node kind mutual exclusion (`V-KIND`, `V-TERMINAL`). Any schema violation is reported with `file: 'tree.json'`, `keyPath: <JSON Pointer>`, `rule: 'schema'`, and is always **blocking**.
2. **Content rules pass:** Runs only after the schema pass succeeds, checking cross-field, text-length, graph-topology, and filesystem rules (`V-L10N`, `V-PLAIN`, `V-HTML`, `V-LENGTH`, `V-COUNT`, `V-ROOT`, `V-START-PAGE`, `V-TAGS`, `V-THEME`, `V-NODE`, `V-RELATIONS`, `V-OPTIONS`, `V-ORPHAN`, `V-REACH`, `V-SOURCE`, `V-IMAGE`, `V-EXPLAINER`, `V-MARK`).

**Programmatic Draft Schema (`draftSchema(published)`):**
Never maintain a second hand-written schema file. Derive the draft schema in code via `structuredClone(published)` with exactly four relaxations:
1. Delete `minLength` on `$defs.localisedText.additionalProperties` (allows empty translation strings as advisory to-dos).
2. Delete `minLength` on `$defs.image.properties.credit` and `$defs.startPageImage.properties.credit` (allows blank credit while drafting as an advisory to-do).
3. Remove `title` and `description` from `$defs.node.required` (allows newly created nodes to exist before text is typed).
4. Remove `title` and `description` from `$defs.startPage.required` (allows newly enabled Starting Pages before text is typed).

Every other schema keyword stays blocking in draft mode.

---

## 4. Manifest (Top-Level Fields of `tree.json`)

| Key | Required | Type | Meaning |
|---|---|---|---|
| `$schema` | yes | string | `/schemas/elsa-graph-1.json` or an absolute `http(s)` URL ending with `/schemas/elsa-graph-1.json`. Never fetched at runtime. |
| `format` | yes | const `"elsa-graph/1"` | Exact format identifier. |
| `languages` | yes | `LanguageTag[]` (min 1, unique) | Declared languages. First entry is `defaultLanguage`. |
| `root` | yes | `localRef` | Entry Node id (must reference an existing non-explanation Node in `nodes`). |
| `startPage` | no | `StartPage` (4.1) | Optional non-bubble cover page served at `/<tree-id>`. Absent = disabled. |
| `title` | yes | `LocalisedText` (plain, max 160) | Display name of the Tree. |
| `description` | no | `LocalisedText` (rich, max 10,000) | Summary of the Tree (shown on Overview tiles, JSON-LD `Dataset`, and `llms.txt`). |
| `tags` | no | `LocalisedText[]` (1..16 entries, plain, max 40 each) | Overview filter tags. No duplicate normalized tag (`tagKey`) within any language (`V-TAGS`). |
| `metadata` | yes | object | Required non-empty string `version`; no all-digit keys (`V-META`); remaining keys free-form. |
| `theme` | no | `Theme` (4.3) | Visual identity travelling with the Tree. Absent = default neutral look. |
| `nodes` | yes | `Node[]` (min 1) | Every Node of the Tree in author order (section 5). |

### 4.1 Starting Page (`startPage`)

When present, `GET /<tree-id>` renders an editorial non-bubble cover page instead of redirecting to `root`.

```json
"startPage": {
  "title": {
    "en": "EU AI Act Applicability for Agrifood AI",
    "nl": "Toepasselijkheid van de EU AI-verordening voor Agrifood-AI"
  },
  "description": {
    "en": "Walk through the scope and risk tiers of Regulation (EU) 2024/1689.\n\nUse the button below to begin.",
    "nl": "Doorloop het toepassingsgebied en de risicoklassen van Verordening (EU) 2024/1689.\n\nGebruik de knop hieronder om te starten."
  },
  "buttonLabel": {
    "en": "Start assessment",
    "nl": "Start beoordeling"
  },
  "image": {
    "file": "cover-agrifood.jpg",
    "description": {
      "en": "Precision agriculture greenhouse sensors",
      "nl": "Sensoren in een precisielandbouwkas"
    },
    "credit": "Photo: Example Lab, CC BY 4.0"
  }
}
```

| Key | Required | Type | Meaning |
|---|---|---|---|
| `title` | yes | `LocalisedText` (plain, max 160) | Large display heading on the cover page. |
| `description` | yes | `LocalisedText` (rich, max 20,000) | Generous scrollable editorial introduction supporting paragraphs, emphasis, lists, links, and optional explainer marks. |
| `buttonLabel` | no | `LocalisedText` (plain, max 60) | Custom text for the single primary CTA button entering `root`. When omitted (or empty in a served draft), falls back to chrome `startTree` (`"Start tree"` in `en`, `"Start boom"` in `nl`). |
| `image` | no | `StartPageImage` (`{ file, description, credit }`) | Optional cover image in `images/`. `file` matches 3.5; `description` plain `LocalisedText` (max 300); `credit` non-empty plain string (max 300). |
| `explainers` | no | `Explainer[]` (1..50 entries) | Optional term definitions marked inside `startPage.description` via `[words](#id)`. |

### 4.2 Tree Identity

The Tree's id is its directory name (`<tree-id>`). The manifest never contains an `id` key (`V-KEYS`). Renaming a published Tree directory breaks shared URLs and external cross-tree references pointing at `<tree-id>:<node-id>`.

### 4.3 Theme (`theme`)

When `theme` is present, it must contain at least one of the five optional parts (`V-EMPTY`, `V-THEME`). Each part present must be complete:

1. **`logo`:**
   - `light` (required `logoFileName` in `theme/`)
   - `dark` (optional `logoFileName` in `theme/`, auto-selected when `luminance(colours.background) < 0.5`)
   - `icon` (optional `logoFileName` in `theme/`, used as favicon)
   - `alt` (required plain `LocalisedText`, max 120)
   - `url` (optional absolute `http(s)` URL, opened in a new tab)
2. **`fonts`:** array of 1–2 `FontFamily` objects (at most one per `role`: `'body'` or `'heading'`):
   - `family` (required string, 1..64 chars, must not contain `;`, `{`, `}`, `<`, or Unicode control chars)
   - `role` (`"body"` | `"heading"`)
   - `files` (non-empty array, 1..8 entries): `{ file: fontFileName, weight: "^([1-9][0-9]{2}|1000)(\\s+([1-9][0-9]{2}|1000))?$", style: "normal" | "italic" }`
   - `licence` (required plain string, 1..200 chars)
3. **`colours`:** object with all seven `#rrggbb` lowercase hex roles (`^#[0-9a-f]{6}$`):
   - `background`, `surface`, `text`, `text-muted`, `accent`, `accent-secondary`, `danger`
4. **`background-image`:**
   - `file` (required `backgroundImageFileName` in `theme/`)
   - `opacity` (required string matching `^(?:0|1|0\.[0-9]?[1-9])$`)
5. **`bubbleShape`:** optional parametric Fourier thought-bubble shape configuration (absent = classic round circle):
   - `seed` (required JSON integer in `[-2147483648, 2147483647]`)
   - `style` (required enum: `"organic"` | `"puffy"`)

```json
"bubbleShape": {
  "seed": 42,
  "style": "organic"
}
```

Exact SVG generation and inscribed safe content area mathematics are frozen in `docs/specs/application.md` Section 8 and `docs/adrs/ADR-281-fourier-bubble-shape.md`.

---

## 5. Nodes (`nodes` Array)

`nodes` is a non-empty array of Node objects in author order. Duplicate `id` values fail `V-NODE` (blocking).

| Key | Required | Type | Meaning |
|---|---|---|---|
| `id` | yes | `id` (3.1), unique in Tree | Stable Node identifier used in `/<tree-id>/<node-id>` and targets. |
| `title` | yes | `LocalisedText` (plain, max 160) | Heading shown in Bubble View, Graph Canvas, and link labels. |
| `description` | yes | `LocalisedText` (rich, max 10,000) | Explanatory body rendered inside the scrollable Bubble or Overlay interior. |
| `metadata` | yes | object | Required non-empty string `version`; no all-digit keys (`V-META`); arbitrary extra keys. |
| `position` | no | `CanvasPosition` (5.1) | Optional persisted Graph Canvas `{ x, y }` coordinates. |
| `sources` | no | `Source[]` (1..25 entries, 5.2) | Inline references cited by this Node. |
| `images` | no | `Image[]` (1..25 entries, 5.3) | Index 0 = main image; remaining entries = Carousel. |
| `relations` | see 5.8 | `Relation[]` (min 1, **unbounded**, 5.4) | Outgoing named graph edges (local or cross-tree). Present on `step` Nodes only. |
| `options` | no | `Option[]` (1..32 entries, 5.5) | Side-bubble links to local `explanation` Nodes. Allowed on `step` and `explanation` Nodes; forbidden on `terminal` Nodes. |
| `explainers` | no | `Explainer[]` (1..50 entries, 5.6) | Term definitions marked in this Node's `description`. |
| `terminal` | see 5.8 | `TerminalMarker` (5.7) | Explicit walk-ending marker. Present on `terminal` Nodes only. |

### 5.1 Canvas Position (`position`)

```json
"position": { "x": 320, "y": 140 }
```

Optional `{ x: number, y: number }`, each a finite JSON number in `[-1000000, 1000000]`. When absent, `<GraphCanvas />` computes deterministic automatic layout coordinates at render time.

### 5.2 Source (`sources[]`)

| Key | Required | Type | Meaning |
|---|---|---|---|
| `id` | no | `id` (3.1), unique within Node | Optional handle referenced by `image.source`. |
| `kind` | yes | `"legal"` \| `"case-law"` \| `"literature"` | Reference classification. |
| `label` | yes | `LocalisedText` (plain, max 160) | Visible link text. |
| `url` | yes | absolute `http(s)` URL (`^https?:\/\/[^\s/?#]+(?:[/?#][^\s]*)?$`) | External destination (opened in new tab; never fetched by server). |

### 5.3 Image (`images[]`)

| Key | Required | Type | Meaning |
|---|---|---|---|
| `file` | yes | `imageFileName` (3.5) | File inside this Tree's `images/` folder (must exist). |
| `description` | yes | `LocalisedText` (plain, max 300) | Accessible alternative text (`alt`); not printed as a caption under thumbnails. |
| `credit` | yes | non-empty plain string (max 300) | Attribution and licence. Shown whole in the Enlarged View and bound as accessible description. |
| `source` | no | `id` of a `Source` on the same Node | Optional reference to the Source that originated the picture. |

Index `0` is the Node's **main image** (shown above the title in Bubble View and Side-Bubble Overlays, and as the thumbnail on Option buttons pointing to an explanation Node). Indices `1..n` form the **Carousel** at the Bubble's lower edge.

### 5.4 Relations (`relations[]` — Unbounded)

```json
"relations": [
  {
    "label": { "en": "Yes, places on EU market", "nl": "Ja, brengt op EU-markt" },
    "target": "material-scope"
  },
  {
    "label": { "en": "Check Data Governance ethics tree", "nl": "Bekijk Data Governance ethiekboom" },
    "target": "ethics-data-governance:start"
  }
]
```

| Key | Required | Type | Meaning |
|---|---|---|---|
| `label` | yes | `LocalisedText` (plain, max 80) | Human-readable relation name shown on Bubble relation buttons and Graph Canvas edge labels. |
| `target` | yes | `relationTarget` (3.2) | Local `<node-id>` (non-explanation Node in this Tree, `target !== node.id`) OR external `<tree-id>:<node-id>` (`<tree-id> !== self.id`). |

- **Unbounded count:** `minItems: 1`, **no `maxItems`** in schema and no `V-COUNT` ceiling. A Node may carry 1, 2, 5, 12, or any number of outgoing relations.
- **Cycles & convergence:** Multi-node cycles (`A -> B -> A`) and multi-parent convergence (`A -> C` and `B -> C`) are explicitly valid. Duplicate targets on two distinct named relations of the same Node are allowed.
- **Direct self-loops forbidden:** A local relation where `target === node.id` fails `V-RELATIONS` (blocking).
- **Self-tree external refs forbidden:** An external relation `<tree-id>:<node-id>` where `<tree-id>` equals this Tree's folder id fails `V-RELATIONS` (blocking).

### 5.5 Option (`options[]`)

| Key | Required | Type | Meaning |
|---|---|---|---|
| `title` | yes | `LocalisedText` (plain, max 120) | Side-bubble button label. |
| `target` | yes | `localRef` (3.2) | Local `explanation` Node id in this Tree. Targets within one Node's `options` array must be distinct. |

Options carry no `images` key; the button displays its target Node's main image (`target.images[0]`).

### 5.6 Explainer (`explainers[]`)

| Key | Required | Type | Meaning |
|---|---|---|---|
| `id` | yes | `id` (3.1), unique within Node (or within `startPage`) | Target of `[words](#id)` marks in `description`. |
| `term` | yes | `LocalisedText` (plain, max 80) | Canonical term heading inside the popover. |
| `text` | yes | `LocalisedText` (plain, max 1,000) | Plain-text explanation shown in the portalled popover. |

### 5.7 Terminal Marker (`terminal`)

```json
"terminal": {
  "label": {
    "en": "AI Act does not apply",
    "nl": "AI-verordening niet van toepassing"
  }
}
```

| Key | Required | Type | Meaning |
|---|---|---|---|
| `label` | yes | `LocalisedText` (plain, max 40) | Author's own localised ending wording shown on the Terminal badge. |

### 5.8 Node Kinds

`kind` is derived structurally from the Node's keys (never written as a JSON key):

| Kind | `relations` | `terminal` | `options` | Reached by |
|---|---|---|---|---|
| **`step`** | present (`>= 1`) | absent | optional | `root`, local `relation`, or external `relation` |
| **`terminal`** | absent | present | forbidden | `root`, local `relation`, or external `relation` |
| **`explanation`** | absent | absent | optional | local `option` (opens in Side-Bubble Overlay) |
| **`draft-empty`** *(draft/served only)* | absent | absent | optional | newly created `root` or `relation` target before adding `relations` or `terminal` |

A Node carrying both `relations` and `terminal` fails `V-KIND` (blocking, schema). A `terminal` Node carrying `options` fails `V-TERMINAL` (blocking, schema).

### 5.9 Sanity Ceilings Summary

Every ceiling applies to counted text (3.8) per language unless noted as an array count or ASCII token limit:

| Field | Maximum | Rule | Draft Mode |
|---|---|---|---|
| Tree `title` | 160 chars | `V-LENGTH` | advisory |
| Tree `description` | 10,000 chars | `V-LENGTH` | advisory |
| `startPage.title` | 160 chars | `V-LENGTH` | advisory |
| `startPage.description` | 20,000 chars | `V-LENGTH` | advisory |
| `startPage.buttonLabel` | 60 chars | `V-LENGTH` | advisory |
| `startPage.explainers` | 50 entries | `V-COUNT` | advisory |
| Node `title` | 160 chars | `V-LENGTH` | advisory |
| Node `description` | 10,000 chars | `V-LENGTH` | advisory |
| Relation `label` | 80 chars | `V-LENGTH` | advisory |
| `relations` per Node | **Unbounded** (min 1) | `V-RELATIONS` | min 1 (0 = `draft-empty`, advisory) |
| Option `title` | 120 chars | `V-LENGTH` | advisory |
| `options` per Node | 32 entries | `V-COUNT` | advisory |
| Terminal `label` | 40 chars | `V-LENGTH` | advisory |
| Source `label` | 160 chars | `V-LENGTH` | advisory |
| `sources` per Node | 25 entries | `V-COUNT` | advisory |
| Image `description` | 300 chars | `V-LENGTH` | advisory |
| Image `credit` | 300 chars | `V-LENGTH` | advisory |
| `images` per Node | 25 entries | `V-COUNT` | advisory |
| Explainer `term` | 80 chars | `V-LENGTH` | advisory |
| Explainer `text` | 1,000 chars | `V-LENGTH` | advisory |
| `explainers` per Node | 50 entries | `V-COUNT` | advisory |
| Tag text | 40 chars | `V-LENGTH` | advisory |
| `tags` per Tree | 16 entries | `V-COUNT` | blocking |
| Logo `alt` | 120 chars | `V-LENGTH` | advisory |
| Font `family` | 64 chars | `V-LENGTH` | blocking |
| Font `licence` | 200 chars | `V-LENGTH` | advisory |
| `fonts` in Theme | 2 families, 8 files each | `V-COUNT` | blocking |
| Machine IDs | 64 chars | schema `maxLength` | blocking |
| Asset filenames | 128 chars | schema `maxLength` | blocking |

---

## 6. Loading Seam and Lazy Delivery

- At server startup or Tree publish, the loader (`src/tree/loader.ts`) reads `tree.json` once, validates it, and indexes Nodes by `id` in memory.
- **Individual Bubble View** renders one Node at a time (never sending the whole Tree or unrelated images in a page payload).
- **Graph Canvas View** fetches `GET /<tree-id>/graph.json` (`GraphTopology`), containing Node ids, kinds, titles, positions, option counts, and named relation edges — **zero** descriptions, **zero** full image assets.
- **Dataset download** (`GET /<tree-id>/tree.json`) streams the file's exact bytes on disk with CC BY 4.0 headers.

---

## 7. Validity Rules (Published vs. Draft)

- **Strict validation (`npm run validate`, `openTree(dir)`):** Rejects the Tree if **any** rule fails, collecting every violation in the active pass.
- **Draft & Served validation (`openTree(dir, { draft: true })`, `openTree(dir, { served: true })`):**
  - **Blocking** violations are refused immediately (`422` on Editor writes; Tree refused at startup).
  - **Advisory** violations populate the creator's non-blocking **to-do list** (support only: publishing copies the draft as-is, and live edits to a published Tree reach readers immediately even when advisory to-dos remain open).

### Tree-Level Rules

| Rule | Where | Valid `elsa-graph/1` Requirement | Draft Mode |
|---|---|---|---|
| `V-DIR` | rules | Folder name is a valid `id` (3.1); `tree.json` (or `draft.json`) exists; `images/` and `theme/`, when present, are directories. | blocking |
| `V-JSON` | rules | Valid RFC 8259 UTF-8 JSON object without BOM and with zero duplicate keys in any object (raw lexical scan). | blocking |
| `V-SCHEMA` | schema | `$schema` equals `/schemas/elsa-graph-1.json` or an `http(s)` URL ending in `/schemas/elsa-graph-1.json`. | blocking |
| `V-FORMAT` | schema | `format` equals `"elsa-graph/1"`. | blocking |
| `V-NULL` | schema | No `null` on any format-defined key (`metadata` exempt). | blocking |
| `V-EMPTY` | schema | No empty array or empty object on any format-defined key (`metadata` exempt). | blocking |
| `V-LANG` | schema | `languages` is a non-empty array of unique valid BCP 47 language tags. | blocking |
| `V-ROOT` | rules | `root` references an existing Node in `nodes` that is a `step` or `terminal` (never an `explanation` Node). | blocking if `root` missing or targeted by an Option; advisory if `root` is `draft-empty` |
| `V-START-PAGE` | schema, rules | When `startPage` is present: valid shape (schema); `startPage.image.file` exists in `images/`; `startPage.explainers` ids unique and every explainer marked in `startPage.description` in every declared language; every `[words](#id)` mark resolves to a `startPage.explainers` entry. | blocking for shape, missing image file, duplicate explainer id; advisory for empty text/credit, unmarked explainer, or dangling mark |
| `V-META` | schema | `metadata.version` is a non-empty string; no key in `metadata` consists solely of ASCII digits. | blocking |
| `V-KEYS` | schema | No unknown keys anywhere except inside `metadata`. | blocking |
| `V-REACH` | rules | Every Node in `nodes` is reachable from `root` via cycle-safe BFS following local `relations` and `options` (external `<tree-id>:<node-id>` edges are not traversed). | advisory |
| `V-TAGS` | rules | No two `tags` entries have the same `tagKey` (trimmed, NFC, lowercase) in any declared language. | blocking (`V-COUNT` > 16 tags is also blocking) |
| `V-THEME` | schema, rules | `theme`, when present, has at least one valid part; every named file exists in `theme/`; at most one font family per `role`; `colours` has all 7 `#rrggbb` roles; `background-image.opacity` matches grammar; `bubbleShape.seed` is an integer in `[-2147483648, 2147483647]` and `style` is `'organic'` or `'puffy'`; font `family` has no forbidden CSS chars. | blocking |

### Text & Count Rules

| Rule | Where | Valid `elsa-graph/1` Requirement | Draft Mode |
|---|---|---|---|
| `V-L10N` | rules | Every `LocalisedText` provides a non-empty string for every declared language and no undeclared language keys. | blocking for undeclared language key; advisory for missing/empty declared language |
| `V-PLAIN` | rules | Plain-text fields contain no `\n` or `\r`. | blocking |
| `V-HTML` | rules | Rich-text fields contain no raw HTML (`/<[a-zA-Z/!]/`). | blocking |
| `V-LENGTH` | rules | Counted text length (3.8) is within the Section 5.9 ceiling for every declared language. | advisory (blocking for `font.family` > 64) |
| `V-COUNT` | rules | Bounded arrays are within Section 5.9 ceilings (`relations` is unbounded). | blocking for `tags` (> 16) and `fonts` (> 2 families / > 8 files); advisory for `sources`, `options`, `images`, `explainers` |

### Node-Level Rules

| Rule | Where | Valid `elsa-graph/1` Requirement | Draft Mode |
|---|---|---|---|
| `V-NODE` | schema, rules | Non-empty `nodes`; every Node has unique valid `id`, `title`, `description`, `metadata`. | blocking for invalid/duplicate `id` or missing `metadata`; advisory for missing/empty `title` or `description` |
| `V-POSITION` | schema | When `position` is present, `x` and `y` are finite numbers in `[-1000000, 1000000]`. | blocking |
| `V-KIND` | schema | A Node carries at most one of `relations` and `terminal`. | blocking |
| `V-RELATIONS` | schema, rules | `relations`, when present, has at least 1 entry (`minItems: 1`, **no `maxItems`**), each `{ label, target }`. Local target must reference an existing non-explanation Node with `target !== node.id` (no direct self-loop; multi-node cycles valid). External target `<tree-id>:<node-id>` must match grammar and satisfy `<tree-id> !== self.id`. | blocking for malformed target, missing local target, direct self-loop, or self-tree external ref; advisory if local target is currently `draft-empty` or `explanation` |
| `V-OPTIONS` | schema, rules | `options`, when present, is non-empty, each `{ title, target }` with local `target` referencing distinct existing `explanation` Nodes in the same Tree. | blocking for missing target or duplicate target within the same Node's `options`; advisory if target is not an `explanation` Node |
| `V-ORPHAN` | rules | Every Node lacking both `relations` and `terminal` is targeted by at least one `option` (otherwise it is an unfinished step). | advisory |
| `V-TERMINAL` | schema | `terminal` is `{ label }`; a Terminal Node has neither `relations` nor `options`. | blocking |
| `V-SOURCE` | schema, rules | Valid `kind`, `label`, `http(s)` `url`, optional `id`; Source ids unique within the Node. | blocking |
| `V-IMAGE` | schema, rules | Valid `file` (exists in `images/`), `description`, `credit`; optional `source` references a Source `id` on the same Node. | blocking for shape, missing file, or invalid `source` ref; advisory for empty `credit` or `description` |
| `V-EXPLAINER` | schema, rules | Unique `id` within the Node; each explainer marked at least once in `description` in every declared language. | blocking for shape or duplicate `id`; advisory for unmarked explainer |
| `V-MARK` | rules | Every `[words](#id)` mark in `description` has non-empty text, names an existing `explainer.id` on the same Node (or `startPage`), and is not nested inside `*emphasis*` or `**strong**`. | advisory for dangling mark; blocking for emphasised/empty mark |

---

## 8. Complete Example Tree (English and Dutch)

This canonical `elsa-graph/1` Tree demonstrates `startPage`, `theme.bubbleShape`, `position`, unbounded `relations`, a local multi-node cycle (`risk-check <-> scope-review`), multi-parent convergence, a cross-tree `<tree-id>:<node-id>` relation, `options` (side-bubble), `sources`, `images`, `explainers`, and `terminal`:

```json
{
  "$schema": "/schemas/elsa-graph-1.json",
  "format": "elsa-graph/1",
  "languages": [
    "en",
    "nl"
  ],
  "root": "scope-review",
  "startPage": {
    "title": {
      "en": "EU AI Act Applicability Explorer",
      "nl": "Verkenner toepasselijkheid EU AI-verordening"
    },
    "description": {
      "en": "Explore whether Regulation (EU) 2024/1689 applies to your agrifood AI system.\n\nSwitch freely between Individual Bubble View and the bird's-eye Graph Canvas at any step.",
      "nl": "Verken of Verordening (EU) 2024/1689 van toepassing is op uw agrifood-AI-systeem.\n\nSchakel op elke stap tussen de Individuele Bubbelweergave en het Grafiekcanvas."
    },
    "buttonLabel": {
      "en": "Begin assessment",
      "nl": "Start beoordeling"
    }
  },
  "title": {
    "en": "EU AI Act Applicability (Example)",
    "nl": "Toepasselijkheid EU AI-verordening (Voorbeeld)"
  },
  "description": {
    "en": "A minimal elsa-graph/1 knowledge graph illustrating cycles, cross-tree links, Starting Page, and Fourier bubbles.",
    "nl": "Een minimale elsa-graph/1-kennisgrafiek met cycli, kruisboomlinks, startpagina en Fourier-bubbels."
  },
  "tags": [
    {
      "en": "AI Act",
      "nl": "AI-verordening"
    },
    {
      "en": "Agrifood",
      "nl": "Agrifood"
    }
  ],
  "metadata": {
    "version": "1.0",
    "author": "ELSA-Lab for sustainable food systems, Wageningen University"
  },
  "theme": {
    "colours": {
      "background": "#fbfaf6",
      "surface": "#ffffff",
      "text": "#14181c",
      "text-muted": "#5a6470",
      "accent": "#159a2f",
      "accent-secondary": "#159a2f",
      "danger": "#8a2f26"
    },
    "bubbleShape": {
      "seed": 42,
      "style": "organic"
    }
  },
  "nodes": [
    {
      "id": "scope-review",
      "title": {
        "en": "Does your system fall under EU AI Act scope?",
        "nl": "Valt uw systeem onder de EU AI-verordening?"
      },
      "description": {
        "en": "Check whether you act as a [provider](#provider) or deployer whose AI system or outputs are used in the European Union.",
        "nl": "Controleer of u optreedt als [aanbieder](#provider) of gebruiksverantwoordelijke met een AI-systeem of uitvoer in de Europese Unie."
      },
      "metadata": {
        "version": "1.0"
      },
      "position": {
        "x": 0,
        "y": 0
      },
      "sources": [
        {
          "id": "art-2",
          "kind": "legal",
          "label": {
            "en": "Article 2 AI Act (Scope)",
            "nl": "Artikel 2 AI-verordening (Toepassingsgebied)"
          },
          "url": "https://eur-lex.europa.eu/eli/reg/2024/1689/oj"
        }
      ],
      "relations": [
        {
          "label": {
            "en": "Yes, in EU scope",
            "nl": "Ja, binnen EU-reikwijdte"
          },
          "target": "risk-check"
        },
        {
          "label": {
            "en": "No, outside EU scope",
            "nl": "Nee, buiten EU-reikwijdte"
          },
          "target": "outside-scope"
        },
        {
          "label": {
            "en": "Explore Data Governance Ethics Tree",
            "nl": "Verken ethiekboom Datagovernance"
          },
          "target": "ethics-data-governance:start"
        }
      ],
      "options": [
        {
          "title": {
            "en": "Research and testing exclusion",
            "nl": "Uitzondering onderzoek en testen"
          },
          "target": "research-exclusion"
        }
      ],
      "explainers": [
        {
          "id": "provider",
          "term": {
            "en": "Provider",
            "nl": "Aanbieder"
          },
          "text": {
            "en": "A natural or legal person that develops an AI system and places it on the market or puts it into service under its own name or trademark.",
            "nl": "Een natuurlijke of rechtspersoon die een AI-systeem ontwikkelt en onder eigen naam of merk in de handel brengt of in gebruik stelt."
          }
        }
      ]
    },
    {
      "id": "risk-check",
      "title": {
        "en": "Check prohibited practices and high-risk tiers",
        "nl": "Controleer verboden praktijken en hoog risico"
      },
      "description": {
        "en": "Assess Article 5 prohibited practices and Annex I / Annex III high-risk categories, or revisit scope if an exclusion may apply.",
        "nl": "Beoordeel verboden praktijken onder artikel 5 en hoog-risicocategorieën in bijlage I / III, of keer terug naar reikwijdte bij een mogelijke uitzondering."
      },
      "metadata": {
        "version": "1.0"
      },
      "position": {
        "x": 360,
        "y": -80
      },
      "relations": [
        {
          "label": {
            "en": "Re-check EU scope exclusions",
            "nl": "Hercontroleer EU-uitzonderingen"
          },
          "target": "scope-review"
        },
        {
          "label": {
            "en": "Exempt under Article 2",
            "nl": "Vrijgesteld onder artikel 2"
          },
          "target": "outside-scope"
        }
      ]
    },
    {
      "id": "research-exclusion",
      "title": {
        "en": "Scientific research exclusion (Art. 2(6))",
        "nl": "Uitzondering wetenschappelijk onderzoek (Art. 2 lid 6)"
      },
      "description": {
        "en": "AI systems specifically developed and put into service for the sole purpose of scientific research and development fall outside the Act.",
        "nl": "AI-systemen die uitsluitend zijn ontwikkeld en in gebruik genomen voor wetenschappelijk onderzoek en ontwikkeling vallen buiten de verordening."
      },
      "metadata": {
        "version": "1.0"
      }
    },
    {
      "id": "outside-scope",
      "title": {
        "en": "The EU AI Act does not apply",
        "nl": "De EU AI-verordening is niet van toepassing"
      },
      "description": {
        "en": "Other frameworks such as the GDPR, Product Safety Regulation, or sector-specific rules may still apply.",
        "nl": "Andere kaders zoals de AVG, de Verordening productveiligheid of sectorspecifieke regels kunnen nog steeds gelden."
      },
      "metadata": {
        "version": "1.0"
      },
      "position": {
        "x": 360,
        "y": 140
      },
      "terminal": {
        "label": {
          "en": "Does not apply",
          "nl": "Niet van toepassing"
        }
      }
    }
  ]
}
```

---

## 9. Single-Language Tree

A Tree declaring one language (for example, `"languages": ["de"]`) writes only `"de"` inside every `LocalisedText`. The frontend hides no content, requires no fallback language for Tree text, emits no `hreflang` alternates in `sitemap.xml` or `<head>`, and falls back UI chrome to English (`docs/specs/application.md` Section 3).

---

## 10. Evolution Policy

- Adding a new optional key that does not invalidate existing `elsa-graph/1` files or changing structural constraints requires an `architecture` issue and bumping to `elsa-graph/2` (`schemas/elsa-graph-2.json`).
- `schemas/elsa-graph-1.json` remains published at `/schemas/elsa-graph-1.json` once released.

---

## 11. Decision Index

- `docs/adrs/ADR-281-clean-slate-v2-baseline.md`
- `docs/adrs/ADR-281-elsa-graph-1.md`
- `docs/adrs/ADR-281-scroll-limits-and-bubble-interior.md`
- `docs/adrs/ADR-281-fourier-bubble-shape.md`
- `docs/adrs/ADR-281-start-page-and-shareable-urls.md`
