import { app } from './firebase'
import { READ_WRITE_TIMEOUT_MS, withNetwork } from './networkUtils'

export const PRESENCE_HIDDEN_DELAY_MS = 180000

const MAX_RECONNECT_ATTEMPTS = 3
const RECONNECT_BACKOFF_MS = [1000, 2000]

let activeSession = null
let pendingStop = import.meta.hot?.data?.pendingStop || null
let realtimeDatabaseModulePromise = null
const statusEntries = new Map()
const uiSubscribers = new Set()
const connectionSubscribers = new Set()
let reconnectUiSequence = 0
let reconnectUiState = { phase: 'idle', reconnecting: false, startedAt: null, id: 0 }

function logPresence(session, message, error = null) {
  if (!import.meta.env.DEV) return

  const prefix = `[presence${session?.uid ? `:${session.uid}` : ''}]`
  if (error) console.warn(`${prefix} ${message}`, error)
  else console.info(`${prefix} ${message}`)
}

function notifyConnectionSubscriber(subscriber, session, type, error = null) {
  if (typeof subscriber !== 'function') return
  try {
    subscriber({
      type,
      uid: session?.uid || null,
      api: session?.api || null,
      database: session?.database || null,
      connected: Boolean(session?.connected),
      browserOnline: Boolean(session?.browserOnline),
      hidden: Boolean(session && (session.hiddenAt !== null || (typeof document !== 'undefined' && document.visibilityState === 'hidden'))),
      generation: session?.connectionGeneration ?? 0,
      error,
    })
  } catch (subscriberError) {
    logPresence(session, 'A shared connection subscriber failed.', subscriberError)
  }
}

function notifyConnectionSubscribers(session, type, error = null) {
  connectionSubscribers.forEach((subscriber) => {
    notifyConnectionSubscriber(subscriber, session, type, error)
  })
}

/** Shares the existing lazy RTDB connection and its lifecycle with room presence. */
export function subscribePresenceConnection(subscriber) {
  if (typeof subscriber !== 'function') return () => {}
  connectionSubscribers.add(subscriber)
  notifyConnectionSubscriber(subscriber, activeSession, 'state')
  return () => connectionSubscribers.delete(subscriber)
}

function publishReconnectUi(nextState) {
  reconnectUiState = nextState
  uiSubscribers.forEach((subscriber) => {
    try { subscriber(reconnectUiState) } catch {}
  })
}

export function beginPresenceReconnect() {
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return null
  if (reconnectUiState.phase === 'reconnecting') return reconnectUiState.id
  const id = ++reconnectUiSequence
  publishReconnectUi({ phase: 'reconnecting', reconnecting: true, startedAt: Date.now(), id })
  return id
}

export function completePresenceReconnect(id = reconnectUiState.id) {
  if (reconnectUiState.phase !== 'reconnecting' || (id != null && reconnectUiState.id !== id)) return false
  publishReconnectUi({ phase: 'success', reconnecting: true, startedAt: null, id: reconnectUiState.id })
  return true
}

export function clearPresenceReconnect(id = reconnectUiState.id) {
  if (id != null && reconnectUiState.id !== id) return false
  if (reconnectUiState.phase === 'idle') return true
  const nextId = ++reconnectUiSequence
  publishReconnectUi({ phase: 'idle', reconnecting: false, startedAt: null, id: nextId })
  return true
}

export function dismissPresenceReconnect(id) {
  if (reconnectUiState.phase !== 'success' || reconnectUiState.id !== id) return false
  return clearPresenceReconnect(id)
}

export function getPresenceUiState() {
  return reconnectUiState
}

export function subscribePresenceUi(subscriber) {
  uiSubscribers.add(subscriber)
  try { subscriber(reconnectUiState) } catch {}
  return () => uiSubscribers.delete(subscriber)
}

