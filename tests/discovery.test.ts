import { describe, expect, test } from 'vitest'
import {
  buildDiscoveryFacets,
  buildDiscoveryItem,
  contentLangKey,
  creatorKey,
  DISCOVERY_PARAMS,
  filterDiscoveryItems,
  hasActiveFilters,
  matchesDiscovery,
  parseDiscoveryQuery,
  serializeDiscoveryQuery,
  type DiscoveryFacetSource,
  type DiscoveryItemSource,
} from '../src/discovery.ts'
import { discoveryHref } from '../src/url.ts'

function manifest(
  languages: string[],
  title: Record<string, string>,
  description?: Record<string, string>,
  tags?: Array<Record<string, string>>,
): DiscoveryItemSource['manifest'] {
  return { languages, title, description, tags }
}

const AGRI_LAB = { id: 'elsa-lab-agrifood', name: 'ELSA Lab Agrifood', imageHref: '/labs/elsa-lab-agrifood/agri-12345678.png' }
const HEALTH_LAB = { id: 'elsa-lab-health', name: 'ELSA Lab Health', imageHref: '/labs/elsa-lab-health/health-12345678.jpg' }
const DEFENCE_LAB = { id: 'elsa-lab-defence', name: 'ELSA Lab Defence', imageHref: null }

const SOURCES: Array<DiscoveryFacetSource & { treeId: string; manifest: DiscoveryItemSource['manifest'] }> = [
  {
    treeId: 'agri-act',
    manifest: manifest(
      ['en', 'nl'],
      { en: 'EU AI Act for Agrifood', nl: 'EU AI-verordening voor Agrifood' },
      { en: 'Assess high-risk systems in **food** supply chains.', nl: 'Beoordeel hoog-risico systemen.' },
      [{ en: 'AI Act', nl: 'AI-verordening' }, { en: 'Agrifood', nl: 'Agrifood' }],
    ),
    shown: 'en',
    authors: [{ name: 'Anna de Vries' }],
    labs: [AGRI_LAB],
    languages: ['en', 'nl'],
    tags: [{ en: 'AI Act', nl: 'AI-verordening' }, { en: 'Agrifood', nl: 'Agrifood' }],
  },
  {
    treeId: 'joint-food-health',
    manifest: manifest(
      ['en', 'nl'],
      { en: 'Joint Food & Clinical AI Ethics', nl: 'Gezamenlijke Voedsel- & Zorg-AI Ethiek' },
      { en: 'Cross-domain ethical review.' },
      [{ en: 'Ethics', nl: 'Ethiek' }, { en: 'Agrifood', nl: 'Agrifood' }],
    ),
    shown: 'en',
    authors: [{ name: 'Anna de Vries' }, { name: 'Bram Jansen' }],
    labs: [AGRI_LAB, HEALTH_LAB],
    languages: ['en', 'nl'],
    tags: [{ en: 'Ethics', nl: 'Ethiek' }, { en: 'Agrifood', nl: 'Agrifood' }],
  },
  {
    treeId: 'dutch-only-health',
    manifest: manifest(
      ['nl'],
      { nl: 'Medische AI-check' },
      { nl: 'Voor Nederlandse zorginstellingen.' },
      [{ nl: 'Zorg' }],
    ),
    shown: 'nl',
    authors: [{ name: 'Bram Jansen' }],
    labs: [HEALTH_LAB],
    languages: ['nl'],
    tags: [{ nl: 'Zorg' }],
  },
  {
    treeId: 'german-defence',
    manifest: manifest(
      ['de'],
      { de: 'KI-Prüfung Verteidigung' },
      { de: 'Autonome Systeme bewerten.' },
      [{ de: 'Sicherheit' }],
    ),
    shown: 'de',
    authors: [{ name: 'Clara Smit' }],
    labs: [DEFENCE_LAB],
    languages: ['de'],
    tags: [{ de: 'Sicherheit' }],
  },
]

const ITEMS = SOURCES.map((source) =>
  buildDiscoveryItem({
    treeId: source.treeId,
    manifest: source.manifest,
    shown: source.shown,
    authors: source.authors,
    labs: source.labs,
  }),
)

