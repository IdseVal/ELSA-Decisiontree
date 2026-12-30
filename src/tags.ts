import type { LocalisedText } from './tree/types.ts'
import { tagKey } from './tree/grammar.ts'

export interface TagOption {
  key: string
  label: string
}

function tagWords(tag: LocalisedText, shown: string): string {
  return tag[shown]?.trim() || (Object.values(tag).map((text) => text.trim()).find((text) => text !== '') ?? '')
}

export function treeTags(tags: readonly LocalisedText[] | undefined, shown: string): TagOption[] {
  const seen = new Set<string>()
  const result: TagOption[] = []
  for (const tag of tags ?? []) {
    const label = tagWords(tag, shown)
    if (label === '') continue
    const key = tagKey(label)
    if (seen.has(key)) continue
    seen.add(key)
    result.push({ key, label })
  }
  return result
}

export function treeTagKeys(tags: readonly LocalisedText[] | undefined, shown: string): string[] {
  return (tags ?? []).map((tag) => tagWords(tag, shown)).filter((text) => text !== '').map(tagKey)
}
