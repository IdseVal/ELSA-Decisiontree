import type { ComponentProps } from 'react'
import { chrome } from '../chrome.ts'
import type { DiscoveryFacets, DiscoveryItem, DiscoveryQuery } from '../discovery.ts'
import { cn } from '../lib/cn.ts'
import { OverviewSearch, type SearchableTile } from './OverviewSearch.tsx'
import { Tile } from './Tile.tsx'
import { TileBox } from './TileBox.tsx'

export type OverviewTile = Omit<ComponentProps<typeof Tile>, 'lang'> & {
  discovery?: DiscoveryItem
}

export function Overview({
  tiles,
  lang,
  newTreeHref,
  discovery,
}: {
  tiles: OverviewTile[]
  lang: string
  newTreeHref?: string
  discovery?: {
    facets: DiscoveryFacets
    initialQuery: DiscoveryQuery
  }
}) {
  const ui = chrome(lang)
  const drawn = tiles.map(({ discovery: _item, ...tile }) => <Tile key={tile.tree.id} {...tile} lang={lang} />)

  if (discovery !== undefined && tiles.length > 0) {
    const searchable: SearchableTile[] = tiles.map(({ discovery: item }, index) => ({
      ...(item ?? {
        treeId: tiles[index]!.tree.id,
        searchText: '',
        creatorKeys: [],
        labIds: [],
        contentLangs: [],
        tagKeys: [],
      }),
      tile: drawn[index],
    }))
    return (
      <OverviewSearch
        tiles={searchable}
        lang={lang}
        facets={discovery.facets}
        initialQuery={discovery.initialQuery}
      />
    )
  }

  return (
    <TileBox>
      {tiles.length === 0 && !newTreeHref ? (
        <p className="overview-empty mx-auto my-10 max-w-md text-center text-elsa-text-muted">{ui.noTrees}</p>
      ) : (
        <ul className="tiles mx-auto grid w-full max-w-[1440px] grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {newTreeHref && (
            <li className="min-w-0">
              <a
                className={cn(
                  'tile tile--new group elsa-motion flex h-full min-h-[240px] flex-col rounded-bezel-outer bg-elsa-bezel-shell p-1.5 text-elsa-text no-underline ring-1 ring-elsa-bezel-ring shadow-elsa-soft',
                  'transition-[transform,box-shadow] duration-300 ease-elsa hover:-translate-y-0.5 hover:shadow-elsa-float',
                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-elsa-accent-secondary-read',
                )}
                href={newTreeHref}
                data-surface-bezel="card"
              >
                <span className="flex h-full flex-1 flex-col items-center justify-center gap-2 rounded-bezel-inner border border-dashed border-elsa-rule bg-elsa-surface/85 p-6 font-elsa-heading text-base font-bold transition-colors duration-200 ease-elsa-tactile group-hover:border-elsa-accent-secondary-read group-hover:bg-elsa-wash-secondary/40">
                  <span className="tile-plus text-5xl leading-none font-normal text-elsa-accent-secondary-read" aria-hidden="true">
                    +
                  </span>
                  <span>{ui.newTree}</span>
                </span>
              </a>
            </li>
          )}
          {drawn}
        </ul>
      )}
    </TileBox>
  )
}