describe('discovery key normalization', () => {
  test('normalizes creator names by NFC, whitespace collapsing, and lowercase', () => {
    expect(creatorKey('  Anna   de Vries ')).toBe('anna de vries')
    expect(creatorKey('Élodie')).toBe(creatorKey('E\u0301lodie'))
  })

  test('normalizes content language tags to trimmed lowercase', () => {
    expect(contentLangKey(' EN ')).toBe('en')
    expect(contentLangKey('PT-BR')).toBe('pt-br')
  })
})

describe('buildDiscoveryFacets', () => {
  test('derives sorted unique creators, labs (with imageHref), contentLangs, and tags with tree counts', () => {
    const facets = buildDiscoveryFacets(SOURCES, 'en')

    expect(facets.creators).toEqual([
      { key: 'anna de vries', label: 'Anna de Vries', count: 2 },
      { key: 'bram jansen', label: 'Bram Jansen', count: 2 },
      { key: 'clara smit', label: 'Clara Smit', count: 1 },
    ])
    expect(facets.labs).toEqual([
      { key: 'elsa-lab-agrifood', label: 'ELSA Lab Agrifood', imageHref: AGRI_LAB.imageHref, count: 2 },
      { key: 'elsa-lab-defence', label: 'ELSA Lab Defence', imageHref: null, count: 1 },
      { key: 'elsa-lab-health', label: 'ELSA Lab Health', imageHref: HEALTH_LAB.imageHref, count: 2 },
    ])
    expect(facets.contentLangs).toEqual([
      { key: 'de', label: 'DE', count: 1 },
      { key: 'en', label: 'EN', count: 2 },
      { key: 'nl', label: 'NL', count: 3 },
    ])
    expect(facets.tags).toEqual([
      { key: 'agrifood', label: 'Agrifood', count: 2 },
      { key: 'ai act', label: 'AI Act', count: 1 },
      { key: 'ethics', label: 'Ethics', count: 1 },
      { key: 'sicherheit', label: 'Sicherheit', count: 1 },
      { key: 'zorg', label: 'Zorg', count: 1 },
    ])
  })
})

describe('parseDiscoveryQuery & serializeDiscoveryQuery', () => {
  const facets = buildDiscoveryFacets(SOURCES, 'en')

  test('drops unknown/stale values, deduplicates, and canonicalizes order', () => {
    const parsed = parseDiscoveryQuery(
      {
        q: '  ethics  ',
        creator: ['BRAM JANSEN', 'Unknown Author', 'anna de vries', 'bram jansen'],
        lab: ['elsa-lab-health', 'deleted-lab', 'elsa-lab-agrifood'],
        contentLang: ['NL', 'fr', 'en'],
        tag: ['ZORG', 'StaleTag', 'agrifood'],
      },
      facets,
    )

    expect(parsed).toEqual({
      q: 'ethics',
      creators: ['anna de vries', 'bram jansen'],
      labs: ['elsa-lab-agrifood', 'elsa-lab-health'],
      contentLangs: ['en', 'nl'],
      tags: ['agrifood', 'zorg'],
    })
    expect(hasActiveFilters(parsed)).toBe(true)
  })

  test('URL round-trip preserves chrome ?lang independently of ?contentLang and clears cleanly', () => {
    const query = parseDiscoveryQuery(
      {
        q: 'food',
        creator: ['Anna de Vries'],
        lab: ['elsa-lab-agrifood'],
        contentLang: ['en'],
        tag: ['Agrifood'],
      },
      facets,
    )

    const dutchUrl = serializeDiscoveryQuery('/', 'nl', query, facets)
    expect(dutchUrl).toBe('/?lang=nl&q=food&creator=Anna+de+Vries&lab=elsa-lab-agrifood&contentLang=en&tag=Agrifood')
    expect(discoveryHref('nl', query, facets)).toBe(dutchUrl)

    const parsedBack = parseDiscoveryQuery(new URL(dutchUrl, 'https://elsa.example.org').searchParams, facets)
    expect(parsedBack).toEqual(query)

    const clearedNl = serializeDiscoveryQuery(
      '/',
      'nl',
      { q: '', creators: [], labs: [], contentLangs: [], tags: [] },
      facets,
    )
    expect(clearedNl).toBe('/?lang=nl')
    expect(hasActiveFilters({ q: '   ', creators: [], labs: [], contentLangs: [], tags: [] })).toBe(false)

    const clearedEn = serializeDiscoveryQuery(
      '/',
      'en',
      { q: '', creators: [], labs: [], contentLangs: [], tags: [] },
      facets,
    )
    expect(clearedEn).toBe('/')
  })

  test('DISCOVERY_PARAMS never collides with chrome lang parameter', () => {
    expect(Object.values(DISCOVERY_PARAMS)).not.toContain('lang')
    expect(DISCOVERY_PARAMS.contentLang).toBe('contentLang')
  })
})

