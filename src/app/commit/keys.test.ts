import { describe, expect, test } from "vitest"

import { type CommitKeyPress, isCommitKey } from "./keys"

const enter: CommitKeyPress = {
  key: "Enter",
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  isComposing: false,
  repeat: false,
  field: "description",
}

describe("isCommitKey", () => {
  test("commits on Enter alone in the subject, and not in the description", () => {
    expect({
      subject: isCommitKey({ ...enter, field: "subject" }),
      description: isCommitKey(enter),
    }).toEqual({ subject: true, description: false })
  })

  test("commits on ⌘Enter or Ctrl+Enter in either field", () => {
    expect([
      isCommitKey({ ...enter, metaKey: true }),
      isCommitKey({ ...enter, ctrlKey: true }),
      isCommitKey({ ...enter, metaKey: true, field: "subject" }),
    ]).toEqual([true, true, true])
  })

  test("does not commit with other modifiers", () => {
    expect([
      isCommitKey({ ...enter, ctrlKey: true, altKey: true }),
      isCommitKey({ ...enter, metaKey: true, shiftKey: true }),
      isCommitKey({ ...enter, metaKey: true, ctrlKey: true }),
      isCommitKey({ ...enter, shiftKey: true, field: "subject" }),
    ]).toEqual([false, false, false, false])
  })

  test("does not commit while an IME composes or a held key repeats", () => {
    expect([
      isCommitKey({ ...enter, ctrlKey: true, isComposing: true }),
      isCommitKey({ ...enter, field: "subject", isComposing: true }),
      isCommitKey({ ...enter, metaKey: true, repeat: true }),
      isCommitKey({ ...enter, field: "subject", repeat: true }),
    ]).toEqual([false, false, false, false])
  })

  test("does not commit outside the fields, such as on the Amend checkbox", () => {
    expect([
      isCommitKey({ ...enter, field: null, metaKey: true }),
      isCommitKey({ ...enter, field: null, ctrlKey: true }),
      isCommitKey({ ...enter, field: null }),
    ]).toEqual([false, false, false])
  })

  test("does not commit on another key", () => {
    expect(isCommitKey({ ...enter, key: "a", metaKey: true })).toBe(false)
  })
})
