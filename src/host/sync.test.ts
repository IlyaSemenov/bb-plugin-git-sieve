import { execFileSync } from "node:child_process"
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

import { readStatusOutcome } from "./reads/outcomes"
import { runSyncCommand } from "./sync"
import { createTestRepository, type TestRepository } from "./testing"

const fetch = { command: "fetch" } as const
const pull = { command: "pull", reconcile: null } as const
const push = { command: "push", forceWithLease: false, destination: null } as const

let remote: TestRepository
let clones: string

beforeEach(() => {
  // Keeps the host's own settings, such as `pull.rebase` or global hooks, out of the tests.
  vi.stubEnv("GIT_CONFIG_GLOBAL", "/dev/null")
  vi.stubEnv("GIT_CONFIG_NOSYSTEM", "1")
  remote = createTestRepository("remote")
  remote.git(["commit", "--quiet", "--allow-empty", "--message=Base"])
  // Lets pushes update the branch that the remote has checked out, whose history the tests read.
  remote.git(["config", "receive.denyCurrentBranch", "ignore"])
  clones = realpathSync(mkdtempSync(join(tmpdir(), "git-sieve-clones-")))
})

afterEach(() => {
  vi.unstubAllEnvs()
  remote.remove()
  rmSync(clones, { recursive: true, force: true })
})

/** Clones the remote into a directory named `name` and returns its `root` with a `git` function that runs git there and returns its output. */
function cloneRemote(name: string) {
  const root = join(clones, name)
  execFileSync("git", ["clone", "--quiet", remote.root, root])
  const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8" })
  // The identity of the commits that the tests and the pulls write, which a machine without a user name, such as a CI runner, cannot guess.
  git("config", "user.name", "Test")
  git("config", "user.email", "test@example.com")
  return { root, git }
}

/** Reads the subjects of the commits of `ref` in the remote, newest first. */
function readRemoteLog(ref = "HEAD") {
  return execFileSync("git", ["log", "--format=%s", ref], {
    cwd: remote.root,
    encoding: "utf8",
  })
}

