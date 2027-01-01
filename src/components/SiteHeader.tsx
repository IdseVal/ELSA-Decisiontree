import type { ReactNode } from 'react'
import { chrome, chromeLang, chromeLanguage } from '../chrome.ts'
import { cn } from '../lib/cn.ts'
import { overviewHref } from '../url.ts'

export interface SiteHeaderProps {
  lang: string
  treeMark?: ReactNode
  authors?: ReactNode
  controls?: ReactNode
  logout?: ReactNode
  editorUi?: boolean
  className?: string
}

export function SiteHeader({
  lang,
  treeMark,
  authors,
  controls,
  logout,
  editorUi = false,
  className,
}: SiteHeaderProps) {
  const ui = chrome(lang)
  const uiLang = chromeLanguage(lang)
  const uiLangAttr = chromeLang(lang)

  return (
    <header
      className={cn(
        'page-chrome site-header sticky top-0 z-30 flex min-h-14 w-full items-center justify-between gap-3 border-b border-elsa-rule-soft bg-elsa-bg/92 px-4 backdrop-blur-md sm:min-h-16 sm:gap-4 sm:px-6 lg:px-8',
        className,
      )}
      data-editor-ui={editorUi ? '' : undefined}
    >
      <div className="page-brand flex min-w-0 items-center gap-2.5 sm:gap-3">
        <a
          href={overviewHref(uiLang)}
          data-brand-home=""
          lang={uiLangAttr}
          className={cn(
            'brand-home elsa-motion shrink-0 rounded-full py-1 font-elsa-heading text-sm font-semibold tracking-[-0.01em] whitespace-nowrap text-elsa-text no-underline sm:text-[15px]',
            'transition-colors duration-200 ease-elsa-tactile hover:text-elsa-accent-secondary-read',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-elsa-accent-secondary-read',
          )}
        >
          {ui.brandTitle}
        </a>
        {treeMark && (
          <>
            <span className="brand-divider h-5 w-px shrink-0 bg-elsa-rule" aria-hidden="true" />
            <div className="brand-tree-mark flex min-w-0 items-center">{treeMark}</div>
          </>
        )}
      </div>
      {authors}
      <div className="page-controls flex min-w-0 items-center gap-2 sm:gap-2.5">
        {controls}
        {logout}
      </div>
    </header>
  )
}
