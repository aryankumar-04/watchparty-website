import { io } from 'socket.io-client'
import { READ_WRITE_TIMEOUT_MS } from './networkUtils'

const CHAT_DEBUG = Boolean(import.meta.env.VITE_CHAT_DEBUG)

function resolvePlaybackServerUrl() {
  if (import.meta.env.DEV) {
    return ''
  }
  const explicit = import.meta.env.VITE_CHAT_SERVER_URL
  if (explicit) return explicit.replace(/\/+$/, '')
  console.error('[playback] VITE_CHAT_SERVER_URL is not set. Socket connections will fail in production.')
  return ''
}

const PLAYBACK_SERVER_URL = resolvePlaybackServerUrl()
const JOIN_ACK_TIMEOUT_MS = 30_000
const TEMPORARY_PRESENCE_RETRY_WINDOW_MS = 90_000
const TEMPORARY_PRESENCE_RETRY_INTERVAL_MS = 1000
const CLOCK_SYNC_SAMPLES = 5
const CLOCK_SYNC_SAMPLE_GAP_MS = 120

// The server decides which limit was hit; the client maps its reason codes to
// the matching message instead of trusting the raw text.
const RATE_LIMIT_ERROR_MESSAGES = {
  'rate-limit-user': 'You are sending playback actions too fast. Please slow down a little.',
  'rate-limit-room': 'The room is receiving too many playback actions at once. Please try again in a moment.',
}

let sharedSession = null
let pendingDisconnectTimer = null
const pendingSessionWaiters = new Set()

function makePlaybackError(code, message, extra = {}) {
  return Object.assign(new Error(message), { code, ...extra })
}

function connectImmediately(socket) {
  if (socket.io?._reconnecting) socket.io.disconnect()
  socket.connect()
}

function clearSessionTimers(session) {
  if (session.joinRetryTimer) clearTimeout(session.joinRetryTimer)
  if (session.presenceRetryTimer) clearTimeout(session.presenceRetryTimer)
  if (session.clockSyncTimer) clearTimeout(session.clockSyncTimer)
  session.joinRetryTimer = null
  session.presenceRetryTimer = null
  session.clockSyncTimer = null
  session.presenceRetryStartedAt = null
  session.presenceRetryCount = 0
}

function reportError(session, error) {
  if (!session.active || session.lastReportedError === error.message) return
  session.lastReportedError = error.message
  try { session.callbacks.onError?.(error) } catch { /* Consumer errors do not affect the socket. */ }
}

function settleJoinWaiters(session, error = null) {
  if (!session?.joinWaiters?.size) return
  const waiters = Array.from(session.joinWaiters)
  session.joinWaiters.clear()
  for (const waiter of waiters) {
    clearTimeout(waiter.timer)
    if (error) waiter.reject(error)
    else waiter.resolve()
  }
}

function matchesExpectedSession(session, expectedSession) {
  return Boolean(
    session?.active &&
    session.roomCode === expectedSession?.roomCode &&
    session.uid === expectedSession?.uid &&
    session.sessionOwner === expectedSession?.sessionOwner
  )
}

function findExpectedSession(expectedSession) {
  return matchesExpectedSession(sharedSession, expectedSession) ? sharedSession : null
}

function settleSessionCreationWaiters(session) {
  for (const waiter of Array.from(pendingSessionWaiters)) {
    if (!matchesExpectedSession(session, waiter.expectedSession)) continue
    pendingSessionWaiters.delete(waiter)
    clearTimeout(waiter.timer)
    waiter.resolve(session)
  }
}

function waitForSessionCreation(expectedSession, timeoutMs) {
  const existing = findExpectedSession(expectedSession)
  if (existing) return Promise.resolve(existing)

  return new Promise((resolve, reject) => {
    const waiter = { expectedSession, resolve, reject, timer: null }
    waiter.timer = setTimeout(() => {
      pendingSessionWaiters.delete(waiter)
      reject(makePlaybackError('network/timeout', 'The playback connection could not be established.'))
    }, timeoutMs)
    pendingSessionWaiters.add(waiter)
    const appeared = findExpectedSession(expectedSession)
    if (appeared) {
      pendingSessionWaiters.delete(waiter)
      clearTimeout(waiter.timer)
      resolve(appeared)
    }
  })
}

