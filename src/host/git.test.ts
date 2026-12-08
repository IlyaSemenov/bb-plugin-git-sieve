import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { describe, expect, test, vi } from "vitest"

import { findRepositoryRoot, GitError, maxStderrBytes, runGit } from "./git"
import { createTestRepository } from "./testing"

/** Whether the process `pid` runs: neither gone nor a zombie that waits for its parent to reap it. */
function isRunning(pid: number) {
  const ps = spawnSync("ps", ["-o", "stat=", "-p", String(pid)], { encoding: "utf8" })
  if (ps.error !== undefined) throw ps.error
  // `ps` exits with 1, printing nothing, for a process that is gone.
  if (ps.status === 1 && ps.stdout === "") return false
  if (ps.status !== 0) throw new Error(`ps failed with exit code ${ps.status}: ${ps.stderr}`)
  return !ps.stdout.trim().startsWith("Z")
}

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

  test.skipIf(process.platform === "win32")(
    "stops the processes that git started when the signal aborts",
    async () => {
      const directory = mkdtempSync(join(tmpdir(), "git-sieve-stop-"))
      try {
        const controller = new AbortController()
        // A process of the alias's shell that outlives git and the shell when only they stop, as a test run of a hook does; it writes its id once it runs.
        const alias = "alias.slow=!sh -c 'echo $$ > pid; exec sleep 30' & wait"
        const run = runGit(directory, ["-c", alias, "slow"], { signal: controller.signal }).catch(
          (error: unknown) => error,
        )
        const pidPath = join(directory, "pid")
        await vi.waitFor(() => expect(readFileSync(pidPath, "utf8")).toMatch(/^\d+\n$/))
        const pid = Number(readFileSync(pidPath, "utf8"))
        controller.abort(new Error("Stopped."))
        expect(await run).toEqual(new Error("Stopped."))
        await vi.waitFor(() => expect(isRunning(pid)).toBe(false))
      } finally {
        rmSync(directory, { recursive: true, force: true })
      }
    },
  )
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
