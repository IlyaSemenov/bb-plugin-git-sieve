// Reads the remotes of a repository, which the status lists and a push that sets the upstream must name.

import { runGit } from "./git"

/**
 * Reads the names of the remotes of the repository at `root` that a sync request can name, in git's order.
 *
 * It leaves out a name that starts with a dash, which git would read as an option, and any name that holds U+FFFD once decoded, since a name that is not valid UTF-8 decodes to it and would then name another path.
 */
export async function readRemotes(root: string, signal?: AbortSignal) {
  return (await runGit(root, ["remote"], { signal }))
    .split("\n")
    .filter(name => name !== "" && !name.startsWith("-") && !name.includes("\uFFFD"))
}
