import { afterEach, beforeEach, expect, test, vi } from "vitest"

import { createMemoryStorage } from "../testing"

import { readRememberedReconcile, rememberReconcile } from "./remembered-reconcile"

let storage: ReturnType<typeof createMemoryStorage>
beforeEach(() => {
  storage = createMemoryStorage()
  vi.stubGlobal("localStorage", storage)
})
afterEach(() => {
  vi.unstubAllGlobals()
})

test("remembers the way to reconcile for its environment only", () => {
  rememberReconcile("env-1", "rebase")
  expect([readRememberedReconcile("env-1"), readRememberedReconcile("env-2")]).toEqual([
    "rebase",
    null,
  ])
})

test("remembers As configured over an earlier way to reconcile", () => {
  rememberReconcile("env-1", "merge")
  rememberReconcile("env-1", null)
  expect(readRememberedReconcile("env-1")).toBeNull()
})

test("reads the stored JSON of the environment's key, and an invalid value as none", () => {
  storage.items.set("git-sieve-sync-reconcile:env-1", JSON.stringify("rebase"))
  expect(readRememberedReconcile("env-1")).toBe("rebase")
  storage.items.set("git-sieve-sync-reconcile:env-1", JSON.stringify("squash"))
  expect(readRememberedReconcile("env-1")).toBeNull()
  storage.items.set("git-sieve-sync-reconcile:env-1", "{")
  expect(readRememberedReconcile("env-1")).toBeNull()
})

test("reads none and keeps nothing when the browser denies the storage", () => {
  vi.stubGlobal("localStorage", {
    getItem: () => {
      throw new Error("denied")
    },
    setItem: () => {
      throw new Error("denied")
    },
  })
  rememberReconcile("env-1", "rebase")
  expect(readRememberedReconcile("env-1")).toBeNull()
})
