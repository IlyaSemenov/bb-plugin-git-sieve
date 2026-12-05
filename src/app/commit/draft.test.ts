import { describe, expect, test } from "vitest"

import {
  canCommit,
  dropStaleAmend,
  emptyCommitDraft,
  fromCommitMessage,
  toCommitMessage,
  toCommitTitle,
  toDraftMessage,
  toggleAmend,
} from "./draft"

const last = { sha: "abc", message: "First\n\n    indented\nDetails." }
// A message that joining its fields would change, with no blank line after the subject.
const compact = { sha: "abc", message: "First\nDetails." }

describe("toCommitMessage", () => {
  test("separates the description from the subject with a blank line", () => {
    expect(toCommitMessage({ subject: "Add a", description: "Why.\nHow." })).toBe(
      "Add a\n\nWhy.\nHow.",
    )
  })

  test("gives the subject alone without a description", () => {
    expect(toCommitMessage({ subject: " Add a ", description: "\n  \n" })).toBe("Add a")
  })

  test("keeps the indent of the description's first line", () => {
    expect(toCommitMessage({ subject: "Add a", description: "    code\n" })).toBe(
      "Add a\n\n    code",
    )
  })
})

describe("fromCommitMessage", () => {
  test("splits the subject from the description", () => {
    expect(fromCommitMessage(last.message)).toEqual({
      subject: "First",
      description: "    indented\nDetails.",
    })
  })

  test("reads a message of one line as a subject", () => {
    expect(fromCommitMessage("Add a")).toEqual({ subject: "Add a", description: "" })
  })
})

describe("canCommit", () => {
  const draft = { ...emptyCommitDraft, subject: "Add a" }

  test("commits known staged changes with a subject", () => {
    expect({
      staged: canCommit(draft, 2, null),
      notLoaded: canCommit(draft, null, null),
      nothingStaged: canCommit(draft, 0, last),
      noSubject: canCommit({ ...draft, subject: "  " }, 2, null),
    }).toEqual({ staged: true, notLoaded: false, nothingStaged: false, noSubject: false })
  })

  test("amends the chosen last commit even with nothing staged, and no other", () => {
    const amend = { ...draft, amendOf: last.sha }
    expect({
      chosen: canCommit(amend, 0, last),
      other: canCommit(amend, 2, { ...last, sha: "def" }),
      none: canCommit(amend, 2, null),
    }).toEqual({ chosen: true, other: false, none: false })
  })
})

describe("toggleAmend", () => {
  test("fills an empty message with the last commit's, which commits as it is until edited", () => {
    const filled = toggleAmend(emptyCommitDraft, compact)
    expect({
      filled,
      unedited: toDraftMessage(filled),
      edited: toDraftMessage({ ...filled, subject: "First", filledFrom: null }),
    }).toEqual({
      filled: {
        subject: "First",
        description: "Details.",
        amendOf: "abc",
        filledFrom: compact.message,
      },
      unedited: "First\nDetails.",
      edited: "First\n\nDetails.",
    })
  })

  test("keeps a message that the user wrote", () => {
    const draft = { ...emptyCommitDraft, subject: "Mine" }
    expect(toggleAmend(draft, last)).toEqual({ ...draft, amendOf: "abc" })
  })

  test("empties the filled message when turned off, and keeps a written one", () => {
    // The same text as the last commit's, which the user typed.
    const written = { ...emptyCommitDraft, subject: "First", description: "    indented\nDetails." }
    expect({
      filled: toggleAmend(toggleAmend(emptyCommitDraft, last), last),
      written: toggleAmend(toggleAmend(written, last), last),
    }).toEqual({ filled: emptyCommitDraft, written })
  })

  test("does not amend before the first commit", () => {
    expect(toggleAmend(emptyCommitDraft, null)).toEqual(emptyCommitDraft)
  })
})

describe("dropStaleAmend", () => {
  test("turns off the amend of a commit that is no longer the last, keeping the message", () => {
    const amend = toggleAmend(emptyCommitDraft, last)
    expect({
      same: dropStaleAmend(amend, last),
      moved: dropStaleAmend(amend, { ...last, sha: "def" }),
    }).toEqual({
      same: amend,
      moved: {
        subject: "First",
        description: "    indented\nDetails.",
        amendOf: null,
        filledFrom: null,
      },
    })
  })
})

describe("toCommitTitle", () => {
  test("counts the staged files, or names the amend", () => {
    expect({
      none: toCommitTitle(emptyCommitDraft, 0),
      notLoaded: toCommitTitle(emptyCommitDraft, null),
      one: toCommitTitle(emptyCommitDraft, 1),
      several: toCommitTitle(emptyCommitDraft, 3),
      amend: toCommitTitle({ ...emptyCommitDraft, amendOf: last.sha }, 3),
    }).toEqual({
      none: "No staged files",
      notLoaded: "Commit",
      one: "Commit 1 staged file",
      several: "Commit 3 staged files",
      amend: "Amend last commit",
    })
  })
})
