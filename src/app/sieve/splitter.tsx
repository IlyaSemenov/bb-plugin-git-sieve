// A handle over the edge of a pane that divides a grid between the pane and the one after it, such as the border between the lists.

import type { RefObject } from "react"

import { getPreferences, updatePreferences } from "../preferences"

import { startShareDrag } from "./share-drag"

/** The preferences that keep the share of the first of two panes that a splitter divides. */
type SharePreference = "unstagedShare" | "wideListsShare"

/**
 * A handle over the end edge of its parent, the first pane, along `axis`: its right edge for x and its bottom edge for y.
 * It resizes the tracks of `containerRef` along `axis`, which `toTracks` builds from the share of `preference`.
 *
 * A drag sets the share, snapping to `defaultShare` near it when `isSnapping`, and a double click restores `defaultShare`.
 */
export function Splitter({
  containerRef,
  axis,
  label,
  preference,
  defaultShare,
  isSnapping = false,
  toTracks,
}: {
  /** The grid of the two panes, whose size along `axis` the share divides. */
  containerRef: RefObject<HTMLElement | null>
  /** The axis along which the panes lie: x for side by side, y for one above the other. */
  axis: "x" | "y"
  /** The accessible name of the handle, such as "Resize the lists". */
  label: string
  preference: SharePreference
  defaultShare: number
  isSnapping?: boolean
  toTracks(share: number): string
}) {
  const showTracks = (container: HTMLElement, share: number) => {
    if (axis === "x") container.style.gridTemplateColumns = toTracks(share)
    else container.style.gridTemplateRows = toTracks(share)
  }
  return (
    <div
      role="separator"
      // A separator's orientation is that of its line, across the axis of the panes.
      aria-orientation={axis === "x" ? "vertical" : "horizontal"}
      aria-label={label}
      onPointerDown={event => {
        const container = containerRef.current
        if (container === null) return
        // The first pane, whose end edge is the line between the panes, which the handle's center misses by its border.
        const pane = event.currentTarget.parentElement
        if (pane === null) return
        const paneRect = pane.getBoundingClientRect()
        const containerRect = container.getBoundingClientRect()
        startShareDrag(event, {
          container,
          axis,
          gutter: 0,
          boundary:
            axis === "x"
              ? paneRect.right - containerRect.left
              : paneRect.bottom - containerRect.top,
          readShare: () => getPreferences()[preference],
          snap: isSnapping ? defaultShare : undefined,
          onMove: share => showTracks(container, share),
          onEnd: share => updatePreferences({ [preference]: share }),
        })
      }}
      onDoubleClick={() => updatePreferences({ [preference]: defaultShare })}
      // Straddles the border at the end edge of the first pane, and stays above the pane that follows it.
      className={`absolute z-[1] touch-none ${
        axis === "x"
          ? "inset-y-0 -right-[3px] w-[5px] cursor-col-resize"
          : "inset-x-0 -bottom-[3px] h-[5px] cursor-row-resize"
      }`}
    />
  )
}
