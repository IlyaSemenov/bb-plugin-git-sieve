import { describe, expect, test } from "vitest"

import { toSyncArgs } from "./sync"

describe("toSyncArgs", () => {
  test("returns only the command when no option is chosen", () => {
    expect(toSyncArgs({ command: "pull" })).toEqual(["pull"])
    expect(toSyncArgs({ command: "push", forceWithLease: false })).toEqual(["push"])
  })

  test("adds --force-with-lease when it is chosen", () => {
    expect(toSyncArgs({ command: "push", forceWithLease: true })).toEqual([
      "push",
      "--force-with-lease",
    ])
  })
})