function waitForJoinedSession(session, timeoutMs) {
  if (session?.active && session.joined && session.socket?.connected) return Promise.resolve()
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return Promise.reject(makePlaybackError('network/offline', 'No internet connection. The playback action was not sent.'))
  }
  if (!session?.active) {
    return Promise.reject(makePlaybackError('server-reconnecting', 'The video connection is reconnecting.'))
  }

  return new Promise((resolve, reject) => {
    const waiter = { resolve, reject, timer: null }
    waiter.timer = setTimeout(() => {
      session.joinWaiters.delete(waiter)
      reject(makePlaybackError('network/timeout', 'The playback connection could not be established.'))
    }, timeoutMs)
    session.joinWaiters.add(waiter)
    if (session.active && session.joined && session.socket?.connected) {
      settleJoinWaiters(session)
    }
  })
}

function isSessionJoined(session) {
  return Boolean(sharedSession === session && session?.active && session.joined && session.socket?.connected)
}

async function takeClockSample(session) {
  const t0 = Date.now()
  return new Promise((resolve) => {
    session.socket.timeout(READ_WRITE_TIMEOUT_MS).emit('clock:sync', { t0 }, (timeoutError, response) => {
      if (timeoutError || !response?.ok) {
        resolve(null)
        return
      }
      const t1 = Date.now()
      const rtt = t1 - t0
      resolve({ rtt, offset: response.serverTimeMs - (t0 + rtt / 2) })
    })
  })
}

async function runClockSync(session) {
  if (!session.active || !session.socket.connected) return
  let best = null
  for (let index = 0; index < CLOCK_SYNC_SAMPLES; index += 1) {
    const sample = await takeClockSample(session)
    if (sample && (!best || sample.rtt < best.rtt)) best = sample
    if (index < CLOCK_SYNC_SAMPLES - 1) {
      await new Promise((resolve) => {
        session.clockSyncTimer = setTimeout(resolve, CLOCK_SYNC_SAMPLE_GAP_MS)
      })
      session.clockSyncTimer = null
      if (!session.active || !session.socket.connected) return
    }
  }
  if (best) {
    session.clockOffsetMs = best.offset
    session.clockReady = true
    session.callbacks.onClockSynced?.(best.offset)
  }
}

function attemptJoin(session) {
  if (!session.active || !session.socket.connected || session.joined || session.joinInProgress) return
  if (session.joinRetryTimer) clearTimeout(session.joinRetryTimer)
  if (session.presenceRetryTimer) clearTimeout(session.presenceRetryTimer)
  session.joinRetryTimer = null
  session.presenceRetryTimer = null
  const attemptGeneration = session.generation
  const joinAttemptId = ++session.joinAttemptId
  session.joinInProgress = true
  session.callbacks.onState?.('connecting')
  session.socket.timeout(JOIN_ACK_TIMEOUT_MS).emit('playback:join', { roomCode: session.roomCode }, (timeoutError, response) => {
    if (joinAttemptId !== session.joinAttemptId || session.generation !== attemptGeneration) return
    session.joinInProgress = false
    if (!session.active || !session.socket.connected) return
    const transport = session.socket?.io?.engine?.transport?.name || 'unknown'
    if (timeoutError) {
      session.joined = false
      session.callbacks.onState?.('connecting')
      console.warn('[playback] playback:join timeout, waking or reconnecting:', { transport })
      reportError(session, makePlaybackError('network/timeout', 'Connecting to playback server…'))
      if (!session.joinRetryTimer) {
        session.joinRetryTimer = setTimeout(() => {
          session.joinRetryTimer = null
          if (!session.active || session.generation !== attemptGeneration) return
          attemptJoin(session)
        }, 1500)
      }
      return
    }
    if (!response?.ok) {
      const code = response?.code || 'playback-error'
      console.warn('[playback] playback:join rejected by server:', { code, transport, message: response?.message })
      const isNotMember = code === 'not_a_member' || code === 'not-in-room'
      if (isNotMember) {
        if (session.presenceRetryStartedAt == null) session.presenceRetryStartedAt = Date.now()
        if (Date.now() - session.presenceRetryStartedAt < TEMPORARY_PRESENCE_RETRY_WINDOW_MS) {
          session.callbacks.onState?.('connecting')
          const attemptNum = session.presenceRetryCount || 0
          session.presenceRetryCount = attemptNum + 1
          const delay = Math.min(4000, 1000 * Math.pow(1.3, attemptNum))
          if (!session.presenceRetryTimer) {
            session.presenceRetryTimer = setTimeout(() => {
              session.presenceRetryTimer = null
              if (!session.active || session.generation !== attemptGeneration) return
              attemptJoin(session)
            }, delay)
          }
          return
        }
      }
      session.joined = false
      session.callbacks.onState?.('error')
      const joinError = makePlaybackError(
        code,
        response?.message || 'The playback connection could not be established.',
      )
      settleJoinWaiters(session, joinError)
      reportError(session, joinError)
      return
    }
    clearSessionTimers(session)
    session.presenceRetryStartedAt = null
    session.presenceRetryCount = 0
    session.joined = true
    session.lastReportedError = null
    settleJoinWaiters(session)
    session.callbacks.onJoined?.({
      file: response.file || null,
      matches: response.matches || {},
      playback: response.playback || null,
      serverTimeMs: Number(response.serverTimeMs) || Date.now(),
    })
    session.callbacks.onState?.('joined')
    void runClockSync(session)
  })
}

