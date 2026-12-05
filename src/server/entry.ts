// The bb server entry of Git Sieve: serves the frontend's git reads and moves of changes through the host entry, and refreshes the reads on workspace changes.

import type { BbPluginApi } from "@get-bb/plugin-sdk"

import { hostContract } from "../contracts/host"
import { serverContract } from "../contracts/server"

import { createGitHandlers } from "./git-handlers"
import { refreshOnWorkspaceChanges } from "./live-refresh"
import { defineSettings } from "./settings"

/** The bb server factory of Git Sieve. */
export default async function plugin(bb: BbPluginApi) {
  const host = bb.hosts.experimental_client({ contract: hostContract })
  bb.rpc.register(
    serverContract,
    createGitHandlers(bb.sdk, host, tags => bb.rpc.experimental_invalidate(tags)),
  )
  await refreshOnWorkspaceChanges(bb, defineSettings(bb))
}
