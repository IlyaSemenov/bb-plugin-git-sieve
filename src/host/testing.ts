// Temporary git repositories for host tests.

import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

/** A temporary directory with a git repository, which `remove` deletes. */
export interface TestRepository {
  root: string
  /** Runs git in the repository, with `input` on its standard input. */
  git(args: readonly string[], input?: string | Buffer): void
  /** Writes a file at a path relative to the repository root, creating its directories. */
  write(path: string, content: string): void
  /** Deletes a file or directory at a path relative to the repository root. */
  removePath(path: string): void
  remove(): void
}

/** Creates a temporary git repository, named `name` inside a fresh temporary directory. */
export function createTestRepository(name = "repository"): TestRepository {
  const parent = realpathSync(mkdtempSync(join(tmpdir(), "git-sieve-")))
  const root = join(parent, name)
  mkdirSync(root)
  const git = (args: readonly string[], input?: string | Buffer) =>
    void execFileSync(
      "git",
      ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args],
      { cwd: root, input },
    )
  // Names the branch, so that tests do not depend on `init.defaultBranch` of the machine.
  git(["init", "--quiet", "--initial-branch=main"])
  return {
    root,
    git,
    write: (path, content) => {
      mkdirSync(dirname(join(root, path)), { recursive: true })
      writeFileSync(join(root, path), content)
    },
    removePath: path => rmSync(join(root, path), { recursive: true, force: true }),
    remove: () => rmSync(parent, { recursive: true, force: true }),
  }
}
