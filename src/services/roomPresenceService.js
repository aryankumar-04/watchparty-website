import {
  beginPresenceReconnect,
  clearPresenceReconnect,
  completePresenceReconnect,
  retryPresence,
  subscribePresenceConnection,
} from './presenceService'
import {
  getNetworkMessage,
  isNetworkError,
  READ_WRITE_TIMEOUT_MS,
  withNetwork,
} from './networkUtils'
import {
  MAX_ROOM_MEMBER_SLOTS,
  ROOM_PRESENCE_MAX_RETRY_ATTEMPTS,
  ROOM_PRESENCE_RETRY_BACKOFF_MS,
  ROOM_PRESENCE_RETRY_WINDOW_MS,
} from './roomPresenceConstants'

export { ROOM_PRESENCE_RETRY_WINDOW_MS } from './roomPresenceConstants'

const activeSessions = new Set()
const roomStores = new Map()
let pendingStop = import.meta.hot?.data?.pendingStop || null

function logRoomPresence(session, message, error = null) {
  if (!import.meta.env.DEV) return
  const prefix = `[room-presence${session?.roomCode ? `:${session.roomCode}` : ''}]`
  if (error) console.warn(`${prefix} ${message}`, error)
  else console.info(`${prefix} ${message}`)
}

function getRoomStore(roomCode, create = false) {
  let store = roomStores.get(roomCode)
  if (!store && create) {
    store = { members: new Map(), subscribers: new Set(), sessions: 0 }
    roomStores.set(roomCode, store)
  }
  return store || null
}

function publishRoomStore(roomCode) {
  const store = getRoomStore(roomCode)
  if (!store) return
  const members = Array.from(store.members.values())
  store.subscribers.forEach((subscriber) => {
    try { subscriber(members) } catch (error) {
      if (import.meta.env.DEV) console.warn('[room-presence] A roster subscriber failed.', error)
    }
  })
}

function setMemberConnections(roomCode, uid, rawConnections) {
  const store = getRoomStore(roomCode, true)
  const connections = Object.entries(rawConnections || {})
    .filter(([, value]) => value && typeof value === 'object')
    .map(([connectionId, value]) => ({ connectionId, value }))
  if (connections.length === 0) {
    store.members.delete(uid)
    publishRoomStore(roomCode)
    return
  }

  connections.sort((a, b) => {
    const timeDifference = (Number(b.value.j) || 0) - (Number(a.value.j) || 0)
    return timeDifference || b.connectionId.localeCompare(a.connectionId)
  })
  const { value } = connections[0]
  store.members.set(uid, {
    uid,
    username: value.u || '',
    name: value.n || '',
    avatar: value.a || '',
    joinedAt: Number(value.j) || 0,
  })
  publishRoomStore(roomCode)
}

function removeLocalSessionMember(session) {
  const store = getRoomStore(session.roomCode)
  if (store?.members.delete(session.uid)) publishRoomStore(session.roomCode)
}

export function getRoomMembers(roomCode) {
  return Array.from(getRoomStore(roomCode)?.members.values() || [])
}

export function subscribeRoomMembers(roomCode, subscriber) {
  if (!roomCode || typeof subscriber !== 'function') return () => {}
  const store = getRoomStore(roomCode, true)
  store.subscribers.add(subscriber)
  try { subscriber(Array.from(store.members.values())) } catch (error) {
    if (import.meta.env.DEV) console.warn('[room-presence] A roster subscriber failed.', error)
  }
  return () => {
    const current = getRoomStore(roomCode)
    if (!current) return
    current.subscribers.delete(subscriber)
    if (current.sessions === 0 && current.subscribers.size === 0) roomStores.delete(roomCode)
  }
}

function getProfileEntry(profile, api) {
  const username = String(profile?.username || profile?.name || 'User').slice(0, 64)
  const name = String(profile?.name || profile?.username || 'User').slice(0, 100)
  const avatar = String(profile?.avatar || '/assets/design/dprofile.svg').slice(0, 2048)
  return {
    u: username,
    n: name,
    a: avatar,
    j: api.serverTimestamp(),
  }
}

function isPermissionDenied(error) {
  const code = String(error?.code || '').toLowerCase()
  const message = String(error?.message || '').toLowerCase()
  return code.includes('permission_denied') || code.includes('permission-denied') ||
    message.includes('permission_denied') || message.includes('permission denied')
}

async function readConnections(session, reference) {
  try {
    const snapshot = await withNetwork(() => session.api.get(reference), {
      timeoutMs: READ_WRITE_TIMEOUT_MS,
    })
    return snapshot.val() || {}
  } catch (error) {
    // The room rules intentionally deny the initial read when this user has
    // no current entry. That is the only read failure treated as an empty node.
    if (isPermissionDenied(error)) return {}
    throw error
  }
}

function stopRetryClock(session) {
  if (session.retryClock !== null) clearTimeout(session.retryClock)
  session.retryClock = null
}

function stopRetryAttempt(session) {
  if (session.retryAttemptTimer !== null) clearTimeout(session.retryAttemptTimer)
  session.retryAttemptTimer = null
}

function settlePendingDisconnect(session, connectionId) {
  const pendingCount = session.pendingDisconnects.get(connectionId) || 0
  if (pendingCount <= 1) session.pendingDisconnects.delete(connectionId)
  else session.pendingDisconnects.set(connectionId, pendingCount - 1)
}

function finishRetryWindow(session, { success = false } = {}) {
  session.retryRemainingMs = null
  session.retryStartedAt = null
  session.retryAttempts = 0
  stopRetryClock(session)
  stopRetryAttempt(session)
  if (session.reconnectUiId !== null) {
    if (success) completePresenceReconnect(session.reconnectUiId)
    else clearPresenceReconnect(session.reconnectUiId)
    session.reconnectUiId = null
  }
}

