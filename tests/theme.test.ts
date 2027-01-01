/**
 * The Theme as it reaches the page (docs/specs/application.md section 13,
 * ADR-38-theme-delivery): the one `<style>` string the root layout emits, the four
 * values that cannot be derived in CSS, and the escaping of the one place in this
 * application where third-party text becomes code.
 *
 * Most cases load a real Tree through the loader, as section 7 asks. The escaping cases
 * cannot: the loader rejects a Theme carrying a `;` in a family name, and the check this
 * file exercises is the second one, at the sink, which exists precisely for the day
 * something reaches `theme.ts` that the loader did not see. Those Themes are written here.
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'
import { DEFAULT_COLOURS, DEFAULT_FONT_STACK, DRAFT_FAMILY_PREFIX, externalThemePreview, themeLogo, themeStyle } from '../src/theme.ts'
import { openTree } from '../src/tree/loader.ts'
import type { Colours, Theme } from '../src/tree/types.ts'
import { adminThemeHref } from '../src/url.ts'

const here = path.dirname(fileURLToPath(import.meta.url))

/**
 * The Tree with a Theme is the example Tree: its palette runs dark and it gives a `heading`
 * family only, so the dark branch of 13.1 and the body fallback of tree-format.md 4.3.2 are
 * both exercised on a real Tree. The first Tree's Theme, light and with both families, is
 * served as itself in `tests/theme-route.test.ts` and `tests/browser/theme.spec.ts`.
 */
const themedTree = await openTree(path.join(here, '..', 'trees', 'ai-act-example'))
/** The interoperability fixture that carries no Theme at all (application.md 13.4). */
const plainTree = await openTree(path.join(here, 'fixtures', 'single-language'))

/** The value of one custom property in an emitted `:root` block. */
function property(css: string, name: string): string | undefined {
  return new RegExp(`--elsa-${name}:\\s*([^;\\n]+)`).exec(css)?.[1]?.trim()
}

/** The relative luminance of `#rrggbb`, WCAG 2 -- written out so the test computes it too. */
function luminance(hex: string): number {
  const channel = (from: number): number => {
    const value = parseInt(hex.slice(from, from + 2), 16) / 255
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
}

function contrast(a: string, b: string): number {
  const first = luminance(a)
  const second = luminance(b)
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05)
}

describe('the seven roles become the seven properties', () => {
  test('a themed Tree emits exactly the manifest values', () => {
    const colours = themedTree.manifest.theme!.colours!
    const { css } = themeStyle(themedTree.manifest.theme, themedTree.id)

    for (const [role, value] of Object.entries(colours)) {
      expect(property(css, role), role).toBe(value)
    }
  })

  test('a Tree with no Theme emits the default palette, not an empty block', () => {
    const { css } = themeStyle(plainTree.manifest.theme, plainTree.id)

    expect(plainTree.manifest.theme).toBeUndefined()
    for (const [role, value] of Object.entries(DEFAULT_COLOURS)) {
      expect(property(css, role), role).toBe(value)
    }
  })

  test('there is no eighth role', () => {
    const { css } = themeStyle(themedTree.manifest.theme, themedTree.id)
    const emitted = [...css.matchAll(/--elsa-([a-z-]+):/g)].map((match) => match[1]!)

    // The seven of tree-format.md 4.3.3, the four derived of 13.1, and the two font roles;
    // **[#274]** and the background picture's two, which are not colours.
    expect(new Set(emitted)).toEqual(
      new Set([
        ...Object.keys(DEFAULT_COLOURS),
        'on-accent',
        'on-accent-secondary',
        'on-danger',
        'scrim',
        'font-body',
        'font-heading',
        'background-image',
        'background-image-opacity',
      ]),
    )
  })

  test('the default palette is readable, so a Tree without a Theme is not a broken page', () => {
    // The one thing a default must be. A Theme's own palette is its author's
    // responsibility (tree-format.md 4.3.3); this one is ours.
    expect(contrast(DEFAULT_COLOURS.text, DEFAULT_COLOURS.background)).toBeGreaterThan(7)
    expect(contrast(DEFAULT_COLOURS.text, DEFAULT_COLOURS.surface)).toBeGreaterThan(7)
  })
})

