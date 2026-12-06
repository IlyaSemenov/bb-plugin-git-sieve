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

/**
 * What a change list remembers: its cursor, its selection, and the keys of collapsed directories.
 *
 * The cursor is the row that the arrow keys and a Shift range move from; a ⌘click can take it out of the selection.
 */
export interface TreeState {
  /** The key of the cursor's row, or null before the first selection, when it is the first file. */
  cursor: string | null
  /** The keys of the selected rows, or null when the cursor's row alone is selected. */
  selected: ReadonlySet<string> | null
  /** The key of the row that a Shift range starts from, or null when it starts from the cursor. */
  anchor: string | null
  collapsed: ReadonlySet<string>
}

/** A keyboard move in the tree. */
export type TreeMove = "up" | "down" | "first" | "last" | "collapse" | "expand"

/** The initial state of a change list: every directory expanded, the first file to be selected. */
export const initialTreeState: TreeState = {
  cursor: null,
  selected: null,
  anchor: null,
  collapsed: new Set(),
}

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
 * Finds the index of the cursor's row, or -1 when there are no rows.
 *
 * Without a cursor it is the first file.
 * When the cursor's row is gone, such as a file that got staged, it is the first file that the tree places after it, or the last file when none is; the index of the row would skip one when its parent directory is gone too.
 * It passes over directories, so that a review goes on file by file; only when collapsed directories hide every file does it fall to the next directory, or the last one when none follows.
 */
export function findCursorIndex(rows: readonly TreeRow[], cursor: string | null) {
  if (rows.length === 0) return -1
  const isFile = ({ node }: TreeRow) => node.kind === "file"
  if (cursor === null) return Math.max(0, rows.findIndex(isFile))
  const index = rows.findIndex(({ node }) => node.key === cursor)
  if (index !== -1) return index
  const isAfter = ({ node }: TreeRow) => compareTreeOrder(node.key, cursor) > 0
  const nextFile = rows.findIndex(row => isFile(row) && isAfter(row))
  if (nextFile !== -1) return nextFile
  for (let last = rows.length - 1; last >= 0; last--) if (isFile(rows[last]!)) return last
  const next = rows.findIndex(isAfter)
  return next === -1 ? rows.length - 1 : next
}

/** Finds the indexes of the rows whose keys are in `keys` and of the rows in their directories, which a request for a directory includes. */
function findIndexesWithin(rows: readonly TreeRow[], keys: ReadonlySet<string>) {
  const isSelected: boolean[] = []
  const indexes: number[] = []
  for (const [index, { node, parentIndex }] of rows.entries()) {
    // A parent row comes before its children, so its own flag is set by then.
    isSelected[index] = keys.has(node.key) || (parentIndex !== -1 && isSelected[parentIndex]!)
    if (isSelected[index]) indexes.push(index)
  }
  return indexes
}

/**
 * Finds the indexes of the selected rows, in the order of the rows, or none when there are no rows.
 *
 * Among several selected rows, a selected directory selects the rows in it too, including those that appear after the selection, since a request for the directory includes them.
 * The cursor's row alone shows as one row, so that a directory that the arrow keys reach does not highlight its contents.
 * When no selected row is among `rows`, the cursor's row stands for the selection, so that a list with rows always has one.
 */
export function findSelectedIndexes(rows: readonly TreeRow[], state: TreeState) {
  const cursorIndex = findCursorIndex(rows, state.cursor)
  if (cursorIndex === -1) return []
  if (state.selected !== null) {
    const indexes = findIndexesWithin(rows, state.selected)
    if (indexes.length > 0) return indexes
  }
  return [cursorIndex]
}

/** Finds the indexes of the rows in the directory at `index`, which follow it deeper than it. */
function findDescendantIndexes(rows: readonly TreeRow[], index: number) {
  const indexes: number[] = []
  const { depth } = rows[index]!
  for (let next = index + 1; next < rows.length && rows[next]!.depth > depth; next++) {
    indexes.push(next)
  }
  return indexes
}

/** Finds the indexes of the directories that hold the row at `index`. */
function findAncestorIndexes(rows: readonly TreeRow[], index: number) {
  const indexes: number[] = []
  for (let parent = rows[index]!.parentIndex; parent !== -1; parent = rows[parent]!.parentIndex) {
    indexes.push(parent)
  }
  return indexes
}

/** The keys of the rows at `indexes`. */
function toRowKeys(rows: readonly TreeRow[], indexes: Iterable<number>): ReadonlySet<string> {
  return new Set([...indexes].map(index => rows[index]!.node.key))
}

/**
 * Pins the cursor to the row that {@link findCursorIndex} shows, so that the next change of the rows keeps it rather than a row that the tree places after a gone one, and drops the selected rows that are gone.
 *
 * The cursor moves to the row that takes its place without selecting it, while other selected rows remain; when none remains, such as after a move of the selected rows, that row is selected alone.
 * It returns `state` itself when nothing changes, or there are no rows.
 */
