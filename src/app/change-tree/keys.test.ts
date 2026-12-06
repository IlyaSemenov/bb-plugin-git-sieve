import { describe, expect, test, vi } from "vitest"

import {
  isPlainClick,
  isSelectAllPress,
  type ListKeyPress,
  type RowClick,
  toListEnterAction,
  toRowClickAction,
} from "./keys"

// bb provides the key matching at run time; this stands in for it by the key's position on a US layout, which the SDK's own matching covers for other layouts.
vi.mock("@get-bb/plugin-sdk/app", () => ({
  experimental_matchesShortcutKey: (event: { code: string }, key: string) =>
    event.code === `Key${key.toUpperCase()}`,
}))

const press = (overrides: Partial<ListKeyPress>): ListKeyPress => ({
  key: "Enter",
  code: "Enter",
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...overrides,
})

describe("toListEnterAction", () => {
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

describe("isSelectAllPress", () => {
  test.each([
    ["⌘A on Apple's systems", press({ key: "a", code: "KeyA", metaKey: true }), true, true],
    ["Ctrl+A elsewhere", press({ key: "a", code: "KeyA", ctrlKey: true }), false, true],
    ["⌘A with Caps Lock", press({ key: "A", code: "KeyA", metaKey: true }), true, true],
    ["Ctrl+A on a Cyrillic layout", press({ key: "ф", code: "KeyA", ctrlKey: true }), false, true],
    ["Ctrl+A on Apple's systems", press({ key: "a", code: "KeyA", ctrlKey: true }), true, false],
    ["⌘A elsewhere", press({ key: "a", code: "KeyA", metaKey: true }), false, false],
    ["Ctrl+⌘A", press({ key: "a", code: "KeyA", metaKey: true, ctrlKey: true }), true, false],
    ["A", press({ key: "a", code: "KeyA" }), true, false],
    ["⌘Shift+A", press({ key: "A", code: "KeyA", metaKey: true, shiftKey: true }), true, false],
    ["⌘Alt+A", press({ key: "a", code: "KeyA", metaKey: true, altKey: true }), true, false],
    ["⌘Enter", press({ metaKey: true }), true, false],
  ])("%s", (_, keyPress, isApple, isSelectAll) => {
    expect(isSelectAllPress(keyPress, isApple)).toBe(isSelectAll)
  })
})

describe("toRowClickAction", () => {
  const click = (overrides: Partial<RowClick>): RowClick => ({
    button: 0,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    ...overrides,
  })

  test.each([
    ["a click", click({}), true, "select"],
    ["a right click", click({ button: 2 }), true, "select"],
    ["Shift+click", click({ shiftKey: true }), true, "extend"],
    ["⌘-click on Apple's systems", click({ metaKey: true }), true, "toggle"],
    [
      "Ctrl+click on Apple's systems, which opens the context menu",
      click({ ctrlKey: true }),
      true,
      null,
    ],
    ["Ctrl+click elsewhere", click({ ctrlKey: true }), false, "toggle"],
    ["⌘-click elsewhere", click({ metaKey: true }), false, null],
    ["⌘-right-click", click({ button: 2, metaKey: true }), true, null],
    ["⌘Shift+click", click({ metaKey: true, shiftKey: true }), true, null],
    ["Alt+click", click({ altKey: true }), true, null],
  ])("%s", (_, rowClick, isApple, action) => {
    expect(toRowClickAction(rowClick, isApple)).toBe(action)
  })

  test("takes a click without modifiers as plain", () => {
    expect(isPlainClick(click({ button: 2 }))).toBe(true)
    expect(isPlainClick(click({ metaKey: true }))).toBe(false)
  })
})
