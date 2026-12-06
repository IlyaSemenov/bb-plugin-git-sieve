import { describe, expect, test } from "vitest"

import type { Change } from "../../contracts/changes"

import {
  buildChangeTree,
  extendSelection,
  findCursorIndex,
  findSelectedIndexes,
  initialTreeState,
  moveInTree,
  pinSelection,
  selectAllRows,
  toggleRow,
  toSelectedPath,
  toSelectedPaths,
  toVisibleRows,
  type TreeMove,
  type TreeNode,
  type TreeRow,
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

/** The visible rows of modified files at `paths`, with every directory expanded. */
const rowsOf = (...paths: string[]) =>
  toVisibleRows(buildChangeTree(paths.map(modified)), new Set())

/** The keys of the rows at `indexes`. */
const toKeys = (rows: readonly TreeRow[], indexes: readonly number[]) =>
  indexes.map(index => rows[index]!.node.key)

describe("findCursorIndex", () => {
  const rows = rowsOf("dir/a.txt", "b.txt")

  test("finds the first file without a cursor", () => {
    expect(findCursorIndex(rows, null)).toBe(1)
  })

  test("finds the cursor's row by its key", () => {
    expect(findCursorIndex(rows, "f:b.txt")).toBe(2)
  })

  describe("a cursor whose row is gone", () => {
    /** The key of the cursor's row when the row `key` is gone from the rows of `paths`. */
    const findReplacement = (paths: string[], key: string) => {
      const rows = rowsOf(...paths)
      return rows[findCursorIndex(rows, key)]?.node.key
    }

    test("finds the file that the tree places after it", () => {
      expect(findReplacement(["dir/a.txt", "b.txt", "d.txt"], "f:c.txt")).toBe("f:d.txt")
      expect(findReplacement(["dir/a.txt", "b.txt"], "f:a.txt")).toBe("f:b.txt")
    })

    test("finds the next row when its parent directory is gone too", () => {
      expect(findReplacement(["docs/b.txt", "src/c.txt"], "f:docs/sub/a.txt")).toBe("f:docs/b.txt")
    })

    test("finds a directory's contents before the files beside it", () => {
      expect(findReplacement(["p/q", "r"], "f:p")).toBe("f:r")
      expect(findReplacement(["p/q", "r"], "d:o")).toBe("f:p/q")
      expect(findReplacement(["a/b/c.txt", "d.txt"], "d:a")).toBe("f:a/b/c.txt")
    })

    test("passes over a directory to its first file", () => {
      expect(findReplacement(["app/sieve/tab.tsx", "app/copy.ts"], "f:app/change/tree.ts")).toBe(
        "f:app/sieve/tab.tsx",
      )
    })

    test("finds the last file when the tree places none after it", () => {
      expect(findReplacement(["a.txt", "b.txt"], "f:c.txt")).toBe("f:b.txt")
      const rows = toVisibleRows(
        buildChangeTree(["p/a.txt", "q/b.txt"].map(modified)),
        new Set(["d:q"]),
      )
      expect(rows[findCursorIndex(rows, "f:p/z.txt")]?.node.key).toBe("f:p/a.txt")
    })

    test("finds the next or last directory when collapsed directories hide every file", () => {
      const rows = toVisibleRows(
        buildChangeTree(["a/x", "b/y", "c/z"].map(modified)),
        new Set(["d:a", "d:b", "d:c"]),
      )
      expect(rows[findCursorIndex(rows, "f:a/w")]?.node.key).toBe("d:b")
      expect(rows[findCursorIndex(rows, "f:d")]?.node.key).toBe("d:c")
    })
  })

  test("finds no row in an empty list", () => {
    expect(findCursorIndex([], null)).toBe(-1)
  })
})

describe("findSelectedIndexes", () => {
  const rows = rowsOf("a", "b", "c")

  test("finds the cursor's row alone without selected rows", () => {
    expect(findSelectedIndexes(rows, { ...initialTreeState, cursor: "f:b" })).toEqual([1])
  })

  test("finds the selected rows in the order of the rows, without the cursor's row out of them", () => {
    const state = { ...initialTreeState, cursor: "f:a", selected: new Set(["f:c", "f:b"]) }
    expect(findSelectedIndexes(rows, state)).toEqual([1, 2])
  })

  test("finds the rows in a selected directory among several selected rows", () => {
    const rows = rowsOf("dir/a", "dir/b", "c")
    const state = { ...initialTreeState, cursor: "f:c", selected: new Set(["d:dir", "f:c"]) }
    expect(findSelectedIndexes(rows, state)).toEqual([0, 1, 2, 3])
  })

  test("finds the cursor's directory without the rows in it", () => {
    const rows = rowsOf("dir/a", "dir/b", "c")
    expect(findSelectedIndexes(rows, { ...initialTreeState, cursor: "d:dir" })).toEqual([0])
  })

  test("finds the cursor's row when no selected row is shown", () => {
    const state = { ...initialTreeState, cursor: "f:a", selected: new Set(["f:gone"]) }
    expect(findSelectedIndexes(rows, state)).toEqual([0])
  })

  test("finds no rows in an empty list", () => {
    expect(findSelectedIndexes([], initialTreeState)).toEqual([])
  })
})

describe("pinSelection", () => {
  test("follows the cursor's row through several changes of the rows", () => {
    let state: TreeState = { ...initialTreeState, cursor: "f:c" }
    state = pinSelection(rowsOf("a", "b", "d"), state)
    expect(state.cursor).toBe("f:d")
    // The row that took the place of the gone one stays the cursor's, even when a row appears between them.
    state = pinSelection(rowsOf("a", "b", "c2", "d"), state)
    expect(state.cursor).toBe("f:d")
  })

  test("selects the row that takes the place of the cursor's gone row alone", () => {
    const state: TreeState = {
      ...initialTreeState,
      cursor: "f:b",
      selected: new Set(["f:b", "f:c"]),
      anchor: "f:c",
    }
    expect(pinSelection(rowsOf("a", "d"), state)).toEqual({
      ...initialTreeState,
      cursor: "f:d",
    })
  })

  test("moves the cursor to the row that takes its place, keeping the other selected rows", () => {
    const state: TreeState = {
      ...initialTreeState,
      cursor: "f:c",
      selected: new Set(["f:a", "f:c"]),
    }
    const pinned = pinSelection(rowsOf("a", "b", "d"), state)
    expect(pinned.cursor).toBe("f:d")
    expect(toSelectedPaths(rowsOf("a", "b", "d"), pinned)).toEqual(["a"])
  })

  test("drops the selected rows that are gone", () => {
    const state: TreeState = {
      ...initialTreeState,
      cursor: "f:a",
      selected: new Set(["f:a", "f:b", "f:c"]),
    }
    expect(pinSelection(rowsOf("a", "c"), state).selected).toEqual(new Set(["f:a", "f:c"]))
  })

  test("leaves the cursor's row alone selected when every selected row is gone", () => {
    const state: TreeState = { ...initialTreeState, cursor: "f:a", selected: new Set(["f:b"]) }
    expect(pinSelection(rowsOf("a", "c"), state).selected).toBeNull()
  })

  test("returns the same state when nothing changes", () => {
    const single: TreeState = { ...initialTreeState, cursor: "f:b" }
    expect(pinSelection(rowsOf("a", "b"), single)).toBe(single)
    const several: TreeState = { ...single, selected: new Set(["f:a", "f:b"]) }
    expect(pinSelection(rowsOf("a", "b"), several)).toBe(several)
  })
})

describe("extendSelection", () => {
  const rows = rowsOf("a", "b", "c", "d")

  test("selects the rows from the cursor to the row, without an anchor", () => {
    const state = extendSelection(rows, { ...initialTreeState, cursor: "f:b" }, 3)
    expect(toKeys(rows, findSelectedIndexes(rows, state))).toEqual(["f:b", "f:c", "f:d"])
    expect([state.cursor, state.anchor]).toEqual(["f:d", "f:b"])
  })

  test("selects the rows from the anchor to the row, in either direction", () => {
    const state = { ...initialTreeState, cursor: "f:d", anchor: "f:c" }
    expect(toKeys(rows, findSelectedIndexes(rows, extendSelection(rows, state, 0)))).toEqual([
      "f:a",
      "f:b",
      "f:c",
    ])
  })

  test("keeps individual file paths when the range skips their directory row", () => {
    const rows = rowsOf("dir/a", "dir/b", "c")
    const state = extendSelection(rows, { ...initialTreeState, cursor: "f:dir/a" }, 3)
    expect(toSelectedPaths(rows, state)).toEqual(["dir/a", "dir/b", "c"])
  })

  test("starts from the cursor when the anchor is gone", () => {
    const state = { ...initialTreeState, cursor: "f:c", anchor: "f:gone" }
    expect(toKeys(rows, findSelectedIndexes(rows, extendSelection(rows, state, 3)))).toEqual([
      "f:c",
      "f:d",
    ])
  })
})

describe("toggleRow", () => {
  const rows = rowsOf("a", "b", "c")

  test("adds a row to the selection and moves the cursor and the anchor to it", () => {
    const state = toggleRow(rows, { ...initialTreeState, cursor: "f:a" }, 2)
    expect(toKeys(rows, findSelectedIndexes(rows, state))).toEqual(["f:a", "f:c"])
    expect([state.cursor, state.anchor]).toEqual(["f:c", "f:c"])
  })

  test("removes a selected row, keeping the cursor on it", () => {
    const state = toggleRow(
      rows,
      { ...initialTreeState, cursor: "f:a", selected: new Set(["f:a", "f:b"]) },
      1,
    )
    expect(toKeys(rows, findSelectedIndexes(rows, state))).toEqual(["f:a"])
    expect(state.cursor).toBe("f:b")
  })

  describe("in directories", () => {
    const rows = rowsOf("dir/sub/a", "dir/sub/b", "dir/c", "d")

    test("removes a row with the directories that hold it, keeping their other rows", () => {
      const state = toggleRow(rows, selectAllRows(rows, initialTreeState), 2)
      expect(toSelectedPaths(rows, state)).toEqual(["dir/sub/b", "dir/c", "d"])
    })

    test("removes a row in the cursor's selected directory, keeping the directory's other rows", () => {
      const state = toggleRow(rows, { ...initialTreeState, cursor: "d:dir" }, 2)
      expect(toSelectedPaths(rows, state)).toEqual(["dir/sub/b", "dir/c"])
    })

    test("removes a directory with its rows", () => {
      const state = toggleRow(rows, selectAllRows(rows, initialTreeState), 1)
      expect(toSelectedPaths(rows, state)).toEqual(["dir/c", "d"])
    })

    test("leaves out a directory whose files are all selected one by one", () => {
      const state = toggleRow(
        rows,
        {
          ...initialTreeState,
          cursor: "f:dir/sub/a",
          selected: new Set(["f:dir/sub/a", "f:dir/c"]),
        },
        3,
      )
      expect(toSelectedPaths(rows, state)).toEqual(["dir/sub/a", "dir/sub/b", "dir/c"])
    })
  })

  test("keeps the last selected row selected", () => {
    const state = toggleRow(rows, { ...initialTreeState, cursor: "f:b" }, 1)
    expect(toKeys(rows, findSelectedIndexes(rows, state))).toEqual(["f:b"])
  })
})

describe("selectAllRows", () => {
  test("selects every row and pins the cursor to the first file without one", () => {
    const rows = rowsOf("dir/a", "b")
    const state = selectAllRows(rows, initialTreeState)
    expect(findSelectedIndexes(rows, state)).toEqual([0, 1, 2])
    expect(state.cursor).toBe("f:dir/a")
    expect(pinSelection(rows, state)).toBe(state)
  })

  test("returns the same state in an empty list", () => {
    expect(selectAllRows([], initialTreeState)).toBe(initialTreeState)
  })
})

describe("toSelectedPaths", () => {
  const rows = rowsOf("dir/sub/a", "dir/sub/b", "dir/c", "d")

  test("names the cursor's row without selected rows", () => {
    expect(toSelectedPaths(rows, { ...initialTreeState, cursor: "f:d" })).toEqual(["d"])
  })

  test("leaves out the rows that a selected directory covers", () => {
    const selected = new Set(["f:dir/sub/a", "d:dir/sub", "f:dir/c", "f:d"])
    expect(toSelectedPaths(rows, { ...initialTreeState, cursor: "f:d", selected })).toEqual([
      "dir/sub/",
      "dir/c",
      "d",
    ])
  })

  test("names the top-level rows when every row is selected", () => {
    expect(toSelectedPaths(rows, selectAllRows(rows, initialTreeState))).toEqual(["dir/", "d"])
  })

  test("names nothing in an empty list", () => {
    expect(toSelectedPaths([], initialTreeState)).toEqual([])
  })
})

describe("moveInTree", () => {
  const tree = buildChangeTree([modified("dir/a.txt"), modified("dir/b.txt"), modified("c.txt")])

  /** Applies `moves` from the cursor on `key` and returns the cursor's key and the collapsed keys. */
  function move(key: string | null, moves: TreeMove[], collapsed: string[] = []) {
    let state: TreeState = { ...initialTreeState, cursor: key, collapsed: new Set(collapsed) }
    for (const step of moves) state = moveInTree(toVisibleRows(tree, state.collapsed), state, step)
    return { selected: state.cursor, collapsed: [...state.collapsed] }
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

  describe("with extend", () => {
    const rows = toVisibleRows(tree, new Set())

    test("selects the rows from the anchor to the row it reaches", () => {
      let state: TreeState = { ...initialTreeState, cursor: "f:dir/b.txt" }
      state = moveInTree(rows, state, "down", { extend: true })
      expect(toKeys(rows, findSelectedIndexes(rows, state))).toEqual(["f:dir/b.txt", "f:c.txt"])
      state = moveInTree(rows, state, "first", { extend: true })
      expect(toKeys(rows, findSelectedIndexes(rows, state))).toEqual([
        "d:dir",
        "f:dir/a.txt",
        "f:dir/b.txt",
      ])
    })

    test("selects the row alone on collapse", () => {
      const state = moveInTree(
        rows,
        {
          ...initialTreeState,
          cursor: "f:dir/b.txt",
          selected: new Set(["f:dir/b.txt", "f:c.txt"]),
        },
        "collapse",
        { extend: true },
      )
      expect(state).toMatchObject({ cursor: "d:dir", selected: null })
    })
  })
})
