// Which changes of a status a request's selected paths name.

import type { Side } from "../../contracts/changes"

import type { ParsedStatus } from "./status"

/** A node of the tree of selected directories, with its children by directory name. */
interface DirectoryIndex {
  isSelected: boolean
  children: Map<string, DirectoryIndex>
}

function createDirectoryIndex(): DirectoryIndex {
  return { isSelected: false, children: new Map() }
}

/**
 * Builds a test of whether a path is selected: a selected path that ends with a slash selects every path that starts with it, including itself, and any other selected path selects only itself.
 *
 * It indexes the selected paths once for all the tests of a request, rather than compare each path with every selected one.
 */
function createSelectionTest(paths: readonly string[]) {
  const files = new Set<string>()
  const root = createDirectoryIndex()
  for (const selected of paths) {
    // A file and a directory can share a path, such as a deleted file replaced with a directory, so only the slash tells which one is selected.
    if (!selected.endsWith("/")) {
      files.add(selected)
      continue
    }
    let directory = root
    for (const name of selected.slice(0, -1).split("/")) {
      let child = directory.children.get(name)
      if (child === undefined) {
        child = createDirectoryIndex()
        directory.children.set(name, child)
      }
      directory = child
    }
    directory.isSelected = true
  }
  if (root.children.size === 0) return (path: string) => files.has(path)
  return (path: string) => {
    if (files.has(path)) return true
    let directory = root
    let start = 0
    // Each name up to a slash, including the last one of an untracked directory, which git lists with a trailing slash.
    for (let end = path.indexOf("/"); end !== -1; end = path.indexOf("/", end + 1)) {
      const child = directory.children.get(path.slice(start, end))
      if (child === undefined) return false
      if (child.isSelected) return true
      directory = child
      start = end + 1
    }
    return false
  }
}

/**
 * Selects the changes on `side` at `paths`: each change whose path is a selected file or lies in a selected directory, which ends with a slash, or every change on `side` for `"all"`.
 *
 * The selection is `incomplete` when a change that the status skipped may lie in it.
 */
export function selectChanges(
  status: Pick<ParsedStatus, Side | "skipped">,
  side: Side,
  paths: readonly string[] | "all",
) {
  const isRequested = paths === "all" ? () => true : createSelectionTest(paths)
  return {
    changes: status[side].filter(({ path }) => isRequested(path)),
    // A selected path is UTF-8 and its directories end at a `/`, so a skipped path in it keeps the selected prefix after its lossy decoding; a match can only overstate.
    incomplete: status.skipped[side].some(isRequested),
  }
}
