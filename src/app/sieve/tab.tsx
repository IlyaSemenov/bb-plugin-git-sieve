// The Git Sieve tab of a thread's side panel.

import {
  experimental_showErrorToast,
  experimental_useRpcMutation,
  experimental_useRpcQuery,
  experimental_useTabVisible,
  type ExperimentalPanelController,
  type ExperimentalPanelTabs,
  type ExperimentalTabReference,
  type ExperimentalThreadTabProps,
  useComposer,
} from "@get-bb/plugin-sdk/app"
import {
  type KeyboardEvent,
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"

import { maxSelectedPaths, type Side } from "../../contracts/changes"
import { serverContract } from "../../contracts/server"
import { ChangeList } from "../change-tree/list"
import {
  buildChangeTree,
  initialTreeState,
  pinSelection,
  toSelectedPaths,
  toVisibleRows,
  type TreeState,
} from "../change-tree/tree"
import { type CommitDraft, toCommitTitle, toDraftMessage } from "../commit/draft"
import { CommitPanel } from "../commit/panel"
import { dropStaleCommitAmend, runCommit, updateCommitState, useCommitState } from "../commit/store"
import { useCopyPath } from "../copy-path"
import { DiffPane } from "../diff-pane"
import { useNoticeExpiry } from "../notice"
import { useFileOpener } from "../open-file"
import {
  defaultUnstagedShare,
  defaultWideListsShare,
  toggleDiffView,
  usePreferences,
  zoomDiff,
} from "../preferences"
import { SyncBar } from "../sync/bar"

import { SieveBar } from "./bar"
import { focusElement, toSieveRootProps, useSieveFocusTarget } from "./focus"
import { isKeyOfTarget, toTabKeyAction } from "./keys"
import {
  chooseOtherLayout,
  type ChosenLayout,
  keepChosenLayout,
  type Layout,
  resolveLayout,
  toTallColumns,
  toTallRows,
  toWideColumns,
  toWideListsRows,
  useFittingLayout,
} from "./layout"
import { Splitter } from "./splitter"

/** The id bb derives for this plugin from its package name. */
const pluginId = "git-sieve"

/** The Git Sieve tab of a thread: fixed, so bb shows it as an icon with the title as its tooltip, like bb's built-in Diff tab. */
export const sieveTabRef = {
  id: "sieve",
  context: { kind: "thread" },
  availability: "fixed",
} as const satisfies ExperimentalTabReference

/** The Git Sieve tab among the side panel's tabs, which lists it only where the tab's `useVisible` shows it. */
function findSieveTab({ tabs }: ExperimentalPanelTabs) {
  return tabs.find(
    ({ detail }) =>
      detail.kind === "plugin" && detail.pluginId === pluginId && detail.tab.id === sieveTabRef.id,
  )
}

/** Whether the side panel lists the Git Sieve tab. */
export function isSieveTabListed(panel: ExperimentalPanelController) {
  return findSieveTab(panel.getTabs()) !== undefined
}

/** Whether the side panel shows the Git Sieve tab: open, with the tab selected. */
export function isSieveTabShowing(panel: ExperimentalPanelController) {
  const tabs = panel.getTabs()
  return tabs.open && tabs.selectedKey !== null && findSieveTab(tabs)?.key === tabs.selectedKey
}

/** The contents of the Git Sieve tab. */
export function SieveTab({ threadId, environment }: ExperimentalThreadTabProps) {
  const isVisible = experimental_useTabVisible()
  const rootRef = useRef<HTMLDivElement>(null)
  const focusListRef = useRef<(() => boolean) | null>(null)
  // In a thread's panel, the thread's composer.
  const composer = useComposer()
  // The active list takes the focus, or the tab itself when it shows a message instead of the lists.
  const focus = useCallback(
    () => focusListRef.current?.() === true || focusElement(rootRef.current),
    [],
  )
  useSieveFocusTarget(threadId, isVisible, focus)
  const fittingLayout = useFittingLayout(rootRef)
  useEffect(() => {
    if (!isVisible) return
    const frame = requestAnimationFrame(() => focus())
    return () => cancelAnimationFrame(frame)
  }, [isVisible, focus])
  return (
    <div
      ref={rootRef}
      {...toSieveRootProps(threadId)}
      tabIndex={-1}
      className="h-full min-h-0 outline-none"
    >
      {environment === null ? (
        <p className="p-3 text-xs text-muted-foreground">The thread has no environment.</p>
      ) : (
        // A key, so that another thread or environment starts from its own remembered review.
        <Sieve
          key={toReviewKey(threadId, environment.id)}
          reviewKey={toReviewKey(threadId, environment.id)}
          environmentId={environment.id}
          fittingLayout={fittingLayout}
          focusListRef={focusListRef}
          onEscape={() => composer.focus()}
        />
      )}
    </div>
  )
}

const initialStates: Record<Side, TreeState> = {
  unstaged: initialTreeState,
  staged: initialTreeState,
}

/** Where the review of a thread's environment stands: kept for the app session, so that the tab returns to it when it mounts again. */
interface Review {
  activeSide: Side
  states: Record<Side, TreeState>
  chosenLayout: ChosenLayout | null
}

/** The key of the review of `environmentId` in `threadId`: each thread keeps its own, even in a shared environment. */
function toReviewKey(threadId: string, environmentId: string) {
  return `${threadId}:${environmentId}`
}

/** The reviews by thread and environment, for the tabs that have shown in this app session. */
const reviews = new Map<string, Review>()

/** The fraction of the diff pane's height that Space and Page Down scroll, keeping a few lines of context. */
const diffPageFraction = 0.9

/** The Unstaged and Staged lists with the diff of the active list's selection, below them in the tall layout or beside them in the wide one. */
function Sieve({
  reviewKey,
  environmentId,
  fittingLayout,
  focusListRef,
  onEscape,
}: {
  /** The key of the review in `reviews`, from {@link toReviewKey}. */
  reviewKey: string
  environmentId: string
  /** The layout that fits the tab's shape, or null until the tab is measured. */
  fittingLayout: Layout | null
  /** Set to a function that focuses the active list, or the commit panel while it is open, and returns whether it took the focus. */
  focusListRef: RefObject<(() => boolean) | null>
  /** Called on Esc in a list. */
  onEscape(): void
}) {
  const isVisible = experimental_useTabVisible()
  const status = experimental_useRpcQuery({
    contract: serverContract,
    method: "status",
    input: { environmentId },
    enabled: isVisible,
  })
  const move = experimental_useRpcMutation({ contract: serverContract, method: "move" })
  // The first opening selects the first unstaged file, which the pinning below pins.
  const [activeSide, setActiveSide] = useState<Side>(
    () => reviews.get(reviewKey)?.activeSide ?? "unstaged",
  )
  const [states, setStates] = useState(() => reviews.get(reviewKey)?.states ?? initialStates)
  const [chosenLayout, setChosenLayout] = useState(
    () => reviews.get(reviewKey)?.chosenLayout ?? null,
  )
  useEffect(() => {
    reviews.set(reviewKey, { activeSide, states, chosenLayout })
  }, [reviewKey, activeSide, states, chosenLayout])
  // Forgets the choice once another layout fits, so that it does not return with the earlier shape.
  useEffect(() => {
    setChosenLayout(current => keepChosenLayout(current, fittingLayout))
  }, [fittingLayout])
  const layout = resolveLayout(fittingLayout, chosenLayout)
  const isWide = layout === "wide"
  const lastCommit = experimental_useRpcQuery({
    contract: serverContract,
    method: "lastCommit",
    input: { environmentId },
    enabled: isVisible,
  })
  const last = lastCommit.data?.outcome === "available" ? lastCommit.data.commit : null
  const commit = experimental_useRpcMutation({ contract: serverContract, method: "commit" })
  const commitState = useCommitState(reviewKey)
  const { notice } = commitState
  const isCommitOpen = commitState.isOpen
  // An amend that the user chose stays with its commit: when another one becomes the last, the amend turns off and the user chooses again.
  const isLastLoaded = lastCommit.data !== undefined
  useEffect(() => {
    if (!isLastLoaded) return
    dropStaleCommitAmend(reviewKey, last)
  }, [reviewKey, isLastLoaded, last, commitState.draft, commitState.isCommitting])
  useNoticeExpiry(notice, shown =>
    // Clears only this notice, not one of a later commit.
    updateCommitState(reviewKey, state => (state.notice === shown ? { notice: null } : {})),
  )
  const unstagedRef = useRef<HTMLDivElement>(null)
  const stagedRef = useRef<HTMLDivElement>(null)
  const listRefs = { unstaged: unstagedRef, staged: stagedRef }
  const diffRef = useRef<HTMLDivElement>(null)
  const sieveRef = useRef<HTMLDivElement>(null)
  const layoutRef = useRef<HTMLDivElement>(null)
  const listsRef = useRef<HTMLDivElement>(null)
  const preferences = usePreferences()

  const changes = status.data?.outcome === "available" ? status.data : null
  const opener = useFileOpener(environmentId, changes?.workspacePrefix ?? null)
  const copyPath = useCopyPath()
  const unstagedTree = useMemo(() => buildChangeTree(changes?.unstaged ?? []), [changes?.unstaged])
  const stagedTree = useMemo(() => buildChangeTree(changes?.staged ?? []), [changes?.staged])
  const unstagedRows = useMemo(
    () => toVisibleRows(unstagedTree, states.unstaged.collapsed),
    [unstagedTree, states.unstaged.collapsed],
  )
  const stagedRows = useMemo(
    () => toVisibleRows(stagedTree, states.staged.collapsed),
    [stagedTree, states.staged.collapsed],
  )
  const rows = { unstaged: unstagedRows, staged: stagedRows }

  const activeSideRef = useRef(activeSide)
  useEffect(() => {
    activeSideRef.current = activeSide
  }, [activeSide])
  const isCommitOpenRef = useRef(isCommitOpen)
  const focusCommitPanel = useCallback(
    () => focusElement(layoutRef.current?.querySelector("[role=dialog] input") ?? null),
    [],
  )
  const focusActiveList = useCallback(
    () => focusElement((activeSideRef.current === "unstaged" ? unstagedRef : stagedRef).current),
    [],
  )
  useEffect(() => {
    // The open commit panel takes the focus, since it is what the user writes in.
    focusListRef.current = () => (isCommitOpenRef.current ? focusCommitPanel() : focusActiveList())
    return () => {
      focusListRef.current = null
    }
  }, [focusListRef, focusActiveList, focusCommitPanel])
  useEffect(() => {
    const wasOpen = isCommitOpenRef.current
    isCommitOpenRef.current = isCommitOpen
    // The panel that had the focus is gone, so the list takes it back.
    if (wasOpen && !isCommitOpen) focusActiveList()
  }, [isCommitOpen, focusActiveList])

  // Keeps each cursor on the row it shows, so that the next refresh of the changes starts from it.
  useEffect(() => {
    setStates(current => {
      const unstaged = pinSelection(unstagedRows, current.unstaged)
      const staged = pinSelection(stagedRows, current.staged)
      return unstaged === current.unstaged && staged === current.staged
        ? current
        : { unstaged, staged }
    })
  }, [unstagedRows, stagedRows])

  if (status.data?.outcome === "not_applicable") {
    return <p className="p-3 text-xs text-muted-foreground">{status.data.message}</p>
  }

  const placeholder =
    changes !== null ? "No changes" : status.error === null ? "Loading…" : "Not available"

  const toggleLayout = () => setChosenLayout(current => chooseOtherLayout(fittingLayout, current))
  const stagedCount = changes === null ? null : changes.stagedCount
  // Opens even with nothing staged, to amend the last commit's message.
  const canOpenCommit = stagedCount !== null && (stagedCount > 0 || last !== null)
  const openCommit = () => {
    // An open panel, which the lists beside it can leave, keeps its error and takes the focus back.
    if (isCommitOpen) {
      focusCommitPanel()
      return
    }
    if (!canOpenCommit) return
    updateCommitState(reviewKey, () => ({ isOpen: true, error: null }))
  }
  const closeCommit = () => updateCommitState(reviewKey, () => ({ isOpen: false }))
  const changeCommitDraft = (draft: CommitDraft) =>
    updateCommitState(reviewKey, state => ({
      draft,
      isAmendDropped: draft.amendOf === state.draft.amendOf && state.isAmendDropped,
    }))
  // Moves the changes on `side` at `paths`, or all of them, to the other list, and shows why when git refuses.
  const moveChanges = (side: Side, paths: readonly string[] | "all") => {
    const fallbackMessage = side === "unstaged" ? "Could not stage" : "Could not unstage"
    if (paths !== "all" && paths.length > maxSelectedPaths) {
      experimental_showErrorToast({
        error: new Error(`Select at most ${maxSelectedPaths} entries to move them at once.`),
        fallbackMessage,
      })
      return
    }
    move
      .mutate({ environmentId, side, paths: paths === "all" ? paths : [...paths] })
      .then(result => {
        if (result.outcome !== "moved") throw new Error(result.message)
      })
      .catch((error: unknown) => experimental_showErrorToast({ error, fallbackMessage }))
  }
  const renderList = (side: Side, title: string) => (
    <ChangeList
      title={title}
      count={changes === null ? null : changes[side].length}
      rows={rows[side]}
      placeholder={placeholder}
      state={states[side]}
      onStateChange={state => setStates(current => ({ ...current, [side]: state }))}
      isActive={activeSide === side}
      onFocus={() => setActiveSide(side)}
      onSwitch={() => listRefs[side === "unstaged" ? "staged" : "unstaged"].current?.focus()}
      onEscape={onEscape}
      onOpen={({ node }) => {
        if (node.kind === "file" && opener.canOpen(node.change)) {
          opener.open(node.change.path)
        }
      }}
      onCopy={copyPath.copy}
      onMove={paths => moveChanges(side, paths)}
      onMoveAll={() => moveChanges(side, "all")}
      listRef={listRefs[side]}
    />
  )
  // Shortcuts of the whole tab, which skip a press that a list already handled or that its target takes, such as a letter typed in the commit message.
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.defaultPrevented) return
    if (event.target instanceof Element && isKeyOfTarget(event.target, event.key)) return
    const action = toTabKeyAction(event)
    if (action === null) return
    event.preventDefault()
    if (action.kind === "view") toggleDiffView(action.option)
    else if (action.kind === "zoom") zoomDiff(action.zoom)
    else if (action.kind === "layout") toggleLayout()
    else if (action.kind === "commit") openCommit()
    else {
      const pane = diffRef.current
      pane?.scrollBy({ top: action.direction * pane.clientHeight * diffPageFraction })
    }
  }

  return (
    // Takes the focus on a click outside the lists and the controls, such as in the diff, so that the tab's shortcuts work there.
    <div
      ref={sieveRef}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      className="flex h-full min-h-0 flex-col outline-none"
    >
      <SyncBar
        environmentId={environmentId}
        upstream={changes?.upstream}
        branch={changes?.branch}
        remotes={changes?.remotes}
        pushTarget={changes?.pushTarget}
      />
      {/* The lists and the diff stay mounted in both layouts, so that switching keeps the focus, and the scroll where the new size allows it: in the tall one, the wrappers of the lists and of the diff are `contents`, which leaves their children to the outer grid. */}
      <div
        ref={layoutRef}
        className="grid min-h-0 flex-1"
        style={
          isWide
            ? {
                gridTemplateRows: "minmax(0, 1fr)",
                gridTemplateColumns: toWideColumns(preferences.wideListsShare),
              }
            : {
                gridTemplateRows: toTallRows(preferences.listsShare),
                gridTemplateColumns: toTallColumns(preferences.unstagedShare),
              }
        }
      >
        <div
          ref={listsRef}
          className={isWide ? "relative grid min-h-0 min-w-0 border-r border-border" : "contents"}
          style={isWide ? { gridTemplateRows: toWideListsRows(preferences.unstagedShare) } : {}}
        >
          <div
            className={`relative flex min-h-0 min-w-0 flex-col border-border ${isWide ? "border-b" : "border-r"}`}
          >
            {renderList("unstaged", "Unstaged")}
            {/* Keyed by the layout, as the bar is, so that a drag in progress ends when the layout switches: the removed handle gets no more pointer events. */}
            <Splitter
              key={layout}
              containerRef={isWide ? listsRef : layoutRef}
              axis={isWide ? "y" : "x"}
              label="Resize the Unstaged and Staged lists"
              preference="unstagedShare"
              defaultShare={defaultUnstagedShare}
              isSnapping
              toTracks={isWide ? toWideListsRows : toTallColumns}
            />
          </div>
          <div className="flex min-h-0 min-w-0 flex-col">{renderList("staged", "Staged")}</div>
          {isWide && (
            <Splitter
              containerRef={layoutRef}
              axis="x"
              label="Resize the lists and the diff"
              preference="wideListsShare"
              defaultShare={defaultWideListsShare}
              toTracks={toWideColumns}
            />
          )}
        </div>
        <div className={isWide ? "flex min-h-0 min-w-0 flex-col" : "contents"}>
          <SieveBar
            key={layout}
            layout={layout}
            onToggleLayout={toggleLayout}
            focusTab={() => {
              if (!sieveRef.current?.contains(document.activeElement)) focusListRef.current?.()
            }}
            containerRef={layoutRef}
            preferences={preferences}
            commit={{
              title: isCommitOpen ? toCommitTitle(commitState.draft, stagedCount) : null,
              isEnabled: canOpenCommit,
              isClosable: !commitState.isCommitting,
              notice: notice?.text ?? null,
              onOpen: openCommit,
              onClose: closeCommit,
            }}
          />
          <div
            ref={diffRef}
            className={`min-h-0 overflow-auto ${isWide ? "flex-1" : "col-span-2"}`}
          >
            {isCommitOpen ? (
              <CommitPanel
                draft={commitState.draft}
                onDraftChange={changeCommitDraft}
                stagedCount={stagedCount}
                last={last}
                isCommitting={commitState.isCommitting}
                error={commitState.error}
                isAmendDropped={commitState.isAmendDropped}
                onCommit={() =>
                  void runCommit(reviewKey, draft =>
                    commit.mutate({
                      environmentId,
                      message: toDraftMessage(draft),
                      amendOf: draft.amendOf,
                    }),
                  )
                }
                onClose={closeCommit}
              />
            ) : changes === null ? (
              status.error === null ? (
                <p className="p-3 text-xs text-muted-foreground">Loading…</p>
              ) : (
                <p className="p-3 text-xs text-destructive">{status.error.message}</p>
              )
            ) : (
              <>
                {status.error !== null && (
                  <p className="px-3 pt-3 text-xs text-destructive">
                    Could not refresh the changes: {status.error.message}
                  </p>
                )}
                {changes.truncated && (
                  <p className="px-3 pt-3 text-xs text-muted-foreground">
                    Some changes may not be listed.
                  </p>
                )}
                <DiffPane
                  environmentId={environmentId}
                  side={activeSide}
                  paths={toSelectedPaths(rows[activeSide], states[activeSide])}
                  enabled={isVisible}
                  view={preferences}
                  headers={{
                    opener,
                    copiedPaths: copyPath.copiedPaths,
                    onCopy: copyPath.copy,
                  }}
                />
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
