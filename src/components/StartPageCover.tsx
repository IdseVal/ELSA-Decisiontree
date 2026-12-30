'use client'

import { ArrowRight } from '@phosphor-icons/react/dist/ssr/ArrowRight'
import { MagnifyingGlassPlus } from '@phosphor-icons/react/dist/ssr/MagnifyingGlassPlus'
import { useState } from 'react'
import { cn } from '../lib/cn.ts'
import { Explainer } from './Explainer.tsx'
import {
  Badge,
  buttonVariants,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  MotionProvider,
  StaggerItem,
  StaggerList,
  SurfaceBezel,
} from './ui/index.ts'

export interface StartPageCoverImage {
  href: string
  description: string
  descriptionLang?: string
  credit: string
}

export interface StartPageCoverProps {
  title: string
  titleLang?: string
  descriptionHtml: string
  descriptionLang?: string
  buttonLabel: string
  buttonLabelLang?: string
  startHref: string
  authorsLine?: string
  authorsLang?: string
  labs?: Array<{ name: string; lang?: string }>
  versionLabel?: string
  versionLang?: string
  tags: Array<{ value: string; lang?: string }>
  coverImage?: StartPageCoverImage
  creditWord: string
  enlargeWord: string
  closeWord: string
  uiLang?: string
}

