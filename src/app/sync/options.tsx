// The options that the confirmation dialog of a sync command offers, which choose the arguments of the command.

import { useId, useState } from "react"

import type { SyncRequest, Upstream } from "../../contracts/sync"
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

/** Returns the remote that Set upstream selects without a remembered one: `origin` if present, otherwise the first listed remote. */
function toDefaultRemote(remotes: readonly string[]) {
  return remotes.includes("origin") ? "origin" : remotes[0]
}

/** The options of `request`, which call `onChange` with the updated request; nothing for a command without options. */
export function SyncOptions({
  request,
  upstream,
  isDetached,
  remotes,
  rememberedRemote,
  onChange,
}: {
  request: SyncRequest
  /** The upstream of the branch, or undefined until a status is read. */
  upstream: Upstream | undefined
  /** Whether HEAD is detached, where git refuses to set an upstream, or undefined until a status is read. */
  isDetached: boolean | undefined
  /** The remotes of the repository, or undefined until a status is read. */
  remotes: readonly string[] | undefined
  /** The remote of the last Push that the dialog confirmed with Set upstream in the environment, which Set upstream preselects while the repository lists it, or null. */
  rememberedRemote: string | null
  onChange(request: SyncRequest): void
}) {
  // The remote that the user picked for Set upstream, starting with the remembered one, kept while the option is off, so that turning it on again picks the same one.
  const [pickedRemote, setPickedRemote] = useState(rememberedRemote)
  const reconcileName = useId()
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
  // A picked remote that a later status no longer lists gives way to the default.
  const isPickedListed = pickedRemote !== null && remotes?.includes(pickedRemote) === true
  const remote =
    request.upstreamRemote ?? (isPickedListed ? pickedRemote : toDefaultRemote(remotes ?? []))
  // Stays shown while chosen, even if the branch got an upstream meanwhile, so that the command line never holds an option that the dialog hides.
  const offersUpstream =
    remote !== undefined &&
    (request.upstreamRemote !== null || (upstream === null && isDetached === false))
  return (
    <>
      {offersUpstream && (
        <Choice
          type="checkbox"
          label="Set upstream"
          hint={`Pushes the branch to a branch of the same name on ${remote} and makes it the upstream.`}
          checked={request.upstreamRemote !== null}
          onChange={checked => onChange({ ...request, upstreamRemote: checked ? remote : null })}
        >
          {remotes !== undefined && remotes.length > 1 && (
            <select
              aria-label="Remote"
              value={remote}
              onChange={event => {
                setPickedRemote(event.target.value)
                if (request.upstreamRemote !== null)
                  onChange({ ...request, upstreamRemote: event.target.value })
              }}
              className="mt-1 h-7 cursor-pointer rounded-md border border-input bg-transparent px-2 text-xs"
            >
              {remotes.map(name => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          )}
        </Choice>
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