describe('the four values CSS cannot compute', () => {
  test.for([
    ['accent', 'on-accent'],
    ['accent-secondary', 'on-accent-secondary'],
    ['danger', 'on-danger'],
  ] as const)('%s: the better-contrasting of text and background', ([role, derived]) => {
    const colours = themedTree.manifest.theme!.colours!
    const { css } = themeStyle(themedTree.manifest.theme, themedTree.id)
    const on = colours[role]

    const better = contrast(colours.text, on) >= contrast(colours.background, on) ? colours.text : colours.background
    expect(property(css, derived)).toBe(better)
  })

  test('the derived colour is the readable one, whichever way the palette runs', () => {
    // Issue #36 measured that the first Tree's own site paints white on its yellow accent
    // (1.58:1) where near-black reads at 8.60:1. The rule picks the readable one, and it
    // does so for a light accent on a light page and a light accent on a dark page alike.
    const light = { ...DEFAULT_COLOURS, background: '#ffffff', text: '#2d2e33', accent: '#ffc600' }
    const dark = { ...DEFAULT_COLOURS, background: '#161a1d', text: '#eef1f2', accent: '#ffc600' }

    expect(property(themeStyle({ colours: light }, 'a-tree').css, 'on-accent')).toBe('#2d2e33')
    expect(property(themeStyle({ colours: dark }, 'a-tree').css, 'on-accent')).toBe('#161a1d')
  })

  test.for([
    ['a light palette', { ...DEFAULT_COLOURS, background: '#ffffff', text: '#2d2e33' }, '#2d2e33'],
    ['a dark palette', { ...DEFAULT_COLOURS, background: '#161a1d', text: '#eef1f2' }, '#161a1d'],
  ] as const)('the scrim is the dark end of %s', ([, colours, expected]) => {
    expect(property(themeStyle({ colours }, 'a-tree').css, 'scrim')).toBe(expected)
  })

  test('the scrim is never lighter than the page it lies over, whichever Theme is served', () => {
    // The invariant the backdrop of `.enlarged` rests on (globals.css `--veil`): a scrim
    // keyed to `text` is a near-white sheet on a dark Theme, which is the opposite of what
    // a backdrop is for. Measured on both Themes this repository ships, and on the default.
    const first = themedTree.manifest.theme!.colours!
    const palettes: Colours[] = [
      DEFAULT_COLOURS,
      first,
      { ...DEFAULT_COLOURS, background: '#ffffff', text: '#2d2e33' },
    ]

    for (const colours of palettes) {
      const scrim = property(themeStyle({ colours }, 'a-tree').css, 'scrim')!

      expect(luminance(scrim)).toBeLessThanOrEqual(luminance(colours.background))
      expect(luminance(scrim)).toBeLessThanOrEqual(luminance(colours.text))
    }
  })
})

