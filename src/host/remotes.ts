// Reads the remotes of a repository, which the status lists and a push to an explicit remote must name, and where `git push` pushes the branch.

import { GitError, runGit } from "./git"

/**
 * Reads the names of the remotes of the repository at `root` that a sync request can name, in git's order.
 *
 * It leaves out a name that starts with a dash, which git would read as an option, and any name that holds U+FFFD once decoded, since a name that is not valid UTF-8 decodes to it and would then name another path.
 */
export async function readRemotes(root: string, signal?: AbortSignal) {
  return (await runGit(root, ["remote"], { signal }))
    .split("\n")
    .filter(name => name !== "" && !name.startsWith("-") && !name.includes("\uFFFD"))
}

/**
 * Reads the remote-tracking branch of where `git push` without arguments pushes the current branch of the repository at `root`, such as `origin/main`, as git's `@{push}` names it.
 *
 * It returns null where git names none, such as on a detached HEAD, for a branch whose push needs an upstream that it lacks, before the remote-tracking branch exists, or where git cannot resolve the push to a single branch.
 */
export async function readPushTarget(root: string, signal?: AbortSignal) {
  try {
    return (await runGit(root, ["rev-parse", "--abbrev-ref", "@{push}"], { signal })).trim() || null
  } catch (error) {
    if (error instanceof GitError) return null
    throw error
  }
}
