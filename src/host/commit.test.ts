import { execFileSync } from "node:child_process"
import { chmodSync } from "node:fs"
import { join } from "node:path"

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

import { commitIndex, readLastCommit } from "./commit"
import { createTestRepository, type TestRepository } from "./testing"

let repository: TestRepository

beforeEach(() => {
  // Keeps the host's own settings, such as commit signing or global hooks, out of the tests.
  vi.stubEnv("GIT_CONFIG_GLOBAL", "/dev/null")
  vi.stubEnv("GIT_CONFIG_NOSYSTEM", "1")
  repository = createTestRepository()
  repository.git(["config", "user.name", "Test"])
  repository.git(["config", "user.email", "test@example.com"])
})

afterEach(() => {
  vi.unstubAllEnvs()
  repository.remove()
})

/** Runs git in the repository and returns its output. */
function readGit(args: string[]) {
  return execFileSync("git", args, { cwd: repository.root, encoding: "utf8" })
}

/** Commits `files` with `message` and returns the new commit's hash. */
function commitFiles(files: Record<string, string>, message: string) {
  for (const [path, content] of Object.entries(files)) repository.write(path, content)
  repository.git(["add", "."])
  repository.git(["commit", "--quiet", "-F", "-"], message)
  return readGit(["rev-parse", "HEAD"]).trim()
}

describe("readLastCommit", () => {
  test("reads no commit before the first one", async () => {
    expect(await readLastCommit(repository.root)).toEqual({ outcome: "available", commit: null })
  })

  test("reads the hash and the whole message of the last commit", async () => {
    const sha = commitFiles({ "a.txt": "a\n" }, "Subject\n\nFirst line.\nSecond line.\n")
    expect(await readLastCommit(repository.root)).toEqual({
      outcome: "available",
      commit: { sha, message: "Subject\n\nFirst line.\nSecond line." },
    })
  })
})

describe("commitIndex", () => {
  test("commits the staged version of a file, and leaves its later edit and untracked files", async () => {
    commitFiles({ "tracked.txt": "one\n" }, "First")
    repository.write("tracked.txt", "two\n")
    repository.git(["add", "tracked.txt"])
    repository.write("tracked.txt", "three\n")
    repository.write("untracked.txt", "new\n")
    expect(await commitIndex(repository.root, { message: "Second", amendOf: null })).toEqual({
      outcome: "committed",
    })
    expect({
      committed: readGit(["show", "HEAD:tracked.txt"]),
      status: readGit(["status", "--porcelain"]),
    }).toEqual({ committed: "two\n", status: " M tracked.txt\n?? untracked.txt\n" })
  })

  test("makes the first commit of a repository", async () => {
    repository.write("a.txt", "a\n")
    repository.git(["add", "a.txt"])
    expect(await commitIndex(repository.root, { message: "First", amendOf: null })).toEqual({
      outcome: "committed",
    })
    expect(readGit(["log", "--format=%s"])).toBe("First\n")
  })

  test("replaces the last commit's message and changes on amend", async () => {
    const first = commitFiles({ "a.txt": "a\n" }, "First")
    repository.write("b.txt", "b\n")
    repository.git(["add", "b.txt"])
    await commitIndex(repository.root, { message: "First, with b\n\nDetails.", amendOf: first })
    expect({
      count: readGit(["rev-list", "--count", "HEAD"]).trim(),
      message: readGit(["log", "-1", "--format=%B"]),
      files: readGit(["show", "--name-only", "--format=", "HEAD"]),
    }).toEqual({ count: "1", message: "First, with b\n\nDetails.\n\n", files: "a.txt\nb.txt\n" })
  })

  test("amends the message alone with nothing staged", async () => {
    const first = commitFiles({ "a.txt": "a\n" }, "First")
    const tree = readGit(["rev-parse", "HEAD^{tree}"])
    expect(await commitIndex(repository.root, { message: "Renamed", amendOf: first })).toEqual({
      outcome: "committed",
    })
    expect({
      count: readGit(["rev-list", "--count", "HEAD"]).trim(),
      subject: readGit(["log", "-1", "--format=%s"]),
      tree: readGit(["rev-parse", "HEAD^{tree}"]),
    }).toEqual({ count: "1", subject: "Renamed\n", tree })
  })

  test("refuses to amend a commit other than the one chosen", async () => {
    const first = commitFiles({ "a.txt": "a\n" }, "First")
    const second = commitFiles({ "b.txt": "b\n" }, "Second")
    expect(await commitIndex(repository.root, { message: "First, fixed", amendOf: first })).toEqual(
      {
        outcome: "failed",
        message: expect.stringContaining("The last commit changed"),
      },
    )
    expect(readGit(["rev-parse", "HEAD"]).trim()).toBe(second)
  })

  test("fails when nothing is staged", async () => {
    commitFiles({ "a.txt": "a\n" }, "First")
    expect(await commitIndex(repository.root, { message: "Nothing", amendOf: null })).toEqual({
      outcome: "failed",
      message: "Nothing is staged to commit.",
    })
  })

  test("fails with the output of a hook that rejects the commit", async () => {
    repository.write(".git/hooks/pre-commit", "#!/bin/sh\necho 'lint: 2 problems'\nexit 1\n")
    chmodSync(join(repository.root, ".git/hooks/pre-commit"), 0o755)
    repository.write("a.txt", "a\n")
    repository.git(["add", "a.txt"])
    expect(await commitIndex(repository.root, { message: "Add a", amendOf: null })).toEqual({
      outcome: "failed",
      message: expect.stringContaining("lint: 2 problems"),
    })
    expect(readGit(["status", "--porcelain"])).toBe("A  a.txt\n")
  })

  test("fails with a hook's output without its colors", async () => {
    repository.write(
      ".git/hooks/pre-commit",
      "#!/bin/sh\nprintf '\\033[38;2;56;56;56mlint\\033[0m: \\033[1m2 problems\\033[m\\n'\nexit 1\n",
    )
    chmodSync(join(repository.root, ".git/hooks/pre-commit"), 0o755)
    repository.write("a.txt", "a\n")
    repository.git(["add", "a.txt"])
    expect(await commitIndex(repository.root, { message: "Add a", amendOf: null })).toEqual({
      outcome: "failed",
      message: "lint: 2 problems",
    })
  })

  test("fails with git's exit code when a hook prints only colors", async () => {
    repository.write(
      ".git/hooks/pre-commit",
      "#!/bin/sh\nprintf '\\033[38;2;56;56;56m\\033[0m\\n'\nexit 1\n",
    )
    chmodSync(join(repository.root, ".git/hooks/pre-commit"), 0o755)
    repository.write("a.txt", "a\n")
    repository.git(["add", "a.txt"])
    expect(await commitIndex(repository.root, { message: "Add a", amendOf: null })).toEqual({
      outcome: "failed",
      message: "git commit failed with exit code 1.",
    })
  })
})
