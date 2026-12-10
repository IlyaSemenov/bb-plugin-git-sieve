// Reads the whole text of both sides of a changed file, so that its diff can expand its unmodified lines.

import type { Change, FileTextsResult, Side } from "../../contracts/changes"
import { toPatchRevision } from "../../contracts/patch-revision"

import { maxDiffJsonBytes, readFileDiff } from "./diff"

const unavailable = (message: string) => ({ outcome: "unavailable" as const, message })

/**
 * Reads the texts of `change` on `side` of the repository at `root`.
 *
 * It takes both sides from one diff that shows the whole file, so that they have the line endings and filters that git applied for the file's patch.
 */
export async function readFileTexts(
  root: string,
  side: Side,
  change: Change,
  signal?: AbortSignal,
): Promise<FileTextsResult> {
  const diff = await readFileDiff(root, side, change, { extent: "whole", signal })
  if (diff.outcome === "error") return unavailable(diff.message)
  const tooLarge = unavailable("The file is too large to expand.")
  if (diff.outcome === "omitted") return tooLarge
  const contents = toFileContents(diff.patch)
  const revision = toPatchRevision(diff.patch)
  if (contents === null || revision === null) {
    return unavailable("Could not expand the unmodified lines of this file.")
  }
  const texts = {
    old: { path: change.origPath ?? change.path, content: contents.old },
    new: { path: change.path, content: contents.new },
  }
  // Both sides repeat the unmodified lines, so they can take twice the bytes of the diff.
  return Buffer.byteLength(JSON.stringify(texts)) > maxDiffJsonBytes
    ? tooLarge
    : { outcome: "available", texts, revision }
}

/**
 * Returns the contents of both sides of the file of `patch`, which must show the whole file.
 *
 * It returns null for a patch that is not of one hunk, such as that of a binary file, a type change, or a conflict.
 */
export function toFileContents(patch: string) {
  const headerEnd = patch.indexOf("\n@@ ")
  if (headerEnd === -1) return null
  const [, ...lines] = patch.slice(headerEnd + 1).split("\n")
  // `split` leaves an empty string after the last newline.
  if (lines.at(-1) === "") lines.pop()
  const contents = { old: "", new: "" }
  let lastSides: readonly ("old" | "new")[] = []
  for (const line of lines) {
    if (line.startsWith("\\")) {
      // `\ No newline at end of file`
      for (const side of lastSides) contents[side] = contents[side].slice(0, -1)
      continue
    }
    if (line.startsWith(" ")) lastSides = ["old", "new"]
    else if (line.startsWith("-")) lastSides = ["old"]
    else if (line.startsWith("+")) lastSides = ["new"]
    else return null
    for (const side of lastSides) contents[side] += `${line.slice(1)}\n`
  }
  return contents
}
