// The choices that the Pull and Push dialogs last confirmed in each environment, which the browser keeps, so that the dialogs open with them again.

import * as z from "zod"

import { pullReconcileSchema, type SyncRequest } from "../../contracts/sync"

/** The schemas of the remembered choices, each kept under a key of its own for each environment, so that windows that confirm different commands at once keep both; a value that is missing or invalid reads as null. */
const choiceSchemas = {
  /** The way to reconcile of the last confirmed Pull, or null for As configured. */
  reconcile: pullReconcileSchema.nullable().catch(null),
  /** The remote of the last Push that the dialog confirmed with Set upstream. */
  upstreamRemote: z.string().nullable().catch(null),
}

/** The choices that the dialogs last confirmed in an environment, null for one that none confirmed. */
export type RememberedChoices = {
  [Choice in keyof typeof choiceSchemas]: z.infer<(typeof choiceSchemas)[Choice]>
}

/** The choices of an environment whose dialogs confirmed none, which a command without a dialog runs with. */
export const noRememberedChoices: RememberedChoices = { reconcile: null, upstreamRemote: null }

/** Returns the key of `choice` of `environmentId` in the browser's local storage, apart from the prefixes of the preferences and the commit drafts. */
function toStorageKey(choice: keyof RememberedChoices, environmentId: string) {
  return `git-sieve-sync-${choice}:${environmentId}`
}

/** Reads the stored JSON of `choice` of `environmentId`, or undefined when none is stored, it is invalid JSON, or the browser denies the storage. */
function readStoredValue(choice: keyof RememberedChoices, environmentId: string): unknown {
  try {
    const text = localStorage.getItem(toStorageKey(choice, environmentId))
    return text === null ? undefined : JSON.parse(text)
  } catch {
    return undefined
  }
}

/** Reads the choices that the dialogs last confirmed in `environmentId`, each null on its own when it is missing, invalid, or unreadable. */
export function readRememberedChoices(environmentId: string): RememberedChoices {
  return {
    reconcile: choiceSchemas.reconcile.parse(readStoredValue("reconcile", environmentId)),
    upstreamRemote: choiceSchemas.upstreamRemote.parse(
      readStoredValue("upstreamRemote", environmentId),
    ),
  }
}

/** Stores `value` as `choice` of `environmentId`; a write that the browser refuses leaves the value stored before. */
function storeChoice<Choice extends keyof RememberedChoices>(
  choice: Choice,
  environmentId: string,
  value: RememberedChoices[Choice],
) {
  try {
    localStorage.setItem(toStorageKey(choice, environmentId), JSON.stringify(value))
  } catch {
    // Storage that is full or denied keeps the value stored before.
  }
}

/** Remembers the choices of `request`, which the user confirmed in `environmentId`: the way to reconcile of a pull, and the remote of a push with Set upstream. */
export function rememberChoices(environmentId: string, request: SyncRequest) {
  switch (request.command) {
    case "fetch":
      return
    case "pull":
      storeChoice("reconcile", environmentId, request.reconcile)
      return
    case "push":
      // Force with lease is left out, so that each Push starts without it; Set upstream itself too, since a branch that has an upstream does not offer it.
      if (request.upstreamRemote !== null)
        storeChoice("upstreamRemote", environmentId, request.upstreamRemote)
      return
    default:
      request satisfies never
  }
}