function expireSession(session) {
  if (session.stopping || session.takenOver) return
  session.stopping = true
  finishRetryWindow(session)
  logRoomPresence(session, 'Room presence retry window expired.')
  try { session.onTimeout?.() } catch (error) {
    logRoomPresence(session, 'The timeout callback failed.', error)
  }
  void stopRoomPresence(session)
}

function tickRetryWindow(session) {
  if (session.stopping || session.retryRemainingMs === null || session.hidden) return
  stopRetryClock(session)
  session.retryClock = setTimeout(() => {
    session.retryClock = null
    if (session.stopping || session.hidden || session.retryRemainingMs === null) return
    session.retryRemainingMs = Math.max(0, session.retryRemainingMs - 1000)
    if (session.retryRemainingMs === 0) {
      expireSession(session)
      return
    }
    tickRetryWindow(session)
  }, 1000)
}

function scheduleRetryAttempt(session, delayMs = 0) {
  if (
    session.stopping || session.takenOver || session.hidden ||
    session.retryRemainingMs === null || session.retryAttempts >= ROOM_PRESENCE_MAX_RETRY_ATTEMPTS ||
    session.retryAttemptTimer !== null
  ) return

  session.retryAttemptTimer = setTimeout(async () => {
    session.retryAttemptTimer = null
    if (session.stopping || session.hidden || session.retryRemainingMs === null) return
    const attemptIndex = session.retryAttempts
    session.retryAttempts += 1
    try {
      const recovered = await retryPresence()
      if (session.stopping || session.hidden || session.retryRemainingMs === null) return
      const state = session.presenceState
      if (state?.connected && state.api && state.database && (!session.ready || session.retryRemainingMs !== null)) {
        await registerRoomConnection(session, state)
      }
      if (recovered && session.ready) return
    } catch (error) {
      logRoomPresence(session, `Retry attempt ${attemptIndex + 1} failed.`, error)
    }
    if (session.retryRemainingMs !== null && session.retryAttempts < ROOM_PRESENCE_MAX_RETRY_ATTEMPTS) {
      scheduleRetryAttempt(session, ROOM_PRESENCE_RETRY_BACKOFF_MS[attemptIndex] || ROOM_PRESENCE_RETRY_BACKOFF_MS.at(-1))
    }
  }, delayMs)
}

function startRetryWindow(session, error) {
  if (session.stopping || session.takenOver) return
  if (session.retryRemainingMs === null) {
    session.retryRemainingMs = ROOM_PRESENCE_RETRY_WINDOW_MS
    session.retryStartedAt = Date.now()
    session.reconnectUiId = beginPresenceReconnect()
    try {
      session.onError?.({
        error,
        message: isNetworkError(error)
          ? getNetworkMessage(error)
          : 'The room connection could not be established. Please try again.',
      })
    } catch (callbackError) {
      logRoomPresence(session, 'The connection error callback failed.', callbackError)
    }
    logRoomPresence(session, 'Started the bounded room presence retry window.', error)
  }
  tickRetryWindow(session)
  scheduleRetryAttempt(session)
}

async function ensureRoomAccess(session, generation) {
  if (session.accessGranted && session.accessValidatedGeneration === generation) return true
  if (session.denied) return false
  if (session.accessPromise?.generation === generation) return session.accessPromise.promise

  const accessPromise = (async () => {
    const accessResult = await session.validateAccess()
    if (
      session.stopping || session.takenOver || session.presenceState?.generation !== generation ||
      !session.presenceState?.connected || !session.presenceState?.browserOnline
    ) return false
    const allowed = typeof accessResult === 'object'
      ? Boolean(accessResult?.allowed)
      : Boolean(accessResult)
    if (!allowed) {
      session.denied = true
      const onDenied = accessResult?.roomExists === false
        ? (session.onRoomMissing || session.onDenied)
        : session.onDenied
      try { onDenied?.() } catch (error) {
        logRoomPresence(session, 'The access-denied callback failed.', error)
      }
      void stopRoomPresence(session)
      return false
    }
    session.accessGranted = true
    session.accessValidatedGeneration = generation
    return true
  })()
  const accessRecord = { generation, promise: accessPromise }
  session.accessPromise = accessRecord
  try {
    return await accessPromise
  } catch (error) {
    logRoomPresence(session, 'Room access could not be confirmed.', error)
    startRetryWindow(session, error)
    throw error
  } finally {
    if (session.accessPromise === accessRecord) session.accessPromise = null
  }
}

function getConnectionId(session, state) {
  if (session.connectionGeneration === state.generation && session.connectionId) {
    return session.connectionId
  }
  const uidRef = state.api.ref(state.database, `roomMembers/${session.roomCode}/${session.uid}`)
  const connectionReference = state.api.push(uidRef)
  if (!connectionReference?.key) throw new Error('Could not create a room connection ID.')
  session.connectionGeneration = state.generation
  session.connectionId = connectionReference.key
  session.connectionReference = connectionReference
  return connectionReference.key
}

function getRoomSlotLimit(session) {
  const configuredLimit = Number(session.maxMembers)
  return Math.max(1, Math.min(
    MAX_ROOM_MEMBER_SLOTS,
    Number.isFinite(configuredLimit) && configuredLimit > 0 ? Math.floor(configuredLimit) : MAX_ROOM_MEMBER_SLOTS
  ))
}

function getRoomSlotReference(session, state, slotId) {
  return state.api.ref(state.database, `roomSlots/${session.roomCode}/${slotId}`)
}

