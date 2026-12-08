// The sync command of each environment, kept in a keyed store.

import type { z } from "zod"

import type { serverContract } from "../../contracts/server"
import type { SyncCommand } from "../../contracts/sync"
import { createKeyedStore, useKeyedState } from "../keyed-store"

/** A sync command that git refused or whose answer was lost, with what git or the connection said. */
export interface SyncError {
  command: SyncCommand
  message: string
  /** True when the client cannot tell whether the command ran, since the answer did not arrive. */
  isOutcomeUnknown: boolean
}

/** A sync command that runs, with the id of its run, which Cancel names. */
export interface SyncRun {
  command: SyncCommand
  runId: string
}

/** The sync command of an environment: the one that runs, and what became of the last one. */
export interface SyncState {
  /** The command that runs, or null. */
  running: SyncRun | null
  /** The last command when git refused it or its answer was lost, until the next one starts or the user dismisses it. */
  error: SyncError | null
  /** What the last command did, such as "Pushed", as a new object for each command, so that each shows for its full time; null when nothing shows. */
  notice: { text: string } | null
}

const initialSyncState: SyncState = { running: null, error: null, notice: null }

const syncStore = createKeyedStore<SyncState>(() => initialSyncState)

/** Returns the sync state of `environmentId`. */
export const getSyncState = syncStore.get

/** Calls `listener` when the sync state of `environmentId` changes, until the returned function stops it. */
export const subscribeSyncState = syncStore.subscribe

/** Applies the fields that `change` returns for the sync state of `environmentId`, and renders its tabs when any differs. */
export const updateSyncState = syncStore.update

/** Returns the sync state of `environmentId`, and renders again when it changes. */
export function useSyncState(environmentId: string) {
  return useKeyedState(syncStore, environmentId)
}

/** What the server answers to a sync command. */
type SyncResult = z.output<(typeof serverContract)["sync"]["output"]>

/** The notice of each command that succeeds. */
const doneNotices: Record<SyncCommand, string> = {
  fetch: "Fetched",
  pull: "Pulled",
  push: "Pushed",
}

/**
 * Runs `command` in `environmentId` through `send` as a new run, and keeps its outcome in the store, so that the tab that shows the environment sees it even if it mounted again meanwhile: a notice when it succeeds or stops, the error otherwise.
 *
 * A lost answer is an error whose outcome is unknown, since git may have run, such as a push that the remote took.
 */
export async function runSync(
  environmentId: string,
  command: SyncCommand,
  send: (runId: string) => Promise<SyncResult>,
) {
  const runId = crypto.randomUUID()
  updateSyncState(environmentId, () => ({
    running: { command, runId },
    error: null,
    notice: null,
  }))
  let result: SyncResult
  try {
    result = await send(runId)
  } catch (error) {
    const reason = error instanceof Error ? error.message : `Could not run git ${command}.`
    updateSyncState(environmentId, () => ({
      running: null,
      error: {
        command,
        message: `${reason} Check the repository before you try again: git ${command} may have run.`,
        isOutcomeUnknown: true,
      },
      notice: null,
    }))
    return
  }
  updateSyncState(environmentId, () =>
    result.outcome === "done"
      ? { running: null, notice: { text: doneNotices[command] } }
      : result.outcome === "canceled"
        ? { running: null, notice: { text: "Canceled" } }
        : {
            running: null,
            error: { command, message: result.message, isOutcomeUnknown: false },
            // Such as a notice that a cancel failed, which the result settles.
            notice: null,
          },
  )
}

/** Asks through `send` to stop the command that runs in `environmentId`, and leaves a notice when the request fails while that run goes on. */
export async function cancelSync(environmentId: string, send: (runId: string) => Promise<unknown>) {
  const { running } = syncStore.get(environmentId)
  if (running === null) return
  try {
    await send(running.runId)
  } catch {
    // A run that ended meanwhile shows its own result instead.
    updateSyncState(environmentId, state =>
      state.running?.runId === running.runId
        ? { notice: { text: `Could not cancel git ${running.command}` } }
        : {},
    )
  }
}
