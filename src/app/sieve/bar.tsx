// The bar between the lists and the diff: a handle that resizes them, with the toggles of the diff view and, under the Staged list, the commit button.

import { experimental_Icon as Icon } from "@get-bb/plugin-sdk/app"
import type { PointerEvent, ReactNode, RefObject } from "react"

import {
  defaultListsShare,
  diffFontSizeBounds,
  diffViewKeys,
  type DiffViewOption,
  type DiffZoom,
  diffZoomKeys,
  getPreferences,
  type Preferences,
  toggleDiffView,
  updatePreferences,
  zoomDiff,
} from "../preferences"
import { commitKey, toShortcutTitle } from "../shortcuts"
import { WithTooltip } from "../with-tooltip"

import { startShareDrag } from "./share-drag"

/** A glyph of numbered lines for the line numbers toggle, which bb's icons lack. */
const lineNumbersGlyph = (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    className="size-3.5"
    aria-hidden
  >
    <path d="M10 6h11M10 12h11M10 18h11M4 6h1v4M4 10h2M6 18H4c0-1 2-2 2-3s-1-1.5-2-1" />
  </svg>
)

/** The toggles of the diff view, with their icons. */
const toggles: readonly { option: DiffViewOption; icon: ReactNode; label: string }[] = [
  {
    option: "wrap",
    icon: <Icon name="TextWrap" className="size-3.5" aria-hidden />,
    label: "Wrap lines",
  },
  {
    option: "split",
    icon: <Icon name="Columns2" className="size-3.5" aria-hidden />,
    label: "Side by side",
  },
  { option: "lineNumbers", icon: lineNumbersGlyph, label: "Line numbers" },
]

/** The buttons that zoom the diff, with their icons; 0 in the lists restores the size. */
const zooms: readonly { zoom: Exclude<DiffZoom, "reset">; icon: string; label: string }[] = [
  { zoom: "smaller", icon: "Minus", label: "Smaller text" },
  { zoom: "larger", icon: "Plus", label: "Larger text" },
]

/** Grid rows that give the lists `listsShare` of the height remaining after the bar. */
export function toGridRows(listsShare: number) {
  return `minmax(0, ${listsShare}fr) auto minmax(0, ${1 - listsShare}fr)`
}

/** Whether `target` lies in a button of the bar, which a drag or a double click there leaves to the button. */
function isInButton(target: EventTarget) {
  return target instanceof Element && target.closest("button") !== null
}

/** The commit panel as the bar shows it: Commit… that opens it, or its title and Cancel in the same place while it is open. */
interface CommitAction {
  /** The title of the open panel, which takes the place of the diff, or null while it is closed. */
  title: string | null
  /** Whether Commit… can open the panel. */
  isEnabled: boolean
  /** Whether Cancel can close the panel, which it cannot while it commits. */
  isClosable: boolean
  /** What the commit that was just made did, such as "Committed", or null. */
  notice: string | null
  onOpen(): void
  onClose(): void
}

/**
 * The bar between the lists and the diff of `containerRef`, whose rows it resizes.
 *
 * A drag of the bar outside its buttons sets the share of the lists, and a double click restores the default.
 */
export function SieveBar({
  containerRef,
  preferences,
  commit,
}: {
  /** The grid of the lists, the bar, and the diff, whose height the share divides. */
  containerRef: RefObject<HTMLElement | null>
  preferences: Preferences
  commit: CommitAction
}) {
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const container = containerRef.current
    if (container === null || isInButton(event.target)) return
    const bar = event.currentTarget
    startShareDrag(event, {
      container,
      axis: "y",
      gutter: bar.offsetHeight,
      boundary: bar.getBoundingClientRect().top - container.getBoundingClientRect().top,
      readShare: () => getPreferences().listsShare,
      onMove: share => {
        container.style.gridTemplateRows = toGridRows(share)
      },
      onEnd: listsShare => updatePreferences({ listsShare }),
    })
  }

  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label="Resize the lists and the diff"
      onPointerDown={onPointerDown}
      onDoubleClick={event => {
        if (!isInButton(event.target)) updatePreferences({ listsShare: defaultListsShare })
      }}
      className="col-span-2 flex cursor-row-resize touch-none items-center gap-1 border-y border-border bg-surface-raised px-3 py-[3px] select-none"
    >
      {commit.title !== null ? (
        // As tall as the buttons, so that the lists do not move when the panel opens.
        <span className="px-1 text-xs leading-5 font-semibold">{commit.title}</span>
      ) : (
        <>
          {toggles.map(({ option, icon, label }) => (
            <WithTooltip
              key={option}
              text={toShortcutTitle(label, diffViewKeys[option].toUpperCase())}
            >
              <button
                type="button"
                tabIndex={-1}
                aria-label={label}
                aria-pressed={preferences[option]}
                // Keeps the focus in the lists, whose keys toggle the same options.
                onMouseDown={event => event.preventDefault()}
                onClick={() => toggleDiffView(option)}
                className={`flex size-5 cursor-pointer items-center justify-center rounded hover:bg-state-hover ${
                  preferences[option] ? "bg-state-hover text-foreground" : "text-muted-foreground"
                }`}
              >
                {icon}
              </button>
            </WithTooltip>
          ))}
          <span className="w-2" />
          {zooms.map(({ zoom, icon, label }) => (
            <WithTooltip key={zoom} text={toShortcutTitle(label, diffZoomKeys[zoom][0] ?? "")}>
              <button
                type="button"
                tabIndex={-1}
                aria-label={label}
                aria-keyshortcuts={diffZoomKeys[zoom][0]}
                disabled={
                  preferences.diffFontSize ===
                  (zoom === "larger" ? diffFontSizeBounds.max : diffFontSizeBounds.min)
                }
                onMouseDown={event => event.preventDefault()}
                onClick={() => zoomDiff(zoom)}
                className="flex size-5 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-state-hover disabled:cursor-default disabled:opacity-50 disabled:hover:bg-transparent"
              >
                <Icon name={icon} className="size-3.5" aria-hidden />
              </button>
            </WithTooltip>
          ))}
        </>
      )}
      <span className="flex-1" />
      {commit.title === null && commit.notice !== null && (
        <span className="min-w-0 truncate px-1 text-xs text-muted-foreground">{commit.notice}</span>
      )}
      {/* Cancel takes the place of Commit…, which it undoes, so that a double click on Commit… leaves the panel closed. */}
      <WithTooltip
        text={
          commit.title === null
            ? toShortcutTitle("Commit", commitKey.label)
            : toShortcutTitle("Cancel", "Esc")
        }
      >
        <button
          type="button"
          tabIndex={-1}
          aria-keyshortcuts={commit.title === null ? commitKey.ariaKeyshortcuts : "Escape"}
          disabled={commit.title === null ? !commit.isEnabled : !commit.isClosable}
          onMouseDown={event => event.preventDefault()}
          onClick={commit.title === null ? commit.onOpen : commit.onClose}
          className="cursor-pointer rounded px-2 py-0.5 text-xs hover:bg-state-hover disabled:cursor-default disabled:text-muted-foreground disabled:hover:bg-transparent"
        >
          {/* Both labels in one cell, so that the button keeps the width of the longer and a double click lands on it twice. */}
          <span className="grid">
            <span className={`col-start-1 row-start-1 ${commit.title === null ? "" : "invisible"}`}>
              Commit…
            </span>
            <span className={`col-start-1 row-start-1 ${commit.title === null ? "invisible" : ""}`}>
              Cancel
            </span>
          </span>
        </button>
      </WithTooltip>
    </div>
  )
}
