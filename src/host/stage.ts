// Stages and unstages the changes that a selection names, as single git commands, like `git add` and `git reset` in a terminal.

import type { Change, Side } from "../contracts/changes"

import { findRepositoryRoot, GitError, runGit } from "./git"
import { selectChanges } from "./reads/selection"
import { readStatus } from "./reads/status"

/** The paths passed to git for `change`, including both paths of a rename. */
function toIndexPaths(change: Change) {
  return change.kind === "renamed" && change.origPath !== undefined
    ? [change.origPath, change.path]
    : [change.path]
}

/** The NUL-terminated records of `-z` standard input. */
function toNulTerminated(records: readonly string[]) {
  return records.map(record => `${record}\0`).join("")
}

/** A move that leaves the index as it is, with `message` for the user. */
function toFailure(message: string) {
  return { outcome: "failed" as const, message }
}

/**
 * Moves the changes on `side` at `paths`, or all of them for `"all"`, of the repository that contains `cwd` to the other side: stages unstaged changes, or unstages staged ones.
 *
 * It selects the changes from the status that it reads first and moves their paths with one git command, which takes the index lock as the same command in a terminal does.
 * It fails without a change to the index when it cannot move every selected change, such as a nested repository or a change whose name is not UTF-8.
 */
export async function moveChanges(
  cwd: string,
  side: Side,
  paths: readonly string[] | "all",
  signal?: AbortSignal,
) {
  const root = await findRepositoryRoot(cwd, signal)
  if (root === null) return { outcome: "not_git_repo" as const }
  const status = await readStatus(root, { signal })
  const { changes, incomplete } = selectChanges(status, side, paths)
  if (incomplete) {
    return toFailure(
      "Git Sieve cannot safely update this selection because a filename cannot be decoded as UTF-8.",
    )
  }
  // git lists an untracked nested repository with a trailing slash; staging it would add a gitlink rather than its files.
  const nested = changes.find(({ path }) => path.endsWith("/"))
  if (nested !== undefined) {
    return toFailure(`${nested.path} is a nested repository, which Git Sieve cannot stage.`)
  }
  if (side === "unstaged") {
    // The index holds a submodule's commit only, so the work in its own working tree cannot be staged from here.
    const submodule = changes.find(({ path }) => status.uncommittedSubmodules.includes(path))
    if (submodule !== undefined) {
      return toFailure(
        `${submodule.path} is a submodule whose changes are not committed in it, which Git Sieve cannot stage.`,
      )
    }
  }
  const indexPaths = [...new Set(changes.flatMap(toIndexPaths))]
  // An empty selection names changes that moved since the frontend read them.
  if (indexPaths.length === 0) return { outcome: "moved" as const }
  try {
    if (side === "unstaged") {
      // Takes literal paths, unlike `git add`, whose pathspec of a deleted file would also stage the files of a directory that replaced it; it refuses a file whose path the index holds as a directory, and writes nothing then.
      await runGit(root, ["update-index", "--add", "--remove", "-z", "--stdin"], {
        signal,
        input: toNulTerminated(indexPaths),
      })
    } else {
      // Unlike `git restore --staged`, it works in a repository without commits; through standard input, since a selected directory can name more paths than a command line holds.
      await runGit(root, ["reset", "--quiet", "--pathspec-from-file=-", "--pathspec-file-nul"], {
        signal,
        input: indexPaths.map(path => `:(top,literal)${path}`).join("\0"),
      })
    }
  } catch (error) {
    // Such as an index that another git command holds locked; the first line names the cause, and git's hints after it can mislead, such as "missing --add option?".
    if (error instanceof GitError) {
      return toFailure(error.stderr.trim().split("\n")[0] || error.message)
    }
    throw error
  }
  return { outcome: "moved" as const }
}
