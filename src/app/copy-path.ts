// Copies a file path to the clipboard and remembers it for a moment, so that its header can say it was copied.

import { experimental_copyToClipboard, experimental_showErrorToast } from "@get-bb/plugin-sdk/app"
import { useCallback, useEffect, useState } from "react"

/** How long a copied path counts as just copied. */
const copiedNoticeMs = 1500

/** Returns the path copied within {@link copiedNoticeMs}, or null, and a function that copies a path; a copy that fails shows an error toast. */
export function useCopyPath() {
  // A new object on each copy, so that copying the same path again restarts the notice.
  const [copied, setCopied] = useState<{ path: string } | null>(null)
  useEffect(() => {
    if (copied === null) return
    const timer = setTimeout(() => setCopied(null), copiedNoticeMs)
    return () => clearTimeout(timer)
  }, [copied])
  const copy = useCallback((path: string) => {
    void experimental_copyToClipboard({ text: path }).then(isWritten => {
      if (isWritten) setCopied({ path })
      else
        experimental_showErrorToast({
          error: null,
          fallbackMessage: "Could not copy the file path",
        })
    })
  }, [])
  return { copiedPath: copied?.path ?? null, copy }
}
