import { describe, expect, test } from "vitest"

import { syncRequestSchema, toSyncArgs } from "./sync"

const push = { command: "push", forceWithLease: false, destination: null } as const

describe("toSyncArgs", () => {
  test("returns only the command when no option is chosen", () => {
    expect(toSyncArgs({ command: "pull", reconcile: null })).toEqual(["pull"])
    expect(toSyncArgs(push)).toEqual(["push"])
  })

  test("adds --rebase or --no-rebase for the chosen way to reconcile a pull", () => {
    expect(toSyncArgs({ command: "pull", reconcile: "rebase" })).toEqual(["pull", "--rebase"])
    expect(toSyncArgs({ command: "pull", reconcile: "merge" })).toEqual(["pull", "--no-rebase"])
  })

  test("adds --force-with-lease when it is chosen", () => {
    expect(toSyncArgs({ ...push, forceWithLease: true })).toEqual(["push", "--force-with-lease"])
  })

  test("adds the chosen remote and HEAD, with --set-upstream when it is chosen", () => {
    expect(toSyncArgs({ ...push, destination: { remote: "fork", setUpstream: false } })).toEqual([
      "push",
      "fork",
      "HEAD",
    ])
    expect(toSyncArgs({ ...push, destination: { remote: "fork", setUpstream: true } })).toEqual([
      "push",
      "--set-upstream",
      "fork",
      "HEAD",
    ])
  })

  test("adds the arguments of every chosen option", () => {
    expect(
      toSyncArgs({
        ...push,
        forceWithLease: true,
        destination: { remote: "fork", setUpstream: true },
      }),
    ).toEqual(["push", "--force-with-lease", "--set-upstream", "fork", "HEAD"])
  })
})

describe("syncRequestSchema", () => {
  test("rejects a remote that git would read as an option", () => {
    const toPush = (remote: string) => ({ ...push, destination: { remote, setUpstream: false } })
    expect(syncRequestSchema.safeParse(toPush("origin")).success).toBe(true)
    expect(syncRequestSchema.safeParse(toPush("--receive-pack=x")).success).toBe(false)
  })
})
