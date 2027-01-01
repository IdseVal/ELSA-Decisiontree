'use client'

import { PUBLIC_LINKS } from '../url.ts'
import { useSpatialNavigation } from './SpatialContext.tsx'

export function PreviewBackLink({
  fallbackHref,
  label,
  uiLang,
}: {
  fallbackHref: string
  label: string
  uiLang?: string
}) {
  const spatial = useSpatialNavigation()
  const href = spatial ? `/admin/trees${PUBLIC_LINKS.node(spatial.address)}` : fallbackHref

  return (
    <a className="admin-link preview-editor-link" href={href} lang={uiLang} data-editor-ui="">
      {label}
    </a>
  )
}
