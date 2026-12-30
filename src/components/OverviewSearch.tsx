'use client'

import { CaretDown } from '@phosphor-icons/react/dist/ssr/CaretDown'
import { Check } from '@phosphor-icons/react/dist/ssr/Check'
import { Flask } from '@phosphor-icons/react/dist/ssr/Flask'
import { GlobeHemisphereWest } from '@phosphor-icons/react/dist/ssr/GlobeHemisphereWest'
import { MagnifyingGlass } from '@phosphor-icons/react/dist/ssr/MagnifyingGlass'
import { Tag } from '@phosphor-icons/react/dist/ssr/Tag'
import { Users } from '@phosphor-icons/react/dist/ssr/Users'
import { X } from '@phosphor-icons/react/dist/ssr/X'
import { AnimatePresence, motion } from 'motion/react'
import { type ReactNode, useState } from 'react'
import { chrome, CHROME_LANGUAGES, chromeLanguage } from '../chrome.ts'
import {
  DISCOVERY_PARAMS,
  EMPTY_DISCOVERY_QUERY,
  filterDiscoveryItems,
  hasActiveFilters,
  serializeDiscoveryQuery,
  type DiscoveryFacets,
  type DiscoveryItem,
  type DiscoveryQuery,
  type FacetOption,
} from '../discovery.ts'
import { cn } from '../lib/cn.ts'
import { overviewHref } from '../url.ts'
import { TileBox } from './TileBox.tsx'
import { ELSA_SPRINGS, MotionProvider } from './ui/MotionPrimitives.tsx'
import { Popover, PopoverContent, PopoverTrigger } from './ui/Popover.tsx'

export interface SearchableTile extends DiscoveryItem {
  readonly tile: ReactNode
}

type FacetKind = 'creator' | 'lab' | 'contentLang' | 'tag'

interface ActiveChip {
  readonly id: string
  readonly facet: 'q' | FacetKind
  readonly key: string
  readonly prefix: string
  readonly label: string
}

const COMBOBOX_FILTER_THRESHOLD = 6

