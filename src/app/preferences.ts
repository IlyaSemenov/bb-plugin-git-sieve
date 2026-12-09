// The view preferences of Git Sieve, which the browser keeps across sessions and every Sieve tab shares.

import { useSyncExternalStore } from "react"
import * as z from "zod"

/** The prefix of the keys of the preferences in the browser's local storage, one key for each. */
const storagePrefix = "git-sieve:"

/** The bounds of a share of the room that two parts divide, such as the lists and the diff, so that neither disappears. */
export const shareBounds = { min: 0.15, max: 0.85 } as const

/** The share of the lists that a double click on the bar between them and the diff restores. */
export const defaultListsShare = 0.4

/** The share of the Unstaged list that a double click on the handle between the lists restores. */
export const defaultUnstagedShare = 0.5

/** The share of the lists in the width of the wide layout that a double click on the handle between them and the diff restores. */
export const defaultWideListsShare = 0.3

/** The bounds of the font size of the diff, in pixels. */
export const diffFontSizeBounds = { min: 10, max: 18 } as const

/** The font size of bb's own diffs, which the diff keeps until the user zooms it. */
export const defaultDiffFontSize = 12

/** A share within {@link shareBounds}, which falls back to `fallback` when the stored value is not one. */
const toShareSchema = (fallback: number) =>
  z.number().min(shareBounds.min).max(shareBounds.max).catch(fallback)

// Each field falls back to its default on its own, so that a stored value of an unknown shape loses only itself.
const preferencesSchema = z.object({
  /** Whether long lines of the diff wrap rather than scroll. */
  wrap: z.boolean().catch(true),
  /** Whether the diff shows its sides side by side rather than inline. */
  split: z.boolean().catch(false),
  lineNumbers: z.boolean().catch(true),
  /** The share of the lists in the height that the tall layout leaves after the bar. */
  listsShare: toShareSchema(defaultListsShare),
  /** The share of the Unstaged list among the lists: of their width in the tall layout, of their height in the wide one. */
  unstagedShare: toShareSchema(defaultUnstagedShare),
  /** The share of the lists in the width of the wide layout. */
  wideListsShare: toShareSchema(defaultWideListsShare),
  /** The font size of the diff, in pixels. */
  diffFontSize: z
    .number()
    .int()
    .min(diffFontSizeBounds.min)
    .max(diffFontSizeBounds.max)
    .catch(defaultDiffFontSize),
})

/** The view preferences of Git Sieve. */
export type Preferences = z.infer<typeof preferencesSchema>

/** The preferences that toggle how the diff shows. */
export type DiffViewOption = "wrap" | "split" | "lineNumbers"

/** The keys of the lists that toggle each diff view option, in lower case. */
export const diffViewKeys: Readonly<Record<DiffViewOption, string>> = {
  wrap: "w",
  split: "u",
  lineNumbers: "l",
}

/** A change of the font size of the diff. */
export type DiffZoom = "smaller" | "larger" | "reset"

/** The keys of the lists that zoom the diff; Shift+= types + on most layouts, which zooms in too. */
export const diffZoomKeys: Readonly<Record<DiffZoom, readonly string[]>> = {
  smaller: ["-"],
  larger: ["=", "+"],
  reset: ["0"],
}

/** Returns the font size of the diff after `zoom` from `size`, by a pixel within {@link diffFontSizeBounds}. */
export function toZoomedFontSize(size: number, zoom: DiffZoom) {
  if (zoom === "reset") return defaultDiffFontSize
  const next = size + (zoom === "larger" ? 1 : -1)
  return Math.min(diffFontSizeBounds.max, Math.max(diffFontSizeBounds.min, next))
}

/** The names of the preferences, each stored under its own key, so that windows that change different ones at once keep both. */
const preferenceNames = Object.keys(preferencesSchema.shape) as (keyof Preferences)[]

/** Reads each preference as JSON, and uses its default when the value is missing, invalid, or unreadable. */
export function parsePreferences(
  readItem: (name: keyof Preferences) => string | null,
): Preferences {
  const values: Record<string, unknown> = {}
  for (const name of preferenceNames) {
    try {
      const text = readItem(name)
      if (text !== null) values[name] = JSON.parse(text)
    } catch {
      // Invalid JSON, or storage that the browser denies, gives the default.
    }
  }
  return preferencesSchema.parse(values)
}

/** Returns `share` within {@link shareBounds}. */
export function clampShare(share: number) {
  return Math.min(shareBounds.max, Math.max(shareBounds.min, share))
}

/** The changes that the browser refused to store, which this window keeps over the stored preferences. */
const unsaved: Partial<Preferences> = {}
let current: Preferences | null = null
const listeners = new Set<() => void>()

/** Reads the stored preferences, with the changes that this window could not store over them. */
function readStored(): Preferences {
  return {
    ...parsePreferences(name => localStorage.getItem(storagePrefix + name)),
    ...unsaved,
  }
}

/** Returns the view preferences of this window. */
export function getPreferences() {
  current ??= readStored()
  return current
}

/** Reads the stored preferences again, which another window may have changed, and renders them where they differ. */
function refresh() {
  const stored = readStored()
  if (current !== null && preferenceNames.every(name => stored[name] === current?.[name])) return
  current = stored
  for (const listener of listeners) listener()
}

function onStorage(event: StorageEvent) {
  if (event.key === null || event.key.startsWith(storagePrefix)) refresh()
}

/** Calls `listener` when the view preferences change, here or in another window, until the returned function stops it. */
export function subscribePreferences(listener: () => void) {
  if (listeners.size === 0) {
    addEventListener("storage", onStorage)
    // Takes up what other windows stored while no tab listened.
    refresh()
  }
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) removeEventListener("storage", onStorage)
  }
}

/** Returns the view preferences, and renders again when they change, here or in another window. */
export function usePreferences() {
  return useSyncExternalStore(subscribePreferences, getPreferences)
}

/** Changes the view preferences of every Sieve tab and stores those that change, each under its own key. */
export function updatePreferences(change: Partial<Preferences>) {
  const previous = getPreferences()
  const next = { ...previous, ...change }
  const changed = preferenceNames.filter(name => next[name] !== previous[name])
  if (changed.length === 0) return
  current = next
  for (const name of changed) {
    try {
      localStorage.setItem(storagePrefix + name, JSON.stringify(next[name]))
      delete unsaved[name]
    } catch {
      Object.assign(unsaved, { [name]: next[name] })
    }
  }
  for (const listener of listeners) listener()
}

/** Zooms the diff of every Sieve tab by `zoom`. */
export function zoomDiff(zoom: DiffZoom) {
  updatePreferences({ diffFontSize: toZoomedFontSize(getPreferences().diffFontSize, zoom) })
}

/** Turns the diff view option `option` on or off. */
export function toggleDiffView(option: DiffViewOption) {
  updatePreferences({ [option]: !getPreferences()[option] })
}
