// Serves the host contract: reads the status and diffs of the repository that contains a directory.

import { sortByTreeOrder } from "../../contracts/change-order"
import type { Change, Side, WorkingTreeChanges } from "../../contracts/changes"
import { findRepositoryRoot, runGit } from "../git"
import { readPushTarget, readRemotes } from "../remotes"

import { readDiffs } from "./diff"
import { readFileTexts } from "./file-texts"
import { selectChanges } from "./selection"
import { type ParsedStatus, readStatus } from "./status"
import { findUnopenableFiles, markUnopenableFiles } from "./working-files"

/** The most bytes of JSON that the changes of one side take in a status response; the host RPC carries at most 8 MiB of JSON. */
const maxStatusSideJsonBytes = 3 * 1024 * 1024

/** Keeps the leading changes of each side that fit `maxSideJsonBytes` of JSON; the result is `truncated` when it drops any or the status skipped any. */
export function limitStatus(
  status: Pick<ParsedStatus, Side | "skipped">,
  maxSideJsonBytes = maxStatusSideJsonBytes,
): WorkingTreeChanges {
  let truncated = status.skipped.unstaged.length > 0 || status.skipped.staged.length > 0
  const limitSide = (changes: Change[]) => {
    let bytes = 0
    const index = changes.findIndex(
      change => (bytes += Buffer.byteLength(JSON.stringify(change)) + 1) > maxSideJsonBytes,
    )
    if (index === -1) return changes
    truncated = true
    return changes.slice(0, index)
  }
  return { unstaged: limitSide(status.unstaged), staged: limitSide(status.staged), truncated }
}

/** Reads the path of the workspace `cwd` from the root of its repository, with a trailing slash, or empty at the root. */
async function readWorkspacePrefix(cwd: string, signal?: AbortSignal) {
  // Only the newline git appends: a directory name may end with spaces.
  return (await runGit(cwd, ["rev-parse", "--show-prefix"], { signal })).replace(/\n$/, "")
}

/** Reads the unstaged and staged changes of the repository that contains `cwd`, its current branch and how it differs from its upstream, its remotes, and where `git push` pushes the branch. */
export async function readStatusOutcome(cwd: string, signal?: AbortSignal) {
  const root = await findRepositoryRoot(cwd, signal)
  if (root === null) return { outcome: "not_git_repo" as const }
  const workspacePrefix = await readWorkspacePrefix(cwd, signal)
  const status = await readStatus(root, { signal, withUpstream: true })
  // Checks the working files of only the changes that fit the budget, then limits them again with their marks, which count against it.
  const unmarked = limitStatus(status)
  const unopenable = await findUnopenableFiles(
    root,
    workspacePrefix,
    [...unmarked.unstaged, ...unmarked.staged].map(({ path }) => path),
    signal,
  )
  const marked = limitStatus({
    unstaged: markUnopenableFiles(unmarked.unstaged, unopenable),
    staged: markUnopenableFiles(unmarked.staged, unopenable),
    skipped: status.skipped,
  })
  const changes = { ...marked, truncated: unmarked.truncated || marked.truncated }
  // Counts the staged changes that the lists leave out too, so that the commit button knows whether the index holds any.
  const stagedCount = status.staged.length + status.skipped.staged.length
  return {
    outcome: "available" as const,
    workspacePrefix,
    stagedCount,
    upstream: status.upstream,
    branch: status.branch,
    remotes: await readRemotes(root, signal),
    pushTarget: await readPushTarget(root, signal),
    ...changes,
  }
}

/**
 * Reads the diffs of the changes on `side` at `paths` of the repository that contains `cwd`.
 *
 * It selects the paths from the status of `side` that it reads first, so it diffs only changes that git lists, not ignored or unlisted files.
 */
export async function readDiffsOutcome(
  cwd: string,
  side: Side,
  paths: readonly string[],
  signal?: AbortSignal,
) {
  const root = await findRepositoryRoot(cwd, signal)
  if (root === null) return { outcome: "not_git_repo" as const }
  const status = await readStatus(root, { signal })
  const { changes, incomplete } = selectChanges(status, side, paths)
  // In the order of the lists rather than of the status, so that the limits leave out the last selected files in that order.
  const ordered = sortByTreeOrder(changes).map(({ change }) => change)
  const diffs = await readDiffs(root, side, ordered, signal)
  return {
    outcome: "available" as const,
    // After the budget of the diffs: a mark takes fewer bytes than the smallest file diff, so the response stays within twice the budget, which the RPC limit allows.
    files: markUnopenableFiles(
      diffs.files,
      await findUnopenableFiles(
        root,
        await readWorkspacePrefix(cwd, signal),
        diffs.files.map(({ path }) => path),
        signal,
      ),
    ),
    truncated: diffs.truncated || incomplete,
  }
}

/** Reads the whole text of both sides of the change on `side` at `path` of the repository that contains `cwd`. */
export async function readFileTextsOutcome(
  cwd: string,
  side: Side,
  path: string,
  signal?: AbortSignal,
) {
  const root = await findRepositoryRoot(cwd, signal)
  if (root === null) return { outcome: "not_git_repo" as const }
  const status = await readStatus(root, { signal })
  const change = status[side].find(listed => listed.path === path)
  if (change === undefined) {
    return { outcome: "unavailable" as const, message: `This file has no ${side} changes anymore.` }
  }
  return await readFileTexts(root, side, change, signal)
}
