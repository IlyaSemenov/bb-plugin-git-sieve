import type { PointerEvent } from "react"
import { describe, expect, test, vi } from "vitest"

import { shareBounds } from "../preferences"

import { startShareDrag } from "./share-drag"

/** A container of 400 by 200 pixels at (100, 50) in the viewport. */
const container = {
  getBoundingClientRect: () => ({ left: 100, top: 50, width: 400, height: 200 }) as DOMRect,
} as HTMLElement

/** A handle that keeps its listeners, as an element does. */
function createHandle() {
  return Object.assign(new EventTarget(), { setPointerCapture: vi.fn() }) as unknown as HTMLElement
}

/** A pointerdown of `pointerId` at (`clientX`, `clientY`) on `handle`. */
function toPointerDown(handle: HTMLElement, pointerId: number, clientX: number, clientY: number) {
  return {
    button: 0,
    currentTarget: handle,
    pointerId,
    clientX,
    clientY,
    preventDefault: vi.fn(),
  } as unknown as PointerEvent<HTMLElement>
}

/** Fires a pointer event of `type` on `handle`. */
function firePointer(
  handle: HTMLElement,
  type: "pointermove" | "lostpointercapture",
  pointerId: number,
  clientX = 0,
  clientY = 0,
) {
  handle.dispatchEvent(Object.assign(new Event(type), { pointerId, clientX, clientY }))
}

