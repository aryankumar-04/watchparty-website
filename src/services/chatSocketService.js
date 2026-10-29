import { io } from 'socket.io-client'
import { READ_WRITE_TIMEOUT_MS } from './networkUtils'

const CHAT_DEBUG = Boolean(import.meta.env.VITE_CHAT_DEBUG)

function resolveChatServerUrl() {
  if (import.meta.env.DEV) {
    return ''
  }
  const explicit = import.meta.env.VITE_CHAT_SERVER_URL
  if (explicit) return explicit.replace(/\/+$/, '')
  console.error('[chat] VITE_CHAT_SERVER_URL is not set. Socket connections will fail in production.')
  return ''
}

const CHAT_SERVER_URL = resolveChatServerUrl()
const JOIN_ACK_TIMEOUT_MS = 30_000
const TEMPORARY_PRESENCE_RETRY_WINDOW_MS = 90_000
const TEMPORARY_PRESENCE_RETRY_INTERVAL_MS = 1000
const TOKEN_REFRESH_RETRY_INTERVAL_MS = 5000
const DELETE_CLEANUP_TIMEOUT_MS = 130_000
const DELIVERY_ACK_BATCH_WINDOW_MS = 100
const CHAT_TYPING_THROTTLE_MS = 2000

let sharedSession = null
let pendingDisconnectTimer = null

function makeChatError(code, message, extra = {}) {
  return Object.assign(new Error(message), { code, ...extra })
}

function connectImmediately(socket) {
  if (socket.io?._reconnecting) socket.io.disconnect()
  socket.connect()
}

function clearSessionTimers(session) {
  if (session.joinRetryTimer) clearTimeout(session.joinRetryTimer)
  if (session.presenceRetryTimer) clearTimeout(session.presenceRetryTimer)
  if (session.tokenRetryTimer) clearTimeout(session.tokenRetryTimer)
  if (session.deliveryAckTimer) clearTimeout(session.deliveryAckTimer)
  session.joinRetryTimer = null
  session.presenceRetryTimer = null
  session.tokenRetryTimer = null
  session.deliveryAckTimer = null
  session.presenceRetryStartedAt = null
  session.presenceRetryCount = 0
}

function stopTypingForSession(session) {
  if (!session) return
  if (session.typingActive && session.active && session.joined && session.socket.connected) {
    session.socket.emit('stop-typing', { roomId: session.roomCode })
  }
  session.typingActive = false
  session.lastTypingAt = 0
}

function reportError(session, error) {
  if (!session.active || session.lastReportedError === error.message) return
  session.lastReportedError = error.message
  try { session.callbacks.onError?.(error) } catch { /* Consumer errors do not affect the socket. */ }
}

function settleJoinFailure(session, payload) {
  session.joined = false
  session.callbacks.onState?.('error')
  const error = makeChatError(
    payload?.code || 'chat-error',
    payload?.message || 'The chat connection could not be established.',
    { retryAfterMs: payload?.retryAfterMs },
  )
  reportError(session, error)
}

function receiveForcedLeave(session, payload) {
  if (!session.active || session.permanentLeave) return
  if (!['removed', 'room-deleted', 'taken-over'].includes(payload?.reason)) return
  if (payload.reason === 'removed' && !session.joined && !payload.fromServer) return
  session.permanentLeave = true
  session.joined = false
  stopTypingForSession(session)
  try { session.callbacks.onTypingReset?.() } catch { /* Keep consumer callbacks isolated. */ }
  clearSessionTimers(session)
  session.callbacks.onState?.('error')
  try { session.callbacks.onForcedLeave?.(payload) } catch { /* Navigation is owned by the page. */ }
  session.socket.disconnect()
}

