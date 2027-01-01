export type CameraMode = 'focused' | 'overview'

export const CAMERA_OVERVIEW_ZOOM_THRESHOLD = 0.65
export const CAMERA_FOCUS_ZOOM_THRESHOLD = 0.82
export const SCROLL_BOUNDARY_COOLDOWN_MS = 250

export class WheelBoundaryTracker {
  private lastEl: HTMLElement | null = null
  private lastInnerScrollAt = -Infinity
  private boundaryEnteredAt = -Infinity
  private boundaryDir: -1 | 0 | 1 = 0

  recordInnerScroll(el: HTMLElement, now: number): void {
    this.lastEl = el
    this.lastInnerScrollAt = now
    this.boundaryEnteredAt = -Infinity
    this.boundaryDir = 0
  }

  shouldHoldAtBoundary(el: HTMLElement, dir: -1 | 1, now: number, cooldownMs: number): boolean {
    if (this.lastEl !== el) {
      this.lastEl = el
      this.boundaryEnteredAt = now
      this.boundaryDir = dir
      return now - this.lastInnerScrollAt < cooldownMs
    }
    if (this.boundaryDir !== dir || !Number.isFinite(this.boundaryEnteredAt)) {
      this.boundaryEnteredAt = now
      this.boundaryDir = dir
      return true
    }
    return now - this.boundaryEnteredAt < cooldownMs
  }

  reset(): void {
    this.lastEl = null
    this.lastInnerScrollAt = -Infinity
    this.boundaryEnteredAt = -Infinity
    this.boundaryDir = 0
  }
}

export interface WheelCaptureOptions {
  readonly ctrlKey?: boolean
  readonly state?: WheelBoundaryTracker
  readonly now?: number
  readonly cooldownMs?: number
}

export function shouldScrollCaptureWheel(
  target: EventTarget | null,
  deltaY: number,
  options: WheelCaptureOptions = {},
): boolean {
  if (options.ctrlKey) return false
  if (!(target instanceof Element)) return false

  const scrollBox = target.closest<HTMLElement>('[data-scroll-body="true"]')
  if (!scrollBox) return false

  const maxScroll = scrollBox.scrollHeight - scrollBox.clientHeight
  if (maxScroll <= 1) return false
  if (deltaY === 0) return true

  const now = options.now ?? performance.now()
  const cooldownMs = options.cooldownMs ?? SCROLL_BOUNDARY_COOLDOWN_MS
  const atTop = scrollBox.scrollTop <= 1
  const atBottom = scrollBox.scrollTop >= maxScroll - 1
  const dir: -1 | 1 = deltaY > 0 ? 1 : -1

  if ((dir === 1 && !atBottom) || (dir === -1 && !atTop)) {
    options.state?.recordInnerScroll(scrollBox, now)
    return true
  }

  if (!options.state) return false
  return options.state.shouldHoldAtBoundary(scrollBox, dir, now, cooldownMs)
}

export function nextCameraMode(
  currentMode: CameraMode,
  zoom: number,
  focusedZoom: number,
): CameraMode {
  if (focusedZoom <= 0) return currentMode
  if (currentMode === 'focused' && zoom < focusedZoom * CAMERA_OVERVIEW_ZOOM_THRESHOLD) {
    return 'overview'
  }
  if (currentMode === 'overview' && zoom > focusedZoom * CAMERA_FOCUS_ZOOM_THRESHOLD) {
    return 'focused'
  }
  return currentMode
}
