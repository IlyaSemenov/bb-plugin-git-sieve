// Opens the working copy of a changed file in bb's file preview tab.

import { useBbNavigate } from "@get-bb/plugin-sdk/app"
import { useCallback, useMemo } from "react"

import { toWorkspacePath } from "../contracts/changes"

/** Opens the working copy of changed files of an environment in bb's preview tab, which reads them from the environment's machine. */
export interface FileOpener {
  /** Whether the file of a change or a file diff can open: in the workspace, and not marked as one that cannot. */
  canOpen(file: { path: string; cannotOpen?: true }): boolean
  /** Opens the file at `path` from the repository root; it does nothing for a file outside the workspace. */
  open(path: string): void
}

/** Returns the {@link FileOpener} of the environment whose workspace `workspacePrefix` names, or one that opens nothing while it is null. */
export function useFileOpener(environmentId: string, workspacePrefix: string | null): FileOpener {
  const navigate = useBbNavigate()
  const toPath = useCallback(
    (path: string) => (workspacePrefix === null ? null : toWorkspacePath(path, workspacePrefix)),
    [workspacePrefix],
  )
  return useMemo(
    () => ({
      canOpen: ({ path, cannotOpen }) => cannotOpen !== true && toPath(path) !== null,
      open: path => {
        const workspacePath = toPath(path)
        if (workspacePath === null) return
        navigate.experimental_openFilePreview({
          target: { kind: "workspace", environmentId, path: workspacePath },
          location: null,
        })
      },
    }),
    [toPath, navigate, environmentId],
  )
}