function attemptJoin(session) {
  if (
    !session.active ||
    !session.socket.connected ||
    session.permanentLeave ||
    session.joined ||
    session.joinInProgress
  ) return
  if (session.callbacks.isPresenceReady && !session.callbacks.isPresenceReady()) return
  if (session.joinRetryTimer) clearTimeout(session.joinRetryTimer)
  if (session.presenceRetryTimer) clearTimeout(session.presenceRetryTimer)
  session.joinRetryTimer = null
  session.presenceRetryTimer = null
  const attemptGeneration = session.generation
  const joinAttemptId = ++session.joinAttemptId
  session.joinInProgress = true
  session.callbacks.onState?.('connecting')
  session.socket.timeout(JOIN_ACK_TIMEOUT_MS).emit('chat:join', { roomCode: session.roomCode }, (timeoutError, response) => {
    if (joinAttemptId !== session.joinAttemptId || session.generation !== attemptGeneration) return
    session.joinInProgress = false
    if (!session.active || session.permanentLeave || !session.socket.connected) return
    const transport = session.socket?.io?.engine?.transport?.name || 'unknown'
    if (timeoutError) {
      session.joined = false
      session.callbacks.onState?.('connecting')
      console.warn('[chat] chat:join timeout, waking or reconnecting:', { transport })
      reportError(session, makeChatError('network/timeout', 'Connecting to chat server…'))
      if (!session.joinRetryTimer) {
        session.joinRetryTimer = setTimeout(() => {
          session.joinRetryTimer = null
          if (!session.active || session.permanentLeave || session.generation !== attemptGeneration) return
          attemptJoin(session)
        }, 1500)
      }
      return
    }
    if (!response?.ok) {
      const code = response?.code || 'chat-error'
      console.warn('[chat] chat:join rejected by server:', { code, transport, message: response?.message })
      const isNotMember = code === 'not_a_member' || code === 'not-in-room' || code === 'room-not-authorized'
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
              if (!session.active || session.permanentLeave || session.generation !== attemptGeneration) return
              attemptJoin(session)
            }, delay)
          }
          return
        }
        settleJoinFailure(session, response)
        return
      }
      if (code === 'room_not_found' || code === 'room-not-found') {
        receiveForcedLeave(session, { reason: 'room-deleted', message: response.message || 'This room could not be found.', fromServer: true })
        return
      }
      settleJoinFailure(session, response)
      return
    }

    clearSessionTimers(session)
    stopTypingForSession(session)
    try { session.callbacks.onTypingReset?.() } catch { /* Keep consumer callbacks isolated. */ }
    session.joined = true
    session.clientTempIdPrefix = response.clientTempIdPrefix || 'message'
    session.lastReportedError = null
    session.callbacks.onClientTempIdPrefix?.(session.clientTempIdPrefix)
    session.callbacks.onHistory?.(Array.isArray(response.history) ? response.history : [], {
      cursor: response.historyCursor || null,
      hasOlder: Boolean(response.hasOlder),
      cooldownRemainingMs: Number.isFinite(response.cooldownRemainingMs)
        ? Math.max(0, response.cooldownRemainingMs)
        : 0,
    })
    if (response.profiles && typeof response.profiles === 'object') {
      try { session.callbacks.onProfiles?.(response.profiles) } catch { /* Keep consumer callbacks isolated. */ }
    }
    session.callbacks.onSlowMode?.(response.slowModeIntervalSeconds || 2)
    const nextDeliveryStreamId = response.deliveryStreamId || null
    if (session.deliveryStreamId !== nextDeliveryStreamId) {
      session.pendingDeliveryAck = 0
      if (session.deliveryAckTimer) clearTimeout(session.deliveryAckTimer)
      session.deliveryAckTimer = null
    }
    session.deliveryStreamId = nextDeliveryStreamId
    session.lastDeliveryAck = 0
    session.callbacks.onState?.('joined')
  })
}

