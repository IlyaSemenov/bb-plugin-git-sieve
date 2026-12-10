import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"

import type { Change } from "../../contracts/changes"
import { createTestRepository, type TestRepository } from "../testing"

import { maxDiffFiles, maxDiffJsonBytes } from "./diff"
import { limitStatus, readDiffsOutcome, readStatusOutcome } from "./outcomes"
import { readStatus } from "./status"
import { findUnopenableFiles } from "./working-files"

// Lets a test add skipped changes to a real status, since macOS file systems reject names that are not UTF-8.
vi.mock("./status", async importOriginal => {
  const gitStatus = await importOriginal<typeof import("./status")>()
  return { ...gitStatus, readStatus: vi.fn(gitStatus.readStatus) }
})

// Lets a test see which paths a read checks in the working tree.
vi.mock("./working-files", async importOriginal => {
  const workingFiles = await importOriginal<typeof import("./working-files")>()
  return { ...workingFiles, findUnopenableFiles: vi.fn(workingFiles.findUnopenableFiles) }
})

const change = (path: string): Change => ({ path, kind: "modified" })
const noneSkipped = { unstaged: [], staged: [] }

describe("limitStatus", () => {
  const sideBytes = (changes: Change[]) =>
    changes.reduce((bytes, item) => bytes + JSON.stringify(item).length + 1, 0)

  test("keeps the changes that fit the budget of each side", () => {
    const unstaged = [change("a"), change("b"), change("c")]
    const staged = [change("d")]
    expect(
      limitStatus({ unstaged, staged, skipped: noneSkipped }, sideBytes(unstaged.slice(0, 2))),
    ).toEqual({
      unstaged: unstaged.slice(0, 2),
      staged,
      truncated: true,
    })
  })

  test("keeps every change within the budget", () => {
    const unstaged = [change("a")]
    expect(
      limitStatus({ unstaged, staged: [], skipped: noneSkipped }, sideBytes(unstaged)),
    ).toEqual({
      unstaged,
      staged: [],
      truncated: false,
    })
  })

  test("marks a status that skipped a change as truncated", () => {
    const unstaged = [change("a")]
    const skipped = { unstaged: [], staged: ["b\uFFFD"] }
    expect(limitStatus({ unstaged, staged: [], skipped }, sideBytes(unstaged))).toEqual({
      unstaged,
      staged: [],
      truncated: true,
    })
  })
})

