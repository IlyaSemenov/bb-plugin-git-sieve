// The handle between the Unstaged and Staged lists, which divides their width.

import type { RefObject } from "react"

import { defaultUnstagedShare, getPreferences, updatePreferences } from "../preferences"

import { startShareDrag } from "./share-drag"

/** The narrowest a list gets, which fits its header with a truncated title and a count of five digits. */
const minListWidth = "6rem"

/** Grid columns that give the Unstaged list `unstagedShare` of the width, but neither list less than {@link minListWidth}. */
export function toGridColumns(unstagedShare: number) {
  // Factors of at least 1, so that the remaining flexible column fills the room when its neighbor stops at its minimum.
  const unstaged = unstagedShare * 100
  return `minmax(${minListWidth}, ${unstaged}fr) minmax(${minListWidth}, ${100 - unstaged}fr)`
}

/**
 * The handle over the right edge of the Unstaged list, its parent, in the grid of `containerRef`, whose columns it resizes.
 *
 * A drag sets the share of the Unstaged list, snapping to an even split near it, and a double click restores an even split.
 */
export function ListsSplitter({
  containerRef,
}: {
  /** The grid of the lists, whose width the share divides. */
  containerRef: RefObject<HTMLElement | null>
}) {
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize the Unstaged and Staged lists"
      onPointerDown={event => {
        const container = containerRef.current
        if (container === null) return
        // The Unstaged list, whose right edge is the line between the columns, which the handle's center misses by its border.
        const column = event.currentTarget.parentElement
        if (column === null) return
        startShareDrag(event, {
          container,
          axis: "x",
          gutter: 0,
          boundary: column.getBoundingClientRect().right - container.getBoundingClientRect().left,
          readShare: () => getPreferences().unstagedShare,
          snap: defaultUnstagedShare,
          onMove: share => {
            container.style.gridTemplateColumns = toGridColumns(share)
          },
          onEnd: share => updatePreferences({ unstagedShare: share }),
        })
      }}
      onDoubleClick={() => updatePreferences({ unstagedShare: defaultUnstagedShare })}
      // Straddles the border between the lists, which lies at the right edge of the Unstaged list, and stays above the Staged list that follows it.
      className="absolute inset-y-0 -right-[3px] z-[1] w-[5px] cursor-col-resize touch-none"
    />
  )
}
