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

/** A git command that exchanges commits with a remote, run without arguments as in a terminal. */
export const syncCommandSchema = z.enum(["fetch", "pull", "push"])

/** A git command that exchanges commits with a remote. */
export type SyncCommand = z.infer<typeof syncCommandSchema>

/** The result of a sync command, or why it failed, with git's output. */
export const syncResultSchema = z.discriminatedUnion("outcome", [
  z.object({ outcome: z.literal("done") }),
  z.object({ outcome: z.literal("failed"), message: z.string() }),
])
