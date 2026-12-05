// Which changes of a status a request's selected paths name.

import type { Side } from "../../contracts/changes"

import type { ParsedStatus } from "./status"

/** Whether `path` lies in the directory `selected`, which ends with a slash, or is the file `selected`. */
function isSelected(path: string, selected: string) {
  // A file and a directory can share a path, such as a deleted file replaced with a directory, so only the slash tells which one is selected.
  return selected.endsWith("/") ? path.startsWith(selected) : path === selected
}

/**
 * Selects the changes on `side` at `paths`: each change whose path is a selected file or lies in a selected directory, which ends with a slash, or every change on `side` for `"all"`.
 *
 * The selection is `incomplete` when a change that the status skipped may lie in it.
 */
export function selectChanges(
  status: Pick<ParsedStatus, Side | "skipped">,
  side: Side,
  paths: readonly string[] | "all",
) {
  const isRequested = (path: string) =>
    paths === "all" || paths.some(selected => isSelected(path, selected))
  return {
    changes: status[side].filter(({ path }) => isRequested(path)),
    // A selected path is UTF-8 and its directories end at a `/`, so a skipped path in it keeps the selected prefix after its lossy decoding; a match can only overstate.
    incomplete: status.skipped[side].some(isRequested),
  }
}
