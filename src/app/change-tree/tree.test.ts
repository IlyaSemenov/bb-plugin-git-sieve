import { describe, expect, test } from "vitest"

import type { Change } from "../../contracts/changes"

import {
  buildChangeTree,
  findSelectedIndex,
  initialTreeState,
  moveInTree,
  pinSelection,
  toSelectedPath,
  toVisibleRows,
  type TreeMove,
  type TreeNode,
  type TreeState,
} from "./tree"

const modified = (path: string): Change => ({ path, kind: "modified" })

/** Describes the visible rows as indented names, which reads better in a failure than the nodes. */
function describeRows(tree: readonly TreeNode[], collapsed: ReadonlySet<string> = new Set()) {
  return toVisibleRows(tree, collapsed).map(
    ({ node, depth }) => `${"  ".repeat(depth)}${node.name}`,
  )
}

describe("buildChangeTree", () => {
  test("lists directories before files, each by name", () => {
    expect(
      describeRows(
        buildChangeTree([
          modified("b.txt"),
          modified("src/z.ts"),
          modified("a.txt"),
          modified("src/a.ts"),
        ]),
      ),
    ).toEqual(["src", "  a.ts", "  z.ts", "a.txt", "b.txt"])
  })

  test("merges a chain of directories that hold one directory each into one row", () => {
    const tree = buildChangeTree([modified("src/app/ui/list.tsx"), modified("src/app/ui/pane.tsx")])
    expect(describeRows(tree)).toEqual(["src/app/ui", "  list.tsx", "  pane.tsx"])
    expect(tree[0]).toMatchObject({ kind: "directory", key: "d:src/app/ui", path: "src/app/ui" })
  })

  test("does not merge a directory that also holds files", () => {
    expect(
      describeRows(buildChangeTree([modified("src/app/entry.tsx"), modified("src/readme.md")])),
    ).toEqual(["src", "  app", "    entry.tsx", "  readme.md"])
  })

  test("keeps the trailing slash of an untracked directory as a file row", () => {
    const tree = buildChangeTree([{ path: "vendor/nested/", kind: "untracked" }])
    expect(describeRows(tree)).toEqual(["vendor", "  nested/"])
    expect(toSelectedPath((tree[0] as Extract<TreeNode, { kind: "directory" }>).children[0]!)).toBe(
      "vendor/nested/",
    )
  })
})

describe("toVisibleRows", () => {
  test("gives each row its parent and its position among its siblings", () => {
    const rows = toVisibleRows(
      buildChangeTree([
        modified("dir/a.txt"),
        modified("dir/b.txt"),
        modified("dir/c.txt"),
        modified("d.txt"),
      ]),
      new Set(),
    )
    expect(
      rows.map(({ node, parentIndex, position, siblingCount }) => [
        node.name,
        parentIndex,
        position,
        siblingCount,
      ]),
    ).toEqual([
      ["dir", -1, 1, 2],
      ["a.txt", 0, 1, 3],
      ["b.txt", 0, 2, 3],
      ["c.txt", 0, 3, 3],
      ["d.txt", -1, 2, 2],
    ])
  })

  test("hides the contents of a collapsed directory", () => {
    const tree = buildChangeTree([modified("dir/a.txt"), modified("c.txt")])
    expect(describeRows(tree, new Set(["d:dir"]))).toEqual(["dir", "c.txt"])
  })
})

describe("toSelectedPath", () => {
  test("names a directory with a trailing slash and a file by its path", () => {
    const [directory, file] = buildChangeTree([modified("p/q"), { path: "p", kind: "deleted" }])
    expect([toSelectedPath(directory!), toSelectedPath(file!)]).toEqual(["p/", "p"])
  })
})

