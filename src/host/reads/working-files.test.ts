import { mkdirSync, symlinkSync } from "node:fs"
import { realpath } from "node:fs/promises"
import { join } from "node:path"

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

import { createTestRepository, type TestRepository } from "../testing"

import { findUnopenableFiles } from "./working-files"

// Lets a test hold file checks in flight.
vi.mock("node:fs/promises", async importOriginal => {
  const fs = await importOriginal<typeof import("node:fs/promises")>()
  return { ...fs, realpath: vi.fn(fs.realpath) }
})

describe("findUnopenableFiles", () => {
  let repository: TestRepository

  beforeEach(() => {
    repository = createTestRepository()
  })

  afterEach(() => {
    repository.remove()
  })

  const findUnopenable = async (paths: string[], workspacePrefix = "", signal?: AbortSignal) =>
    [...(await findUnopenableFiles(repository.root, workspacePrefix, paths, signal))].sort()

  test("finds a path that holds no file, and not one that holds a file", async () => {
    repository.write("kept.txt", "kept\n")
    expect(await findUnopenable(["deleted.txt", "kept.txt"])).toEqual(["deleted.txt"])
  })

  test("finds directories, such as submodules and nested repositories", async () => {
    mkdirSync(join(repository.root, "sub"))
    mkdirSync(join(repository.root, "nested"))
    expect(await findUnopenable(["sub", "nested/"])).toEqual(["nested/", "sub"])
  })

  test("follows symbolic links to what they name, as bb's preview does", async () => {
    repository.write("target.txt", "target\n")
    mkdirSync(join(repository.root, "target dir"))
    symlinkSync("target.txt", join(repository.root, "to file"))
    symlinkSync("target dir", join(repository.root, "to dir"))
    symlinkSync("gone.txt", join(repository.root, "broken"))
    expect(await findUnopenable(["to file", "to dir", "broken"])).toEqual(["broken", "to dir"])
  })

  test("finds a path outside the workspace and a link out of it, and not a file inside it", async () => {
    repository.write("pkg/inside.txt", "inside\n")
    repository.write("other/outside.txt", "outside\n")
    symlinkSync("inside.txt", join(repository.root, "pkg/to inside"))
    symlinkSync("../other/outside.txt", join(repository.root, "pkg/to outside"))
    symlinkSync("../pkg/inside.txt", join(repository.root, "other/into workspace"))
    symlinkSync("../pkg", join(repository.root, "other/alias"))
    expect(
      await findUnopenable(
        [
          "pkg/to inside",
          "pkg/to outside",
          "other/outside.txt",
          "other/into workspace",
          "other/alias/inside.txt",
        ],
        "pkg/",
      ),
    ).toEqual([
      "other/alias/inside.txt",
      "other/into workspace",
      "other/outside.txt",
      "pkg/to outside",
    ])
  })

  test("rejects an aborted signal even with no paths to check", async () => {
    await expect(findUnopenable([], "", AbortSignal.abort(new Error("cancelled")))).rejects.toThrow(
      "cancelled",
    )
  })

  describe("with checks held in flight", () => {
    let started: string[]
    let release: () => void

    beforeEach(() => {
      started = []
      const released = new Promise<void>(resolve => {
        release = resolve
      })
      const original = vi.mocked(realpath).getMockImplementation()!
      vi.mocked(realpath).mockImplementation(async (path, options) => {
        // Holds the checks of the files, not of the root, which is the workspace.
        if (String(path) !== repository.root) {
          started.push(String(path))
          await released
        }
        return original(path, options)
      })
    })

    afterEach(() => {
      vi.mocked(realpath).mockRestore()
    })

    test("runs at most 16 checks at once", async () => {
      const paths = Array.from({ length: 17 }, (_, index) => `${index}`)
      const result = findUnopenable(paths)
      await vi.waitFor(() => expect(started).toHaveLength(16))
      release()
      expect(await result).toHaveLength(17)
    })

    test("rejects when the signal aborts during the last checks", async () => {
      const controller = new AbortController()
      const result = findUnopenable(["a"], "", controller.signal)
      await vi.waitFor(() => expect(started).toHaveLength(1))
      controller.abort(new Error("cancelled"))
      release()
      await expect(result).rejects.toThrow("cancelled")
    })
  })
})
