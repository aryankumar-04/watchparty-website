import { randomBytes } from 'node:crypto'
import { FieldPath } from 'firebase-admin/firestore'

const MESSAGE_LIMIT = 400
const BATCH_MESSAGE_LIMIT = 50
const BATCH_ESTIMATED_BYTE_LIMIT = 400 * 1024
const BATCH_SAVE_INTERVAL_MS = 5000
const PRESENCE_GRACE_PERIOD_MS = 10_000
const ROOM_MEMORY_CLEANUP_DELAY_MS = 30_000
const DEFAULT_SLOW_MODE_INTERVAL_MS = 2000
const SAVE_RETRY_BASE_MS = 1000
const SAVE_RETRY_MAX_MS = 30_000
const SERVER_MESSAGE_TIMEOUT_MS = 30_000
const MESSAGE_OWNER_ACTION_WINDOW_MS = 15 * 60_000
const ACTION_RATE_WINDOW_MS = 60_000
const EDITS_PER_USER_PER_MINUTE = 3
const OWN_DELETES_PER_USER_PER_MINUTE = 3
const MODERATION_DELETES_PER_USER_PER_MINUTE = 10
const MUTATIONS_PER_ROOM_PER_MINUTE = 30
const SAVED_BATCH_MUTATION_LIMIT_PER_UTC_DAY = 1000
const SAVED_BATCH_MUTATION_COALESCE_MS = 250
const MAX_PENDING_DELIVERY_RECEIPTS = 1000
const DELETE_BATCH_CHUNK_SIZE = 400
const DELETE_OPERATION_CACHE_MS = 5 * 60_000
const MAX_DELETE_OPERATION_CACHE_SIZE = 1000
const SLOW_MODE_FIELD = 'chatSlowModeIntervalMs'
const SLOW_MODE_INTERVALS_MS = Object.freeze([2000, 3334, 5000])
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f]/g
const DEFAULT_AVATAR = '/assets/design/dprofile.svg'

function createError(code, message, extra = {}) {
  return Object.assign(new Error(message), { code, ...extra })
}

function randomBatchId() {
  return `${Date.now().toString(36)}-${randomBytes(8).toString('hex')}`
}

function tempKey(uid, clientTempId) {
  return `${uid}\u0000${clientTempId}`
}

function messageBytes(message) {
  return Buffer.byteLength(JSON.stringify(message), 'utf8')
}

function cleanText(value) {
  if (typeof value !== 'string') {
    throw createError('invalid-message', 'Enter a text message to send.')
  }
  const text = value.replace(CONTROL_CHARACTERS, '').trim()
  if (!text) throw createError('empty-message', 'A message cannot be empty.')
  if (Array.from(text).length > MESSAGE_LIMIT) {
    throw createError('message-too-long', `Messages can contain up to ${MESSAGE_LIMIT} characters.`)
  }
  return text
}

function parseMessageId(messageId) {
  if (typeof messageId !== 'string') return null
  const separator = messageId.lastIndexOf(':')
  if (separator <= 0) return null
  const batchId = messageId.slice(0, separator)
  const ordinal = Number(messageId.slice(separator + 1))
  if (!/^[a-z0-9-]{8,80}$/i.test(batchId) || !Number.isSafeInteger(ordinal) || ordinal < 1) return null
  return { batchId, ordinal }
}

function normalizeUsername(value) {
  return String(value || '').trim().replace(/^@/, '').toLocaleLowerCase()
}

function wouldExceedWindow(timestamps, now, limit) {
  while (timestamps.length && now - timestamps[0] >= ACTION_RATE_WINDOW_MS) timestamps.shift()
  return timestamps.length >= limit
}

function recordWindowHit(timestamps, now) {
  timestamps.push(now)
}

function messagesPerSecondForInterval(intervalMs) {
  return Number((1000 / intervalMs).toFixed(intervalMs === 3334 ? 1 : 1))
}

function errorPayload(error) {
  return {
    ok: false,
    code: error?.code || 'chat-error',
    message: error?.message || 'The chat request could not be completed.',
    ...(Number.isFinite(error?.retryAfterMs) ? { retryAfterMs: error.retryAfterMs } : {}),
  }
}

function createRoom(code, firestore, realtimeDatabase, io, log) {
  return {
    code,
    firestore,
    realtimeDatabase,
    io,
    log,
    messages: [],
    lastServerTimeMs: 0,
    userSockets: new Map(),
    profileCache: new Map(),
    profilePromises: new Map(),
    clientMessageCache: new Map(),
    deletedClientTempIds: new Set(),
    clientTempIdPrefix: randomBytes(8).toString('hex'),
    lastSentAtByUser: new Map(),
    slowModeIntervalMs: DEFAULT_SLOW_MODE_INTERVAL_MS,
    nextMessageSequence: 0,
    deliveryStreamId: randomBytes(8).toString('hex'),
    highestAckByUser: new Map(),
    deliveryReceipts: new Map(),
    deliveredMessageIdsByUser: new Map(),
    mutationTimesByUser: new Map(),
    ownDeleteTimesByUser: new Map(),
    moderationDeleteTimesByUser: new Map(),
    roomMutationTimes: [],
    pendingSavedMutations: new Map(),
    mutationOperations: new Map(),
    messageMutationLocks: new Map(),
    isDeleting: false,
    deleteOperationId: null,
    deletionWaiters: [],
    isDraining: false,
    presenceSnapshot: null,
    presenceUnsubscribe: null,
    presenceDisconnectTimers: new Map(),
    historyPromise: null,
    historyOlderCursor: null,
    hasOlderHistory: false,
    buffer: null,
    queuedBatches: [],
    flushTimer: null,
    retryTimer: null,
    retryAttempt: 0,
    saveErrorNotified: false,
    flushPromise: null,
    cleanupTimer: null,
  }
}

function startBuffer(room) {
  if (room.buffer) return room.buffer
  room.buffer = { id: randomBatchId(), messages: [], clientTempIds: [], estimatedBytes: 0, nextOrdinal: 1 }
  return room.buffer
}

function makeSavedBatch(buffer) {
  const messages = buffer.messages
  if (!messages.length) return null
  return {
    id: buffer.id,
    data: {
      messages,
      clientTempIds: [...new Set([...(buffer.clientTempIds || []), ...messages.map((message) => message.clientTempId)])],
      firstMessageId: messages[0].id,
      lastMessageId: messages[messages.length - 1].id,
      firstServerTimeMs: messages[0].serverTimeMs,
      lastServerTimeMs: messages[messages.length - 1].serverTimeMs,
    },
  }
}

function sealBuffer(room) {
  if (!room.buffer?.messages.length) {
    room.buffer = null
    return false
  }
  const savedBatch = makeSavedBatch(room.buffer)
  room.queuedBatches.push(savedBatch)
  room.buffer = null
  if (room.flushTimer) clearTimeout(room.flushTimer)
  room.flushTimer = null
  return true
}

function scheduleBufferFlush(room) {
  if (room.flushTimer || !room.buffer?.messages.length) return
  room.flushTimer = setTimeout(() => {
    room.flushTimer = null
    if (room.isDeleting) return
    sealBuffer(room)
    void flushQueuedBatches(room)
  }, BATCH_SAVE_INTERVAL_MS)
}

