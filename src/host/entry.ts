// The bb host entry of Git Sieve: serves the host contract on the machine of a thread's environment.

import { experimental_defineHostEntry } from "@get-bb/plugin-sdk/host"

import { hostContract } from "../contracts/host"

import { commitIndex, readLastCommit } from "./commit"
import { readDiffsOutcome, readFileTextsOutcome, readStatusOutcome } from "./reads/outcomes"
import { moveChanges } from "./stage"
import { runSyncCommand } from "./sync"

export default experimental_defineHostEntry({
  contract: hostContract,
  handlers: {
    status: ({ cwd }, { signal }) => readStatusOutcome(cwd, signal),
    diff: ({ cwd, side, paths }, { signal }) => readDiffsOutcome(cwd, side, paths, signal),
    fileTexts: ({ cwd, side, path }, { signal }) => readFileTextsOutcome(cwd, side, path, signal),
    move: ({ cwd, side, paths }, { signal }) => moveChanges(cwd, side, paths, signal),
    lastCommit: ({ cwd }, { signal }) => readLastCommit(cwd, signal),
    commit: ({ cwd, message, amendOf }, { signal }) =>
      commitIndex(cwd, { message, amendOf }, signal),
    sync: ({ cwd, request }, { signal }) => runSyncCommand(cwd, request, signal),
  },
})
