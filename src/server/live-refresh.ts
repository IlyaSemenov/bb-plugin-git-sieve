// Refreshes the frontend's reads of an environment's changes when bb reports a change of its workspace, and periodically while they are watched when the settings ask for it.

import type { BbPluginApi } from "@get-bb/plugin-sdk"

import { serverContract, toChangesTag } from "../contracts/server"

import type { SieveSettings } from "./settings"

/** The kinds of environment change that can change its git status or diffs; bb reports edits of the working tree and the index as `work-status-changed`. */
const workspaceChangeKinds: ReadonlySet<string> = new Set([
  "work-status-changed",
  "git-refs-changed",
  "status-changed",
  "metadata-changed",
  "environment-deleted",
])

/** How often the watched reads of an environment's changes refresh without a reported change. */
export const pollIntervalMs = 10_000

/**
 * Invalidates the reads of an environment's changes on each change of its workspace, every {@link pollIntervalMs} while its status is watched and the `pollWhileOpen` setting is on, and every read when a host reconnects, until the plugin is disposed.
 *
 * Register it after the server contract; it rejects when the settings cannot be read.
 */
export async function refreshOnWorkspaceChanges(
  bb: Pick<BbPluginApi, "sdk" | "rpc" | "onDispose">,
  settings: SieveSettings,
) {
  // Read first, so that a failure leaves nothing subscribed.
  let isPolling = (await settings.get()).pollWhileOpen
  const unsubscribeEnvironments = bb.sdk.subscribe({
    event: "environment:changed",
    callback: ({ id, changes }) => {
      if (id !== undefined && changes.some(kind => workspaceChangeKinds.has(kind))) {
        bb.rpc.experimental_invalidate([toChangesTag(id)])
      }
    },
  })
  // Reads that failed while the host was away succeed again.
  const unsubscribeHosts = bb.sdk.subscribe({
    event: "host:changed",
    callback: ({ changes }) => {
      if (changes.includes("host-connected")) bb.rpc.experimental_invalidateAll()
    },
  })
  // bb's workspace watcher skips paths such as `node_modules/` and `.cache/`, whose tracked files git still reports.
  const polls = new Set<Poll>()
  const setPolling = (enabled: boolean) => {
    isPolling = enabled
    for (const poll of polls) poll.setRunning(enabled)
  }
  settings.onChange(next => setPolling(next.pollWhileOpen))
  bb.rpc.experimental_whileWatched("status", (read, signal) => {
    if (!("input" in read)) return
    const parsed = serverContract.status.input["~standard"].validate(read.input)
    if (parsed instanceof Promise || parsed.issues !== undefined) return
    const tags = [toChangesTag(parsed.value.environmentId)]
    const poll = createPoll(() => bb.rpc.experimental_invalidate(tags))
    polls.add(poll)
    poll.setRunning(isPolling)
    signal.addEventListener(
      "abort",
      () => {
        poll.setRunning(false)
        polls.delete(poll)
      },
      { once: true },
    )
  })
  bb.onDispose(() => {
    unsubscribeEnvironments()
    unsubscribeHosts()
  })
}

/** A periodic refresh of one watched read, which runs while set running. */
interface Poll {
  setRunning(isRunning: boolean): void
}

/** Creates a poll that calls `refresh` every {@link pollIntervalMs} while running. */
function createPoll(refresh: () => void): Poll {
  let timer: ReturnType<typeof setInterval> | null = null
  return {
    setRunning(isRunning) {
      if (isRunning && timer === null) timer = setInterval(refresh, pollIntervalMs)
      if (!isRunning && timer !== null) {
        clearInterval(timer)
        timer = null
      }
    },
  }
}
