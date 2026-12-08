import { describe, expect, test } from "vitest"

import { syncRequestSchema, toSyncArgs } from "./sync"

describe("toSyncArgs", () => {
  test("returns only the command when no option is chosen", () => {
    expect(toSyncArgs({ command: "pull", reconcile: null })).toEqual(["pull"])
    expect(toSyncArgs({ command: "push", forceWithLease: false, upstreamRemote: null })).toEqual([
      "push",
    ])
  })

  test("adds --rebase or --no-rebase for the chosen way to reconcile a pull", () => {
    expect(toSyncArgs({ command: "pull", reconcile: "rebase" })).toEqual(["pull", "--rebase"])
    expect(toSyncArgs({ command: "pull", reconcile: "merge" })).toEqual(["pull", "--no-rebase"])
  })

  test("adds --force-with-lease when it is chosen", () => {
    expect(toSyncArgs({ command: "push", forceWithLease: true, upstreamRemote: null })).toEqual([
      "push",
      "--force-with-lease",
    ])
  })

  test("adds --set-upstream, the chosen remote, and HEAD", () => {
    expect(toSyncArgs({ command: "push", forceWithLease: false, upstreamRemote: "fork" })).toEqual([
      "push",
      "--set-upstream",
      "fork",
      "HEAD",
    ])
  })

  test("adds the arguments of every chosen option", () => {
    expect(toSyncArgs({ command: "push", forceWithLease: true, upstreamRemote: "fork" })).toEqual([
      "push",
      "--force-with-lease",
      "--set-upstream",
      "fork",
      "HEAD",
    ])
  })
})

describe("syncRequestSchema", () => {
  test("rejects a remote that git would read as an option", () => {
    const push = { command: "push", forceWithLease: false }
    expect(syncRequestSchema.safeParse({ ...push, upstreamRemote: "origin" }).success).toBe(true)
    expect(
      syncRequestSchema.safeParse({ ...push, upstreamRemote: "--receive-pack=x" }).success,
    ).toBe(false)
  })
})