function getStatusSnapshot(entry) {
  const session = activeSession
  const available = Boolean(
    session &&
    session.connected &&
    session.published &&
    session.browserOnline &&
    entry.hasSnapshot &&
    !entry.failed
  )

  if (!available) {
    return { available: false, status: 'unavailable', lastSeen: null }
  }

  const connections = entry.data?.c
  const online = Boolean(
    connections &&
    Object.values(connections).some((value) => value === true)
  )

  return {
    available: true,
    status: online ? 'online' : 'offline',
    lastSeen: Number.isFinite(entry.data?.t) ? entry.data.t : null,
  }
}

function notifyStatusEntry(entry) {
  const value = getStatusSnapshot(entry)
  entry.subscribers.forEach((subscriber) => {
    try { subscriber(value) } catch {}
  })
}

function notifyAllStatusEntries() {
  statusEntries.forEach(notifyStatusEntry)
}

function detachStatusEntry(entry) {
  try { entry.unsubscribe?.() } catch {}
  entry.unsubscribe = null
  entry.reference = null
}

function goOnline(session) {
  try {
    session.api?.goOnline(session.database)
    return true
  } catch (error) {
    logPresence(session, 'Could not open the Realtime Database connection.', error)
    return false
  }
}

function goOffline(session) {
  try {
    session.api?.goOffline(session.database)
    return true
  } catch (error) {
    logPresence(session, 'Could not close the Realtime Database connection.', error)
    return false
  }
}

function attachStatusEntry(session, entry) {
  if (
    activeSession !== session ||
    session.stopping ||
    !session.api ||
    !session.database ||
    entry.subscribers.size === 0 ||
    entry.unsubscribe
  ) {
    return
  }

  try {
    const reference = session.api.ref(session.database, `status/${entry.uid}`)
    entry.reference = reference
    entry.unsubscribe = session.api.onValue(
      reference,
      (snapshot) => {
        if (activeSession !== session || entry.subscribers.size === 0) return
        entry.data = snapshot.val()
        entry.hasSnapshot = true
        entry.failed = false
        notifyStatusEntry(entry)
      },
      (error) => {
        if (activeSession !== session || entry.subscribers.size === 0) return
        entry.failed = true
        entry.hasSnapshot = true
        logPresence(session, `Could not read status for ${entry.uid}.`, error)
        notifyStatusEntry(entry)
      }
    )
  } catch (error) {
    entry.failed = true
    entry.hasSnapshot = true
    logPresence(session, `Could not attach the status listener for ${entry.uid}.`, error)
    notifyStatusEntry(entry)
  }
}

export function subscribeStatus(uid, subscriber) {
  if (!uid || typeof subscriber !== 'function') return () => {}

  let entry = statusEntries.get(uid)
  if (!entry) {
    entry = {
      uid,
      subscribers: new Map(),
      data: null,
      hasSnapshot: false,
      failed: false,
      reference: null,
      unsubscribe: null,
    }
    statusEntries.set(uid, entry)
  }

  const token = Symbol(uid)
  entry.subscribers.set(token, subscriber)
  try { subscriber(getStatusSnapshot(entry)) } catch {}
  if (activeSession) attachStatusEntry(activeSession, entry)

  return () => {
    const currentEntry = statusEntries.get(uid)
    if (!currentEntry) return
    currentEntry.subscribers.delete(token)
    if (currentEntry.subscribers.size > 0) return

    detachStatusEntry(currentEntry)
    statusEntries.delete(uid)
  }
}

function setReadyWaiters(session, error = null) {
  const waiters = Array.from(session.readyWaiters)
  session.readyWaiters.clear()
  waiters.forEach(({ resolve, reject }) => {
    if (error) reject(error)
    else resolve(true)
  })
}

function waitForPublishedPresence(session) {
  if (session.published) return Promise.resolve(true)
  if (session.registrationError) return Promise.reject(session.registrationError)

  let waiter
  const readyPromise = new Promise((resolve, reject) => {
    waiter = { resolve, reject }
    session.readyWaiters.add(waiter)
    if (session.published) {
      session.readyWaiters.delete(waiter)
      resolve(true)
    }
  })

  return withNetwork(readyPromise, { timeoutMs: READ_WRITE_TIMEOUT_MS }).finally(() => {
    session.readyWaiters.delete(waiter)
  })
}