describe("startShareDrag", () => {
  test("follows horizontal movement from the grab point", () => {
    const handle = createHandle()
    const onMove = vi.fn()
    const onEnd = vi.fn()
    // Grabbed 2 pixels right of the boundary at 200 pixels, half the width.
    startShareDrag(toPointerDown(handle, 1, 302, 120), {
      container,
      axis: "x",
      gutter: 0,
      boundary: 200,
      readShare: () => 0.5,
      onMove,
      onEnd,
    })
    firePointer(handle, "pointermove", 1, 182, 0)
    firePointer(handle, "pointermove", 1, 222, 0)
    firePointer(handle, "lostpointercapture", 1)
    expect({ moves: onMove.mock.calls.flat(), ends: onEnd.mock.calls.flat() }).toEqual({
      moves: [0.2, 0.3],
      ends: [0.3],
    })
  })

  test("divides the height left after the bar's own height along the y axis", () => {
    const handle = createHandle()
    const onMove = vi.fn()
    // The bar of 40 pixels starts at 64 pixels of 160 available, and is grabbed 10 pixels below its top.
    startShareDrag(toPointerDown(handle, 1, 0, 50 + 64 + 10), {
      container,
      axis: "y",
      gutter: 40,
      boundary: 64,
      readShare: () => 0.4,
      onMove,
      onEnd: () => {},
    })
    firePointer(handle, "pointermove", 1, 999, 50 + 80 + 10)
    expect(onMove.mock.calls.flat()).toEqual([0.5])
  })

  describe("of a part at its minimum size, whose boundary shows elsewhere than its stored share", () => {
    // A stored share of 0.85 that shows at 304 pixels of 400, since the other part stops at its minimum of 96.
    const constrained = {
      container,
      axis: "x",
      gutter: 0,
      boundary: 304,
      readShare: () => 0.85,
    } as const

    test("keeps the stored share when the pointer moves only across the axis", () => {
      const handle = createHandle()
      const onMove = vi.fn()
      const onEnd = vi.fn()
      startShareDrag(toPointerDown(handle, 1, 404, 120), { ...constrained, onMove, onEnd })
      firePointer(handle, "pointermove", 1, 404, 60)
      firePointer(handle, "lostpointercapture", 1)
      expect({ lastMove: onMove.mock.calls.at(-1)?.[0], ends: onEnd.mock.calls.length }).toEqual({
        lastMove: 0.85,
        ends: 0,
      })
    })

    test("restores the stored share when the pointer returns to where it started", () => {
      const handle = createHandle()
      const onMove = vi.fn()
      const onEnd = vi.fn()
      startShareDrag(toPointerDown(handle, 1, 404, 120), { ...constrained, onMove, onEnd })
      firePointer(handle, "pointermove", 1, 364, 120)
      firePointer(handle, "pointermove", 1, 404, 120)
      firePointer(handle, "lostpointercapture", 1)
      expect({
        awayMove: onMove.mock.calls[0]?.[0],
        lastMove: onMove.mock.calls.at(-1)?.[0],
        ends: onEnd.mock.calls.length,
      }).toEqual({ awayMove: 0.66, lastMove: 0.85, ends: 0 })
    })

    test("shows the share stored when the pointer lets go, which another window may have changed", () => {
      const handle = createHandle()
      const onMove = vi.fn()
      let stored = 0.85
      startShareDrag(toPointerDown(handle, 1, 404, 120), {
        ...constrained,
        readShare: () => stored,
        onMove,
        onEnd: () => {},
      })
      firePointer(handle, "pointermove", 1, 364, 120)
      firePointer(handle, "pointermove", 1, 404, 120)
      stored = 0.6
      firePointer(handle, "lostpointercapture", 1)
      expect(onMove.mock.calls.at(-1)?.[0]).toBe(0.6)
    })
  })

  describe("with a snapping share", () => {
    const snapping = { container, axis: "x", gutter: 0, snap: 0.5 } as const

    /** Drags the boundary at 200 pixels, half the width, through `positions`, and returns what the drag reported. */
    const dragThrough = (positions: number[]) => {
      const handle = createHandle()
      const onMove = vi.fn()
      const onEnd = vi.fn()
      startShareDrag(toPointerDown(handle, 1, 300, 0), {
        ...snapping,
        boundary: 200,
        readShare: () => 0.5,
        onMove,
        onEnd,
      })
      for (const x of positions) firePointer(handle, "pointermove", 1, x, 0)
      firePointer(handle, "lostpointercapture", 1)
      return { moves: onMove.mock.calls.flat(), ends: onEnd.mock.calls.flat() }
    }

    test("snaps to the midpoint and stores it when released within 12 pixels", () => {
      expect(dragThrough([288, 312])).toEqual({ moves: [0.5, 0.5], ends: [0.5] })
    })

    test("follows the pointer and stores its share when released 13 pixels from the midpoint", () => {
      expect(dragThrough([313])).toEqual({ moves: [0.5325], ends: [0.5325] })
    })

    test("keeps a stored share near the midpoint while the pointer moves only across the axis", () => {
      const handle = createHandle()
      const onEnd = vi.fn()
      // A stored share of 0.53, 12 pixels from the midpoint, which the grid shows.
      let shown = 0.53
      startShareDrag(toPointerDown(handle, 1, 312, 0), {
        ...snapping,
        boundary: 212,
        readShare: () => 0.53,
        onMove: share => {
          shown = share
        },
        onEnd,
      })
      firePointer(handle, "pointermove", 1, 312, 80)
      const duringMove = shown
      firePointer(handle, "lostpointercapture", 1)
      expect({ duringMove, afterRelease: shown, ends: onEnd.mock.calls.length }).toEqual({
        duringMove: 0.53,
        afterRelease: 0.53,
        ends: 0,
      })
    })
  })

  test("keeps the share within its bounds", () => {
    const handle = createHandle()
    const onMove = vi.fn()
    startShareDrag(toPointerDown(handle, 1, 300, 0), {
      container,
      axis: "x",
      gutter: 0,
      boundary: 200,
      readShare: () => 0.5,
      onMove,
      onEnd: () => {},
    })
    firePointer(handle, "pointermove", 1, 0, 0)
    firePointer(handle, "pointermove", 1, 900, 0)
    expect(onMove.mock.calls.flat()).toEqual([shareBounds.min, shareBounds.max])
  })

  test("ignores another pointer, ends once when the dragging one lets go, and starts again", () => {
    const handle = createHandle()
    const onMove = vi.fn()
    const onEnd = vi.fn()
    const drag = {
      container,
      axis: "x",
      gutter: 0,
      boundary: 200,
      readShare: () => 0.5,
      onMove,
      onEnd,
    } as const
    startShareDrag(toPointerDown(handle, 1, 300, 0), drag)
    startShareDrag(toPointerDown(handle, 2, 300, 0), drag)
    firePointer(handle, "pointermove", 2, 140, 0)
    firePointer(handle, "lostpointercapture", 2)
    firePointer(handle, "pointermove", 1, 260, 0)
    firePointer(handle, "lostpointercapture", 1)
    firePointer(handle, "pointermove", 1, 220, 0)
    // The handle is free again for the next drag.
    startShareDrag(toPointerDown(handle, 3, 260, 0), { ...drag, boundary: 160 })
    firePointer(handle, "pointermove", 3, 300, 0)
    firePointer(handle, "lostpointercapture", 3)
    expect({
      captures: vi.mocked(handle.setPointerCapture).mock.calls.flat(),
      moves: onMove.mock.calls.flat(),
      ends: onEnd.mock.calls.flat(),
    }).toEqual({ captures: [1, 3], moves: [0.4, 0.5], ends: [0.4, 0.5] })
  })

  test("stores nothing when the pointer lets go without moving", () => {
    const handle = createHandle()
    const onEnd = vi.fn()
    startShareDrag(toPointerDown(handle, 1, 300, 0), {
      container,
      axis: "x",
      gutter: 0,
      boundary: 200,
      readShare: () => 0.5,
      onMove: () => {},
      onEnd,
    })
    firePointer(handle, "lostpointercapture", 1)
    expect(onEnd).not.toHaveBeenCalled()
  })
})