function addSocketListeners(session) {
  const { socket } = session
  session.handlers = {
    connect: () => {
      if (CHAT_DEBUG) console.info('[chat] connected to', CHAT_SERVER_URL || (typeof window !== 'undefined' ? window.location.origin : 'same-origin'))
      if (!session.active || session.permanentLeave) {
        socket.disconnect()
        return
      }
      session.joined = false
      session.joinInProgress = false
      session.joinAttemptId += 1
      session.lastReportedError = null
      stopTypingForSession(session)
      try { session.callbacks.onTypingReset?.() } catch { /* Keep consumer callbacks isolated. */ }
      attemptJoin(session)
    },
    connectError: (cause) => {
      const transport = session.socket?.io?.engine?.transport?.name || 'unknown'
      const code = cause?.data?.code || 'server_reconnecting'
      console.debug('[chat] connect_error reason:', cause?.data?.reason || cause?.message || 'unknown')
      console.warn('[chat] connect_error:', { code, message: cause?.message, transport })
      if (!session.active || session.permanentLeave) return
      if (session.authRefreshFailed) {
        session.authRefreshFailed = false
        session.callbacks.onState?.('reconnecting')
        if (!session.tokenRetryTimer) {
          session.tokenRetryTimer = setTimeout(() => {
            session.tokenRetryTimer = null
            if (session.active && !session.permanentLeave) socket.connect()
          }, TOKEN_REFRESH_RETRY_INTERVAL_MS)
        }
        return
      }
      if (code === 'token_expired' || code === 'token-expired') {
        session.forceTokenRefresh = true
        session.callbacks.onState?.('reconnecting')
        reportError(session, makeChatError('token_expired', cause?.data?.reason || cause.message))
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
        session.permanentLeave = true
        socket.disconnect()
        session.callbacks.onState?.('error')
        reportError(session, makeChatError('token_invalid', cause?.data?.reason || cause.message))
        return
      }
      session.callbacks.onState?.('connecting')
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        reportError(session, makeChatError('network/offline', 'No internet connection. Please check your network and try again.'))
      } else {
        reportError(session, makeChatError('network/timeout', 'The chat server is waking or reconnecting. Please wait.'))
      }
    },
    disconnect: (reason) => {
      console.debug('[chat] disconnect reason:', reason || 'unknown')
      if (CHAT_DEBUG) console.info('[chat] disconnected, reason:', reason)
      session.joined = false
      session.joinInProgress = false
      session.joinAttemptId += 1
      stopTypingForSession(session)
      try { session.callbacks.onTypingReset?.() } catch { /* Keep consumer callbacks isolated. */ }
      if (!session.active || session.permanentLeave) return
      session.callbacks.onState?.('reconnecting')
      if (reason === 'io server disconnect') {
        connectImmediately(socket)
      }
    },
    message: (message) => {
      if (!session.active) return
      const envelope = message?.message ? message : { message }
      if (!envelope.message) return
      try { session.callbacks.onMessage?.(envelope.message, envelope) } catch { /* Consumer errors do not affect delivery. */ }
      if (Number.isSafeInteger(Number(envelope.sequence)) && envelope.streamId) {
        session.deliveryStreamId = envelope.streamId
        session.pendingDeliveryAck = Math.max(session.pendingDeliveryAck || 0, Number(envelope.sequence))
        if (!session.deliveryAckTimer) {
          session.deliveryAckTimer = setTimeout(() => {
            session.deliveryAckTimer = null
            if (!session.active || !session.joined || !session.socket.connected) return
            const sequence = session.pendingDeliveryAck
            session.pendingDeliveryAck = 0
            if (!sequence || sequence <= (session.lastDeliveryAck || 0)) return
            session.socket.emit('chat:delivery-ack', { streamId: session.deliveryStreamId, sequence })
            session.lastDeliveryAck = sequence
          }, DELIVERY_ACK_BATCH_WINDOW_MS)
        }
      }
    },
    forcedLeave: (payload) => receiveForcedLeave(session, { ...payload, fromServer: true }),
    typing: (payload) => {
      if (!session.active || !session.joined || !payload?.uid) return
      try { session.callbacks.onTyping?.(payload) } catch { /* Consumer errors do not affect the socket. */ }
    },
    typingStopped: (payload) => {
      if (!session.active || !session.joined || !payload?.uid) return
      try { session.callbacks.onTypingStopped?.(payload.uid) } catch { /* Consumer errors do not affect the socket. */ }
    },
    messageEdited: ({ message }) => {
      if (!session.active || !message) return
      try { session.callbacks.onMessageEdited?.(message) } catch { /* Keep transport listeners isolated. */ }
    },
    messageDeleted: ({ messageId }) => {
      if (!session.active || !messageId) return
      try { session.callbacks.onMessageDeleted?.(messageId) } catch { /* Keep transport listeners isolated. */ }
    },
    delivered: ({ messageId, streamId }) => {
      if (!session.active || !messageId || (streamId && streamId !== session.deliveryStreamId)) return
      try { session.callbacks.onDelivered?.(messageId) } catch { /* Keep transport listeners isolated. */ }
    },
    slowMode: ({ intervalSeconds }) => {
      if (!session.active) return
      try { session.callbacks.onSlowMode?.(intervalSeconds) } catch { /* Keep transport listeners isolated. */ }
    },
    error: (payload) => {
      if (!session.active || !payload?.message) return
      reportError(session, makeChatError(payload.code || 'chat-error', payload.message))
    },
    reactionBatch: (payload) => {
      if (!session.active || !payload?.items) return
      try { session.callbacks.onReactionBatch?.(payload) } catch { /* Ignore listener errors */ }
    },
    reactionError: (payload) => {
      if (!session.active || !payload?.message) return
      try { session.callbacks.onReactionError?.(payload) } catch { /* Ignore listener errors */ }
    },
    profiles: (profiles) => {
      if (!session.active || !profiles) return
      try { session.callbacks.onProfiles?.(profiles) } catch { /* Ignore listener errors */ }
    },
    profileUpdated: (payload) => {
      if (!session.active || !payload?.uid) return
      try { session.callbacks.onProfileUpdated?.(payload) } catch { /* Ignore listener errors */ }
    },
  }
  socket.on('connect', session.handlers.connect)
  socket.on('connect_error', session.handlers.connectError)
  socket.on('disconnect', session.handlers.disconnect)
  socket.on('chat:message', session.handlers.message)
  socket.on('chat:forced-leave', session.handlers.forcedLeave)
  socket.on('user-typing', session.handlers.typing)
  socket.on('user-stopped-typing', session.handlers.typingStopped)
  socket.on('chat:message-edited', session.handlers.messageEdited)
  socket.on('chat:message-deleted', session.handlers.messageDeleted)
  socket.on('chat:delivered', session.handlers.delivered)
  socket.on('chat:slow-mode', session.handlers.slowMode)
  socket.on('chat:error', session.handlers.error)
  socket.on('reaction:batch', session.handlers.reactionBatch)
  socket.on('reaction:error', session.handlers.reactionError)
  socket.on('chat:profiles', session.handlers.profiles)
  socket.on('chat:profile-updated', session.handlers.profileUpdated)
  session.onVisibilityChange = () => {
    if (typeof document === 'undefined' || document.visibilityState === 'hidden') return
    if (!session.active || session.permanentLeave) return
    if (!socket.connected) connectImmediately(socket)
    else attemptJoin(session)
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', session.onVisibilityChange)
  }
}

