/**
 * A Tree's Theme turned into the one `<style>` element each page emits through
 * `ThemeStyle`, and into the logo its chrome bar shows (docs/specs/application.md section 13,
 * docs/adrs/ADR-38-theme-delivery.md).
 *
 * This is the only module in the application that writes a colour or a font name, and the
 * only place where text from a Tree -- third-party data -- becomes code. Every escape of
 * 13.3 is therefore here and nowhere else, and `tests/stylesheet.test.ts` holds the other
 * half of that bargain: `globals.css` names no colour and no font family of its own.
 *
 * It computes four values and nothing more, and each is one CSS cannot: three readable-on
 * colours, because CSS cannot compare contrast, and the dark end of the palette, because
 * it cannot compare luminance either. Hover shades, borders, washes and the backdrop's
 * opacity are derived in CSS with `color-mix()` from those; this is not a colour system.
 */
import { luminance, readableOn } from './contrast.ts'
import { refusedInFamily } from './tree/grammar.ts'
import { themeHref } from './url.ts'
import type { Colours, ExternalThemePreview, LocalisedText, Theme } from './tree/types.ts'

/**
 * The frontend's plain default look: what a Tree without a Theme is shown in, and what a
 * Tree that gives one part of a Theme gets for the parts it does not give (13.4). It is a
 * quiet neutral palette rather than a lab's, because the frontend carries no lab's
 * branding (core document section 9).
 */
export const DEFAULT_COLOURS: Colours = {
  background: '#fbfaf6',
  surface: '#ffffff',
  text: '#14181c',
  'text-muted': '#5a6470',
  accent: '#33553e',
  'accent-secondary': '#3c5a86',
  danger: '#8a2f26',
}

/**
 * The default type stack: the reader's own system face, so a plain Tree fetches no font.
 *
 * Named face by face rather than as `system-ui`, because on a Linux machine with no desktop
 * -- a server, a CI runner -- `system-ui` resolves through fontconfig to DejaVu Sans, which
 * is wider than the humanist faces tree-format.md 5.7 measured the length limits with, and a
 * Node at those limits then takes one line more than the Bubble has. Arial, or Liberation
 * Sans that fontconfig substitutes for it, has the metrics the limits assume and is on
 * every platform. Windows, macOS and Android still get their own face, named first.
 */
export const DEFAULT_FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Liberation Sans", sans-serif'

/** A colour as the format writes it, re-checked here because this is the sink (13.3). */
const COLOUR = /^#[0-9a-f]{6}$/

/** **[#274]** The background picture's file and opacity as the format writes them (tree-format.md 3.6, 4.3.4), re-checked here for the same reason. */
const BACKGROUND_FILE = /^[a-z0-9]+([._-][a-z0-9]+)*\.(png|jpg|jpeg|webp)$/
const OPACITY = /^(?:0|1|0\.[0-9]?[1-9])$/

/**
 * **[#180]** Where the editor's own interface begins: its chrome bar, its floating controls and
 * the panels of its Sheets carry the attribute, and keep the default look whatever the draft's
 * Theme (application.md 13.1, 24.3; ADR-180-editor-interface-not-themed).
 */
const EDITOR_UI = '[data-editor-ui]'

/**
 * **[#180]** What the editor writes before each of the draft's family names, in its `@font-face`
 * rules and its `:root` block alike. An `@font-face` family hides an installed face of the same
 * name, and a draft may name a face of `DEFAULT_FONT_STACK` -- the library ships Roboto -- which
 * would then draw the editor's own interface in the draft's file where the stack reaches that
 * name. No name of the stack begins with this. One prefix for every name, not one per role, so
 * two roles that share a name still share one family, as on the public page.
 */
export const DRAFT_FAMILY_PREFIX = 'elsa-draft '

/** The logo the page shows, already resolved to the variant this palette calls for. */
export interface ResolvedLogo {
  /** The theme file name; the page asks `themeHref` for its URL. */
  file: string
  alt: LocalisedText
  /** Where clicking it leads, opened in a new tab and never fetched (13.2). */
  url?: string
}

/** How a page addresses a theme file: `themeHref` on the public site, `adminThemeHref` in the editor. */
export type ThemeHref = (treeId: string, file: string) => string

/** What `ThemeStyle` puts in `<head>`. The logo is `themeLogo`'s, for the chrome bar. */
export interface ThemeStyle {
  /** The CSS of the one `<style>` element: `@font-face` rules and the `:root` block; **[#180]** in the editor, the block of its own interface. */
  css: string
  /** The tab icon's theme file name, when the Theme names one. */
  icon?: string
}

