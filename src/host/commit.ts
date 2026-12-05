// Commits the index, as `git commit` in a terminal does, and reads the last commit for an amend.

import { stripVTControlCharacters } from "node:util"

import { findRepositoryRoot, GitError, runGit } from "./git"

/** Reads the hash of the commit that HEAD names in the repository at `root`, or null before the first commit. */
async function readHead(root: string, signal?: AbortSignal) {
  // Exits with 1 and prints nothing when HEAD names no commit yet.
  const head = await runGit(root, ["rev-parse", "--verify", "--quiet", "HEAD^{commit}"], {
    signal,
    okExitCodes: [0, 1],
  })
  return head.trim() || null
}

/** Reads the hash and message of the last commit of the repository that contains `cwd`, which is null before its first commit. */
export async function readLastCommit(cwd: string, signal?: AbortSignal) {
  const root = await findRepositoryRoot(cwd, signal)
  if (root === null) return { outcome: "not_git_repo" as const }
  const sha = await readHead(root, signal)
  if (sha === null) return { outcome: "available" as const, commit: null }
  const message = await runGit(root, ["log", "-1", "--format=%B", sha], { signal })
  // git ends the message with a blank line.
  return { outcome: "available" as const, commit: { sha, message: message.replace(/\n+$/, "") } }
}

/** Whether the index of the repository at `root` differs from HEAD, or holds any file before the first commit. */
async function hasStagedChanges(root: string, signal?: AbortSignal) {
  try {
    await runGit(root, ["diff", "--cached", "--quiet"], { signal })
    return false
  } catch (error) {
    // `--quiet` exits with 1 on a difference.
    if (error instanceof GitError && error.exitCode === 1) return true
    throw error
  }
}

/** A commit that git refused, with `message` for the user. */
function toFailure(message: string) {
  return { outcome: "failed" as const, message }
}

/**
 * Commits the index of the repository that contains `cwd` with `message`, or replaces the last commit with it when `amendOf` names that commit.
 *
 * An amend fails when HEAD has moved from `amendOf` before it starts, so that a draft that stayed open does not replace a commit that the user did not choose, such as one an agent made meanwhile.
 * It runs the repository's hooks as `git commit` in a terminal does, and fails with git's output, which holds a hook's output too, when git refuses, such as with nothing staged or a hook that fails.
 */
export async function commitIndex(
  cwd: string,
  { message, amendOf }: { message: string; amendOf: string | null },
  signal?: AbortSignal,
) {
  const root = await findRepositoryRoot(cwd, signal)
  if (root === null) return { outcome: "not_git_repo" as const }
  if (amendOf !== null && (await readHead(root, signal)) !== amendOf) {
    return toFailure("The last commit changed since you chose to amend it. Turn on Amend again.")
  }
  // git reports an empty index on its standard output, which a failure does not carry.
  if (amendOf === null && !(await hasStagedChanges(root, signal))) {
    return toFailure("Nothing is staged to commit.")
  }
  try {
    // The message through standard input, which keeps it whole whatever its length and characters.
    await runGit(
      root,
      ["commit", "--quiet", ...(amendOf === null ? [] : ["--amend"]), "--file=-"],
      { signal, input: message },
    )
  } catch (error) {
    if (error instanceof GitError) {
      // Without the colors that hooks such as lefthook print even into a pipe, which the panel would show as text.
      const output = stripVTControlCharacters(error.stderr).trim()
      return toFailure(output || `git commit failed with exit code ${error.exitCode}.`)
    }
    throw error
  }
  return { outcome: "committed" as const }
}
