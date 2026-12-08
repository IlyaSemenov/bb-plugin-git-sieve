import { afterEach, beforeEach, expect, test, vi } from "vitest"

import { createMemoryStorage } from "../testing"

import { noRememberedChoices, readRememberedChoices, rememberChoices } from "./remembered-choices"

const push = { command: "push", forceWithLease: false, upstreamRemote: null } as const

let storage: ReturnType<typeof createMemoryStorage>
beforeEach(() => {
  storage = createMemoryStorage()
  vi.stubGlobal("localStorage", storage)
})
afterEach(() => {
  vi.unstubAllGlobals()
})

test("remembers the way to reconcile of a pull for its environment only", () => {
  rememberChoices("env-1", { command: "pull", reconcile: "rebase" })
  expect([readRememberedChoices("env-1"), readRememberedChoices("env-2")]).toEqual([
    { ...noRememberedChoices, reconcile: "rebase" },
    noRememberedChoices,
  ])
})

test("remembers As configured of a later pull over an earlier way to reconcile", () => {
  rememberChoices("env-1", { command: "pull", reconcile: "merge" })
  rememberChoices("env-1", { command: "pull", reconcile: null })
  expect(readRememberedChoices("env-1")).toEqual(noRememberedChoices)
})

test("remembers the remote of a push that sets the upstream, beside the way to reconcile of a pull", () => {
  rememberChoices("env-1", { command: "pull", reconcile: "rebase" })
  rememberChoices("env-1", { ...push, upstreamRemote: "fork" })
  expect(readRememberedChoices("env-1")).toEqual({ reconcile: "rebase", upstreamRemote: "fork" })
})

test("never remembers Force with lease, and keeps the remote over a push that does not set the upstream", () => {
  rememberChoices("env-1", { ...push, forceWithLease: true, upstreamRemote: "fork" })
  expect(Object.fromEntries(storage.items)).toEqual({
    "git-sieve-sync-upstreamRemote:env-1": JSON.stringify("fork"),
  })
  rememberChoices("env-1", push)
  expect(readRememberedChoices("env-1").upstreamRemote).toBe("fork")
})

test("reads an invalid choice as none, and keeps the valid one", () => {
  storage.items.set("git-sieve-sync-reconcile:env-1", JSON.stringify("squash"))
  storage.items.set("git-sieve-sync-upstreamRemote:env-1", JSON.stringify("fork"))
  expect(readRememberedChoices("env-1")).toEqual({ reconcile: null, upstreamRemote: "fork" })
  storage.items.set("git-sieve-sync-reconcile:env-1", JSON.stringify("rebase"))
  storage.items.set("git-sieve-sync-upstreamRemote:env-1", "{")
  expect(readRememberedChoices("env-1")).toEqual({ reconcile: "rebase", upstreamRemote: null })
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
  rememberChoices("env-1", { command: "pull", reconcile: "rebase" })
  expect(readRememberedChoices("env-1")).toEqual(noRememberedChoices)
})
