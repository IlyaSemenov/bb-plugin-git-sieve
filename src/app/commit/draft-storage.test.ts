import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

import { createMemoryStorage } from "../testing"

import { emptyCommitDraft } from "./draft"
import { emptyStoredDraft, readStoredDraft, storeDraft } from "./draft-storage"

const draft = { subject: "Add a", description: "Why", amendOf: null, filledFrom: null }
const stored = { draft, isAmendDropped: false }

describe("with storage", () => {
  let storage: ReturnType<typeof createMemoryStorage>
  beforeEach(() => {
    storage = createMemoryStorage()
    vi.stubGlobal("localStorage", storage)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  test("reads the draft it stored for the same review only", () => {
    storeDraft("review-1", stored, { isAutomatic: false })
    expect([readStoredDraft("review-1"), readStoredDraft("review-2")]).toEqual([
      stored,
      emptyStoredDraft,
    ])
  })

  test("keeps whether the amend turned off by itself", () => {
    const dropped = { draft, isAmendDropped: true }
    storeDraft("dropped-1", dropped, { isAutomatic: false })
    expect(readStoredDraft("dropped-1")).toEqual(dropped)
  })

  test("keeps an amend with the last commit's message as it is", () => {
    const message = "Add a\n\n\n  indented\n\nlast"
    const amend = {
      draft: {
        subject: "Add a",
        description: "  indented\n\nlast",
        amendOf: "abc123",
        filledFrom: message,
      },
      isAmendDropped: false,
    }
    storeDraft("amend-1", amend, { isAutomatic: false })
    expect(readStoredDraft("amend-1")).toEqual(amend)
  })

  test.each([
    ["a draft that does not amend", { ...draft, filledFrom: "Other" }],
    ["an amend that shows another message", { ...draft, amendOf: "abc123", filledFrom: "Other" }],
  ])(
    "drops the last commit's message from %s, so that it commits what it shows",
    (_name, shown) => {
      storage.items.set(
        "git-sieve-draft:review-1",
        JSON.stringify({ draft: shown, isAmendDropped: false }),
      )
      expect(readStoredDraft("review-1").draft).toEqual({ ...shown, filledFrom: null })
    },
  )

  test("removes the stored draft when the draft becomes empty", () => {
    storeDraft("empty-1", stored, { isAutomatic: false })
    storeDraft("empty-1", emptyStoredDraft, { isAutomatic: false })
    expect(storage.items.size).toBe(0)
  })

  describe("an automatic change", () => {
    const newer = JSON.stringify({ draft: { ...draft, subject: "Add b" }, isAmendDropped: false })

    test("skips the change when the stored text differs from the last known text", () => {
      storeDraft("automatic-1", stored, { isAutomatic: false })
      storage.items.set("git-sieve-draft:automatic-1", newer)
      storeDraft("automatic-1", emptyStoredDraft, { isAutomatic: true })
      expect(storage.items.get("git-sieve-draft:automatic-1")).toBe(newer)
    })

    test("removes the draft it last read, though it read it without a stored message", () => {
      const amend = {
        draft: { ...draft, amendOf: "abc123", filledFrom: "Other" },
        isAmendDropped: false,
      }
      storage.items.set("git-sieve-draft:automatic-2", JSON.stringify(amend))
      readStoredDraft("automatic-2")
      storeDraft("automatic-2", emptyStoredDraft, { isAutomatic: true })
      expect(storage.items.has("git-sieve-draft:automatic-2")).toBe(false)
    })

    test("removes the draft it last stored, though a later write was refused", () => {
      storeDraft("automatic-3", stored, { isAutomatic: false })
      const setItem = storage.setItem
      storage.setItem = () => {
        throw new Error("full")
      }
      storeDraft(
        "automatic-3",
        { draft: { ...draft, subject: "Add c" }, isAmendDropped: false },
        {
          isAutomatic: false,
        },
      )
      storage.setItem = setItem
      storeDraft("automatic-3", emptyStoredDraft, { isAutomatic: true })
      expect(storage.items.has("git-sieve-draft:automatic-3")).toBe(false)
    })
  })

  test.each([
    ["invalid JSON", "{"],
    ["a draft of another shape", JSON.stringify({ subject: "Add a" })],
  ])("reads %s as the empty draft", (_name, text) => {
    storage.items.set("git-sieve-draft:invalid-1", text)
    expect(readStoredDraft("invalid-1")).toBe(emptyStoredDraft)
  })
})

describe("with denied storage", () => {
  beforeEach(() => {
    const deny = () => {
      throw new Error("denied")
    }
    vi.stubGlobal("localStorage", { getItem: deny, setItem: deny, removeItem: deny })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  test("reads the empty draft and stores nothing without throwing", () => {
    expect(() => storeDraft("denied-1", stored, { isAutomatic: false })).not.toThrow()
    expect(readStoredDraft("denied-1").draft).toBe(emptyCommitDraft)
  })
})
