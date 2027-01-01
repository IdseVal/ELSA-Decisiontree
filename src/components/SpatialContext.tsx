'use client'

import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { canonicalHref, type PageAddress } from '../url.ts'
import type { CameraMode } from './spatial-wheel.ts'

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
