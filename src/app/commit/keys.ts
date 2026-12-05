// Which key presses in the commit panel commit.

/** A key press in the commit panel, as far as committing goes. */
export interface CommitKeyPress {
  key: string
  metaKey: boolean
  ctrlKey: boolean
  altKey: boolean
  shiftKey: boolean
  /** Whether an IME composes text, whose Enter only ends the composition. */
  isComposing: boolean
  /** Whether a held key repeats, as the ⌘Enter that opened the panel does. */
  repeat: boolean
  /** The field of the press: the subject, a single line, where Enter alone commits, the description, or null when the focus is outside them, such as on the Amend checkbox, where no shortcut commits. */
  field: "subject" | "description" | null
}

/** Whether `press` commits: Enter alone in the subject, or ⌘Enter or Ctrl+Enter without other modifiers in either field. */
export function isCommitKey(press: CommitKeyPress) {
  if (press.field === null || press.key !== "Enter" || press.isComposing || press.repeat) {
    return false
  }
  if (press.altKey || press.shiftKey || (press.metaKey && press.ctrlKey)) return false
  return press.metaKey || press.ctrlKey || press.field === "subject"
}