describe("git reads", () => {
  let repository: TestRepository

  beforeAll(() => {
    repository = createTestRepository()
    repository.write("partly staged.txt", "one\n")
    repository.write("deleted.txt", "deleted\n")
    repository.write("old.txt", "moved\n".repeat(10))
    repository.write("source.txt", "source\n".repeat(10))
    repository.write(".gitignore", "secret.txt\n")
    repository.git(["add", "."])
    repository.git(["commit", "--quiet", "-m", "initial"])

    repository.write("partly staged.txt", "two\n")
    repository.git(["add", "partly staged.txt"])
    repository.write("partly staged.txt", "three\n")
    repository.git(["mv", "old.txt", "new.txt"])
    repository.git(["rm", "--quiet", "--cached", "deleted.txt"])
    repository.write("dir/untracked.txt", "fresh\n")
    repository.write("secret.txt", "ignored\n")
  })

  afterAll(() => {
    repository.remove()
  })

  describe("readStatusOutcome", () => {
    test("reads the unstaged and staged changes from a subdirectory of the repository", async () => {
      expect(await readStatusOutcome(join(repository.root, "dir"))).toEqual({
        outcome: "available",
        workspacePrefix: "dir/",
        stagedCount: 3,
        upstream: null,
        branch: "main",
        remotes: [],
        pushTarget: null,
        // Only the files of the workspace, `dir/`, can open.
        unstaged: [
          { path: "partly staged.txt", kind: "modified", cannotOpen: true },
          { path: "deleted.txt", kind: "untracked", cannotOpen: true },
          { path: "dir/untracked.txt", kind: "untracked" },
        ],
        staged: [
          { path: "deleted.txt", kind: "deleted", cannotOpen: true },
          { path: "new.txt", origPath: "old.txt", kind: "renamed", cannotOpen: true },
          { path: "partly staged.txt", kind: "modified", cannotOpen: true },
        ],
        truncated: false,
      })
    })

    test("counts the staged changes that the status skipped, and not the skipped unstaged ones", async () => {
      const readCount = async (skipped: { unstaged: string[]; staged: string[] }) => {
        vi.mocked(readStatus).mockResolvedValueOnce({
          unstaged: [],
          staged: [],
          skipped,
          uncommittedSubmodules: [],
          upstream: null,
          branch: "main",
        })
        const status = await readStatusOutcome(repository.root)
        return status.outcome === "available" && status.stagedCount
      }
      expect({
        stagedSkipped: await readCount({ unstaged: [], staged: ["a\uFFFD"] }),
        unstagedSkipped: await readCount({ unstaged: ["a\uFFFD"], staged: [] }),
      }).toEqual({ stagedSkipped: 1, unstagedSkipped: 0 })
    })
  })

  describe("readDiffsOutcome", () => {
    async function readPatches(
      side: "unstaged" | "staged",
      paths: string[],
      root = repository.root,
    ) {
      const result = await readDiffsOutcome(root, side, paths)
      if (result.outcome !== "available") throw new Error(`Expected diffs, got ${result.outcome}`)
      return result.files.map(file =>
        file.outcome === "patch" ? { path: file.path, patch: file.patch } : file,
      )
    }

    test("reads each side of a partly staged file", async () => {
      expect(await readPatches("staged", ["partly staged.txt"])).toEqual([
        { path: "partly staged.txt", patch: expect.stringContaining("-one\n+two\n") },
      ])
      expect(await readPatches("unstaged", ["partly staged.txt"])).toEqual([
        { path: "partly staged.txt", patch: expect.stringContaining("-two\n+three\n") },
      ])
    })

    test("reads a staged rename as a rename", async () => {
      expect(await readPatches("staged", ["new.txt"])).toEqual([
        {
          path: "new.txt",
          patch: expect.stringContaining("rename from old.txt\nrename to new.txt\n"),
        },
      ])
    })

    test("reads every change in a selected directory", async () => {
      expect(await readPatches("unstaged", ["dir/"])).toEqual([
        { path: "dir/untracked.txt", patch: expect.stringContaining("+fresh\n") },
      ])
    })

    test("reads the changes in the order of the list rather than of the status", async () => {
      // The status lists the modified file first and the untracked files after it.
      const patches = await readPatches("unstaged", ["partly staged.txt", "deleted.txt", "dir/"])
      expect(patches.map(({ path }) => path)).toEqual([
        "dir/untracked.txt",
        "deleted.txt",
        "partly staged.txt",
      ])
    })

    test("leaves out the last changes of the list past the file limit", async () => {
      // Untracked directories, whose diffs need no git, in a status that lists the first change of the list last.
      const last = Array.from(
        { length: maxDiffFiles },
        (_, index) => `z${String(index).padStart(3, "0")}/`,
      )
      const unstaged = [...last, "dir/a/"].map((path): Change => ({ path, kind: "untracked" }))
      vi.mocked(readStatus).mockResolvedValueOnce({
        unstaged,
        staged: [],
        skipped: noneSkipped,
        uncommittedSubmodules: [],
        upstream: null,
        branch: "main",
      })
      const result = await readDiffsOutcome(
        repository.root,
        "unstaged",
        unstaged.map(({ path }) => path),
      )
      if (result.outcome !== "available") throw new Error(`Expected diffs, got ${result.outcome}`)
      expect({
        paths: result.files.map(({ path }) => path),
        truncated: result.truncated,
      }).toEqual({ paths: ["dir/a/", ...last.slice(0, -1)], truncated: true })
    })

    test("marks the diffs of a directory that holds a skipped change as truncated", async () => {
      const status = await readStatus(repository.root)
      vi.mocked(readStatus).mockResolvedValueOnce({
        ...status,
        skipped: { unstaged: ["dir/\uFFFD.txt"], staged: [] },
      })
      expect(await readDiffsOutcome(repository.root, "unstaged", ["dir/"])).toEqual({
        outcome: "available",
        files: [
          {
            outcome: "patch",
            path: "dir/untracked.txt",
            kind: "untracked",
            patch: expect.stringContaining("+fresh\n"),
          },
        ],
        truncated: true,
      })
    })

    test("tells apart a file and a directory with one path", async () => {
      const replaced = createTestRepository()
      try {
        replaced.write("p", "file\n")
        replaced.git(["add", "."])
        replaced.git(["commit", "--quiet", "-m", "initial"])
        replaced.git(["rm", "--quiet", "p"])
        replaced.write("p/q", "nested\n")
        replaced.git(["add", "."])
        const fileDiffs = await readPatches("staged", ["p"], replaced.root)
        expect(fileDiffs).toEqual([{ path: "p", patch: expect.stringContaining("-file\n") }])
        expect(fileDiffs[0]).not.toMatchObject({ patch: expect.stringContaining("nested") })
        expect(await readPatches("staged", ["p/"], replaced.root)).toEqual([
          { path: "p/q", patch: expect.stringContaining("+nested\n") },
        ])
      } finally {
        replaced.remove()
      }
    })

    describe("staged renames", () => {
      /** Commits `before`, replaces the tree with `after`, stages it, and reads the staged patches at `path`. */
      async function readRename(
        before: Record<string, string>,
        after: Record<string, string>,
        path: string,
      ) {
        const renamed = createTestRepository()
        try {
          for (const [file, content] of Object.entries(before)) renamed.write(file, content)
          renamed.git(["add", "."])
          renamed.git(["commit", "--quiet", "-m", "initial"])
          renamed.git(["rm", "--quiet", "-r", "."])
          for (const [file, content] of Object.entries(after)) renamed.write(file, content)
          renamed.git(["add", "."])
          return await readPatches("staged", [path], renamed.root)
        } finally {
          renamed.remove()
        }
      }

      test("shows a file moved into a directory of its path without the directory's other files", async () => {
        const files = await readRename(
          { p: "moved\n".repeat(10) },
          // An addition beside the rename that alone exceeds the diff budget.
          { "p/q": "moved\n".repeat(10), "p/other": "other\n".repeat(maxDiffJsonBytes / 6 + 1) },
          "p/q",
        )
        expect(files).toEqual([
          { path: "p/q", patch: expect.stringContaining("rename from p\nrename to p/q\n") },
        ])
        expect(files[0]).not.toMatchObject({ patch: expect.stringContaining("other") })
      })

      test("shows a file moved out of a directory of its path without the directory's other files", async () => {
        const files = await readRename(
          { "p/q": "moved\n".repeat(10), "p/other": "other\n".repeat(10) },
          { p: "moved\n".repeat(10), x: "other\n".repeat(10) },
          "p",
        )
        expect(files).toEqual([
          { path: "p", patch: expect.stringContaining("rename from p/q\nrename to p\n") },
        ])
        expect(files[0]).not.toMatchObject({ patch: expect.stringContaining("other") })
      })

      test("finds a rename whose paths git quotes", async () => {
        const files = await readRename(
          { 'say "hi".txt': "moved\n".repeat(10) },
          { "tab\there.txt": "moved\n".repeat(10) },
          "tab\there.txt",
        )
        expect(files).toEqual([
          {
            path: "tab\there.txt",
            patch: expect.stringContaining(
              'rename from "say \\"hi\\".txt"\nrename to "tab\\there.txt"\n',
            ),
          },
        ])
      })
    })

    test("reads only the changes on the requested side", async () => {
      expect(await readPatches("staged", ["dir/"])).toEqual([])
    })

    test("does not read a file that the status does not list", async () => {
      expect(
        await readPatches("unstaged", ["secret.txt", "missing.txt", "../outside.txt"]),
      ).toEqual([])
    })

    test("reads a staged copy without the source's own changes", async () => {
      const copies = createTestRepository()
      try {
        copies.write("source.txt", "line\n".repeat(20))
        copies.git(["add", "."])
        copies.git(["commit", "--quiet", "-m", "initial"])
        copies.git(["config", "status.renames", "copies"])
        copies.write("copy.txt", "line\n".repeat(20))
        copies.write("source.txt", "line\n".repeat(20) + "edited\n")
        copies.git(["add", "."])
        const status = await readStatusOutcome(copies.root)
        expect(status.outcome === "available" && status.staged).toContainEqual({
          path: "copy.txt",
          origPath: "source.txt",
          kind: "copied",
        })
        const result = await readDiffsOutcome(copies.root, "staged", ["copy.txt"])
        const patch =
          result.outcome === "available" && result.files[0]?.outcome === "patch"
            ? result.files[0].patch
            : ""
        expect(result.outcome === "available" && result.files.length).toBe(1)
        expect(patch).toContain("+line\n")
        expect(patch).not.toContain("edited")
      } finally {
        copies.remove()
      }
    })

    test("reports a directory outside a repository", async () => {
      const outside = mkdtempSync(join(tmpdir(), "git-sieve-outside-"))
      try {
        expect(await readDiffsOutcome(outside, "unstaged", ["a"])).toEqual({
          outcome: "not_git_repo",
        })
        expect(await readStatusOutcome(outside)).toEqual({ outcome: "not_git_repo" })
      } finally {
        rmSync(outside, { recursive: true, force: true })
      }
    })
  })
})