function getRoomSlotLeaseReference(session, state, slotId, connectionId) {
  return state.api.ref(
    state.database,
    `roomSlots/${session.roomCode}/${slotId}/c/${connectionId}`
  )
}

function getRoomLiveLeaseReference(session, state, slotId, connectionId) {
  return state.api.ref(
    state.database,
    `roomLive/${session.roomCode}/${slotId}/${connectionId}`
  )
}

function hasActiveSlotLeases(slotValue) {
  return Object.values(slotValue?.c || {}).some((value) => value === true)
}

function createRoomFullError() {
  const error = new Error('This room has reached its member limit.')
  error.code = 'room/full'
  return error
}

async function cancelSlotDisconnect(session, connectionId, slotId, { retainClaim = false } = {}) {
  const slotInfo = session.slotReferences.get(connectionId)
  const disconnect = session.slotDisconnects.get(connectionId)
  if (!slotInfo || slotInfo.slotId !== slotId) return
  if (!disconnect) {
    if (!retainClaim) {
      session.slotReferences.delete(connectionId)
      session.slotClaims.delete(connectionId)
    }
    return
  }
  if ((session.pendingWrites.get(connectionId) || 0) > 0 || session.pendingDisconnects.has(connectionId)) return

  try {
    await withNetwork(() => disconnect.cancel(), { timeoutMs: READ_WRITE_TIMEOUT_MS })
    session.slotDisconnects.delete(connectionId)
    if (!retainClaim) {
      session.slotReferences.delete(connectionId)
      session.slotClaims.delete(connectionId)
    }
    logRoomPresence(session, `Cancelled slot onDisconnect for ${connectionId}.`)
  } catch (error) {
    logRoomPresence(session, `Could not cancel slot onDisconnect for ${connectionId}.`, error)
  }
}

async function registerConnectionDisconnect(session, state, connectionId, reference, disconnectMap, label) {
  const disconnect = state.api.onDisconnect(reference)
  disconnectMap.set(connectionId, disconnect)
  const registrationPromise = Promise.resolve().then(() => disconnect.remove())
  session.pendingDisconnects.set(connectionId, (session.pendingDisconnects.get(connectionId) || 0) + 1)
  registrationPromise.then(() => {
    settlePendingDisconnect(session, connectionId)
    if (session.stopping || session.connectionId !== connectionId || session.presenceState?.generation !== state.generation) {
      void cleanStaleConnection(session, connectionId, `a late ${label} onDisconnect registration`)
    }
  }, (error) => {
    settlePendingDisconnect(session, connectionId)
    logRoomPresence(session, `Could not register ${label} onDisconnect for ${connectionId}.`, error)
  })
  await withNetwork(() => registrationPromise, { timeoutMs: READ_WRITE_TIMEOUT_MS })
  if (session.stopping || session.takenOver || session.presenceState?.generation !== state.generation) {
    await cleanStaleConnection(session, connectionId, `a superseded ${label} disconnect registration`)
    return false
  }
  return true
}

async function tryClaimRoomSlot(session, state, slotId, connectionId) {
  const slotReference = getRoomSlotReference(session, state, slotId)
  const leaseReference = getRoomSlotLeaseReference(session, state, slotId, connectionId)
  const disconnect = state.api.onDisconnect(leaseReference)
  session.slotReferences.set(connectionId, { slotId, slotReference, leaseReference })
  session.slotDisconnects.set(connectionId, disconnect)

  const disconnectPromise = Promise.resolve().then(() => disconnect.remove())
  session.pendingDisconnects.set(connectionId, (session.pendingDisconnects.get(connectionId) || 0) + 1)
  disconnectPromise.then(() => {
    settlePendingDisconnect(session, connectionId)
    if (session.stopping || session.presenceState?.generation !== state.generation) {
      void cleanStaleConnection(session, connectionId, 'a late slot onDisconnect registration')
    }
  }, (error) => {
    settlePendingDisconnect(session, connectionId)
    logRoomPresence(session, `Could not register slot onDisconnect for ${connectionId}.`, error)
  })
  await withNetwork(() => disconnectPromise, { timeoutMs: READ_WRITE_TIMEOUT_MS })
  if (session.stopping || session.takenOver || session.presenceState?.generation !== state.generation) {
    await cancelSlotDisconnect(session, connectionId, slotId)
    return null
  }

  session.pendingWrites.set(connectionId, (session.pendingWrites.get(connectionId) || 0) + 1)
  const transactionPromise = state.api.runTransaction(slotReference, (current) => {
    const leases = current?.c && typeof current.c === 'object' ? { ...current.c } : {}
    if (current?.u && current.u !== session.uid && hasActiveSlotLeases(current)) return undefined
    leases[connectionId] = true
    return { u: session.uid, c: leases }
  }, { applyLocally: false })
  const transactionSettlement = transactionPromise.then((result) => {
    const value = result?.snapshot?.val()
    if (value?.u !== session.uid || value?.c?.[connectionId] !== true) return
    if (session.stopping || session.takenOver || session.presenceState?.generation !== state.generation) {
      void cleanStaleConnection(session, connectionId, 'a late room slot claim')
      return
    }
    const claimedSlot = session.slotClaims.get(connectionId)
    if (claimedSlot !== undefined && claimedSlot !== slotId) {
      void withNetwork(() => state.api.remove(leaseReference), { timeoutMs: READ_WRITE_TIMEOUT_MS })
        .catch((error) => logRoomPresence(session, `Could not release duplicate slot ${slotId}.`, error))
      return
    }
    session.slotClaims.set(connectionId, slotId)
  }, (error) => {
    logRoomPresence(session, `The slot claim for ${connectionId} failed.`, error)
  }).finally(() => {
    const pendingCount = Math.max(0, (session.pendingWrites.get(connectionId) || 1) - 1)
    if (pendingCount === 0) session.pendingWrites.delete(connectionId)
    else session.pendingWrites.set(connectionId, pendingCount)
    if (session.stopping || session.takenOver || session.presenceState?.generation !== state.generation) {
      void cleanStaleConnection(session, connectionId, 'a late room slot claim')
    }
  })

  const result = await withNetwork(() => transactionPromise, { timeoutMs: READ_WRITE_TIMEOUT_MS })
  await transactionSettlement
  const value = result?.snapshot?.val()
  if (value?.u === session.uid && value?.c?.[connectionId] === true) {
    const claimedSlot = session.slotClaims.get(connectionId)
    if (claimedSlot === undefined) session.slotClaims.set(connectionId, slotId)
    if (session.slotClaims.get(connectionId) === slotId) return slotId
  }

  await cancelSlotDisconnect(session, connectionId, slotId)
  return null
}

