import { useEffect, useState, useSyncExternalStore } from 'react'
import {
  readArcadeProfile, recordArcadeProgress, recordArcadeRun, saveArcadeProfile,
  selectArcadeCosmetic, updateArcadePreferences,
} from '../game/profile'
import type { ArcadeProfile } from '../game/profile'
import type { ArcadePreferences, GameSnapshot } from '../game/types'

function deviceStorage(): Storage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage
  } catch {
    return undefined
  }
}

function createProfileStore() {
  let snapshot = { profile: readArcadeProfile(deviceStorage()), saved: false }
  let lastAttemptedProfile: ArcadeProfile | null = null
  const listeners = new Set<() => void>()
  const publish = () => listeners.forEach((listener) => listener())
  const commit = (profile: ArcadeProfile): void => {
    if (profile === snapshot.profile) return
    lastAttemptedProfile = profile
    snapshot = { profile, saved: saveArcadeProfile(deviceStorage(), profile) }
    publish()
  }
  return {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } },
    recordProgress: (run: GameSnapshot) => commit(recordArcadeProgress(snapshot.profile, run)),
    recordRun: (run: GameSnapshot) => commit(recordArcadeRun(snapshot.profile, run)),
    setCosmetic: (id: unknown) => commit(selectArcadeCosmetic(snapshot.profile, id)),
    setPreferences: (partial: Partial<ArcadePreferences>) => commit(updateArcadePreferences(snapshot.profile, partial)),
    persist: () => {
      // StrictMode effect replay and no-op frame milestones must not cause duplicate writes.
      if (lastAttemptedProfile === snapshot.profile) return
      lastAttemptedProfile = snapshot.profile
      const saved = saveArcadeProfile(deviceStorage(), snapshot.profile)
      if (saved !== snapshot.saved) { snapshot = { ...snapshot, saved }; publish() }
    },
  }
}

export function useArcadeProfile() {
  // Only reads occur during initialization. All writes live in effect/event-driven store methods,
  // never in a React render or React state updater. Blocked devices retain useful in-memory state.
  const [store] = useState(createProfileStore)
  const { profile, saved } = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  useEffect(() => { store.persist() }, [store])
  return {
    profile,
    saved,
    recordProgress: store.recordProgress,
    recordRun: store.recordRun,
    setCosmetic: store.setCosmetic,
    setPreferences: store.setPreferences,
  }
}
