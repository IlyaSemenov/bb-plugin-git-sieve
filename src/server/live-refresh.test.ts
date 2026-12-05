import type { BbPluginApi } from "@get-bb/plugin-sdk"
import { afterEach, describe, expect, test, vi } from "vitest"

import { serverContract } from "../contracts/server"

import { pollIntervalMs, refreshOnWorkspaceChanges } from "./live-refresh"
import { defineSettings } from "./settings"

type Read = { input: unknown } | { key: string }

/** Starts the refresh with a fake bb and settings, and returns its event callbacks, watch producer, calls, and a way to change the setting. */
async function startRefresh(
  stored: { pollWhileOpen?: boolean } | "unreadable" = {},
  /** Receives the event of each subscription, which a failed start cannot return. */
  subscribedEvents: string[] = [],
) {
  const callbacks: Record<string, (event: { id?: string; changes: readonly string[] }) => void> = {}
  const unsubscribes: Record<string, ReturnType<typeof vi.fn>> = {}
  const producers: Record<string, (read: Read, signal: AbortSignal) => void> = {}
  const disposers: (() => void)[] = []
  const bb = {
    sdk: {
      subscribe: vi.fn(({ event, callback }) => {
        subscribedEvents.push(event)
        callbacks[event] = callback
        unsubscribes[event] = vi.fn()
        return unsubscribes[event]
      }),
    },
    rpc: {
      experimental_invalidate: vi.fn(),
      experimental_invalidateAll: vi.fn(),
      experimental_whileWatched: vi.fn((method: string, producer) => {
        producers[method] = producer
      }),
    },
    onDispose: (hook: () => void) => disposers.push(hook),
  }
  const settingsListeners: ((next: { pollWhileOpen: boolean }) => void)[] = []
  // The real descriptors, so that their defaults apply where nothing is stored.
  const settings = defineSettings({
    settings: {
      define: (descriptors: Record<string, { default?: unknown }>) => ({
        get: async () => {
          if (stored === "unreadable") throw new Error("The settings could not be read.")
          return { pollWhileOpen: stored.pollWhileOpen ?? descriptors.pollWhileOpen!.default }
        },
        onChange: (listener: (next: { pollWhileOpen: boolean }) => void) =>
          settingsListeners.push(listener),
      }),
    },
  } as unknown as Pick<BbPluginApi, "settings">)
  await refreshOnWorkspaceChanges(bb as unknown as BbPluginApi, settings)
  return {
    setPollWhileOpen: (value: boolean) =>
      settingsListeners.forEach(listener => listener({ pollWhileOpen: value })),
    callbacks,
    producers,
    rpc: bb.rpc,
    unsubscribes,
    dispose: () => disposers.forEach(hook => hook()),
  }
}

/** The tags of the status and diff reads of `environmentId`, as their contract declares them. */
function toReadTags(environmentId: string) {
  return {
    status: serverContract.status.tags!({ environmentId }, undefined as never),
    diff: serverContract.diff.tags!(
      { environmentId, side: "unstaged", paths: ["a"] },
      undefined as never,
    ),
  }
}

/** Whether the tags that `invalidate` received overlap `tags`. */
function isRefreshed(invalidate: ReturnType<typeof vi.fn>, tags: readonly string[]) {
  return invalidate.mock.calls.some(([invalidated]) =>
    (invalidated as string[]).some(tag => tags.includes(tag)),
  )
}

describe("refreshOnWorkspaceChanges", () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  test("refreshes the status and diff reads of an environment whose workspace changed", async () => {
    const { callbacks, rpc } = await startRefresh()
    callbacks["environment:changed"]!({ id: "changed", changes: ["work-status-changed"] })
    const changed = toReadTags("changed")
    const other = toReadTags("other")
    expect({
      status: isRefreshed(rpc.experimental_invalidate, changed.status),
      diff: isRefreshed(rpc.experimental_invalidate, changed.diff),
      otherStatus: isRefreshed(rpc.experimental_invalidate, other.status),
      otherDiff: isRefreshed(rpc.experimental_invalidate, other.diff),
    }).toEqual({ status: true, diff: true, otherStatus: false, otherDiff: false })
  })

  test("ignores a change that leaves the workspace as it is", async () => {
    const { callbacks, rpc } = await startRefresh()
    callbacks["environment:changed"]!({ id: "env", changes: ["git-branches-changed"] })
    expect(rpc.experimental_invalidate).not.toHaveBeenCalled()
  })

  describe("polling", () => {
    /** Advances one interval and returns whether it refreshed the reads of `env`. */
    function isRefreshedAfterInterval(rpc: { experimental_invalidate: ReturnType<typeof vi.fn> }) {
      rpc.experimental_invalidate.mockClear()
      vi.advanceTimersByTime(pollIntervalMs)
      return isRefreshed(rpc.experimental_invalidate, toReadTags("env").diff)
    }

    test("does not poll by default", async () => {
      vi.useFakeTimers()
      const { producers, rpc } = await startRefresh()
      producers.status!({ input: { environmentId: "env" } }, new AbortController().signal)
      expect(isRefreshedAfterInterval(rpc)).toBe(false)
    })

    test("refreshes a watched environment periodically until it is unwatched", async () => {
      vi.useFakeTimers()
      const { producers, rpc } = await startRefresh({ pollWhileOpen: true })
      const watch = new AbortController()
      producers.status!({ input: { environmentId: "env" } }, watch.signal)
      expect([isRefreshedAfterInterval(rpc), isRefreshedAfterInterval(rpc)]).toEqual([true, true])
      watch.abort()
      expect(isRefreshedAfterInterval(rpc)).toBe(false)
    })

    test("follows the setting while an environment is watched", async () => {
      vi.useFakeTimers()
      const { producers, rpc, setPollWhileOpen } = await startRefresh()
      producers.status!({ input: { environmentId: "env" } }, new AbortController().signal)
      setPollWhileOpen(true)
      expect(isRefreshedAfterInterval(rpc)).toBe(true)
      setPollWhileOpen(false)
      expect(isRefreshedAfterInterval(rpc)).toBe(false)
    })
  })

  test("refreshes every read when a host reconnects", async () => {
    const { callbacks, rpc } = await startRefresh()
    callbacks["host:changed"]!({ id: "host", changes: ["host-disconnected"] })
    expect(rpc.experimental_invalidateAll).not.toHaveBeenCalled()
    callbacks["host:changed"]!({ id: "host", changes: ["host-connected"] })
    expect(rpc.experimental_invalidateAll).toHaveBeenCalledOnce()
  })

  test("rejects when the settings cannot be read, leaving nothing subscribed", async () => {
    const subscribedEvents: string[] = []
    await expect(startRefresh("unreadable", subscribedEvents)).rejects.toThrow(
      "The settings could not be read.",
    )
    expect(subscribedEvents).toEqual([])
  })

  test("ends both subscriptions on dispose", async () => {
    const { unsubscribes, dispose } = await startRefresh()
    dispose()
    expect({
      environments: unsubscribes["environment:changed"]!.mock.calls.length,
      hosts: unsubscribes["host:changed"]!.mock.calls.length,
    }).toEqual({ environments: 1, hosts: 1 })
  })
})