function cancelReconnectCountdown(session) {
  session.countdownTimer = null
  clearPresenceReconnect(session.reconnectUiId)
  session.reconnectUiId = null
}

function cancelRetryDelay(session) {
  if (!session.cancelRetryDelay) return
  const cancel = session.cancelRetryDelay
  session.cancelRetryDelay = null
  cancel()
}

function waitBeforeRetry(session, delayMs) {
  if (document.visibilityState === 'hidden' || !session.browserOnline) return Promise.resolve(false)

  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      session.cancelRetryDelay = null
      resolve(document.visibilityState !== 'hidden')
    }, delayMs)
    session.cancelRetryDelay = () => {
      clearTimeout(timer)
      resolve(false)
    }
  })
}

function clearHiddenTimer(session) {
  if (session.hiddenTimer === null) return
  clearTimeout(session.hiddenTimer)
  session.hiddenTimer = null
}

async function releaseCurrentConnection(session, reason) {
  const connectionId = session.connectionId
  if (!connectionId || !session.connected || !session.statusReference) return false

  let removed = false
  try {
    await withNetwork(
      session.api.update(session.statusReference, {
        [`c/${connectionId}`]: null,
        t: session.api.serverTimestamp(),
      }),
      { timeoutMs: READ_WRITE_TIMEOUT_MS }
    )
    removed = true
    session.connectionRegistered = false
    logPresence(session, `Removed connection ${connectionId} during ${reason}.`)
  } catch (error) {
    // Keep onDisconnect armed if the explicit write did not complete. Closing
    // the socket below then gives the server its independent cleanup path.
    logPresence(session, `Could not remove connection ${connectionId} during ${reason}.`, error)
  }

  if (removed && session.disconnectRegistered && session.pendingConnectionWrites === 0) {
    try {
      await withNetwork(
        session.api.onDisconnect(session.statusReference).cancel(),
        { timeoutMs: READ_WRITE_TIMEOUT_MS }
      )
      session.disconnectRegistered = false
      logPresence(session, `Cancelled onDisconnect for ${connectionId}.`)
    } catch (error) {
      // The fallback remains useful if cancellation fails; goOffline still
      // lets the server run the registered removal.
      logPresence(session, `Could not cancel onDisconnect for ${connectionId}.`, error)
    }
  } else if (removed && session.disconnectRegistered) {
    logPresence(session, `Kept onDisconnect armed while a connection write is still pending for ${connectionId}.`)
  }

  if (removed && session.connectionId === connectionId) {
    session.connectionId = null
    session.connectionReference = null
    session.previousConnectionId = null
  }

  return removed
}

function detachStatusListeners() {
  statusEntries.forEach((entry) => detachStatusEntry(entry))
}

function detachConnectionListener(session) {
  try { session.connectedUnsubscribe?.() } catch (error) {
    logPresence(session, 'Could not detach the connection listener.', error)
  }
  session.connectedUnsubscribe = null
}

function attachConnectionListener(session) {
  if (
    activeSession !== session ||
    session.stopping ||
    !session.api ||
    !session.database ||
    session.connectedUnsubscribe
  ) {
    return
  }

  try {
    session.connectedUnsubscribe = session.api.onValue(
      session.api.ref(session.database, '.info/connected'),
      (snapshot) => onConnectionChange(session, snapshot.val() === true),
      (error) => {
        const wasPublished = session.published
        const wasConnected = session.connected
        session.connected = false
        if (wasConnected) {
          session.connectionGeneration += 1
          session.disconnectRegistered = false
          session.connectionRegistered = false
        }
        session.published = false
        session.registrationError = error || new Error('Realtime Database connection unavailable')
        logPresence(session, 'The connection-state listener failed.', session.registrationError)
        notifyConnectionSubscribers(session, 'error', session.registrationError)
        notifyAllStatusEntries()
        setReadyWaiters(session, session.registrationError)
        if (
          wasPublished &&
          !session.intentionalOffline &&
          document.visibilityState !== 'hidden' &&
          !session.reconnectPromise
        ) {
          void runReconnectAttempts(session, { banner: true })
        }
      }
    )
  } catch (error) {
    logPresence(session, 'Could not attach the connection-state listener.', error)
    session.registrationError = error
  }
}

