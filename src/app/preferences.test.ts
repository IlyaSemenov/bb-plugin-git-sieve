import { afterEach, describe, expect, test, vi } from "vitest"

import {
  clampShare,
  defaultDiffFontSize,
  defaultListsShare,
  defaultUnstagedShare,
  defaultWideListsShare,
  parsePreferences,
  shareBounds,
  toZoomedFontSize,
} from "./preferences"

const defaults = {
  wrap: true,
  split: false,
  lineNumbers: true,
  listsShare: defaultListsShare,
  unstagedShare: defaultUnstagedShare,
  wideListsShare: defaultWideListsShare,
  diffFontSize: defaultDiffFontSize,
}

describe("parsePreferences", () => {
  /** Reads `stored` values as the storage holds them, each as JSON under its name. */
  const readFrom = (stored: Record<string, unknown>) => (name: string) =>
    name in stored ? JSON.stringify(stored[name]) : null

  test("gives the defaults when nothing is stored", () => {
    expect(parsePreferences(() => null)).toEqual(defaults)
  })

  test("reads stored preferences", () => {
    const stored = {
      wrap: false,
      split: true,
      lineNumbers: false,
      listsShare: 0.6,
      unstagedShare: 0.3,
      wideListsShare: 0.4,
      diffFontSize: 15,
    }
    expect(parsePreferences(readFrom(stored))).toEqual(stored)
  })

  test("replaces each invalid value with its default and keeps the others", () => {
    expect(
      parsePreferences(
        name =>
          ({
            wrap: '"yes"',
            split: "true",
            lineNumbers: "{",
            listsShare: "2",
            unstagedShare: "0.1",
            wideListsShare: "0.9",
            diffFontSize: "12.5",
          })[name],
      ),
    ).toEqual({ ...defaults, split: true })
  })

  test.each([9, 19])(
    "replaces a stored diff font size of %d beyond its bounds with the default",
    size => {
      expect(parsePreferences(readFrom({ split: true, diffFontSize: size }))).toEqual({
        ...defaults,
        split: true,
      })
    },
  )

  test("gives the default of a value that the storage refuses to read", () => {
    expect(
      parsePreferences(name => {
        if (name === "wrap") throw new Error("denied")
        return name === "split" ? "true" : null
      }),
    ).toEqual({ ...defaults, split: true })
  })
})

describe("clampShare", () => {
  test("keeps a share within its bounds", () => {
    expect([clampShare(0), clampShare(0.5), clampShare(1)]).toEqual([
      shareBounds.min,
      0.5,
      shareBounds.max,
    ])
  })
})

describe("toZoomedFontSize", () => {
  test("changes the size by a pixel within its bounds", () => {
    expect([
      toZoomedFontSize(12, "larger"),
      toZoomedFontSize(12, "smaller"),
      toZoomedFontSize(18, "larger"),
      toZoomedFontSize(10, "smaller"),
    ]).toEqual([13, 11, 18, 10])
  })

  test("restores the default size", () => {
    expect(toZoomedFontSize(16, "reset")).toBe(defaultDiffFontSize)
  })
})

describe("updatePreferences", () => {
  /** Imports a fresh instance of the module, as another window of the browser holds. */
  async function openWindow() {
    vi.resetModules()
    return await import("./preferences")
  }

  /** A storage of `stored` items, which refuses to write while `isFull` returns true. */
  function stubStorage(stored: Map<string, string>, isFull = () => false) {
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (isFull()) throw new Error("QuotaExceededError")
        stored.set(key, value)
      },
    })
  }

  const readStored = (stored: Map<string, string>) =>
    parsePreferences(name => stored.get(`git-sieve:${name}`) ?? null)

  /** Stubs the window's events, and returns a function that fires a `storage` event of `key`, as a change in another window does. */
  function stubWindowEvents() {
    const events = new EventTarget()
    vi.stubGlobal("addEventListener", events.addEventListener.bind(events))
    vi.stubGlobal("removeEventListener", events.removeEventListener.bind(events))
    return (key: string, newValue: string | null) =>
      events.dispatchEvent(Object.assign(new Event("storage"), { key, newValue }))
  }

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  test("keeps the changes of windows that both read the preferences before either stored", async () => {
    const stored = new Map<string, string>()
    stubStorage(stored)
    const window1 = await openWindow()
    const window2 = await openWindow()
    window1.getPreferences()
    window2.getPreferences()
    window1.toggleDiffView("split")
    window2.updatePreferences({ listsShare: 0.6 })
    expect(readStored(stored)).toEqual({ ...defaults, split: true, listsShare: 0.6 })
  })

  test("keeps the changes that the storage refused in this window", async () => {
    const stored = new Map<string, string>()
    stubStorage(stored, () => true)
    const preferences = await openWindow()
    preferences.toggleDiffView("wrap")
    preferences.toggleDiffView("lineNumbers")
    expect(preferences.getPreferences()).toEqual({ ...defaults, wrap: false, lineNumbers: false })
  })

  test("takes up a change of another window when a tab starts listening again", async () => {
    const stored = new Map<string, string>()
    stubStorage(stored)
    stubWindowEvents()
    const preferences = await openWindow()
    preferences.subscribePreferences(() => {})()
    expect(preferences.getPreferences().split).toBe(false)
    stored.set("git-sieve:split", "true")
    const stop = preferences.subscribePreferences(() => {})
    expect(preferences.getPreferences().split).toBe(true)
    stop()
  })

  test("reads the storage on a storage event rather than the event's value, which may be older", async () => {
    const stored = new Map<string, string>()
    stubStorage(stored)
    const fireStorage = stubWindowEvents()
    const preferences = await openWindow()
    const listener = vi.fn()
    const stop = preferences.subscribePreferences(listener)
    preferences.toggleDiffView("split")
    fireStorage("git-sieve:split", "false")
    expect({
      split: preferences.getPreferences().split,
      notifications: listener.mock.calls.length,
    }).toEqual({
      split: true,
      notifications: 1,
    })
    stop()
  })

  test("keeps a change that the storage refused over a later change of another window", async () => {
    const stored = new Map<string, string>()
    let isFull = true
    stubStorage(stored, () => isFull)
    const fireStorage = stubWindowEvents()
    const preferences = await openWindow()
    const listener = vi.fn()
    const stop = preferences.subscribePreferences(listener)
    preferences.toggleDiffView("wrap")
    listener.mockClear()
    isFull = false
    stored.set("git-sieve:split", "true")
    fireStorage("git-sieve:split", "true")
    expect({
      preferences: preferences.getPreferences(),
      notifications: listener.mock.calls.length,
    }).toEqual({ preferences: { ...defaults, wrap: false, split: true }, notifications: 1 })
    stop()
  })
})
