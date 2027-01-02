'use client'

import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { canonicalHref, type PageAddress } from '../url.ts'
import type { CameraMode } from './spatial-wheel.ts'

export interface CanvasViewportSize {
  readonly width: number
  readonly height: number
  readonly windowHeight: number
}

export function measureSpatialStageViewport(): CanvasViewportSize | undefined {
  if (typeof window === 'undefined' || typeof document === 'undefined') return undefined
  const mainRect = document.querySelector('main')?.getBoundingClientRect()
  if (!mainRect || mainRect.width <= 0 || window.innerHeight <= 0) return undefined
  const width = Math.round(mainRect.width)
  const windowHeight = window.innerHeight
  const headerH = document.querySelector('header')?.getBoundingClientRect().height ?? 0
  const footerH = document.querySelector('footer')?.getBoundingClientRect().height ?? 0
  const availableH = Math.round(windowHeight - headerH - footerH)
  const height =
    mainRect.height > 0 && mainRect.height <= windowHeight
      ? Math.round(mainRect.height)
      : Math.max(200, availableH > 0 ? availableH : windowHeight - 92)
  return { width, height, windowHeight }
}

export type HydrationFocusTarget =
  | { readonly kind: 'term'; readonly describedBy: string | null; readonly index: number }
  | { readonly kind: 'description-box' }
  | { readonly kind: 'link'; readonly href: string; readonly selector: string }
  | { readonly kind: 'selector'; readonly selector: string; readonly index: number }

function escapeAttr(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

export function captureHydrationFocus(): HydrationFocusTarget | null {
  if (typeof document === 'undefined') return null
  const active = document.activeElement
  if (!(active instanceof HTMLElement)) return null
  const main = active.closest('main')
  if (!main || active.closest('[data-spatial-canvas]')) return null

  if (active.matches('.term')) {
    const terms = Array.from(main.querySelectorAll<HTMLElement>('.term'))
    return {
      kind: 'term',
      describedBy: active.getAttribute('aria-describedby'),
      index: Math.max(0, terms.indexOf(active)),
    }
  }
  if (active.matches('[data-description-box]')) {
    return { kind: 'description-box' }
  }
  if (active instanceof HTMLAnchorElement) {
    const href = active.getAttribute('href')
    if (href) {
      const selector = active.matches('.up-arrow')
        ? 'a.up-arrow'
        : active.matches('.answer--next')
          ? 'a.answer--next'
          : active.matches('.answer--up')
            ? 'a.answer--up'
            : active.matches('.answer--start-again')
              ? 'a.answer--start-again'
              : active.matches('a.main-image')
                ? 'a.main-image'
                : 'a'
      return { kind: 'link', href, selector }
    }
  }
  for (const selector of [
    '.carousel-strip .thumbnail',
    '.up-arrow',
    '.answer--up',
    '.answer--start-again',
    '.answer--next',
    'summary.sheet-open',
  ]) {
    if (active.matches(selector)) {
      const matches = Array.from(main.querySelectorAll<HTMLElement>(selector))
      return { kind: 'selector', selector, index: Math.max(0, matches.indexOf(active)) }
    }
  }
  return null
}

export function restoreHydrationFocus(target: HydrationFocusTarget | null): boolean {
  if (!target || typeof document === 'undefined') return true
  if (
    document.activeElement &&
    document.activeElement !== document.body &&
    document.activeElement !== document.documentElement
  ) {
    return true
  }
  const canvas = document.querySelector<HTMLElement>('[data-spatial-canvas]')
  if (!canvas) return false
  let candidate: HTMLElement | null = null
  if (target.kind === 'term') {
    if (target.describedBy) {
      candidate = canvas.querySelector<HTMLElement>(`.term[aria-describedby="${escapeAttr(target.describedBy)}"]`)
    }
    if (!candidate) {
      candidate = canvas.querySelectorAll<HTMLElement>('.term')[target.index] ?? null
    }
  } else if (target.kind === 'description-box') {
    candidate = canvas.querySelector<HTMLElement>('[data-description-box]')
  } else if (target.kind === 'link') {
    candidate = canvas.querySelector<HTMLElement>(`${target.selector}[href="${escapeAttr(target.href)}"]`)
  } else {
    candidate = canvas.querySelectorAll<HTMLElement>(target.selector)[target.index] ?? null
  }
  if (!candidate) return false
  candidate.focus({ preventScroll: true })
  return true
}

export interface SpatialNavigationValue {
  readonly address: PageAddress
  readonly canonicalHref: string
  readonly cameraMode: CameraMode
  readonly setAddress: (next: PageAddress) => void
  readonly setCameraMode: (next: CameraMode) => void
}

const SpatialNavigationContext = createContext<SpatialNavigationValue | null>(null)

export function SpatialNavigationProvider({
  initialAddress,
  initialCameraMode = 'focused',
  children,
}: {
  initialAddress: PageAddress
  initialCameraMode?: CameraMode
  children: ReactNode
}) {
  const [address, setAddress] = useState<PageAddress>(initialAddress)
  const [cameraMode, setCameraMode] = useState<CameraMode>(initialCameraMode)

  const value = useMemo<SpatialNavigationValue>(
    () => ({
      address,
      canonicalHref: canonicalHref(address),
      cameraMode,
      setAddress,
      setCameraMode,
    }),
    [address, cameraMode],
  )

  return (
    <SpatialNavigationContext.Provider value={value}>
      {children}
    </SpatialNavigationContext.Provider>
  )
}

export function useSpatialNavigation(): SpatialNavigationValue | null {
  return useContext(SpatialNavigationContext)
}