async function claimRoomSlot(session, state, connectionId) {
  const currentClaim = session.slotClaims.get(connectionId)
  if (currentClaim !== undefined) return currentClaim
  const existingWork = session.slotClaimWork.get(connectionId)
  if (existingWork) return existingWork

  const claimWork = (async () => {
    const slotLimit = getRoomSlotLimit(session)
    const readableSlots = []
    const ownedSlots = []
    let permissionDeniedCount = 0

    for (let slotIndex = 0; slotIndex < slotLimit; slotIndex += 1) {
      const slotId = String(slotIndex)
      try {
        const snapshot = await withNetwork(
          () => state.api.get(getRoomSlotReference(session, state, slotId)),
          { timeoutMs: READ_WRITE_TIMEOUT_MS }
        )
        const value = snapshot.val()
        readableSlots.push({ slotId, value })
        if (value?.u === session.uid) ownedSlots.push(slotId)
      } catch (error) {
        if (isPermissionDenied(error)) {
          permissionDeniedCount += 1
          continue
        }
        throw error
      }
    }

    const orderedSlots = ownedSlots.length
      ? [...ownedSlots, ...readableSlots.map(({ slotId }) => slotId).filter((slotId) => !ownedSlots.includes(slotId))]
      : readableSlots.map(({ slotId }) => slotId)
    if (orderedSlots.length === 0 && permissionDeniedCount === slotLimit) throw createRoomFullError()

    let occupiedCount = permissionDeniedCount
    for (const slotId of orderedSlots) {
      if (session.stopping || session.takenOver || session.presenceState?.generation !== state.generation) return null
      try {
        const slotValue = readableSlots.find((slot) => slot.slotId === slotId)?.value
        if (slotValue?.u === session.uid) {
          session.previousSlotLeases.set(connectionId, {
            slotId,
            connectionIds: Object.keys(slotValue.c || {}).filter((oldId) => oldId !== connectionId),
          })
        }
        const claimedSlot = await tryClaimRoomSlot(session, state, slotId, connectionId)
        if (claimedSlot !== null) return claimedSlot
        occupiedCount += 1
      } catch (error) {
        if (isPermissionDenied(error)) {
          occupiedCount += 1
          await cancelSlotDisconnect(session, connectionId, slotId)
          continue
        }
        throw error
      }
    }

    if (occupiedCount >= slotLimit) throw createRoomFullError()
    throw new Error('A room slot could not be claimed. Please try again.')
  })()

  session.slotClaimWork.set(connectionId, claimWork)
  try {
    return await claimWork
  } finally {
    if (session.slotClaimWork.get(connectionId) === claimWork) session.slotClaimWork.delete(connectionId)
  }
}

async function cleanStaleConnection(session, connectionId, reason) {
  if (!session.api || !session.database) return
  const existingCleanup = session.cleanupWork.get(connectionId)
  if (existingCleanup) return existingCleanup
  const cleanupWork = performStaleConnectionCleanup(session, connectionId, reason)
  session.cleanupWork.set(connectionId, cleanupWork)
  try {
    await cleanupWork
  } finally {
    if (session.cleanupWork.get(connectionId) === cleanupWork) session.cleanupWork.delete(connectionId)
  }
}

async function performStaleConnectionCleanup(session, connectionId, reason) {
  const slotInfo = session.slotReferences.get(connectionId)
  let cleanupComplete = true
  const removePath = async (path, label) => {
    try {
      await withNetwork(() => session.api.remove(session.api.ref(session.database, path)), {
        timeoutMs: READ_WRITE_TIMEOUT_MS,
      })
      return true
    } catch (error) {
      cleanupComplete = false
      logRoomPresence(session, `Could not remove ${label} for ${connectionId} during ${reason}; its onDisconnect remains armed.`, error)
      return false
    }
  }

  try {
    if (slotInfo) {
      await removePath(`roomLive/${session.roomCode}/${slotInfo.slotId}/${connectionId}`, 'room live marker')
    }
    await removePath(`roomMembers/${session.roomCode}/${session.uid}/${connectionId}`, 'room member entry')
    if (slotInfo) {
      await removePath(`roomSlots/${session.roomCode}/${slotInfo.slotId}/c/${connectionId}`, 'room slot lease')
    }
  } finally {
    if (cleanupComplete) {
      session.slotClaims.delete(connectionId)
      const disconnectMaps = [session.disconnects, session.liveDisconnects, session.slotDisconnects]
      for (const disconnectMap of disconnectMaps) {
        const disconnect = disconnectMap.get(connectionId)
        if (!disconnect || (session.pendingWrites.get(connectionId) || 0) > 0 || session.pendingDisconnects.has(connectionId)) continue
        try {
          await withNetwork(() => disconnect.cancel(), { timeoutMs: READ_WRITE_TIMEOUT_MS })
          disconnectMap.delete(connectionId)
        } catch (error) {
          logRoomPresence(session, `Could not cancel a scoped onDisconnect for ${connectionId}; server cleanup remains armed.`, error)
        }
      }
      if (slotInfo) {
        session.slotReferences.delete(connectionId)
        logRoomPresence(session, `Removed the room entry, live marker, and slot lease for ${connectionId} during ${reason}.`)
      } else {
        logRoomPresence(session, `Removed the room entry for ${connectionId} during ${reason}.`)
      }
      session.previousSlotLeases.delete(connectionId)
    }
  }
}

