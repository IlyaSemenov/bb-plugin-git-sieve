import { describe, expect, test } from "vitest"

import { type ListKeyPress, toListEnterAction } from "./keys"

describe("toListEnterAction", () => {
  const press = (overrides: Partial<ListKeyPress>): ListKeyPress => ({
    key: "Enter",
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    ...overrides,
  })

  test.each([
    ["Enter", press({}), "move"],
    ["Shift+Enter", press({ shiftKey: true }), "moveAll"],
    ["⌘Enter", press({ metaKey: true }), "commit"],
    ["Ctrl+Enter", press({ ctrlKey: true }), "commit"],
    ["⌘Shift+Enter", press({ metaKey: true, shiftKey: true }), "commit"],
    ["Alt+Enter", press({ altKey: true }), null],
    ["⌘Alt+Enter", press({ metaKey: true, altKey: true }), null],
    ["another key", press({ key: "a" }), null],
  ])("%s", (_, keyPress, action) => {
    expect(toListEnterAction(keyPress)).toBe(action)
  })
})
