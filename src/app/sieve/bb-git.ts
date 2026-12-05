// The part of the RPC contract of bb's bundled Git plugin that this plugin reads.

import { defineRpcContract } from "@get-bb/plugin-sdk"
import * as z from "zod"

/** The id of bb's bundled Git plugin. */
export const bbGitPluginId = "bb--git"

/** The RPC contract of the bundled Git plugin, reduced to the fields this plugin reads. */
export const bbGitContract = defineRpcContract({
  status: {
    input: z.object({ keys: z.array(z.string()) }),
    // Status rows are keyed by environment id.
    output: z.record(z.string(), z.object({ outcome: z.string() })),
    // Match bb--git's status tag so its invalidations refresh the shared cache.
    keyTags: environmentId => [`status:${environmentId}`],
  },
})