async function pausePresence(session, reason = 'hidden tab') {
  if (activeSession !== session || session.stopping) return
  if (session.pausePromise) return session.pausePromise
  if (session.paused && session.intentionalOffline && !session.connected) return

  session.paused = true
  session.intentionalOffline = true
  session.published = false
  notifyConnectionSubscribers(session, 'paused')
  session.reconnectGeneration += 1
  session.connectionGeneration += 1
  cancelRetryDelay(session)
  setReadyWaiters(session, new Error('Presence paused'))
  notifyAllStatusEntries()

  const pausePromise = (async () => {
    await releaseCurrentConnection(session, reason)
    detachStatusListeners()
    detachConnectionListener(session)
    session.connected = false
    session.connectionRegistered = false
    goOffline(session)
    logPresence(session, `Presence paused for ${reason}.`)
  })()
  session.pausePromise = pausePromise

  try {
    await pausePromise
  } finally {
    if (session.pausePromise === pausePromise) session.pausePromise = null
  }
}

function scheduleHiddenPause(session) {
  if (session.hiddenTimer !== null) return
  if (session.hiddenAt === null) session.hiddenAt = Date.now()

  session.hiddenTimer = setTimeout(() => {
    session.hiddenTimer = null
    if (document.visibilityState === 'hidden' || session.pageLifecycleHidden) {
      void pausePresence(session)
    }
  }, PRESENCE_HIDDEN_DELAY_MS)
}

function startReconnectCountdown(session) {
  if (
    activeSession !== session ||
    session.stopping ||
    session.published ||
    session.reconnectPromise ||
    document.visibilityState === 'hidden'
  ) {
    return
  }

  session.paused = true
  void runReconnectAttempts(session, { banner: true })
}

function markPageHidden(session, lifecycleSignal = false) {
  if (session.hiddenAt === null) {
    session.hiddenAt = Date.now()
    notifyConnectionSubscribers(session, 'hidden')
  }
  if (lifecycleSignal) session.pageLifecycleHidden = true
  session.reconnectGeneration += 1
  session.connectionGeneration += 1
  cancelReconnectCountdown(session)
  cancelRetryDelay(session)
  setReadyWaiters(session, new Error('Presence retry paused while hidden'))
  scheduleHiddenPause(session)
}

async function handleVisibleReturn(session) {
  if (activeSession !== session || session.stopping || document.visibilityState === 'hidden') return
  if (session.returnPromise) return session.returnPromise

  const returnPromise = (async () => {
    const hiddenAt = session.hiddenAt
    const elapsedHiddenMs = hiddenAt === null ? 0 : Date.now() - hiddenAt
    session.hiddenAt = null
    clearHiddenTimer(session)
    if (hiddenAt !== null || session.pageLifecycleHidden) {
      notifyConnectionSubscribers(session, 'visible')
    }

    if (elapsedHiddenMs >= PRESENCE_HIDDEN_DELAY_MS) {
      await pausePresence(session, 'background return')
    } else if (!session.connected && session.hasConnected) {
      // Mobile operating systems can drop the socket while JavaScript is
      // suspended, without allowing the hidden timer to run.
      await pausePresence(session, 'connection lost while backgrounded')
    }

    if (activeSession !== session || session.stopping) return
    if (session.paused) {
      startReconnectCountdown(session)
    } else if (session.hasConnected && !session.connected && !session.reconnectPromise) {
      session.paused = true
      session.intentionalOffline = true
      startReconnectCountdown(session)
    } else if (session.hasConnected && !session.published && !session.reconnectPromise && session.browserOnline) {
      void runReconnectAttempts(session, { banner: true })
    }
  })()

  session.returnPromise = returnPromise
  try {
    await returnPromise
  } finally {
    if (session.returnPromise === returnPromise) session.returnPromise = null
  }
}