describe('the fonts', () => {
  test('one @font-face per file, weight and style verbatim, served from the Tree', () => {
    const families = themedTree.manifest.theme!.fonts!
    const { css } = themeStyle(themedTree.manifest.theme, themedTree.id)

    for (const family of families) {
      for (const face of family.files) {
        const rule = [...css.matchAll(/@font-face\{([^}]*)\}/g)]
          .map((match) => match[1]!)
          .find((body) => body.includes(`url('/ai-act-example/theme/${face.file}')`))

        expect(rule, face.file).toBeDefined()
        expect(rule).toContain(`font-family:'${family.family}'`)
        expect(rule).toContain(`font-weight:${face.weight}`)
        expect(rule).toContain(`font-style:${face.style}`)
        expect(rule).toContain("format('woff2')")
        // A slow font must never blank the text (13.1).
        expect(rule).toContain('font-display:swap')
      }
    }
  })

  test('**[#144]** in the editor the faces come from the admin route, which serves the draft’s files', () => {
    const { css } = themeStyle(themedTree.manifest.theme, themedTree.id, adminThemeHref)
    const face = themedTree.manifest.theme!.fonts![0]!.files[0]!.file
    expect(css).toContain(`url('/admin/api/trees/ai-act-example/theme/${face}')`)
    expect(css).not.toContain("url('/ai-act-example/theme/")
  })

  test('each role becomes its property, and a role the Tree omits gets its documented fallback', () => {
    const families = themedTree.manifest.theme!.fonts!
    const { css } = themeStyle(themedTree.manifest.theme, themedTree.id)
    const body = families.find((family) => family.role === 'body')
    const heading = families.find((family) => family.role === 'heading')

    // The example Tree gives `heading` only, so its running text is the default stack --
    // the fallback tree-format.md 4.3.2 states, checked against a Tree that relies on it.
    expect(property(css, 'font-body')).toBe(body ? `'${body.family}', ${DEFAULT_FONT_STACK}` : DEFAULT_FONT_STACK)
    expect(property(css, 'font-heading')).toBe(
      heading ? `'${heading.family}', var(--elsa-font-body)` : 'var(--elsa-font-body)',
    )
  })

  test('a Tree that gives only a body family has its headings in that family', () => {
    const { css } = themeStyle({
      fonts: [
        {
          family: 'Open Sans',
          role: 'body',
          licence: 'SIL Open Font License 1.1',
          files: [{ file: 'open-sans-400.woff2', weight: '400', style: 'normal' }],
        },
      ],
    }, 'a-tree')

    expect(property(css, 'font-body')).toBe(`'Open Sans', ${DEFAULT_FONT_STACK}`)
    expect(property(css, 'font-heading')).toBe('var(--elsa-font-body)')
  })

  test('a Tree with no fonts gets the default stack for both roles', () => {
    const { css } = themeStyle(plainTree.manifest.theme, plainTree.id)

    expect(property(css, 'font-body')).toBe(DEFAULT_FONT_STACK)
    expect(property(css, 'font-heading')).toBe('var(--elsa-font-body)')
    expect(css).not.toContain('@font-face')
  })
})