describe("findSelectedIndex", () => {
  const rows = toVisibleRows(buildChangeTree([modified("dir/a.txt"), modified("b.txt")]), new Set())

  test("selects the first file without a selection", () => {
    expect(findSelectedIndex(rows, null)).toBe(1)
  })

  test("finds the selected row by its key", () => {
    expect(findSelectedIndex(rows, "f:b.txt")).toBe(2)
  })

  describe("a selected row that is gone", () => {
    /** The key of the row selected when the row `key` is gone from the rows of `paths`. */
    const findReplacement = (paths: string[], key: string) => {
      const rows = toVisibleRows(buildChangeTree(paths.map(modified)), new Set())
      return rows[findSelectedIndex(rows, key)]?.node.key
    }

    test("selects the file that the tree places after it", () => {
      expect(findReplacement(["dir/a.txt", "b.txt", "d.txt"], "f:c.txt")).toBe("f:d.txt")
      expect(findReplacement(["dir/a.txt", "b.txt"], "f:a.txt")).toBe("f:b.txt")
    })

    test("selects the next row when its parent directory is gone too", () => {
      expect(findReplacement(["docs/b.txt", "src/c.txt"], "f:docs/sub/a.txt")).toBe("f:docs/b.txt")
    })

    test("selects a directory's contents before the files beside it", () => {
      expect(findReplacement(["p/q", "r"], "f:p")).toBe("f:r")
      expect(findReplacement(["p/q", "r"], "d:o")).toBe("f:p/q")
      expect(findReplacement(["a/b/c.txt", "d.txt"], "d:a")).toBe("f:a/b/c.txt")
    })

    test("passes over a directory to its first file", () => {
      expect(findReplacement(["app/sieve/tab.tsx", "app/copy.ts"], "f:app/change/tree.ts")).toBe(
        "f:app/sieve/tab.tsx",
      )
    })

    test("selects the last file when the tree places none after it", () => {
      expect(findReplacement(["a.txt", "b.txt"], "f:c.txt")).toBe("f:b.txt")
      const rows = toVisibleRows(
        buildChangeTree(["p/a.txt", "q/b.txt"].map(modified)),
        new Set(["d:q"]),
      )
      expect(rows[findSelectedIndex(rows, "f:p/z.txt")]?.node.key).toBe("f:p/a.txt")
    })

    test("selects the next or last directory when collapsed directories hide every file", () => {
      const rows = toVisibleRows(
        buildChangeTree(["a/x", "b/y", "c/z"].map(modified)),
        new Set(["d:a", "d:b", "d:c"]),
      )
      expect(rows[findSelectedIndex(rows, "f:a/w")]?.node.key).toBe("d:b")
      expect(rows[findSelectedIndex(rows, "f:d")]?.node.key).toBe("d:c")
    })
  })

  test("finds no row in an empty list", () => {
    expect(findSelectedIndex([], null)).toBe(-1)
  })
})

describe("pinSelection", () => {
  const rowsOf = (...paths: string[]) =>
    toVisibleRows(buildChangeTree(paths.map(modified)), new Set())

  test("follows the selected row through several changes of the rows", () => {
    let state: TreeState = { ...initialTreeState, selection: "f:c" }
    state = pinSelection(rowsOf("a", "b", "d"), state)
    expect(state.selection).toBe("f:d")
    // The row that took the place of the gone one stays selected, even when a row appears between them.
    state = pinSelection(rowsOf("a", "b", "c2", "d"), state)
    expect(state.selection).toBe("f:d")
  })

  test("returns the same state when the selection names the shown row", () => {
    const state: TreeState = { ...initialTreeState, selection: "f:b" }
    expect(pinSelection(rowsOf("a", "b"), state)).toBe(state)
  })
})

describe("moveInTree", () => {
  const tree = buildChangeTree([modified("dir/a.txt"), modified("dir/b.txt"), modified("c.txt")])

  /** Applies `moves` from the selection of `key` and returns the selected key and the collapsed keys. */
  function move(key: string | null, moves: TreeMove[], collapsed: string[] = []) {
    let state: TreeState = { selection: key, collapsed: new Set(collapsed) }
    for (const step of moves) state = moveInTree(toVisibleRows(tree, state.collapsed), state, step)
    return { selected: state.selection, collapsed: [...state.collapsed] }
  }

  test("moves up and down within the list", () => {
    expect(move("f:dir/a.txt", ["down", "down"])).toEqual({ selected: "f:c.txt", collapsed: [] })
    expect(move("f:c.txt", ["down"])).toEqual({ selected: "f:c.txt", collapsed: [] })
    expect(move("f:dir/a.txt", ["up", "up"])).toEqual({ selected: "d:dir", collapsed: [] })
  })

  test("moves from the first file without a selection", () => {
    expect(move(null, ["down"])).toEqual({ selected: "f:dir/b.txt", collapsed: [] })
  })

  test("jumps to the first and the last row", () => {
    expect(move("f:dir/a.txt", ["last"]).selected).toBe("f:c.txt")
    expect(move("f:c.txt", ["first"]).selected).toBe("d:dir")
  })

  test("collapses an expanded directory, then steps out of a file to its directory", () => {
    expect(move("f:dir/b.txt", ["collapse"])).toEqual({ selected: "d:dir", collapsed: [] })
    expect(move("f:dir/b.txt", ["collapse", "collapse"])).toEqual({
      selected: "d:dir",
      collapsed: ["d:dir"],
    })
  })

  test("expands a collapsed directory, then steps into it", () => {
    expect(move("d:dir", ["expand"], ["d:dir"])).toEqual({ selected: "d:dir", collapsed: [] })
    expect(move("d:dir", ["expand", "expand"], ["d:dir"])).toEqual({
      selected: "f:dir/a.txt",
      collapsed: [],
    })
  })

  test("moves past a collapsed directory's contents", () => {
    expect(move("d:dir", ["down"], ["d:dir"]).selected).toBe("f:c.txt")
  })

  test("keeps a top-level file selected on collapse and expand", () => {
    expect(move("f:c.txt", ["collapse", "expand"])).toEqual({ selected: "f:c.txt", collapsed: [] })
  })
})
