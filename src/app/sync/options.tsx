// The options that the confirmation dialog of a sync command offers, each of which adds an argument to the command.

import type { SyncRequest } from "../../contracts/sync"
import { Checkbox } from "../checkbox"

/** The options of `request`, which call `onChange` with the updated request; nothing for a command without options. */
export function SyncOptions({
  request,
  onChange,
}: {
  request: SyncRequest
  onChange(request: SyncRequest): void
}) {
  if (request.command !== "push") return null
  return (
    <Checkbox
      label="Force with lease"
      hint="Replaces the remote branch with yours, unless it changed since Git last fetched or pushed it."
      checked={request.forceWithLease}
      onChange={forceWithLease => onChange({ ...request, forceWithLease })}
    />
  )
}