async function removeObsoleteSlotLeases(session, state, connections, keepConnectionId) {
  const oldConnections = new Map(Object.entries(connections || {})
    .filter(([connectionId, value]) => connectionId !== keepConnectionId && value && /^\d$/.test(String(value.s ?? ''))))
  const previousSlot = session.previousSlotLeases.get(keepConnectionId)
  if (previousSlot) {
    previousSlot.connectionIds.forEach((oldConnectionId) => {
      if (!oldConnections.has(oldConnectionId)) oldConnections.set(oldConnectionId, { s: previousSlot.slotId })
    })
  }

  for (const [connectionId, value] of oldConnections) {
    const slotId = String(value.s)
    try {
      await withNetwork(() => state.api.remove(getRoomLiveLeaseReference(session, state, slotId, connectionId)), { timeoutMs: READ_WRITE_TIMEOUT_MS })
      await withNetwork(() => state.api.remove(getRoomSlotLeaseReference(session, state, slotId, connectionId)), { timeoutMs: READ_WRITE_TIMEOUT_MS })
      logRoomPresence(session, `Released obsolete slot lease and live marker for ${connectionId}.`)
    } catch (error) {
      logRoomPresence(session, `Could not release obsolete slot lease for ${connectionId}.`, error)
    }
  }
  session.previousSlotLeases.delete(keepConnectionId)
}

function chooseConnectionWinner(connections) {
  return Object.entries(connections || {})
    .filter(([, value]) => value && typeof value === 'object')
    .map(([connectionId]) => connectionId)
    .sort((idA, idB) => (idA === idB ? 0 : idA > idB ? -1 : 1))[0] || null
}

function pruneOtherConnections(session, connections) {
  if (session.pruningConnections || session.stopping || session.takenOver) return
  const removals = {}
  Object.keys(connections || {}).forEach((connectionId) => {
    if (connectionId !== session.connectionId) removals[connectionId] = null
  })
  if (Object.keys(removals).length === 0) return

  session.pruningConnections = true
  const uidReference = session.api.ref(session.database, `roomMembers/${session.roomCode}/${session.uid}`)
  withNetwork(() => session.api.update(uidReference, removals), { timeoutMs: READ_WRITE_TIMEOUT_MS })
    .then(() => removeObsoleteSlotLeases(session, session.presenceState, connections, session.connectionId))
    .catch((error) => {
      logRoomPresence(session, 'Could not remove duplicate room connections or slot leases.', error)
      startRetryWindow(session, error)
    })
    .finally(() => { session.pruningConnections = false })
}

function detachRosterListeners(session) {
  session.rosterUnsubscribers.forEach((unsubscribe) => {
    try { unsubscribe() } catch (error) {
      logRoomPresence(session, 'Could not detach a roster listener.', error)
    }
  })
  session.rosterUnsubscribers = []
}

async function checkForTakeover(session) {
  if (session.stopping || !session.connectionId || !session.api || !session.database) return false
  try {
    const uidReference = session.api.ref(session.database, `roomMembers/${session.roomCode}/${session.uid}`)
    const connections = await readConnections(session, uidReference)
    const hasOwn = Object.prototype.hasOwnProperty.call(connections, session.connectionId)
    const hasOther = Object.keys(connections).some((connectionId) => connectionId !== session.connectionId)
    if (!hasOwn && hasOther) {
      await takeOverSession(session)
      return true
    }
  } catch (error) {
    logRoomPresence(session, 'Could not verify whether this room session was taken over.', error)
  }
  return false
}

async function takeOverSession(session) {
  if (session.stopping || session.takenOver) return
  session.takenOver = true
  finishRetryWindow(session)
  try { session.onTakenOver?.() } catch (error) {
    logRoomPresence(session, 'The takeover callback failed.', error)
  }
  await stopRoomPresence(session)
}

function updateMemberFromSnapshot(session, snapshot, removed = false) {
  if (session.stopping) return
  const uid = snapshot.key
  if (!uid) return
  if (removed) {
    const store = getRoomStore(session.roomCode, true)
    store.members.delete(uid)
    publishRoomStore(session.roomCode)
    if (uid === session.uid) void checkForTakeover(session)
    return
  }

  const connections = snapshot.val() || {}
  setMemberConnections(session.roomCode, uid, connections)
  if (uid === session.uid && session.connectionId) {
    const hasOwn = Object.prototype.hasOwnProperty.call(connections, session.connectionId)
    const hasOther = Object.keys(connections).some((id) => id !== session.connectionId)
    if (hasOther) {
      if (!hasOwn || chooseConnectionWinner(connections) !== session.connectionId) {
        void takeOverSession(session)
      } else {
        pruneOtherConnections(session, connections)
      }
    }
  }
}

