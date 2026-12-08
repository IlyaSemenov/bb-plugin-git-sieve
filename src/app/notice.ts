// The notices that the bars show for a while after an action, such as "Committed".

import { useEffect, useRef } from "react"

/** How long a bar shows what an action just did. */
const noticeMs = 6000

/** Calls `clear` with `notice` once it has shown for its time; each new notice object starts its own time. */
export function useNoticeExpiry<Notice extends object>(
  notice: Notice | null,
  clear: (notice: Notice) => void,
) {
  // The latest `clear`, which callers create on each render, so that only a new notice restarts the time.
  const clearRef = useRef(clear)
  useEffect(() => {
    clearRef.current = clear
  })
  useEffect(() => {
    if (notice === null) return
    const timer = setTimeout(() => clearRef.current(notice), noticeMs)
    return () => clearTimeout(timer)
  }, [notice])
}