/**
 * The Theme of the Tree `treeId`, or its absence, as the page's style. Each of the three
 * parts is taken whole or not at all: a palette is designed as a set, so half a Theme is
 * never merged with half a default (13.4). `treeId` is read only for the fonts' addresses,
 * which are under the Tree's id (18.1); **[#144]** `href` builds them, the admin route's in
 * the editor, whose draft's fonts the public route does not serve. **[#180]** `editor` adds
 * the default look for the editor's own interface: the Theme paints the Tree, not the bars
 * and panels a creator works in. It also names the draft's families apart from that look's
 * type stack (`DRAFT_FAMILY_PREFIX`).
 */
export function themeStyle(theme: Theme | undefined, treeId: string, href: ThemeHref = themeHref, { editor = false }: { editor?: boolean } = {}): ThemeStyle {
  const css = build(theme, paletteOf(theme?.colours), treeId, href, editor)

  return {
    // Every part above is escaped, so this can only fire if one of them stops escaping.
    // The default look is then emitted whole rather than nothing: a page with no custom
    // properties at all would have no colour left to fall back on.
    css: css.toLowerCase().includes('</style') ? build(undefined, DEFAULT_COLOURS, treeId, href, editor) : css,
    icon: theme?.logo?.icon,
  }
}

/**
 * The logo the page shows, or undefined when the Theme names none. Which variant is
 * derived, never declared: `dark` is used when the palette's `background` is dark, so the
 * format needs no key for it and an author cannot get it wrong (13.1).
 *
 * Separate from `themeStyle` because the chrome bar asks only for this, and building the
 * stylesheet again to get it would be work the page throws away.
 */
export function themeLogo(theme: Theme | undefined): ResolvedLogo | undefined {
  const logo = theme?.logo
  if (!logo) return undefined
  const dark = isDark(paletteOf(theme?.colours))
  return { file: (dark && logo.dark) || logo.light, alt: logo.alt, url: logo.url }
}

/**
 * Validated safe public colour preview of a target external Tree's Theme
 * (`ADR-281-cross-tree-routing-and-popup.md`, `application.md` Section 10.1).
 */
export function externalThemePreview(theme: Theme | undefined): ExternalThemePreview {
  const palette = paletteOf(theme?.colours)
  return {
    background: palette.background,
    surface: palette.surface,
    text: palette.text,
    accent: palette.accent,
    'accent-secondary': palette['accent-secondary'],
    onAccent: readableOn(palette.accent, palette),
    onAccentSecondary: readableOn(palette['accent-secondary'], palette),
  }
}

/**
 * The `@font-face` rules and the `:root` block, in that order; **[#180]** in the editor, then
 * the default palette and type stack again on the elements of its own interface, which every
 * element inside them inherits in place of the draft's (13.4). The two blocks select different
 * elements, so neither overrides the other whatever their order. In the editor the draft's
 * families are named under `DRAFT_FAMILY_PREFIX`, so none hides a face of that stack.
 */
function build(theme: Theme | undefined, colours: Colours, treeId: string, href: ThemeHref, editor: boolean): string {
  const prefix = editor ? DRAFT_FAMILY_PREFIX : ''
  const blocks = [...fontFaces(theme, treeId, href, prefix), block(':root', colours, theme, prefix, backgroundImage(theme, treeId, href))]
  if (editor) blocks.push(block(EDITOR_UI, DEFAULT_COLOURS, undefined, ''))
  return blocks.join('\n')
}

/**
 * The seven roles, each the Theme's value when it is a colour and the default for that
 * role when it is not. The loader has already validated these (tree-format.md 4.3.3); the
 * check here is the second one, at the sink, and the two answer different questions.
 */
function paletteOf(colours: Colours | undefined): Colours {
  const palette = { ...DEFAULT_COLOURS }
  for (const role of Object.keys(DEFAULT_COLOURS) as (keyof Colours)[]) {
    const value = colours?.[role]
    if (typeof value === 'string' && COLOUR.test(value)) palette[role] = value
  }
  return palette
}

/**
 * The block of `selector`: the seven roles, the four derived values, the two font stacks and
 * `color-scheme`. **[#180]** Each family is named with `prefix` before it, as `fontFaces` names it.
 * **[#274]** Then `background`'s declarations, the picture behind the page, when there are any.
 */
