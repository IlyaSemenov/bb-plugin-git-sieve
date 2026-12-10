// The diffs of the selected files and directories on one side of the index.

import {
  experimental_Diff as Diff,
  experimental_Icon as Icon,
  experimental_useRpcQuery,
} from "@get-bb/plugin-sdk/app"
import { type CSSProperties, type ReactNode, useRef } from "react"

import {
  type ChangeKind,
  type Diffs,
  type FileDiff,
  maxSelectedPaths,
  type Side,
} from "../contracts/changes"
import { serverContract } from "../contracts/server"

import { useDiffExpansion } from "./diff-expansion"
import type { FileOpener } from "./open-file"
import { defaultDiffFontSize, type Preferences } from "./preferences"
import { WithTooltip } from "./with-tooltip"

interface DiffPaneProps {
  environmentId: string
  side: Side
  /** The selected files, and directories with a trailing slash, or none when the active list has no changes. */
  paths: readonly string[]
  /** Whether to read the diff: false while the tab is hidden. */
  enabled: boolean
  /** How the diffs show. */
  view: DiffView
  /** What the header of each file offers: copying its path, and opening it when it has a working copy. */
  headers: FileHeaderActions
}

/** The preferences of how the diffs show. */
type DiffView = Pick<Preferences, "wrap" | "split" | "lineNumbers" | "diffFontSize">

/**
 * The style that sets the font size of the diffs within an element to `size` pixels, which {@link zoomedDiffClass} passes to bb's diffs, or none at the default size, which leaves bb's own.
 *
 * bb's renderer reads `--diffs-font-size` and `--diffs-line-height` inside its shadow root; the SDK does not offer a size, so a renderer that stops reading them leaves the default size.
 */
function toDiffFontStyle(size: number) {
  if (size === defaultDiffFontSize) return undefined
  // bb's diffs have a line height of 1.5 times their font size.
  return {
    "--git-sieve-diff-font-size": `${size}px`,
    "--git-sieve-diff-line-height": `${Math.round(size * 1.5)}px`,
  } as CSSProperties
}

/** The class of a zoomed diff, which sets the size on every element inside it, since bb's diff sets its own in the inline style of an inner element, hence `!important`. */
const zoomedDiffClass =
  "**:[--diffs-font-size:var(--git-sieve-diff-font-size)]! **:[--diffs-line-height:var(--git-sieve-diff-line-height)]!"

/** The environment and the list that the diffs come from, and whether to read their files, for expanding them. */
type DiffSource = Pick<DiffPaneProps, "environmentId" | "side" | "enabled">

/** The actions of a file's header, and the paths that were just copied, which their headers mark. */
interface FileHeaderActions {
  opener: FileOpener
  copiedPaths: ReadonlySet<string>
  onCopy(paths: readonly string[]): void
}

/**
 * Shows the diffs of the changes at `paths` on `side`.
 *
 * While the next selection of the same list loads, it keeps the previous diffs on screen, dimmed, which avoids a flash of the loading state on every move; after a switch of lists it shows the loading state, since the other side's patch of the same file would look like this side's.
 */
export function DiffPane({ environmentId, side, paths, enabled, view, headers }: DiffPaneProps) {
  const isSendable = paths.length > 0 && paths.length <= maxSelectedPaths
  const query = experimental_useRpcQuery({
    contract: serverContract,
    method: "diff",
    // The query is disabled for a selection that the request does not take, so it is never sent.
    input: { environmentId, side, paths: [...paths] },
    enabled: enabled && isSendable,
  })
  // Also the key of the shown files, so that a file expanded in one list starts collapsed in the other.
  const listKey = `${environmentId}\0${side}`
  const source = { environmentId, side, enabled }
  const last = useRef<{ listKey: string; data: NonNullable<typeof query.data> } | null>(null)
  if (query.data !== undefined) last.current = { listKey, data: query.data }

  if (paths.length === 0) return <Message>No changes</Message>
  if (!isSendable) {
    return <Message>Select at most {maxSelectedPaths} entries to see their diffs.</Message>
  }
  if (query.data === undefined) {
    if (query.error !== null) return <Message isError>{query.error.message}</Message>
    // Another selection's diffs stand in only while this one's first read is in progress, not while it waits for the connection.
    const previous =
      query.isFetching && last.current?.listKey === listKey ? last.current.data : undefined
    if (previous === undefined || previous.outcome === "not_applicable") {
      return <Message>Loading…</Message>
    }
    return (
      <Files
        key={listKey}
        source={source}
        diffs={previous}
        isStale
        refreshError={null}
        view={view}
        headers={headers}
      />
    )
  }
  if (query.data.outcome === "not_applicable") return <Message>{query.data.message}</Message>
  return (
    <Files
      key={listKey}
      source={source}
      diffs={query.data}
      isStale={false}
      refreshError={query.error === null ? null : query.error.message}
      view={view}
      headers={headers}
    />
  )
}

