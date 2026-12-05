// The settings of Git Sieve, which bb shows on the plugin's page in Settings.

import type { BbPluginApi } from "@get-bb/plugin-sdk"

/** Defines the settings of Git Sieve and returns their handle. */
export function defineSettings(bb: Pick<BbPluginApi, "settings">) {
  return bb.settings.define({
    pollWhileOpen: {
      type: "boolean",
      label: "Refresh every 10 seconds while the tab shows",
      description:
        "Picks up edits under paths that bb does not watch while the tab stays open, at the cost of running git every 10 seconds even when nothing changed.",
      default: false,
    },
  })
}

/** The handle of the settings of Git Sieve. */
export type SieveSettings = ReturnType<typeof defineSettings>
