import type {
  BbPluginApi,
  ExperimentalHostClient,
  ExperimentalPluginRpcHandlerContext,
} from "@get-bb/plugin-sdk"
import { describe, expect, test, vi } from "vitest"

import type { hostContract } from "../contracts/host"
import { toChangesTag } from "../contracts/server"

import { createGitHandlers } from "./git-handlers"

const context: ExperimentalPluginRpcHandlerContext = {
  experimental_caller: { kind: "client" },
  experimental_signal: new AbortController().signal,
}

/** The environments that the fake SDK knows, by id. */
const environments = {
  remote: { hostId: "host_remote", path: "/home/user/remote", isGitRepo: true },
  local: { hostId: "host_local", path: "/Users/user/local", isGitRepo: true },
  pathless: { hostId: "host_local", path: null, isGitRepo: true },
  plain: { hostId: "host_local", path: "/Users/user/plain", isGitRepo: false },
}

function createHandlers(
  call: ExperimentalHostClient<typeof hostContract>["call"],
  invalidate: (tags: readonly string[]) => void = () => {},
) {
  const sdk = {
    environments: {
      get: async ({ environmentId }: { environmentId: keyof typeof environments }) =>
        environments[environmentId],
    },
  } as unknown as BbPluginApi["sdk"]
  const host = { call } as ExperimentalHostClient<typeof hostContract>
  return createGitHandlers(sdk, host, invalidate)
}

