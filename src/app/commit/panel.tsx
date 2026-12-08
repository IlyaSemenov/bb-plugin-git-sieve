// The panel in place of the diff that commits the staged changes, or amends the last commit.

import { experimental_Icon as Icon } from "@get-bb/plugin-sdk/app"
import { type KeyboardEvent, useEffect, useId, useRef } from "react"

import { commitKey, toShortcutTitle } from "../shortcuts"
import { WithTooltip } from "../with-tooltip"

import { canCommit, type CommitDraft, type LastCommit, toggleAmend } from "./draft"
import { isCommitKey } from "./keys"
import type { CommitError } from "./store"

interface CommitPanelProps {
  draft: CommitDraft
  onDraftChange(draft: CommitDraft): void
  /** The number of staged changes, or null until the status loads. */
  stagedCount: number | null
  /** The last commit, which is null before the first commit or while it loads. */
  last: LastCommit | null
  isCommitting: boolean
  /** Details of the last attempt when it did not confirm a commit, or null. */
  error: CommitError | null
  /** Whether Amend turned off because another commit became the last one. */
  isAmendDropped: boolean
  onCommit(): void
  /** Called on Esc, which keeps the draft for the next opening. */
  onClose(): void
}

/** The panel in place of the diff that edits and makes a commit; Enter in the subject or ⌘Enter commits, and Esc closes it. */
export function CommitPanel({
  draft,
  onDraftChange,
  stagedCount,
  last,
  isCommitting,
  error,
  isAmendDropped,
  onCommit,
  onClose,
}: CommitPanelProps) {
  const subjectRef = useRef<HTMLInputElement>(null)
  const errorHeadingId = useId()
  const descriptionRef = useRef<HTMLTextAreaElement>(null)
  useEffect(() => subjectRef.current?.focus(), [])
  const isReady = canCommit(draft, stagedCount, last) && !isCommitting
  const commitLabel = draft.amendOf !== null ? "Amend" : "Commit"

  const onKeyDown = (event: KeyboardEvent) => {
    const press = {
      key: event.key,
      metaKey: event.metaKey,
      ctrlKey: event.ctrlKey,
      altKey: event.altKey,
      shiftKey: event.shiftKey,
      isComposing: event.nativeEvent.isComposing,
      repeat: event.repeat,
      field:
        event.target === subjectRef.current
          ? ("subject" as const)
          : event.target === descriptionRef.current
            ? ("description" as const)
            : null,
    }
    if (isCommitKey(press)) {
      event.preventDefault()
      if (isReady) onCommit()
      return
    }
    if (event.key === "Escape") {
      event.preventDefault()
      // Keeps the lists' Esc, which leaves for the composer, from firing too.
      event.stopPropagation()
      if (!isCommitting) onClose()
    }
  }

  return (
    <div
      // As tall as the cell, whose room the error fills; the cell scrolls when the error's least height does not fit.
      className="flex h-full flex-col gap-2 p-3"
      onKeyDown={onKeyDown}
      role="dialog"
      aria-label="Commit"
    >
      <input
        ref={subjectRef}
        value={draft.subject}
        placeholder="Commit subject"
        aria-label="Commit subject"
        disabled={isCommitting}
        onChange={event =>
          onDraftChange({ ...draft, subject: event.target.value, filledFrom: null })
        }
        className="rounded border border-border bg-background px-2 py-1 text-sm outline-none focus:border-file-accent"
      />
      <textarea
        ref={descriptionRef}
        value={draft.description}
        placeholder="Description"
        aria-label="Description"
        rows={5}
        disabled={isCommitting}
        onChange={event =>
          onDraftChange({ ...draft, description: event.target.value, filledFrom: null })
        }
        className="resize-y rounded border border-border bg-background px-2 py-1 text-sm outline-none focus:border-file-accent"
      />
      {isAmendDropped && (
        <p className="text-xs text-muted-foreground">
          The last commit changed, so Amend is off.
          {last !== null && " Turn it on again to amend the new one."}
        </p>
      )}
      <div className="flex items-center gap-3">
        {/* Hidden before the first commit, which has nothing to amend, and while the last commit loads. */}
        {last !== null && (
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={draft.amendOf !== null}
              disabled={isCommitting}
              onChange={() => onDraftChange(toggleAmend(draft, last))}
            />
            Amend last commit
          </label>
        )}
        <span className="flex-1" />
        {error !== null && (
          <span
            id={errorHeadingId}
            className="flex min-w-0 items-center gap-1 text-xs font-medium text-destructive"
          >
            <Icon name="AlertTriangle" className="size-3.5 shrink-0" aria-hidden />
            {/* Wraps rather than truncates in a narrow panel, since "unknown" decides whether to try again. */}
            <span>{error.isOutcomeUnknown ? "Commit outcome unknown" : "Commit failed"}</span>
          </span>
        )}
        <WithTooltip text={toShortcutTitle(commitLabel, commitKey.label)}>
          <button
            type="button"
            disabled={!isReady}
            onClick={onCommit}
            aria-keyshortcuts={commitKey.ariaKeyshortcuts}
            className="cursor-pointer rounded bg-primary px-3 py-1 text-xs text-primary-foreground disabled:cursor-default disabled:opacity-50"
          >
            {isCommitting ? "Committing…" : commitLabel}
          </button>
        </WithTooltip>
      </div>
      {/* Below the buttons, so that they stay in place; the log is as tall as its text, up to the room left, since a hook may print much. */}
      {error !== null && (
        <section aria-labelledby={errorHeadingId} className="flex min-h-16 flex-1 flex-col">
          <pre className="min-h-0 overflow-auto rounded border border-border bg-surface-raised px-2 py-1.5 font-mono text-xs leading-snug whitespace-pre-wrap">
            {error.message}
          </pre>
        </section>
      )}
    </div>
  )
}