function installVisibilityHandling(session) {
  if (session.visibilityInstalled) return
  session.visibilityInstalled = true

  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      markPageHidden(session)
      return
    }

    session.pageLifecycleHidden = false
    void handleVisibleReturn(session)
  }

  session.onVisibilityChange = onVisibilityChange
  document.addEventListener('visibilitychange', onVisibilityChange)

  session.onPageHide = () => markPageHidden(session, true)
  session.onFreeze = () => markPageHidden(session, true)
  session.onPageShow = () => {
    session.pageLifecycleHidden = false
    void handleVisibleReturn(session)
  }
  session.onResume = () => {
    session.pageLifecycleHidden = false
    void handleVisibleReturn(session)
  }
  window.addEventListener('pagehide', session.onPageHide)
  window.addEventListener('pageshow', session.onPageShow)
  document.addEventListener('freeze', session.onFreeze)
  document.addEventListener('resume', session.onResume)

  session.onBrowserOffline = () => {
    session.browserOnline = false
    session.published = false
    if (session.hasConnected && document.visibilityState !== 'hidden') {
      session.reconnectUiId = beginPresenceReconnect()
    }
    notifyConnectionSubscribers(session, 'offline')
    notifyAllStatusEntries()
  }
  session.onBrowserOnline = () => {
    session.browserOnline = true
    notifyConnectionSubscribers(session, 'online')
    notifyAllStatusEntries()
    if (document.visibilityState === 'hidden') {
      if (session.hiddenAt !== null && Date.now() - session.hiddenAt >= PRESENCE_HIDDEN_DELAY_MS) {
        void pausePresence(session, 'background connection loss')
      }
      return
    }
    if (session.hiddenAt !== null || (!session.connected && session.hasConnected)) {
      void handleVisibleReturn(session)
      return
    }
    if (session.published || session.reconnectPromise) return
    if (session.paused) startReconnectCountdown(session)
    else if (session.hasConnected) void runReconnectAttempts(session, { banner: true })
  }
  window.addEventListener('offline', session.onBrowserOffline)
  window.addEventListener('online', session.onBrowserOnline)

  if (document.visibilityState === 'hidden') markPageHidden(session)
}

