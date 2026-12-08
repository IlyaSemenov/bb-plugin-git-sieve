import { describe, expect, test } from "vitest"

import { decodeRecords, parseStatus } from "./status"

/** Joins porcelain v2 records as `git status -z` prints them. */
function toOutput(...records: (string | Buffer)[]) {
  return Buffer.concat(records.map(record => Buffer.concat([Buffer.from(record), Buffer.of(0)])))
}

/** Parses porcelain v2 records as `readStatus` does. */
function parse(...records: (string | Buffer)[]) {
  return parseStatus(decodeRecords(toOutput(...records)))
}

/** A record field whose bytes are not UTF-8: `prefix` followed by the byte 0xff. */
function toInvalidField(prefix: string) {
  return Buffer.concat([Buffer.from(prefix), Buffer.of(0xff)])
}

const modes = "N... 100644 100644 100644"
const hashes = "1111111111111111111111111111111111111111 2222222222222222222222222222222222222222"

describe("parseStatus", () => {
  test("splits a partly staged file into a staged and an unstaged change", () => {
    expect(parse(`1 MM ${modes} ${hashes} src/app.ts`)).toEqual({
      unstaged: [{ path: "src/app.ts", kind: "modified" }],
      staged: [{ path: "src/app.ts", kind: "modified" }],
      skipped: { unstaged: [], staged: [] },
      uncommittedSubmodules: [],
      upstream: null,
      isDetached: false,
    })
  })

  test("reads a change on one side only", () => {
    expect(
      parse(
        `1 A. ${modes} ${hashes} added.ts`,
        `1 .D ${modes} ${hashes} deleted.ts`,
        `1 .T ${modes} ${hashes} link`,
      ),
    ).toEqual({
      unstaged: [
        { path: "deleted.ts", kind: "deleted" },
        { path: "link", kind: "type-changed" },
      ],
      staged: [{ path: "added.ts", kind: "added" }],
      skipped: { unstaged: [], staged: [] },
      uncommittedSubmodules: [],
      upstream: null,
      isDetached: false,
    })
  })

  test("keeps spaces in paths", () => {
    expect(parse(`1 .M ${modes} ${hashes} docs/read me.md`, "? notes/to do.txt")).toEqual({
      unstaged: [
        { path: "docs/read me.md", kind: "modified" },
        { path: "notes/to do.txt", kind: "untracked" },
      ],
      staged: [],
      skipped: { unstaged: [], staged: [] },
      uncommittedSubmodules: [],
      upstream: null,
      isDetached: false,
    })
  })

  test("reads the original path of a rename from the next field", () => {
    expect(parse(`2 RM ${modes} ${hashes} R100 new name.ts`, "old name.ts", "? after.ts")).toEqual({
      unstaged: [
        { path: "new name.ts", kind: "modified" },
        { path: "after.ts", kind: "untracked" },
      ],
      staged: [{ path: "new name.ts", origPath: "old name.ts", kind: "renamed" }],
      skipped: { unstaged: [], staged: [] },
      uncommittedSubmodules: [],
      upstream: null,
      isDetached: false,
    })
  })

  test("reads a copy", () => {
    expect(parse(`2 C. ${modes} ${hashes} C75 copy.ts`, "source.ts")).toEqual({
      unstaged: [],
      staged: [{ path: "copy.ts", origPath: "source.ts", kind: "copied" }],
      skipped: { unstaged: [], staged: [] },
      uncommittedSubmodules: [],
      upstream: null,
      isDetached: false,
    })
  })

  test("reads an unmerged file as an unstaged conflict", () => {
    const unmergedModes = "N... 100644 100644 100644 100644"
    const unmergedHashes = `${hashes} 3333333333333333333333333333333333333333`
    expect(parse(`u UU ${unmergedModes} ${unmergedHashes} merge me.ts`)).toEqual({
      unstaged: [{ path: "merge me.ts", kind: "conflicted" }],
      staged: [],
      skipped: { unstaged: [], staged: [] },
      uncommittedSubmodules: [],
      upstream: null,
      isDetached: false,
    })
  })

  test("skips a change whose path is not UTF-8 on its side", () => {
    expect(
      parse(
        toInvalidField("? untracked"),
        `1 .M ${modes} ${hashes} good.ts`,
        toInvalidField(`1 M. ${modes} ${hashes} staged`),
        toInvalidField(
          `u UU N... 100644 100644 100644 100644 ${hashes} ${hashes.slice(0, 40)} conflicted`,
        ),
      ),
    ).toEqual({
      unstaged: [{ path: "good.ts", kind: "modified" }],
      staged: [],
      skipped: { unstaged: ["untracked\uFFFD", "conflicted\uFFFD"], staged: ["staged\uFFFD"] },
      uncommittedSubmodules: [],
      upstream: null,
      isDetached: false,
    })
  })

  test("skips only the rename of a renamed and modified file whose original path is not UTF-8", () => {
    expect(
      parse(`2 RM ${modes} ${hashes} R100 new.ts`, toInvalidField("? old"), "? after.ts"),
    ).toEqual({
      unstaged: [
        { path: "new.ts", kind: "modified" },
        { path: "after.ts", kind: "untracked" },
      ],
      staged: [],
      skipped: { unstaged: [], staged: ["new.ts"] },
      uncommittedSubmodules: [],
      upstream: null,
      isDetached: false,
    })
  })

  test("keeps a leading byte order mark in the original path of a rename", () => {
    expect(parse(`2 R. ${modes} ${hashes} R100 new.ts`, "\uFEFFold.ts").staged).toEqual([
      { path: "new.ts", origPath: "\uFEFFold.ts", kind: "renamed" },
    ])
  })

  test("lists the submodules whose unstaged change has no new commit", () => {
    expect(
      parse(
        `1 .M S.M. 160000 160000 160000 ${hashes} dirty`,
        `1 .M SCM. 160000 160000 160000 ${hashes} moved`,
        `1 .D S... 160000 160000 000000 ${hashes} deleted`,
      ),
    ).toMatchObject({ uncommittedSubmodules: ["dirty"] })
  })

  test("ignores the branch oid header and ignored files", () => {
    expect(parse("# branch.oid (initial)", "! build/out.js")).toEqual({
      unstaged: [],
      staged: [],
      skipped: { unstaged: [], staged: [] },
      uncommittedSubmodules: [],
      upstream: null,
      isDetached: false,
    })
  })

  test("reads how the branch differs from its upstream", () => {
    expect(
      parse(
        "# branch.oid 1111111111111111111111111111111111111111",
        "# branch.head main",
        "# branch.upstream origin/main",
        "# branch.ab +2 -1",
      ),
    ).toMatchObject({ upstream: { name: "origin/main", counts: { ahead: 2, behind: 1 } } })
  })

  test("reads an upstream whose branch is gone", () => {
    expect(
      parse(
        "# branch.oid 1111111111111111111111111111111111111111",
        "# branch.head main",
        "# branch.upstream origin/gone",
      ),
    ).toMatchObject({ upstream: { name: "origin/gone", counts: null } })
  })

  test("reads a detached HEAD, which has no upstream", () => {
    expect(
      parse("# branch.oid 1111111111111111111111111111111111111111", "# branch.head (detached)"),
    ).toMatchObject({ upstream: null, isDetached: true })
  })

  test("reads empty output as no changes", () => {
    expect(parse()).toEqual({
      unstaged: [],
      staged: [],
      skipped: { unstaged: [], staged: [] },
      uncommittedSubmodules: [],
      upstream: null,
      isDetached: false,
    })
  })

  test("rejects an unknown record", () => {
    expect(() => parse("x what")).toThrow("Unknown git status record")
  })
})

describe("decodeRecords", () => {
  test("tells apart a path that is not UTF-8 from one with a replacement character", () => {
    expect(decodeRecords(toOutput(toInvalidField("? "), "? \uFFFD"))).toEqual([
      { text: "? \uFFFD", valid: false },
      { text: "? \uFFFD", valid: true },
    ])
  })
})
