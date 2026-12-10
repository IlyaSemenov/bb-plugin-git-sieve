// One row of a change tree: a directory with its chevron, or a file with its status badge.

import { experimental_Icon as Icon } from "@get-bb/plugin-sdk/app"
import type { MouseEvent, ReactNode } from "react"

import type { ChangeKind } from "../../contracts/changes"
import { WithTooltip } from "../with-tooltip"

import { isPlainClick } from "./keys"
import type { TreeRow } from "./tree"

/** A right arrow for the badge of a renamed file, as heavy as the letters of the other badges, which the thin strokes of bb's arrow icons are not at this size. */
const renamedGlyph = (
  <svg
    viewBox="0 0 10 10"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.5}
    strokeLinecap="round"
    strokeLinejoin="round"
    className="size-2.5"
    aria-hidden
  >
    <path d="M1.5 5h7M5.5 2l3 3-3 3" />
  </svg>
)

/** The glyph, colors, and description of a file row's status badge. */
const kindBadges: Record<ChangeKind, { glyph: ReactNode; className: string; label: string }> = {
  added: { glyph: "+", className: "bg-diff-added text-primary-foreground", label: "Added" },
  untracked: { glyph: "+", className: "bg-diff-added text-primary-foreground", label: "Untracked" },
  copied: { glyph: "C", className: "bg-diff-added text-primary-foreground", label: "Copied" },
  // `--warning-text` rather than `--warning`, which is too light for a white glyph in the light theme.
  modified: { glyph: "M", className: "bg-warning-text text-primary-foreground", label: "Modified" },
  "type-changed": {
    glyph: "T",
    className: "bg-warning-text text-primary-foreground",
    label: "Type changed",
  },
  // bb's purple rather than the accent color, in which the badge would vanish on a highlighted row of the focused list.
  renamed: {
    glyph: renamedGlyph,
    className: "bg-pr-merged text-primary-foreground",
    label: "Renamed",
  },
  deleted: { glyph: "−", className: "bg-diff-removed text-primary-foreground", label: "Deleted" },
  conflicted: {
    glyph: "!",
    className: "bg-destructive text-destructive-foreground",
    label: "Conflicted",
  },
}

/** The height of a row in pixels. */
export const rowHeight = 22

interface TreeRowViewProps {
  id: string
  row: TreeRow
  top: number
  isSelected: boolean
  /** Whether the diff pane shows this row's changes: it is selected in the active list. */
  isHighlighted: boolean
  isCollapsed: boolean
  /** Called on a press of a mouse button on the row, with the event that tells its modifier keys. */
  onSelect(event: MouseEvent): void
  onToggle(): void
  /** Called on a double click of a file without modifier keys, which moves it to the other list. */
  onMove(): void
}

/**
 * A row of a change tree, absolutely positioned at `top`.
 *
 * The rows whose changes the diff pane shows stay marked wherever the focus is: in the accent color while their list has the focus, in gray while not.
 */
export function TreeRowView({
  id,
  row: { node, depth, position, siblingCount },
  top,
  isSelected,
  isHighlighted,
  isCollapsed,
  onSelect,
  onToggle,
  onMove,
}: TreeRowViewProps) {
  // On the accent background of a focused tree, the chevron and secondary text take the row's text color.
  const detailColorClass = isHighlighted
    ? "text-muted-foreground group-focus/tree:text-inherit"
    : "text-muted-foreground"
  return (
    <div
      id={id}
      role="treeitem"
      aria-level={depth + 1}
      // Only part of the tree is rendered, so each row states its place among its siblings.
      aria-posinset={position}
      aria-setsize={siblingCount}
      aria-selected={isSelected}
      aria-expanded={node.kind === "directory" ? !isCollapsed : undefined}
      onMouseDown={onSelect}
      onDoubleClick={event => {
        // Two quick clicks with a modifier, such as a ⌘-click that undoes another, change the selection only.
        if (!isPlainClick(event)) return
        if (node.kind === "directory") onToggle()
        else onMove()
      }}
      style={{ top, height: rowHeight, paddingLeft: `${0.5 + depth}rem` }}
      className={`absolute inset-x-0 flex cursor-default items-center pr-3 whitespace-nowrap text-foreground ${
        isHighlighted
          ? "bg-state-active group-focus/tree:bg-file-accent group-focus/tree:text-primary-foreground"
          : "hover:bg-state-hover"
      }`}
    >
      {/* A directory's name starts 2px past its chevron's box, as its files' status badges start 2px into their deeper indent, so that the name stands above the badges. */}
      {node.kind === "directory" ? (
        <>
          <span
            onMouseDown={event => {
              // Lets the row handle a click of another button or with modifiers.
              if (event.button !== 0 || !isPlainClick(event)) return
              event.stopPropagation()
              onToggle()
            }}
            className={`flex size-4 shrink-0 items-center justify-center ${detailColorClass}`}
          >
            <Icon
              name={isCollapsed ? "ChevronRight" : "ChevronDown"}
              className="size-3.5"
              aria-hidden
            />
          </span>
          <span className="ml-0.5 truncate">{node.name}</span>
        </>
      ) : (
        <>
          <StatusBadge kind={node.change.kind} />
          <span className="ml-1 truncate">{node.name}</span>
          {node.change.origPath !== undefined && (
            <span className={`ml-1.5 truncate ${detailColorClass}`}>← {node.change.origPath}</span>
          )}
        </>
      )}
    </div>
  )
}

/** A filled square with the glyph of a change's kind, as git clients show it. */
function StatusBadge({ kind }: { kind: ChangeKind }) {
  const { glyph, className, label } = kindBadges[kind]
  return (
    <WithTooltip text={label}>
      <span
        role="img"
        aria-label={label}
        className={`ml-0.5 flex size-3.5 shrink-0 items-center justify-center rounded-[3px] text-[10px] leading-none font-bold ${className}`}
      >
        {glyph}
      </span>
    </WithTooltip>
  )
}
