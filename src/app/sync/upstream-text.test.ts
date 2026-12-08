import { expect, test } from "vitest"

import { toUpstreamText } from "./upstream-text"

const name = "origin/main"

test.each([
  ["no upstream", null, "Your branch has no upstream branch."],
  [
    "a gone upstream",
    { name, counts: null },
    "Your branch is based on 'origin/main', but the upstream is gone.",
  ],
  [
    "the same commits",
    { name, counts: { ahead: 0, behind: 0 } },
    "Your branch is up to date with 'origin/main'.",
  ],
  [
    "one commit ahead",
    { name, counts: { ahead: 1, behind: 0 } },
    "Your branch is ahead of 'origin/main' by 1 commit.",
  ],
  [
    "commits behind",
    { name, counts: { ahead: 0, behind: 2 } },
    "Your branch is behind 'origin/main' by 2 commits, and can be fast-forwarded.",
  ],
  [
    "diverged branches",
    { name, counts: { ahead: 1, behind: 3 } },
    "Your branch and 'origin/main' have diverged, and have 1 and 3 different commits each, respectively.",
  ],
])("describes %s as git status does", (_case, upstream, text) => {
  expect(toUpstreamText(upstream, false)).toBe(text)
})

test("describes a detached HEAD as git status does", () => {
  expect(toUpstreamText(null, true)).toBe("Not currently on any branch.")
})
