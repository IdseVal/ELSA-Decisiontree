/**
 * The chrome language rule of docs/specs/application.md section 3.1, including its table:
 * chrome follows the content language when it can, and falls back to English otherwise.
 */
import { describe, expect, test } from 'vitest'
import { chrome, chromeLanguage, CHROME_LANGUAGES, type Chrome } from '../src/chrome.ts'

/**
 * What a key says: its string, or, for a key that takes a value, what it says of one --
 * **[#197]** a list of names for `byAuthors`, numbers for the rest.
 */
function said(key: keyof Chrome, value: Chrome[keyof Chrome]): string {
  if (typeof value !== 'function') return value
  return key === 'byAuthors' ? (value as (names: string[]) => string)(['Anna de Vries']) : (value as (...n: number[]) => string)(2, 5)
}

describe('the chrome language follows the content language', () => {
  // The table of docs/specs/application.md section 3.1, one row per entry.
  const rows: Array<{ content: string; expected: string }> = [
    { content: 'en', expected: 'en' },
    { content: 'nl', expected: 'nl' },
    { content: 'de', expected: 'en' },
    { content: 'fr', expected: 'en' },
    { content: 'pt-br', expected: 'en' },
    { content: 'nl-be', expected: 'nl' },
  ]

  test.for(rows)('content in $content gets chrome in $expected', ({ content, expected }) => {
    expect(chromeLanguage(content)).toBe(expected)
  })

  test('the strings come from the language the rule picked', () => {
    expect(chrome('nl').treeEndsHere).toBe('Boom eindigt hier')
    expect(chrome('nl-be').treeEndsHere).toBe('Boom eindigt hier')
    expect(chrome('de').treeEndsHere).toBe('Tree ends here')
  })
})

