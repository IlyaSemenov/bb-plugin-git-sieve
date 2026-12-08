// The dialog that asks before a sync command that changes the branch or the remote runs, since a misclick on Push can start a CI pipeline.

import { type ReactNode, useEffect, useId, useRef } from "react"

/** The classes of a dialog button, as bb's own `Button` of the small size draws it. */
const buttonClassName =
  "inline-flex h-8 cursor-pointer items-center justify-center rounded-md px-3 text-xs font-medium whitespace-nowrap transition-colors duration-150 hover:duration-0 focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"

/**
 * A modal dialog, drawn as bb's own dialogs, that shows the options of a git command as `children` and the command line `gitCommand` that they make.
 * It runs the command through `onConfirm` only when the user confirms with `label`.
 *
 * The confirm button takes the focus, so that Enter confirms; Esc, Cancel, and a click outside close the dialog through `onClose`.
 */
export function SyncConfirmDialog({
  label,
  description,
  gitCommand,
  children,
  onConfirm,
  onClose,
}: {
  /** The name of the command, such as "Push", which titles the dialog and its confirm button. */
  label: string
  /** What the user should know before the command runs, such as how the branch stands against its upstream, or null when nothing is known yet. */
  description: string | null
  /** The command line that runs, such as `git push`. */
  gitCommand: string
  /** The options of the command, or nothing. */
  children?: ReactNode
  onConfirm(): void
  onClose(): void
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const confirmRef = useRef<HTMLButtonElement>(null)
  const headingId = useId()
  const descriptionId = useId()
  useEffect(() => {
    dialogRef.current?.showModal()
    // Focused after `showModal`, which would focus the first control, such as an option or Cancel, instead.
    confirmRef.current?.focus()
  }, [])

  const close = () => dialogRef.current?.close()

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      aria-describedby={description === null ? undefined : descriptionId}
      onClose={onClose}
      // The dialog itself is the target only outside its content, on the backdrop, since the content fills it.
      onClick={event => {
        if (event.target === event.currentTarget) close()
      }}
      // Keeps Esc to this dialog, not the tab beneath it.
      onKeyDown={event => event.stopPropagation()}
      className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-lg border border-border bg-background p-0 text-foreground shadow-sm backdrop:bg-black/40"
    >
      <div className="grid gap-4 p-6">
        <div className="flex flex-col gap-1.5">
          <h2 id={headingId} className="text-base leading-none font-semibold tracking-tight">
            {label}
          </h2>
          {description !== null && (
            <p id={descriptionId} className="text-sm text-muted-foreground">
              {description}
            </p>
          )}
        </div>
        {children}
        <code className="rounded-md border border-border px-3 py-2 font-mono text-xs">
          {gitCommand}
        </code>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={close}
            className={`${buttonClassName} border border-input bg-transparent hover:bg-state-hover hover:text-foreground`}
          >
            Cancel
          </button>
          <button
            ref={confirmRef}
            type="button"
            onClick={() => {
              onConfirm()
              close()
            }}
            className={`${buttonClassName} bg-foreground text-background hover:bg-foreground/90`}
          >
            {label}
          </button>
        </div>
      </div>
    </dialog>
  )
}
