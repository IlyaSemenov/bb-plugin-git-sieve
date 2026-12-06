// What keys and clicks with modifiers do in a list of changes.

import { experimental_matchesShortcutKey } from "@get-bb/plugin-sdk/app"

/** A key press in a list, as far as Enter and ⌘A go. */
export interface ListKeyPress {
  key: string
  code: string
  metaKey: boolean
  ctrlKey: boolean
  altKey: boolean
  shiftKey: boolean
}

/** What Enter does in a list: opens the commit panel, moves the selection to the other list, or moves the whole side. */
type ListEnterAction = "commit" | "move" | "moveAll"

/** Returns what `press` does in a list: ⌘Enter or Ctrl+Enter opens the commit panel, Enter moves the selection, Shift+Enter moves the whole side; null for another key or a press with Alt. */
export function toListEnterAction(press: ListKeyPress): ListEnterAction | null {
  if (press.key !== "Enter" || press.altKey) return null
  if (press.metaKey || press.ctrlKey) return "commit"
  return press.shiftKey ? "moveAll" : "move"
}

/** Whether `press` selects every entry of a list: ⌘A on Apple's systems, or Ctrl+A elsewhere, with the A found by its position on a non-Latin layout, as bb finds its own shortcuts. */
export function isSelectAllPress(press: ListKeyPress, isApple: boolean) {
  const commandKey = isApple ? press.metaKey : press.ctrlKey
  const otherKey = isApple ? press.ctrlKey : press.metaKey
  return (
    commandKey &&
    !otherKey &&
    !press.altKey &&
    !press.shiftKey &&
    experimental_matchesShortcutKey(press, "a")
  )
}

/** A press of a mouse button on a row of a list, as far as the selection goes. */
export interface RowClick {
  button: number
  metaKey: boolean
  ctrlKey: boolean
  altKey: boolean
  shiftKey: boolean
}

/** What a click does to the selection of a list: selects the row alone, extends the selection to it, or adds it to the selection or removes it. */
type RowClickAction = "select" | "extend" | "toggle"

/** Whether `click` has no modifier keys. */
export function isPlainClick(click: RowClick) {
  return !click.metaKey && !click.ctrlKey && !click.altKey && !click.shiftKey
}

/**
 * Returns what `click` does to the selection: any button without modifiers selects the row alone, the main button with Shift extends the selection, and with ⌘ on Apple's systems, or Ctrl elsewhere, adds the row or removes it.
 *
 * It returns null for another button or another modifier, such as Ctrl on Apple's systems, which opens the context menu.
 */
export function toRowClickAction(click: RowClick, isApple: boolean): RowClickAction | null {
  if (isPlainClick(click)) return "select"
  if (click.button !== 0) return null
  const toggleKey = isApple ? click.metaKey : click.ctrlKey
  const otherKey = isApple ? click.ctrlKey : click.metaKey
  if (click.altKey || otherKey) return null
  if (click.shiftKey) return toggleKey ? null : "extend"
  return toggleKey ? "toggle" : null
}
