// Exchanges commits with a remote by `git fetch`, `git pull`, and `git push`, as in a terminal.

import { type SyncRequest, toSyncArgs } from "../contracts/sync"

import { createByteSink } from "./byte-sink"
import { findRepositoryRoot, GitError, maxStderrBytes, streamGit, toShownOutput } from "./git"
import { readRemotes } from "./remotes"

/**
 * Runs the git command of `request` in the repository that contains `cwd`, with only the arguments of the options that the user chose, so that the repository's configuration and hooks decide the rest, as in a terminal.
 *
 * It fails with git's output, both standard output and standard error, since `git pull` reports a conflict on its standard output.
 * It fails without running git push when a push would set the upstream on a remote that the repository does not offer, since git would take the name for a path or a URL that the dialog never offered.
 */
export async function runSyncCommand(cwd: string, request: SyncRequest, signal?: AbortSignal) {
  const root = await findRepositoryRoot(cwd, signal)
  if (root === null) return { outcome: "not_git_repo" as const }
  const stdout = createByteSink(maxStderrBytes)
  try {
    if (
      request.command === "push" &&
      request.upstreamRemote !== null &&
      !(await readRemotes(root, signal)).includes(request.upstreamRemote)
    ) {
      return {
        outcome: "failed" as const,
        message: `'${request.upstreamRemote}' is not a remote of this repository.`,
      }
    }
    await streamGit(
      root,
      toSyncArgs(request),
      chunk => {
        stdout.write(chunk)
        return true
      },
      { signal },
    )
  } catch (error) {
    if (error instanceof GitError) {
      const output = toShownOutput(`${stdout.toBuffer().toString()}\n${error.stderr}`)
      return {
        outcome: "failed" as const,
        message: output || `git ${request.command} failed with exit code ${error.exitCode}.`,
      }
    }
    throw error
  }
  return { outcome: "done" as const }
}
