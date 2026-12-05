// The commit of each review, kept outside the Sieve tab, so that a commit that finishes after its tab unmounted still reaches the tab that shows the review next, and its draft in the browser, so that it outlives a reload.

import { useCallback, useSyncExternalStore } from "react"
import type { z } from "zod"

import type { serverContract } from "../../contracts/server"

import { type CommitDraft, dropStaleAmend, emptyCommitDraft, type LastCommit } from "./draft"
import { readStoredDraft, storeDraft } from "./draft-storage"

/** Details shown when a commit was not confirmed. */
export interface CommitError {
  /** What the server or the connection said, such as the output of a hook. */
  message: string
  /** True when the client cannot tell whether the commit was made, since the answer did not arrive. */
  isOutcomeUnknown: boolean
}

/** The commit of a review: the draft, and what became of the last attempt to commit it. */
export interface CommitState {
  /** Whether the commit panel is open, so that a tab that mounts again during a commit shows how it ends. */
  isOpen: boolean
  draft: CommitDraft
  /** Whether Amend of the draft turned off because another commit became the last one, which the panel says until the user chooses again. */
  isAmendDropped: boolean
  isCommitting: boolean
  /** Details of the last attempt when it did not confirm a commit, or null. */
  error: CommitError | null
  /** What the last commit did, such as "Committed", as a new object for each commit, so that each shows for its full time; null when nothing shows. */
  notice: { text: string } | null
}

const initialCommitState: CommitState = {
  isOpen: false,
  draft: emptyCommitDraft,
  isAmendDropped: false,
  isCommitting: false,
  error: null,
  notice: null,
}

const commitStates = new Map<string, CommitState>()
const listenersByKey = new Map<string, Set<() => void>>()

/** Returns the commit of the review at `reviewKey`, whose draft and dropped amend start as the browser stored them. */
export function getCommitState(reviewKey: string) {
  let state = commitStates.get(reviewKey)
  if (state === undefined) {
    // Kept on the first read, so that later reads return the same object, as `useSyncExternalStore` requires.
    state = { ...initialCommitState, ...readStoredDraft(reviewKey) }
    commitStates.set(reviewKey, state)
  }
  return state
}

/** Applies the fields that `change` returns for the current commit of the review at `reviewKey`, and renders its tab when any differs; a user's change of the draft stores it. */
export function updateCommitState(
  reviewKey: string,
  change: (state: CommitState) => Partial<CommitState>,
) {
  applyCommitState(reviewKey, change, { isAutomatic: false })
}

/** Applies `change` as {@link updateCommitState} does; a change that the user did not make is `isAutomatic`, which {@link storeDraft} checks against storage before it writes. */
function applyCommitState(
  reviewKey: string,
  change: (state: CommitState) => Partial<CommitState>,
  { isAutomatic }: { isAutomatic: boolean },
) {
  const current = getCommitState(reviewKey)
  const fields = change(current)
  const keys = Object.keys(fields) as (keyof CommitState)[]
  if (keys.every(key => fields[key] === current[key])) return
  const next = { ...current, ...fields }
  commitStates.set(reviewKey, next)
  if (next.draft !== current.draft || next.isAmendDropped !== current.isAmendDropped) {
    storeDraft(
      reviewKey,
      { draft: next.draft, isAmendDropped: next.isAmendDropped },
      { isAutomatic },
    )
  }
  for (const listener of listenersByKey.get(reviewKey) ?? []) listener()
}

/** Calls `listener` when the commit of the review at `reviewKey` changes, until the returned function stops it. */
export function subscribeCommitState(reviewKey: string, listener: () => void) {
  const listeners = listenersByKey.get(reviewKey) ?? new Set()
  listenersByKey.set(reviewKey, listeners)
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) listenersByKey.delete(reviewKey)
  }
}

/** Returns the commit of the review at `reviewKey`, and renders again when it changes. */
export function useCommitState(reviewKey: string) {
  const subscribe = useCallback(
    (listener: () => void) => subscribeCommitState(reviewKey, listener),
    [reviewKey],
  )
  return useSyncExternalStore(subscribe, () => getCommitState(reviewKey))
}

/**
 * Turns off the amend of the draft of the review at `reviewKey` when `last` is no longer the commit it chose, and says so in the panel.
 *
 * It waits while a commit runs, since the commit's own amend makes a new last commit, which may load before the commit returns.
 */
export function dropStaleCommitAmend(reviewKey: string, last: LastCommit | null) {
  applyCommitState(
    reviewKey,
    ({ draft, isCommitting }) => {
      if (isCommitting) return {}
      const next = dropStaleAmend(draft, last)
      return next === draft ? {} : { draft: next, isAmendDropped: true }
    },
    { isAutomatic: true },
  )
}

/** What the server answers to a commit. */
type CommitResult = z.output<(typeof serverContract)["commit"]["output"]>

/**
 * Commits the draft of the review at `reviewKey` through `send`, and keeps the outcome in the store, so that the tab that shows the review sees it even if it mounted again meanwhile.
 *
 * A success clears the draft that committed, but not a newer one written meanwhile, closes the panel, and leaves a notice; a failure keeps the panel open with the error.
 */
export async function runCommit(
  reviewKey: string,
  send: (draft: CommitDraft) => Promise<CommitResult>,
) {
  const { draft } = getCommitState(reviewKey)
  updateCommitState(reviewKey, () => ({ isCommitting: true, error: null }))
  let result: CommitResult
  try {
    result = await send(draft)
  } catch (error) {
    updateCommitState(reviewKey, () => ({
      isCommitting: false,
      error: {
        message: `${error instanceof Error ? error.message : "Could not commit."} Check the repository before you try again: the commit may have been made.`,
        isOutcomeUnknown: true,
      },
    }))
    return
  }
  if (result.outcome !== "committed") {
    updateCommitState(reviewKey, () => ({
      isCommitting: false,
      error: { message: result.message, isOutcomeUnknown: false },
    }))
    return
  }
  applyCommitState(
    reviewKey,
    state => ({
      ...(state.draft === draft ? { draft: emptyCommitDraft, isAmendDropped: false } : {}),
      isCommitting: false,
      // A hook may change the subject, so the bar names only what happened.
      notice: { text: draft.amendOf === null ? "Committed" : "Amended" },
      isOpen: false,
    }),
    { isAutomatic: true },
  )
}
