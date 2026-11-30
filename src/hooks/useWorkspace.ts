import { useEffect, useState, useSyncExternalStore } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { readWorkspace, saveWorkspace } from '../lib/workspace'
import type { WorkspaceState } from '../types'

function deviceStorage(): Storage | undefined {
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}

function createWorkspaceStore() {
  let snapshot = { state: readWorkspace(deviceStorage()), saved: true }
  const listeners = new Set<() => void>()
  const publish = () => listeners.forEach((listener) => listener())
  const setState: Dispatch<SetStateAction<WorkspaceState>> = (update) => {
    const state = typeof update === 'function' ? update(snapshot.state) : update
    if (state === snapshot.state) return
    snapshot = { state, saved: saveWorkspace(deviceStorage(), state) }
    publish()
  }

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } },
    setState,
    persist: () => {
      const saved = saveWorkspace(deviceStorage(), snapshot.state)
      if (saved !== snapshot.saved) { snapshot = { ...snapshot, saved }; publish() }
    },
  }
}

export function useWorkspace() {
  // An instance-local external store keeps storage writes outside React render/updater functions.
  // A blocked storage device is reported honestly, while the workspace still works in memory.
  const [store] = useState(createWorkspaceStore)
  const { state, saved } = useSyncExternalStore(store.subscribe, store.getSnapshot)
  useEffect(() => { store.persist() }, [store])
  return { state, setState: store.setState, saved }
}
