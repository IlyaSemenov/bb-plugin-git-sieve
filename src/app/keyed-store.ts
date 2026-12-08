// A state per key, such as per review or per environment, kept outside the components that show it, so that work that finishes after its tab unmounted still reaches the tab that shows the key next.

import { useCallback, useSyncExternalStore } from "react"

/** A state per key that components can read and follow. */
export interface KeyedStore<State extends object> {
  /** Returns the state at `key`. */
  get: (key: string) => State
  /** Applies the fields that `change` returns to the state at `key`, and notifies its listeners when any differs; returns the state it replaced, or null when nothing changed. */
  update: (key: string, change: (state: State) => Partial<State>) => State | null
  /** Calls `listener` when the state at `key` changes, until the returned function stops it. */
  subscribe: (key: string, listener: () => void) => () => void
}

/** Creates a {@link KeyedStore} whose state at a key starts as `createInitial` returns on the first read. */
export function createKeyedStore<State extends object>(
  createInitial: (key: string) => State,
): KeyedStore<State> {
  const states = new Map<string, State>()
  const listenersByKey = new Map<string, Set<() => void>>()

  const get = (key: string) => {
    let state = states.get(key)
    if (state === undefined) {
      // Kept on the first read, so that later reads return the same object, as `useSyncExternalStore` requires.
      state = createInitial(key)
      states.set(key, state)
    }
    return state
  }

  return {
    get,
    update: (key, change) => {
      const current = get(key)
      const fields = change(current)
      const keys = Object.keys(fields) as (keyof State)[]
      if (keys.every(field => fields[field] === current[field])) return null
      states.set(key, { ...current, ...fields })
      for (const listener of listenersByKey.get(key) ?? []) listener()
      return current
    },
    subscribe: (key, listener) => {
      const listeners = listenersByKey.get(key) ?? new Set()
      listenersByKey.set(key, listeners)
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
        if (listeners.size === 0) listenersByKey.delete(key)
      }
    },
  }
}

/** Returns the state of `store` at `key`, and renders again when it changes. */
export function useKeyedState<State extends object>(store: KeyedStore<State>, key: string) {
  const subscribe = useCallback(
    (listener: () => void) => store.subscribe(key, listener),
    [store, key],
  )
  return useSyncExternalStore(subscribe, () => store.get(key))
}
