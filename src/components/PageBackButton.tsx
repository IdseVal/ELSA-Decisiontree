import type { MouseEventHandler } from 'react'
import { chrome, chromeLang } from '../chrome.ts'
import { PageBackButtonView } from './ui/PageBackButton.tsx'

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

  return (
    <PageBackButtonView
      href={href}
      label={label ?? ui.back}
      ariaLabel={ariaLabel}
      uiLang={uiLang}
      editorUi={editorUi}
      busy={busy}
      className={className}
      onClick={onClick}
    />
  )
}