describe('**[#180]** in the editor the draft’s families never take a name of the default stack', () => {
  /** Each name of `DEFAULT_FONT_STACK`, unquoted: a family a draft may give, as the library's Roboto. */
  const STACK_NAMES = DEFAULT_FONT_STACK.split(',').map((name) => name.trim().replace(/^"(.*)"$/, '$1'))

  /** The family name of every `@font-face` rule in `css`, unquoted. */
  function faceNames(css: string): string[] {
    return [...css.matchAll(/@font-face\{font-family:'((?:[^'\\]|\\.)*)'/g)].map((match) => match[1]!)
  }

  const bodyFamily = (name: string): Theme => ({
    fonts: [{ family: name, role: 'body', licence: 'x', files: [{ file: 'f.woff2', weight: '400', style: 'normal' }] }],
  })

  // An @font-face family hides an installed face of the same name, and a browser matches family
  // names without regard to case; the editor's own interface is drawn in this stack (ADR-180).
  test.for(STACK_NAMES)('a draft family named %j gets no @font-face under any name of the stack', (name) => {
    const faces = faceNames(themeStyle(bodyFamily(name), 'a-tree', adminThemeHref, { editor: true }).css)

    expect(faces).toHaveLength(1)
    expect(faces.filter((face) => STACK_NAMES.some((stacked) => stacked.toLowerCase() === face.toLowerCase()))).toEqual([])
  })

  test('the Tree still gets its families: each role names the same family its @font-face rules declare', () => {
    const { css } = themeStyle({ fonts: [...bodyFamily('Roboto').fonts!, { family: 'Faustina', role: 'heading', licence: 'x', files: [{ file: 'g.woff2', weight: '400', style: 'normal' }] }] }, 'a-tree', adminThemeHref, { editor: true })

    expect(faceNames(css)).toEqual([`${DRAFT_FAMILY_PREFIX}Roboto`, `${DRAFT_FAMILY_PREFIX}Faustina`])
    expect(property(css, 'font-body')).toBe(`'${DRAFT_FAMILY_PREFIX}Roboto', ${DEFAULT_FONT_STACK}`)
    expect(property(css, 'font-heading')).toBe(`'${DRAFT_FAMILY_PREFIX}Faustina', var(--elsa-font-body)`)
  })

  test('per name, not per role: the first Tree’s two sets of Open Sans are still one family', async () => {
    const firstTree = await openTree(path.join(here, '..', 'trees', 'ai-act-applicability-agrifood'))
    const { css } = themeStyle(firstTree.manifest.theme, firstTree.id, adminThemeHref, { editor: true })

    expect(firstTree.manifest.theme!.fonts!.map((family) => family.family)).toEqual(['Open Sans', 'Open Sans'])
    expect(new Set(faceNames(css))).toEqual(new Set([`${DRAFT_FAMILY_PREFIX}Open Sans`]))
    expect(property(css, 'font-body')).toBe(`'${DRAFT_FAMILY_PREFIX}Open Sans', ${DEFAULT_FONT_STACK}`)
    expect(property(css, 'font-heading')).toBe(`'${DRAFT_FAMILY_PREFIX}Open Sans', var(--elsa-font-body)`)
  })

  test('the editor’s own interface is in the default stack; the public page names the families as the Tree does', () => {
    const editor = themeStyle(bodyFamily('Roboto'), 'a-tree', adminThemeHref, { editor: true }).css
    const ui = editor.slice(editor.indexOf('[data-editor-ui]{'))

    expect(property(ui, 'font-body')).toBe(DEFAULT_FONT_STACK)
    expect(property(ui, 'font-heading')).toBe('var(--elsa-font-body)')
    expect(faceNames(themeStyle(bodyFamily('Roboto'), 'a-tree').css)).toEqual(['Roboto'])
  })
})

describe('the parts are independent (13.4)', () => {
  const theme = (): Theme => structuredClone(themedTree.manifest.theme!)

  test('colours only: those colours, the default stack, no logo', () => {
    const { css } = themeStyle({ colours: theme().colours }, 'a-tree')

    expect(property(css, 'accent')).toBe(themedTree.manifest.theme!.colours!.accent)
    expect(property(css, 'font-body')).toBe(DEFAULT_FONT_STACK)
    expect(themeLogo({ colours: theme().colours })).toBeUndefined()
  })

  test('fonts only: the default palette, those families', () => {
    const { css } = themeStyle({ fonts: theme().fonts }, 'a-tree')

    expect(property(css, 'background')).toBe(DEFAULT_COLOURS.background)
    expect(css).toContain('@font-face')
  })

  test('logo only: the default palette and stack, that logo', () => {
    const { css } = themeStyle({ logo: theme().logo }, 'a-tree')

    expect(property(css, 'background')).toBe(DEFAULT_COLOURS.background)
    expect(property(css, 'font-body')).toBe(DEFAULT_FONT_STACK)
    expect(themeLogo({ logo: theme().logo })?.file).toBe(themedTree.manifest.theme!.logo!.light)
  })
})

describe('the logo variant is derived from the palette, never declared (13.1)', () => {
  const logo = {
    light: 'light.svg',
    dark: 'dark.svg',
    icon: 'icon.png',
    alt: { en: 'A lab' },
    url: 'https://example.org',
  }
  const dark: Colours = { ...DEFAULT_COLOURS, background: '#101418', surface: '#1b2026', text: '#f2f4f6' }

  test('a light palette shows the light variant', () => {
    expect(themeLogo({ logo, colours: { ...DEFAULT_COLOURS } })?.file).toBe('light.svg')
  })

  test('a dark palette shows the dark variant, and says so to the browser', () => {
    expect(themeLogo({ logo, colours: dark })?.file).toBe('dark.svg')
    expect(themeStyle({ logo, colours: dark }, 'a-tree').css).toContain('color-scheme:dark')
  })

  test('a dark palette with no dark variant still shows the light one', () => {
    const { light, alt } = logo
    expect(themeLogo({ logo: { light, alt }, colours: dark })?.file).toBe('light.svg')
  })

  test('the alt text and the link travel with it, and the tab icon with the style', () => {
    const shown = themeLogo({ logo })

    expect(shown?.alt).toEqual(logo.alt)
    expect(shown?.url).toBe(logo.url)
    expect(themeStyle({ logo }, 'a-tree').icon).toBe('icon.png')
  })
})

