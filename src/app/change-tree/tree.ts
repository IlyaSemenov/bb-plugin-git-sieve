// The tree of changed files that a change list shows, and its keyboard navigation.

import type { Change } from "../../contracts/changes"

/** A directory row: `path` is its path from the repository root, and `name` the part the row shows, which spans a chain of single-directory parents. */
interface DirectoryNode {
  kind: "directory"
  key: string
  path: string
  name: string
  children: TreeNode[]
}

/** A changed file row: `name` is the last segment of its path. */
interface FileNode {
  kind: "file"
  key: string
  name: string
  change: Change
}

/** A row of the change tree. */
export type TreeNode = DirectoryNode | FileNode

/** A visible row with its depth, the index of its parent row, -1 at the top level, and its 1-based position among its siblings. */
export interface TreeRow {
  node: TreeNode
  depth: number
  parentIndex: number
  position: number
  siblingCount: number
}

/** What a change list remembers: the key of the selected row and the keys of collapsed directories. */
export interface TreeState {
  selection: string | null
  collapsed: ReadonlySet<string>
}

/** A keyboard move in the tree. */
export type TreeMove = "up" | "down" | "first" | "last" | "collapse" | "expand"

/** The initial state of a change list: every directory expanded, the first file to be selected. */
export const initialTreeState: TreeState = { selection: null, collapsed: new Set() }

interface DirectoryDraft {
  directories: Map<string, DirectoryDraft>
  files: { name: string; change: Change }[]
}

/** Compares names by UTF-16 code units, so the order does not depend on the locale. */
function compareNames(left: string, right: string) {
  return left < right ? -1 : left > right ? 1 : 0
}

/** The segments of a change's path; git lists an untracked directory, such as a nested repository, with a trailing slash, which stays on its last segment. */
function splitPath(path: string) {
  const isDirectory = path.endsWith("/")
  const segments = (isDirectory ? path.slice(0, -1) : path).split("/")
  if (isDirectory) segments[segments.length - 1] += "/"
  return segments
}

function toNodes(draft: DirectoryDraft, prefix: string): TreeNode[] {
  const directories = [...draft.directories]
    .sort(([left], [right]) => compareNames(left, right))
    .map(([name, child]): DirectoryNode => {
      let path = `${prefix}${name}`
      let label = name
      let current = child
      // Merges a chain of directories that hold one directory each into one row, as file explorers do.
      while (current.files.length === 0 && current.directories.size === 1) {
        const [[childName, grandchild]] = current.directories
        path += `/${childName}`
        label += `/${childName}`
        current = grandchild
      }
      return {
        kind: "directory",
        key: `d:${path}`,
        path,
        name: label,
        children: toNodes(current, `${path}/`),
      }
    })
  const files = [...draft.files]
    .sort((left, right) => compareNames(left.name, right.name))
    .map(({ name, change }): FileNode => ({ kind: "file", key: `f:${change.path}`, name, change }))
  return [...directories, ...files]
}

/** A segment of a row's path in the order of the tree. */
interface OrderSegment {
  name: string
  isDirectory: boolean
}

/** The segments of the path of the row `key`, whose order {@link compareTreeOrder} compares. */
function toOrderSegments(key: string): OrderSegment[] {
  const path = key.slice(2)
  if (key.startsWith("d:")) return path.split("/").map(name => ({ name, isDirectory: true }))
  const segments = splitPath(path)
  return segments.map((name, index) => ({ name, isDirectory: index < segments.length - 1 }))
}

/**
 * Compares the rows `leftKey` and `rightKey` by where {@link buildChangeTree} places them, including rows that are not in the same tree.
 *
 * A directory comes before its contents, and at each level directories come before files, each by name.
 */
function compareTreeOrder(leftKey: string, rightKey: string) {
  const left = toOrderSegments(leftKey)
  const right = toOrderSegments(rightKey)
  for (let index = 0; index < Math.min(left.length, right.length); index++) {
    const leftSegment = left[index]!
    const rightSegment = right[index]!
    if (leftSegment.isDirectory !== rightSegment.isDirectory)
      return leftSegment.isDirectory ? -1 : 1
    const order = compareNames(leftSegment.name, rightSegment.name)
    if (order !== 0) return order
  }
  return left.length - right.length
}

/** Builds the tree of `changes`: directories first, then files, each by name. */
export function buildChangeTree(changes: readonly Change[]): TreeNode[] {
  const root: DirectoryDraft = { directories: new Map(), files: [] }
  for (const change of changes) {
    const segments = splitPath(change.path)
    let draft = root
    for (const segment of segments.slice(0, -1)) {
      let child = draft.directories.get(segment)
      if (child === undefined) {
        child = { directories: new Map(), files: [] }
        draft.directories.set(segment, child)
      }
      draft = child
    }
    draft.files.push({ name: segments.at(-1)!, change })
  }
  return toNodes(root, "")
}

