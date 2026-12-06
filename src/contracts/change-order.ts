// The order of changes in a change list's tree, which their diffs follow too.

/** A segment of a path, and whether it sorts as a directory. */
export interface PathSegment {
  name: string
  isDirectory: boolean
}

/**
 * The segments of a change's path, each a directory but the last.
 *
 * git lists an untracked directory, such as a nested repository, with a trailing slash, which stays on its last segment: a row of its own rather than a directory that holds others.
 */
export function splitChangePath(path: string): PathSegment[] {
  const hasTrailingSlash = path.endsWith("/")
  const names = (hasTrailingSlash ? path.slice(0, -1) : path).split("/")
  if (hasTrailingSlash) names[names.length - 1] += "/"
  return names.map((name, index) => ({ name, isDirectory: index < names.length - 1 }))
}

/** Compares names by UTF-16 code units, so the order does not depend on the locale. */
function compareNames(left: string, right: string) {
  return left < right ? -1 : left > right ? 1 : 0
}

/**
 * Compares two paths split into segments by their order in a tree.
 *
 * A directory comes before its contents, and at each level directories come before files, each by name.
 */
export function compareSegments(left: readonly PathSegment[], right: readonly PathSegment[]) {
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

/**
 * Sorts `changes` by their order in a change list's tree, each with the segments of its path.
 *
 * It splits each path once rather than on every comparison.
 */
export function sortByTreeOrder<T extends { path: string }>(changes: readonly T[]) {
  return changes
    .map(change => ({ change, segments: splitChangePath(change.path) }))
    .sort((left, right) => compareSegments(left.segments, right.segments))
}
