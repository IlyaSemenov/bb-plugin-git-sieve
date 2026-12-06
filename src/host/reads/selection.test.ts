import { describe, expect, test } from "vitest"

import type { Change } from "../../contracts/changes"

import { selectChanges } from "./selection"

const change = (path: string): Change => ({ path, kind: "modified" })

describe("selectChanges", () => {
  const status = {
    unstaged: [change("dir/a.txt"), change("dir.txt"), change("other/b.txt")],
    staged: [change("dir/c.txt")],
    skipped: { unstaged: ["other/\uFFFD.txt"], staged: ["dir/\uFFFD.txt"] },
  }

  test("selects the changes on the side at the selected files and in the selected directories", () => {
    expect(selectChanges(status, "unstaged", ["dir/", "dir.txt"])).toEqual({
      changes: [change("dir/a.txt"), change("dir.txt")],
      incomplete: false,
    })
  })

  test("selects the changes deep in a selected directory, and an untracked directory at its own path", () => {
    const nested = {
      unstaged: [
        change("src/app/ui/list.tsx"),
        change("src/app.ts"),
        { path: "vendor/repo/", kind: "untracked" as const },
      ],
      staged: [],
      skipped: { unstaged: [], staged: [] },
    }
    expect(selectChanges(nested, "unstaged", ["src/app/", "vendor/repo/"])).toEqual({
      changes: [change("src/app/ui/list.tsx"), { path: "vendor/repo/", kind: "untracked" }],
      incomplete: false,
    })
  })

  test("selects every change on the side for all", () => {
    expect(selectChanges(status, "unstaged", "all")).toEqual({
      changes: status.unstaged,
      incomplete: true,
    })
  })

  test("marks a selection that holds a skipped change on its side as incomplete", () => {
    expect(selectChanges(status, "staged", ["dir/"])).toEqual({
      changes: [change("dir/c.txt")],
      incomplete: true,
    })
  })
})
