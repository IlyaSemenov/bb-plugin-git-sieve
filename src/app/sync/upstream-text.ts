// How the branch stands against its upstream, or that HEAD is on no branch, in the words of `git status`.

import type { Upstream } from "../../contracts/sync"

/** Returns `count` with "commit", in the plural unless it is one, such as "2 commits". */
function formatCommitCount(count: number) {
  return `${count} commit${count === 1 ? "" : "s"}`
}

/** Returns what `git status` says about how the branch stands against `upstream`, such as "Your branch is behind 'origin/main' by 2 commits, and can be fast-forwarded.", that the branch has no upstream, or, when `isDetached`, that HEAD is on no branch. */
export function toUpstreamText(upstream: Upstream, isDetached: boolean) {
  if (isDetached) return "Not currently on any branch."
  if (upstream === null) return "Your branch has no upstream branch."
  const { name, counts } = upstream
  if (counts === null) return `Your branch is based on '${name}', but the upstream is gone.`
  const { ahead, behind } = counts
  if (ahead === 0 && behind === 0) return `Your branch is up to date with '${name}'.`
  if (behind === 0) return `Your branch is ahead of '${name}' by ${formatCommitCount(ahead)}.`
  if (ahead === 0) {
    return `Your branch is behind '${name}' by ${formatCommitCount(behind)}, and can be fast-forwarded.`
  }
  return `Your branch and '${name}' have diverged, and have ${ahead} and ${behind} different commits each, respectively.`
}