describe("marks of files missing from the working tree", () => {
  let repository: TestRepository

  beforeAll(() => {
    repository = createTestRepository()
    repository.write("dir/kept.txt", "kept\n")
    repository.write("dir/gone.txt", "gone\n")
    repository.git(["add", "."])
    repository.git(["commit", "--quiet", "-m", "initial"])
    repository.write("dir/kept.txt", "changed\n")
    repository.removePath("dir/gone.txt")
  })

  afterAll(() => {
    repository.remove()
  })

  test("marks a deleted file in the status, and not a modified one", async () => {
    const status = await readStatusOutcome(repository.root)
    expect(status.outcome === "available" && status.unstaged).toEqual([
      { path: "dir/gone.txt", kind: "deleted", cannotOpen: true },
      { path: "dir/kept.txt", kind: "modified" },
    ])
  })

  test("marks a deleted file among the diffs of a directory, and not a modified one", async () => {
    const diffs = await readDiffsOutcome(repository.root, "unstaged", ["dir/"])
    expect(
      diffs.outcome === "available" &&
        diffs.files.map(({ path, cannotOpen }) => ({ path, cannotOpen })),
    ).toEqual([
      { path: "dir/gone.txt", cannotOpen: true },
      { path: "dir/kept.txt", cannotOpen: undefined },
    ])
  })

  test("checks only the files of the diffs it returns", async () => {
    vi.mocked(findUnopenableFiles).mockClear()
    await readDiffsOutcome(repository.root, "unstaged", ["dir/kept.txt"])
    expect(vi.mocked(findUnopenableFiles).mock.calls.map(([, , paths]) => [...paths])).toEqual([
      ["dir/kept.txt"],
    ])
  })

  test("keeps a status of many marked changes within the RPC limit", async () => {
    const deleted = (side: string) =>
      Array.from({ length: 15_000 }, (_, index): Change => ({
        path: `${"удалённый каталог/".repeat(10)}${side} ${index}.txt`,
        kind: "deleted",
      }))
    vi.mocked(readStatus).mockResolvedValueOnce({
      unstaged: deleted("unstaged"),
      staged: deleted("staged"),
      skipped: { unstaged: [], staged: [] },
      uncommittedSubmodules: [],
      upstream: null,
      branch: "main",
    })
    const status = await readStatusOutcome(repository.root)
    expect({
      truncated: status.outcome === "available" && status.truncated,
      isMarked: status.outcome === "available" && status.staged[0]?.cannotOpen,
      isWithinRpcLimit: Buffer.byteLength(JSON.stringify(status)) < 8 * 1024 * 1024,
      stagedCount: status.outcome === "available" && status.stagedCount,
    }).toEqual({ truncated: true, isMarked: true, isWithinRpcLimit: true, stagedCount: 15_000 })
  })
})
