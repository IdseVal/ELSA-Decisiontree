'use client'

import { PUBLIC_LINKS, type PageAddress } from '../url.ts'
import { useSpatialNavigation } from './SpatialContext.tsx'

export function PreviewBackLink({
  initialAddress,
  label,
  uiLang,
}: {
  initialAddress: PageAddress
  label: string
  uiLang?: string
}) {
  const spatial = useSpatialNavigation()
  const activeAddress = spatial?.address ?? initialAddress
  const href = `/admin/trees${PUBLIC_LINKS.node(activeAddress)}`

  return (
    <a
      className="preview-back"
      href={href}
      aria-label={label}
      title={label}
      lang={uiLang}
      data-editor-ui=""
    >
      <svg className="float-icon" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
        <path d="M2.5 13.5l.7-3.1 7.6-7.6a1.4 1.4 0 0 1 2 0l.4.4a1.4 1.4 0 0 1 0 2l-7.6 7.6-3.1.7Z" />
        <path d="M9.6 4l2.4 2.4" />
      </svg>
      <span className="float-words">{label}</span>
    </a>
  )
}
