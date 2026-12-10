// The revision of a patch, by which the frontend tells whether the texts of a file belong to its patch.

/** Returns the line of `patch` in which git names the contents of both sides of the file, or null for a patch without that line, such as one of a rename without changes. */
export function toPatchRevision(patch: string) {
  // Every line of the file itself has a prefix, so only git's header matches.
  return /^index .+$/m.exec(patch)?.[0] ?? null
}