async function registerCurrentConnection(session) {
  if (
    activeSession !== session ||
    session.stopping ||
    !session.connected ||
    session.published ||
    !session.connectionId
  ) {
    return session.registrationPromise?.promise || Promise.resolve(false)
  }

  const generation = session.connectionGeneration
  const connectionId = session.connectionId
  const connectionReference = session.connectionReference
  const previousConnectionId = session.previousConnectionId
  if (session.registrationPromise?.generation === generation) {
    return session.registrationPromise.promise
  }

  let registrationRecord
  const registrationPromise = (async () => {
    try {
      session.registrationError = null
      const disconnect = session.api.onDisconnect(session.statusReference)
      await withNetwork(
        disconnect.update({
          [`c/${connectionId}`]: null,
          t: session.api.serverTimestamp(),
        }),
        { timeoutMs: READ_WRITE_TIMEOUT_MS }
      )
      if (activeSession !== session || session.connectionGeneration !== generation || session.stopping) return
      session.disconnectRegistered = true
      logPresence(session, `Registered onDisconnect cleanup for ${connectionId}.`)

      if (previousConnectionId && previousConnectionId !== connectionId) {
        try {
          await withNetwork(
            session.api.update(session.statusReference, {
              [`c/${previousConnectionId}`]: null,
              t: session.api.serverTimestamp(),
            }),
            { timeoutMs: READ_WRITE_TIMEOUT_MS }
          )
          logPresence(session, `Removed previous connection ${previousConnectionId} after reconnect.`)
        } catch (error) {
          // Its prior socket still has its own onDisconnect fallback.
          logPresence(session, `Could not remove previous connection ${previousConnectionId}.`, error)
        }
      }

      if (activeSession !== session || session.connectionGeneration !== generation || !session.connected || session.stopping) return
      session.pendingConnectionWrites += 1
      const connectionWrite = session.api.set(connectionReference, true).finally(() => {
        session.pendingConnectionWrites = Math.max(0, session.pendingConnectionWrites - 1)
      })
      await withNetwork(connectionWrite, {
        timeoutMs: READ_WRITE_TIMEOUT_MS,
      })
      if (activeSession !== session || session.connectionGeneration !== generation || !session.connected || session.stopping) {
        try {
          await withNetwork(
            session.api.update(session.statusReference, {
              [`c/${connectionId}`]: null,
              t: session.api.serverTimestamp(),
            }),
            { timeoutMs: READ_WRITE_TIMEOUT_MS }
          )
        } catch (error) {
          logPresence(session, `Could not remove superseded connection ${connectionId}.`, error)
        }
        return
      }

      session.connectionRegistered = true
      session.published = true
      session.paused = false
      session.intentionalOffline = false
      session.hasConnected = true
      session.previousConnectionId = null
      notifyAllStatusEntries()
      setReadyWaiters(session)
      logPresence(session, `Presence is online with connection ${connectionId}.`)
    } catch (error) {
      logPresence(session, `Presence registration failed for ${connectionId}.`, error)
      if (session.connectionGeneration === generation && activeSession === session) {
        session.registrationError = error
        session.published = false
        notifyAllStatusEntries()
        setReadyWaiters(session, error)
      }
    } finally {
      if (session.registrationPromise === registrationRecord) session.registrationPromise = null
    }
  })()

  registrationRecord = { generation, promise: registrationPromise }
  session.registrationPromise = registrationRecord
  return registrationPromise
}

function onConnectionChange(session, connected) {
  if (activeSession !== session || session.stopping) return

  const wasPublished = session.published
  if (!connected) {
    const wasConnected = session.connected
    session.connected = false
    if (wasConnected) {
      session.connectionGeneration += 1
      session.disconnectRegistered = false
      session.connectionRegistered = false
    }
    session.published = false
    session.registrationError = null
    notifyConnectionSubscribers(session, 'disconnected')
    notifyAllStatusEntries()
    if (
      wasPublished &&
      !session.intentionalOffline &&
      document.visibilityState !== 'hidden' &&
      !session.reconnectPromise
    ) {
      void runReconnectAttempts(session, { banner: true })
    }
    return
  }

  if (session.connected) return
  session.connected = true
  session.hasConnected = true
  session.previousConnectionId = session.connectionId
  let connectionReference
  try {
    connectionReference = session.api.push(
      session.api.ref(session.database, `status/${session.uid}/c`)
    )
  } catch (error) {
    session.connected = false
    session.registrationError = error
    logPresence(session, 'Could not create a presence connection ID.', error)
    setReadyWaiters(session, error)
    notifyAllStatusEntries()
    return
  }
  if (!connectionReference?.key) {
    session.connected = false
    session.registrationError = new Error('Could not create a presence connection ID')
    logPresence(session, 'Could not create a presence connection ID.', session.registrationError)
    setReadyWaiters(session, session.registrationError)
    notifyAllStatusEntries()
    return
  }
  session.connectionId = connectionReference.key
  session.connectionReference = connectionReference
  session.connectionGeneration += 1
  notifyConnectionSubscribers(session, 'connected')
  session.disconnectRegistered = false
  session.connectionRegistered = false
  void registerCurrentConnection(session)
}

