import { ArrowLeft } from '@phosphor-icons/react/dist/ssr/ArrowLeft'
import type { MouseEventHandler } from 'react'
import { chrome, chromeLang } from '../chrome.ts'
import { cn } from '../lib/cn.ts'

export interface PageBackButtonProps {
  href: string
  lang: string
  ariaLabel: string
  label?: string
  editorUi?: boolean
  busy?: boolean
  className?: string
  onClick?: MouseEventHandler<HTMLAnchorElement>
}

export function PageBackButton({
  href,
  lang,
  ariaLabel,
  label,
  editorUi = false,
  busy = false,
  className,
  onClick,
}: PageBackButtonProps) {
  const ui = chrome(lang)
  const uiLang = chromeLang(lang)
  const visibleLabel = label ?? ui.back

  return (
    <a
      href={href}
      data-page-back=""
      data-editor-ui={editorUi ? '' : undefined}
      aria-label={ariaLabel}
      title={ariaLabel}
      aria-busy={busy || undefined}
      lang={uiLang}
      onClick={onClick}
      className={cn(
        'page-back-button elsa-motion inline-flex shrink-0 items-center gap-1.5 rounded-full border border-elsa-rule bg-elsa-surface/95 px-3.5 py-1.5 font-elsa-body text-sm leading-5 font-medium whitespace-nowrap text-elsa-text no-underline shadow-elsa-soft',
        'transition-[color,border-color,background-color,box-shadow,transform] duration-200 ease-elsa-tactile',
        'hover:border-elsa-accent-secondary/40 hover:bg-elsa-wash-secondary hover:shadow-elsa-float active:scale-[0.98]',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-elsa-accent-secondary-read',
        className,
      )}
    >
      <ArrowLeft size={15} weight="light" aria-hidden="true" />
      <span className="page-back-label">{visibleLabel}</span>
    </a>
  )
}