export function OverviewSearch({
  tiles,
  lang,
  facets,
  initialQuery,
}: {
  tiles: readonly SearchableTile[]
  lang: string
  facets: DiscoveryFacets
  initialQuery: DiscoveryQuery
}) {
  const [query, setQuery] = useState<DiscoveryQuery>(initialQuery)
  const ui = chrome(lang)
  const resolvedLang = chromeLanguage(lang)
  const shown = filterDiscoveryItems(tiles, query)
  const active = hasActiveFilters(query)
  const resetHref = overviewHref(resolvedLang)

  const commit = (next: DiscoveryQuery): void => {
    setQuery(next)
    window.history.replaceState(window.history.state, '', serializeDiscoveryQuery('/', lang, next, facets))
  }

  const setText = (nextText: string): void => {
    commit({ ...query, q: nextText })
  }

  const toggleFacet = (facet: FacetKind, key: string): void => {
    const field = facetField(facet)
    const current = query[field]
    const nextKeys = current.includes(key) ? current.filter((item) => item !== key) : [...current, key]
    commit({ ...query, [field]: nextKeys })
  }

  const clearFacet = (facet: FacetKind): void => {
    commit({ ...query, [facetField(facet)]: [] })
  }

  const clearAll = (): void => {
    commit(EMPTY_DISCOVERY_QUERY)
  }

  const chips: ActiveChip[] = []
  if (query.q.trim() !== '') {
    chips.push({
      id: `q:${query.q.trim()}`,
      facet: 'q',
      key: query.q.trim(),
      prefix: ui.searchTrees,
      label: `“${query.q.trim()}”`,
    })
  }
  for (const option of facets.creators) {
    if (query.creators.includes(option.key)) {
      chips.push({ id: `creator:${option.key}`, facet: 'creator', key: option.key, prefix: ui.filterByCreator, label: option.label })
    }
  }
  for (const option of facets.labs) {
    if (query.labs.includes(option.key)) {
      chips.push({ id: `lab:${option.key}`, facet: 'lab', key: option.key, prefix: ui.filterByLab, label: option.label })
    }
  }
  for (const option of facets.contentLangs) {
    if (query.contentLangs.includes(option.key)) {
      chips.push({ id: `contentLang:${option.key}`, facet: 'contentLang', key: option.key, prefix: ui.filterByLanguage, label: option.label })
    }
  }
  for (const option of facets.tags) {
    if (query.tags.includes(option.key)) {
      chips.push({ id: `tag:${option.key}`, facet: 'tag', key: option.key, prefix: ui.tags, label: option.label })
    }
  }

  const allFacets: Array<{
    kind: FacetKind
    param: string
    label: string
    legend: string
    options: readonly FacetOption[]
    selected: readonly string[]
    valueOf: (option: FacetOption) => string
    icon: ReactNode
  }> = [
    {
      kind: 'creator',
      param: DISCOVERY_PARAMS.creator,
      label: ui.filterByCreator,
      legend: ui.filterByCreator,
      options: facets.creators,
      selected: query.creators,
      valueOf: (option) => option.label,
      icon: <Users size={15} weight="light" aria-hidden="true" className="shrink-0" />,
    },
    {
      kind: 'lab',
      param: DISCOVERY_PARAMS.lab,
      label: ui.filterByLab,
      legend: ui.filterByLab,
      options: facets.labs,
      selected: query.labs,
      valueOf: (option) => option.key,
      icon: <Flask size={15} weight="light" aria-hidden="true" className="shrink-0" />,
    },
    {
      kind: 'contentLang',
      param: DISCOVERY_PARAMS.contentLang,
      label: ui.filterByLanguage,
      legend: ui.filterByLanguage,
      options: facets.contentLangs,
      selected: query.contentLangs,
      valueOf: (option) => option.key,
      icon: <GlobeHemisphereWest size={15} weight="light" aria-hidden="true" className="shrink-0" />,
    },
    {
      kind: 'tag',
      param: DISCOVERY_PARAMS.tag,
      label: ui.tags,
      legend: ui.filterByTag,
      options: facets.tags,
      selected: query.tags,
      valueOf: (option) => option.label,
      icon: <Tag size={15} weight="light" aria-hidden="true" className="shrink-0" />,
    },
  ]
  const facetConfigs = allFacets.filter((facet) => facet.options.length > 0)

  return (
    <MotionProvider>
      <div className="overview-discovery mx-auto w-full max-w-[1440px] shrink-0 px-4 pt-4 sm:px-6 lg:px-8">
        <noscript>
          <style>{'.discovery-facets-js { display: none; }'}</style>
        </noscript>
        <form
          className="overview-search rounded-panel-outer bg-elsa-bezel-shell p-1.5 ring-1 ring-elsa-bezel-ring shadow-elsa-soft"
          role="search"
          method="get"
          action="/"
          onSubmit={(event) => event.preventDefault()}
          data-surface-bezel="panel"
        >
          <div className="flex flex-col gap-2.5 rounded-panel-inner border border-elsa-rule-soft bg-elsa-surface p-2.5 shadow-[inset_0_1px_0_var(--bezel-highlight)] sm:p-3">
            <div className="flex flex-wrap items-center gap-2">
              <label className="overview-search-field relative flex min-w-0 flex-1 basis-full items-center sm:basis-64">
                <MagnifyingGlass
                  size={17}
                  weight="light"
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 text-elsa-text-muted"
                />
                <input
                  type="search"
                  name={DISCOVERY_PARAMS.query}
                  value={query.q}
                  onChange={(event) => setText(event.target.value)}
                  aria-label={ui.searchTrees}
                  placeholder={ui.searchTrees}
                  autoComplete="off"
                  spellCheck={false}
                  className={cn(
                    'h-10 w-full min-w-0 rounded-full border border-elsa-rule bg-elsa-bg/60 pr-9 pl-10 font-elsa-body text-base text-elsa-text',
                    'placeholder:text-elsa-text-muted transition-[border-color,background-color] duration-200 ease-elsa-tactile',
                    'hover:border-elsa-accent-secondary-read focus:border-elsa-accent-secondary-read focus:bg-elsa-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-elsa-accent-secondary-read',
                  )}
                />
                {query.q !== '' && (
                  <button
                    type="button"
                    onClick={() => setText('')}
                    aria-label={ui.removeFilter(query.q.trim() || ui.searchTrees)}
                    className="absolute right-2 inline-flex size-6 cursor-pointer items-center justify-center rounded-full text-elsa-text-muted transition-colors duration-200 ease-elsa-tactile hover:bg-elsa-wash-secondary hover:text-elsa-text focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-elsa-accent-secondary-read"
                  >
                    <X size={13} weight="light" aria-hidden="true" />
                  </button>
                )}
              </label>

              {facetConfigs.length > 0 && (
                <div className="discovery-facets-js flex flex-wrap items-center gap-1.5">
                  {facetConfigs.map((facet) => (
                    <FacetPopover
                      key={facet.kind}
                      kind={facet.kind}
                      label={facet.label}
                      legend={facet.legend}
                      icon={facet.icon}
                      options={facet.options}
                      selected={facet.selected}
                      clearLabel={ui.clearFilters}
                      searchPlaceholder={facet.label}
                      onToggle={(key) => toggleFacet(facet.kind, key)}
                      onClear={() => clearFacet(facet.kind)}
                    />
                  ))}
                </div>
              )}

              {resolvedLang !== CHROME_LANGUAGES[0] && <input type="hidden" name="lang" value={resolvedLang} />}

              <noscript>
                <div className="discovery-noscript flex flex-wrap items-center gap-2">
                  {facetConfigs.map((facet) => (
                    <details
                      key={facet.kind}
                      className="discovery-noscript-facet"
                      data-discovery-facet={facet.kind}
                    >
                      <summary className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border border-elsa-rule bg-elsa-surface px-3.5 text-sm font-medium text-elsa-text">
                        <span>{facet.label}</span>
                        {facet.selected.length > 0 && (
                          <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-elsa-accent-secondary px-1.5 text-[11px] leading-5 font-semibold text-elsa-on-accent-secondary">
                            {facet.selected.length}
                          </span>
                        )}
                      </summary>
                      <div className="discovery-noscript-panel">
                        <fieldset>
                          <legend>{facet.legend}</legend>
                          <ul>
                            {facet.options.map((option) => (
                              <li key={option.key}>
                                <label>
                                  <input
                                    type="checkbox"
                                    name={facet.param}
                                    value={facet.valueOf(option)}
                                    defaultChecked={facet.selected.includes(option.key)}
                                  />
                                  <span>{option.label}</span>
                                </label>
                              </li>
                            ))}
                          </ul>
                        </fieldset>
                      </div>
                    </details>
                  ))}
                  <button
                    type="submit"
                    className="inline-flex h-10 cursor-pointer items-center rounded-full bg-elsa-accent-secondary px-4 text-sm font-medium text-elsa-on-accent-secondary"
                  >
                    {ui.applyFilters}
                  </button>
                </div>
              </noscript>
            </div>

            {active && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-elsa-rule-soft pt-2.5">
                <div className="flex flex-wrap items-center gap-1.5" data-active-filters="">
                  <AnimatePresence initial={false}>
                    {chips.map((chip) => (
                      <motion.span
                        key={chip.id}
                        layout
                        initial={{ opacity: 0, scale: 0.92 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.9 }}
                        transition={ELSA_SPRINGS.tactile}
                        data-filter-chip={chip.facet}
                        className="elsa-motion inline-flex max-w-full items-center gap-1.5 rounded-full border border-elsa-rule-soft bg-elsa-wash-secondary py-1 pr-1.5 pl-3 text-xs text-elsa-accent-secondary-read"
                      >
                        <span className="truncate" data-clamp="">
                          <span className="text-elsa-text-muted">{chip.prefix}: </span>
                          <span className="font-medium text-elsa-text">{chip.label}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => (chip.facet === 'q' ? setText('') : toggleFacet(chip.facet, chip.key))}
                          aria-label={ui.removeFilter(chip.facet === 'q' ? chip.key : chip.label)}
                          className="inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-elsa-text-muted transition-colors duration-200 ease-elsa-tactile hover:bg-elsa-surface hover:text-elsa-text focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-elsa-accent-secondary-read"
                        >
                          <X size={11} weight="light" aria-hidden="true" />
                        </button>
                      </motion.span>
                    ))}
                  </AnimatePresence>

                  <a
                    href={resetHref}
                    onClick={(event) => {
                      event.preventDefault()
                      clearAll()
                    }}
                    className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium text-elsa-text-muted underline-offset-2 transition-colors duration-200 ease-elsa-tactile hover:bg-elsa-wash-secondary hover:text-elsa-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-elsa-accent-secondary-read"
                  >
                    {ui.clearFilters}
                  </a>
                </div>

                {shown.length > 0 && (
                  <p role="status" aria-live="polite" className="m-0 text-xs font-medium text-elsa-text-muted">
                    {ui.showingTrees(shown.length, tiles.length)}
                  </p>
                )}
              </div>
            )}
          </div>
        </form>
      </div>

      <TileBox>
        {shown.length > 0 ? (
          <ul className="tiles mx-auto grid w-full max-w-[1440px] grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {shown.map(({ tile }) => tile)}
          </ul>
        ) : (
          <div className="overview-empty mx-auto my-8 max-w-md rounded-bezel-outer bg-elsa-bezel-shell p-1.5 ring-1 ring-elsa-bezel-ring shadow-elsa-soft">
            <div className="flex flex-col items-center gap-4 rounded-bezel-inner border border-elsa-rule-soft bg-elsa-surface px-6 py-8 text-center shadow-[inset_0_1px_0_var(--bezel-highlight)]">
              <p role="status" className="m-0 text-sm text-elsa-text-muted">
                {ui.noMatch}
              </p>
              <a
                href={resetHref}
                onClick={(event) => {
                  event.preventDefault()
                  clearAll()
                }}
                className="elsa-motion inline-flex h-10 items-center justify-center rounded-full bg-elsa-accent-secondary px-5 text-sm font-medium text-elsa-on-accent-secondary no-underline shadow-elsa-soft transition-[transform,opacity] duration-200 ease-elsa-tactile hover:opacity-95 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-elsa-accent-secondary-read"
              >
                {ui.clearFilters}
              </a>
            </div>
          </div>
        )}
      </TileBox>
    </MotionProvider>
  )
}

