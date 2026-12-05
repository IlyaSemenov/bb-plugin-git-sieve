import { describe, expect, test } from "vitest"

import { createRenamePicker, quoteGitPath } from "./rename-patch"

describe("quoteGitPath", () => {
  test("keeps a path without special characters, including spaces and non-ASCII letters", () => {
    expect(quoteGitPath("dir/read me ü.md")).toBe("dir/read me ü.md")
  })

  test("quotes a path with a quote, a backslash, or a control character", () => {
    expect(quoteGitPath('a"b\\c\td\x01')).toBe('"a\\"b\\\\c\\td\\001"')
  })
})

describe("createRenamePicker", () => {
  const rename = "diff --git a/p/q b/p\nsimilarity index 100%\nrename from p/q\nrename to p\n"
  const deletion =
    "diff --git a/p/other b/p/other\ndeleted file mode 100644\n--- a/p/other\n+++ /dev/null\n@@ -1 +0,0 @@\n-other\n"

  /** Feeds `patch` to a picker of the rename `p/q` to `p` in chunks of `chunkBytes`, and returns the pick. */
  function pick(patch: string, { chunkBytes = Infinity, maxBytes = 1024 } = {}) {
    const picker = createRenamePicker("p/q", "p", maxBytes)
    const bytes = Buffer.from(patch)
    for (let start = 0; start < bytes.length; start += chunkBytes) {
      if (!picker.push(bytes.subarray(start, start + chunkBytes))) break
    }
    return picker.end()
  }

  test("picks the section of the rename among other files", () => {
    expect(pick(`${deletion}${rename}${deletion}`)).toEqual({ outcome: "patch", patch: rename })
  })

  test("picks the same section from output that arrives byte by byte", () => {
    expect(pick(`${deletion}${rename}${deletion}`, { chunkBytes: 1 })).toEqual({
      outcome: "patch",
      patch: rename,
    })
  })

  test("stops reading at the section after the rename", () => {
    const picker = createRenamePicker("p/q", "p", 1024)
    expect(picker.push(Buffer.from(rename))).toBe(true)
    expect(picker.push(Buffer.from(deletion))).toBe(false)
  })

  test("keeps a line that holds a header after a carriage return or a line separator", () => {
    const edited = `${rename}--- a/p/q\n+++ b/p\n@@ -1 +1 @@\n-old\n+new\rdiff --git a/x b/x\u2028diff --git a/y b/y\n`
    expect(pick(`${deletion}${edited}`)).toEqual({ outcome: "patch", patch: edited })
  })

  test("ignores another file larger than the budget", () => {
    const large = `${deletion}${"-other\n".repeat(1000)}`
    expect(pick(`${large}${rename}`, { maxBytes: rename.length })).toEqual({
      outcome: "patch",
      patch: rename,
    })
  })

  test("leaves the next file's header out of the budget", () => {
    const next = `diff --git a/p/${"long".repeat(100)} b/p/${"long".repeat(100)}\n`
    for (const chunkBytes of [Infinity, 1]) {
      expect(pick(`${rename}${next}`, { chunkBytes, maxBytes: rename.length })).toEqual({
        outcome: "patch",
        patch: rename,
      })
    }
  })

  test("reports a rename without changes larger than the budget", () => {
    expect(pick(rename, { maxBytes: rename.length - 1 })).toEqual({ outcome: "too_large" })
  })

  test("reports a rename larger than the budget", () => {
    const edited = `${rename}--- a/p/q\n+++ b/p\n@@ -1 +1 @@\n-old\n+new\n`
    expect(pick(edited, { maxBytes: rename.length + 1 })).toEqual({ outcome: "too_large" })
  })

  test("finds nothing when git did not pair the paths", () => {
    expect(pick(deletion)).toEqual({ outcome: "missing" })
  })

  test("finds nothing in a rename's content that reads like its header", () => {
    const other =
      "diff --git a/x b/y\n--- a/x\n+++ b/y\n@@ -1 +1,2 @@\n+rename from p/q\n+rename to p\n"
    expect(pick(other)).toEqual({ outcome: "missing" })
  })
})
