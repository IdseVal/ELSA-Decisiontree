'use client'

import { useState, type MouseEvent } from 'react'
import { PageBackButtonView } from '../components/ui/PageBackButton.tsx'
import { useEditor } from './Editor.tsx'

export function EditorBackButton({
  href,
  label,
  ariaLabel,
  uiLang,
}: {
  href: string
  label: string
  ariaLabel: string
  uiLang?: string
}) {
  const api = useEditor()
  const [waiting, setWaiting] = useState(false)

  const onClick = (event: MouseEvent<HTMLAnchorElement>): void => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    if (waiting) return
    setWaiting(true)
    void api.settle().then(() => window.location.assign(href))
  }

  return (
    <PageBackButtonView
      href={href}
      label={label}
      ariaLabel={ariaLabel}
      uiLang={uiLang}
      editorUi
      busy={waiting}
      onClick={onClick}
    />
  )
}
