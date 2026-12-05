import {
  experimental_useRpcKeyedQuery,
  type ExperimentalThreadTabProps,
} from "@get-bb/plugin-sdk/app"

import { bbGitContract, bbGitPluginId } from "./bb-git"

/** Whether to show the Git Sieve tab: when the thread has an environment and its git status has not ruled out a repository. */
export function useIsSieveTabVisible({ environment }: ExperimentalThreadTabProps) {
  const environmentId = environment?.id ?? null
  const { data } = experimental_useRpcKeyedQuery({
    pluginId: bbGitPluginId,
    contract: bbGitContract,
    method: "status",
    keys: environmentId === null ? [] : [environmentId],
    enabled: environmentId !== null,
  })
  return environmentId !== null && data?.[environmentId]?.outcome !== "not_applicable"
}
