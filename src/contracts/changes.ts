// The changes of a git working tree, as the host reads them and the frontend shows them.

import * as z from "zod"

const changeKindSchema = z.enum([
  "added",
  "modified",
  "deleted",
  "renamed",
  "copied",
  "type-changed",
  "untracked",
  "conflicted",
])

/** What happened to a file on one side of the index. */
export type ChangeKind = z.infer<typeof changeKindSchema>

/** One changed file on one side of the index; paths are relative to the repository root. */
export const changeSchema = z.object({
  path: z.string().min(1),
  /** The path the file was renamed or copied from. */
  origPath: z.string().min(1).optional(),
  kind: changeKindSchema,
  /** Set when `path` does not name a regular file of the thread's workspace for bb's preview to open, such as a deleted file, a submodule, a nested repository, a file outside the workspace, or a link across its boundary. */
  cannotOpen: z.literal(true).optional(),
})

/** A changed file on one side of the index. */
export type Change = z.infer<typeof changeSchema>

/** A side of the index: `unstaged` compares the working tree with the index, `staged` the index with HEAD. */
export const sideSchema = z.enum(["unstaged", "staged"])

/** A side of the index. */
export type Side = z.infer<typeof sideSchema>

/**
 * The unstaged and staged changes of a repository; a partly staged file is in both.
 *
 * It is `truncated` when some changes are left out: those past the size budget of a side, and those whose names are not UTF-8.
 */
export const workingTreeChangesSchema = z.object({
  unstaged: z.array(changeSchema),
  staged: z.array(changeSchema),
  truncated: z.boolean(),
})

/** The unstaged and staged changes of a repository. */
export type WorkingTreeChanges = z.infer<typeof workingTreeChangesSchema>

/** The number of all staged changes, including those that a status leaves out of its lists. */
export const stagedCountSchema = z.number().int().nonnegative()

/** The path of the workspace from the root of its repository, with a trailing slash, or empty when the workspace is the root; bb names a workspace file from the workspace. */
export const workspacePrefixSchema = z.string()

/**
 * The path that bb's preview receives for the file at `path` from the repository root: `path` without the workspace's `workspacePrefix`.
 *
 * It is null when `path` does not start with `workspacePrefix`, for a file outside the workspace, which bb cannot open.
 */
export function toWorkspacePath(path: string, workspacePrefix: string) {
  return path.startsWith(workspacePrefix) ? path.slice(workspacePrefix.length) : null
}

/** The most paths one request may select. */
export const maxSelectedPaths = 500

/**
 * The selected files and directories of a request, such as a diff, relative to the repository root.
 *
 * A path without a trailing slash selects the change with exactly that path; a path with one selects every change whose path starts with it, such as `dir/` for `dir/a.txt`, or an untracked nested repository, which the status lists with a slash.
 */
export const selectedPathsSchema = z.array(z.string().min(1)).min(1).max(maxSelectedPaths)

/** The changes of a move: the selected paths, or `"all"` for every change on the side, whose count no request limit bounds. */
export const moveSelectionSchema = z.union([z.literal("all"), selectedPathsSchema])

const fileDiffBase = { path: z.string(), cannotOpen: changeSchema.shape.cannotOpen }

/** The diff of one changed file: its patch, or why there is none. */
export const fileDiffSchema = z.discriminatedUnion("outcome", [
  z.object({ outcome: z.literal("patch"), ...fileDiffBase, patch: z.string() }),
  z.object({ outcome: z.literal("omitted"), ...fileDiffBase, reason: z.enum(["too_large"]) }),
  z.object({ outcome: z.literal("error"), ...fileDiffBase, message: z.string() }),
])

/** The diff of one changed file. */
export type FileDiff = z.infer<typeof fileDiffSchema>

/**
 * The diffs of the selected changes, in the order of a change list's tree.
 *
 * It is `truncated` when some selected changes are left out: those past the file limit or the size budget of a response.
 * It is also `truncated` when a change whose name is not UTF-8 may lie in the selection, even if the selection turns out to be complete.
 */
export const diffsSchema = z.object({
  files: z.array(fileDiffSchema),
  truncated: z.boolean(),
})

/** The diffs of the selected changes. */
export type Diffs = z.infer<typeof diffsSchema>

/** One side of a changed file, as bb's diff takes it: its path on that side and its whole text. */
const fileTextSchema = z.object({ path: z.string(), content: z.string() })

/** The result of reading the whole text of both sides of a changed file, as git compares them: the texts, or why there are none, such as for a file that is too large. */
export const fileTextsResultSchema = z.discriminatedUnion("outcome", [
  z.object({
    outcome: z.literal("available"),
    texts: z.object({ old: fileTextSchema, new: fileTextSchema }),
    /** The revision of the patch that the texts belong to, as `toPatchRevision` returns it. */
    revision: z.string(),
  }),
  z.object({ outcome: z.literal("unavailable"), message: z.string() }),
])

/** The result of reading the texts of a changed file. */
export type FileTextsResult = z.infer<typeof fileTextsResultSchema>

/** A move of changes between the sides that git refused, such as while another git command holds the index locked. */
export const moveFailedSchema = z.object({ outcome: z.literal("failed"), message: z.string() })
