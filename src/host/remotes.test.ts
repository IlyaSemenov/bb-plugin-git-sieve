import { appendFileSync } from "node:fs"
import { join } from "node:path"

import { afterEach, beforeEach, expect, test, vi } from "vitest"

import { readRemotes } from "./remotes"
import { createTestRepository, type TestRepository } from "./testing"

let repository: TestRepository

beforeEach(() => {
  // Keeps the remotes of the host's own settings out of the test.
  vi.stubEnv("GIT_CONFIG_GLOBAL", "/dev/null")
  vi.stubEnv("GIT_CONFIG_NOSYSTEM", "1")
  repository = createTestRepository()
})

afterEach(() => {
  vi.unstubAllEnvs()
  repository.remove()
})

test("leaves out the remotes that a sync request cannot name", async () => {
  repository.git(["remote", "add", "origin", "../origin"])
  repository.git(["config", "remote.-fork.url", "../fork"])
  repository.git(["config", "remote.y\uFFFD.url", "../y"])
  // A name with the byte FF, which is not UTF-8 and decodes to U+FFFD.
  appendFileSync(
    join(repository.root, ".git/config"),
    Buffer.concat([
      Buffer.from('[remote "x'),
      Buffer.from([0xff]),
      Buffer.from('"]\n\turl = ../x\n'),
    ]),
  )
  expect(await readRemotes(repository.root)).toEqual(["origin"])
})