async function runReconnectAttempts(session, { banner = true } = {}) {
  if (activeSession !== session || session.stopping) return false
  if (session.reconnectPromise) return session.reconnectPromise

  const bannerId = banner ? beginPresenceReconnect() : null
  if (bannerId !== null) session.reconnectUiId = bannerId

  const generation = ++session.reconnectGeneration
  const isCurrentRun = () =>
    activeSession === session && !session.stopping && session.reconnectGeneration === generation

  const reconnectRun = (async () => {
    for (let attempt = 0; attempt < MAX_RECONNECT_ATTEMPTS; attempt += 1) {
      if (
        !isCurrentRun() ||
        document.visibilityState === 'hidden' ||
        !session.browserOnline
      ) {
        return false
      }

      if (attempt > 0) {
        const canContinue = await waitBeforeRetry(session, RECONNECT_BACKOFF_MS[attempt - 1])
        if (!canContinue || !isCurrentRun()) return false
      }

      session.registrationError = null
      session.intentionalOffline = false
      try {
        if (session.connected) {
          await registerCurrentConnection(session)
        } else {
          attachConnectionListener(session)
          statusEntries.forEach((entry) => attachStatusEntry(session, entry))
          if (!goOnline(session)) throw new Error('Realtime Database could not reconnect')
        }
        if (!isCurrentRun()) return false
        await waitForPublishedPresence(session)
        if (!isCurrentRun() || !session.published) return false
        session.paused = false
        session.intentionalOffline = false
        if (bannerId !== null) {
          completePresenceReconnect(bannerId)
          if (session.reconnectUiId === bannerId) session.reconnectUiId = null
        }
        return true
      } catch (error) {
        if (!isCurrentRun()) return false
        logPresence(session, `Reconnect attempt ${attempt + 1} failed.`, error)
        session.published = false
        notifyAllStatusEntries()
        session.intentionalOffline = true
        goOffline(session)
      }
    }

    return false
  })()

  session.reconnectPromise = reconnectRun
  const result = await reconnectRun.finally(() => {
    if (session.reconnectPromise === reconnectRun) session.reconnectPromise = null
    if (bannerId !== null && !session.published && session.browserOnline) {
      clearPresenceReconnect(bannerId)
      if (session.reconnectUiId === bannerId) session.reconnectUiId = null
    }
  })
  return result
}

async function loadRealtimeDatabaseModule() {
  if (!realtimeDatabaseModulePromise) {
    realtimeDatabaseModulePromise = import('firebase/database').catch((error) => {
      realtimeDatabaseModulePromise = null
      throw error
    })
  }
  return realtimeDatabaseModulePromise
}

async function initializeSession(session) {
  if (session.initializePromise) return session.initializePromise

  session.initializePromise = (async () => {
    try {
      const api = await loadRealtimeDatabaseModule()
      if (activeSession !== session || session.stopping) return false

      session.api = api
      session.database = api.getDatabase(app, import.meta.env.VITE_FIREBASE_DATABASE_URL)
      session.statusReference = api.ref(session.database, `status/${session.uid}`)
      attachConnectionListener(session)

      statusEntries.forEach((entry) => attachStatusEntry(session, entry))
      installVisibilityHandling(session)
      goOnline(session)
      return true
    } catch (error) {
      logPresence(session, 'Could not initialize the presence session.', error)
      if (activeSession === session) {
        session.published = false
        notifyConnectionSubscribers(session, 'error', error)
        notifyAllStatusEntries()
      }
      session.initializePromise = null
      return false
    }
  })()

  return session.initializePromise
}

