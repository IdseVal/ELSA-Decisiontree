import { plainDescription } from './markdown.ts'
import type { Manifest } from './tree/types.ts'

export interface SearchTextExtras {
  readonly authors?: readonly string[]
  readonly labs?: readonly string[]
}

export function foldForSearch(text: string): string {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

export function searchText(
  manifest: Pick<Manifest, 'title' | 'description' | 'tags'>,
  extras?: SearchTextExtras,
): string {
  const descriptions = Object.values(manifest.description ?? {}).map((text) => plainDescription(text).reduced)
  const tags = (manifest.tags ?? []).flatMap((tag) => Object.values(tag))
  return foldForSearch(
    [
      ...Object.values(manifest.title),
      ...descriptions,
      ...tags,
      ...(extras?.authors ?? []),
      ...(extras?.labs ?? []),
    ].join(' '),
  )
}

export function matchesSearch(text: string, query: string): boolean {
  const folded = foldForSearch(query)
  if (folded === '') return true
  return folded.split(' ').every((word) => text.includes(word))
}
