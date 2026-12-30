import { describe, expect, test } from 'vitest'
import { treeTagKeys, treeTags } from '../src/tags.ts'

const food = { en: 'Food', nl: 'Voedsel' }
const law = { en: 'AI Act', nl: 'AI-verordening' }

describe('treeTags and treeTagKeys', () => {
  test('resolves tag labels in the shown language, deduplicating by key', () => {
    expect(treeTags([food, law, { en: ' food ', nl: 'voedsel' }], 'nl')).toEqual([
      { key: 'voedsel', label: 'Voedsel' },
      { key: 'ai-verordening', label: 'AI-verordening' },
    ])
    expect(treeTags(undefined, 'en')).toEqual([])
  })

  test('falls back to the first non-empty declared language and skips empty tags', () => {
    expect(treeTags([{ en: 'Food', nl: '' }, { en: '', nl: ' ' }], 'nl')).toEqual([
      { key: 'food', label: 'Food' },
    ])
    expect(treeTagKeys([{ en: 'Food', nl: '  ' }, law], 'nl')).toEqual(['food', 'ai-verordening'])
    expect(treeTagKeys([{ en: 'Test', nl: '' }], 'nl')).toEqual(['test'])
    expect(treeTagKeys([{ en: '', nl: '' }], 'en')).toEqual([])
  })
})