function onRosterError(session, error) {
  if (session.stopping || session.rosterErrorHandling) return
  session.rosterErrorHandling = true
  logRoomPresence(session, 'The room roster listener failed.', error)
  session.ready = false
  detachRosterListeners(session)
  if (isPermissionDenied(error)) {
    void checkForTakeover(session).then((takenOver) => {
      if (!takenOver && !session.stopping) startRetryWindow(session, error)
    }).finally(() => { session.rosterErrorHandling = false })
    return
  }
  startRetryWindow(session, error)
  session.rosterErrorHandling = false
}

function attachRosterListeners(session) {
  if (session.rosterUnsubscribers.length > 0 || session.stopping) return
  const state = session.presenceState
  const roomReference = state.api.ref(state.database, `roomMembers/${session.roomCode}`)
  session.rosterUnsubscribers = []
  try {
    session.rosterUnsubscribers.push(
      state.api.onChildAdded(roomReference, (snapshot) => updateMemberFromSnapshot(session, snapshot), (error) => onRosterError(session, error))
    )
    session.rosterUnsubscribers.push(
      state.api.onChildChanged(roomReference, (snapshot) => updateMemberFromSnapshot(session, snapshot), (error) => onRosterError(session, error))
    )
    session.rosterUnsubscribers.push(
      state.api.onChildRemoved(roomReference, (snapshot) => updateMemberFromSnapshot(session, snapshot, true), (error) => onRosterError(session, error))
    )
  } catch (error) {
    detachRosterListeners(session)
    onRosterError(session, error)
  }
}

function handleShutdownSignal(session, closedAt) {
  if (!Number.isFinite(closedAt) || closedAt <= (session.joinedAt || 0)) return
  if (session.shutdownWritePending) return
  if (session.stopping || session.closedBySignal) return

  session.closedBySignal = true
  finishRetryWindow(session)
  void stopRoomPresence(session).finally(() => {
    try { session.onClosed?.({ closedAt }) } catch (error) {
      logRoomPresence(session, 'The room-closed callback failed.', error)
    }
  })
}

function attachRoomShutdownListener(session) {
  if (session.shutdownUnsubscribe || session.stopping) return
  const state = session.presenceState
  const shutdownReference = state.api.ref(state.database, `roomShutdown/${session.roomCode}`)
  try {
    session.shutdownUnsubscribe = state.api.onValue(shutdownReference, (snapshot) => {
      if (!session.ready || session.stopping) return
      handleShutdownSignal(session, Number(snapshot.val()))
    }, (error) => {
      if (session.stopping) return
      session.shutdownUnsubscribe = null
      logRoomPresence(session, 'The room shutdown listener failed.', error)
      startRetryWindow(session, error)
    })
  } catch (error) {
    logRoomPresence(session, 'Could not attach the room shutdown listener.', error)
    startRetryWindow(session, error)
  }
}

async function writeRoomShutdownSignal(session) {
  if (session.stopping || session.takenOver || !session.ready) {
    throw new Error('The room connection is not ready to close the room.')
  }
  if (!session.api || !session.database || !session.presenceState?.connected || !session.presenceState?.browserOnline) {
    throw new Error('The room connection is unavailable. Please try again.')
  }
  if (session.shutdownPromise) return session.shutdownPromise

  session.shutdownWritePending = true
  const shutdownReference = session.api.ref(session.database, `roomShutdown/${session.roomCode}`)
  const writePromise = withNetwork(
    () => session.api.runTransaction(shutdownReference, () => {
      const currentState = session.presenceState
      if (
        !session.shutdownWritePending || session.stopping || session.takenOver ||
        !currentState?.connected || !currentState?.browserOnline
      ) return undefined
      return session.api.serverTimestamp()
    }, { applyLocally: false }),
    { timeoutMs: READ_WRITE_TIMEOUT_MS }
  ).then((result) => {
    if (!result?.committed) throw new Error('The room could not be closed. Please try again.')
    return result.snapshot?.val()
  })
  session.shutdownPromise = writePromise.finally(() => {
    session.shutdownWritePending = false
    session.shutdownPromise = null
  })
  return session.shutdownPromise
}