describe('**[#274]** the background picture (13.1, tree-format.md 4.3.4)', () => {
  const picture = (file: string, opacity: string): Theme => ({ 'background-image': { file, opacity } })

  test('its address and its opacity become the two properties the layer behind the page reads', async () => {
    const tree = await openTree(path.join(here, 'fixtures', 'background-image'))
    const { css } = themeStyle(tree.manifest.theme, tree.id)

    expect(property(css, 'background-image')).toBe(`url('/${tree.id}/theme/field.jpg')`)
    expect(property(css, 'background-image-opacity')).toBe('0.3')
    // A part of its own (13.4): the palette is the default's, untouched.
    expect(property(css, 'background')).toBe(DEFAULT_COLOURS.background)
  })

  test('in the editor the picture comes from the admin route, which serves the draft’s files', () => {
    const { css } = themeStyle(picture('field.jpg', '0.5'), 'a-tree', adminThemeHref, { editor: true })
    expect(property(css, 'background-image')).toBe(`url('${adminThemeHref('a-tree', 'field.jpg')}')`)
  })

  test('a Theme without one writes none and 0, so the layer draws nothing and an earlier element in the editor is overridden', () => {
    for (const theme of [themedTree.manifest.theme, undefined]) {
      const { css } = themeStyle(theme, 'a-tree', adminThemeHref, { editor: true })
      expect(property(css, 'background-image')).toBe('none')
      expect(property(css, 'background-image-opacity')).toBe('0')
    }
  })

  test.for([
    ['a name outside the grammar', "x.jpg');}body{color:red", '0.3'],
    ['a logo extension', 'field.svg', '0.3'],
    ['an opacity above 1', 'field.jpg', '1.5'],
    ['an opacity with a trailing zero', 'field.jpg', '0.50'],
    ['an opacity that is CSS', 'field.jpg', '0.3;}body{color:red'],
  ])('%s is checked again at the sink and nothing of the part is emitted', ([, file, opacity]) => {
    const { css } = themeStyle(picture(file!, opacity!), 'a-tree')
    expect(property(css, 'background-image')).toBe('none')
    expect(property(css, 'background-image-opacity')).toBe('0')
    expect(css).not.toContain('color:red')
  })
})

describe('escaping: the one place author text becomes code (13.3)', () => {
  const family = (name: string): Theme => ({
    fonts: [{ family: name, role: 'body', licence: 'x', files: [{ file: 'f.woff2', weight: '400', style: 'normal' }] }],
  })

  test("a family name is quoted, with ' and \\ escaped", () => {
    const { css } = themeStyle(family("O'Neill\\Sans"), 'a-tree')

    expect(property(css, 'font-body')).toBe(`'O\\'Neill\\\\Sans', ${DEFAULT_FONT_STACK}`)
  })

  test('a family name with a space in it is ordinary and is emitted', () => {
    // The first Tree's own families are "Open Sans" and "Nova Square": refusing a space
    // would refuse every real font name.
    expect(property(themeStyle(family('Open Sans'), 'a-tree').css, 'font-body')).toBe(`'Open Sans', ${DEFAULT_FONT_STACK}`)
  })

  test.for([';', '{', '}', '<', '\n', String.fromCharCode(1)])(
    'a family name holding %j is refused, and its faces with it',
    (character) => {
      const { css } = themeStyle(family(`Bad${character}Sans`), 'a-tree')

      expect(property(css, 'font-body')).toBe(DEFAULT_FONT_STACK)
      expect(css).not.toContain('@font-face')
      expect(css).not.toContain('Bad')
    },
  )

  test.for(['red', '#FFF', '#ffc60', 'var(--x)', '#ffc600;}', 'rgb(1,2,3)'])(
    'a colour that is not #rrggbb is refused, and the default for that role used: %j',
    (value) => {
      const colours = { ...DEFAULT_COLOURS, accent: value } as Colours
      const { css } = themeStyle({ colours }, 'a-tree')

      expect(property(css, 'accent')).toBe(DEFAULT_COLOURS.accent)
      // The other six of the block are untouched: only the role that failed falls back.
      expect(property(css, 'background')).toBe(DEFAULT_COLOURS.background)
    },
  )

  test('nothing that could close the element is ever emitted', () => {
    // Belt and braces: every part above is escaped, so this can only fire if one is not.
    for (const style of [themeStyle(themedTree.manifest.theme, themedTree.id), themeStyle(family('</style><script>'), 'a-tree')]) {
      expect(style.css.toLowerCase()).not.toContain('</style')
    }
  })
})

