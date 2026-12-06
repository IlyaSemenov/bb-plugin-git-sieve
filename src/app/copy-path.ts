// Copies file paths to the clipboard and remembers them for a moment, so that their headers can say they were copied.

import { experimental_copyToClipboard, experimental_showErrorToast } from "@get-bb/plugin-sdk/app"
import { useCallback, useEffect, useState } from "react"

/** How long copied paths count as just copied. */
const copiedNoticeMs = 1500

const noPaths: ReadonlySet<string> = new Set()

/** Returns the paths copied within {@link copiedNoticeMs}, and a function that copies paths, one per line; a copy that fails shows an error toast. */
export function useCopyPath() {
  // A new set on each copy, so that copying the same paths again restarts the notice.
  const [copied, setCopied] = useState<ReadonlySet<string> | null>(null)
  useEffect(() => {
    if (copied === null) return
    const timer = setTimeout(() => setCopied(null), copiedNoticeMs)
    return () => clearTimeout(timer)
  }, [copied])
  const copy = useCallback((paths: readonly string[]) => {
    void experimental_copyToClipboard({ text: paths.join("\n") }).then(isWritten => {
      if (isWritten) setCopied(new Set(paths))
      else
        experimental_showErrorToast({
          error: null,
          fallbackMessage:
            paths.length === 1 ? "Could not copy the file path" : "Could not copy the file paths",
        })
    })
  }, [])
  return { copiedPaths: copied ?? noPaths, copy }
}
