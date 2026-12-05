import { describe, expect, test, vi } from "vitest"

import { focusSieve, registerFocusTarget } from "./focus"

describe("focusSieve", () => {
  test("focuses the tab of the command's thread among several", () => {
    const focusA = vi.fn(() => true)
    const focusB = vi.fn(() => true)
    const unregisterA = registerFocusTarget("thread-a", focusA)
    const unregisterB = registerFocusTarget("thread-b", focusB)
    expect(focusSieve("thread-a")).toBe(true)
    unregisterB()
    expect(focusSieve("thread-a")).toBe(true)
    expect(focusSieve("thread-b")).toBe(false)
    expect({ a: focusA.mock.calls.length, b: focusB.mock.calls.length }).toEqual({ a: 2, b: 0 })
    unregisterA()
  })

  test("keeps a newer registration of a thread when an older one is removed", () => {
    const older = vi.fn(() => true)
    const newer = vi.fn(() => true)
    const unregisterOlder = registerFocusTarget("thread", older)
    const unregisterNewer = registerFocusTarget("thread", newer)
    unregisterOlder()
    expect(focusSieve("thread")).toBe(true)
    expect({ older: older.mock.calls.length, newer: newer.mock.calls.length }).toEqual({
      older: 0,
      newer: 1,
    })
    unregisterNewer()
  })

  test("reports a tab that did not take the focus", () => {
    const focus = vi.fn(() => false)
    const unregister = registerFocusTarget("thread", focus)
    expect(focusSieve("thread")).toBe(false)
    expect(focus).toHaveBeenCalledOnce()
    unregister()
  })

  test("reports a thread without a shown tab", () => {
    expect(focusSieve("thread-none")).toBe(false)
  })
})