function destroySession(session) {
  if (!session) return
  stopTypingForSession(session)
  try { session.callbacks.onTypingReset?.() } catch { /* Keep consumer callbacks isolated. */ }
  session.active = false
  session.joined = false
  session.joinInProgress = false
  session.joinAttemptId += 1
  clearSessionTimers(session)
  const { socket, handlers } = session
  if (handlers) {
    socket.off('connect', handlers.connect)
    socket.off('connect_error', handlers.connectError)
    socket.off('disconnect', handlers.disconnect)
    socket.off('chat:message', handlers.message)
    socket.off('chat:forced-leave', handlers.forcedLeave)
    socket.off('user-typing', handlers.typing)
    socket.off('user-stopped-typing', handlers.typingStopped)
    socket.off('chat:message-edited', handlers.messageEdited)
    socket.off('chat:message-deleted', handlers.messageDeleted)
    socket.off('chat:delivered', handlers.delivered)
    socket.off('chat:slow-mode', handlers.slowMode)
    socket.off('chat:error', handlers.error)
    socket.off('reaction:batch', handlers.reactionBatch)
    socket.off('reaction:error', handlers.reactionError)
    socket.off('chat:profiles', handlers.profiles)
    socket.off('chat:profile-updated', handlers.profileUpdated)
  }
  if (session.deliveryAckTimer) clearTimeout(session.deliveryAckTimer)
  if (session.onVisibilityChange && typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', session.onVisibilityChange)
  }
  socket.disconnect()
  if (sharedSession === session) sharedSession = null
}

