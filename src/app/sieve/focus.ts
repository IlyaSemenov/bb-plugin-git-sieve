// Lets the toggle command move the focus into the Git Sieve tab of its thread.

import { useEffect } from "react"

/** The attribute that holds the thread id on the root element of a Git Sieve tab. */
const sieveRootAttribute = "data-git-sieve-thread"

/** The props that mark the root element of the Git Sieve tab of `threadId`. */
export function toSieveRootProps(threadId: string) {
  return { [sieveRootAttribute]: threadId }
}

/** The attribute that marks the Unstaged and Staged lists of a Git Sieve tab. */
const sieveListAttribute = "data-git-sieve-list"

/** The props that mark a list of a Git Sieve tab. */
export const sieveListProps = { [sieveListAttribute]: "" }

/** The focus callbacks of the shown Git Sieve tabs, by thread: each returns whether it took the focus. */
const focusTargets = new Map<string, () => boolean>()

/** Makes `focus` what {@link focusSieve} calls for `threadId`, until the returned function removes it. */
export function registerFocusTarget(threadId: string, focus: () => boolean) {
  focusTargets.set(threadId, focus)
  return () => {
    // A later registration of the thread replaces this one, which then must not remove it.
    if (focusTargets.get(threadId) === focus) focusTargets.delete(threadId)
  }
}

/** Makes `focus` what {@link focusSieve} calls for `threadId` while `isVisible`. */
export function useSieveFocusTarget(threadId: string, isVisible: boolean, focus: () => boolean) {
  useEffect(() => {
    if (isVisible) return registerFocusTarget(threadId, focus)
  }, [threadId, isVisible, focus])
}

/** Whether the focus is on a list of the Git Sieve tab of `threadId`, rather than elsewhere in it, such as on a button of the diff. */
export function isFocusOnSieveList(threadId: string) {
  const active = document.activeElement
  if (active?.hasAttribute(sieveListAttribute) !== true) return false
  return active.closest(`[${sieveRootAttribute}]`)?.getAttribute(sieveRootAttribute) === threadId
}

/** Moves the focus into the shown Git Sieve tab of `threadId`; returns false when none takes it. */
export function focusSieve(threadId: string) {
  return focusTargets.get(threadId)?.() ?? false
}

/** Focuses `element`; returns whether it took the focus. */
export function focusElement(element: HTMLElement | null) {
  element?.focus()
  return element !== null && document.activeElement === element
}