function createSession(uid) {
  return {
    uid,
    api: null,
    database: null,
    statusReference: null,
    connectionReference: null,
    connectionId: null,
    previousConnectionId: null,
    connected: false,
    hasConnected: false,
    connectionGeneration: 0,
    published: false,
    browserOnline: typeof navigator === 'undefined' || navigator.onLine !== false,
    registrationError: null,
    paused: false,
    intentionalOffline: false,
    stopping: false,
    disconnectRegistered: false,
    connectionRegistered: false,
    pendingConnectionWrites: 0,
    registrationPromise: null,
    initializePromise: null,
    startPromise: null,
    reconnectPromise: null,
    reconnectGeneration: 0,
    pausePromise: null,
    returnPromise: null,
    pageLifecycleHidden: false,
    visibilityInstalled: false,
    readyWaiters: new Set(),
    hiddenTimer: null,
    hiddenAt: null,
    countdownTimer: null,
    reconnectUiId: null,
    cancelRetryDelay: null,
    connectedUnsubscribe: null,
    onVisibilityChange: null,
    onPageHide: null,
    onPageShow: null,
    onFreeze: null,
    onResume: null,
  }
}

export function startPresence(uid) {
  if (!uid) return Promise.resolve(false)
  if (activeSession?.uid === uid) return activeSession.startPromise || Promise.resolve(true)

  const previousStop = activeSession ? stopPresence(activeSession.uid) : pendingStop
  const session = createSession(uid)
  activeSession = session
  session.startPromise = Promise.resolve(previousStop)
    .catch(() => {})
    .then(() => initializeSession(session))
    .then((initialized) => {
      if (initialized && activeSession === session && document.visibilityState !== 'hidden') {
        void runReconnectAttempts(session).catch(() => {})
      }
      return initialized
    })
  return session.startPromise
}

export async function retryPresence() {
  const session = activeSession
  if (!session || session.stopping || document.visibilityState === 'hidden') return false

  const initialized = await initializeSession(session)
  if (!initialized || activeSession !== session || session.published) return Boolean(session.published)

  if (session.paused) {
    startReconnectCountdown(session)
    return false
  }

  return runReconnectAttempts(session).catch(() => false)
}

export function stopPresence(uid) {
  const session = activeSession
  if (!session || (uid && session.uid !== uid)) return pendingStop || Promise.resolve()

  session.stopping = true
  session.intentionalOffline = true
  notifyConnectionSubscribers(session, 'stopped')
  activeSession = null
  setReadyWaiters(session, new Error('Presence session stopped'))
  clearHiddenTimer(session)
  cancelReconnectCountdown(session)
  cancelRetryDelay(session)
  if (session.onVisibilityChange) {
    document.removeEventListener('visibilitychange', session.onVisibilityChange)
  }
  if (session.onPageHide) window.removeEventListener('pagehide', session.onPageHide)
  if (session.onPageShow) window.removeEventListener('pageshow', session.onPageShow)
  if (session.onFreeze) document.removeEventListener('freeze', session.onFreeze)
  if (session.onResume) document.removeEventListener('resume', session.onResume)
  if (session.onBrowserOffline) window.removeEventListener('offline', session.onBrowserOffline)
  if (session.onBrowserOnline) window.removeEventListener('online', session.onBrowserOnline)
  clearPresenceReconnect()
  session.reconnectUiId = null

  statusEntries.forEach((entry) => {
    entry.subscribers.forEach((subscriber) => {
      try { subscriber({ available: false, status: 'unavailable', lastSeen: null }) } catch {}
    })
  })

  const stopping = (async () => {
    if (session.api && session.database) {
      await releaseCurrentConnection(session, 'logout')
      detachStatusListeners()
      detachConnectionListener(session)
      statusEntries.forEach((entry) => {
        entry.data = null
        entry.hasSnapshot = false
        entry.failed = false
      })
      session.connected = false
      session.connectionRegistered = false
      goOffline(session)
      logPresence(session, 'Presence session stopped.')
    }
  })()

  const stopPromise = stopping.finally(() => {
    if (pendingStop === stopPromise) pendingStop = null
  })
  pendingStop = stopPromise
  return stopPromise
}

if (import.meta.hot) {
  import.meta.hot.dispose((data) => {
    data.pendingStop = stopPresence()
  })
}