async function flushQueuedBatches(room) {
  if (room.isDeleting) return
  if (room.flushPromise) return room.flushPromise
  room.flushPromise = (async () => {
    while (room.queuedBatches.length > 0 && !room.isDeleting) {
      const batch = room.queuedBatches[0]
      try {
        await room.firestore
          .collection('roomCodes')
          .doc(room.code)
          .collection('chatBatches')
          .doc(batch.id)
          .set(batch.data)
        room.queuedBatches.shift()
        room.retryAttempt = 0
        room.saveErrorNotified = false
        room.log(`Saved chat batch ${batch.id} for room ${room.code}.`)
      } catch (error) {
        room.retryAttempt += 1
        const delay = Math.min(
          SAVE_RETRY_MAX_MS,
          SAVE_RETRY_BASE_MS * (2 ** Math.min(room.retryAttempt - 1, 8)),
        )
        room.log(`Could not save chat batch ${batch.id}; it remains queued.`, error)
        if (!room.saveErrorNotified) {
          room.saveErrorNotified = true
          room.io.to(room.code).emit('chat:error', {
            code: 'history-save-failed',
            message: 'Chat history could not be saved yet. It will retry automatically.',
          })
        }
        if (!room.retryTimer) {
          room.retryTimer = setTimeout(() => {
            room.retryTimer = null
            void flushQueuedBatches(room)
          }, delay)
          if (room.isDraining) room.retryTimer.ref?.()
        }
        break
      }
    }
  })().finally(() => {
    room.flushPromise = null
  })
  return room.flushPromise
}

async function flushRoom(room) {
  sealBuffer(room)
  await flushQueuedBatches(room)
}

async function findSavedDuplicate(room, uid, clientTempId) {
  if (room.deletedClientTempIds.has(tempKey(uid, clientTempId))) {
    throw createError('message-deleted', 'This message was deleted and cannot be retried.')
  }
  const cached = room.clientMessageCache.get(tempKey(uid, clientTempId))
  if (cached) return cached

  for (const pending of room.pendingSavedMutations.values()) {
    await pending.loadPromise
    const match = pending.data.messages.find((message) =>
      message.senderUid === uid && message.clientTempId === clientTempId,
    )
    if (match) return match
    if ((pending.data.clientTempIds || []).includes(clientTempId)) {
      throw createError('message-deleted', 'This message was deleted and cannot be retried.')
    }
  }

  const snapshot = await room.firestore
    .collection('roomCodes')
    .doc(room.code)
    .collection('chatBatches')
    .where('clientTempIds', 'array-contains', clientTempId)
    .get()

  for (const batchDoc of snapshot.docs) {
    const savedMessages = batchDoc.get('messages') || []
    const match = savedMessages.find((message) =>
      message.senderUid === uid && message.clientTempId === clientTempId,
    )
    if (match) {
      room.clientMessageCache.set(tempKey(uid, clientTempId), match)
      return match
    }
    if (!match && (batchDoc.get('clientTempIds') || []).includes(clientTempId)) {
      throw createError('message-deleted', 'This message was deleted and cannot be retried.')
    }
  }
  return null
}

async function loadHistory(room) {
  if (room.messages.length > 0) {
    return room.messages.slice(-50)
  }
  if (!room.historyPromise) {
    room.historyPromise = (async () => {
      const batches = room.firestore.collection('roomCodes').doc(room.code).collection('chatBatches')
      const loadedMessages = []
      let cursor = null
      while (loadedMessages.length < 50) {
        let query = batches.orderBy('lastServerTimeMs', 'desc').limit(1)
        if (cursor) query = query.startAfter(cursor)
        const snapshot = await query.get()
        if (snapshot.empty) break
        const batchDoc = snapshot.docs[0]
        cursor = batchDoc
        loadedMessages.push(...(batchDoc.get('messages') || []))
      }
      for (const pending of room.pendingSavedMutations.values()) {
        await pending.loadPromise
        const batchMessages = pending.data.messages || []
        for (let index = loadedMessages.length - 1; index >= 0; index -= 1) {
          const parsed = parseMessageId(loadedMessages[index].id)
          if (parsed?.batchId !== pending.batchId) continue
          loadedMessages.splice(index, 1)
        }
        loadedMessages.push(...batchMessages)
      }
      const uniqueMessages = Array.from(
        new Map([...loadedMessages, ...room.messages].map((message) => [message.id, message])).values(),
      )
      uniqueMessages.sort((left, right) =>
        left.serverTimeMs - right.serverTimeMs || left.id.localeCompare(right.id),
      )
      room.messages = uniqueMessages.slice(-50)
      room.historyOlderCursor = parseMessageId(room.messages[0]?.id)
      room.hasOlderHistory = Boolean(room.historyOlderCursor && loadedMessages.length >= 50)
      room.lastServerTimeMs = room.messages.reduce((latest, message) =>
        Math.max(latest, Number(message.serverTimeMs) || 0), 0,
      )
      for (const message of room.messages) {
        room.clientMessageCache.set(tempKey(message.senderUid, message.clientTempId), message)
      }
      return room.messages
    })().finally(() => {
      room.historyPromise = null
    })
  }
  await room.historyPromise
  return room.messages.slice(-50)
}

function localBatchData(room, batchId) {
  if (room.buffer?.id === batchId) {
    return {
      id: batchId,
      data: {
        messages: room.buffer.messages,
        clientTempIds: [...new Set([...(room.buffer.clientTempIds || []), ...room.buffer.messages.map((message) => message.clientTempId)])],
        firstMessageId: room.buffer.messages[0]?.id || '',
        lastMessageId: room.buffer.messages.at(-1)?.id || '',
        firstServerTimeMs: room.buffer.messages[0]?.serverTimeMs || 0,
        lastServerTimeMs: room.buffer.messages.at(-1)?.serverTimeMs || 0,
      },
      source: 'buffer',
    }
  }
  const queued = room.queuedBatches.find((batch) => batch.id === batchId)
  if (queued) return { ...queued, source: 'queued' }
  const pending = room.pendingSavedMutations.get(batchId)
  if (pending) return { id: batchId, data: pending.data, source: 'saved-pending', pending }
  return null
}

function refreshBatchRanges(batch) {
  const messages = batch.data.messages || []
  batch.data.clientTempIds = Array.from(new Set([
    ...(batch.data.clientTempIds || []),
    ...messages.map((message) => message.clientTempId).filter(Boolean),
  ]))
  if (messages.length) {
    batch.data.firstMessageId = messages[0].id
    batch.data.lastMessageId = messages.at(-1).id
    batch.data.firstServerTimeMs = Number(messages[0].serverTimeMs) || 0
    batch.data.lastServerTimeMs = Number(messages.at(-1).serverTimeMs) || 0
  }
}

function findLocalMessage(room, batchId, messageId) {
  const localBatch = localBatchData(room, batchId)
  if (!localBatch) return null
  const message = localBatch.data.messages.find((item) => item.id === messageId)
  return message ? { ...localBatch, message } : null
}

async function getRoomProfile(room, uid) {
  const cached = room.profileCache.get(uid)
  if (cached) return cached
  if (!room.profilePromises.has(uid)) {
    const request = (async () => {
      const snapshot = await room.firestore.collection('usernames').where('uid', '==', uid).limit(1).get()
      if (snapshot.empty) {
        throw createError('profile-unavailable', 'Your chat profile could not be loaded. Please try again.')
      }
      const data = snapshot.docs[0].data()
      const username = String(data.username || data.usernameLower || '').trim()
      const name = String(data.publicName || data.displayName || username.split('#')[0] || '').trim()
      if (!username || !name) {
        throw createError('profile-unavailable', 'Your chat profile is incomplete. Update your account and try again.')
      }
      const profile = {
        name: name.slice(0, 100),
        username: username.slice(0, 64),
        avatar: typeof data.photoURL === 'string' && data.photoURL.trim()
          ? data.photoURL.slice(0, 2048)
          : DEFAULT_AVATAR,
      }
      room.profileCache.set(uid, profile)
      return profile
    })().finally(() => room.profilePromises.delete(uid))
    room.profilePromises.set(uid, request)
  }
  return room.profilePromises.get(uid)
}