/** Lists the rows of `tree` that are visible when the directories in `collapsed` hide their contents. */
export function toVisibleRows(tree: readonly TreeNode[], collapsed: ReadonlySet<string>) {
  const rows: TreeRow[] = []
  const visit = (nodes: readonly TreeNode[], depth: number, parentIndex: number) => {
    for (const [offset, node] of nodes.entries()) {
      const index = rows.length
      rows.push({ node, depth, parentIndex, position: offset + 1, siblingCount: nodes.length })
      if (node.kind === "directory" && !collapsed.has(node.key)) {
        visit(node.children, depth + 1, index)
      }
    }
  }
  visit(tree, 0, -1)
  return rows
}

/**
 * Finds the index of the selected row, or -1 when there are no rows.
 *
 * Without a selection it is the first file.
 * When the selected row is gone, such as a file that got staged, it is the first file that the tree places after it, or the last file when none is; the index of the row would skip one when its parent directory is gone too.
 * It passes over directories, so that a review goes on file by file; only when collapsed directories hide every file does it fall to the next directory, or the last one when none follows.
 */
export function findSelectedIndex(rows: readonly TreeRow[], selection: string | null) {
  if (rows.length === 0) return -1
  const isFile = ({ node }: TreeRow) => node.kind === "file"
  if (selection === null) return Math.max(0, rows.findIndex(isFile))
  const index = rows.findIndex(({ node }) => node.key === selection)
  if (index !== -1) return index
  const isAfter = ({ node }: TreeRow) => compareTreeOrder(node.key, selection) > 0
  const nextFile = rows.findIndex(row => isFile(row) && isAfter(row))
  if (nextFile !== -1) return nextFile
  for (let last = rows.length - 1; last >= 0; last--) if (isFile(rows[last]!)) return last
  const next = rows.findIndex(isAfter)
  return next === -1 ? rows.length - 1 : next
}

/**
 * Pins the selection to the row that {@link findSelectedIndex} shows, so that the next change of the rows keeps it rather than a row that the tree places after a gone one.
 *
 * It returns `state` itself when the selection already names that row, or there are no rows.
 */
export function pinSelection(rows: readonly TreeRow[], state: TreeState): TreeState {
  const index = findSelectedIndex(rows, state.selection)
  if (index === -1) return state
  return state.selection === rows[index]!.node.key ? state : selectRow(rows, state, index)
}

/** Selects the row at `index`. */
export function selectRow(rows: readonly TreeRow[], state: TreeState, index: number): TreeState {
  return { ...state, selection: rows[index]!.node.key }
}

/** Collapses the directory `key` when it is expanded, and expands it otherwise. */
export function toggleDirectory(state: TreeState, key: string): TreeState {
  const collapsed = new Set(state.collapsed)
  if (!collapsed.delete(key)) collapsed.add(key)
  return { ...state, collapsed }
}

/**
 * Applies a keyboard move to the state of a change list whose visible rows are `rows`.
 *
 * `expand` opens a collapsed directory or steps into an expanded one; `collapse` closes an expanded directory or steps out to the parent.
 */
export function moveInTree(rows: readonly TreeRow[], state: TreeState, move: TreeMove): TreeState {
  const index = findSelectedIndex(rows, state.selection)
  if (index === -1) return state
  const { node, parentIndex } = rows[index]!
  switch (move) {
    case "up":
      return selectRow(rows, state, Math.max(0, index - 1))
    case "down":
      return selectRow(rows, state, Math.min(rows.length - 1, index + 1))
    case "first":
      return selectRow(rows, state, 0)
    case "last":
      return selectRow(rows, state, rows.length - 1)
    case "expand":
      if (node.kind !== "directory") return selectRow(rows, state, index)
      if (state.collapsed.has(node.key))
        return selectRow(rows, toggleDirectory(state, node.key), index)
      // An expanded directory always has children: the tree holds no empty directories.
      return selectRow(rows, state, index + 1)
    case "collapse":
      if (node.kind === "directory" && !state.collapsed.has(node.key)) {
        return selectRow(rows, toggleDirectory(state, node.key), index)
      }
      return selectRow(rows, state, parentIndex === -1 ? index : parentIndex)
  }
}

/** The path that a request names to select `node`, such as for its diff or to stage it: a file's path, or a directory's with a trailing slash, which selects every change in it. */
export function toSelectedPath(node: TreeNode) {
  return node.kind === "directory" ? `${node.path}/` : node.change.path
}
