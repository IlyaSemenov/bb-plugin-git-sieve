// Exchanges commits with a remote by `git fetch`, `git pull`, and `git push`, as in a terminal.

import type { SyncCommand } from "../contracts/sync"

import { createByteSink } from "./byte-sink"
import { findRepositoryRoot, GitError, maxStderrBytes, streamGit, toShownOutput } from "./git"

/**
 * Runs `git <command>` with no arguments in the repository that contains `cwd`, so that the repository's configuration and hooks decide what it does, as in a terminal.
 *
 * It fails with git's output, both standard output and standard error, since `git pull` reports a conflict on its standard output.
 */
export async function runSyncCommand(cwd: string, command: SyncCommand, signal?: AbortSignal) {
  const root = await findRepositoryRoot(cwd, signal)
  if (root === null) return { outcome: "not_git_repo" as const }
  const stdout = createByteSink(maxStderrBytes)
  try {
    await streamGit(
      root,
      [command],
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
        message: output || `git ${command} failed with exit code ${error.exitCode}.`,
      }
    }
    throw error
  }
  return { outcome: "done" as const }
}
