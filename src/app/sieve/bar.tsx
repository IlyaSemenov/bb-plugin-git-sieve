// The bar of the diff: the toggles of its view and of the layout, and the commit button.

import { experimental_Icon as Icon } from "@get-bb/plugin-sdk/app"
import type { MouseEvent, PointerEvent, ReactNode, RefObject } from "react"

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

import { type Layout, layoutKey, toTallRows } from "./layout"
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

/** A glyph of two stacked panes left of a tall one, for the toggle of the wide layout. */
const wideLayoutGlyph = (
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
    <rect x="3" y="3" width="18" height="18" rx="2" />
    <path d="M9 3v18M3 12h6" />
  </svg>
)

const wideLayoutLabel = "Lists beside the diff"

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

/** The buttons that zoom the diff, with their icons; 0 in the tab restores the size. */
const zooms: readonly { zoom: Exclude<DiffZoom, "reset">; icon: string; label: string }[] = [
  { zoom: "smaller", icon: "Minus", label: "Smaller text" },
  { zoom: "larger", icon: "Plus", label: "Larger text" },
]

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
 * The bar of the diff, which in the `layout` of `containerRef` lies between the lists and the diff when tall, or above the diff when wide.
 *
 * In the tall layout, a drag of the bar outside its buttons sets the share of the lists, and a double click restores the default.
 */
export function SieveBar({
  layout,
  onToggleLayout,
  containerRef,
  preferences,
  commit,
  focusTab,
}: {
  layout: Layout
  onToggleLayout(): void
  /** The grid of the lists, the bar, and the diff, whose height the share divides in the tall layout. */
  containerRef: RefObject<HTMLElement | null>
  preferences: Preferences
  commit: CommitAction
  /** Called on a click of a button, which does not take the focus, to bring the focus into the tab when it is elsewhere. */
  focusTab(): void
}) {
  // The focus moves on the click rather than the press, so that a press released outside the button leaves it alone.
  const keepFocus = (event: MouseEvent) => event.preventDefault()
  /** Returns a click handler that brings the focus into the tab and then runs `action`. */
  const toClickHandler = (action: () => void) => () => {
    focusTab()
    action()
  }
  const isHandle = layout === "tall"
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
        container.style.gridTemplateRows = toTallRows(share)
      },
      onEnd: listsShare => updatePreferences({ listsShare }),
    })
  }

  return (
    <div
      {...(isHandle && {
        role: "separator",
        "aria-orientation": "horizontal",
        "aria-label": "Resize the lists and the diff",
        onPointerDown,
        onDoubleClick: (event: MouseEvent<HTMLDivElement>) => {
          if (!isInButton(event.target)) updatePreferences({ listsShare: defaultListsShare })
        },
      })}
      className={`flex items-center gap-1 border-border bg-surface-raised px-3 py-[3px] select-none ${
        isHandle ? "col-span-2 cursor-row-resize touch-none border-y" : "border-b"
      }`}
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
                onMouseDown={keepFocus}
                onClick={toClickHandler(() => toggleDiffView(option))}
                className={`flex size-5 cursor-pointer items-center justify-center rounded hover:bg-state-hover ${
                  preferences[option] ? "bg-state-hover text-foreground" : "text-muted-foreground"
                }`}
              >
                {icon}
              </button>
            </WithTooltip>
          ))}
          <span className="w-2" />
          <WithTooltip text={toShortcutTitle(wideLayoutLabel, layoutKey.toUpperCase())}>
            <button
              type="button"
              tabIndex={-1}
              aria-label={wideLayoutLabel}
              aria-pressed={!isHandle}
              onMouseDown={keepFocus}
              onClick={toClickHandler(onToggleLayout)}
              className={`flex size-5 cursor-pointer items-center justify-center rounded hover:bg-state-hover ${
                isHandle ? "text-muted-foreground" : "bg-state-hover text-foreground"
              }`}
            >
              {wideLayoutGlyph}
            </button>
          </WithTooltip>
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
                onMouseDown={keepFocus}
                onClick={toClickHandler(() => zoomDiff(zoom))}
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
          onMouseDown={keepFocus}
          onClick={toClickHandler(commit.title === null ? commit.onOpen : commit.onClose)}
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
