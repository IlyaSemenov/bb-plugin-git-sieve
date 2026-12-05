// The drafts of the commit panel in the browser's local storage, one key for each review, so that a draft outlives a reload of bb or of the plugin.

import * as z from "zod"

import { type CommitDraft, emptyCommitDraft, fromCommitMessage } from "./draft"

/** The prefix of the keys of the drafts, apart from that of the preferences, whose store reads its keys again on each change of another window. */
const storagePrefix = "git-sieve-draft:"

/** A draft as storage keeps it, with whether its amend turned off by itself, which the panel says after a reload too. */
export interface StoredDraft {
  draft: CommitDraft
  isAmendDropped: boolean
}

/** The stored draft of a review that has none. */
export const emptyStoredDraft: StoredDraft = { draft: emptyCommitDraft, isAmendDropped: false }

const storedDraftSchema = z.object({
  draft: z.object({
    subject: z.string(),
    description: z.string(),
    amendOf: z.string().nullable(),
    filledFrom: z.string().nullable(),
  }),
  isAmendDropped: z.boolean(),
})

/** Whether `draft` holds nothing that the user chose, so that storage keeps no key for it. */
function isEmptyDraft({ subject, description, amendOf }: CommitDraft) {
  return subject === "" && description === "" && amendOf === null
}

/** Returns `draft` without the last commit's message when the draft does not show that message, so that it commits what the panel shows. */
function toConsistentDraft(draft: CommitDraft): CommitDraft {
  if (draft.filledFrom === null) return draft
  const shown = fromCommitMessage(draft.filledFrom)
  const isShown =
    draft.amendOf !== null &&
    shown.subject === draft.subject &&
    shown.description === draft.description
  return isShown ? draft : { ...draft, filledFrom: null }
}

/** The text of each review's key as this window last read or wrote it, which an automatic change compares with the key's text before it writes. */
const knownTexts = new Map<string, string | null>()

/** Reads the stored draft of the review at `reviewKey`, or the empty one when none is stored, it is invalid, or the browser denies the storage. */
export function readStoredDraft(reviewKey: string): StoredDraft {
  try {
    const text = localStorage.getItem(storagePrefix + reviewKey)
    knownTexts.set(reviewKey, text)
    if (text === null) return emptyStoredDraft
    const parsed = storedDraftSchema.safeParse(JSON.parse(text))
    if (!parsed.success) return emptyStoredDraft
    return { ...parsed.data, draft: toConsistentDraft(parsed.data.draft) }
  } catch {
    return emptyStoredDraft
  }
}

/**
 * Stores `draft` for the review at `reviewKey`, or removes the stored one when `draft` is empty.
 *
 * A change that the user did not make, such as clearing the draft that committed, is `isAutomatic`.
 * An automatic change skips the write or removal when the stored text differs from what this window last read or wrote.
 * Another window can still write after that check, and the automatic change then overwrites or removes that draft in storage.
 * When the browser refuses, the draft lives only until a reload.
 */
export function storeDraft(
  reviewKey: string,
  draft: StoredDraft,
  { isAutomatic }: { isAutomatic: boolean },
) {
  const key = storagePrefix + reviewKey
  try {
    if (isAutomatic && localStorage.getItem(key) !== (knownTexts.get(reviewKey) ?? null)) return
    if (isEmptyDraft(draft.draft)) {
      localStorage.removeItem(key)
      knownTexts.set(reviewKey, null)
    } else {
      const text = JSON.stringify(draft)
      localStorage.setItem(key, text)
      knownTexts.set(reviewKey, text)
    }
  } catch {
    // Storage that is full or denied leaves the draft in memory, as the view preferences do.
  }
}