function Files({
  source,
  diffs,
  isStale,
  refreshError,
  view,
  headers,
}: {
  source: DiffSource
  diffs: Diffs
  isStale: boolean
  refreshError: string | null
  view: DiffView
  headers: FileHeaderActions
}) {
  return (
    <div
      className={`flex flex-col gap-3 p-3 ${isStale ? "opacity-60" : ""}`}
      style={toDiffFontStyle(view.diffFontSize)}
    >
      {refreshError !== null && (
        <p className="text-xs text-destructive">Could not refresh the diff: {refreshError}</p>
      )}
      {diffs.files.length === 0 && <p className="text-xs text-muted-foreground">No changes</p>}
      {diffs.files.map(file => (
        <FileDiffView
          key={file.path}
          source={source}
          file={file}
          canOpen={headers.opener.canOpen(file)}
          view={view}
          headers={headers}
        />
      ))}
      {diffs.truncated && (
        <p className="text-xs text-muted-foreground">
          Some changes of the selection may not be shown.
        </p>
      )}
    </div>
  )
}

/** The class of the path in a file's header: right to left, so that a long path loses its start to the ellipsis and keeps the file name. */
const pathClass = "min-w-0 truncate text-left font-mono text-xs [direction:rtl]"

/** The words before the path that a file came from, which git reports for a rename and for a copy alone. */
function toOriginLabel(kind: ChangeKind) {
  return kind === "copied" ? "Copied from" : "Renamed from"
}

/** One file's diff under a header: its path, which a click opens when the file has a working copy, a button that copies the path, and under them the path that a renamed or copied file came from. */
function FileDiffView({
  source,
  file,
  canOpen,
  view,
  headers,
}: {
  source: DiffSource
  file: FileDiff
  canOpen: boolean
  view: DiffView
  headers: FileHeaderActions
}) {
  const expansion = useDiffExpansion({
    ...source,
    path: file.path,
    patch: file.outcome === "patch" ? file.patch : null,
  })
  const isCopied = headers.copiedPaths.has(file.path)
  // `bdi dir="ltr"` keeps the path left to right inside the right-to-left element of `pathClass`.
  const path = <bdi dir="ltr">{file.path}</bdi>
  return (
    <div className="overflow-clip rounded-lg border border-border">
      <div className="border-b border-border bg-surface-raised px-3 py-1.5">
        <div className="flex items-center gap-1.5">
          {/* The tooltips name no keys: O and ⌘C act on the list's selection rather than on this file, such as when a directory is selected. */}
          {canOpen ? (
            <WithTooltip text="Open file">
              <button
                type="button"
                tabIndex={-1}
                onClick={() => headers.opener.open(file.path)}
                className={`${pathClass} cursor-pointer text-file-accent hover:underline`}
              >
                {path}
              </button>
            </WithTooltip>
          ) : (
            <span className={pathClass}>{path}</span>
          )}
          <WithTooltip text="Copy file path">
            <button
              type="button"
              tabIndex={-1}
              aria-label={isCopied ? "Copied" : "Copy file path"}
              onClick={() => headers.onCopy([file.path])}
              className="flex size-5 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-state-hover hover:text-foreground"
            >
              <Icon name={isCopied ? "Check" : "Copy"} className="size-3.5" aria-hidden />
            </button>
          </WithTooltip>
        </div>
        {/* The original path wraps on a line of its own, so that its directories stay visible in a narrow panel. */}
        {file.origPath !== undefined && (
          <div className="text-[11px] wrap-anywhere text-muted-foreground">
            {/* Fainter than the path, so that the words do not read as a part of it. */}
            <span className="text-subtle-foreground/65">{toOriginLabel(file.kind)}</span>{" "}
            <span className="font-mono">{file.origPath}</span>
          </div>
        )}
      </div>
      {file.outcome === "patch" ? (
        <div {...expansion.handlers}>
          <Diff
            patch={file.patch}
            path={file.path}
            view={view.split ? "split" : "unified"}
            overflow={view.wrap ? "wrap" : "scroll"}
            showLineNumbers={view.lineNumbers}
            experimental_fullFileContents={expansion.texts}
            className={view.diffFontSize === defaultDiffFontSize ? undefined : zoomedDiffClass}
          />
        </div>
      ) : file.outcome === "omitted" ? (
        <p className="px-3 py-2 text-xs text-muted-foreground">The diff is too large to show.</p>
      ) : (
        <p className="px-3 py-2 text-xs text-destructive">{file.message}</p>
      )}
    </div>
  )
}

function Message({ children, isError = false }: { children: ReactNode; isError?: boolean }) {
  return (
    <p className={`px-3 py-3 text-xs ${isError ? "text-destructive" : "text-muted-foreground"}`}>
      {children}
    </p>
  )
}
