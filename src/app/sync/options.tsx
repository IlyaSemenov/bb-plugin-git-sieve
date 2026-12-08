// The options that the confirmation dialog of a sync command offers, which choose the arguments of the command.

import { useId } from "react"

import type { SyncRequest } from "../../contracts/sync"
import { Choice } from "../choice"

/** The ways that the Pull dialog offers to reconcile a branch that diverged from its upstream, as the request names them: null for As configured, which adds no argument. */
const reconcileChoices = [
  {
    value: null,
    label: "As configured",
    hint: "Leaves merging or rebasing to the Git configuration, such as pull.rebase.",
  },
  {
    value: "merge",
    label: "Merge",
    hint: "Merges the upstream into the branch when the two have diverged.",
  },
  {
    value: "rebase",
    label: "Rebase",
    hint: "Replays the branch's own commits on top of the upstream.",
  },
] as const

/** The value of the "To" select for `default`, which names no remote and which no remote can have, since a remote's name is never empty. */
const defaultDestination = ""

/** The options of `request`, which call `onChange` with the updated request; nothing for a command without options. */
export function SyncOptions({
  request,
  branch,
  remotes,
  pushTarget,
  onChange,
}: {
  request: SyncRequest
  /** The current branch, which names the branch that each remote of To receives, null when HEAD is detached, where git refuses to set an upstream, or undefined until a status is read. */
  branch: string | null | undefined
  /** The remotes of the repository, or undefined until a status is read. */
  remotes: readonly string[] | undefined
  /** Where `git push` pushes the branch, such as `origin/main`, which labels `default`; null when git names none, or undefined until a status is read. */
  pushTarget: string | null | undefined
  onChange(request: SyncRequest): void
}) {
  const reconcileName = useId()
  const destinationId = useId()
  const destinationHintId = useId()
  if (request.command === "pull") {
    return (
      <div role="radiogroup" aria-label="Reconcile diverged branches" className="grid gap-3">
        {reconcileChoices.map(({ value, label, hint }) => (
          <Choice
            key={label}
            type="radio"
            name={reconcileName}
            label={label}
            hint={hint}
            checked={request.reconcile === value}
            onChange={() => onChange({ ...request, reconcile: value })}
          />
        ))}
      </div>
    )
  }
  if (request.command !== "push") return null
  const { destination } = request
  // Lists a chosen remote that a later status no longer lists too, so that the select shows the remote that the command line holds.
  const remoteChoices =
    destination === null || remotes?.includes(destination.remote) === true
      ? (remotes ?? [])
      : [...(remotes ?? []), destination.remote]
  // Stays shown while chosen, even if HEAD got detached meanwhile, so that the command line never holds an option that the dialog hides.
  const offersUpstream =
    destination !== null && (destination.setUpstream || typeof branch === "string")
  return (
    <>
      {remoteChoices.length > 0 && (
        <div className="flex flex-col items-start gap-0.5 text-sm">
          <div className="flex items-center gap-2">
            <label htmlFor={destinationId} className="leading-5 font-medium">
              To
            </label>
            <select
              id={destinationId}
              aria-describedby={destinationHintId}
              value={destination?.remote ?? defaultDestination}
              onChange={({ target: { value } }) =>
                onChange({
                  ...request,
                  // Going back to `default` turns Set upstream off, so that a one-off push to another remote does not retarget the branch's upstream.
                  destination:
                    value === defaultDestination
                      ? null
                      : { remote: value, setUpstream: destination?.setUpstream ?? false },
                })
              }
              className="h-7 cursor-pointer rounded-md border border-input bg-transparent px-2 text-xs"
            >
              <option value={defaultDestination}>
                {pushTarget == null ? "default" : `default (${pushTarget})`}
              </option>
              {remoteChoices.map(name => (
                <option key={name} value={name}>
                  {/* The remote-tracking branch that `git push <remote> HEAD` updates, which a detached HEAD has none of. */}
                  {typeof branch === "string" ? `${name}/${branch}` : name}
                </option>
              ))}
            </select>
          </div>
          <p id={destinationHintId} className="text-xs text-muted-foreground">
            {destination === null
              ? "Leaves the destination to the Git configuration, such as the upstream and push.default."
              : branch === null
                ? `Pushes HEAD to ${destination.remote}.`
                : `Pushes the branch to a branch of the same name on ${destination.remote}.`}
          </p>
        </div>
      )}
      {offersUpstream && (
        <Choice
          type="checkbox"
          label="Set upstream"
          hint={`Makes the branch on ${destination.remote} the upstream of the current branch.`}
          checked={destination.setUpstream}
          onChange={setUpstream =>
            onChange({ ...request, destination: { ...destination, setUpstream } })
          }
        />
      )}
      <Choice
        type="checkbox"
        label="Force with lease"
        hint="Replaces the remote branch with yours, unless it changed since Git last fetched or pushed it."
        checked={request.forceWithLease}
        onChange={forceWithLease => onChange({ ...request, forceWithLease })}
      />
    </>
  )
}
