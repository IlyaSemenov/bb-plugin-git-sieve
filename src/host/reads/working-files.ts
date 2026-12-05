// Which changed paths have a file in the working tree that bb's preview can open.

import { realpath, stat } from "node:fs/promises"
import { join, sep } from "node:path"

import { toWorkspacePath } from "../../contracts/changes"

/** The most file checks in flight at once, so that a large status does not flood a slow or network file system. */
const maxConcurrentChecks = 16

/** Whether the real path `path` lies in the real directory `directory` or is it. */
function isInside(path: string, directory: string) {
  return (
    path === directory || path.startsWith(directory.endsWith(sep) ? directory : directory + sep)
  )
}

/**
 * Finds the `paths` of the repository at `root` that do not name a regular file of the workspace at `workspacePrefix`, which bb's preview opens.
 *
 * Like the preview, it requires the path itself to start with the workspace's and the file it names, through any symbolic links, to lie in the workspace, so it finds a deleted path, a directory such as a submodule or a nested repository, a broken link, a special file, a path outside the workspace, and a link out of it.
 * It does not check that the file is readable.
 * It looks at the working tree rather than trusting the status, which lists a deletion from the index whether or not an ignored file stays on disk.
 * It stops scheduling checks once `signal` aborts, and rejects with its reason.
 */
export async function findUnopenableFiles(
  root: string,
  workspacePrefix: string,
  paths: Iterable<string>,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted()
  const unopenable = new Set<string>()
  const queue: string[] = []
  for (const path of new Set(paths)) {
    if (toWorkspacePath(path, workspacePrefix) === null) unopenable.add(path)
    else queue.push(path)
  }
  if (queue.length === 0) return unopenable
  const realWorkspace = await realpath(join(root, workspacePrefix))
  const isOpenable = async (path: string) => {
    try {
      const resolved = await realpath(join(root, path))
      return isInside(resolved, realWorkspace) && (await stat(resolved)).isFile()
    } catch {
      return false
    }
  }
  const checkQueued = async () => {
    for (let path = queue.pop(); path !== undefined; path = queue.pop()) {
      signal?.throwIfAborted()
      if (!(await isOpenable(path))) unopenable.add(path)
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(maxConcurrentChecks, queue.length) }, checkQueued),
  )
  // A check in flight when the signal aborts still completes.
  signal?.throwIfAborted()
  return unopenable
}

/** Marks the items at `unopenable` paths with `cannotOpen`. */
export function markUnopenableFiles<T extends { path: string }>(
  items: readonly T[],
  unopenable: ReadonlySet<string>,
) {
  return items.map(item =>
    unopenable.has(item.path) ? { ...item, cannotOpen: true as const } : item,
  )
}