function addSocketListeners(session) {
  const { socket } = session
  session.handlers = {
    connect: () => {
      if (CHAT_DEBUG) console.info('[playback] connected to', PLAYBACK_SERVER_URL || (typeof window !== 'undefined' ? window.location.origin : 'same-origin'))
      if (!session.active) {
        socket.disconnect()
        return
      }
      session.joined = false
      session.joinInProgress = false
      session.joinAttemptId += 1
      session.lastReportedError = null
      attemptJoin(session)
    },
    connectError: (cause) => {
      const transport = session.socket?.io?.engine?.transport?.name || 'unknown'
      const code = cause?.data?.code || 'server_reconnecting'
      console.debug('[playback] connect_error reason:', cause?.data?.reason || cause?.message || 'unknown')
      console.warn('[playback] connect_error:', { code, message: cause?.message, transport })
      if (!session.active) return
      if (code === 'token_expired' || code === 'token-expired') {
        session.forceTokenRefresh = true
        session.callbacks.onState?.('reconnecting')
        socket.connect()
        return
      }
      if (code === 'token_invalid' || code === 'invalid-token') {
        if (!session.tokenRefreshAttempted) {
          session.tokenRefreshAttempted = true
          session.forceTokenRefresh = true
          session.callbacks.onState?.('reconnecting')
          socket.connect()
          return
        }
        session.callbacks.onState?.('error')
        const tokenError = makePlaybackError('token_invalid', cause?.data?.reason || 'Your sign-in token is invalid.')
        settleJoinWaiters(session, tokenError)
        reportError(session, tokenError)
        return
      }
      session.callbacks.onState?.('connecting')
    },
    disconnect: (reason) => {
      console.debug('[playback] disconnect reason:', reason || 'unknown')
      if (CHAT_DEBUG) console.info('[playback] disconnected, reason:', reason)
      session.joined = false
      session.joinInProgress = false
      session.joinAttemptId += 1
      if (!session.active) return
      session.callbacks.onState?.('reconnecting')
    },
    fileState: (payload) => {
      if (!session.active) return
      try { session.callbacks.onFileState?.(payload || {}) } catch { /* Keep transport listeners isolated. */ }
    },
    playbackState: (payload) => {
      if (!session.active) return
      try { session.callbacks.onPlaybackState?.(payload || {}) } catch { /* Keep transport listeners isolated. */ }
    },
    forcedLeave: (payload) => {
      if (!session.active) return
      session.joined = false
      session.callbacks.onState?.('error')
      settleJoinWaiters(session, makePlaybackError(
        payload?.code || 'not_a_member',
        payload?.message || 'You are no longer recognized as a member of this room.',
      ))
      try { session.callbacks.onForcedLeave?.(payload || {}) } catch { /* Navigation is owned by the page. */ }
    },
  }
  socket.on('connect', session.handlers.connect)
  socket.on('connect_error', session.handlers.connectError)
  socket.on('disconnect', session.handlers.disconnect)
  socket.on('file:state', session.handlers.fileState)
  socket.on('playback:state', session.handlers.playbackState)
  socket.on('playback:forced-leave', session.handlers.forcedLeave)
  session.onVisibilityChange = () => {
    if (typeof document === 'undefined' || document.visibilityState === 'hidden') return
    if (!session.active) return
    if (!socket.connected) connectImmediately(socket)
    else attemptJoin(session)
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', session.onVisibilityChange)
  }
}

