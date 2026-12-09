// What keys do anywhere in the Git Sieve tab: those of the diff view, the layout, the diff's scroll, and the commit panel, rather than of the active list.

import { experimental_matchesShortcutKey } from "@get-bb/plugin-sdk/app"

import { diffViewKeys, type DiffViewOption, type DiffZoom, diffZoomKeys } from "../preferences"

import { layoutKey } from "./layout"

/** A key press, with the fields that tell the tab's shortcuts apart. */
export interface TabKeyPress {
  key: string
  code: string
  metaKey: boolean
  ctrlKey: boolean
  altKey: boolean
  shiftKey: boolean
  repeat: boolean
}

/** What a key press does in the tab. */
export type TabKeyAction =
  | { kind: "view"; option: DiffViewOption }
  | { kind: "zoom"; zoom: DiffZoom }
  | { kind: "layout" }
  | { kind: "scroll"; direction: 1 | -1 }
  | { kind: "commit" }

/** The diff view options, which the keys of {@link diffViewKeys} toggle. */
const viewOptions = Object.keys(diffViewKeys) as DiffViewOption[]

/** The zooms of the diff by the keys that make them. */
const zoomsByKey: Readonly<Record<string, DiffZoom>> = Object.fromEntries(
  Object.entries(diffZoomKeys).flatMap(([zoom, keys]) => keys.map(key => [key, zoom as DiffZoom])),
)

/**
 * Returns what `press` does in the tab, or null for a press that the tab leaves alone, such as a key of the lists or a held toggle.
 *
 * ⌘Enter or Ctrl+Enter opens the commit panel; W, U, and L toggle the diff view, F switches the layout, -, = or +, and 0 zoom the diff, and Space, Shift+Space, Page Down, and Page Up scroll it.
 * A held toggle acts once, while a held zoom or scroll repeats, as in editors.
 */
export function toTabKeyAction(press: TabKeyPress): TabKeyAction | null {
  if (press.key === "Enter" && (press.metaKey || press.ctrlKey) && !press.altKey) {
    return press.repeat ? null : { kind: "commit" }
  }
  if (press.metaKey || press.ctrlKey || press.altKey) return null
  // Letter keys match by their position on a non-Latin layout, such as Russian, as bb's own shortcuts do.
  const option = viewOptions.find(view =>
    experimental_matchesShortcutKey(press, diffViewKeys[view]),
  )
  if (option !== undefined) return press.repeat ? null : { kind: "view", option }
  if (experimental_matchesShortcutKey(press, layoutKey)) {
    return press.repeat ? null : { kind: "layout" }
  }
  const zoom = zoomsByKey[press.key]
  if (zoom !== undefined) return { kind: "zoom", zoom }
  if (press.key === "PageDown" || press.key === "PageUp") {
    return { kind: "scroll", direction: press.key === "PageUp" ? -1 : 1 }
  }
  if (press.key === " ") return { kind: "scroll", direction: press.shiftKey ? -1 : 1 }
  return null
}

/** The elements that the tab leaves every key to, such as a text field or a select. */
const takesAllKeysSelector =
  "input:not([type=button], [type=checkbox], [type=radio], [type=reset], [type=submit]), textarea, select, [contenteditable]:not([contenteditable=false])"

/** The controls that the tab leaves Space to, such as a button or a checkbox. */
const takesSpaceSelector = "button, input, summary"

/** Whether the tab leaves a press of `key` to `target`, the element of the press: every key in a text field or a select, and Space on a control, such as a button. */
export function isKeyOfTarget(target: Element, key: string) {
  if (target.closest(takesAllKeysSelector) !== null) return true
  return key === " " && target.closest(takesSpaceSelector) !== null
}