async function verifyRoomAccess(firestore, uid, code) {
  const roomRef = firestore.collection('roomCodes').doc(code)
  const roomSnapshot = await roomRef.get()
  if (!roomSnapshot.exists) throw createError('room-not-found', 'This room could not be found.')
  const roomData = roomSnapshot.data() || {}
  const ownerUid = roomData.uid || roomData.ownerUid
  const roomId = roomData.roomId || roomData.id
  const ownerRoomSnapshot = ownerUid && roomId
    ? await firestore.collection('users').doc(ownerUid).collection('rooms').doc(roomId).get()
    : null
  const ownerRoomData = ownerRoomSnapshot?.exists ? ownerRoomSnapshot.data() || {} : {}
  const maxMembers = Number(ownerRoomData.maxMembers || roomData.maxMembers) || 10
  const memberCount = Number(ownerRoomData.memberCount || roomData.memberCount) || 1
  if (memberCount > maxMembers) throw createError('room-full', 'This room has reached its member limit.')

  if (ownerUid === uid && roomId) {
    if (ownerRoomSnapshot?.exists && (!ownerRoomData.roomCode || ownerRoomData.roomCode === code)) {
      return { roomData, roomRef }
    }
    throw createError('room-not-authorized', 'Your account no longer has access to this room.')
  }

  const joinedSnapshot = await firestore.collection('users').doc(uid).collection('joinedRooms').doc(code).get()
  if (!joinedSnapshot.exists) {
    if (roomData.visibility === 'private') {
      throw createError('room-private', 'This room is private and your account has not joined it.')
    }
    throw createError('room-not-authorized', 'This room is not in your account. Add it before joining.')
  }
  return { roomData, roomRef }
}

async function classifyPresenceRemoval(room) {
  try {
    const roomSnapshot = await room.firestore.collection('roomCodes').doc(room.code).get()
    return roomSnapshot.exists ? 'removed' : 'room-deleted'
  } catch {
    return 'removed'
  }
}

function forcedLeaveMessage(reason) {
  if (reason === 'taken-over') return 'This room was opened in another tab.'
  if (reason === 'room-deleted') return 'This room was deleted.'
  return 'You were removed from this room.'
}

function disconnectUser(room, uid, reason) {
  const socket = room.userSockets.get(uid)
  if (!socket) return
  socket.emit('chat:forced-leave', { reason, message: forcedLeaveMessage(reason) })
  room.userSockets.delete(uid)
  socket.data.chatRoomCode = null
  socket.data.chatForcedLeave = true
  room.profileCache.delete(uid)
  room.profilePromises.delete(uid)
  setTimeout(() => socket.disconnect(true), 50).unref?.()
  if (room.userSockets.size === 0) handleLastMemberLeft(room)
}

function handlePresenceUpdate(room, value) {
  room.presenceSnapshot = value || {}
  for (const uid of room.userSockets.keys()) {
    const existingTimer = room.presenceDisconnectTimers.get(uid)
    if (Object.prototype.hasOwnProperty.call(room.presenceSnapshot, uid)) {
      if (existingTimer) clearTimeout(existingTimer)
      room.presenceDisconnectTimers.delete(uid)
      continue
    }
    if (existingTimer) continue
    const timer = setTimeout(async () => {
      room.presenceDisconnectTimers.delete(uid)
      if (Object.prototype.hasOwnProperty.call(room.presenceSnapshot || {}, uid)) return
      const current = room.userSockets.get(uid)
      if (!current) return
      const reason = await classifyPresenceRemoval(room)
      if (Object.prototype.hasOwnProperty.call(room.presenceSnapshot || {}, uid)) return
      disconnectUser(room, uid, reason)
    }, PRESENCE_GRACE_PERIOD_MS)
    timer.unref?.()
    room.presenceDisconnectTimers.set(uid, timer)
  }
}

function attachPresenceListener(room) {
  if (room.presenceUnsubscribe) return
  const reference = room.realtimeDatabase.ref(`roomMembers/${room.code}`)
  const onValue = (snapshot) => handlePresenceUpdate(room, snapshot.val())
  const onError = (error) => room.log(`RTDB member watcher failed for room ${room.code}.`, error)
  reference.on('value', onValue, onError)
  room.presenceUnsubscribe = () => reference.off('value', onValue)
}

function scheduleRoomCleanup(room, rooms, log) {
  if (room.cleanupTimer) clearTimeout(room.cleanupTimer)
  room.cleanupTimer = setTimeout(async () => {
    room.cleanupTimer = null
    if (room.userSockets.size > 0) return
    await flushRoom(room)
    if (room.userSockets.size > 0) return
    if (room.buffer?.messages.length || room.queuedBatches.length > 0 || room.flushPromise || room.pendingSavedMutations.size > 0) {
      scheduleRoomCleanup(room, rooms, log)
      return
    }
    if (room.retryTimer) clearTimeout(room.retryTimer)
    if (room.flushTimer) clearTimeout(room.flushTimer)
    for (const timer of room.presenceDisconnectTimers.values()) clearTimeout(timer)
    room.presenceDisconnectTimers.clear()
    room.presenceUnsubscribe?.()
    room.presenceUnsubscribe = null
    rooms.delete(room.code)
    log(`Cleared inactive chat room ${room.code}.`)
  }, ROOM_MEMORY_CLEANUP_DELAY_MS)
  room.cleanupTimer.unref?.()
}

function handleLastMemberLeft(room) {
  if (room.userSockets.size > 0 || room.isDeleting) return
  if (room.cleanupTimer) clearTimeout(room.cleanupTimer)
  room.cleanupTimer = null
  void flushRoom(room)
  scheduleRoomCleanup(room, room.io.chatRooms, room.log)
}

function removeSocketFromRoom(socket, { suppressLastLeave = false } = {}) {
  const code = socket.data.chatRoomCode
  if (!code) return
  const room = socket.data.chatRoomState
  socket.data.chatRoomCode = null
  socket.leave(code)
  if (!room) return
  const uid = socket.data.uid
  if (room.userSockets.get(uid)?.id === socket.id) {
    room.userSockets.delete(uid)
    room.profileCache.delete(uid)
    room.profilePromises.delete(uid)
  }
  if (!suppressLastLeave && room.userSockets.size === 0) handleLastMemberLeft(room)
}

function normalizeRoomCode(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(value)) {
    throw createError('invalid-room-code', 'The room code is invalid.')
  }
  return value
}

