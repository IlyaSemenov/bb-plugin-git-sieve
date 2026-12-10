// Expands the unmodified lines of a file's diff, loading the whole file on the first click on a separator such as "20 unmodified lines".

import { experimental_showErrorToast, experimental_useRpcQuery } from "@get-bb/plugin-sdk/app"
import { type MouseEvent, type PointerEvent, useEffect, useRef, useState } from "react"

import type { Side } from "../contracts/changes"
import { toPatchRevision } from "../contracts/patch-revision"
import { serverContract } from "../contracts/server"

// The SDK does not tell of these clicks, so the selectors match the markup inside the shadow root of bb's renderer; where they match nothing, the diff stays as it is.

/** Matches a line of bb's diff that stands for unmodified lines, such as "20 unmodified lines". */
const separatorSelector = '[data-separator^="line-info"]'

/** Matches such a line while bb cannot expand it, for lack of the whole file. */
const collapsedSelector = `${separatorSelector}:not([data-expand-index])`

/** Matches the label of such a line, which fills it beside the buttons that bb shows once it can expand the line. */
const labelSelector = `${separatorSelector} [data-separator-content]`

/** Matches the text of a label, the only part of it that bb expands on a click. */
const textSelector = "[data-unmodified-lines]"

/** Shows a label that bb cannot expand yet under the pointer as bb does one that it can. */
const hoverStyles = new CSSStyleSheet()
hoverStyles.replaceSync(`${labelSelector}:hover { cursor: pointer; text-decoration: underline; }`)

/** Where a line that stands for unmodified lines is: the shadow root of its diff, and the index of the hunk after it, which the line gets as `data-expand-index`. */
interface SeparatorPlace {
  root: ShadowRoot
  hunkIndex: number
}

/** Returns the index of the hunk after `separator`, a line that bb cannot expand yet: such a line stands before each hunk, except the first one when it starts at the start of the file. */
function toHunkIndex(separator: Element) {
  const separators = [...(separator.parentElement?.children ?? [])].filter(child =>
    child.matches(separatorSelector),
  )
  const isBeforeFirstHunk = separators[0]?.hasAttribute("data-separator-first") === true
  return separators.indexOf(separator) + (isBeforeFirstHunk ? 0 : 1)
}

/** Clicks the line before the hunk `hunkIndex` of the diff in `root`, as bb's diff expects from the user; returns false while bb cannot expand it yet. */
function expandSeparator({ root, hunkIndex }: SeparatorPlace) {
  if (root.querySelector(collapsedSelector) !== null) return false
  // bb shows a single unmodified line itself, so the line that stood for it may be gone.
  root
    .querySelector(`${separatorSelector}[data-expand-index="${hunkIndex}"]`)
    ?.querySelector<HTMLElement>(textSelector)
    ?.click()
  return true
}

/**
 * Lets the diff of the file at `path`, which shows `patch`, expand its unmodified lines.
 *
 * The first click on a separator loads the texts of the file and expands its lines.
 * Pass the returned `texts` to bb's diff as `experimental_fullFileContents`, and the `handlers` to an element around it.
 */
export function useDiffExpansion({
  environmentId,
  side,
  path,
  patch,
  enabled,
}: {
  environmentId: string
  side: Side
  path: string
  /** The patch that the diff shows, or null when it shows none. */
  patch: string | null
  /** Whether to read the texts: false while the tab is hidden. */
  enabled: boolean
}) {
  const [isRequested, setIsRequested] = useState(false)
  // The clicked separator that waits for the texts.
  const clicked = useRef<SeparatorPlace | null>(null)
  const { data, error, isFetching, refetch } = experimental_useRpcQuery({
    contract: serverContract,
    method: "fileTexts",
    input: { environmentId, side, path },
    enabled: enabled && isRequested,
  })
  // Ignores texts that the query keeps from before, until a click asks for them.
  const result = isRequested ? data : undefined
  // The patch and the texts refresh apart, and bb's diff can fail on texts with lines added after the last hunk of its patch.
  const texts =
    result?.outcome === "available" && patch !== null && result.revision === toPatchRevision(patch)
      ? result.texts
      : undefined
  const failure = result !== undefined && result.outcome !== "available" ? result.message : null

  // A refreshed patch may have other hunks, so a click that waits is dropped.
  useEffect(() => () => void (clicked.current = null), [patch])

  useEffect(() => {
    if (texts !== undefined) {
      if (clicked.current === null) return
      const expand = () => {
        if (clicked.current === null || !expandSeparator(clicked.current)) return
        clicked.current = null
        observer.disconnect()
      }
      // bb's diff takes a while to show the texts, since it highlights them in a worker first.
      const observer = new MutationObserver(expand)
      observer.observe(clicked.current.root, { childList: true, subtree: true })
      expand()
      return () => observer.disconnect()
    }
    if (!isFetching && (failure !== null || error !== null)) {
      if (clicked.current !== null) {
        experimental_showErrorToast({
          error,
          fallbackMessage: failure ?? "Could not load the unmodified lines",
        })
      }
      clicked.current = null
      // Until the next click, so that each change in the workspace does not read the file again in vain.
      setIsRequested(false)
    }
  }, [texts, failure, error, isFetching])

  return {
    texts,
    handlers: {
      onClick: (event: MouseEvent) => {
        const path = event.nativeEvent.composedPath()
        const label = path.find(
          (target): target is Element => target instanceof Element && target.matches(labelSelector),
        )
        const separator = label?.closest(separatorSelector)
        if (label === undefined || separator == null) return
        if (!separator.matches(collapsedSelector)) {
          const text = label.querySelector<HTMLElement>(textSelector)
          // bb underlines the whole label but expands only on a click on its text.
          if (text !== null && !path.includes(text)) text.click()
          return
        }
        clicked.current = {
          root: separator.getRootNode() as ShadowRoot,
          hunkIndex: toHunkIndex(separator),
        }
        if (isRequested) void refetch()
        else setIsRequested(true)
      },
      onPointerMove: (event: PointerEvent) => {
        const root = event.nativeEvent
          .composedPath()
          .find((target): target is ShadowRoot => target instanceof ShadowRoot)
        if (root !== undefined && !root.adoptedStyleSheets.includes(hoverStyles)) {
          root.adoptedStyleSheets.push(hoverStyles)
        }
      },
    },
  }
}