function facetField(facet: FacetKind): 'creators' | 'labs' | 'contentLangs' | 'tags' {
  switch (facet) {
    case 'creator':
      return 'creators'
    case 'lab':
      return 'labs'
    case 'contentLang':
      return 'contentLangs'
    case 'tag':
      return 'tags'
  }
}

function FacetPopover({
  kind,
  label,
  legend,
  icon,
  options,
  selected,
  clearLabel,
  searchPlaceholder,
  onToggle,
  onClear,
}: {
  kind: FacetKind
  label: string
  legend: string
  icon: ReactNode
  options: readonly FacetOption[]
  selected: readonly string[]
  clearLabel: string
  searchPlaceholder: string
  onToggle: (key: string) => void
  onClear: () => void
}) {
  const [open, setOpen] = useState(false)
  const [filter, setFilter] = useState('')
  const needle = filter.trim().toLowerCase()
  const visible = needle === '' ? options : options.filter((option) => option.label.toLowerCase().includes(needle))
  const count = selected.length

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen)
        if (!nextOpen) setFilter('')
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          data-facet-trigger={kind}
          aria-label={count > 0 ? `${label} (${count})` : label}
          className={cn(
            'elsa-motion inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium whitespace-nowrap transition-[transform,background-color,border-color,color] duration-200 ease-elsa-tactile active:scale-[0.98]',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-elsa-accent-secondary-read',
            count > 0
              ? 'border-elsa-accent-secondary-read bg-elsa-wash-secondary text-elsa-accent-secondary-read'
              : 'border-elsa-rule bg-elsa-surface text-elsa-text hover:border-elsa-accent-secondary-read hover:bg-elsa-wash-secondary/60',
          )}
        >
          {icon}
          <span>{label}</span>
          {count > 0 && (
            <span
              data-facet-count={kind}
              className="inline-flex min-w-5 items-center justify-center rounded-full bg-elsa-accent-secondary px-1.5 text-[11px] leading-5 font-semibold text-elsa-on-accent-secondary"
            >
              {count}
            </span>
          )}
          <CaretDown
            size={13}
            weight="light"
            aria-hidden="true"
            className={cn('shrink-0 text-elsa-text-muted transition-transform duration-200 ease-elsa-tactile', open && 'rotate-180')}
          />
        </button>
      </PopoverTrigger>

      <PopoverContent
        align="start"
        className="w-72"
        innerClassName="p-3"
        data-discovery-facet={kind}
      >
        <fieldset className="m-0 min-w-0 border-0 p-0">
          <legend className="mb-2 flex w-full items-center justify-between px-1 text-xs font-medium text-elsa-text-muted">
            <span>{legend}</span>
            {count > 0 && (
              <button
                type="button"
                onClick={onClear}
                className="cursor-pointer border-0 bg-transparent p-0 text-xs font-medium text-elsa-accent-secondary-read hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-elsa-accent-secondary-read"
              >
                {clearLabel}
              </button>
            )}
          </legend>

          {options.length > COMBOBOX_FILTER_THRESHOLD && (
            <div className="mb-2">
              <input
                type="search"
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                className="h-8 w-full rounded-lg border border-elsa-rule bg-elsa-bg px-2.5 text-xs text-elsa-text placeholder:text-elsa-text-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-elsa-accent-secondary-read"
              />
            </div>
          )}

          <ul className="m-0 flex max-h-60 list-none flex-col gap-0.5 overflow-y-auto overscroll-contain p-0">
            {visible.map((option) => {
              const checked = selected.includes(option.key)
              return (
                <li key={option.key}>
                  <label
                    className={cn(
                      'flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm transition-colors duration-150 ease-elsa-tactile',
                      checked ? 'bg-elsa-wash-secondary text-elsa-accent-secondary-read' : 'text-elsa-text hover:bg-elsa-wash',
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => onToggle(option.key)}
                      className="sr-only"
                    />
                    <span
                      aria-hidden="true"
                      className={cn(
                        'inline-flex size-4 shrink-0 items-center justify-center rounded border transition-colors duration-150 ease-elsa-tactile',
                        checked
                          ? 'border-elsa-accent-secondary bg-elsa-accent-secondary text-elsa-on-accent-secondary'
                          : 'border-elsa-rule bg-elsa-surface',
                      )}
                    >
                      {checked && <Check size={11} weight="light" />}
                    </span>

                    {kind === 'lab' && option.imageHref && (
                      <img
                        src={option.imageHref}
                        alt=""
                        aria-hidden="true"
                        className="size-5 shrink-0 rounded object-contain"
                      />
                    )}

                    <span className="min-w-0 flex-1 truncate">{option.label}</span>
                    <span className="shrink-0 text-xs text-elsa-text-muted">{option.count}</span>
                  </label>
                </li>
              )
            })}
          </ul>
        </fieldset>
      </PopoverContent>
    </Popover>
  )
}
