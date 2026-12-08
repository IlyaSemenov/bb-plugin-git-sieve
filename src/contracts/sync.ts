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

/** The names of the remotes of a repository, such as `origin`. */
export const remotesSchema = z.array(z.string())

/** The remote-tracking branch of where `git push` without arguments pushes the current branch, such as `origin/main`, or null when git names none. */
export const pushTargetSchema = z.string().nullable()

/** The name of a remote that a request names, which may not start with a dash, since git would read it as an option. */
const remoteNameSchema = z
  .string()
  .min(1)
  .refine(name => !name.startsWith("-"), "A remote name cannot start with a dash.")

/** How a pull reconciles a branch that diverged from its upstream: `merge` by `--no-rebase`, or `rebase` by `--rebase`. */
export const pullReconcileSchema = z.enum(["merge", "rebase"])

/** How a pull reconciles a branch that diverged from its upstream. */
export type PullReconcile = z.infer<typeof pullReconcileSchema>

/** A git command that exchanges commits with a remote, with the options that the user chose for it. */
export const syncRequestSchema = z.discriminatedUnion("command", [
  z.object({ command: z.literal("fetch") }),
  z.object({
    command: z.literal("pull"),
    /** How the pull reconciles a branch that diverged from its upstream, or null to add no argument, so that the configuration decides. */
    reconcile: pullReconcileSchema.nullable(),
  }),
  z.object({
    command: z.literal("push"),
    forceWithLease: z.boolean(),
    /** The remote that receives the branch under its own name, and whether the push makes that remote branch the upstream by `--set-upstream`; null to name no remote, so that the configuration chooses the destination. */
    destination: z.object({ remote: remoteNameSchema, setUpstream: z.boolean() }).nullable(),
  }),
])

/** A git command that exchanges commits with a remote, with its options. */
export type SyncRequest = z.infer<typeof syncRequestSchema>

/** A git command that exchanges commits with a remote: `fetch`, `pull`, or `push`. */
export type SyncCommand = SyncRequest["command"]

/** The argument of `git pull` for each way to reconcile a diverged branch. */
const reconcileArgs: Record<PullReconcile, string> = {
  merge: "--no-rebase",
  rebase: "--rebase",
}

/** Returns the arguments of git that run `request`: the name of the command, then the arguments of each option that the user chose; the name alone without options, so that the repository's configuration decides what the command does, as in a terminal. */
export function toSyncArgs(request: SyncRequest) {
  const args: string[] = [request.command]
  switch (request.command) {
    case "fetch":
      break
    case "pull":
      if (request.reconcile !== null) args.push(reconcileArgs[request.reconcile])
      break
    case "push":
      if (request.forceWithLease) args.push("--force-with-lease")
      if (request.destination !== null) {
        if (request.destination.setUpstream) args.push("--set-upstream")
        args.push(request.destination.remote, "HEAD")
      }
      break
    default:
      request satisfies never
  }
  return args
}

/** The result of a sync command, or why it failed, with git's output. */
export const syncResultSchema = z.discriminatedUnion("outcome", [
  z.object({ outcome: z.literal("done") }),
  z.object({ outcome: z.literal("failed"), message: z.string() }),
])
