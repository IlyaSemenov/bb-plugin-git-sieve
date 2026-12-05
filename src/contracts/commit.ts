// The schemas of commits that the host and server contracts share.

import * as z from "zod"

/** What to commit: the message, and the hash of the last commit when it replaces that commit rather than adds one. */
export const commitInputSchema = z.object({
  message: z.string().min(1),
  amendOf: z.string().min(1).nullable(),
})

/** The last commit, which is null before the first commit. */
export const lastCommitSchema = z.object({
  outcome: z.literal("available"),
  commit: z.object({ sha: z.string(), message: z.string() }).nullable(),
})

/** The result of a commit, or why git refused it, with git's output. */
export const commitResultSchema = z.discriminatedUnion("outcome", [
  z.object({ outcome: z.literal("committed") }),
  z.object({ outcome: z.literal("failed"), message: z.string() }),
])
