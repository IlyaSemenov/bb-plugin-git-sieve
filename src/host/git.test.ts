import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { describe, expect, test } from "vitest"

import { findRepositoryRoot, GitError, maxStderrBytes, runGit } from "./git"
import { createTestRepository } from "./testing"

describe("runGit", () => {
  test("reports the first bytes of a long standard error", async () => {
    // A short command that prints more than the limit, since a long argument would exceed the command line limit of Windows.
    const printed = Array.from({ length: maxStderrBytes + 1000 }, (_, index) => index % 10).join("")
    const script = `process.stderr.write(Array.from({ length: ${printed.length} }, (_, index) => index % 10).join("")); process.exitCode = 1`
    const error = await runGit(tmpdir(), ["-c", `alias.fail=!node -e '${script}'`, "fail"]).catch(
      (error: unknown) => error,
    )
    expect(error).toBeInstanceOf(GitError)
    expect((error as GitError).stderr).toBe(printed.slice(0, maxStderrBytes))
  })

  test("returns git's result when git exits before it reads its input", async () => {
    // More than a pipe buffers, so that writing it outlasts git.
    const input = "x".repeat(16 * 1024 * 1024)
    expect(await runGit(tmpdir(), ["--version"], { input })).toMatch(/^git version /)
  })
})

describe("findRepositoryRoot", () => {
  test("finds the root from a subdirectory", async () => {
    const repository = createTestRepository()
    try {
      repository.write("dir/file.txt", "")
      expect(await findRepositoryRoot(join(repository.root, "dir"))).toBe(repository.root)
    } finally {
      repository.remove()
    }
  })

  test("keeps trailing spaces of the root's name", async () => {
    const repository = createTestRepository("project ")
    try {
      // A sibling that the root would turn into if its trailing space were trimmed.
      mkdirSync(repository.root.trimEnd())
      expect(await findRepositoryRoot(repository.root)).toBe(repository.root)
    } finally {
      repository.remove()
    }
  })

  test("rejects when git fails in a repository", async () => {
    const repository = createTestRepository()
    try {
      writeFileSync(join(repository.root, ".git/config"), "[broken\n")
      await expect(findRepositoryRoot(repository.root)).rejects.toThrow("bad config")
    } finally {
      repository.remove()
    }
  })

  test("returns null outside a repository", async () => {
    const outside = mkdtempSync(join(tmpdir(), "git-sieve-outside-"))
    try {
      expect(await findRepositoryRoot(outside)).toBeNull()
    } finally {
      rmSync(outside, { recursive: true, force: true })
    }
  })
})
