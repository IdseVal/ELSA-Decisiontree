'use client'

import { Check } from '@phosphor-icons/react/dist/ssr/Check'
import { LinkSimple } from '@phosphor-icons/react/dist/ssr/LinkSimple'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '../lib/cn.ts'
import { useSpatialNavigation } from './SpatialContext.tsx'

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return copySelection(text)
  }
}

function copySelection(text: string): boolean {
  const focused = document.activeElement
  const field = document.createElement('textarea')
  field.value = text
  field.readOnly = true
  field.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0'
  document.body.append(field)
  try {
    field.select()
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    field.remove()
    if (focused instanceof HTMLElement) focused.focus({ preventScroll: true })
  }
}

export interface ShareWords {
  share: string
  copied: string
  copyFailed: string
}

export function ShareButton({
  ui,
  uiLang,
  canonicalHref,
  variant = 'chrome',
}: {
  ui: ShareWords
  uiLang: string | undefined
  canonicalHref?: string
  variant?: 'chrome' | 'pill'
}) {
  const spatial = useSpatialNavigation()
  const [copied, setCopied] = useState(false)
  const [byHand, setByHand] = useState<string | null>(null)
  const [portalToBody, setPortalToBody] = useState(false)
  const controlRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setPortalToBody(Boolean(controlRef.current?.closest('header')))
  }, [])

  const handleCopy = async (): Promise<void> => {
    const resolvedCanonical = spatial?.canonicalHref ?? canonicalHref
    let link: string
    if (resolvedCanonical) {
      link = new URL(resolvedCanonical, window.location.origin).href
    } else {
      const current = new URL(window.location.href)
      current.searchParams.delete('view')
      current.searchParams.delete('trail')
      current.searchParams.delete('from')
      link = current.href
    }
    const done = await copyToClipboard(link)
    setCopied(done)
    setByHand(done ? null : link)
  }

  if (variant === 'pill') {
    return (
      <div ref={controlRef} className="share-control relative flex items-center gap-2">
        <button
          className={cn(
            'share share--pill elsa-motion inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 font-elsa-body text-xs font-medium whitespace-nowrap',
            'transition-[color,border-color,background-color,transform] duration-200 ease-elsa-tactile active:scale-[0.98]',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-elsa-accent-secondary-read',
            copied
              ? 'border-elsa-accent-secondary bg-elsa-wash-secondary text-elsa-accent-secondary-read'
              : 'border-elsa-rule bg-elsa-surface text-elsa-text hover:border-elsa-accent-secondary-read hover:bg-elsa-wash-secondary',
          )}
          type="button"
          lang={uiLang}
          data-copied={copied ? 'true' : undefined}
          onClick={handleCopy}
        >
          {copied ? (
            <Check size={14} weight="light" aria-hidden="true" />
          ) : (
            <LinkSimple size={14} weight="light" aria-hidden="true" />
          )}
          <span>{copied ? ui.copied : ui.share}</span>
        </button>
        {(() => {
          const said = (
            <div className="share-said" role="status" aria-live="polite" lang={uiLang}>
              {copied && <span className="sr-only">{ui.copied}</span>}
              {byHand !== null && (
                <p className="share-by-hand">
                  {ui.copyFailed} <code>{byHand}</code>
                </p>
              )}
            </div>
          )
          return portalToBody ? createPortal(said, document.body) : said
        })()}
      </div>
    )
  }

  const said = (
    <div className="share-said" role="status" aria-live="polite" lang={uiLang}>
      {copied && ui.copied}
      {byHand !== null && (
        <p className="share-by-hand">
          {ui.copyFailed} <code>{byHand}</code>
        </p>
      )}
    </div>
  )

  return (
    <div ref={controlRef} className="share-control">
      <button
        className="share"
        type="button"
        lang={uiLang}
        data-copied={copied ? 'true' : undefined}
        onClick={handleCopy}
      >
        {copied && <Check className="share-icon" size={13} weight="light" aria-hidden="true" />}
        {ui.share}
      </button>
      {portalToBody ? createPortal(said, document.body) : said}
    </div>
  )
}
