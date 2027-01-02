// @vitest-environment jsdom
import { describe, expect, test } from 'vitest'
import {
  CAMERA_FOCUS_ZOOM_THRESHOLD,
  CAMERA_OVERVIEW_ZOOM_THRESHOLD,
  SCROLL_BOUNDARY_COOLDOWN_MS,
  WheelBoundaryTracker,
  nextCameraMode,
  shouldScrollCaptureWheel,
} from '../src/components/spatial-wheel.ts'

function makeScrollBox({
  scrollHeight,
  clientHeight,
  scrollTop,
}: {
  scrollHeight: number
  clientHeight: number
  scrollTop: number
}): { box: HTMLDivElement; child: HTMLSpanElement } {
  const box = document.createElement('div')
  box.setAttribute('data-scroll-body', 'true')
  Object.defineProperty(box, 'scrollHeight', { value: scrollHeight, configurable: true })
  Object.defineProperty(box, 'clientHeight', { value: clientHeight, configurable: true })
  box.scrollTop = scrollTop
  const child = document.createElement('span')
  box.appendChild(child)
  document.body.appendChild(box)
  return { box, child }
}

describe('shouldScrollCaptureWheel', () => {
  test('pinch-to-zoom (ctrlKey === true) always routes to canvas zoom even over overflowing text', () => {
    const { child } = makeScrollBox({ scrollHeight: 800, clientHeight: 240, scrollTop: 100 })
    const tracker = new WheelBoundaryTracker()
    expect(shouldScrollCaptureWheel(child, 120, { ctrlKey: true, state: tracker, now: 1000 })).toBe(false)
    expect(shouldScrollCaptureWheel(child, -120, { ctrlKey: true, state: tracker, now: 1010 })).toBe(false)
  })

  test('wheel outside [data-scroll-body="true"] or inside non-overflowing text routes to canvas zoom', () => {
    const canvas = document.createElement('div')
    document.body.appendChild(canvas)
    expect(shouldScrollCaptureWheel(canvas, 120)).toBe(false)
    expect(shouldScrollCaptureWheel(null, 120)).toBe(false)

    const { child: shortChild } = makeScrollBox({ scrollHeight: 200, clientHeight: 240, scrollTop: 0 })
    expect(shouldScrollCaptureWheel(shortChild, 120)).toBe(false)
    expect(shouldScrollCaptureWheel(shortChild, -120)).toBe(false)
  })

  test('captures wheel inside overflowing description box while scroll room remains', () => {
    const { box, child } = makeScrollBox({ scrollHeight: 900, clientHeight: 300, scrollTop: 120 })
    const tracker = new WheelBoundaryTracker()

    expect(shouldScrollCaptureWheel(child, 80, { state: tracker, now: 1000 })).toBe(true)
    expect(shouldScrollCaptureWheel(child, -80, { state: tracker, now: 1050 })).toBe(true)

    box.scrollTop = 0
    expect(shouldScrollCaptureWheel(child, 80, { state: tracker, now: 1100 })).toBe(true)

    box.scrollTop = 600
    expect(shouldScrollCaptureWheel(child, -80, { state: tracker, now: 1150 })).toBe(true)
  })

  test('enforces boundary dwell cooldown at bottom and top before releasing wheel to canvas zoom', () => {
    const { box, child } = makeScrollBox({ scrollHeight: 900, clientHeight: 300, scrollTop: 500 })
    const tracker = new WheelBoundaryTracker()

    expect(shouldScrollCaptureWheel(child, 100, { state: tracker, now: 1000 })).toBe(true)

    box.scrollTop = 600
    expect(shouldScrollCaptureWheel(child, 100, { state: tracker, now: 1050 })).toBe(true)
    expect(
      shouldScrollCaptureWheel(child, 100, {
        state: tracker,
        now: 1050 + SCROLL_BOUNDARY_COOLDOWN_MS - 10,
      }),
    ).toBe(true)
    expect(
      shouldScrollCaptureWheel(child, 100, {
        state: tracker,
        now: 1050 + SCROLL_BOUNDARY_COOLDOWN_MS + 10,
      }),
    ).toBe(false)

    box.scrollTop = 20
    expect(shouldScrollCaptureWheel(child, -40, { state: tracker, now: 2000 })).toBe(true)
    box.scrollTop = 0
    expect(shouldScrollCaptureWheel(child, -40, { state: tracker, now: 2050 })).toBe(true)
    expect(
      shouldScrollCaptureWheel(child, -40, {
        state: tracker,
        now: 2050 + SCROLL_BOUNDARY_COOLDOWN_MS + 5,
      }),
    ).toBe(false)
  })

  test('holds the first boundary wheel even when reached without prior wheel events (43.5)', () => {
    const { child: bottomChild } = makeScrollBox({ scrollHeight: 900, clientHeight: 300, scrollTop: 600 })
    const bottomTracker = new WheelBoundaryTracker()

    expect(shouldScrollCaptureWheel(bottomChild, 400, { state: bottomTracker, now: 1000 })).toBe(true)
    expect(
      shouldScrollCaptureWheel(bottomChild, 400, {
        state: bottomTracker,
        now: 1000 + SCROLL_BOUNDARY_COOLDOWN_MS - 10,
      }),
    ).toBe(true)
    expect(
      shouldScrollCaptureWheel(bottomChild, 400, {
        state: bottomTracker,
        now: 1000 + SCROLL_BOUNDARY_COOLDOWN_MS + 10,
      }),
    ).toBe(false)

    const { child: topChild } = makeScrollBox({ scrollHeight: 900, clientHeight: 300, scrollTop: 0 })
    const topTracker = new WheelBoundaryTracker()
    expect(shouldScrollCaptureWheel(topChild, -400, { state: topTracker, now: 2000 })).toBe(true)
    expect(
      shouldScrollCaptureWheel(topChild, -400, {
        state: topTracker,
        now: 2000 + SCROLL_BOUNDARY_COOLDOWN_MS + 10,
      }),
    ).toBe(false)
  })
})

describe('nextCameraMode hysteresis', () => {
  test('uses explicit hysteresis band between overview (0.65x) and focused (0.82x)', () => {
    expect(CAMERA_OVERVIEW_ZOOM_THRESHOLD).toBe(0.65)
    expect(CAMERA_FOCUS_ZOOM_THRESHOLD).toBe(0.82)

    expect(nextCameraMode('focused', 0.72, 1)).toBe('focused')
    expect(nextCameraMode('focused', 0.64, 1)).toBe('overview')

    expect(nextCameraMode('overview', 0.72, 1)).toBe('overview')
    expect(nextCameraMode('overview', 0.83, 1)).toBe('focused')

    expect(nextCameraMode('focused', 0.58, 0.9)).toBe('overview')
    expect(nextCameraMode('overview', 0.75, 0.9)).toBe('focused')
  })
})