export function StartPageCover({
  title,
  titleLang,
  descriptionHtml,
  descriptionLang,
  buttonLabel,
  buttonLabelLang,
  startHref,
  authorsLine,
  authorsLang,
  labs = [],
  versionLabel,
  versionLang,
  tags,
  coverImage,
  creditWord,
  enlargeWord,
  closeWord,
  uiLang,
}: StartPageCoverProps) {
  const [enlarged, setEnlarged] = useState(false)
  const hasCover = coverImage !== undefined

  return (
    <MotionProvider>
      <article
        className="mx-auto w-full max-w-5xl px-4 pt-8 pb-16 sm:px-8 sm:pt-14 sm:pb-24"
        aria-labelledby="start-page-title"
      >
        <StaggerList
          staggerDelay={0.06}
          className={cn(
            'grid grid-cols-1 gap-8 lg:gap-12',
            hasCover ? 'lg:grid-cols-12 lg:items-start' : 'mx-auto max-w-[46rem]',
          )}
        >
          <div className={cn('flex flex-col gap-7', hasCover ? 'lg:col-span-7' : 'w-full')}>
            {(versionLabel || labs.length > 0 || tags.length > 0) && (
              <StaggerItem className="flex flex-wrap items-center gap-2">
                {versionLabel && (
                  <Badge variant="eyebrow" lang={versionLang}>
                    {versionLabel}
                  </Badge>
                )}
                {labs.map((lab, index) => (
                  <Badge key={`${lab.name}-${index}`} variant="default" lang={lab.lang}>
                    {lab.name}
                  </Badge>
                ))}
                {tags.map((tag, index) => (
                  <Badge key={`${tag.value}-${index}`} variant="outline" lang={tag.lang}>
                    {tag.value}
                  </Badge>
                ))}
              </StaggerItem>
            )}

            <StaggerItem className="flex flex-col gap-3">
              <h1
                id="start-page-title"
                lang={titleLang}
                className="font-elsa-heading text-3xl leading-[1.12] font-semibold tracking-[-0.025em] text-elsa-text sm:text-4xl lg:text-[2.85rem]"
              >
                {title}
              </h1>
              {authorsLine && (
                <p
                  lang={authorsLang}
                  className="m-0 font-elsa-body text-sm leading-relaxed text-elsa-text-muted sm:text-base"
                >
                  {authorsLine}
                </p>
              )}
            </StaggerItem>

            {descriptionHtml !== '' && (
              <StaggerItem>
                <SurfaceBezel variant="card" innerClassName="p-6 sm:p-8">
                  <div
                    data-start-page-body=""
                    className="start-page-prose max-w-[68ch] font-elsa-body text-base leading-[1.72] text-elsa-text sm:text-[1.0625rem]"
                  >
                    <Explainer html={descriptionHtml} lang={descriptionLang} />
                  </div>
                </SurfaceBezel>
              </StaggerItem>
            )}

            <StaggerItem className="pt-1">
              <a
                href={startHref}
                lang={buttonLabelLang}
                data-start-page-cta=""
                className={cn(
                  buttonVariants({ variant: 'primary', size: 'lg' }),
                  'h-13 gap-3 pr-2.5 pl-6 text-base font-semibold shadow-elsa-float',
                )}
              >
                <span>{buttonLabel}</span>
                <span
                  aria-hidden="true"
                  className="elsa-motion inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-elsa-surface/20 transition-transform duration-200 ease-elsa-tactile group-hover:translate-x-0.5 group-hover:-translate-y-px group-hover:scale-105"
                >
                  <ArrowRight size={17} weight="light" aria-hidden="true" />
                </span>
              </a>
            </StaggerItem>
          </div>

          {coverImage && (
            <StaggerItem className="lg:sticky lg:top-20 lg:col-span-5">
              <SurfaceBezel variant="card" innerClassName="overflow-hidden p-0">
                <figure className="m-0 flex flex-col">
                  <button
                    type="button"
                    data-start-page-cover-trigger=""
                    aria-label={`${enlargeWord}${coverImage.description ? `: ${coverImage.description}` : ''}`}
                    onClick={() => setEnlarged(true)}
                    className="elsa-motion group relative block w-full cursor-pointer overflow-hidden border-0 bg-elsa-wash/40 p-0 text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-elsa-accent-secondary-read"
                  >
                    <img
                      src={coverImage.href}
                      alt={coverImage.description}
                      lang={coverImage.descriptionLang}
                      className="elsa-motion block max-h-[26rem] w-full object-contain transition-transform duration-500 ease-elsa group-hover:scale-[1.015]"
                    />
                    <span
                      aria-hidden="true"
                      className="elsa-motion absolute right-3 bottom-3 inline-flex size-9 items-center justify-center rounded-full border border-elsa-rule-soft bg-elsa-surface/92 text-elsa-text shadow-elsa-soft transition-transform duration-200 ease-elsa-tactile group-hover:scale-105"
                    >
                      <MagnifyingGlassPlus size={18} weight="light" aria-hidden="true" />
                    </span>
                  </button>
                  {(coverImage.credit !== '' || coverImage.description !== '') && (
                    <figcaption className="flex flex-col gap-1 border-t border-elsa-rule-soft bg-elsa-surface px-4 py-3 text-xs leading-relaxed text-elsa-text-muted">
                      {coverImage.description !== '' && (
                        <span lang={coverImage.descriptionLang} className="text-elsa-text">
                          {coverImage.description}
                        </span>
                      )}
                      {coverImage.credit !== '' && (
                        <span>
                          <span className="font-medium" lang={uiLang}>
                            {creditWord}
                          </span>
                          {': '}
                          {coverImage.credit}
                        </span>
                      )}
                    </figcaption>
                  )}
                </figure>
              </SurfaceBezel>

              <Dialog open={enlarged} onOpenChange={setEnlarged}>
                <DialogContent
                  closeLabel={closeWord}
                  className="w-[min(94vw,52rem)]"
                  innerClassName="p-4 sm:p-6"
                >
                  <DialogHeader>
                    <DialogTitle lang={coverImage.descriptionLang}>
                      {coverImage.description || title}
                    </DialogTitle>
                    {coverImage.credit !== '' && (
                      <DialogDescription>
                        <span className="font-medium" lang={uiLang}>
                          {creditWord}
                        </span>
                        {': '}
                        {coverImage.credit}
                      </DialogDescription>
                    )}
                  </DialogHeader>
                  <div className="mt-4 overflow-hidden rounded-xl border border-elsa-rule-soft bg-elsa-bg/60">
                    <img
                      src={coverImage.href}
                      alt={coverImage.description}
                      lang={coverImage.descriptionLang}
                      className="block max-h-[72dvh] w-full object-contain"
                    />
                  </div>
                </DialogContent>
              </Dialog>
            </StaggerItem>
          )}
        </StaggerList>
      </article>
    </MotionProvider>
  )
}