function block(selector: string, colours: Colours, theme: Theme | undefined, prefix: string, background: string[] = []): string {
  const families = new Map((theme?.fonts ?? []).map((family) => [family.role, quoteFamily(family.family, prefix)]))
  const body = families.get('body')
  const heading = families.get('heading')
  const declarations = [
    ...Object.entries(colours).map(([role, value]) => `--elsa-${role}:${value}`),
    // CSS cannot compute contrast, so these three are computed here and only these three.
    `--elsa-on-accent:${readableOn(colours.accent, colours)}`,
    `--elsa-on-accent-secondary:${readableOn(colours['accent-secondary'], colours)}`,
    `--elsa-on-danger:${readableOn(colours.danger, colours)}`,
    // Nor can CSS ask which end of the palette is the dark one, and a backdrop that is not
    // told brightens the page it is meant to push back: keyed to `text` it is a near-white
    // sheet on a dark Theme. This invents no colour -- it is `text` or `background`, picked
    // -- and it is what makes `--veil` recede whichever way the palette runs (13.1).
    `--elsa-scrim:${darkerOf(colours.text, colours.background)}`,
    `--elsa-font-body:${body ? `${body}, ${DEFAULT_FONT_STACK}` : DEFAULT_FONT_STACK}`,
    // A Tree that gives only `body` has its headings in the body family (4.3.2).
    `--elsa-font-heading:${heading ? `${heading}, var(--elsa-font-body)` : 'var(--elsa-font-body)'}`,
    // The same test that picks the logo variant, so a dark Theme gets dark form controls
    // and scrollbars.
    `color-scheme:${isDark(colours) ? 'dark' : 'light'}`,
    ...background,
  ]
  return `${selector}{\n  ${declarations.join(';\n  ')}\n}`
}

/**
 * **[#274]** The Theme's background picture as the two custom properties the stylesheet's layer
 * behind the page reads (application.md 13.1): its address and how much of it shows. `none` and
 * `0` when the Theme names no picture, or when either value fails its grammar here at the sink --
 * then the page shows its `background` colour alone, as a Tree without the part does, rather than
 * half of it. Written either way, never left out: the editor adds an element per write that
 * overrides the earlier ones declaration for declaration (13.1), so a picture removed must be
 * overridden by a declaration, or the older element would go on drawing it.
 */
function backgroundImage(theme: Theme | undefined, treeId: string, href: ThemeHref): string[] {
  const picture = theme?.['background-image']
  if (!picture || !BACKGROUND_FILE.test(picture.file) || !OPACITY.test(picture.opacity)) {
    return ['--elsa-background-image:none', '--elsa-background-image-opacity:0']
  }
  return [`--elsa-background-image:url('${href(treeId, picture.file)}')`, `--elsa-background-image-opacity:${picture.opacity}`]
}

/**
 * One `@font-face` per file of every family whose name can be quoted safely. A refused
 * family takes its faces with it: serving a font under a name the page cannot use would
 * only cost the reader the download. **[#180]** Each is named with `prefix` before it.
 */
function fontFaces(theme: Theme | undefined, treeId: string, href: ThemeHref, prefix: string): string[] {
  return (theme?.fonts ?? []).flatMap((family) => {
    const name = quoteFamily(family.family, prefix)
    if (!name) return []
    return family.files.map(
      (face) =>
        `@font-face{font-family:${name};font-weight:${face.weight};font-style:${face.style};` +
        `src:url('${href(treeId, face.file)}') format('woff2');font-display:swap}`,
    )
  })
}

/**
 * A family name as a single-quoted CSS string, or null when it must not be emitted at all.
 * A name holding a control character, `;`, `{`, `}` or `<` is refused rather than
 * sanitised: an author who wrote one meant something this format does not offer.
 * **[#180]** `prefix` is this module's own, `''` or `DRAFT_FAMILY_PREFIX`, and needs no escape.
 */
function quoteFamily(family: string, prefix: string): string | null {
  if (refusedInFamily(family)) return null
  return `'${prefix}${family.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
}

/**
 * Whether the palette runs dark. One test, asked in two places -- the logo variant and
 * `color-scheme` -- because 13.1 says it is one rule and the threshold should not be able
 * to drift between them.
 */
function isDark(colours: Colours): boolean {
  return luminance(colours.background) < 0.5
}

/** Whichever of two `#rrggbb` colours is the darker; `a` when they are equally light. */
function darkerOf(a: string, b: string): string {
  return luminance(a) <= luminance(b) ? a : b
}