describe('the chrome strings', () => {
  test('every key is present and non-empty in every chrome language', () => {
    // The key list comes from the English record; the type makes a missing Dutch key a
    // compile error, and this catches an empty one.
    const keys = Object.keys(chrome('en')) as Array<keyof Chrome>

    expect(keys.length).toBeGreaterThan(0)
    for (const language of CHROME_LANGUAGES) {
      for (const key of keys) {
        expect(said(key, chrome(language)[key]), `${language}.${key}`).toMatch(/\S/)
      }
    }
  })

  test('a key that takes a value is a function of it, in both languages (application.md 3.2)', () => {
    for (const language of CHROME_LANGUAGES) {
      const ui = chrome(language)
      expect(ui.up('Social scoring'), language).toContain('Social scoring')
      expect(ui.up('Social scoring'), language).not.toBe(ui.up('Prohibited practices'))
      expect(ui.imageCount(3, 7), language).toMatch(/\b3\b.*\b7\b/)
    }
  })

  // **[#179]** The badge's words are the Tree's now, held to 19 characters by V-LENGTH
  // (application.md 36.1), so the row that held the four chrome words to the rim is gone.
  test('the ending\'s placeholder fits the badge as its words do: at most 19 characters (36.3)', () => {
    for (const language of CHROME_LANGUAGES) expect([...chrome(language).endingText].length, language).toBeLessThanOrEqual(19)
  })

  // **[#233]** `yes` and `no` were read by `+ Yes` and `+ No` alone, which the one `+` replaced (42.7 item 5).
  test("the chrome has no yes or no: the words on a next step are its creator's (42.7 item 5)", () => {
    for (const language of CHROME_LANGUAGES) {
      expect(chrome(language), language).not.toHaveProperty('yes')
      expect(chrome(language), language).not.toHaveProperty('no')
    }
  })

  test('the two languages hold exactly the same keys', () => {
    expect(Object.keys(chrome('nl')).sort()).toEqual(Object.keys(chrome('en')).sort())
  })

  // **[#197]** The mention of a Tree's Authors (39.4): the names in their order, a comma between
  // all but the last two, which the language's own "and" joins.
  test('byAuthors names one, two, three and five Authors in their order, in both languages (39.4)', () => {
    const names = ['Anna de Vries', 'Bram Jansen', 'Cees Bakker', 'Dirk Visser', 'Erik de Boer']
    const by = (language: string, count: number): string => chrome(language).byAuthors(names.slice(0, count))
    expect(by('en', 1)).toBe('By Anna de Vries')
    expect(by('en', 2)).toBe('By Anna de Vries and Bram Jansen')
    expect(by('en', 3)).toBe('By Anna de Vries, Bram Jansen and Cees Bakker')
    expect(by('en', 5)).toBe('By Anna de Vries, Bram Jansen, Cees Bakker, Dirk Visser and Erik de Boer')
    expect(by('nl', 1)).toBe('Door Anna de Vries')
    expect(by('nl', 2)).toBe('Door Anna de Vries en Bram Jansen')
    expect(by('nl', 3)).toBe('Door Anna de Vries, Bram Jansen en Cees Bakker')
    expect(by('nl', 5)).toBe('Door Anna de Vries, Bram Jansen, Cees Bakker, Dirk Visser en Erik de Boer')
  })

  test("nameShownPublicly says the account page's notice in both languages (V2 Lab disclosure)", () => {
    expect(chrome('en').nameShownPublicly).toBe('Your name and associated lab are shown on the public pages of the trees you create or collaborate on.')
    expect(chrome('nl').nameShownPublicly).toBe("Uw naam en gekoppelde lab worden getoond op de openbare pagina's van de bomen die u maakt of waaraan u meewerkt.")
  })

  // **[#206]** The preview of a hidden Tree's two buttons (40.5).
  test('preview and backToEditor say the two buttons of the preview in both languages (40.5)', () => {
    expect([chrome('en').preview, chrome('en').backToEditor]).toEqual(['Preview', 'Back to the editor'])
    expect([chrome('nl').preview, chrome('nl').backToEditor]).toEqual(['Voorbeeld', 'Terug naar de editor'])
  })

  test('multi-facet overview discovery chrome keys match frozen spec in both languages', () => {
    const en = chrome('en')
    const nl = chrome('nl')
    expect([en.filterByCreator, en.filterByLab, en.filterByLanguage, en.applyFilters, en.clearFilters]).toEqual([
      'Creator',
      'Lab',
      'Language',
      'Apply filters',
      'Clear all filters',
    ])
    expect([nl.filterByCreator, nl.filterByLab, nl.filterByLanguage, nl.applyFilters, nl.clearFilters]).toEqual([
      'Maker',
      'Lab',
      'Taal',
      'Filters toepassen',
      'Alle filters wissen',
    ])
    expect(en.removeFilter('Agrifood')).toBe('Remove filter Agrifood')
    expect(nl.removeFilter('Agrifood')).toBe('Verwijder filter Agrifood')
    expect(en.showingTrees(2, 5)).toBe('Showing 2 of 5 decision trees')
    expect(nl.showingTrees(2, 5)).toBe('2 van 5 beslisbomen getoond')
    expect(en.noMatch).toBe('No decision tree matches your search and filters.')
    expect(nl.noMatch).toBe('Geen beslisboom past bij je zoekopdracht en filters.')
  })

  test('bubbleShape chrome strings match application.md 3.2 in en and nl (#286)', () => {
    const en = chrome('en')
    const nl = chrome('nl')
    expect([
      en.bubbleShape,
      en.bubbleShapeCircle,
      en.bubbleShapeCustom,
      en.bubbleShapeSeed,
      en.bubbleShapeRandomize,
      en.bubbleShapeStyle,
      en.bubbleShapeOrganic,
      en.bubbleShapePuffy,
    ]).toEqual([
      'Bubble shape',
      'Classic circle (default)',
      'Custom seed shape',
      'Shape seed',
      'Randomize seed',
      'Contour style',
      'Organic',
      'Puffy cloud',
    ])
    expect([
      nl.bubbleShape,
      nl.bubbleShapeCircle,
      nl.bubbleShapeCustom,
      nl.bubbleShapeSeed,
      nl.bubbleShapeRandomize,
      nl.bubbleShapeStyle,
      nl.bubbleShapeOrganic,
      nl.bubbleShapePuffy,
    ]).toEqual([
      'Bubbelvorm',
      'Klassieke cirkel (standaard)',
      'Aangepaste vorm op basis van seed',
      'Vorm-seed',
      'Willekeurige seed',
      'Vormstijl',
      'Organisch',
      'Wolkachtig',
    ])
  })

  test('starting page chrome keys match the V2 contract in English and Dutch', () => {
    expect([
      chrome('en').startTree,
      chrome('en').startPage,
      chrome('en').enableStartPage,
      chrome('en').disableStartPage,
      chrome('en').startPageButtonLabel,
      chrome('en').startPageCoverImage,
    ]).toEqual([
      'Start tree',
      'Starting page',
      'Enable starting page',
      'Disable starting page',
      'Start button label',
      'Cover image',
    ])
    expect([
      chrome('nl').startTree,
      chrome('nl').startPage,
      chrome('nl').enableStartPage,
      chrome('nl').disableStartPage,
      chrome('nl').startPageButtonLabel,
      chrome('nl').startPageCoverImage,
    ]).toEqual([
      'Start boom',
      'Startpagina',
      'Startpagina inschakelen',
      'Startpagina uitschakelen',
      'Tekst op startknop',
      'Omslagafbeelding',
    ])
  })

  test('graph canvas, view toggle, and cross-tree chrome keys match application.md 3.2 in en and nl (#287, #288)', () => {
    const en = chrome('en')
    const nl = chrome('nl')
    expect([
      en.crossTreeConfirmTitle,
      en.crossTreeConfirmBody('Ethics Guide'),
      en.crossTreeContinue,
      en.crossTreeUnavailable,
      en.crossTreeRelationHint('Ethics Guide'),
      en.bubbleView,
      en.graphView,
      en.fitGraph,
      en.centerCurrentNode,
      en.toggleMinimap,
      en.searchInGraph,
      en.sideBubblesCount(1),
      en.sideBubblesCount(3),
    ]).toEqual([
      'Leave this decision tree?',
      'You will move to a different decision tree (Ethics Guide), but you can always go back.',
      'Continue',
      'External tree unavailable',
      'Opens another decision tree: Ethics Guide',
      'Bubble view',
      'Graph view',
      'Fit whole graph',
      'Center current step',
      'Toggle minimap',
      'Jump to step…',
      '1 side bubble',
      '3 side bubbles',
    ])
    expect([
      nl.crossTreeConfirmTitle,
      nl.crossTreeConfirmBody('Ethiekgids'),
      nl.crossTreeContinue,
      nl.crossTreeUnavailable,
      nl.crossTreeRelationHint('Ethiekgids'),
      nl.bubbleView,
      nl.graphView,
      nl.fitGraph,
      nl.centerCurrentNode,
      nl.toggleMinimap,
      nl.searchInGraph,
      nl.sideBubblesCount(1),
      nl.sideBubblesCount(3),
    ]).toEqual([
      'Deze beslisboom verlaten?',
      'U gaat naar een andere beslisboom (Ethiekgids), maar u kunt altijd terug.',
      'Doorgaan',
      'Externe boom niet beschikbaar',
      'Opent een andere beslisboom: Ethiekgids',
      'Bubbelweergave',
      'Grafiekweergave',
      'Hele grafiek tonen',
      'Huidige stap centreren',
      'Minikaart tonen/verbergen',
      'Ga naar stap…',
      '1 zijbubbel',
      '3 zijbubbels',
    ])
  })

  test('editor relation chooser and multi-lab panel logo chrome keys match specs in en and nl (#291)', () => {
    const en = chrome('en')
    const nl = chrome('nl')
    expect([
      en.relationTargetNew,
      en.relationTargetExisting,
      en.relationTargetExternal,
      en.chooseExternalTree,
      en.chooseExternalNode,
      en.noExternalTrees,
      en.panelLogo,
      en.participatingLabs,
      en.collaborationLogo,
      en.chooseLabLogo,
      en.uploadCollaborationLogo,
      en.replaceCollaborationLogo,
      en.resetPanelLogo,
      en.collaborationLogoAlt,
      en.labHasNoLogo,
      en.singleLabAutoLogo,
      en.multiLabLogoNudge,
    ]).toEqual([
      'New node',
      'Existing node',
      'External tree',
      'Choose a published tree',
      'Choose a step in that tree',
      'No other published trees available.',
      'Overview panel logo',
      'Participating labs',
      'Collaboration logo',
      'Use a participating lab logo',
      'Upload custom collaboration logo',
      'Replace collaboration logo',
      'Reset to automatic',
      'Logo description (alt text)',
      'No logo uploaded for this lab',
      'Shown automatically from the associated lab.',
      "This tree involves multiple labs. Pick one lab's logo or upload a custom collaboration logo (such as a collage) for the overview panel.",
    ])
    expect([
      nl.relationTargetNew,
      nl.relationTargetExisting,
      nl.relationTargetExternal,
      nl.chooseExternalTree,
      nl.chooseExternalNode,
      nl.noExternalTrees,
      nl.panelLogo,
      nl.participatingLabs,
      nl.collaborationLogo,
      nl.chooseLabLogo,
      nl.uploadCollaborationLogo,
      nl.replaceCollaborationLogo,
      nl.resetPanelLogo,
      nl.collaborationLogoAlt,
      nl.labHasNoLogo,
      nl.singleLabAutoLogo,
      nl.multiLabLogoNudge,
    ]).toEqual([
      'Nieuwe stap',
      'Bestaande stap',
      'Externe boom',
      'Kies een gepubliceerde boom',
      'Kies een stap in die boom',
      'Geen andere gepubliceerde bomen beschikbaar.',
      'Logo op het overzichtspaneel',
      'Deelnemende labs',
      'Samenwerkingslogo',
      'Kies het logo van een deelnemend lab',
      'Eigen samenwerkingslogo uploaden',
      'Samenwerkingslogo vervangen',
      'Terug naar automatisch',
      'Beschrijving van het logo (alt-tekst)',
      'Geen logo geüpload voor dit lab',
      'Wordt automatisch getoond vanuit het gekoppelde lab.',
      'Bij deze boom zijn meerdere labs betrokken. Kies het logo van één lab of upload een eigen samenwerkingslogo (bijvoorbeeld een collage) voor het overzichtspaneel.',
    ])
  })
})