export function pinSelection(rows: readonly TreeRow[], state: TreeState): TreeState {
  const index = findCursorIndex(rows, state.cursor)
  if (index === -1) return state
  const cursor = rows[index]!.node.key
  if (state.selected === null) {
    return state.cursor === cursor ? state : selectRow(rows, state, index)
  }
  const keys = new Set(rows.map(({ node }) => node.key))
  const selected = new Set([...state.selected].filter(key => keys.has(key)))
  if (selected.size === 0) return selectRow(rows, state, index)
  if (state.cursor === cursor && selected.size === state.selected.size) return state
  return { ...state, cursor, selected }
}

/** Moves the cursor to the row at `index` and selects that row alone. */
export function selectRow(rows: readonly TreeRow[], state: TreeState, index: number): TreeState {
  return { ...state, cursor: rows[index]!.node.key, selected: null, anchor: null }
}

/** Moves the cursor to the row at `index` and selects the rows from the anchor to it, as Shift does, with the rows of the directories among them. */
export function extendSelection(
  rows: readonly TreeRow[],
  state: TreeState,
  index: number,
): TreeState {
  const cursorIndex = findCursorIndex(rows, state.cursor)
  if (cursorIndex === -1) return state
  const anchorIndex = rows.findIndex(({ node }) => node.key === state.anchor)
  // An anchor that is gone, or was never set, gives way to the cursor.
  const from = anchorIndex === -1 ? cursorIndex : anchorIndex
  const range = rows.slice(Math.min(from, index), Math.max(from, index) + 1)
  const selected = findIndexesWithin(rows, new Set(range.map(({ node }) => node.key)))
  return {
    ...state,
    cursor: rows[index]!.node.key,
    anchor: rows[from]!.node.key,
    selected: toRowKeys(rows, selected),
  }
}

/**
 * Moves the cursor to the row at `index` and adds that row to the selection, or removes it, as ⌘ does; the last selected row stays selected.
 *
 * It selects the rows of each selected directory first, so that a row in a selected directory counts as selected.
 * A removed row takes its directories out of the selection, and their other rows stay selected.
 */
export function toggleRow(rows: readonly TreeRow[], state: TreeState, index: number): TreeState {
  const key = rows[index]!.node.key
  const selected = new Set(
    findIndexesWithin(rows, toRowKeys(rows, findSelectedIndexes(rows, state))),
  )
  const own = [index, ...findDescendantIndexes(rows, index)]
  if (selected.has(index)) {
    for (const removed of [...own, ...findAncestorIndexes(rows, index)]) selected.delete(removed)
  } else {
    for (const added of own) selected.add(added)
  }
  if (selected.size === 0) return selectRow(rows, state, index)
  return { ...state, cursor: key, anchor: key, selected: toRowKeys(rows, selected) }
}

/** Selects every row, keeping the cursor where it is. */
export function selectAllRows(rows: readonly TreeRow[], state: TreeState): TreeState {
  const cursorIndex = findCursorIndex(rows, state.cursor)
  if (cursorIndex === -1) return state
  // Pins the cursor, so that the state names the row that the arrow keys move from.
  return {
    ...state,
    cursor: rows[cursorIndex]!.node.key,
    selected: new Set(rows.map(({ node }) => node.key)),
  }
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
 * `up`, `down`, `first`, and `last` select the row they reach alone, or with `extend`, as Shift does, the rows from the anchor to it.
 * `expand` opens a collapsed directory or steps into an expanded one; `collapse` closes an expanded directory or steps out to the parent; both select the row they leave the cursor on alone.
 */
export function moveInTree(
  rows: readonly TreeRow[],
  state: TreeState,
  move: TreeMove,
  { extend = false }: { extend?: boolean } = {},
): TreeState {
  const index = findCursorIndex(rows, state.cursor)
  if (index === -1) return state
  const { node, parentIndex } = rows[index]!
  const reach = (target: number) =>
    extend ? extendSelection(rows, state, target) : selectRow(rows, state, target)
  switch (move) {
    case "up":
      return reach(Math.max(0, index - 1))
    case "down":
      return reach(Math.min(rows.length - 1, index + 1))
    case "first":
      return reach(0)
    case "last":
      return reach(rows.length - 1)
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

/** The paths that a request names to select the selected rows, in their order: the {@link toSelectedPath} of each, except a row in a selected directory, whose path covers it. */
export function toSelectedPaths(rows: readonly TreeRow[], state: TreeState) {
  const indexes = findSelectedIndexes(rows, state)
  const selected = new Set(indexes)
  const isCovered = (index: number) => {
    for (let parent = rows[index]!.parentIndex; parent !== -1; parent = rows[parent]!.parentIndex) {
      if (selected.has(parent)) return true
    }
    return false
  }
  return indexes.filter(index => !isCovered(index)).map(index => toSelectedPath(rows[index]!.node))
}
