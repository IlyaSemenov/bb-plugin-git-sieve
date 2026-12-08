import { describe, expect, test, vi } from "vitest"

import { cancelSync, getSyncState, runSync, subscribeSyncState } from "./store"

type SyncResult = Awaited<ReturnType<Parameters<typeof runSync>[2]>>

/** A sync answer that the test settles when it chooses, as a slow push delays it. */
function deferSync() {
  let settle!: (result: SyncResult) => void
  let reject!: (error: Error) => void
  const promise = new Promise<SyncResult>((resolve, fail) => {
    settle = resolve
    reject = fail
  })
  return { send: vi.fn((_runId: string) => promise), settle, reject }
}

describe("runSync", () => {
  test("delivers a cancel to a tab that mounted again during the command", async () => {
    const sync = deferSync()
    const stopUnmounted = subscribeSyncState("run-1", () => {})
    const running = runSync("run-1", "push", sync.send)
    stopUnmounted()
    const remounted = vi.fn()
    const stopRemounted = subscribeSyncState("run-1", remounted)
    const during = getSyncState("run-1").running
    sync.settle({ outcome: "canceled" })
    await running
    expect({ during, after: getSyncState("run-1") }).toEqual({
      during: { command: "push", runId: sync.send.mock.calls[0]?.[0] },
      after: { running: null, error: null, notice: { text: "Canceled" } },
    })
    expect(remounted).toHaveBeenCalled()
    stopRemounted()
  })

  test("shows git's output when git refuses the command", async () => {
    const sync = deferSync()
    const running = runSync("run-2", "push", sync.send)
    sync.settle({ outcome: "failed", message: "! [rejected] main -> main (fetch first)" })
    await running
    expect(getSyncState("run-2")).toMatchObject({
      running: null,
      error: {
        command: "push",
        message: "! [rejected] main -> main (fetch first)",
        isOutcomeUnknown: false,
      },
    })
  })

  test("says that a command whose answer was lost may have run", async () => {
    const sync = deferSync()
    const running = runSync("run-3", "push", sync.send)
    sync.reject(new Error("Connection lost."))
    await running
    expect(getSyncState("run-3").error).toEqual({
      command: "push",
      message: "Connection lost. Check the repository before you try again: git push may have run.",
      isOutcomeUnknown: true,
    })
  })
})

describe("cancelSync", () => {
  test("sends the active run id", async () => {
    const sync = deferSync()
    const running = runSync("cancel-1", "pull", sync.send)
    const send = vi.fn(async (_runId: string) => null)
    await cancelSync("cancel-1", send)
    expect(send).toHaveBeenCalledWith(sync.send.mock.calls[0]?.[0])
    sync.settle({ outcome: "canceled" })
    await running
  })

  test("shows a notice when the cancel request fails", async () => {
    const sync = deferSync()
    const running = runSync("cancel-2", "push", sync.send)
    await cancelSync("cancel-2", async () => {
      throw new Error("Connection lost.")
    })
    expect(getSyncState("cancel-2")).toMatchObject({
      running: { command: "push" },
      error: null,
      notice: { text: "Could not cancel git push" },
    })
    sync.settle({ outcome: "done" })
    await running
  })

  test("replaces the notice of a failed cancel with git's refusal", async () => {
    const sync = deferSync()
    const running = runSync("cancel-4", "push", sync.send)
    await cancelSync("cancel-4", async () => {
      throw new Error("Connection lost.")
    })
    sync.settle({ outcome: "failed", message: "! [rejected] main -> main (fetch first)" })
    await running
    expect(getSyncState("cancel-4")).toMatchObject({
      error: { command: "push", isOutcomeUnknown: false },
      notice: null,
    })
  })

  test("replaces the notice of a failed cancel with a lost answer", async () => {
    const sync = deferSync()
    const running = runSync("cancel-5", "push", sync.send)
    await cancelSync("cancel-5", async () => {
      throw new Error("Connection lost.")
    })
    sync.reject(new Error("Connection lost."))
    await running
    expect(getSyncState("cancel-5")).toMatchObject({
      running: null,
      error: { command: "push", isOutcomeUnknown: true },
      notice: null,
    })
  })

  test("keeps the result of a command that ended before its cancel request failed", async () => {
    const sync = deferSync()
    const running = runSync("cancel-3", "push", sync.send)
    let failCancel!: (error: Error) => void
    const canceling = cancelSync(
      "cancel-3",
      () => new Promise((_resolve, reject) => (failCancel = reject)),
    )
    sync.settle({ outcome: "done" })
    await running
    failCancel(new Error("Connection lost."))
    await canceling
    expect(getSyncState("cancel-3").notice).toEqual({ text: "Pushed" })
  })
})
