import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

import { createMemoryStorage } from "../testing"

import { type CommitDraft, emptyCommitDraft } from "./draft"
import {
  dropStaleCommitAmend,
  getCommitState,
  runCommit,
  subscribeCommitState,
  updateCommitState,
} from "./store"

/** A commit answer that the test settles when it chooses, as a slow hook delays it. */
function deferCommit() {
  let settle!: (result: { outcome: "committed" } | { outcome: "failed"; message: string }) => void
  let reject!: (error: Error) => void
  const promise = new Promise<Parameters<typeof settle>[0]>((resolve, fail) => {
    settle = resolve
    reject = fail
  })
  return { send: vi.fn((_draft: CommitDraft) => promise), settle, reject }
}

const last = { sha: "abc123", message: "Add a" }

let storage: ReturnType<typeof createMemoryStorage>
beforeEach(() => {
  storage = createMemoryStorage()
  vi.stubGlobal("localStorage", storage)
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe("updateCommitState", () => {
  test("changes the commit of one review and notifies only its listeners", () => {
    const changed = vi.fn()
    const other = vi.fn()
    const stop1 = subscribeCommitState("update-1", changed)
    const stop2 = subscribeCommitState("update-2", other)
    updateCommitState("update-1", () => ({ isCommitting: true }))
    expect({
      changed: getCommitState("update-1").isCommitting,
      untouched: getCommitState("update-2").isCommitting,
      notifications: [changed.mock.calls.length, other.mock.calls.length],
    }).toEqual({ changed: true, untouched: false, notifications: [1, 0] })
    stop1()
    stop2()
  })

  test("notifies nobody when nothing changes", () => {
    const listener = vi.fn()
    const stop = subscribeCommitState("update-3", listener)
    updateCommitState("update-3", () => ({}))
    updateCommitState("update-3", state => ({ isCommitting: state.isCommitting }))
    expect(listener).not.toHaveBeenCalled()
    stop()
  })
})

describe("draft storage", () => {
  test("starts a review with the draft and the dropped amend that the browser stored, as after a reload", () => {
    const draft = { ...emptyCommitDraft, subject: "Add stored" }
    storage.items.set("git-sieve-draft:stored-1", JSON.stringify({ draft, isAmendDropped: true }))
    const { draft: restored, isAmendDropped } = getCommitState("stored-1")
    expect({ restored, isAmendDropped }).toEqual({ restored: draft, isAmendDropped: true })
  })

  test("stores each change of the draft, and forgets it once it commits", async () => {
    const draft = { ...emptyCommitDraft, subject: "Add e" }
    updateCommitState("stored-2", () => ({ draft }))
    const stored = storage.items.get("git-sieve-draft:stored-2")
    const commit = deferCommit()
    const running = runCommit("stored-2", commit.send)
    commit.settle({ outcome: "committed" })
    await running
    expect({ stored, after: storage.items.has("git-sieve-draft:stored-2") }).toEqual({
      stored: JSON.stringify({ draft, isAmendDropped: false }),
      after: false,
    })
  })

  test("keeps a draft that another window stored before a stale amend turned off", () => {
    updateCommitState("stored-4", () => ({
      draft: { ...emptyCommitDraft, subject: "Add h", amendOf: "old" },
    }))
    const newer = JSON.stringify({
      draft: { ...emptyCommitDraft, subject: "Add i" },
      isAmendDropped: false,
    })
    storage.items.set("git-sieve-draft:stored-4", newer)
    dropStaleCommitAmend("stored-4", last)
    expect({
      isAmendDropped: getCommitState("stored-4").isAmendDropped,
      stored: storage.items.get("git-sieve-draft:stored-4"),
    }).toEqual({ isAmendDropped: true, stored: newer })
  })

  test("keeps a draft that another window stored during the commit", async () => {
    updateCommitState("stored-3", () => ({ draft: { ...emptyCommitDraft, subject: "Add f" } }))
    const commit = deferCommit()
    const running = runCommit("stored-3", commit.send)
    const newer = JSON.stringify({
      draft: { ...emptyCommitDraft, subject: "Add g" },
      isAmendDropped: false,
    })
    storage.items.set("git-sieve-draft:stored-3", newer)
    commit.settle({ outcome: "committed" })
    await running
    expect(storage.items.get("git-sieve-draft:stored-3")).toBe(newer)
  })
})

describe("runCommit", () => {
  test("delivers a success to a tab that mounted again during the commit", async () => {
    const draft = { ...emptyCommitDraft, subject: "Add b" }
    updateCommitState("run-1", () => ({ isOpen: true, draft }))
    const commit = deferCommit()
    const stopUnmounted = subscribeCommitState("run-1", () => {})
    const running = runCommit("run-1", commit.send)
    stopUnmounted()
    const remounted = vi.fn()
    const stopRemounted = subscribeCommitState("run-1", remounted)
    const during = getCommitState("run-1").isCommitting
    commit.settle({ outcome: "committed" })
    await running
    expect({
      sent: commit.send.mock.calls[0]?.[0],
      during,
      after: getCommitState("run-1"),
    }).toEqual({
      sent: draft,
      during: true,
      after: {
        isOpen: false,
        draft: emptyCommitDraft,
        isAmendDropped: false,
        isCommitting: false,
        error: null,
        notice: { text: "Committed" },
      },
    })
    expect(remounted).toHaveBeenCalled()
    stopRemounted()
  })

  test("keeps the panel open with the draft and the error when the commit fails", async () => {
    const draft = { ...emptyCommitDraft, subject: "Add c" }
    updateCommitState("run-2", () => ({ isOpen: true, draft }))
    const commit = deferCommit()
    const running = runCommit("run-2", commit.send)
    commit.settle({ outcome: "failed", message: "lint: 2 problems" })
    await running
    const { isOpen, isCommitting, error } = getCommitState("run-2")
    expect({ isOpen, isCommitting, error, draft: getCommitState("run-2").draft }).toEqual({
      isOpen: true,
      isCommitting: false,
      error: { message: "lint: 2 problems", isOutcomeUnknown: false },
      draft,
    })
  })

  test("says that a commit whose answer was lost may have been made", async () => {
    updateCommitState("run-3", () => ({
      isOpen: true,
      draft: { ...emptyCommitDraft, subject: "Add d" },
    }))
    const commit = deferCommit()
    const running = runCommit("run-3", commit.send)
    commit.reject(new Error("Connection lost."))
    await running
    expect(getCommitState("run-3").error).toEqual({
      message:
        "Connection lost. Check the repository before you try again: the commit may have been made.",
      isOutcomeUnknown: true,
    })
  })

  test("keeps a draft written during the commit", async () => {
    updateCommitState("run-4", () => ({
      isOpen: true,
      draft: { ...emptyCommitDraft, subject: "Add e" },
    }))
    const commit = deferCommit()
    const running = runCommit("run-4", commit.send)
    const newer = { ...emptyCommitDraft, subject: "Add f" }
    updateCommitState("run-4", () => ({ draft: newer }))
    commit.settle({ outcome: "committed" })
    await running
    expect(getCommitState("run-4").draft).toBe(newer)
  })
})

describe("dropStaleCommitAmend", () => {
  const amend = { ...emptyCommitDraft, subject: "Add a, fixed", amendOf: last.sha }

  test("turns off an amend of a commit that is no longer the last one, and says so", () => {
    updateCommitState("drop-1", () => ({ draft: amend }))
    dropStaleCommitAmend("drop-1", { sha: "def456", message: "Add g" })
    const { draft, isAmendDropped } = getCommitState("drop-1")
    expect({ amendOf: draft.amendOf, subject: draft.subject, isAmendDropped }).toEqual({
      amendOf: null,
      subject: "Add a, fixed",
      isAmendDropped: true,
    })
  })

  test("takes the commit that its own amend made as the result, not a stale amend", async () => {
    updateCommitState("drop-2", () => ({ isOpen: true, draft: amend }))
    const commit = deferCommit()
    const running = runCommit("drop-2", commit.send)
    // The amended commit loads before the commit answers, such as while a post-commit hook runs.
    dropStaleCommitAmend("drop-2", { sha: "def456", message: "Add a, fixed" })
    commit.settle({ outcome: "committed" })
    await running
    const { draft, isAmendDropped, notice } = getCommitState("drop-2")
    expect({ draft, isAmendDropped, notice }).toEqual({
      draft: emptyCommitDraft,
      isAmendDropped: false,
      notice: { text: "Amended" },
    })
  })
})