export function connectRoomChat({ user, roomCode, sessionOwner, onState, onHistory, onClientTempIdPrefix, onMessage, onMessageEdited, onMessageDeleted, onDelivered, onSlowMode, onError, onForcedLeave, onReactionBatch, onReactionError, onTyping, onTypingStopped, onTypingReset, onProfiles, onProfileUpdated, isPresenceReady }) {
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
      permanentLeave: false,
      callbacks: {},
      joinRetryTimer: null,
      presenceRetryTimer: null,
      tokenRetryTimer: null,
      presenceRetryStartedAt: null,
      authRefreshFailed: false,
      forceTokenRefresh: false,
      clientTempIdPrefix: 'message',
      lastReportedError: null,
      socket: null,
      handlers: null,
      onVisibilityChange: null,
      leaseId: 0,
      lastTypingAt: 0,
      typingActive: false,
    }
    session.socket = io(CHAT_SERVER_URL || undefined, {
      autoConnect: false,
      transports: ['polling', 'websocket'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10_000,
      timeout: 65_000,
      auth(callback) {
        if (!session.active || session.permanentLeave) {
          callback({})
          return
        }
        Promise.resolve(session.user.getIdToken(session.forceTokenRefresh))
          .then((token) => {
            session.authRefreshFailed = false
            session.forceTokenRefresh = false
            callback(session.active ? { token } : {})
          })
          .catch((error) => {
            if (session.active) {
              session.authRefreshFailed = true
              const offline = typeof navigator !== 'undefined' && navigator.onLine === false
              reportError(session, makeChatError(
                offline ? 'network/offline' : 'network/timeout',
                offline
                  ? 'No internet connection. Please check your network and try again.'
                  : 'Could not refresh your sign-in token. Reconnecting…',
              ))
            }
            callback({})
          })
      },
    })
    sharedSession = session
    addSocketListeners(session)
  }

  session.user = user
  session.sessionOwner = sessionOwner
  session.callbacks = { onState, onHistory, onClientTempIdPrefix, onMessage, onMessageEdited, onMessageDeleted, onDelivered, onSlowMode, onError, onForcedLeave, onReactionBatch, onReactionError, onTyping, onTypingStopped, onTypingReset, onProfiles, onProfileUpdated, isPresenceReady }
  session.active = true
  session.permanentLeave = false
  session.leaseId += 1
  session.generation = (session.generation || 0) + 1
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
    clearSessionTimers(session)
    stopTypingForSession(session)
    try { session.callbacks.onTypingReset?.() } catch { /* Keep consumer callbacks isolated. */ }
    if (session.socket?.connected) {
      try { session.socket.emit('chat:leave') } catch {}
    }
    pendingDisconnectTimer = setTimeout(() => {
      pendingDisconnectTimer = null
      if (session.active || session.leaseId !== leaseId) return
      destroySession(session)
    }, 0)
  }
}

export function sendRoomChatTyping(roomId) {
  const session = sharedSession
  if (
    !session?.active || !session.joined || !session.socket.connected ||
    typeof roomId !== 'string' || roomId !== session.roomCode
  ) return false
  const now = Date.now()
  if (session.lastTypingAt && now - session.lastTypingAt < CHAT_TYPING_THROTTLE_MS) return false
  session.socket.emit('typing', { roomId })
  session.lastTypingAt = now
  session.typingActive = true
  return true
}

