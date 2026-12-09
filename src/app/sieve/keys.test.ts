import { describe, expect, test, vi } from "vitest"

import { type TabKeyPress, toTabKeyAction } from "./keys"

// bb provides the key matching at run time; this stands in for it by the key's position on a US layout, which the SDK's own matching covers for other layouts.
vi.mock("@get-bb/plugin-sdk/app", () => ({
  experimental_matchesShortcutKey: (event: { code: string }, key: string) =>
    event.code === `Key${key.toUpperCase()}`,
}))

const press = (overrides: Partial<TabKeyPress>): TabKeyPress => ({
  key: "a",
  code: "KeyA",
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  repeat: false,
  ...overrides,
})

describe("toTabKeyAction", () => {
  test.each([
    ["⌘Enter", press({ key: "Enter", code: "Enter", metaKey: true }), { kind: "commit" }],
    ["Ctrl+Enter", press({ key: "Enter", code: "Enter", ctrlKey: true }), { kind: "commit" }],
    [
      "⌘Shift+Enter",
      press({ key: "Enter", code: "Enter", metaKey: true, shiftKey: true }),
      { kind: "commit" },
    ],
    ["W", press({ key: "w", code: "KeyW" }), { kind: "view", option: "wrap" }],
    ["U", press({ key: "u", code: "KeyU" }), { kind: "view", option: "split" }],
    ["L", press({ key: "l", code: "KeyL" }), { kind: "view", option: "lineNumbers" }],
    ["W on a Russian layout", press({ key: "ц", code: "KeyW" }), { kind: "view", option: "wrap" }],
    ["F", press({ key: "f", code: "KeyF" }), { kind: "layout" }],
    ["-", press({ key: "-", code: "Minus" }), { kind: "zoom", zoom: "smaller" }],
    ["=", press({ key: "=", code: "Equal" }), { kind: "zoom", zoom: "larger" }],
    ["+", press({ key: "+", code: "Equal", shiftKey: true }), { kind: "zoom", zoom: "larger" }],
    ["0", press({ key: "0", code: "Digit0" }), { kind: "zoom", zoom: "reset" }],
    ["Space", press({ key: " ", code: "Space" }), { kind: "scroll", direction: 1 }],
    [
      "Shift+Space",
      press({ key: " ", code: "Space", shiftKey: true }),
      { kind: "scroll", direction: -1 },
    ],
    ["Page Down", press({ key: "PageDown", code: "PageDown" }), { kind: "scroll", direction: 1 }],
    ["Page Up", press({ key: "PageUp", code: "PageUp" }), { kind: "scroll", direction: -1 }],
  ])("%s", (_, keyPress, action) => {
    expect(toTabKeyAction(keyPress)).toEqual(action)
  })

  test.each([
    ["Enter, which the lists take", press({ key: "Enter", code: "Enter" })],
    ["⌘Alt+Enter", press({ key: "Enter", code: "Enter", metaKey: true, altKey: true })],
    ["⌘W", press({ key: "w", code: "KeyW", metaKey: true })],
    ["Alt+F, which may be bb's full screen", press({ key: "ƒ", code: "KeyF", altKey: true })],
    ["O, which the lists take", press({ key: "o", code: "KeyO" })],
  ])("leaves %s", (_, keyPress) => {
    expect(toTabKeyAction(keyPress)).toBeNull()
  })

  test.each([
    ["⌘Enter", press({ key: "Enter", code: "Enter", metaKey: true, repeat: true })],
    ["W", press({ key: "w", code: "KeyW", repeat: true })],
    ["F", press({ key: "f", code: "KeyF", repeat: true })],
  ])("acts once on a held %s", (_, keyPress) => {
    expect(toTabKeyAction(keyPress)).toBeNull()
  })

  test.each([
    ["=", press({ key: "=", code: "Equal", repeat: true }), { kind: "zoom", zoom: "larger" }],
    ["Space", press({ key: " ", code: "Space", repeat: true }), { kind: "scroll", direction: 1 }],
  ])("repeats a held %s", (_, keyPress, action) => {
    expect(toTabKeyAction(keyPress)).toEqual(action)
  })
})
