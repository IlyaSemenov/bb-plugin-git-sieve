// How the tab arranges the lists and the diff: the lists above the diff, or beside it in a tab as wide as bb's full-screen panel.

import { type RefObject, useLayoutEffect, useState } from "react"

/** How the tab arranges the lists and the diff: tall puts the lists side by side above the diff, wide stacks them left of the diff. */
export type Layout = "tall" | "wide"

/** The key of the lists that switches the layout. */
export const layoutKey = "f"

/** How many times its height a tab's width must be to fit the wide layout. */
const wideAspectRatio = 1.25

/** Returns the layout that fits a tab of `width` by `height` pixels. */
export function toFittingLayout(width: number, height: number): Layout {
  return width >= height * wideAspectRatio ? "wide" : "tall"
}

/** The layout shown before the tab is measured, unless the user chose one. */
const defaultLayout: Layout = "tall"

/** The layout that the user switched to while `fitting` fit the tab. */
export interface ChosenLayout {
  layout: Layout
  fitting: Layout
}

/** Returns `chosen` while `fitting` is the layout that fit the tab when the user chose, or while the tab is not measured yet, and null once another layout fits. */
export function keepChosenLayout(chosen: ChosenLayout | null, fitting: Layout | null) {
  return fitting === null || chosen?.fitting === fitting ? chosen : null
}

/** Returns the layout to show: the one the user chose while {@link keepChosenLayout} keeps it, otherwise `fitting`, the one that fits, or the tall layout while the tab is not measured yet. */
export function resolveLayout(fitting: Layout | null, chosen: ChosenLayout | null): Layout {
  return keepChosenLayout(chosen, fitting)?.layout ?? fitting ?? defaultLayout
}

/** Returns the choice of the layout other than the one shown, which F makes. */
export function chooseOtherLayout(
  fitting: Layout | null,
  chosen: ChosenLayout | null,
): ChosenLayout {
  const shown = resolveLayout(fitting, chosen)
  return { layout: shown === "wide" ? "tall" : "wide", fitting: fitting ?? defaultLayout }
}

/** Returns the layout that fits the element of `ref`, or null until it is measured, and renders again when it changes. */
export function useFittingLayout(ref: RefObject<HTMLElement | null>) {
  const [layout, setLayout] = useState<Layout | null>(null)
  // Measured before the first paint, so that a wide tab does not show the tall layout first.
  useLayoutEffect(() => {
    const element = ref.current
    if (element === null) return
    const measure = () => {
      const { clientWidth, clientHeight } = element
      // A hidden tab has no size, which says nothing of its shape.
      if (clientWidth === 0 || clientHeight === 0) return
      setLayout(toFittingLayout(clientWidth, clientHeight))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref])
  return layout
}

/** The narrowest a list gets, which fits its header with a truncated title and a count of five digits. */
const minListWidth = "6rem"

/** Two tracks that give the first `share` of the room, the rest to the second, but neither less than its minimum. */
function toShareTracks(share: number, firstMin: string, secondMin: string) {
  // Factors of at least 1, so that the remaining flexible track fills the room when its neighbor stops at its minimum.
  const first = share * 100
  return `minmax(${firstMin}, ${first}fr) minmax(${secondMin}, ${100 - first}fr)`
}

/** Grid rows of the tall layout that give the lists `listsShare` of the height remaining after the bar. */
export function toTallRows(listsShare: number) {
  return `minmax(0, ${listsShare}fr) auto minmax(0, ${1 - listsShare}fr)`
}

/** Grid columns of the tall layout that give the Unstaged list `unstagedShare` of the width, but neither list less than {@link minListWidth}. */
export function toTallColumns(unstagedShare: number) {
  return toShareTracks(unstagedShare, minListWidth, minListWidth)
}

/** Grid columns of the wide layout that give the lists `listsShare` of the width, but no less than {@link minListWidth}. */
export function toWideColumns(listsShare: number) {
  return toShareTracks(listsShare, minListWidth, "0")
}

/** Grid rows of the lists of the wide layout that give the Unstaged list `unstagedShare` of their height. */
export function toWideListsRows(unstagedShare: number) {
  return toShareTracks(unstagedShare, "0", "0")
}
