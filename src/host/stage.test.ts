import { execFileSync } from "node:child_process"
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

import type { Change } from "../contracts/changes"

import { readStatus } from "./reads/status"
import { moveChanges } from "./stage"
import { createTestRepository, type TestRepository } from "./testing"

describe("moveChanges", () => {
  let repository: TestRepository

  beforeEach(() => {
    repository = createTestRepository()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    repository.remove()
  })

  /** Commits `files` as the first commit. */
  function commit(files: Record<string, string>) {
    for (const [path, content] of Object.entries(files)) repository.write(path, content)
    repository.git(["add", "."])
    repository.git(["commit", "--quiet", "-m", "initial"])
  }

  /** The index entries, as `git ls-files --stage` lists them. */
  function readIndex() {
    return execFileSync("git", ["ls-files", "--stage"], { cwd: repository.root, encoding: "utf8" })
  }

  /** The index entries, as `git ls-files --stage -z` lists them, with their names as they are. */
  function readRawIndex() {
    return execFileSync("git", ["ls-files", "--stage", "-z"], { cwd: repository.root })
  }

  /** Writes `content` as a blob and returns its object name. */
  function writeBlob(content: string) {
    return execFileSync("git", ["hash-object", "-w", "--stdin"], {
      cwd: repository.root,
      input: content,
      encoding: "utf8",
    }).trim()
  }

  /** Sets index entries through `git update-index --index-info`, which takes names that some file systems refuse; a zero `mode` removes the path at stage 0. */
  function setIndexEntries(
    entries: { path: string | Buffer; mode?: string; content?: string; stage?: number }[],
  ) {
    repository.git(
      ["update-index", "--add", "-z", "--index-info"],
      Buffer.concat(
        entries.flatMap(({ path, mode = "100644", content = "", stage }) => [
          Buffer.from(
            `${mode} ${mode === "0" ? "0".repeat(40) : writeBlob(content)}${stage === undefined ? "" : ` ${stage}`}\t`,
          ),
          Buffer.from(path),
          Buffer.of(0),
        ]),
      ),
    )
  }

  /** The paths on each side of the repository's status. */
  async function readSides() {
    const status = await readStatus(repository.root)
    const toPaths = (changes: readonly Change[]) =>
      changes.map(({ path, origPath }) => (origPath === undefined ? path : `${origPath} → ${path}`))
    return { unstaged: toPaths(status.unstaged), staged: toPaths(status.staged) }
  }

  test("stages a selected file and leaves the others unstaged", async () => {
    commit({ a: "a\n", b: "b\n" })
    repository.write("a", "changed\n")
    repository.write("b", "changed\n")
    repository.write("new", "new\n")
    expect(await moveChanges(repository.root, "unstaged", ["a", "new"])).toEqual({
      outcome: "moved",
    })
    expect(await readSides()).toEqual({ unstaged: ["b"], staged: ["a", "new"] })
  })

  test("stages every change in a selected directory, including deletions", async () => {
    commit({ "dir/a": "a\n", "dir/gone": "gone\n", other: "other\n" })
    repository.write("dir/a", "changed\n")
    repository.removePath("dir/gone")
    repository.write("dir/new", "new\n")
    repository.write("other", "changed\n")
    expect(await moveChanges(repository.root, "unstaged", ["dir/"])).toEqual({ outcome: "moved" })
    expect(await readSides()).toEqual({
      unstaged: ["other"],
      staged: ["dir/a", "dir/gone", "dir/new"],
    })
  })

  test("stages every unstaged change for all, including deletions and untracked files", async () => {
    commit({ "dir/a": "a\n", gone: "gone\n" })
    repository.write("dir/a", "changed\n")
    repository.removePath("gone")
    repository.write("new", "new\n")
    expect(await moveChanges(repository.root, "unstaged", "all")).toEqual({ outcome: "moved" })
    expect(await readSides()).toEqual({ unstaged: [], staged: ["dir/a", "gone", "new"] })
  })

  test("stages files whose names are globs or hold spaces, and nothing they would match", async () => {
    // Names that Windows allows too; `[ab]` is a glob of `a` and `b`.
    commit({ "[ab]": "glob\n", "a b": "spaced\n", a: "a\n", b: "b\n" })
    for (const path of ["[ab]", "a b", "a", "b"]) repository.write(path, "changed\n")
    expect(await moveChanges(repository.root, "unstaged", ["[ab]", "a b"])).toEqual({
      outcome: "moved",
    })
    expect(await readSides()).toEqual({ unstaged: ["a", "b"], staged: ["[ab]", "a b"] })
  })

  test("stages a deleted file without the files of the directory that replaced it", async () => {
    commit({ p: "file\n" })
    repository.removePath("p")
    repository.write("p/q", "nested\n")
    expect(await moveChanges(repository.root, "unstaged", ["p"])).toEqual({ outcome: "moved" })
    expect(await readSides()).toEqual({ unstaged: ["p/q"], staged: ["p"] })
  })

  test("stages and unstages all of a deleted file and the directory that replaced it", async () => {
    commit({ p: "file\n" })
    repository.removePath("p")
    repository.write("p/q", "nested\n")
    expect(await moveChanges(repository.root, "unstaged", "all")).toEqual({ outcome: "moved" })
    expect(await readSides()).toEqual({ unstaged: [], staged: ["p", "p/q"] })
    expect(await moveChanges(repository.root, "staged", "all")).toEqual({ outcome: "moved" })
    expect(await readSides()).toEqual({ unstaged: ["p", "p/q"], staged: [] })
    expect(readIndex()).toMatch(/\tp\n$/)
    expect(readFileSync(join(repository.root, "p/q"), "utf8")).toBe("nested\n")
  })

  test("refuses to stage a file whose directory the index holds as a file", async () => {
    commit({ p: "file\n", other: "other\n" })
    repository.removePath("p")
    repository.write("p/q", "nested\n")
    repository.write("other", "changed\n")
    const index = readIndex()
    expect(await moveChanges(repository.root, "unstaged", ["other", "p/q"])).toEqual({
      outcome: "failed",
      message: expect.stringContaining("p/q"),
    })
    expect(readIndex()).toBe(index)
  })

  test("unstages both paths of a rename and nothing else", async () => {
    commit({ "p/q": "moved\n".repeat(10), "p/other": "other\n" })
    repository.git(["rm", "--quiet", "-r", "--cached", "p"])
    repository.write("p-moved", "moved\n".repeat(10))
    repository.git(["add", "p-moved"])
    expect((await readSides()).staged).toEqual(["p/q → p-moved", "p/other"])
    expect(await moveChanges(repository.root, "staged", ["p-moved"])).toEqual({ outcome: "moved" })
    expect((await readSides()).staged).toEqual(["p/other"])
  })

  test("unstages every staged change for all and keeps the working tree", async () => {
    commit({ a: "a\n", b: "b\n" })
    repository.write("a", "changed\n")
    repository.write("new", "new\n")
    repository.git(["add", "a", "new"])
    repository.write("b", "changed\n")
    expect(await moveChanges(repository.root, "staged", "all")).toEqual({ outcome: "moved" })
    expect(await readSides()).toEqual({ unstaged: ["a", "b", "new"], staged: [] })
  })

  test("unstages a deleted file and the staged files of the directory that replaced it, as git reset does", async () => {
    commit({ p: "file\n" })
    repository.removePath("p")
    repository.write("p/q", "staged\n")
    repository.git(["add", "--all"])
    repository.write("p/q", "working\n")
    expect(await moveChanges(repository.root, "staged", ["p"])).toEqual({ outcome: "moved" })
    expect({
      sides: await readSides(),
      index: readIndex()
        .trim()
        .split("\n")
        .map(line => line.split("\t")[1]),
      working: readFileSync(join(repository.root, "p", "q"), "utf8"),
    }).toEqual({
      sides: { unstaged: ["p", "p/q"], staged: [] },
      index: ["p"],
      working: "working\n",
    })
  })

  test("unstages the added child while keeping the parent file's deletion staged", async () => {
    commit({ p: "file\n" })
    repository.removePath("p")
    repository.write("p/q", "nested\n")
    repository.git(["add", "--all"])
    expect(await moveChanges(repository.root, "staged", ["p/q"])).toEqual({ outcome: "moved" })
    expect((await readSides()).staged).toEqual(["p"])
  })

  describe("with pathspec settings of the host", () => {
    test("unstages the selected file whatever GIT_LITERAL_PATHSPECS says", async () => {
      commit({ a: "a\n" })
      repository.write("a", "changed\n")
      repository.git(["add", "a"])
      vi.stubEnv("GIT_LITERAL_PATHSPECS", "1")
      expect(await moveChanges(repository.root, "staged", ["a"])).toEqual({ outcome: "moved" })
      expect((await readSides()).staged).toEqual([])
    })

    test("leaves a name that differs in case whatever GIT_ICASE_PATHSPECS says", async () => {
      // Through the index, since some file systems hold one of the two names only.
      setIndexEntries([{ path: "readme" }, { path: "README" }])
      vi.stubEnv("GIT_ICASE_PATHSPECS", "1")
      expect(await moveChanges(repository.root, "staged", ["readme"])).toEqual({ outcome: "moved" })
      expect((await readSides()).staged).toEqual(["README"])
    })
  })

  test("restores the original path of a rename from its own entry, not one whose name decodes alike", async () => {
    // A name with a real replacement character, and one with a byte that decodes to it, which sorts after it.
    const replacement = "\uFFFD"
    const invalid = Buffer.of(0xff)
    setIndexEntries([
      { path: replacement, content: "renamed\n".repeat(10) },
      { path: invalid, content: "other\n" },
    ])
    repository.git(["commit", "--quiet", "-m", "initial"])
    const committed = readRawIndex()
    setIndexEntries([
      { path: replacement, mode: "0" },
      { path: "new", content: "renamed\n".repeat(10) },
      { path: invalid, content: "changed\n" },
    ])
    expect((await readSides()).staged).toContain(`${replacement} → new`)
    expect(await moveChanges(repository.root, "staged", ["new"])).toEqual({ outcome: "moved" })
    const findEntry = (index: Buffer) =>
      index
        .toString("latin1")
        .split("\0")
        .find(entry => entry.endsWith(`\t${Buffer.from(replacement).toString("latin1")}`))
    const original = findEntry(committed)
    expect(original).toBeDefined()
    expect(findEntry(readRawIndex())).toBe(original)
  })

  test("unstages a file in a repository without commits", async () => {
    repository.write("a", "a\n")
    repository.write("b", "b\n")
    repository.git(["add", "."])
    expect(await moveChanges(repository.root, "staged", ["a"])).toEqual({ outcome: "moved" })
    expect(await readSides()).toEqual({ unstaged: ["a"], staged: ["b"] })
  })

  test("refuses to stage a directory that holds a nested repository", async () => {
    commit({ a: "a\n" })
    repository.write("dir/file", "file\n")
    repository.git(["init", "--quiet", "dir/nested"])
    writeFileSync(join(repository.root, "dir", "nested", "file"), "file\n")
    expect(await moveChanges(repository.root, "unstaged", ["dir/"])).toEqual({
      outcome: "failed",
      message: "dir/nested/ is a nested repository, which Git Sieve cannot stage.",
    })
    expect((await readSides()).staged).toEqual([])
  })

  test("refuses to stage a directory that holds a submodule with uncommitted changes", async () => {
    const submodule = createTestRepository("submodule")
    try {
      submodule.write("file", "file\n")
      submodule.git(["add", "file"])
      submodule.git(["commit", "--quiet", "-m", "initial"])
      commit({ "dir/a": "a\n" })
      repository.git([
        "-c",
        "protocol.file.allow=always",
        "submodule",
        "add",
        "--quiet",
        submodule.root,
        "dir/sub",
      ])
      repository.git(["commit", "--quiet", "-m", "submodule"])
      repository.write("dir/sub/file", "changed\n")
      repository.write("dir/a", "changed\n")
      expect(await moveChanges(repository.root, "unstaged", ["dir/"])).toEqual({
        outcome: "failed",
        message:
          "dir/sub is a submodule whose changes are not committed in it, which Git Sieve cannot stage.",
      })
      expect((await readSides()).staged).toEqual([])
    } finally {
      submodule.remove()
    }
  })

  test("refuses to unstage a directory that holds a file whose name is not UTF-8", async () => {
    commit({ a: "a\n" })
    repository.write("dir/file", "file\n")
    repository.git(["add", "dir/file"])
    setIndexEntries([{ path: Buffer.concat([Buffer.from("dir/"), Buffer.of(0xff)]) }])
    const index = readIndex()
    expect(await moveChanges(repository.root, "staged", ["dir/"])).toEqual({
      outcome: "failed",
      message:
        "Git Sieve cannot safely update this selection because a filename cannot be decoded as UTF-8.",
    })
    expect(readIndex()).toBe(index)
  })

  test("reports a move while another git command holds the index", async () => {
    commit({ a: "a\n" })
    repository.write("a", "changed\n")
    repository.write(".git/index.lock", "")
    expect(await moveChanges(repository.root, "unstaged", ["a"])).toEqual({
      outcome: "failed",
      message: expect.stringContaining("index.lock"),
    })
  })
})
