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