describe('filterDiscoveryItems — AND across facets, OR within facet, multi-lab matching', () => {
  const empty = { q: '', creators: [], labs: [], contentLangs: [], tags: [] }

  test('OR within a single facet (creator, lab, contentLang, tag)', () => {
    expect(
      filterDiscoveryItems(ITEMS, { ...empty, creators: ['anna de vries', 'clara smit'] }).map((i) => i.treeId),
    ).toEqual(['agri-act', 'joint-food-health', 'german-defence'])

    expect(
      filterDiscoveryItems(ITEMS, { ...empty, labs: ['elsa-lab-defence', 'elsa-lab-health'] }).map((i) => i.treeId),
    ).toEqual(['joint-food-health', 'dutch-only-health', 'german-defence'])

    expect(
      filterDiscoveryItems(ITEMS, { ...empty, contentLangs: ['de', 'en'] }).map((i) => i.treeId),
    ).toEqual(['agri-act', 'joint-food-health', 'german-defence'])

    expect(
      filterDiscoveryItems(ITEMS, { ...empty, tags: ['ai act', 'zorg'] }).map((i) => i.treeId),
    ).toEqual(['agri-act', 'dutch-only-health'])
  })

  test('multi-lab Tree matches when filtering by ANY of its participating Labs', () => {
    expect(filterDiscoveryItems(ITEMS, { ...empty, labs: ['elsa-lab-agrifood'] }).map((i) => i.treeId)).toContain(
      'joint-food-health',
    )
    expect(filterDiscoveryItems(ITEMS, { ...empty, labs: ['elsa-lab-health'] }).map((i) => i.treeId)).toContain(
      'joint-food-health',
    )
  })

  test('AND across facets narrows progressively', () => {
    const filtered = filterDiscoveryItems(ITEMS, {
      q: 'agrifood',
      creators: ['bram jansen'],
      labs: ['elsa-lab-health'],
      contentLangs: ['en'],
      tags: ['ethics'],
    })
    expect(filtered.map((i) => i.treeId)).toEqual(['joint-food-health'])

    expect(
      matchesDiscovery(ITEMS[1]!, {
        q: 'agrifood',
        creators: ['bram jansen'],
        labs: ['elsa-lab-defence'],
        contentLangs: ['en'],
        tags: ['ethics'],
      }),
    ).toBe(false)
  })

  test('full-text search matches creator names, participating Lab names, and tags in any declared language', () => {
    expect(filterDiscoveryItems(ITEMS, { ...empty, q: 'Bram Jansen' }).map((i) => i.treeId)).toEqual([
      'joint-food-health',
      'dutch-only-health',
    ])
    expect(filterDiscoveryItems(ITEMS, { ...empty, q: 'ELSA Lab Defence' }).map((i) => i.treeId)).toEqual([
      'german-defence',
    ])
    expect(filterDiscoveryItems(ITEMS, { ...empty, q: 'AI-verordening' }).map((i) => i.treeId)).toEqual(['agri-act'])
    expect(filterDiscoveryItems(ITEMS, { ...empty, q: 'ethiek' }).map((i) => i.treeId)).toEqual(['joint-food-health'])
  })
})
