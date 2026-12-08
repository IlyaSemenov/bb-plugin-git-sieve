// The bar above the lists that fetches, pulls, and pushes, with what the last command said.

import { experimental_Icon as Icon, experimental_useRpcMutation } from "@get-bb/plugin-sdk/app"
import { useState } from "react"

import { serverContract } from "../../contracts/server"
import { type SyncCommand, type SyncRequest, toSyncArgs, type Upstream } from "../../contracts/sync"
import { useNoticeExpiry } from "../notice"
import { WithTooltip } from "../with-tooltip"

import { SyncConfirmDialog } from "./confirm-dialog"
import { SyncOptions } from "./options"
import {
  noRememberedChoices,
  readRememberedChoices,
  rememberChoices,
  type RememberedChoices,
} from "./remembered-choices"
import { cancelSync, runSync, updateSyncState, useSyncState } from "./store"
import { toUpstreamText } from "./upstream-text"

/** A button of the bar. */
interface SyncButton {
  command: SyncCommand
  icon: string
  label: string
  /** Whether the command runs only once the user confirms it, since it changes the branch or the remote. */
  confirms: boolean
}

/** The buttons of the bar. */
const buttons: readonly SyncButton[] = [
  { command: "fetch", icon: "ArrowReloadHorizontal", label: "Fetch", confirms: false },
  { command: "pull", icon: "ArrowDown", label: "Pull", confirms: true },
  { command: "push", icon: "ArrowUp", label: "Push", confirms: true },
]

/** Returns the request of `command` that its dialog opens with: the remembered way to reconcile for Pull, and no option for the others. */
function toInitialRequest(command: SyncCommand, remembered: RememberedChoices): SyncRequest {
  switch (command) {
    case "fetch":
      return { command }
    case "pull":
      return { command, reconcile: remembered.reconcile }
    case "push":
      return { command, forceWithLease: false, upstreamRemote: null }
    default:
      return command satisfies never
  }
}

/** The number of commits that the button of `command` shows, as the last status counted them: those that the branch is behind its upstream for Pull, and ahead of it for Push; null when there are none to show. */
function toCommitCount(command: SyncCommand, upstream: Upstream | undefined) {
  const counts = upstream?.counts
  if (counts == null) return null
  const count = command === "pull" ? counts.behind : command === "push" ? counts.ahead : 0
  return count > 0 ? count : null
}

/**
 * The bar above the lists with Fetch, Pull, and Push, which run the git command of the same name in `environmentId`, and Cancel while one runs.
 *
 * Pull and Push run once the user confirms them in a dialog, which opens with the choices that it last confirmed in the environment, apart from Force with lease and Set upstream.
 * A failed command's output shows below the bar until the next command starts or the user dismisses it.
 */
export function SyncBar({
  environmentId,
  upstream,
  isDetached,
  remotes,
}: {
  environmentId: string
  /** How the branch differs from its upstream, as the status last read it, or undefined until a status is read. */
  upstream: Upstream | undefined
  /** Whether HEAD is detached, as the status last read it, or undefined until a status is read. */
  isDetached: boolean | undefined
  /** The remotes of the repository, as the status last read them, or undefined until a status is read. */
  remotes: readonly string[] | undefined
}) {
  const sync = experimental_useRpcMutation({ contract: serverContract, method: "sync" })
  const cancel = experimental_useRpcMutation({ contract: serverContract, method: "cancelSync" })
  const { running, error, notice } = useSyncState(environmentId)
  // The command that the dialog asks for, with the options chosen so far, and the remote that Set upstream preselects.
  const [confirming, setConfirming] = useState<{
    label: string
    request: SyncRequest
    rememberedRemote: string | null
  } | null>(null)
  useNoticeExpiry(notice, shown =>
    // Clears only this notice, not one of a later command.
    updateSyncState(environmentId, state => (state.notice === shown ? { notice: null } : {})),
  )
  const start = (request: SyncRequest) =>
    void runSync(environmentId, request.command, runId =>
      sync.mutate({ environmentId, request, runId }),
    )

  return (
    <>
      <div className="flex items-center gap-1 border-b border-border bg-surface-raised px-3 py-[3px] select-none">
        {buttons.map(button => {
          const { command, icon, label } = button
          const count = toCommitCount(command, upstream)
          return (
            <WithTooltip key={command} text={`git ${command}`}>
              <button
                type="button"
                tabIndex={-1}
                disabled={running !== null}
                // Keeps the focus in the lists.
                onMouseDown={event => event.preventDefault()}
                onClick={() => {
                  if (!button.confirms) {
                    start(toInitialRequest(command, noRememberedChoices))
                    return
                  }
                  // Read on each opening, so that the dialog opens with what another window confirmed last too.
                  const remembered = readRememberedChoices(environmentId)
                  setConfirming({
                    label,
                    request: toInitialRequest(command, remembered),
                    rememberedRemote: remembered.upstreamRemote,
                  })
                }}
                className="flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-xs hover:bg-state-hover disabled:cursor-default disabled:text-muted-foreground disabled:hover:bg-transparent"
              >
                <Icon
                  name={running?.command === command ? "Spinner" : icon}
                  className="size-3.5"
                  aria-hidden
                />
                {label}
                {count !== null && (
                  <span className="rounded bg-state-hover px-1 tabular-nums">{count}</span>
                )}
              </button>
            </WithTooltip>
          )
        })}
        <span className="flex-1" />
        {notice !== null && (
          <span className="min-w-0 truncate px-1 text-xs text-muted-foreground">{notice.text}</span>
        )}
        {running !== null && (
          <button
            type="button"
            tabIndex={-1}
            onMouseDown={event => event.preventDefault()}
            onClick={() => void cancelSync(environmentId, runId => cancel.mutate({ runId }))}
            className="cursor-pointer rounded px-2 py-0.5 text-xs hover:bg-state-hover"
          >
            Cancel
          </button>
        )}
      </div>
      {confirming !== null && (
        <SyncConfirmDialog
          label={confirming.label}
          description={
            upstream === undefined || isDetached === undefined
              ? null
              : toUpstreamText(upstream, isDetached)
          }
          gitCommand={["git", ...toSyncArgs(confirming.request)].join(" ")}
          onConfirm={() => {
            // Another tab of the environment may have started a command while the dialog was open.
            if (running === null) {
              rememberChoices(environmentId, confirming.request)
              start(confirming.request)
            }
          }}
          onClose={() => setConfirming(null)}
        >
          <SyncOptions
            request={confirming.request}
            upstream={upstream}
            isDetached={isDetached}
            remotes={remotes}
            rememberedRemote={confirming.rememberedRemote}
            onChange={request => setConfirming({ ...confirming, request })}
          />
        </SyncConfirmDialog>
      )}
      {error !== null && (
        <section
          role="alert"
          className="flex max-h-40 min-h-0 flex-col gap-1 border-b border-border px-3 py-2 text-xs"
        >
          <div className="flex items-center gap-1 font-medium text-destructive">
            <Icon name="AlertTriangle" className="size-3.5 shrink-0" aria-hidden />
            <span className="flex-1">
              git {error.command} {error.isOutcomeUnknown ? "outcome unknown" : "failed"}
            </span>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Dismiss"
              onMouseDown={event => event.preventDefault()}
              onClick={() => updateSyncState(environmentId, () => ({ error: null }))}
              className="flex size-5 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-state-hover"
            >
              <Icon name="X" className="size-3.5" aria-hidden />
            </button>
          </div>
          <pre className="min-h-0 overflow-auto font-mono leading-snug whitespace-pre-wrap">
            {error.message}
          </pre>
        </section>
      )}
    </>
  )
}