describe('externalThemePreview (V2.1 cross-tree colour preview sink)', () => {
  test('derives validated target palette and WCAG-readable foregrounds for themed light and dark Trees', async () => {
    const agriTree = await openTree(path.join(here, '..', 'trees', 'ai-act-applicability-agrifood'))
    const agriPreview = externalThemePreview(agriTree.manifest.theme)
    expect(agriPreview).toEqual({
      background: '#ffffff',
      surface: '#f0f3f7',
      text: '#2d2e33',
      accent: '#ffc600',
      'accent-secondary': '#159a2f',
      onAccent: '#2d2e33',
      onAccentSecondary: '#ffffff',
    })
    expect(contrast(agriPreview.text, agriPreview.surface)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(agriPreview.onAccent, agriPreview.accent)).toBeGreaterThanOrEqual(4.5)

    const darkPreview = externalThemePreview(themedTree.manifest.theme)
    expect(darkPreview).toEqual({
      background: '#161a1d',
      surface: '#212729',
      text: '#eef1f2',
      accent: '#e2604a',
      'accent-secondary': '#5aa9c9',
      onAccent: '#161a1d',
      onAccentSecondary: '#161a1d',
    })
    expect(contrast(darkPreview.text, darkPreview.surface)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(darkPreview.onAccent, darkPreview.accent)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(darkPreview.onAccentSecondary, darkPreview['accent-secondary'])).toBeGreaterThanOrEqual(4.5)
  })

  test('falls back cleanly to DEFAULT_COLOURS when the external Tree has no custom Theme', () => {
    expect(externalThemePreview(plainTree.manifest.theme)).toEqual({
      background: DEFAULT_COLOURS.background,
      surface: DEFAULT_COLOURS.surface,
      text: DEFAULT_COLOURS.text,
      accent: DEFAULT_COLOURS.accent,
      'accent-secondary': DEFAULT_COLOURS['accent-secondary'],
      onAccent: DEFAULT_COLOURS.background,
      onAccentSecondary: DEFAULT_COLOURS.background,
    })
  })

  test('re-validates every role against /^#[0-9a-f]{6}$/ and refuses CSS injection values', () => {
    const hostile = {
      ...DEFAULT_COLOURS,
      surface: 'red; background:url(evil)',
      accent: '#FFF',
      'accent-secondary': 'var(--elsa-danger)',
      text: '#14181c',
      background: '#fbfaf6',
    } as Colours
    const preview = externalThemePreview({ colours: hostile })
    expect(preview.surface).toBe(DEFAULT_COLOURS.surface)
    expect(preview.accent).toBe(DEFAULT_COLOURS.accent)
    expect(preview['accent-secondary']).toBe(DEFAULT_COLOURS['accent-secondary'])
    for (const value of Object.values(preview)) {
      expect(value).toMatch(/^#[0-9a-f]{6}$/)
    }
  })
})