export function createChatServer({ io, firestore, realtimeDatabase, log = console.error }) {
  const rooms = new Map()
  const completedDeleteOperations = new Map()
  let savedBatchMutationWriteDay = new Date().toISOString().slice(0, 10)
  let savedBatchMutationWritesToday = 0
  io.chatRooms = rooms

  const ensureRoom = (code) => {
    let room = rooms.get(code)
    if (!room) {
      room = createRoom(code, firestore, realtimeDatabase, io, log)
      rooms.set(code, room)
    }
    if (room.cleanupTimer) clearTimeout(room.cleanupTimer)
    room.cleanupTimer = null
    attachPresenceListener(room)
    return room
  }

  const verifyJoinedSocket = async (socket) => {
    const room = socket.data.chatRoomState
    const code = socket.data.chatRoomCode
    const uid = socket.data.uid
    if (!code || !room || room.userSockets.get(uid)?.id !== socket.id) {
      throw createError('not-joined', 'Join this room before using chat.')
    }
    if (room.isDeleting) throw createError('room-deleting', 'This room is being deleted.')
    const member = await realtimeDatabase.ref(`roomMembers/${code}/${uid}`).get()
    if (!member.exists()) throw createError('not-in-room', 'Your room presence is no longer active.')
    return { room, code, uid }
  }

  const getRoomDataForAction = async (code) => {
    const reference = firestore.collection('roomCodes').doc(code)
    const snapshot = await reference.get()
    if (!snapshot.exists) throw createError('room-not-found', 'This room could not be found.')
    return { reference, data: snapshot.data() || {} }
  }

  const roleForUser = async (room, uid, roomData) => {
    const ownerUid = roomData.uid || roomData.ownerUid
    if (ownerUid === uid) return { isOwner: true, isModerator: true }
    const profile = await getRoomProfile(room, uid)
    const username = normalizeUsername(profile.username)
    const controllers = Array.isArray(roomData.controllers) ? roomData.controllers : []
    const isModerator = controllers.some((item) => normalizeUsername(item) === username)
    return { isOwner: false, isModerator }
  }

  const scheduleSavedMutationFlush = (room, pending, delay = SAVED_BATCH_MUTATION_COALESCE_MS) => {
    if (pending.timer) clearTimeout(pending.timer)
    pending.timer = setTimeout(() => {
      pending.timer = null
      void flushSavedBatchMutation(room, pending)
    }, delay)
    if (room.isDraining) pending.timer.ref?.()
  }

  const queueSavedBatchMutation = async (room, batchId, change, initialData = null) => {
    let pending = room.pendingSavedMutations.get(batchId)
    if (!pending) {
      pending = {
        batchId,
        data: null,
        loadPromise: null,
        timer: null,
        retryAttempt: 0,
        writing: false,
        dirtyDuringWrite: false,
        waiters: [],
      }
      room.pendingSavedMutations.set(batchId, pending)
      pending.loadPromise = (initialData
        ? Promise.resolve().then(() => { pending.data = initialData })
        : (async () => {
          const snapshot = await firestore.collection('roomCodes').doc(room.code)
            .collection('chatBatches').doc(batchId).get()
          if (!snapshot.exists) throw createError('message-not-found', 'This message could not be found.')
          pending.data = { ...snapshot.data(), messages: [...(snapshot.get('messages') || [])] }
        })()).catch((error) => {
        if (room.pendingSavedMutations.get(batchId) === pending) room.pendingSavedMutations.delete(batchId)
        throw error
      })
    }
    await pending.loadPromise
    const messageIndex = pending.data.messages.findIndex((message) => message.id === change.messageId)
    if (messageIndex < 0) throw createError('message-not-found', 'This message could not be found.')
    const current = pending.data.messages[messageIndex]
    if (pending.writing) pending.dirtyDuringWrite = true
    const next = change.apply(current)
    if (change.type === 'delete') pending.data.messages.splice(messageIndex, 1)
    else pending.data.messages[messageIndex] = next
    refreshBatchRanges(pending)
    const saved = new Promise((resolve) => pending.waiters.push(resolve))
    scheduleSavedMutationFlush(room, pending)
    return saved
  }

  async function flushSavedBatchMutation(room, pending) {
    if (pending.writing || room.pendingSavedMutations.get(pending.batchId) !== pending) return
    pending.writing = true
    pending.dirtyDuringWrite = false
    const dataToWrite = {
      ...pending.data,
      messages: (pending.data.messages || []).map((message) => ({ ...message })),
      clientTempIds: [...(pending.data.clientTempIds || [])],
    }
    const day = new Date().toISOString().slice(0, 10)
    if (day !== savedBatchMutationWriteDay) {
      savedBatchMutationWriteDay = day
      savedBatchMutationWritesToday = 0
    }
    if (savedBatchMutationWritesToday >= SAVED_BATCH_MUTATION_LIMIT_PER_UTC_DAY) {
      pending.writing = false
      const untilUtcTomorrow = Date.now() - Date.now() % 86_400_000 + 86_400_000 - Date.now() + 1000
      scheduleSavedMutationFlush(room, pending, Math.max(1000, untilUtcTomorrow))
      return
    }
    savedBatchMutationWritesToday += 1
    try {
      await firestore.collection('roomCodes').doc(room.code).collection('chatBatches')
        .doc(pending.batchId).set(dataToWrite)
      const changedDuringWrite = pending.dirtyDuringWrite
      if (!changedDuringWrite && room.pendingSavedMutations.get(pending.batchId) === pending) {
        room.pendingSavedMutations.delete(pending.batchId)
      }
      pending.retryAttempt = 0
      room.saveErrorNotified = false
      room.log(`Saved chat mutation for batch ${pending.batchId} in room ${room.code}.`)
      if (changedDuringWrite) {
        pending.writing = false
        scheduleSavedMutationFlush(room, pending)
        return
      }
      for (const resolve of pending.waiters.splice(0)) resolve({ ok: true })
    } catch (error) {
      pending.retryAttempt += 1
      const delay = Math.min(SAVE_RETRY_MAX_MS, SAVE_RETRY_BASE_MS * (2 ** Math.min(pending.retryAttempt - 1, 8)))
      room.log(`Could not save chat mutation for batch ${pending.batchId}; it remains queued.`, error)
      if (!room.saveErrorNotified) {
        room.saveErrorNotified = true
        room.io.to(room.code).emit('chat:error', {
          code: 'history-save-failed',
          message: 'Chat history could not be saved yet. It will retry automatically.',
        })
      }
      pending.writing = false
      scheduleSavedMutationFlush(room, pending, delay)
      return
    }
    pending.writing = false
  }

  const flushSavedMutations = async (room) => {
    const pending = Array.from(room.pendingSavedMutations.values())
    for (const item of pending) {
      if (item.timer) clearTimeout(item.timer)
      item.timer = null
      await item.loadPromise
      await new Promise((resolve) => {
        item.waiters.push(resolve)
        void flushSavedBatchMutation(room, item)
      })
    }
  }

  const runMutationOperation = (room, uid, operationId, action) => {
    if (typeof operationId !== 'string' || !/^[A-Za-z0-9_-]{8,128}$/.test(operationId)) {
      return Promise.reject(createError('invalid-operation-id', 'Retry this action.'))
    }
    const key = tempKey(uid, operationId)
    const existing = room.mutationOperations.get(key)
    if (existing && existing.expiresAt > Date.now()) return existing.promise
    const record = { expiresAt: Date.now() + DELETE_OPERATION_CACHE_MS, promise: null }
    record.promise = Promise.resolve().then(action).then((result) => {
      record.expiresAt = Date.now() + DELETE_OPERATION_CACHE_MS
      return result
    }).catch((error) => {
      if (room.mutationOperations.get(key) === record) room.mutationOperations.delete(key)
      throw error
    })
    room.mutationOperations.set(key, record)
    while (room.mutationOperations.size > MAX_DELETE_OPERATION_CACHE_SIZE) {
      room.mutationOperations.delete(room.mutationOperations.keys().next().value)
    }
    return record.promise
  }

  const withMessageMutationLock = (room, messageId, action) => {
    const previous = room.messageMutationLocks.get(messageId) || Promise.resolve()
    const current = previous.catch(() => {}).then(action)
    const tracked = current.finally(() => {
      if (room.messageMutationLocks.get(messageId) === tracked) room.messageMutationLocks.delete(messageId)
    })
    room.messageMutationLocks.set(messageId, tracked)
    return tracked
  }

  const loadOlderBatch = async (room, cursor) => {
    if (!cursor || typeof cursor.batchId !== 'string' ||
      !parseMessageId(`${cursor.batchId}:${cursor.ordinal}`)) {
      throw createError('invalid-history-cursor', 'Older chat history could not be loaded.')
    }
    const batches = firestore.collection('roomCodes').doc(room.code).collection('chatBatches')
    const local = localBatchData(room, cursor.batchId)
    if (local) {
      const olderInMemoryBatch = local.data.messages
        .filter((message) => Number(parseMessageId(message.id)?.ordinal) < Number(cursor.ordinal))
        .sort((left, right) => Number(parseMessageId(right.id)?.ordinal) - Number(parseMessageId(left.id)?.ordinal))
      if (olderInMemoryBatch.length) {
        return { messages: olderInMemoryBatch, cursor: parseMessageId(olderInMemoryBatch.at(-1).id), hasOlder: true }
      }
    }
    const currentRef = batches.doc(cursor.batchId)
    const currentSnapshot = await currentRef.get()
    if (currentSnapshot.exists) {
      const currentBatch = local?.data || currentSnapshot.data() || {}
      const olderInBatch = (currentBatch.messages || [])
        .filter((message) => Number(parseMessageId(message.id)?.ordinal) < Number(cursor.ordinal))
        .sort((left, right) => Number(parseMessageId(right.id)?.ordinal) - Number(parseMessageId(left.id)?.ordinal))
      if (olderInBatch.length) {
        const nextCursor = parseMessageId(olderInBatch.at(-1).id)
        return { messages: olderInBatch, cursor: nextCursor, hasOlder: true }
      }
      const batchTime = Number(currentBatch.lastServerTimeMs) || 0
      let query = batches.orderBy('lastServerTimeMs', 'desc').orderBy(FieldPath.documentId(), 'desc')
        .startAfter(batchTime, cursor.batchId).limit(1)
      while (true) {
        const previous = await query.get()
        if (previous.empty) return { messages: [], cursor: null, hasOlder: false }
        const batchDoc = previous.docs[0]
        const pendingBatch = localBatchData(room, batchDoc.id)
        const older = (pendingBatch?.data.messages || batchDoc.get('messages') || []).slice().sort((left, right) =>
          Number(parseMessageId(right.id)?.ordinal) - Number(parseMessageId(left.id)?.ordinal),
        )
        if (older.length) {
          const nextCursor = parseMessageId(older.at(-1).id)
          return { messages: older, cursor: nextCursor, hasOlder: true }
        }
        query = batches.orderBy('lastServerTimeMs', 'desc').orderBy(FieldPath.documentId(), 'desc')
          .startAfter(Number(batchDoc.get('lastServerTimeMs')) || 0, batchDoc.id).limit(1)
      }
    } else if (local?.data.messages?.length) {
      const firstLocalTime = Number(local.data.messages[0].serverTimeMs) || 0
      let query = batches.where('lastServerTimeMs', '<', firstLocalTime)
        .orderBy('lastServerTimeMs', 'desc').limit(1)
      while (true) {
        const previous = await query.get()
        if (previous.empty) return { messages: [], cursor: null, hasOlder: false }
        const batchDoc = previous.docs[0]
        const pendingBatch = localBatchData(room, batchDoc.id)
        const older = (pendingBatch?.data.messages || batchDoc.get('messages') || []).slice().sort((left, right) =>
          Number(parseMessageId(right.id)?.ordinal) - Number(parseMessageId(left.id)?.ordinal),
        )
        if (older.length) return { messages: older, cursor: parseMessageId(older.at(-1).id), hasOlder: true }
        query = batches.where('lastServerTimeMs', '<', Number(batchDoc.get('lastServerTimeMs')) || 0)
          .orderBy('lastServerTimeMs', 'desc').limit(1)
      }
    }
    return { messages: [], cursor: null, hasOlder: false }
  }

  io.on('connection', (socket) => {
    socket.on('chat:join', async (payload, acknowledge = () => {}) => {
      let joiningRoom = null
      try {
        if (io.chatShuttingDown) {
          throw createError('server-restarting', 'The chat server is restarting. Please reconnect.')
        }
        const uid = socket.data.uid
        const code = normalizeRoomCode(payload?.roomCode)
        if (socket.data.chatRoomCode && socket.data.chatRoomCode !== code) {
          throw createError('already-in-room', 'This connection has already joined another room.')
        }

        const { roomData } = await verifyRoomAccess(firestore, uid, code)
        if (io.chatRooms.get(code)?.isDeleting) {
          throw createError('room-deleting', 'This room is being deleted.')
        }
        const memberSnapshot = await realtimeDatabase.ref(`roomMembers/${code}/${uid}`).get()
        if (!memberSnapshot.exists()) {
          throw createError('not-in-room', 'Your room presence is not active. Rejoin the room and try again.')
        }
        const membersSnapshot = await realtimeDatabase.ref(`roomMembers/${code}`).get()
        const presentMemberCount = Object.keys(membersSnapshot.val() || {}).length
        if (presentMemberCount > (Number(roomData.maxMembers) || 10)) {
          throw createError('room-full', 'This room has reached its member limit.')
        }

        const room = ensureRoom(code)
        if (room.isDeleting) throw createError('room-deleting', 'This room is being deleted.')
        const configuredInterval = Number(roomData[SLOW_MODE_FIELD])
        room.slowModeIntervalMs = SLOW_MODE_INTERVALS_MS.includes(configuredInterval)
          ? configuredInterval
          : DEFAULT_SLOW_MODE_INTERVAL_MS
        joiningRoom = room
        const existing = room.userSockets.get(uid)
        if (existing && existing.id !== socket.id) {
          const timer = room.presenceDisconnectTimers.get(uid)
          if (timer) clearTimeout(timer)
          room.presenceDisconnectTimers.delete(uid)
          existing.emit('chat:forced-leave', {
            reason: 'taken-over',
            message: forcedLeaveMessage('taken-over'),
          })
          existing.data.chatForcedLeave = true
          existing.data.chatRoomCode = null
          existing.leave(code)
          room.userSockets.delete(uid)
          setTimeout(() => existing.disconnect(true), 50).unref?.()
        }

        socket.data.chatRoomCode = code
        socket.data.chatRoomState = room
        room.userSockets.set(uid, socket)
        await socket.join(code)
        const [history, profile] = await Promise.all([loadHistory(room), getRoomProfile(room, uid)])
        if (room.isDeleting) throw createError('room-deleting', 'This room is being deleted.')
        if (room.userSockets.get(uid)?.id !== socket.id) {
          throw createError('taken-over', 'This room was opened in another tab.')
        }
        room.profileCache.set(uid, profile)
        acknowledge({
          ok: true,
          history,
          historyCursor: room.historyOlderCursor,
          hasOlder: room.hasOlderHistory,
          slowModeIntervalMs: room.slowModeIntervalMs,
          deliveryStreamId: room.deliveryStreamId,
          deliveredMessageIds: Array.from(room.deliveredMessageIdsByUser.get(uid) || []),
          room: { code },
          clientTempIdPrefix: room.clientTempIdPrefix,
        })
        for (const receipt of room.deliveryReceipts.values()) {
          if (receipt.recipientUids.has(uid) && !receipt.ackedUids.has(uid)) {
            socket.emit('chat:message', {
              message: receipt.message,
              sequence: receipt.sequence,
              streamId: room.deliveryStreamId,
              replay: true,
            })
          }
        }
        if (roomData.maxMembers && Object.keys(room.presenceSnapshot || {}).length > Number(roomData.maxMembers)) {
          log(`Room ${code} currently exceeds its configured max member count.`)
        }
      } catch (error) {
        if (joiningRoom && socket.data.chatRoomCode) removeSocketFromRoom(socket)
        acknowledge(errorPayload(error))
      }
    })

    socket.on('chat:send', async (payload, acknowledge = () => {}) => {
      try {
        const code = socket.data.chatRoomCode
        const room = socket.data.chatRoomState
        const uid = socket.data.uid
        if (io.chatShuttingDown) {
          throw createError('server-restarting', 'The chat server is restarting. Please retry this message.')
        }
        if (!code || !room || room.userSockets.get(uid)?.id !== socket.id) {
          throw createError('not-joined', 'Join this room before sending a message.')
        }
        if (room.isDeleting) throw createError('room-deleting', 'This room is being deleted.')
        const clientTempId = payload?.clientTempId
        if (typeof clientTempId !== 'string' || !/^[A-Za-z0-9_-]{8,128}$/.test(clientTempId)) {
          throw createError('invalid-message-id', 'The message could not be sent. Please try again.')
        }
        const localDuplicate = room.clientMessageCache.get(tempKey(uid, clientTempId))
        const existingBufferMessage = room.buffer?.messages.find((message) =>
          message.senderUid === uid && message.clientTempId === clientTempId,
        )
        const existingQueuedMessage = room.queuedBatches
          .flatMap((batch) => batch.data.messages)
          .find((message) => message.senderUid === uid && message.clientTempId === clientTempId)
        const cachedDuplicate = localDuplicate || existingBufferMessage || existingQueuedMessage
        if (cachedDuplicate) {
          room.clientMessageCache.set(tempKey(uid, clientTempId), cachedDuplicate)
          acknowledge({ ok: true, message: cachedDuplicate, duplicate: true })
          return
        }

        if (!clientTempId.startsWith(`${room.clientTempIdPrefix}_`)) {
          const savedDuplicate = await findSavedDuplicate(room, uid, clientTempId)
          if (io.chatShuttingDown) {
            throw createError('server-restarting', 'The chat server is restarting. Please retry this message.')
          }
          if (savedDuplicate) {
            acknowledge({ ok: true, message: savedDuplicate, duplicate: true })
            return
          }
        }

        const text = cleanText(payload?.text)
        const now = Math.max(Date.now(), room.lastServerTimeMs + 1)
        const lastSentAt = room.lastSentAtByUser.get(uid) || 0
        const retryAfterMs = lastSentAt ? Math.max(0, room.slowModeIntervalMs - (now - lastSentAt)) : 0
        if (retryAfterMs > 0) {
          throw createError('rate-limit', `Too fast. Try again in ${Math.ceil(retryAfterMs / 1000)} seconds.`, { retryAfterMs })
        }
        room.lastSentAtByUser.set(uid, now)
        let profile
        try {
          profile = await getRoomProfile(room, uid)
        } catch (error) {
          if (room.lastSentAtByUser.get(uid) === now) room.lastSentAtByUser.delete(uid)
          throw error
        }
        if (room.isDeleting) throw createError('room-deleting', 'This room is being deleted.')
        if (io.chatShuttingDown) {
          throw createError('server-restarting', 'The chat server is restarting. Please retry this message.')
        }
        if (room.userSockets.get(uid)?.id !== socket.id) {
          throw createError('not-joined', 'This chat connection is no longer active.')
        }

        let buffer = startBuffer(room)
        const ordinal = buffer.nextOrdinal++
        const message = {
          id: `${buffer.id}:${ordinal}`,
          senderUid: uid,
          name: profile.name,
          username: profile.username,
          avatar: profile.avatar,
          text,
          serverTimeMs: now,
          clientTempId,
        }
        const bytes = messageBytes(message)
        if (buffer.messages.length > 0 && (
          buffer.messages.length >= BATCH_MESSAGE_LIMIT ||
          buffer.estimatedBytes + bytes > BATCH_ESTIMATED_BYTE_LIMIT
        )) {
          sealBuffer(room)
          buffer = startBuffer(room)
          message.id = `${buffer.id}:${buffer.nextOrdinal++}`
        }

        buffer.messages.push(message)
        buffer.clientTempIds.push(clientTempId)
        buffer.estimatedBytes += bytes
        room.messages.push(message)
        room.lastServerTimeMs = now
        if (room.messages.length > 50) {
          room.messages.splice(0, room.messages.length - 50)
          room.historyOlderCursor = parseMessageId(room.messages[0]?.id)
          room.hasOlderHistory = Boolean(room.historyOlderCursor)
        }
        room.clientMessageCache.set(tempKey(uid, clientTempId), message)
        room.lastSentAtByUser.set(uid, now)
        const sequence = ++room.nextMessageSequence
        const recipients = new Set(Array.from(room.userSockets.keys()).filter((memberUid) => memberUid !== uid))
        if (recipients.size) {
          room.deliveryReceipts.set(sequence, {
            sequence,
            messageId: message.id,
            senderUid: uid,
            recipientUids: recipients,
            ackedUids: new Set(),
            message,
          })
          while (room.deliveryReceipts.size > MAX_PENDING_DELIVERY_RECEIPTS) {
            room.deliveryReceipts.delete(room.deliveryReceipts.keys().next().value)
          }
        }
        acknowledge({ ok: true, message, sequence, cooldownUntilMs: now + room.slowModeIntervalMs })
        io.to(code).emit('chat:message', { message, sequence, streamId: room.deliveryStreamId })

        if (buffer.messages.length >= BATCH_MESSAGE_LIMIT || buffer.estimatedBytes >= BATCH_ESTIMATED_BYTE_LIMIT) {
          sealBuffer(room)
          void flushQueuedBatches(room)
        } else {
          scheduleBufferFlush(room)
        }
      } catch (error) {
        acknowledge(errorPayload(error))
      }
    })

    socket.on('chat:delivery-ack', async (payload) => {
      try {
        const { room, uid } = await verifyJoinedSocket(socket)
        if (payload?.streamId !== room.deliveryStreamId) return
        const sequence = Number(payload?.sequence)
        if (!Number.isSafeInteger(sequence) || sequence < 1) return
        const highest = Math.max(room.highestAckByUser.get(uid) || 0, sequence)
        room.highestAckByUser.set(uid, highest)
        for (const [receiptSequence, receipt] of room.deliveryReceipts) {
          if (receiptSequence > highest || !receipt.recipientUids.has(uid)) continue
          receipt.ackedUids.add(uid)
          if (receipt.ackedUids.size >= receipt.recipientUids.size) {
            const delivered = room.deliveredMessageIdsByUser.get(receipt.senderUid) || new Set()
            delivered.add(receipt.messageId)
            while (delivered.size > 1000) delivered.delete(delivered.values().next().value)
            room.deliveredMessageIdsByUser.set(receipt.senderUid, delivered)
            room.userSockets.get(receipt.senderUid)?.emit('chat:delivered', {
              messageId: receipt.messageId,
              sequence: receipt.sequence,
              streamId: room.deliveryStreamId,
            })
            room.deliveryReceipts.delete(receiptSequence)
          }
        }
      } catch { /* Disconnect and membership races simply defer delivery confirmation. */ }
    })

    socket.on('chat:history-older', async (payload, acknowledge = () => {}) => {
      try {
        const { room } = await verifyJoinedSocket(socket)
        const page = await loadOlderBatch(room, payload?.cursor)
        acknowledge({ ok: true, ...page })
      } catch (error) {
        acknowledge(errorPayload(error))
      }
    })

    socket.on('chat:slow-mode', async (payload, acknowledge = () => {}) => {
      try {
        const { room, code, uid } = await verifyJoinedSocket(socket)
        const { reference, data } = await getRoomDataForAction(code)
        const role = await roleForUser(room, uid, data)
        if (!role.isModerator) throw createError('not-authorized', 'Only the owner or controllers can change slow mode.')
        const intervalMs = Number(payload?.intervalMs)
        if (!SLOW_MODE_INTERVALS_MS.includes(intervalMs)) {
          throw createError('invalid-slow-mode', 'Choose one of the available slow-mode limits.')
        }
        await reference.update({ [SLOW_MODE_FIELD]: intervalMs })
        room.slowModeIntervalMs = intervalMs
        io.to(code).emit('chat:slow-mode', { intervalMs, messagesPerSecond: messagesPerSecondForInterval(intervalMs) })
        acknowledge({ ok: true, intervalMs })
      } catch (error) {
        acknowledge(errorPayload(error))
      }
    })

    const handleMutation = async (type, payload, acknowledge) => {
      try {
        if (io.chatShuttingDown) throw createError('server-restarting', 'The chat server is restarting. Reconnect and retry this action.')
        const { room, code, uid } = await verifyJoinedSocket(socket)
        const parsed = parseMessageId(payload?.messageId)
        if (!parsed) throw createError('message-not-found', 'This message could not be found.')
        const operationId = payload?.operationId
        const result = await runMutationOperation(room, uid, operationId, () => withMessageMutationLock(room, payload.messageId, async () => {
          if (room.isDeleting) throw createError('room-deleting', 'This room is being deleted.')
          const { data: roomData } = await getRoomDataForAction(code)
          if (room.isDeleting) throw createError('room-deleting', 'This room is being deleted.')
          const role = await roleForUser(room, uid, roomData)
          let located = findLocalMessage(room, parsed.batchId, payload.messageId)
          if (located?.source === 'queued') {
            if (room.flushPromise) await room.flushPromise
            located = findLocalMessage(room, parsed.batchId, payload.messageId)
          }
          let current = located?.message
          let savedBatch = null
          if (!current) {
            const ref = firestore.collection('roomCodes').doc(code).collection('chatBatches').doc(parsed.batchId)
            const snapshot = await ref.get()
            if (!snapshot.exists) throw createError('message-not-found', 'This message could not be found.')
            savedBatch = { id: parsed.batchId, data: { ...snapshot.data(), messages: [...(snapshot.get('messages') || [])] } }
            current = savedBatch.data.messages.find((message) => message.id === payload.messageId)
            if (!current) throw createError('message-not-found', 'This message could not be found.')
          }

          const isOwn = current.senderUid === uid
          const isModeratorDelete = type === 'delete' && role.isModerator
          const isModerating = isModeratorDelete && !isOwn
          if (type === 'edit' && !isOwn) throw createError('not-your-message', 'You can edit only your own messages.')
          if (type === 'delete' && !isOwn && !role.isModerator) {
            throw createError('not-authorized', 'You can delete only your own messages.')
          }
          if (type === 'edit' && current.editedAt) {
            throw createError('already-edited', 'This message was already edited.')
          }
          const now = Date.now()
          if (!(type === 'delete' && isModerating) && now - Number(current.serverTimeMs) > MESSAGE_OWNER_ACTION_WINDOW_MS) {
            throw createError('time-limit-passed', 'The 15-minute time limit has passed.')
          }
          const text = type === 'edit' ? cleanText(payload?.text) : null
          const userTimes = room.mutationTimesByUser.get(uid) || []
          const roleTimes = type === 'edit'
            ? userTimes
            : isModerating
              ? (room.moderationDeleteTimesByUser.get(uid) || [])
              : (room.ownDeleteTimesByUser.get(uid) || [])
          const userLimit = type === 'edit'
            ? EDITS_PER_USER_PER_MINUTE
              : isModerating
              ? MODERATION_DELETES_PER_USER_PER_MINUTE
              : OWN_DELETES_PER_USER_PER_MINUTE
          if (wouldExceedWindow(roleTimes, now, userLimit) || wouldExceedWindow(room.roomMutationTimes, now, MUTATIONS_PER_ROOM_PER_MINUTE)) {
            throw createError('mutation-rate-limit', 'Too fast. Try again in a moment.', { retryAfterMs: 60_000 })
          }
          recordWindowHit(roleTimes, now)
          if (type === 'edit') room.mutationTimesByUser.set(uid, userTimes)
          else if (isModerating) room.moderationDeleteTimesByUser.set(uid, roleTimes)
          else room.ownDeleteTimesByUser.set(uid, roleTimes)
          recordWindowHit(room.roomMutationTimes, now)

          const apply = (message) => type === 'edit'
            ? { ...message, text, editedAt: now }
            : message
          let persistence = Promise.resolve()
          if (located?.source === 'buffer') {
            if (type === 'delete') {
              located.data.messages.splice(located.data.messages.findIndex((message) => message.id === current.id), 1)
              room.buffer.estimatedBytes = located.data.messages.reduce((sum, message) => sum + messageBytes(message), 0)
              if (!room.buffer.messages.length) room.buffer = null
            } else {
              Object.assign(current, apply(current))
              room.buffer.estimatedBytes = room.buffer.messages.reduce((sum, message) => sum + messageBytes(message), 0)
            }
          } else if (located?.source === 'queued') {
            if (type === 'delete') located.data.messages.splice(located.data.messages.findIndex((message) => message.id === current.id), 1)
            else Object.assign(current, apply(current))
            refreshBatchRanges(located)
          } else if (located?.source === 'saved-pending') {
            if (located.pending.writing) located.pending.dirtyDuringWrite = true
            const index = located.data.messages.findIndex((message) => message.id === current.id)
            if (type === 'delete') located.data.messages.splice(index, 1)
            else Object.assign(located.data.messages[index], apply(current))
            refreshBatchRanges(located)
            persistence = new Promise((resolve) => located.pending.waiters.push(resolve))
            scheduleSavedMutationFlush(room, located.pending)
          } else {
            persistence = queueSavedBatchMutation(room, parsed.batchId, { type, messageId: current.id, apply }, savedBatch.data)
          }

          if (type === 'delete') {
            room.deletedClientTempIds.add(tempKey(current.senderUid, current.clientTempId))
            room.clientMessageCache.delete(tempKey(current.senderUid, current.clientTempId))
            room.messages = room.messages.filter((message) => message.id !== current.id)
            io.to(code).emit('chat:message-deleted', { messageId: current.id })
          } else {
            Object.assign(current, apply(current))
            room.clientMessageCache.set(tempKey(current.senderUid, current.clientTempId), current)
            room.messages = room.messages.map((message) => message.id === current.id ? { ...message, ...current } : message)
            io.to(code).emit('chat:message-edited', { message: current })
          }
          await persistence
          return type === 'edit' ? { ok: true, message: current } : { ok: true, messageId: current.id }
        }))
        acknowledge(result)
      } catch (error) {
        acknowledge(errorPayload(error))
      }
    }

    socket.on('chat:edit', (payload, acknowledge = () => {}) => void handleMutation('edit', payload, acknowledge))
    socket.on('chat:delete', (payload, acknowledge = () => {}) => void handleMutation('delete', payload, acknowledge))

    socket.on('chat:delete-room', async (payload, acknowledge = () => {}) => {
      const uid = socket.data.uid
      const code = (() => { try { return normalizeRoomCode(payload?.roomCode) } catch { return null } })()
      const operationId = payload?.operationId
      try {
        if (!code) throw createError('invalid-room-code', 'The room code is invalid.')
        if (typeof operationId !== 'string' || !/^[A-Za-z0-9_-]{8,128}$/.test(operationId)) {
          throw createError('invalid-operation-id', 'Room cleanup could not be confirmed. Retry it.')
        }
        const prior = completedDeleteOperations.get(`${code}:${uid}:${operationId}`)
        if (prior && prior.expiresAt > Date.now()) {
          acknowledge({ ok: true })
          return
        }
        for (const [key, cached] of completedDeleteOperations) {
          if (cached.expiresAt <= Date.now()) completedDeleteOperations.delete(key)
        }
        while (completedDeleteOperations.size > MAX_DELETE_OPERATION_CACHE_SIZE) {
          completedDeleteOperations.delete(completedDeleteOperations.keys().next().value)
        }
        const { reference, data } = await getRoomDataForAction(code)
        if ((data.uid || data.ownerUid) !== uid) throw createError('not-authorized', 'Only the room owner can delete this room.')
        let room = rooms.get(code)
        if (!room) room = ensureRoom(code)
        if (room.isDeleting) {
          if (room.deleteOperationId === operationId) {
            const result = await new Promise((resolve) => room.deletionWaiters.push(resolve))
            acknowledge(result)
            return
          }
          throw createError('room-deleting', 'Room chat cleanup is already in progress.')
        }
        room.isDeleting = true
        room.deleteOperationId = operationId
        const requestingMemberSocket = room.userSockets.get(uid) || null
        try {
        await Promise.allSettled(Array.from(room.messageMutationLocks.values()))
        if (room.flushTimer) clearTimeout(room.flushTimer)
        if (room.retryTimer) clearTimeout(room.retryTimer)
        if (room.cleanupTimer) clearTimeout(room.cleanupTimer)
        if (room.flushPromise) await room.flushPromise
        if (room.retryTimer) clearTimeout(room.retryTimer)
        room.retryTimer = null
        for (const item of room.pendingSavedMutations.values()) {
          if (item.timer) clearTimeout(item.timer)
          item.timer = null
        }
        while (Array.from(room.pendingSavedMutations.values()).some((item) => item.writing)) {
          await new Promise((resolve) => setTimeout(resolve, 25))
        }
          const batches = reference.collection('chatBatches')
          while (true) {
            const snapshot = await batches.limit(DELETE_BATCH_CHUNK_SIZE).get()
            if (snapshot.empty) break
            const batch = firestore.batch()
            snapshot.docs.forEach((document) => batch.delete(document.ref))
            await batch.commit()
          }
          await realtimeDatabase.ref(`roomMembers/${code}`).remove()
          for (const [memberUid, memberSocket] of room.userSockets) {
            memberSocket.emit('chat:forced-leave', { reason: 'room-deleted', message: forcedLeaveMessage('room-deleted') })
            memberSocket.data.chatRoomCode = null
            memberSocket.data.chatForcedLeave = true
            memberSocket.leave(code)
            if (memberSocket === requestingMemberSocket) {
              memberSocket.data.chatRoomState = null
              setTimeout(() => memberSocket.disconnect(true), 15_000).unref?.()
            } else setTimeout(() => memberSocket.disconnect(true), 50).unref?.()
            room.userSockets.delete(memberUid)
          }
          for (const timer of room.presenceDisconnectTimers.values()) clearTimeout(timer)
          room.presenceDisconnectTimers.clear()
          room.presenceUnsubscribe?.()
          room.presenceUnsubscribe = null
          if (room.flushTimer) clearTimeout(room.flushTimer)
          if (room.retryTimer) clearTimeout(room.retryTimer)
          for (const pending of room.pendingSavedMutations.values()) {
            if (pending.timer) clearTimeout(pending.timer)
            for (const resolve of pending.waiters.splice(0)) resolve({ ok: false })
          }
          room.buffer = null
          room.queuedBatches = []
          room.pendingSavedMutations.clear()
          room.messages = []
          room.clientMessageCache.clear()
          room.deliveryReceipts.clear()
          rooms.delete(code)
          completedDeleteOperations.set(`${code}:${uid}:${operationId}`, { expiresAt: Date.now() + DELETE_OPERATION_CACHE_MS })
          const success = { ok: true }
          acknowledge(success)
          for (const resolve of room.deletionWaiters.splice(0)) resolve(success)
        } catch (error) {
          room.isDeleting = false
          room.deleteOperationId = null
          if (room.buffer?.messages.length) scheduleBufferFlush(room)
          if (room.queuedBatches.length) void flushQueuedBatches(room)
          for (const pending of room.pendingSavedMutations.values()) scheduleSavedMutationFlush(room, pending)
          const failure = errorPayload(createError('room-cleanup-failed', 'Chat cleanup did not finish. The room was not deleted. Please retry.', { cause: error }))
          for (const resolve of room.deletionWaiters.splice(0)) resolve(failure)
          acknowledge(failure)
        }
      } catch (error) {
        acknowledge(errorPayload(error))
      }
    })

    socket.on('chat:leave', () => removeSocketFromRoom(socket))
    socket.on('disconnect', () => removeSocketFromRoom(socket))
  })

  async function flushAllRooms() {
    for (const room of rooms.values()) {
      room.isDraining = true
      if (room.cleanupTimer) clearTimeout(room.cleanupTimer)
      room.cleanupTimer = null
    }
    let hasPendingWrites = true
    while (hasPendingWrites) {
      hasPendingWrites = false
      for (const room of rooms.values()) {
        if (room.retryTimer) clearTimeout(room.retryTimer)
        room.retryTimer = null
        await flushRoom(room)
        await flushSavedMutations(room)
        if (room.buffer?.messages.length || room.queuedBatches.length || room.flushPromise || room.pendingSavedMutations.size) {
          hasPendingWrites = true
        }
      }
      if (hasPendingWrites) await new Promise((resolve) => setTimeout(resolve, 1000))
    }
  }

  function stopPresenceListeners() {
    for (const room of rooms.values()) {
      room.presenceUnsubscribe?.()
      room.presenceUnsubscribe = null
      for (const timer of room.presenceDisconnectTimers.values()) clearTimeout(timer)
      room.presenceDisconnectTimers.clear()
      if (room.cleanupTimer) clearTimeout(room.cleanupTimer)
      room.cleanupTimer = null
    }
  }

  return { rooms, flushAllRooms, stopPresenceListeners }
}

export const CHAT_SERVER_CONSTANTS = Object.freeze({
  MESSAGE_LIMIT,
  BATCH_MESSAGE_LIMIT,
  BATCH_ESTIMATED_BYTE_LIMIT,
  BATCH_SAVE_INTERVAL_MS,
  PRESENCE_GRACE_PERIOD_MS,
  ROOM_MEMORY_CLEANUP_DELAY_MS,
  DEFAULT_SLOW_MODE_INTERVAL_MS,
  SERVER_MESSAGE_TIMEOUT_MS,
})