async function registerRoomConnection(session, state) {
  if (
    session.stopping || session.takenOver || session.denied || !state?.connected ||
    !state.browserOnline || !state.api || !state.database
  ) return false
  if (session.connectionWork?.generation === state.generation) return session.connectionWork.promise

  session.api = state.api
  session.database = state.database

  const work = (async () => {
    if (!await ensureRoomAccess(session, state.generation) || session.stopping || session.takenOver) return false
    const uidReference = state.api.ref(state.database, `roomMembers/${session.roomCode}/${session.uid}`)
    const existing = await readConnections(session, uidReference)
    if (session.stopping || session.takenOver || session.presenceState?.generation !== state.generation) return false

    if (session.hasWritten) {
      const otherConnectionIds = Object.keys(existing).filter((id) => id !== session.previousConnectionId)
      if (otherConnectionIds.length > 0) {
        await takeOverSession(session)
        return false
      }
    }

    const connectionId = getConnectionId(session, state)
    const slotId = await claimRoomSlot(session, state, connectionId)
    if (slotId === null || session.stopping || session.takenOver) return false
    const liveReference = getRoomLiveLeaseReference(session, state, slotId, connectionId)
    if (!await registerConnectionDisconnect(session, state, connectionId, liveReference, session.liveDisconnects, 'room live marker')) return false
    const memberReference = state.api.ref(state.database, `roomMembers/${session.roomCode}/${session.uid}/${connectionId}`)
    if (!await registerConnectionDisconnect(session, state, connectionId, memberReference, session.disconnects, 'room member entry')) return false

    session.pendingWrites.set(connectionId, (session.pendingWrites.get(connectionId) || 0) + 1)
    const liveWritePromise = Promise.resolve().then(() => state.api.set(liveReference, true))
    const settleLiveWrite = () => {
      const pendingCount = Math.max(0, (session.pendingWrites.get(connectionId) || 1) - 1)
      if (pendingCount === 0) session.pendingWrites.delete(connectionId)
      else session.pendingWrites.set(connectionId, pendingCount)
      if (session.stopping || session.connectionId !== connectionId || session.presenceState?.generation !== state.generation) {
        void cleanStaleConnection(session, connectionId, 'a late room live marker write')
      }
    }
    liveWritePromise.then(settleLiveWrite, (error) => {
      settleLiveWrite()
      logRoomPresence(session, `The room live marker write for ${connectionId} failed.`, error)
    })
    await withNetwork(() => liveWritePromise, { timeoutMs: READ_WRITE_TIMEOUT_MS })
    if (session.stopping || session.takenOver || session.presenceState?.generation !== state.generation) {
      await cleanStaleConnection(session, connectionId, 'a superseded room live marker write')
      return false
    }

    const entry = { ...getProfileEntry(session.profile, state.api), s: slotId }
    const multipathUpdate = { [connectionId]: entry }
    Object.keys(existing).forEach((oldId) => {
      if (oldId !== connectionId) multipathUpdate[oldId] = null
    })

    session.pendingWrites.set(connectionId, (session.pendingWrites.get(connectionId) || 0) + 1)
    const writePromise = Promise.resolve().then(() => state.api.update(uidReference, multipathUpdate))
    const settleWrite = () => {
      const pendingCount = Math.max(0, (session.pendingWrites.get(connectionId) || 1) - 1)
      if (pendingCount === 0) session.pendingWrites.delete(connectionId)
      else session.pendingWrites.set(connectionId, pendingCount)
      if (session.stopping || session.connectionId !== connectionId || session.presenceState?.generation !== state.generation) {
        void cleanStaleConnection(session, connectionId, 'a late room write')
      }
    }
    writePromise.then(settleWrite, (error) => {
      settleWrite()
      logRoomPresence(session, `The room write for ${connectionId} failed.`, error)
    })

    await withNetwork(() => writePromise, { timeoutMs: READ_WRITE_TIMEOUT_MS })
    if (session.stopping || session.takenOver || session.presenceState?.generation !== state.generation) {
      await cleanStaleConnection(session, connectionId, 'a superseded connection')
      return false
    }

    session.api = state.api
    session.database = state.database
    session.previousConnectionId = connectionId
    session.hasWritten = true
    const current = await readConnections(session, uidReference)
    if (session.stopping || session.takenOver || session.presenceState?.generation !== state.generation) {
      await cleanStaleConnection(session, connectionId, 'a room leave during confirmation')
      return false
    }
    const winner = chooseConnectionWinner(current)
    if (winner !== connectionId) {
      if (Object.keys(current).some((id) => id !== connectionId)) {
        await takeOverSession(session)
        return false
      }
      throw new Error('Room connection was not confirmed after its write.')
    }

    const obsoletePaths = {}
    Object.keys(current).forEach((otherId) => {
      if (otherId !== connectionId) obsoletePaths[otherId] = null
    })
    if (Object.keys(obsoletePaths).length > 0) {
      await withNetwork(
        () => state.api.update(uidReference, obsoletePaths),
        { timeoutMs: READ_WRITE_TIMEOUT_MS }
      )
    }
    await removeObsoleteSlotLeases(session, state, existing, connectionId)

    if (session.stopping || session.takenOver || session.presenceState?.generation !== state.generation) {
      await cleanStaleConnection(session, connectionId, 'a superseded room session')
      return false
    }

    setMemberConnections(session.roomCode, session.uid, { [connectionId]: current[connectionId] || entry })
    if (!session.joinedAt) session.joinedAt = Number(current[connectionId]?.j) || Date.now()
    attachRosterListeners(session)
    session.ready = true
    attachRoomShutdownListener(session)
    session.rosterErrorHandling = false
    finishRetryWindow(session, { success: true })
    try { session.onReady?.({ members: getRoomMembers(session.roomCode) }) } catch (error) {
      logRoomPresence(session, 'The room-ready callback failed.', error)
    }
    logRoomPresence(session, `Room presence is online with connection ${connectionId}.`)
    return true
  })()

  const record = { generation: state.generation, promise: work }
  session.connectionWork = record
  try {
    return await work
  } catch (error) {
    if (error?.code === 'room/full') {
      logRoomPresence(session, 'The room has reached its member limit.')
      finishRetryWindow(session)
      try { session.onFull?.() } catch (callbackError) {
        logRoomPresence(session, 'The room-full callback failed.', callbackError)
      }
      void stopRoomPresence(session)
      return false
    }
    logRoomPresence(session, 'Room presence registration failed.', error)
    startRetryWindow(session, error)
    return false
  } finally {
    if (session.connectionWork === record) session.connectionWork = null
  }
}

function handlePresenceState(session, state) {
  if (session.stopping || state?.uid !== session.uid) return
  session.presenceState = state
  session.hidden = Boolean(state.hidden)
  if (!state.connected || !state.browserOnline) {
    session.accessGranted = false
    session.accessValidatedGeneration = null
  }

  if (state.type === 'hidden') {
    session.hidden = true
    session.accessGranted = false
    session.accessValidatedGeneration = null
    stopRetryClock(session)
    stopRetryAttempt(session)
    return
  }
  if (state.type === 'visible') {
    session.hidden = false
    tickRetryWindow(session)
    if (session.retryRemainingMs !== null) scheduleRetryAttempt(session)
  }
  if (state.type === 'stopped' || state.type === 'paused' || state.type === 'disconnected' || state.type === 'offline' || state.type === 'error') {
    session.ready = false
    session.accessGranted = false
    session.accessValidatedGeneration = null
    removeLocalSessionMember(session)
    startRetryWindow(session, state.error || new Error('Realtime Database connection unavailable'))
  }
  if (state.type === 'state' && !state.browserOnline) {
    startRetryWindow(session, new Error('The device is offline.'))
  }

  if (!session.hidden && state.connected && state.browserOnline && state.api && state.database &&
      (state.type === 'connected' || state.type === 'state' || state.type === 'online')) {
    void registerRoomConnection(session, state)
  }
}

