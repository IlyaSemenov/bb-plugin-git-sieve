// The RPC contract of the server entry, which the frontend calls.

import { defineRpcContract } from "@get-bb/plugin-sdk"
import * as z from "zod"

import {
  changeSchema,
  diffsSchema,
  fileTextsResultSchema,
  moveFailedSchema,
  moveSelectionSchema,
  selectedPathsSchema,
  sideSchema,
  stagedCountSchema,
  workingTreeChangesSchema,
  workspacePrefixSchema,
} from "./changes"
import { commitInputSchema, commitResultSchema, lastCommitSchema } from "./commit"
import {
  pushTargetSchema,
  remotesSchema,
  syncRequestSchema,
  syncResultSchema,
  upstreamSchema,
} from "./sync"

const environmentIdSchema = z.string().min(1)

/** The id of one run of a sync command, which Cancel names to stop that run alone. */
const syncRunIdSchema = z.string().min(1)

const notApplicableSchema = z.object({ outcome: z.literal("not_applicable"), message: z.string() })

/** The tag of every read of an environment's changes, which the server invalidates when bb reports a change of its workspace. */
export function toChangesTag(environmentId: string) {
  return `changes:${environmentId}`
}

/** The RPC contract of the server entry. */
export const serverContract = defineRpcContract({
  status: {
    input: z.object({ environmentId: environmentIdSchema }),
    output: z.discriminatedUnion("outcome", [
      workingTreeChangesSchema.extend({
        outcome: z.literal("available"),
        workspacePrefix: workspacePrefixSchema,
        stagedCount: stagedCountSchema,
        upstream: upstreamSchema,
        /** The current branch, such as `main`, or null when HEAD is detached. */
        branch: z.string().nullable(),
        remotes: remotesSchema,
        pushTarget: pushTargetSchema,
      }),
      notApplicableSchema,
    ]),
    tags: ({ environmentId }) => [toChangesTag(environmentId)],
  },
  diff: {
    input: z.object({
      environmentId: environmentIdSchema,
      side: sideSchema,
      paths: selectedPathsSchema,
    }),
    output: z.discriminatedUnion("outcome", [
      diffsSchema.extend({ outcome: z.literal("available") }),
      notApplicableSchema,
    ]),
    tags: ({ environmentId }) => [toChangesTag(environmentId)],
  },
  /** Reads the whole text of both sides of the changed file at `path`, so that its diff can expand its unmodified lines. */
  fileTexts: {
    input: z.object({
      environmentId: environmentIdSchema,
      side: sideSchema,
      path: changeSchema.shape.path,
    }),
    output: z.union([fileTextsResultSchema, notApplicableSchema]),
    tags: ({ environmentId }) => [toChangesTag(environmentId)],
  },
  /** Moves the changes on `side` at `paths`, or all of them, to the other side: stages unstaged changes, or unstages staged ones. */
  move: {
    input: z.object({
      environmentId: environmentIdSchema,
      side: sideSchema,
      paths: moveSelectionSchema,
    }),
    output: z.discriminatedUnion("outcome", [
      moveFailedSchema,
      z.object({ outcome: z.literal("moved") }),
      notApplicableSchema,
    ]),
  },
  /** Reads the message of the last commit, for an amend. */
  lastCommit: {
    input: z.object({ environmentId: environmentIdSchema }),
    output: z.discriminatedUnion("outcome", [lastCommitSchema, notApplicableSchema]),
    tags: ({ environmentId }) => [toChangesTag(environmentId)],
  },
  /** Commits the index, or replaces the last commit with it. */
  commit: {
    input: commitInputSchema.extend({ environmentId: environmentIdSchema }),
    output: z.union([commitResultSchema, notApplicableSchema]),
  },
  /** Runs `git fetch`, `git pull`, or `git push` with the chosen options as the run `runId`, which the frontend chooses; it is `canceled` when `cancelSync` stops it. */
  sync: {
    input: z.object({
      environmentId: environmentIdSchema,
      request: syncRequestSchema,
      runId: syncRunIdSchema,
    }),
    output: z.union([
      syncResultSchema,
      z.object({ outcome: z.literal("canceled") }),
      notApplicableSchema,
    ]),
  },
  /** Stops the sync command of the run `runId`; it does nothing once the run ended. */
  cancelSync: {
    input: z.object({ runId: syncRunIdSchema }),
    output: z.null(),
  },
})
