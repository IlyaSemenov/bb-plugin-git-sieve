import { afterEach, beforeEach, describe, expect, test } from "vitest"

import { toPatchRevision } from "../../contracts/patch-revision"
import { createTestRepository, type TestRepository } from "../testing"

import { maxDiffJsonBytes, readFileDiff } from "./diff"
import { readFileTexts, toFileContents } from "./file-texts"

describe("toFileContents", () => {
  const header = "diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n"

  test("splits the lines of both sides", () => {
    expect(toFileContents(`${header}@@ -1,3 +1,3 @@\n one\n-two\n+2\n three\n`)).toEqual({
      old: "one\ntwo\nthree\n",
      new: "one\n2\nthree\n",
    })
  })

  test("leaves out the newline that a side lacks at its end", () => {
    const marker = "\\ No newline at end of file\n"
    expect([
      toFileContents(`${header}@@ -1 +1 @@\n-one\n${marker}+1\n`),
      toFileContents(`${header}@@ -1 +1 @@\n-one\n+1\n${marker}`),
      toFileContents(`${header}@@ -1,2 +1,2 @@\n-one\n+1\n two\n${marker}`),
    ]).toEqual([
      { old: "one", new: "1\n" },
      { old: "one\n", new: "1" },
      { old: "one\ntwo", new: "1\ntwo" },
    ])
  })

  test("keeps carriage returns", () => {
    expect(toFileContents(`${header}@@ -1,2 +1,2 @@\n one\r\n-two\r\n+2\r\n`)).toEqual({
      old: "one\r\ntwo\r\n",
      new: "one\r\n2\r\n",
    })
  })

  test.each([
    ["without hunks", `${header}Binary files a/a.txt and b/a.txt differ\n`],
    ["of several hunks", `${header}@@ -1 +1 @@\n-a\n+b\n@@ -9 +9 @@\n-c\n+d\n`],
    ["of several files", `${header}@@ -1 +0,0 @@\n-a\n${header}@@ -0,0 +1 @@\n+b\n`],
    ["of a conflict", "diff --cc a.txt\n--- a/a.txt\n+++ b/a.txt\n@@@ -1,1 -1,1 +1,1 @@@\n++a\n"],
  ])("returns null for a patch %s", (_, patch) => {
    expect(toFileContents(patch)).toBeNull()
  })
})

describe("readFileTexts", () => {
  let repository: TestRepository

  beforeEach(() => {
    repository = createTestRepository()
  })

  afterEach(() => {
    repository.remove()
  })

  function commit(files: Record<string, string>) {
    for (const [path, content] of Object.entries(files)) repository.write(path, content)
    repository.git(["add", "."])
    repository.git(["commit", "--quiet", "-m", "initial"])
  }

  /** A file long enough for its diff to hide lines around a change of its first or its last line. */
  const toText = (firstLine: string, lastLine: string) =>
    [firstLine, ...Array.from({ length: 50 }, (_, index) => `line ${index}`), lastLine, ""].join(
      "\n",
    )

  test("reads HEAD and the index of a staged change, and the index and the working tree of an unstaged one", async () => {
    const texts = {
      head: toText("head", "head"),
      index: toText("index", "index"),
      working: toText("working", "working"),
    }
    commit({ "a.txt": texts.head })
    repository.write("a.txt", texts.index)
    repository.git(["add", "."])
    repository.write("a.txt", texts.working)
    const change = { path: "a.txt", kind: "modified" as const }
    expect({
      staged: await readFileTexts(repository.root, "staged", change),
      unstaged: await readFileTexts(repository.root, "unstaged", change),
    }).toEqual({
      staged: {
        outcome: "available",
        revision: expect.any(String),
        texts: {
          old: { path: "a.txt", content: texts.head },
          new: { path: "a.txt", content: texts.index },
        },
      },
      unstaged: {
        outcome: "available",
        revision: expect.any(String),
        texts: {
          old: { path: "a.txt", content: texts.index },
          new: { path: "a.txt", content: texts.working },
        },
      },
    })
  })

  test("names each side of a rename by its own path", async () => {
    const before = toText("one", "two")
    const after = toText("one", "three")
    commit({ "old.txt": before })
    repository.removePath("old.txt")
    repository.write("new.txt", after)
    repository.git(["add", "."])
    expect(
      await readFileTexts(repository.root, "staged", {
        path: "new.txt",
        origPath: "old.txt",
        kind: "renamed",
      }),
    ).toEqual({
      outcome: "available",
      revision: expect.any(String),
      texts: {
        old: { path: "old.txt", content: before },
        new: { path: "new.txt", content: after },
      },
    })
  })

  test("has the revision of the file's patch until the file changes", async () => {
    commit({ "a.txt": toText("one", "two") })
    repository.write("a.txt", toText("one", "three"))
    const change = { path: "a.txt", kind: "modified" as const }
    const diff = await readFileDiff(repository.root, "unstaged", change)
    const patchRevision = diff.outcome === "patch" && toPatchRevision(diff.patch)
    expect(await readFileTexts(repository.root, "unstaged", change)).toMatchObject({
      revision: patchRevision,
    })
    repository.write("a.txt", `${toText("one", "three")}four\n`)
    const texts = await readFileTexts(repository.root, "unstaged", change)
    expect(texts).toMatchObject({ outcome: "available", revision: expect.any(String) })
    expect(texts).not.toMatchObject({ revision: patchRevision })
  })

  test("keeps empty unmodified lines under `diff.suppressBlankEmpty`", async () => {
    commit({ "a.txt": "one\n\ntwo\n" })
    repository.git(["config", "diff.suppressBlankEmpty", "true"])
    repository.write("a.txt", "one\n\nthree\n")
    const change = { path: "a.txt", kind: "modified" as const }
    expect({
      diff: await readFileDiff(repository.root, "unstaged", change),
      texts: await readFileTexts(repository.root, "unstaged", change),
    }).toMatchObject({
      diff: { patch: expect.stringContaining(" one\n \n-two\n") },
      texts: { texts: { old: { content: "one\n\ntwo\n" }, new: { content: "one\n\nthree\n" } } },
    })
  })

  test("reads a working file with the line endings that git compares", async () => {
    commit({ ".gitattributes": "*.txt text eol=crlf\n", "a.txt": toText("one", "two") })
    repository.write("a.txt", toText("one", "three").replaceAll("\n", "\r\n"))
    expect(
      await readFileTexts(repository.root, "unstaged", { path: "a.txt", kind: "modified" }),
    ).toMatchObject({ texts: { new: { content: toText("one", "three") } } })
  })

  test("reports a file whose texts are over the size budget as unavailable", async () => {
    // The diff of the whole file fits the budget, and its two sides together do not.
    const large = "x".repeat(maxDiffJsonBytes / 2) + "\n"
    commit({ "large.txt": `one\n${large}` })
    repository.write("large.txt", `two\n${large}`)
    expect(
      await readFileTexts(repository.root, "unstaged", { path: "large.txt", kind: "modified" }),
    ).toEqual({ outcome: "unavailable", message: expect.stringContaining("too large") })
  })
})
