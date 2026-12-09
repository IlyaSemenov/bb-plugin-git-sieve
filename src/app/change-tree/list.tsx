// A keyboard-driven tree of the changes on one side of the index.

import { experimental_matchesShortcutKey } from "@get-bb/plugin-sdk/app"
import {
  type KeyboardEvent,
  type MouseEvent,
  type RefObject,
  useEffect,
  useId,
  useMemo,
  useState,
} from "react"

import { diffViewKeys, type DiffViewOption, type DiffZoom, diffZoomKeys } from "../preferences"
import { isApple } from "../shortcuts"
import { sieveListProps } from "../sieve/focus"
import { layoutKey } from "../sieve/layout"

import { isSelectAllPress, toListEnterAction, toRowClickAction } from "./keys"
import { rowHeight, TreeRowView } from "./row"
import {
  extendSelection,
  findCursorIndex,
  findSelectedIndexes,
  moveInTree,
  selectAllRows,
  selectRow,
  toggleDirectory,
  toggleRow,
  toSelectedPath,
  toSelectedPaths,
  type TreeMove,
  type TreeRow,
  type TreeState,
} from "./tree"

/** The keys that move in the tree. */
const movesByKey: Readonly<Record<string, TreeMove>> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "collapse",
  ArrowRight: "expand",
  Home: "first",
  End: "last",
}

/** The diff view options, which the keys of {@link diffViewKeys} toggle. */
const viewOptions = Object.keys(diffViewKeys) as DiffViewOption[]

/** The zooms of the diff by the keys that make them. */
const zoomsByKey: Readonly<Record<string, DiffZoom>> = Object.fromEntries(
  Object.entries(diffZoomKeys).flatMap(([zoom, keys]) => keys.map(key => [key, zoom as DiffZoom])),
)

/** How many rows to render beyond each edge of the view, so that scrolling does not reveal blank space. */
const overscanRows = 10

interface ChangeListProps {
  title: string
  /** The number of changes, or null while they are not loaded. */
  count: number | null
  /** The visible rows of the tree. */
  rows: readonly TreeRow[]
  /** What the list says when it has no rows. */
  placeholder: string
  state: TreeState
  onStateChange(state: TreeState): void
  /** Whether the diff pane shows this list's selection. */
  isActive: boolean
  /** Called when the list takes focus. */
  onFocus(): void
  /** Called on Tab and Shift+Tab, which move focus to the other list. */
  onSwitch(): void
  /** Called on Space and Page Down (1), or Shift+Space and Page Up (-1), which scroll the diff by a page. */
  onScrollDiff(direction: 1 | -1): void
  /** Called on Esc, which leaves the lists for the thread's composer. */
  onEscape(): void
  /** Called on Enter with the paths of the selected entries, and on a double click of a file with its path, to move them to the other list. */
  onMove(paths: readonly string[]): void
  /** Called on Shift+Enter, which moves every entry of the list to the other list. */
  onMoveAll(): void
  /** Called on O with the selected row, while it alone is selected, to open its file. */
  onOpen(row: TreeRow): void
  /** Called on C with the paths of the selected files, to copy them. */
  onCopy(paths: readonly string[]): void
  /** Called on ⌘Enter (Ctrl+Enter on Windows and Linux), which opens the commit panel. */
  onCommit(): void
  /** Called on W, U, and L, which toggle how the diff shows. */
  onToggleView(option: DiffViewOption): void
  /** Called on -, =, and 0, which make the diff's text smaller, larger, or of the default size. */
  onZoomDiff(zoom: DiffZoom): void
  /** Called on F, which switches between the lists above the diff and the lists beside it. */
  onToggleLayout(): void
  /** The focusable tree element, which the tab focuses. */
  listRef: RefObject<HTMLDivElement | null>
}

