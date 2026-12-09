import { describe, expect, test } from "vitest"

import {
  chooseOtherLayout,
  type ChosenLayout,
  keepChosenLayout,
  resolveLayout,
  toFittingLayout,
} from "./layout"

describe("toFittingLayout", () => {
  test("fits the tall layout to a side panel", () => {
    expect(toFittingLayout(600, 900)).toBe("tall")
  })

  test("fits the tall layout to a panel just short of 1.25 times as wide as high", () => {
    expect(toFittingLayout(999, 800)).toBe("tall")
  })

  test("fits the wide layout to a panel 1.25 times as wide as high", () => {
    expect(toFittingLayout(1000, 800)).toBe("wide")
  })

  test("fits the wide layout to a full-screen panel", () => {
    expect(toFittingLayout(1440, 800)).toBe("wide")
  })
})

describe("choosing a layout", () => {
  test("shows the fitting layout until the user switches", () => {
    expect(resolveLayout("tall", null)).toBe("tall")
  })

  test("shows the tall layout before the tab is measured", () => {
    expect(resolveLayout(null, null)).toBe("tall")
  })

  test("switches to the layout other than the one shown", () => {
    const chosen = chooseOtherLayout("tall", null)
    expect(resolveLayout("tall", chosen)).toBe("wide")
    expect(resolveLayout("tall", chooseOtherLayout("tall", chosen))).toBe("tall")
  })

  test("keeps the choice before the tab is measured", () => {
    const chosen: ChosenLayout = { layout: "wide", fitting: "tall" }
    expect(keepChosenLayout(chosen, null)).toBe(chosen)
  })

  test("discards the choice once another layout fits, even when the tab returns to its earlier shape", () => {
    let chosen: ChosenLayout | null = chooseOtherLayout("tall", null)
    chosen = keepChosenLayout(chosen, "wide")
    expect(resolveLayout("wide", chosen)).toBe("wide")
    chosen = keepChosenLayout(chosen, "tall")
    expect(resolveLayout("tall", chosen)).toBe("tall")
  })
})