function createSession(options) {
  const roomCode = options?.roomCode
  const uid = options?.uid
  if (!/^[A-Za-z0-9]{10}$/.test(roomCode || '') || !uid || typeof options?.validateAccess !== 'function') {
    throw new Error('A valid room code, signed-in user, and access check are required.')
  }
  const session = {
    roomCode,
    uid,
    profile: options.profile || {},
    maxMembers: options.maxMembers,
    validateAccess: options.validateAccess,
    onReady: options.onReady,
    onError: options.onError,
    onDenied: options.onDenied,
    onRoomMissing: options.onRoomMissing,
    onTakenOver: options.onTakenOver,
    onFull: options.onFull,
    onTimeout: options.onTimeout,
    onClosed: options.onClosed,
    api: null,
    database: null,
    presenceState: null,
    hidden: typeof document !== 'undefined' && document.visibilityState === 'hidden',
    ready: false,
    accessGranted: false,
    accessValidatedGeneration: null,
    accessPromise: null,
    denied: false,
    stopping: false,
    takenOver: false,
    hasWritten: false,
    joinedAt: 0,
    closedBySignal: false,
    shutdownWritePending: false,
    shutdownPromise: null,
    connectionId: null,
    previousConnectionId: null,
    connectionGeneration: null,
    connectionWork: null,
    pendingWrites: new Map(),
    pendingDisconnects: new Map(),
    cleanupWork: new Map(),
    pruningConnections: false,
    disconnects: new Map(),
    liveDisconnects: new Map(),
    slotDisconnects: new Map(),
    slotReferences: new Map(),
    slotClaims: new Map(),
    previousSlotLeases: new Map(),
    slotClaimWork: new Map(),
    rosterUnsubscribers: [],
    rosterErrorHandling: false,
    retryRemainingMs: null,
    retryStartedAt: null,
    retryAttempts: 0,
    retryClock: null,
    retryAttemptTimer: null,
    reconnectUiId: null,
    unsubscribePresence: null,
    stopPromise: null,
  }
  return session
}

export function startRoomPresence(options) {
  const session = createSession(options)
  const store = getRoomStore(session.roomCode, true)
  store.sessions += 1
  activeSessions.add(session)

  const begin = async () => {
    if (pendingStop) {
      try {
        await withNetwork(pendingStop, { timeoutMs: READ_WRITE_TIMEOUT_MS })
      } catch (error) {
        logRoomPresence(session, 'A previous room session cleanup is taking longer than expected.', error)
        startRetryWindow(session, error)
        try { await pendingStop } catch (stopError) {
          logRoomPresence(session, 'A previous room session cleanup failed.', stopError)
        }
      }
    }
    if (session.stopping) return
    session.unsubscribePresence = subscribePresenceConnection((state) => handlePresenceState(session, state))
    if (session.hidden) {
      startRetryWindow(session, new Error('Room connection retry paused while hidden'))
      stopRetryClock(session)
      stopRetryAttempt(session)
    }
  }
  void begin()

  return {
    stop: () => stopRoomPresence(session),
    shutdown: () => writeRoomShutdownSignal(session),
  }
}

export function stopRoomPresence(target) {
  const session = typeof target === 'object' ? target : null
  if (!session || session.stopPromise) return session?.stopPromise || Promise.resolve()
  session.stopping = true
  finishRetryWindow(session)
  try { session.unsubscribePresence?.() } catch (error) {
    logRoomPresence(session, 'Could not detach the shared presence connection.', error)
  }
  session.unsubscribePresence = null
  detachRosterListeners(session)
  try { session.shutdownUnsubscribe?.() } catch (error) {
    logRoomPresence(session, 'Could not detach the room shutdown listener.', error)
  }
  session.shutdownUnsubscribe = null
  const store = getRoomStore(session.roomCode)
  if (store) {
    store.members.clear()
    store.sessions = Math.max(0, store.sessions - 1)
    publishRoomStore(session.roomCode)
  }
  activeSessions.delete(session)

  const stopping = (async () => {
    if (session.connectionId && session.api && session.database) {
      const wasConnected = Boolean(session.presenceState?.connected && session.presenceState?.browserOnline)
      if (wasConnected) {
        await cleanStaleConnection(session, session.connectionId, 'room leave')
      } else {
        logRoomPresence(session, `Left onDisconnect armed for ${session.connectionId} because the shared socket is offline.`)
      }
    }
    session.connectionId = null
    session.connectionReference = null
  })()

  session.stopPromise = stopping.finally(() => {
    if (store && store.sessions === 0 && store.subscribers.size === 0) roomStores.delete(session.roomCode)
    if (pendingStop === session.stopPromise) pendingStop = null
  })
  pendingStop = session.stopPromise
  return session.stopPromise
}

if (import.meta.hot) {
  import.meta.hot.dispose((data) => {
    const stops = Array.from(activeSessions, (session) => stopRoomPresence(session))
    data.pendingStop = Promise.allSettled([pendingStop, ...stops])
  })
}