function destroySession(session) {
  if (!session) return
  session.active = false
  session.joined = false
  session.joinInProgress = false
  session.joinAttemptId += 1
  settleJoinWaiters(session, makePlaybackError('server-reconnecting', 'The video connection is reconnecting.'))
  clearSessionTimers(session)
  const { socket, handlers } = session
  if (handlers) {
    socket.off('connect', handlers.connect)
    socket.off('connect_error', handlers.connectError)
    socket.off('disconnect', handlers.disconnect)
    socket.off('file:state', handlers.fileState)
    socket.off('playback:state', handlers.playbackState)
    socket.off('playback:forced-leave', handlers.forcedLeave)
  }
  if (session.onVisibilityChange && typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', session.onVisibilityChange)
  }
  socket.disconnect()
  if (sharedSession === session) sharedSession = null
}

export function connectRoomPlayback({
  user,
  roomCode,
  sessionOwner,
  onState,
  onJoined,
  onFileState,
  onPlaybackState,
  onClockSynced,
  onError,
  onForcedLeave,
}) {
  if (!user?.uid || !roomCode) return () => {}
  if (pendingDisconnectTimer) {
    clearTimeout(pendingDisconnectTimer)
    pendingDisconnectTimer = null
  }

  const canReuse = sharedSession && sharedSession.uid === user.uid && sharedSession.roomCode === roomCode && sharedSession.sessionOwner === sessionOwner
  if (!canReuse && sharedSession) destroySession(sharedSession)

  let session = sharedSession
  if (!session) {
    session = {
      uid: user.uid,
      roomCode,
      sessionOwner,
      user,
      active: false,
      joined: false,
      joinInProgress: false,
      joinAttemptId: 0,
      generation: 0,
      forceTokenRefresh: false,
      clockOffsetMs: 0,
      clockReady: false,
      lastReportedError: null,
      callbacks: {},
      joinRetryTimer: null,
      presenceRetryTimer: null,
      presenceRetryStartedAt: null,
      presenceRetryCount: 0,
      clockSyncTimer: null,
      joinWaiters: new Set(),
      socket: null,
      handlers: null,
      onVisibilityChange: null,
      leaseId: 0,
    }
    session.socket = io(PLAYBACK_SERVER_URL || undefined, {
      autoConnect: false,
      transports: ['polling', 'websocket'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10_000,
      timeout: 65_000,
      auth(callback) {
        if (!session.active) {
          callback({})
          return
        }
        Promise.resolve(session.user.getIdToken(session.forceTokenRefresh))
          .then((token) => {
            session.forceTokenRefresh = false
            callback(session.active ? { token } : {})
          })
          .catch(() => callback({}))
      },
    })
    sharedSession = session
    addSocketListeners(session)
  }

  session.user = user
  session.sessionOwner = sessionOwner
  session.callbacks = { onState, onJoined, onFileState, onPlaybackState, onClockSynced, onError, onForcedLeave }
  session.active = true
  session.leaseId += 1
  session.generation = (session.generation || 0) + 1
  settleSessionCreationWaiters(session)
  const leaseId = session.leaseId
  session.callbacks.onState?.(session.joined ? 'joined' : 'connecting')
  if (!session.socket.connected && !session.socket.active) session.socket.connect()
  else if (session.socket.connected && !session.joined) attemptJoin(session)

  return () => {
    if (session.leaseId !== leaseId || sharedSession !== session) return
    session.active = false
    session.joined = false
    session.joinInProgress = false
    session.joinAttemptId += 1
    session.generation = (session.generation || 0) + 1
    settleJoinWaiters(session, makePlaybackError('server-reconnecting', 'The video connection is reconnecting.'))
    clearSessionTimers(session)
    if (session.socket?.connected) {
      try { session.socket.emit('playback:leave') } catch {}
    }
    pendingDisconnectTimer = setTimeout(() => {
      pendingDisconnectTimer = null
      if (session.active || session.leaseId !== leaseId) return
      destroySession(session)
    }, 0)
  }
}

function playbackNotReadyError() {
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false
  return makePlaybackError(
    offline ? 'network/offline' : 'server-reconnecting',
    offline
      ? 'No internet connection. The playback action was not sent.'
      : 'The video connection is reconnecting. The action was not sent.',
  )
}

function emitPlaybackEvent(session, eventName, payload, timeoutMs) {
  return new Promise((resolve, reject) => {
    session.socket.timeout(timeoutMs).emit(eventName, payload, (timeoutError, response) => {
      if (timeoutError) {
        reject(makePlaybackError('network/timeout', 'The playback action could not be confirmed.'))
      } else if (!response?.ok) {
        const code = response?.code || 'playback-error'
        reject(makePlaybackError(code,
          RATE_LIMIT_ERROR_MESSAGES[code] || response?.message || 'The playback action was rejected.',
          {
            retryAfterMs: response?.retryAfterMs,
          }))
      } else resolve(response)
    })
  })
}

function requestPlaybackEvent(eventName, payload, {
  timeoutMs = READ_WRITE_TIMEOUT_MS,
  waitForJoined = false,
  expectedSession = null,
} = {}) {
  if (waitForJoined) {
    return (async () => {
      if (!expectedSession?.roomCode || !expectedSession?.uid || !expectedSession?.sessionOwner) {
        throw playbackNotReadyError()
      }
      const deadline = Date.now() + TEMPORARY_PRESENCE_RETRY_WINDOW_MS
      let session = findExpectedSession(expectedSession)
      if (!session) {
        const remainingMs = deadline - Date.now()
        if (remainingMs <= 0) {
          throw makePlaybackError('network/timeout', 'The playback connection could not be established.')
        }
        session = await waitForSessionCreation(expectedSession, remainingMs)
      }
      while (!isSessionJoined(session)) {
        if (!matchesExpectedSession(session, expectedSession)) throw playbackNotReadyError()
        const remainingMs = deadline - Date.now()
        if (remainingMs <= 0) {
          throw makePlaybackError('network/timeout', 'The playback connection could not be established.')
        }
        await waitForJoinedSession(session, remainingMs)
      }
      return emitPlaybackEvent(session, eventName, payload, timeoutMs)
    })()
  }

  const session = sharedSession
  if (!isSessionJoined(session)) return Promise.reject(playbackNotReadyError())
  return emitPlaybackEvent(session, eventName, payload, timeoutMs)
}

export function selectRoomFile(fileInfo, expectedSession) {
  return requestPlaybackEvent('file:select', {
    name: fileInfo.name,
    extension: fileInfo.extension,
    duration: fileInfo.duration,
  }, { waitForJoined: true, expectedSession })
}

export function sendPlaybackPlay() {
  return requestPlaybackEvent('playback:play', {})
}

export function sendPlaybackPause() {
  return requestPlaybackEvent('playback:pause', {})
}

export function sendPlaybackSeek(position) {
  return requestPlaybackEvent('playback:seek', { position })
}

export function sendPlaybackSkip(seconds) {
  return requestPlaybackEvent('playback:skip', { seconds })
}

export function sendPlaybackSpeed(speed) {
  return requestPlaybackEvent('playback:speed', { speed })
}

export function getServerTimeOffsetMs() {
  return sharedSession?.clockReady ? sharedSession.clockOffsetMs : 0
}

export function isPlaybackSocketConnected() {
  return Boolean(sharedSession?.active && sharedSession.joined && sharedSession.socket.connected)
}

function disposeForHotReload() {
  if (pendingDisconnectTimer) clearTimeout(pendingDisconnectTimer)
  pendingDisconnectTimer = null
  destroySession(sharedSession)
}

if (import.meta.hot) import.meta.hot.dispose(disposeForHotReload)
