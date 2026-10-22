import { subscribePresenceConnection } from './presenceService'
import { READ_WRITE_TIMEOUT_MS } from './networkUtils'

const roomStatusEntries = new Map()
let unsubscribePresenceConnection = null
let currentConnectionState = null

function publishEntry(entry, online, resolved = true) {
  entry.online = Boolean(online)
  entry.resolved = resolved
  entry.subscribers.forEach((subscriber) => {
    try { subscriber({ online: entry.online, resolved: entry.resolved }) } catch (error) {
      if (import.meta.env.DEV) console.warn('[room-live-status] A status subscriber failed.', error)
    }
  })
}

function detachEntry(entry, resolvedOffline = false) {
  if (entry.timeout !== null) clearTimeout(entry.timeout)
  entry.timeout = null
  try { entry.unsubscribe?.() } catch (error) {
    if (import.meta.env.DEV) console.warn('[room-live-status] Could not detach a room status listener.', error)
  }
  entry.unsubscribe = null
  if (resolvedOffline) publishEntry(entry, false, true)
}

function attachEntry(entry, state) {
  if (entry.unsubscribe || !state?.connected || !state?.browserOnline || !state.api || !state.database) return
  try {
    const reference = state.api.ref(state.database, `roomLive/${entry.roomCode}`)
    entry.unsubscribe = state.api.onValue(reference, (snapshot) => {
      if (entry.timeout !== null) clearTimeout(entry.timeout)
      entry.timeout = null
      const marker = snapshot.val()
      const online = Boolean(marker && typeof marker === 'object' && Object.keys(marker).length)
      publishEntry(entry, online, true)
    }, (error) => {
      if (import.meta.env.DEV) console.warn(`[room-live-status:${entry.roomCode}] Listener failed.`, error)
      detachEntry(entry, true)
    })
    if (!entry.resolved) {
      entry.timeout = setTimeout(() => {
        entry.timeout = null
        if (!entry.resolved) publishEntry(entry, false, true)
      }, READ_WRITE_TIMEOUT_MS)
    }
  } catch (error) {
    if (import.meta.env.DEV) console.warn(`[room-live-status:${entry.roomCode}] Could not attach listener.`, error)
    detachEntry(entry, true)
  }
}

function updateConnectionState(state) {
  currentConnectionState = state
  const connected = Boolean(state?.connected && state?.browserOnline && state.api && state.database)
  if (connected) {
    roomStatusEntries.forEach((entry) => attachEntry(entry, state))
    return
  }

  roomStatusEntries.forEach((entry) => {
    const definitiveOffline = Boolean(state?.uid) && (
      ['offline', 'disconnected', 'paused', 'stopped', 'error'].includes(state?.type) || state?.browserOnline === false
    )
    detachEntry(entry, definitiveOffline)
  })
}

function startSharedConnection() {
  if (unsubscribePresenceConnection) return
  unsubscribePresenceConnection = subscribePresenceConnection(updateConnectionState)
}

function stopSharedConnectionIfUnused() {
  if (roomStatusEntries.size > 0) return
  try { unsubscribePresenceConnection?.() } catch (error) {
    if (import.meta.env.DEV) console.warn('[room-live-status] Could not detach shared connection state.', error)
  }
  unsubscribePresenceConnection = null
  currentConnectionState = null
}

export function subscribeRoomLiveStatus(roomCode, subscriber) {
  if (!/^[A-Za-z0-9]{10}$/.test(roomCode || '') || typeof subscriber !== 'function') return () => {}
  let entry = roomStatusEntries.get(roomCode)
  if (!entry) {
    entry = { roomCode, subscribers: new Set(), unsubscribe: null, timeout: null, online: false, resolved: false }
    roomStatusEntries.set(roomCode, entry)
  }
  entry.subscribers.add(subscriber)
  try { subscriber({ online: entry.online, resolved: entry.resolved }) } catch (error) {
    if (import.meta.env.DEV) console.warn('[room-live-status] A status subscriber failed.', error)
  }
  startSharedConnection()
  attachEntry(entry, currentConnectionState)

  return () => {
    const current = roomStatusEntries.get(roomCode)
    if (!current) return
    current.subscribers.delete(subscriber)
    if (current.subscribers.size > 0) return
    detachEntry(current)
    roomStatusEntries.delete(roomCode)
    stopSharedConnectionIfUnused()
  }
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    roomStatusEntries.forEach((entry) => detachEntry(entry))
    roomStatusEntries.clear()
    try { unsubscribePresenceConnection?.() } catch {}
    unsubscribePresenceConnection = null
    currentConnectionState = null
  })
}
