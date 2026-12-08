// The schemas of fetches, pulls, and pushes that the host and server contracts share.

import * as z from "zod"

/** The upstream of the current branch, such as `origin/main`, and how HEAD differs from its local ref; null when the branch has no upstream. */
export const upstreamSchema = z
  .object({
    name: z.string(),
    /** The commits that only the branch has, and those that only the upstream has; null when the upstream branch is gone, such as after a fetch with prune. */
    counts: z
      .object({ ahead: z.number().int().nonnegative(), behind: z.number().int().nonnegative() })
      .nullable(),
  })
  .nullable()

/** The upstream of the branch and how the branch differs from it, or null without an upstream. */
export type Upstream = z.infer<typeof upstreamSchema>

/** A git command that exchanges commits with a remote, with the options that the user chose for it. */
export const syncRequestSchema = z.discriminatedUnion("command", [
  z.object({ command: z.literal("fetch") }),
  z.object({ command: z.literal("pull") }),
  z.object({ command: z.literal("push"), forceWithLease: z.boolean() }),
])

/** A git command that exchanges commits with a remote, with its options. */
export type SyncRequest = z.infer<typeof syncRequestSchema>

/** A git command that exchanges commits with a remote: `fetch`, `pull`, or `push`. */
export type SyncCommand = SyncRequest["command"]

/** Returns the arguments of git that run `request`: the name of the command, then an argument for each option that the user chose; the name alone without options, so that the repository's configuration decides what the command does, as in a terminal. */
export function toSyncArgs(request: SyncRequest) {
  const args: string[] = [request.command]
  if (request.command === "push" && request.forceWithLease) args.push("--force-with-lease")
  return args
}

/** The result of a sync command, or why it failed, with git's output. */
export const syncResultSchema = z.discriminatedUnion("outcome", [
  z.object({ outcome: z.literal("done") }),
  z.object({ outcome: z.literal("failed"), message: z.string() }),
])
