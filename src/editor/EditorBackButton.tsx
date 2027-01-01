'use client'

import { useState, type MouseEvent } from 'react'
import { PageBackButton } from '../components/PageBackButton.tsx'
import { useEditor } from './Editor.tsx'

export function EditorBackButton({
  href,
  lang,
  ariaLabel,
  label,
}: {
  href: string
  lang: string
  ariaLabel: string
  label?: string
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
    <PageBackButton
      href={href}
      lang={lang}
      ariaLabel={ariaLabel}
      label={label}
      editorUi
      busy={waiting}
      onClick={onClick}
    />
  )
}
