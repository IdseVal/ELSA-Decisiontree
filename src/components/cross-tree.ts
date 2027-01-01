import type { CSSProperties } from 'react'
import type { ExternalThemePreview, GraphTopology } from '../tree/types.ts'

export type ExternalTargetCheck =
  | { available: true; languages: readonly string[]; defaultLanguage: string }
  | { available: false }

export async function verifyExternalTarget(
  treeId: string,
  nodeId: string,
  fetcher: typeof fetch = fetch,
): Promise<ExternalTargetCheck> {
  try {
    const response = await fetcher(`/${encodeURIComponent(treeId)}/graph.json`, {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    })
    if (!response.ok) return { available: false }
    const topology = (await response.json()) as Partial<GraphTopology>
    const nodes = Array.isArray(topology.nodes) ? topology.nodes : []
    const live = nodes.some((node) => node?.id === nodeId && node?.kind !== 'explanation')
    if (!live || !Array.isArray(topology.languages) || typeof topology.defaultLanguage !== 'string') {
      return { available: false }
    }
    return {
      available: true,
      languages: topology.languages,
      defaultLanguage: topology.defaultLanguage,
    }
  } catch {
    return { available: false }
  }
}

export function externalThemeVars(themeColours: ExternalThemePreview): CSSProperties {
  return {
    '--ext-bg': themeColours.background,
    '--ext-surface': themeColours.surface,
    '--ext-text': themeColours.text,
    '--ext-accent': themeColours.accent,
    '--ext-accent-secondary': themeColours['accent-secondary'],
    '--ext-on-accent': themeColours.onAccent,
    '--ext-on-accent-secondary': themeColours.onAccentSecondary,
  } as CSSProperties
}
