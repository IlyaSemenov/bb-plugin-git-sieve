// What Enter does in a list of changes.

/** A key press in a list, as far as Enter goes. */
export interface ListKeyPress {
  key: string
  metaKey: boolean
  ctrlKey: boolean
  altKey: boolean
  shiftKey: boolean
}

/** What Enter does in a list: opens the commit panel, moves the selected entry to the other list, or moves the whole side. */
type ListEnterAction = "commit" | "move" | "moveAll"

/** Returns what `press` does in a list: ⌘Enter or Ctrl+Enter opens the commit panel, Enter moves the selected entry, Shift+Enter moves the whole side; null for another key or a press with Alt. */
export function toListEnterAction(press: ListKeyPress): ListEnterAction | null {
  if (press.key !== "Enter" || press.altKey) return null
  if (press.metaKey || press.ctrlKey) return "commit"
  return press.shiftKey ? "moveAll" : "move"
}
