'use client'

import { createContext } from 'react'
import type { BubbleShapeConfig } from '../tree/types.ts'

export interface LiveBubbleShape {
  readonly shape: BubbleShapeConfig | undefined
}

export const LiveBubbleShapeContext = createContext<LiveBubbleShape | null>(null)
