import { ArrowUpRight } from '@phosphor-icons/react/dist/ssr/ArrowUpRight'
import { Flask } from '@phosphor-icons/react/dist/ssr/Flask'
import { TreeStructure } from '@phosphor-icons/react/dist/ssr/TreeStructure'
import { chrome, shown as shownText } from '../chrome.ts'
import { cn } from '../lib/cn.ts'
import { plainDescription } from '../markdown.ts'
import type { PublicLab } from '../store/labs.ts'
import type { ResolvedPanelLogo } from '../store/panel-logo.ts'
import { treeTags } from '../tags.ts'
import type { Manifest } from '../tree/types.ts'
import { contentLanguage, rootHref, themeHref } from '../url.ts'
import { TileAuthors } from './Authors.tsx'

export type TileState = 'published' | 'hidden' | 'notServable'

const MAX_VISIBLE_TAGS = 4

export function Tile({
  tree,
  lang,
  href,
  state,
  authors = [],
  labs = [],
  panelLogo,
}: {
  tree: { id: string; manifest: Manifest | null }
  lang: string
  href?: string
  state?: TileState
  authors?: string[]
  labs?: readonly PublicLab[]
  panelLogo?: ResolvedPanelLogo | null
}) {
  const { manifest } = tree
  const shown = manifest ? contentLanguage({ manifest }, lang) : lang
  const draft = state !== undefined
  const title = manifest ? shownText(manifest.title, shown, 'tree.title', draft) : { value: '', lang: undefined }
  const summary = manifest?.description ? shownText(manifest.description, shown, 'tree.description', draft) : null
  const description = summary && plainDescription(summary.value).cut

  const fallbackThemeLogo = state === undefined || state === 'published' ? manifest?.theme?.logo : undefined
  const resolvedLogo: ResolvedPanelLogo = panelLogo ?? (
    fallbackThemeLogo
      ? {
          source: 'theme-logo',
          imageHref: themeHref(tree.id, fallbackThemeLogo.light),
          alt: shownText(fallbackThemeLogo.alt, shown, 'theme.logo.alt', draft).value,
          labId: null,
          needsSelection: false,
        }
      : { source: 'none', imageHref: null, alt: '', labId: null, needsSelection: false }
  )

  const themeAlt =
    resolvedLogo.source === 'theme-logo' && manifest?.theme?.logo
      ? shownText(manifest.theme.logo.alt, shown, 'theme.logo.alt', draft)
      : { value: resolvedLogo.alt, lang: undefined }

  const tags = manifest ? treeTags(manifest.tags, shown) : []
  const visibleTags = tags.slice(0, MAX_VISIBLE_TAGS)
  const overflowTagCount = Math.max(0, tags.length - MAX_VISIBLE_TAGS)

  return (
    <li className="min-w-0">
      <a
        className={cn(
          'tile group elsa-motion flex h-full flex-col rounded-bezel-outer bg-elsa-bezel-shell p-1.5 text-elsa-text no-underline ring-1 ring-elsa-bezel-ring shadow-elsa-soft',
          'transition-[transform,box-shadow] duration-300 ease-elsa hover:-translate-y-0.5 hover:shadow-elsa-float',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-elsa-accent-secondary-read',
        )}
        href={href ?? (manifest ? rootHref({ id: tree.id, manifest }, lang) : undefined)}
        lang={shown === lang ? undefined : shown}
        data-tree={tree.id}
        data-surface-bezel="card"
      >
        <span className="tile-core flex h-full flex-1 flex-col rounded-bezel-inner border border-elsa-rule-soft bg-elsa-surface shadow-[inset_0_1px_0_var(--bezel-highlight)] transition-colors duration-200 ease-elsa-tactile group-hover:border-elsa-accent/50">
          <span
            className="tile-header flex h-24 shrink-0 items-center justify-between gap-3 rounded-t-[calc(var(--radius-bezel-inner)-1px)] border-b border-elsa-rule-soft bg-elsa-wash/45 px-5 py-3.5"
            data-panel-logo-source={resolvedLogo.source}
          >
            <span className="flex h-full min-w-0 flex-1 items-center">
              {resolvedLogo.imageHref ? (
                <img
                  className="tile-logo block max-h-14 w-auto max-w-full object-contain object-left"
                  src={resolvedLogo.imageHref}
                  alt={themeAlt.value}
                  lang={themeAlt.lang}
                  loading="lazy"
                />
              ) : (
                <span
                  className="tile-logo-emblem inline-flex size-11 items-center justify-center rounded-xl border border-elsa-rule-soft bg-elsa-surface text-elsa-text-muted shadow-[inset_0_1px_0_var(--bezel-highlight)]"
                  aria-hidden="true"
                >
                  <TreeStructure size={24} weight="light" />
                </span>
              )}
            </span>

            {state ? (
              <StateMark state={state} lang={lang} marked={shown !== lang} />
            ) : (
              <span
                aria-hidden="true"
                className="tile-arrow inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-elsa-rule-soft bg-elsa-surface text-elsa-text-muted transition-[transform,color,border-color] duration-200 ease-elsa-tactile group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:border-elsa-accent-secondary-read group-hover:text-elsa-accent-secondary-read"
              >
                <ArrowUpRight size={15} weight="light" />
              </span>
            )}
          </span>

          <span className="tile-body flex flex-1 flex-col gap-3 p-5">
            <span className="flex flex-col gap-1.5">
              <span
                className="tile-title font-elsa-heading text-[17px] leading-[1.35] font-bold tracking-[-0.01em] text-elsa-text"
                data-clamp=""
                lang={title.lang}
              >
                {title.value || tree.id}
              </span>
              {description && (
                <span
                  className="tile-description text-[13.5px] leading-[1.5] text-elsa-text-muted"
                  data-clamp=""
                  lang={summary!.lang}
                >
                  {description}
                </span>
              )}
            </span>

            <span className="tile-meta mt-auto flex flex-col gap-2.5 pt-2">
              <span className="tile-languages flex flex-wrap items-center gap-x-2 gap-y-1">
                {manifest?.languages.map((language) => (
                  <span
                    key={language}
                    className="tile-language inline-flex shrink-0 items-center rounded-md border border-elsa-rule bg-elsa-bezel-shell px-1.5 py-0.5 text-[11px] leading-4 font-semibold tracking-[0.06em] uppercase text-elsa-text-muted"
                  >
                    {language.toUpperCase()}
                  </span>
                ))}
                <TileAuthors names={authors} lang={lang} marked={shown !== lang} />
              </span>

              {labs.length > 0 && (
                <span className="tile-labs flex flex-wrap items-center gap-1.5" data-tile-labs="">
                  {labs.map((lab) => (
                    <span
                      key={lab.id}
                      data-lab-badge={lab.id}
                      className="tile-lab inline-flex max-w-full items-center gap-1.5 rounded-full border border-elsa-rule-soft bg-elsa-wash-secondary px-2.5 py-0.5 text-[11px] leading-4 font-medium text-elsa-accent-secondary-read"
                    >
                      <Flask size={12} weight="light" aria-hidden="true" className="shrink-0" />
                      <span className="truncate" data-clamp="">
                        {lab.name}
                      </span>
                    </span>
                  ))}
                </span>
              )}

              {visibleTags.length > 0 && (
                <span className="tile-tags flex flex-wrap items-center gap-1.5" data-tile-tags="">
                  {visibleTags.map((tag) => (
                    <span
                      key={tag.key}
                      data-tag-chip={tag.key}
                      className="tile-tag inline-flex max-w-full items-center rounded-full border border-elsa-rule-soft bg-elsa-bezel-shell px-2.5 py-0.5 text-[11px] leading-4 text-elsa-text-muted"
                    >
                      <span className="truncate" data-clamp="">
                        {tag.label}
                      </span>
                    </span>
                  ))}
                  {overflowTagCount > 0 && (
                    <span
                      data-tag-overflow=""
                      className="tile-tag-overflow inline-flex items-center rounded-full border border-elsa-rule-soft bg-elsa-bezel-shell px-2 py-0.5 text-[11px] leading-4 font-medium text-elsa-text-muted"
                    >
                      +{overflowTagCount}
                    </span>
                  )}
                </span>
              )}
            </span>
          </span>
        </span>
      </a>
    </li>
  )
}

function StateMark({ state, lang, marked }: { state: TileState; lang: string; marked: boolean }) {
  const ui = chrome(lang)
  return (
    <span
      className={cn(
        'tile-state inline-flex shrink-0 items-center gap-1.5 rounded-full border border-elsa-rule-soft bg-elsa-surface px-2.5 py-1 text-[11px] leading-4 font-medium whitespace-nowrap',
        `tile-state--${state}`,
      )}
      lang={marked ? lang : undefined}
    >
      <span className="tile-state-dot size-1.5 rounded-full bg-current" aria-hidden="true" />
      {state === 'published' ? ui.published : state === 'hidden' ? ui.hidden : ui.notServable}
    </span>
  )
}
