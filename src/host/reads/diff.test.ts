import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

import { runGit } from "../git"
import { createTestRepository, type TestRepository } from "../testing"

import { maxDiffFiles, maxDiffJsonBytes, readDiffs } from "./diff"

// Counts the git commands that diffs run, while they still run them.
vi.mock("../git", async importOriginal => {
  const git = await importOriginal<typeof import("../git")>()
  return { ...git, runGit: vi.fn(git.runGit) }
})

describe("readDiffs", () => {
  let repository: TestRepository

  beforeEach(() => {
    repository = createTestRepository()
  })

  afterEach(() => {
    repository.remove()
  })

  test("reads an untracked file named -", async () => {
    repository.write("-", "dash\n")
    const { files } = await readDiffs(repository.root, "unstaged", [
      { path: "-", kind: "untracked" },
    ])
    expect(files).toEqual([
      { outcome: "patch", path: "-", patch: expect.stringContaining("+dash\n") },
    ])
  })

  test("reports an untracked file that vanished as an error and still reads the next one", async () => {
    repository.write("present.txt", "here\n")
    const { files } = await readDiffs(repository.root, "unstaged", [
      { path: "vanished.txt", kind: "untracked" },
      { path: "present.txt", kind: "untracked" },
    ])
    expect(files.map(({ outcome }) => outcome)).toEqual(["error", "patch"])
  })

  test("reports an untracked nested repository as an error", async () => {
    repository.git(["init", "--quiet", "nested"])
    const { files } = await readDiffs(repository.root, "unstaged", [
      { path: "nested/", kind: "untracked" },
    ])
    expect(files.map(({ outcome }) => outcome)).toEqual(["error"])
  })

  test("reads at most the file limit", async () => {
    const changes = Array.from({ length: maxDiffFiles + 1 }, (_, index) => {
      const path = `file ${index}.txt`
      repository.write(path, `${index}\n`)
      return { path, kind: "untracked" as const }
    })
    vi.mocked(runGit).mockClear()
    const { files, truncated } = await readDiffs(repository.root, "unstaged", changes)
    expect({ paths: files.map(({ path }) => path), truncated }).toEqual({
      paths: changes.slice(0, maxDiffFiles).map(({ path }) => path),
      truncated: true,
    })
    expect(runGit).toHaveBeenCalledTimes(maxDiffFiles)
  })

  describe("size budget", () => {
    test("omits a file whose diff alone is over the budget", async () => {
      repository.write("huge.txt", "x".repeat(maxDiffJsonBytes) + "\n")
      expect(
        await readDiffs(repository.root, "unstaged", [{ path: "huge.txt", kind: "untracked" }]),
      ).toEqual({
        files: [{ outcome: "omitted", path: "huge.txt", reason: "too_large" }],
        truncated: false,
      })
    })

    test("counts the JSON escaping of a patch against the budget", async () => {
      // Each control character takes 6 bytes of JSON, so the patch fits the budget only as raw bytes.
      repository.write("escaped.txt", "\u0001".repeat(maxDiffJsonBytes / 2) + "\n")
      const { files } = await readDiffs(repository.root, "unstaged", [
        { path: "escaped.txt", kind: "untracked" },
      ])
      expect(files).toEqual([{ outcome: "omitted", path: "escaped.txt", reason: "too_large" }])
    })

    test("leaves out the files from the one that crosses the budget", async () => {
      const half = "x".repeat(maxDiffJsonBytes / 2) + "\n"
      repository.write("half 1.txt", half)
      repository.write("half 2.txt", half)
      repository.write("small.txt", "small\n")
      const { files, truncated } = await readDiffs(repository.root, "unstaged", [
        { path: "half 1.txt", kind: "untracked" },
        { path: "half 2.txt", kind: "untracked" },
        { path: "small.txt", kind: "untracked" },
      ])
      expect({ paths: files.map(({ path }) => path), truncated }).toEqual({
        paths: ["half 1.txt"],
        truncated: true,
      })
    })
  })
})
