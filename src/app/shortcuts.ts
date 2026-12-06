// How buttons name the keys that do what they do, in their tooltips.

/** Whether the browser runs on Apple's systems, whose shortcuts use ⌘ rather than Ctrl. */
export const isApple = /Mac|iPhone|iPad/.test(navigator.userAgent)

/** The key that opens the commit panel from a list and commits from its fields: ⌘Enter, or Ctrl+Enter off Apple's systems. */
export const commitKey = isApple
  ? { label: "⌘Enter", ariaKeyshortcuts: "Meta+Enter" }
  : { label: "Ctrl+Enter", ariaKeyshortcuts: "Control+Enter" }

/** The tooltip of a button that does `action`, which `key` does too, such as "Wrap lines (W)". */
export function toShortcutTitle(action: string, key: string) {
  return `${action} (${key})`
}
