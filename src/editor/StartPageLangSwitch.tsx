'use client'

import type { MouseEvent } from 'react'
import { useEditor } from './Editor.tsx'

export interface LanguageOption {
  tag: string
  label: string
  href: string
}

export function StartPageLangSwitch({
  current,
  options,
  label,
  uiLang,
}: {
  current: string
  options: LanguageOption[]
  label: string
  uiLang?: string
}) {
  const api = useEditor()

  const navigate = (event: MouseEvent<HTMLAnchorElement>, href: string): void => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    void api.settle().then(() => window.location.assign(href))
  }

  return (
    <nav className="language-switch" aria-labelledby="language-label">
      <span hidden id="language-label" lang={uiLang}>
        {label}
      </span>
      <ul>
        {options.map((option) => (
          <li key={option.tag}>
            {option.tag === current ? (
              <span className="language language--current" lang={option.tag} aria-current="true">
                {option.label}
              </span>
            ) : (
              <a
                className="language"
                href={option.href}
                lang={option.tag}
                onClick={(event) => navigate(event, option.href)}
              >
                {option.label}
              </a>
            )}
          </li>
        ))}
      </ul>
    </nav>
  )
}
