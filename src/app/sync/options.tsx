// The options that the confirmation dialog of a sync command offers, each of which adds its arguments to the command.

import { useState } from "react"

import type { SyncRequest, Upstream } from "../../contracts/sync"
import { Checkbox } from "../checkbox"

/** Returns the remote that Set upstream selects at first: `origin` if present, otherwise the first listed remote. */
function toDefaultRemote(remotes: readonly string[]) {
  return remotes.includes("origin") ? "origin" : remotes[0]
}

/** The options of `request`, which call `onChange` with the updated request; nothing for a command without options. */
export function SyncOptions({
  request,
  upstream,
  remotes,
  onChange,
}: {
  request: SyncRequest
  /** The upstream of the branch, or undefined until a status is read. */
  upstream: Upstream | undefined
  /** The remotes of the repository, or undefined until a status is read. */
  remotes: readonly string[] | undefined
  onChange(request: SyncRequest): void
}) {
  // The remote that the user picked for Set upstream, kept while the option is off, so that turning it on again picks the same one.
  const [pickedRemote, setPickedRemote] = useState<string | null>(null)
  if (request.command !== "push") return null
  // A picked remote that a later status no longer lists gives way to the default.
  const isPickedListed = pickedRemote !== null && remotes?.includes(pickedRemote) === true
  const remote =
    request.upstreamRemote ?? (isPickedListed ? pickedRemote : toDefaultRemote(remotes ?? []))
  // Stays shown while chosen, even if the branch got an upstream meanwhile, so that the command line never holds an option that the dialog hides.
  const offersUpstream =
    remote !== undefined && (request.upstreamRemote !== null || upstream === null)
  return (
    <>
      {offersUpstream && (
        <Checkbox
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
        </Checkbox>
      )}
      <Checkbox
        label="Force with lease"
        hint="Replaces the remote branch with yours, unless it changed since Git last fetched or pushed it."
        checked={request.forceWithLease}
        onChange={forceWithLease => onChange({ ...request, forceWithLease })}
      />
    </>
  )
}