describe("runSyncCommand", () => {
  test("pushes the branch's commits to its upstream", async () => {
    const clone = cloneRemote("clone")
    clone.git("commit", "--quiet", "--allow-empty", "--message=Local")
    expect(await runSyncCommand(clone.root, push)).toEqual({ outcome: "done" })
    expect(readRemoteLog()).toBe("Local\nBase\n")
  })

  test("force-pushes a rewritten branch with lease", async () => {
    const clone = cloneRemote("clone")
    clone.git("commit", "--quiet", "--allow-empty", "--message=Local")
    expect(await runSyncCommand(clone.root, push)).toEqual({ outcome: "done" })
    expect(readRemoteLog()).toBe("Local\nBase\n")
    clone.git("commit", "--quiet", "--amend", "--allow-empty", "--message=Amended")
    expect(await runSyncCommand(clone.root, { ...push, forceWithLease: true })).toEqual({
      outcome: "done",
    })
    expect(readRemoteLog()).toBe("Amended\nBase\n")
  })

  test("pushes a branch without an upstream to the chosen remote, which then holds its upstream", async () => {
    const clone = cloneRemote("clone")
    clone.git("switch", "--quiet", "--create", "feature")
    clone.git("commit", "--quiet", "--allow-empty", "--message=Feature")
    const destination = { remote: "origin", setUpstream: true }
    expect(await runSyncCommand(clone.root, { ...push, destination })).toEqual({ outcome: "done" })
    expect(readRemoteLog("feature")).toBe("Feature\nBase\n")
    expect(await readStatusOutcome(clone.root)).toMatchObject({
      upstream: { name: "origin/feature", counts: { ahead: 0, behind: 0 } },
      remotes: ["origin"],
      pushTarget: "origin/feature",
    })
  })

  test("pushes a branch to the chosen remote without Set upstream, which leaves it without an upstream", async () => {
    const clone = cloneRemote("clone")
    clone.git("switch", "--quiet", "--create", "feature")
    clone.git("commit", "--quiet", "--allow-empty", "--message=Feature")
    const destination = { remote: "origin", setUpstream: false }
    expect(await runSyncCommand(clone.root, { ...push, destination })).toEqual({ outcome: "done" })
    expect(readRemoteLog("feature")).toBe("Feature\nBase\n")
    expect(await readStatusOutcome(clone.root)).toMatchObject({ upstream: null })
  })

  test("pushes to a chosen remote other than the upstream's, and keeps the upstream", async () => {
    const clone = cloneRemote("clone")
    const fork = join(clones, "fork.git")
    execFileSync("git", ["clone", "--quiet", "--bare", remote.root, fork])
    clone.git("remote", "add", "fork", fork)
    clone.git("commit", "--quiet", "--allow-empty", "--message=Local")
    const destination = { remote: "fork", setUpstream: false }
    expect(await runSyncCommand(clone.root, { ...push, destination })).toEqual({ outcome: "done" })
    expect(execFileSync("git", ["log", "--format=%s"], { cwd: fork, encoding: "utf8" })).toBe(
      "Local\nBase\n",
    )
    expect(readRemoteLog()).toBe("Base\n")
    const branch = clone.git("branch", "--show-current").trim()
    expect(await readStatusOutcome(clone.root)).toMatchObject({
      upstream: { name: `origin/${branch}`, counts: { ahead: 1, behind: 0 } },
      remotes: ["fork", "origin"],
      pushTarget: `origin/${branch}`,
    })
  })

  test("refuses to push to a repository that is not a remote, without pushing to it", async () => {
    const clone = cloneRemote("clone")
    clone.git("switch", "--quiet", "--create", "feature")
    const other = cloneRemote("other")
    for (const setUpstream of [false, true]) {
      const destination = { remote: other.root, setUpstream }
      expect(await runSyncCommand(clone.root, { ...push, destination })).toEqual({
        outcome: "failed",
        message: `'${other.root}' is not a remote of this repository.`,
      })
    }
    expect(other.git("branch", "--list", "feature")).toBe("")
  })

  test("fetches the upstream's commits, which the status then counts as behind", async () => {
    const clone = cloneRemote("clone")
    remote.git(["commit", "--quiet", "--allow-empty", "--message=Remote"])
    clone.git("commit", "--quiet", "--allow-empty", "--message=Local")
    expect(await runSyncCommand(clone.root, fetch)).toEqual({ outcome: "done" })
    expect(await readStatusOutcome(clone.root)).toMatchObject({
      upstream: { counts: { ahead: 1, behind: 1 } },
    })
  })

  test("pulls the upstream's commits into the branch", async () => {
    const clone = cloneRemote("clone")
    remote.git(["commit", "--quiet", "--allow-empty", "--message=Remote"])
    expect(await runSyncCommand(clone.root, pull)).toEqual({ outcome: "done" })
    expect(clone.git("log", "--format=%s")).toBe("Remote\nBase\n")
  })

  test("refuses to pull a diverged branch without configuration, and merges or rebases it as chosen", async () => {
    const rebasing = cloneRemote("rebasing")
    const merging = cloneRemote("merging")
    remote.git(["commit", "--quiet", "--allow-empty", "--message=Remote"])
    for (const clone of [rebasing, merging]) {
      clone.git("commit", "--quiet", "--allow-empty", "--message=Local")
    }
    expect(await runSyncCommand(rebasing.root, pull)).toMatchObject({ outcome: "failed" })
    expect(await runSyncCommand(rebasing.root, { ...pull, reconcile: "rebase" })).toEqual({
      outcome: "done",
    })
    expect(rebasing.git("log", "--format=%s")).toBe("Local\nRemote\nBase\n")
    expect(await runSyncCommand(merging.root, { ...pull, reconcile: "merge" })).toEqual({
      outcome: "done",
    })
    expect(merging.git("log", "--format=%s", "HEAD^2")).toBe("Remote\nBase\n")
  })

  test("fails with git's error output, such as on a push that the remote rejects", async () => {
    const clone = cloneRemote("clone")
    remote.git(["commit", "--quiet", "--allow-empty", "--message=Remote"])
    clone.git("commit", "--quiet", "--allow-empty", "--message=Local")
    const result = await runSyncCommand(clone.root, push)
    expect(result).toMatchObject({ outcome: "failed" })
    expect(result.outcome === "failed" && result.message).toContain("[rejected]")
  })

  test("fails with git's standard output too, where a pull reports a conflict", async () => {
    remote.write("a.txt", "base\n")
    remote.git(["add", "a.txt"])
    remote.git(["commit", "--quiet", "--message=Add a"])
    const clone = cloneRemote("clone")
    clone.git("config", "pull.rebase", "false")
    remote.write("a.txt", "remote\n")
    remote.git(["commit", "--quiet", "--all", "--message=Remote"])
    writeFileSync(join(clone.root, "a.txt"), "local\n")
    clone.git("commit", "--quiet", "--all", "--message=Local")
    const result = await runSyncCommand(clone.root, pull)
    expect(result).toMatchObject({ outcome: "failed" })
    expect(result.outcome === "failed" && result.message).toContain("CONFLICT")
  })

  test("reports a directory outside a repository", async () => {
    expect(await runSyncCommand(clones, fetch)).toEqual({ outcome: "not_git_repo" })
  })
})
