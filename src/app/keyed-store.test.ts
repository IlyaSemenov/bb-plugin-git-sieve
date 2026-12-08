import { describe, expect, test, vi } from "vitest"

import { createKeyedStore } from "./keyed-store"

describe("createKeyedStore", () => {
  test("starts each key with its own initial state, read once", () => {
    const createInitial = vi.fn((key: string) => ({ key, count: 0 }))
    const store = createKeyedStore(createInitial)
    const first = store.get("a")
    expect({ first, same: store.get("a") === first, other: store.get("b").key }).toEqual({
      first: { key: "a", count: 0 },
      same: true,
      other: "b",
    })
    expect(createInitial).toHaveBeenCalledTimes(2)
  })

  test("changes the state of one key and notifies only its listeners", () => {
    const store = createKeyedStore(() => ({ count: 0 }))
    const changed = vi.fn()
    const other = vi.fn()
    const stop1 = store.subscribe("changed", changed)
    const stop2 = store.subscribe("other", other)
    const previous = store.update("changed", ({ count }) => ({ count: count + 1 }))
    expect({
      previous,
      changed: store.get("changed").count,
      untouched: store.get("other").count,
      notifications: [changed.mock.calls.length, other.mock.calls.length],
    }).toEqual({ previous: { count: 0 }, changed: 1, untouched: 0, notifications: [1, 0] })
    stop1()
    stop2()
  })

  test("notifies nobody when nothing changes", () => {
    const store = createKeyedStore(() => ({ count: 0 }))
    const listener = vi.fn()
    const stop = store.subscribe("same", listener)
    const results = [
      store.update("same", () => ({})),
      store.update("same", ({ count }) => ({ count })),
    ]
    expect(results).toEqual([null, null])
    expect(listener).not.toHaveBeenCalled()
    stop()
  })

  test("stops notifying a listener that stopped", () => {
    const store = createKeyedStore(() => ({ count: 0 }))
    const listener = vi.fn()
    store.subscribe("stopped", listener)()
    store.update("stopped", () => ({ count: 1 }))
    expect(listener).not.toHaveBeenCalled()
  })
})
