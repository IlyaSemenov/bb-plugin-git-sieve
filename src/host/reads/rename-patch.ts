// Picks one rename out of the patch that git prints for both of its paths, as the patch arrives.

import { createByteSink } from "../byte-sink"

/** The escapes of `git diff` for the characters that make it quote a path. */
const escapes: Readonly<Record<string, string>> = {
  "\x07": "\\a",
  "\b": "\\b",
  "\t": "\\t",
  "\n": "\\n",
  "\v": "\\v",
  "\f": "\\f",
  "\r": "\\r",
  '"': '\\"',
  "\\": "\\\\",
}

/**
 * Quotes `path` as `git diff` prints it with `core.quotePath=false`: unchanged, or in double quotes with C escapes when it has a quote, a backslash, or a control character.
 */
export function quoteGitPath(path: string) {
  // oxlint-disable-next-line no-control-regex
  if (!/["\\\x00-\x1f\x7f]/.test(path)) return path
  const quoted = path.replace(
    // oxlint-disable-next-line no-control-regex
    /["\\\x00-\x1f\x7f]/g,
    char => escapes[char] ?? `\\${char.charCodeAt(0).toString(8).padStart(3, "0")}`,
  )
  return `"${quoted}"`
}

/** The result of picking a rename: its patch, a patch over the budget, or none when git did not pair the paths. */
export type RenamePick =
  | { outcome: "patch"; patch: string }
  | { outcome: "too_large" }
  | { outcome: "missing" }

const sectionStart = Buffer.from("diff --git ")
const lineFeed = 0x0a

/** Whether `byte` starts a line of git's extended header, such as `rename from`, all of which start with a lowercase word, unlike `---`, `@@`, and `Binary files` after them. */
function isHeaderStart(byte: number) {
  return byte >= 0x61 && byte <= 0x7a
}

/**
 * Creates a picker of the file section that renames `from` to `to` out of a patch fed to `push` chunk by chunk.
 *
 * A pathspec of a path also matches the files under a directory of that path, so a patch for both paths of a rename such as `p/q` to `p` can hold other files of any size, such as the deletion of `p/other`.
 * The picker keeps the rename's section only, up to `maxBytes`, and of other sections no more than their header lines, which hold a path or two.
 */
export function createRenamePicker(from: string, to: string, maxBytes: number) {
  const fromLine = Buffer.from(`rename from ${quoteGitPath(from)}\n`)
  const toLine = Buffer.from(`rename to ${quoteGitPath(to)}\n`)
  // In `header`, a section's header lines are kept until they show whether it is the rename; in `skip`, the section is another file's.
  let state: "skip" | "header" | "matched" | "too_large" | "done" = "skip"
  // The header lines of the current section until it matches, then the section's bytes.
  let header: Buffer[] = []
  const section = createByteSink()
  // How the current line is read: its start until it shows whether it starts a section, then into the section, into a header line, or nowhere.
  let lineMode: "probe" | "section" | "header" | "drop" = "probe"
  const probe = Buffer.alloc(sectionStart.length)
  let probeBytes = 0
  let headerLine: Buffer[] = []

  function addToSection(bytes: Buffer) {
    if (section.size + bytes.length > maxBytes) state = "too_large"
    else section.write(bytes)
  }

  function resolveProbe() {
    const start = probe.subarray(0, probeBytes)
    probeBytes = 0
    if (start.equals(sectionStart)) {
      if (state === "matched") {
        state = "done"
        return
      }
      state = "header"
      header = []
      lineMode = "header"
      headerLine = [Buffer.from(start)]
    } else if (state === "matched") {
      lineMode = "section"
      addToSection(start)
    } else if (state === "header" && isHeaderStart(start[0]!)) {
      lineMode = "header"
      headerLine = [Buffer.from(start)]
    } else {
      // The header ended without the rename's lines.
      if (state === "header") state = "skip"
      lineMode = "drop"
    }
  }

  function endHeaderLine() {
    const line = Buffer.concat(headerLine)
    headerLine = []
    const previousLine = header.at(-1)
    header.push(line)
    if (!line.equals(toLine) || !previousLine?.equals(fromLine)) return
    // Only the rename's section takes blocks, rather than every file whose header is read.
    for (const kept of header) section.write(kept)
    header = []
    // A rename without changes may end with this line, so its header alone must fit the budget.
    state = section.size > maxBytes ? "too_large" : "matched"
  }

  function isPicking() {
    return state !== "too_large" && state !== "done"
  }

  return {
    /** Feeds the next chunk of the patch; returns false once the rest of the patch cannot change the pick. */
    push(chunk: Buffer) {
      let start = 0
      while (isPicking() && start < chunk.length) {
        const end = chunk.indexOf(lineFeed, start)
        const endsLine = end !== -1
        let piece = chunk.subarray(start, endsLine ? end + 1 : chunk.length)
        start += piece.length
        if (lineMode === "probe") {
          const copied = piece.copy(probe, probeBytes, 0, sectionStart.length - probeBytes)
          probeBytes += copied
          piece = piece.subarray(copied)
          if (probeBytes < sectionStart.length && !endsLine) continue
          resolveProbe()
          if (!isPicking()) break
        }
        if (lineMode === "section") addToSection(piece)
        else if (lineMode === "header") headerLine.push(piece)
        if (!endsLine) continue
        if (lineMode === "header") endHeaderLine()
        lineMode = "probe"
      }
      return isPicking()
    },
    /** Ends the patch and returns the pick. */
    end(): RenamePick {
      if (isPicking() && probeBytes > 0) resolveProbe()
      if (isPicking() && lineMode === "header") endHeaderLine()
      if (state === "too_large") return { outcome: "too_large" }
      if (state === "matched" || state === "done") {
        return { outcome: "patch", patch: section.toBuffer().toString("utf8") }
      }
      return { outcome: "missing" }
    },
  }
}
