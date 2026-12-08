// Reads the unstaged and staged changes of a repository from `git status --porcelain=v2`.

import type { Change, ChangeKind, Side } from "../../contracts/changes"
import type { Upstream } from "../../contracts/sync"
import { GitOutputTooLargeError, runGitBuffer } from "../git"

const kindsByCode: Readonly<Record<string, ChangeKind>> = {
  A: "added",
  C: "copied",
  D: "deleted",
  M: "modified",
  R: "renamed",
  T: "type-changed",
}

/** Splits `record` at its first `count` spaces: the fields before a path, which may contain spaces, and the path. */
function splitRecord(record: string, count: number) {
  const fields: string[] = []
  let start = 0
  for (let index = 0; index < count; index++) {
    const end = record.indexOf(" ", start)
    if (end === -1) throw new Error(`Malformed git status record: ${record}`)
    fields.push(record.slice(start, end))
    start = end + 1
  }
  return { fields, path: record.slice(start) }
}

/** The change one status code of an `XY` pair describes, or null for `.`, which means unchanged. */
function toChange(code: string, path: string, origPath: string | undefined): Change | null {
  if (code === ".") return null
  const kind = kindsByCode[code]
  if (kind === undefined) throw new Error(`Unknown git status code: ${code}`)
  return kind === "renamed" || kind === "copied" ? { path, origPath, kind } : { path, kind }
}

/** One NUL-separated field of `git status -z` output; `valid` is false when its bytes are not UTF-8, so `text` holds replacement characters. */
interface StatusRecord {
  text: string
  valid: boolean
}

// `ignoreBOM` keeps a leading U+FEFF, which starts the original path of a rename when its name does.
const strictDecoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })

/** Splits the raw output of `git status -z` into its NUL-separated records. */
export function decodeRecords(output: Buffer): StatusRecord[] {
  const records: StatusRecord[] = []
  let start = 0
  while (start < output.length) {
    let end = output.indexOf(0, start)
    if (end === -1) end = output.length
    const bytes = output.subarray(start, end)
    try {
      records.push({ text: strictDecoder.decode(bytes), valid: true })
    } catch {
      records.push({ text: bytes.toString("utf8"), valid: false })
    }
    start = end + 1
  }
  return records
}

/** The changes of each side that `git status` lists, and the paths, decoded with replacement characters, of those left out because a name they need is not UTF-8. */
export interface ParsedStatus {
  unstaged: Change[]
  staged: Change[]
  skipped: Record<Side, string[]>
  /** The paths of submodules whose unstaged change lies in their own working tree only, with no new commit that the index could record. */
  uncommittedSubmodules: string[]
  /** How the branch differs from its upstream, which only a status read with `--branch` reports; null without one. */
  upstream: Upstream
  /** The current branch, such as `main`, which only a status read with `--branch` reports; null when HEAD is detached or the read had no `--branch`. */
  branch: string | null
}

/** Returns the branch that the header `# branch.head <name>` names, or null for `(detached)`, which git prints for a detached HEAD. */
function readBranchHeader(record: string) {
  const name = record.slice("# branch.head ".length)
  return name === "(detached)" ? null : name
}

/** Returns `upstream` with what the header `record` says about it: `# branch.upstream <name>` names it, and `# branch.ab +<ahead> -<behind>`, which git prints after it only when the upstream branch exists, counts the commits. */
function readUpstreamHeader(upstream: Upstream, record: string): Upstream {
  const name = /^# branch\.upstream (.+)$/.exec(record)?.[1]
  if (name !== undefined) return { name, counts: null }
  const counts = /^# branch\.ab \+(\d+) -(\d+)$/.exec(record)
  if (counts === null || upstream === null) return upstream
  return { ...upstream, counts: { ahead: Number(counts[1]), behind: Number(counts[2]) } }
}

/**
 * Parses the records of `git status --porcelain=v2 -z` into unstaged and staged changes.
 *
 * The `X` code of a record is the staged change and its `Y` code the unstaged one, so a partly staged file yields both.
 * Untracked and unmerged files are unstaged changes only.
 * A change is skipped when its path, or the original path of a rename or copy, is not UTF-8: its decoded name could name another file.
 */
export function parseStatus(records: readonly StatusRecord[]): ParsedStatus {
  const status: ParsedStatus = {
    unstaged: [],
    staged: [],
    skipped: { unstaged: [], staged: [] },
    uncommittedSubmodules: [],
    upstream: null,
    branch: null,
  }
  const add = (side: Side, change: Change | null, valid: boolean) => {
    if (change === null) return
    if (valid) status[side].push(change)
    else status.skipped[side].push(change.path)
  }
  for (let index = 0; index < records.length; index++) {
    const { text: record, valid } = records[index]!
    if (record === "") continue
    switch (record[0]) {
      case "#":
        if (record.startsWith("# branch.head ")) status.branch = readBranchHeader(record)
        else status.upstream = readUpstreamHeader(status.upstream, record)
        break
      // Ignored files.
      case "!":
        break
      case "?":
        add("unstaged", { path: record.slice(2), kind: "untracked" }, valid)
        break
      case "u":
        add("unstaged", { path: splitRecord(record, 10).path, kind: "conflicted" }, valid)
        break
      case "1":
      case "2": {
        const isRenameOrCopy = record[0] === "2"
        const { fields, path } = splitRecord(record, isRenameOrCopy ? 9 : 8)
        // A rename or copy record has its original path in the next NUL-separated field.
        const origPathRecord = isRenameOrCopy ? records[++index] : undefined
        const xy = fields[1]!
        // `S<c><m><u>` describes a submodule: a new commit, modified files, and untracked files in it; a deleted submodule's gitlink can be staged.
        const [submodule, newCommit, modified, untracked] = fields[2]!
        const isUncommittedWork = newCommit === "." && (modified === "M" || untracked === "U")
        if (submodule === "S" && isUncommittedWork && xy[1] === "M" && valid) {
          status.uncommittedSubmodules.push(path)
        }
        for (const [side, code] of [
          ["staged", xy[0]!],
          ["unstaged", xy[1]!],
        ] as const) {
          const change = toChange(code, path, origPathRecord?.text)
          // Only a rename or a copy needs the original path.
          add(side, change, valid && (change?.origPath === undefined || origPathRecord!.valid))
        }
        break
      }
      default:
        throw new Error(`Unknown git status record: ${record}`)
    }
  }
  return status
}

/** The most bytes of `git status` output to read: far more than a response carries, so that `limitStatus` can cut a long list. */
const maxStatusOutputBytes = 64 * 1024 * 1024

/**
 * Reads the unstaged and staged changes of the repository at `root`, listing every untracked file, and with `withUpstream` how the branch differs from its upstream.
 *
 * It rejects when the status output exceeds {@link maxStatusOutputBytes}: a working tree with that many changes, such as hundreds of thousands of untracked files, is not supported.
 */
export async function readStatus(
  root: string,
  { signal, withUpstream = false }: { signal?: AbortSignal; withUpstream?: boolean } = {},
) {
  try {
    const output = await runGitBuffer(
      root,
      [
        "status",
        "--porcelain=v2",
        "-z",
        "--untracked-files=all",
        // Only on request: counting the commits of far apart branches walks their history.
        ...(withUpstream ? ["--branch"] : []),
      ],
      { signal, maxOutputBytes: maxStatusOutputBytes },
    )
    return parseStatus(decodeRecords(output))
  } catch (error) {
    if (error instanceof GitOutputTooLargeError) {
      throw new Error("The working tree has too many changes to list.", { cause: error })
    }
    throw error
  }
}