export function stopRoomChatTyping(roomId) {
  const session = sharedSession
  if (!session || typeof roomId !== 'string' || roomId !== session.roomCode) return false
  const wasTyping = session.typingActive
  stopTypingForSession(session)
  return wasTyping
}

export function createClientTempId(prefix = 'message') {
  const randomPart = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID().replaceAll('-', '')
    : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`
  return `${prefix}_${randomPart}`
}

export function sendRoomChatMessage(text, clientTempId, messageOptions = {}) {
  const session = sharedSession
  if (!session?.active || !session.joined || !session.socket.connected) {
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false
    return Promise.reject(makeChatError(
      offline ? 'network/offline' : 'server-reconnecting',
      offline ? 'No internet connection. Please check your network and try again.' : 'Chat is reconnecting. Please retry when it is connected.',
    ))
  }

  stopTypingForSession(session)
  return new Promise((resolve, reject) => {
    const payload = messageOptions.type === 'gif'
      ? { type: 'gif', gifUrl: messageOptions.gifUrl, text: '', clientTempId }
      : { text, clientTempId }
    session.socket.timeout(READ_WRITE_TIMEOUT_MS).emit('chat:send', payload, (timeoutError, response) => {
      if (timeoutError) {
        reject(makeChatError('network/timeout', 'The message could not be confirmed. Retry to check delivery.'))
        return
      }
      if (!response?.ok) {
        reject(makeChatError(response?.code || 'chat-error', response?.message || 'The message could not be sent.', {
          retryAfterMs: response?.retryAfterMs,
        }))
        return
      }
      resolve(response)
    })
  })
}

function requestJoinedRoomEvent(eventName, payload) {
  const session = sharedSession
  if (!session?.active || !session.joined || !session.socket.connected) {
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false
    return Promise.reject(makeChatError(
      offline ? 'network/offline' : 'server-reconnecting',
      offline ? 'No internet connection. Please check your network and try again.' : 'Chat is reconnecting. Please retry when it is connected.',
    ))
  }
  return new Promise((resolve, reject) => {
    session.socket.timeout(READ_WRITE_TIMEOUT_MS).emit(eventName, payload, (timeoutError, response) => {
      if (timeoutError) {
        reject(makeChatError('network/timeout', 'The chat action could not be confirmed. Retry the action.'))
      } else if (!response?.ok) {
        reject(makeChatError(response?.code || 'chat-error', response?.message || 'The chat action could not be completed.', {
          retryAfterMs: response?.retryAfterMs,
        }))
      } else resolve(response)
    })
  })
}

export function editRoomChatMessage(messageId, text, operationId) {
  return requestJoinedRoomEvent('chat:edit', { messageId, text, operationId })
}

export function deleteRoomChatMessage(messageId, operationId) {
  return requestJoinedRoomEvent('chat:delete', { messageId, operationId })
}

export function loadOlderRoomChat(cursor) {
  return requestJoinedRoomEvent('chat:history-older', { cursor })
}

export function requestRoomChatProfiles(uids) {
  if (!Array.isArray(uids) || !uids.length) return Promise.resolve({ ok: true, profiles: {} })
  return requestJoinedRoomEvent('chat:get-profiles', { uids })
}

export function setRoomChatSlowMode(intervalSeconds) {
  return requestJoinedRoomEvent('chat:slow-mode', { intervalSeconds })
}

export function removeRoomMember(roomCode, targetUid) {
  return requestJoinedRoomEvent('room:remove-member', { roomCode, targetUid })
}

export function closeRoomForEveryone(roomCode) {
  return requestJoinedRoomEvent('chat:close-room', { roomCode })
}

export function getChatSocketConnectionStatus() {
  const session = sharedSession
  const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false
  const isConnected = Boolean(session?.active && session?.socket?.connected)
  const isJoined = Boolean(session?.joined)
  return { isOnline, isConnected, isJoined }
}

export function sendRoomReaction(type) {
  const session = sharedSession
  const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false
  if (!isOnline) {
    const error = makeChatError('network/offline', 'No internet connection. Reactions could not be sent.')
    return { ok: false, error }
  }
  if (!session?.active || !session.socket?.connected || !session.joined) {
    const error = makeChatError('server-disconnected', 'Connection to the room was lost. Reactions will work again once reconnected.')
    return { ok: false, error }
  }
  try {
    session.socket.emit('reaction:send', { type })
    return { ok: true }
  } catch (err) {
    const error = makeChatError('reaction-send-failed', 'The reaction could not be sent. Please try again.')
    return { ok: false, error }
  }
}

export function requestRoomChatDeletion(roomCode, user, operationId = createClientTempId('delete')) {
  if (!roomCode || !user?.getIdToken) {
    return Promise.reject(makeChatError('invalid-request', 'Room cleanup could not be started. Sign in and try again.'))
  }
  const current = sharedSession
  if (current?.active && current.joined && current.uid === user.uid && current.roomCode === roomCode && current.socket.connected) {
    return new Promise((resolve, reject) => {
      current.permanentLeave = true
      current.socket.timeout(DELETE_CLEANUP_TIMEOUT_MS).emit('chat:delete-room', { roomCode, operationId }, (timeoutError, response) => {
        current.joined = false
        const canRecover = !timeoutError && !response?.ok
        if (canRecover) current.permanentLeave = false
        current.callbacks.onState?.(canRecover ? 'reconnecting' : 'disconnected')
        current.socket.disconnect()
        if (timeoutError) reject(makeChatError('network/timeout', 'Chat cleanup timed out. The room was not deleted; retry when the server reconnects.'))
        else if (!response?.ok) {
          setTimeout(() => {
            if (current.active && !current.permanentLeave) current.socket.connect()
          }, 0)
          reject(makeChatError(response?.code || 'room-cleanup-failed', response?.message || 'Chat cleanup failed. The room was not deleted.'))
        }
        else resolve(response)
      })
    })
  }

  return new Promise((resolve, reject) => {
    let settled = false
    let lastError = null
    const socket = io(CHAT_SERVER_URL || undefined, {
      autoConnect: false,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10_000,
      timeout: 65_000,
      auth(callback) {
        Promise.resolve(user.getIdToken()).then((token) => callback({ token })).catch((error) => {
          lastError = error
          callback({})
        })
      },
    })
    const timer = setTimeout(() => finish(lastError || makeChatError(
      'network/timeout',
      'Chat cleanup timed out. The room was not deleted; retry when the server reconnects.',
    )), DELETE_CLEANUP_TIMEOUT_MS)
    const finish = (error, response) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      socket.removeAllListeners()
      socket.disconnect()
      if (error) reject(error)
      else if (!response?.ok) reject(makeChatError(response?.code || 'room-cleanup-failed', response?.message || 'Chat cleanup failed. The room was not deleted.'))
      else resolve(response)
    }
    socket.on('connect', () => {
      socket.timeout(DELETE_CLEANUP_TIMEOUT_MS).emit('chat:delete-room', { roomCode, operationId }, (timeoutError, response) => {
        if (timeoutError) {
          lastError = makeChatError('network/timeout', 'Chat cleanup is still reconnecting. Retry without closing this dialog.')
          return
        }
        finish(null, response)
      })
    })
    socket.on('connect_error', (error) => {
      lastError = makeChatError(error?.data?.code || 'server-reconnecting', error?.data?.reason || error?.message || 'Chat server is waking or reconnecting.')
    })
    socket.connect()
  })
}

function disposeForHotReload() {
  if (pendingDisconnectTimer) clearTimeout(pendingDisconnectTimer)
  pendingDisconnectTimer = null
  destroySession(sharedSession)
}

if (import.meta.hot) import.meta.hot.dispose(disposeForHotReload)