describe("createGitHandlers", () => {
  test("reads the status on the environment's host and directory", async () => {
    const call = vi.fn(async () => ({
      outcome: "available" as const,
      workspacePrefix: "",
      stagedCount: 0,
      unstaged: [],
      staged: [],
      truncated: false,
    }))
    const handlers = createHandlers(call as never)
    expect(await handlers.status({ environmentId: "remote" }, context)).toEqual({
      outcome: "available",
      workspacePrefix: "",
      stagedCount: 0,
      unstaged: [],
      staged: [],
      truncated: false,
    })
    expect(call).toHaveBeenCalledWith(
      "status",
      { cwd: "/home/user/remote" },
      { hostId: "host_remote", signal: context.experimental_signal },
    )
  })

  test("reads diffs on the environment's host and directory", async () => {
    const call = vi.fn(async () => ({ outcome: "available" as const, files: [], truncated: false }))
    const handlers = createHandlers(call as never)
    await handlers.diff({ environmentId: "local", side: "staged", paths: ["src"] }, context)
    expect(call).toHaveBeenCalledWith(
      "diff",
      { cwd: "/Users/user/local", side: "staged", paths: ["src"] },
      { hostId: "host_local", signal: context.experimental_signal },
    )
  })

  test("reads the texts of a file on the environment's host and directory", async () => {
    const result = { outcome: "unavailable" as const, message: "The file is too large." }
    const call = vi.fn(async () => result)
    const handlers = createHandlers(call as never)
    expect(
      await handlers.fileTexts({ environmentId: "local", side: "staged", path: "a" }, context),
    ).toEqual(result)
    expect(call).toHaveBeenCalledWith(
      "fileTexts",
      { cwd: "/Users/user/local", side: "staged", path: "a" },
      { hostId: "host_local", signal: context.experimental_signal },
    )
  })

  test("moves changes on the environment's host and refreshes its changes", async () => {
    const call = vi.fn(async () => ({ outcome: "moved" as const }))
    const invalidate = vi.fn()
    const handlers = createHandlers(call as never, invalidate)
    expect(
      await handlers.move({ environmentId: "remote", side: "unstaged", paths: ["a"] }, context),
    ).toEqual({ outcome: "moved" })
    expect(call).toHaveBeenCalledWith(
      "move",
      { cwd: "/home/user/remote", side: "unstaged", paths: ["a"] },
      { hostId: "host_remote", signal: context.experimental_signal },
    )
    expect(invalidate).toHaveBeenCalledWith([toChangesTag("remote")])
  })

  test("passes on a move that git refused, refreshing nothing", async () => {
    const failed = { outcome: "failed" as const, message: "index.lock exists" }
    const invalidate = vi.fn()
    const handlers = createHandlers((async () => failed) as never, invalidate)
    expect(
      await handlers.move({ environmentId: "local", side: "staged", paths: ["a"] }, context),
    ).toEqual(failed)
    expect(invalidate).not.toHaveBeenCalled()
  })

  test("reads the last commit on the environment's host", async () => {
    const last = { outcome: "available" as const, commit: { sha: "abc", message: "First" } }
    const call = vi.fn(async () => last)
    const handlers = createHandlers(call as never)
    expect(await handlers.lastCommit({ environmentId: "remote" }, context)).toEqual(last)
    expect(call).toHaveBeenCalledWith(
      "lastCommit",
      { cwd: "/home/user/remote" },
      { hostId: "host_remote", signal: context.experimental_signal },
    )
  })

  test("commits on the environment's host and refreshes its changes", async () => {
    const committed = { outcome: "committed" as const }
    const call = vi.fn(async () => committed)
    const invalidate = vi.fn()
    const handlers = createHandlers(call as never, invalidate)
    expect(
      await handlers.commit({ environmentId: "remote", message: "Add a", amendOf: "abc" }, context),
    ).toEqual(committed)
    expect(call).toHaveBeenCalledWith(
      "commit",
      { cwd: "/home/user/remote", message: "Add a", amendOf: "abc" },
      { hostId: "host_remote", signal: context.experimental_signal, timeoutMs: 30 * 60 * 1000 },
    )
    expect(invalidate).toHaveBeenCalledWith([toChangesTag("remote")])
  })

  test("passes on a commit that git refused, refreshing nothing", async () => {
    const failed = { outcome: "failed" as const, message: "lint: 2 problems" }
    const invalidate = vi.fn()
    const handlers = createHandlers((async () => failed) as never, invalidate)
    expect(
      await handlers.commit({ environmentId: "local", message: "Add a", amendOf: null }, context),
    ).toEqual(failed)
    expect(invalidate).not.toHaveBeenCalled()
  })

  test("runs a sync command on the environment's host and refreshes its changes", async () => {
    const call = vi.fn(async () => ({ outcome: "done" as const }))
    const invalidate = vi.fn()
    const handlers = createHandlers(call as never, invalidate)
    expect(
      await handlers.sync(
        {
          environmentId: "remote",
          request: {
            command: "push",
            forceWithLease: true,
            destination: { remote: "fork", setUpstream: true },
          },
          runId: "run",
        },
        context,
      ),
    ).toEqual({ outcome: "done" })
    expect(call).toHaveBeenCalledWith(
      "sync",
      {
        cwd: "/home/user/remote",
        request: {
          command: "push",
          forceWithLease: true,
          destination: { remote: "fork", setUpstream: true },
        },
      },
      { hostId: "host_remote", signal: expect.any(AbortSignal), timeoutMs: 30 * 60 * 1000 },
    )
    expect(invalidate).toHaveBeenCalledWith([toChangesTag("remote")])
  })

  test("refreshes the changes after a sync command that git refused, which may have changed them", async () => {
    const failed = {
      outcome: "failed" as const,
      message: "CONFLICT (content): Merge conflict in a",
    }
    const invalidate = vi.fn()
    const call = vi.fn(async () => failed)
    const handlers = createHandlers(call as never, invalidate)
    const request = { command: "pull", reconcile: "rebase" } as const
    expect(await handlers.sync({ environmentId: "local", request, runId: "run" }, context)).toEqual(
      failed,
    )
    expect(call).toHaveBeenCalledWith(
      "sync",
      expect.objectContaining({ request }),
      expect.anything(),
    )
    expect(invalidate).toHaveBeenCalledWith([toChangesTag("local")])
  })

  test("stops the sync command of the canceled run, and leaves other runs of its environment", async () => {
    const signals = new Map<string, AbortSignal>()
    const call = vi.fn(
      (
        _method: string,
        { request }: { request: { command: string } },
        { signal }: { signal: AbortSignal },
      ) => {
        signals.set(request.command, signal)
        return new Promise((_resolve, reject) =>
          signal.addEventListener("abort", () => reject(new Error("The call was canceled."))),
        )
      },
    )
    const handlers = createHandlers(call as never)
    const canceled = handlers.sync(
      { environmentId: "remote", request: { command: "fetch" }, runId: "1" },
      context,
    )
    void handlers.sync(
      {
        environmentId: "remote",
        request: { command: "push", forceWithLease: false, destination: null },
        runId: "2",
      },
      context,
    )
    await vi.waitFor(() => expect(signals.size).toBe(2))
    expect(await handlers.cancelSync({ runId: "1" }, context)).toBeNull()
    expect(await canceled).toEqual({ outcome: "canceled" })
    expect(signals.get("push")?.aborted).toBe(false)
  })

  test("does not start a sync command canceled while its environment loads", async () => {
    const call = vi.fn()
    const handlers = createHandlers(call as never)
    const canceled = handlers.sync(
      {
        environmentId: "remote",
        request: { command: "push", forceWithLease: false, destination: null },
        runId: "1",
      },
      context,
    )
    // Before the environment loads.
    await handlers.cancelSync({ runId: "1" }, context)
    expect(await canceled).toEqual({ outcome: "canceled" })
    expect(call).not.toHaveBeenCalled()
  })

  test.each([
    ["pathless", "The environment has no workspace directory."],
    ["plain", "The environment's workspace is not a git repository."],
  ])("does not call the host for a %s environment", async (environmentId, message) => {
    const call = vi.fn()
    const handlers = createHandlers(call as never)
    const notApplicable = { outcome: "not_applicable", message }
    expect(await handlers.status({ environmentId }, context)).toEqual(notApplicable)
    expect(await handlers.diff({ environmentId, side: "unstaged", paths: ["a"] }, context)).toEqual(
      notApplicable,
    )
    expect(await handlers.move({ environmentId, side: "unstaged", paths: ["a"] }, context)).toEqual(
      notApplicable,
    )
    expect(await handlers.lastCommit({ environmentId }, context)).toEqual(notApplicable)
    expect(
      await handlers.commit({ environmentId, message: "Add a", amendOf: null }, context),
    ).toEqual(notApplicable)
    expect(
      await handlers.sync({ environmentId, request: { command: "fetch" }, runId: "run" }, context),
    ).toEqual(notApplicable)
    expect(call).not.toHaveBeenCalled()
  })

  test("reports a workspace that the host finds outside a repository as not applicable", async () => {
    const handlers = createHandlers((async () => ({ outcome: "not_git_repo" })) as never)
    expect(await handlers.status({ environmentId: "local" }, context)).toMatchObject({
      outcome: "not_applicable",
    })
    expect(
      await handlers.diff({ environmentId: "local", side: "unstaged", paths: ["a"] }, context),
    ).toMatchObject({
      outcome: "not_applicable",
    })
  })

  test("rejects with the host's failure", async () => {
    const handlers = createHandlers((async () =>
      Promise.reject(new Error("host_remote is offline"))) as never)
    await expect(handlers.status({ environmentId: "remote" }, context)).rejects.toThrow(
      "host_remote is offline",
    )
  })
})
