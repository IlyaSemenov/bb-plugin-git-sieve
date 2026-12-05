// The commit that the commit panel edits: its message, split into a subject and a description, and the last commit it amends, if any.

/** A commit message split into its subject line and the description after it. */
export interface CommitMessage {
  subject: string
  description: string
}

/** The last commit of a repository, which an amend replaces. */
export interface LastCommit {
  sha: string
  message: string
}

/** Joins `subject` and `description` into a commit message, with the blank line that git expects between them. */
export function toCommitMessage({ subject, description }: CommitMessage) {
  // Keeps the indent of the description's first line, such as of a code block.
  const body = description.replace(/^\n+/, "").trimEnd()
  return body === "" ? subject.trim() : `${subject.trim()}\n\n${body}`
}

/** Splits a commit message into its first line, the subject, and the rest, the description. */
export function fromCommitMessage(message: string): CommitMessage {
  const [subject = "", ...rest] = message.split("\n")
  return { subject, description: rest.join("\n").replace(/^\n+/, "") }
}

/** A commit that the panel edits. */
export interface CommitDraft extends CommitMessage {
  /** The hash of the last commit that the draft replaces, or null when it adds a commit. */
  amendOf: string | null
  /** The message of the last commit that filled the draft, while the user has not edited it; it commits as it is. */
  filledFrom: string | null
}

/** The draft of a panel that has not been edited yet. */
export const emptyCommitDraft: CommitDraft = {
  subject: "",
  description: "",
  amendOf: null,
  filledFrom: null,
}

/** The message that `draft` commits: the last commit's as it is when the draft still holds it unedited. */
export function toDraftMessage(draft: CommitDraft) {
  return draft.filledFrom ?? toCommitMessage(draft)
}

/** The title of the commit panel for `draft` and `stagedCount` staged changes, which is null until the status loads. */
export function toCommitTitle(draft: CommitDraft, stagedCount: number | null) {
  if (draft.amendOf !== null) return "Amend last commit"
  if (stagedCount === null) return "Commit"
  if (stagedCount === 0) return "No staged files"
  return `Commit ${stagedCount} staged ${stagedCount === 1 ? "file" : "files"}`
}

/**
 * Whether `draft` can commit: it has a subject, and either the index may hold changes or it amends `last`.
 *
 * `stagedCount` is null until the status loads, which allows only an amend.
 */
export function canCommit(draft: CommitDraft, stagedCount: number | null, last: LastCommit | null) {
  if (draft.subject.trim() === "") return false
  return draft.amendOf === null
    ? stagedCount !== null && stagedCount > 0
    : draft.amendOf === last?.sha
}

/**
 * Toggles whether the draft amends the last commit, `last`.
 *
 * Turning it on fills an empty message with the last commit's, and turning it off empties a message that the user has not edited since.
 */
export function toggleAmend(draft: CommitDraft, last: LastCommit | null): CommitDraft {
  if (draft.amendOf !== null) {
    return draft.filledFrom === null ? { ...draft, amendOf: null } : emptyCommitDraft
  }
  if (last === null) return draft
  const isEmpty = draft.subject.trim() === "" && draft.description.trim() === ""
  if (!isEmpty) return { ...draft, amendOf: last.sha }
  return { ...fromCommitMessage(last.message), amendOf: last.sha, filledFrom: last.message }
}

/** Turns off the amend of `draft` when `last` is no longer the commit it chose, keeping its message, so that the draft does not amend a commit that the user did not choose. */
export function dropStaleAmend(draft: CommitDraft, last: LastCommit | null): CommitDraft {
  if (draft.amendOf === null || draft.amendOf === last?.sha) return draft
  return { ...draft, amendOf: null, filledFrom: null }
}
