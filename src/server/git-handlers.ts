// Serves the frontend's git reads, moves of changes, and commits by running git on the machine of the requested environment.

import type {
  BbPluginApi,
  ExperimentalHostClient,
  ExperimentalPluginRpcHandlersWithContext,
} from "@get-bb/plugin-sdk"

import type { hostContract } from "../contracts/host"
import { type serverContract, toChangesTag } from "../contracts/server"

/** How long a commit may run with its hooks. */
const maxCommitMs = 30 * 60 * 1000

/** Where git runs for an environment, or why it cannot. */
type Workspace =
  | { outcome: "available"; hostId: string; cwd: string }
  | { outcome: "not_applicable"; message: string }

const notGitRepo = {
  outcome: "not_applicable",
  message: "The environment's workspace is not a git repository.",
} as const

/** Resolves the host and directory of an environment's git workspace. */
async function resolveWorkspace(
  sdk: BbPluginApi["sdk"],
  environmentId: string,
  signal?: AbortSignal,
): Promise<Workspace> {
  const environment = await sdk.environments.get({ environmentId, signal })
  if (environment.path === null) {
    return { outcome: "not_applicable", message: "The environment has no workspace directory." }
  }
  if (!environment.isGitRepo) return notGitRepo
  return { outcome: "available", hostId: environment.hostId, cwd: environment.path }
}

/** Creates the handlers of the server contract, which run git through the host entry; `invalidate` refreshes the reads that a move or a commit changes. */
export function createGitHandlers(
  sdk: BbPluginApi["sdk"],
  host: ExperimentalHostClient<typeof hostContract>,
  invalidate: (tags: readonly string[]) => void,
): ExperimentalPluginRpcHandlersWithContext<typeof serverContract> {
  return {
    status: async ({ environmentId }, { experimental_signal: signal }) => {
      const workspace = await resolveWorkspace(sdk, environmentId, signal)
      if (workspace.outcome !== "available") return workspace
      const status = await host.call(
        "status",
        { cwd: workspace.cwd },
        { hostId: workspace.hostId, signal },
      )
      return status.outcome === "not_git_repo" ? notGitRepo : status
    },
    diff: async ({ environmentId, side, paths }, { experimental_signal: signal }) => {
      const workspace = await resolveWorkspace(sdk, environmentId, signal)
      if (workspace.outcome !== "available") return workspace
      const diffs = await host.call(
        "diff",
        { cwd: workspace.cwd, side, paths },
        { hostId: workspace.hostId, signal },
      )
      return diffs.outcome === "not_git_repo" ? notGitRepo : diffs
    },
    move: async ({ environmentId, side, paths }, { experimental_signal: signal }) => {
      const workspace = await resolveWorkspace(sdk, environmentId, signal)
      if (workspace.outcome !== "available") return workspace
      const moved = await host.call(
        "move",
        { cwd: workspace.cwd, side, paths },
        { hostId: workspace.hostId, signal },
      )
      // bb reports the change of the index too, but later; the lists follow the key press at once.
      if (moved.outcome === "moved") invalidate([toChangesTag(environmentId)])
      return moved.outcome === "not_git_repo" ? notGitRepo : moved
    },
    lastCommit: async ({ environmentId }, { experimental_signal: signal }) => {
      const workspace = await resolveWorkspace(sdk, environmentId, signal)
      if (workspace.outcome !== "available") return workspace
      const last = await host.call(
        "lastCommit",
        { cwd: workspace.cwd },
        { hostId: workspace.hostId, signal },
      )
      return last.outcome === "not_git_repo" ? notGitRepo : last
    },
    commit: async ({ environmentId, message, amendOf }, { experimental_signal: signal }) => {
      const workspace = await resolveWorkspace(sdk, environmentId, signal)
      if (workspace.outcome !== "available") return workspace
      const committed = await host.call(
        "commit",
        { cwd: workspace.cwd, message, amendOf },
        // Hooks may run a test suite: the most the SDK allows, rather than its 30 seconds.
        { hostId: workspace.hostId, signal, timeoutMs: maxCommitMs },
      )
      // The lists and the last commit follow the commit at once, before bb reports the change.
      if (committed.outcome === "committed") invalidate([toChangesTag(environmentId)])
      return committed.outcome === "not_git_repo" ? notGitRepo : committed
    },
  }
}
