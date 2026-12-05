import { describe, expect, test } from "vitest"

import { toWorkspacePath } from "./changes"

describe("toWorkspacePath", () => {
  test("names a file from a workspace in a subdirectory of the repository", () => {
    expect({
      inside: toWorkspacePath("pkg/a.ts", "pkg/"),
      nested: toWorkspacePath("pkg/pkg/a.ts", "pkg/"),
      atRoot: toWorkspacePath("pkg/a.ts", ""),
    }).toEqual({ inside: "a.ts", nested: "pkg/a.ts", atRoot: "pkg/a.ts" })
  })

  test("names no file outside the workspace", () => {
    expect(toWorkspacePath("other/a.ts", "pkg/")).toBeNull()
  })
})
