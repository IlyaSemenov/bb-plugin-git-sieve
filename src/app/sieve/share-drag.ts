// The drag of a handle that divides a container between two parts, such as the bar between the lists and the diff.

import type { PointerEvent } from "react"

import { clampShare } from "../preferences"

/** How a drag divides its container. */
interface ShareDrag {
  /** The element that the two parts fill. */
  container: HTMLElement
  /** The axis along which the parts lie: x for side by side, y for one above the other. */
  axis: "x" | "y"
  /** The size of the handle along the axis when it takes room between the parts, as the bar does, or 0 when it lies over their boundary. */
  gutter: number
  /** Where the boundary between the parts lies, in pixels from the start of the container, which the pointer keeps its distance to. */
  boundary: number
  /** Reads the stored share of the first part, which the drag shows while the pointer is where it started along the axis, since the shown boundary may not match it when a part stops at its minimum size or has snapped. */
  readShare(): number
  /** The share to use when the dragged boundary is within {@link snapDistance} pixels of it, as bb's own panels snap to their middle. */
  snap?: number
  /** Called with the share of the first part to show, on each move and when a drag that ends where it started shows the stored share again. */
  onMove(share: number): void
  /** Called with the last share when the drag ends away from where it started along the axis. */
  onEnd(share: number): void
}

/** How close to a snapping share, in pixels, the boundary snaps to it. */
const snapDistance = 12

/** The handles that a pointer drags, each owned by its pointer until it lets go, so that another touch does not start a second drag. */
const draggedHandles = new WeakSet<Element>()

/** Starts dragging the handle of `event` with its primary button, unless a pointer drags it already. */
export function startShareDrag(
  event: PointerEvent<HTMLElement>,
  { container, axis, gutter, boundary, readShare, snap, onMove, onEnd }: ShareDrag,
) {
  const handle = event.currentTarget
  if (event.button !== 0 || draggedHandles.has(handle)) return
  // Keeps the drag from selecting text.
  event.preventDefault()
  const { pointerId } = event
  draggedHandles.add(handle)
  handle.setPointerCapture(pointerId)
  const toStart = (rect: DOMRect) => (axis === "x" ? rect.left : rect.top)
  const toSize = (rect: DOMRect) => (axis === "x" ? rect.width : rect.height)
  const toPosition = (pointer: globalThis.PointerEvent | PointerEvent) =>
    axis === "x" ? pointer.clientX : pointer.clientY
  // Where the handle was grabbed relative to the boundary, so that the boundary does not jump to the pointer.
  const grabPosition = toPosition(event)
  const grabOffset = grabPosition - toStart(container.getBoundingClientRect()) - boundary
  let share: number | null = null
  let position = grabPosition
  // A drag moves the parts directly through `onMove`, and the callers store the share only in `onEnd`, so that the preferences neither render the tab nor write the storage on every move.
  const onPointerMove = (move: globalThis.PointerEvent) => {
    if (move.pointerId !== pointerId) return
    const rect = container.getBoundingClientRect()
    const available = toSize(rect) - gutter
    if (available <= 0) return
    position = toPosition(move)
    // Reads the share now rather than at the start, since another window may have changed it meanwhile.
    if (position === grabPosition) {
      onMove(readShare())
      return
    }
    const pointed = position - grabOffset - toStart(rect)
    share =
      snap !== undefined && Math.abs(pointed - snap * available) <= snapDistance
        ? snap
        : clampShare(pointed / available)
    onMove(share)
  }
  const onLostCapture = (end: globalThis.PointerEvent) => {
    if (end.pointerId !== pointerId) return
    draggedHandles.delete(handle)
    handle.removeEventListener("pointermove", onPointerMove)
    handle.removeEventListener("lostpointercapture", onLostCapture)
    if (share === null) return
    if (position === grabPosition) onMove(readShare())
    else onEnd(share)
  }
  handle.addEventListener("pointermove", onPointerMove)
  // Fires after pointerup and pointercancel too, which release the capture.
  handle.addEventListener("lostpointercapture", onLostCapture)
}
