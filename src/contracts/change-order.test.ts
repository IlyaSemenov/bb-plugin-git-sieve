import { describe, expect, test } from "vitest"

import { sortByTreeOrder } from "./change-order"

describe("sortByTreeOrder", () => {
  const sort = (paths: string[]) =>
    sortByTreeOrder(paths.map(path => ({ path }))).map(({ change }) => change.path)

  test("orders directories before files at each level, each by name", () => {
    expect(sort(["b.md", "a.txt", "src/z.ts", "src/lib/x.ts", "src/a.ts", "lib/y.ts"])).toEqual([
      "lib/y.ts",
      "src/lib/x.ts",
      "src/a.ts",
      "src/z.ts",
      "a.txt",
      "b.md",
    ])
  })

  test("orders ASCII uppercase letters before lowercase ones, whatever the locale", () => {
    expect(sort(["b.md", "README.md", "a.md"])).toEqual(["README.md", "a.md", "b.md"])
  })

  test("orders an untracked directory with a trailing slash among the files", () => {
    expect(sort(["vendor/z.ts", "vendor/nested/", "vendor/lib/a.ts", "vendor/a.ts"])).toEqual([
      "vendor/lib/a.ts",
      "vendor/a.ts",
      "vendor/nested/",
      "vendor/z.ts",
    ])
  })
})