/** A tree of the changes on one side, which takes focus, moves its cursor with the arrow keys, and selects several entries with Shift, ⌘, and ⌘A. */
export function ChangeList({
  title,
  count,
  rows,
  placeholder,
  state,
  onStateChange,
  isActive,
  onFocus,
  onSwitch,
  onScrollDiff,
  onEscape,
  onMove,
  onMoveAll,
  onOpen,
  onCopy,
  onToggleView,
  onZoomDiff,
  onToggleLayout,
  onCommit,
  listRef,
}: ChangeListProps) {
  const id = useId()
  const [view, setView] = useState({ top: 0, height: 0 })
  // Kept between renders, which scrolling makes on every move of the view.
  const cursorIndex = useMemo(() => findCursorIndex(rows, state.cursor), [rows, state.cursor])
  const selectedIndexes = useMemo(() => findSelectedIndexes(rows, state), [rows, state])
  const selectedSet = useMemo(() => new Set(selectedIndexes), [selectedIndexes])

  useEffect(() => {
    const element = listRef.current
    if (element === null) return
    // Keeps the state when only the width changes, as a drag of the border between the lists does, so that the rows do not render again.
    const observer = new ResizeObserver(() =>
      setView(current =>
        current.top === element.scrollTop && current.height === element.clientHeight
          ? current
          : { top: element.scrollTop, height: element.clientHeight },
      ),
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [listRef])

  // Scrolls the cursor's row into view; the scroll event then renders the rows around it.
  const scrollToCursor = () => {
    const element = listRef.current
    if (element === null || cursorIndex === -1) return
    const top = cursorIndex * rowHeight
    if (top < element.scrollTop) element.scrollTop = top
    else if (top + rowHeight > element.scrollTop + element.clientHeight) {
      element.scrollTop = top + rowHeight - element.clientHeight
    }
  }
  useEffect(scrollToCursor, [listRef, cursorIndex])

  const onKeyDown = (event: KeyboardEvent) => {
    const enterAction = toListEnterAction(event)
    if (enterAction !== null) {
      event.preventDefault()
      // A held key would move the entry that takes the moved one's place, and the next after it.
      if (event.repeat) return
      if (enterAction === "commit") onCommit()
      else if (enterAction === "moveAll") {
        if (rows.length > 0) onMoveAll()
      } else {
        const paths = toSelectedPaths(rows, state)
        if (paths.length > 0) onMove(paths)
      }
      return
    }
    if (isSelectAllPress(event, isApple)) {
      event.preventDefault()
      onStateChange(selectAllRows(rows, state))
      return
    }
    if (event.metaKey || event.ctrlKey || event.altKey) return
    // Letter keys match by their position on a non-Latin layout, such as Russian, as bb's own shortcuts do.
    if (experimental_matchesShortcutKey(event, "o")) {
      event.preventDefault()
      // Among several selected rows, no one row is the one to open.
      if (selectedIndexes.length === 1) onOpen(rows[selectedIndexes[0]!]!)
      return
    }
    if (experimental_matchesShortcutKey(event, "c")) {
      event.preventDefault()
      const paths = selectedIndexes.flatMap(index => {
        const { node } = rows[index]!
        return node.kind === "file" ? [node.change.path] : []
      })
      if (paths.length > 0) onCopy(paths)
      return
    }
    const viewOption = viewOptions.find(option =>
      experimental_matchesShortcutKey(event, diffViewKeys[option]),
    )
    if (viewOption !== undefined) {
      event.preventDefault()
      if (!event.repeat) onToggleView(viewOption)
      return
    }
    if (experimental_matchesShortcutKey(event, layoutKey)) {
      event.preventDefault()
      if (!event.repeat) onToggleLayout()
      return
    }
    const zoom = zoomsByKey[event.key]
    if (zoom !== undefined) {
      event.preventDefault()
      // Held, it zooms step by step, as editors do.
      onZoomDiff(zoom)
      return
    }
    if (event.key === "Escape") {
      event.preventDefault()
      onEscape()
      return
    }
    if (event.key === "Tab") {
      event.preventDefault()
      onSwitch()
      return
    }
    if (event.key === " " || event.key === "PageDown" || event.key === "PageUp") {
      event.preventDefault()
      onScrollDiff(event.key === "PageUp" || (event.key === " " && event.shiftKey) ? -1 : 1)
      return
    }
    const move = movesByKey[event.key]
    if (move === undefined) return
    event.preventDefault()
    onStateChange(moveInTree(rows, state, move, { extend: event.shiftKey }))
  }

  const selectOnClick = (index: number, event: MouseEvent) => {
    const action = toRowClickAction(event, isApple)
    if (action === "extend") onStateChange(extendSelection(rows, state, index))
    else if (action === "toggle") onStateChange(toggleRow(rows, state, index))
    else if (action === "select") onStateChange(selectRow(rows, state, index))
  }

  const first = Math.max(0, Math.floor(view.top / rowHeight) - overscanRows)
  const last = Math.min(rows.length, Math.ceil((view.top + view.height) / rowHeight) + overscanRows)
  const indexes = Array.from({ length: last - first }, (_, offset) => first + offset)
  // The cursor's row stays rendered even out of view, since `aria-activedescendant` names it.
  if (cursorIndex !== -1 && (cursorIndex < first || cursorIndex >= last)) {
    indexes.push(cursorIndex)
  }

  return (
    // Fills its pane, so that a click below the last row lands on the list and keeps the focus in it.
    <section className="flex min-h-0 min-w-0 flex-1 flex-col">
      <header className="flex h-8 shrink-0 items-center gap-2 overflow-hidden px-2 text-xs font-semibold text-foreground">
        {/* The header marks the list that the diff pane shows, since that list may have no rows to highlight. */}
        {/* Out of the Tab order, since the lists handle Tab themselves. */}
        <button
          type="button"
          tabIndex={-1}
          onClick={() => listRef.current?.focus()}
          className={`min-w-0 cursor-pointer truncate border-b-2 px-1 py-0.5 ${isActive ? "border-file-accent" : "border-transparent"}`}
        >
          {title}
        </button>
        {count !== null && (
          <span className="shrink-0 rounded-full bg-muted px-1.5 font-normal text-muted-foreground tabular-nums">
            {count}
          </span>
        )}
      </header>
      <div
        ref={listRef}
        role="tree"
        {...sieveListProps}
        aria-label={title}
        aria-multiselectable
        aria-activedescendant={cursorIndex === -1 ? undefined : `${id}-${cursorIndex}`}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onFocus={() => {
          // The list may have scrolled away from the cursor while it was hidden or unfocused.
          scrollToCursor()
          onFocus()
        }}
        onScroll={event =>
          setView({ top: event.currentTarget.scrollTop, height: event.currentTarget.clientHeight })
        }
        // Without text selection, which a Shift+click would otherwise extend.
        className="group/tree min-h-0 flex-1 overflow-auto text-xs outline-none select-none"
      >
        {rows.length === 0 ? (
          <p className="px-3 py-1 text-muted-foreground">{placeholder}</p>
        ) : (
          <div className="relative" style={{ height: rows.length * rowHeight }}>
            {indexes.map(index => {
              const row = rows[index]!
              return (
                <TreeRowView
                  key={row.node.key}
                  id={`${id}-${index}`}
                  row={row}
                  top={index * rowHeight}
                  isSelected={selectedSet.has(index)}
                  isHighlighted={isActive && selectedSet.has(index)}
                  isCollapsed={state.collapsed.has(row.node.key)}
                  onSelect={event => selectOnClick(index, event)}
                  onMove={() => onMove([toSelectedPath(row.node)])}
                  onToggle={() =>
                    onStateChange(selectRow(rows, toggleDirectory(state, row.node.key), index))
                  }
                />
              )
            })}
          </div>
        )}
      </div>
    </section>
  )
}
