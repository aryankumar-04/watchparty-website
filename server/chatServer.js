import { randomBytes } from 'node:crypto'
import { FieldPath } from 'firebase-admin/firestore'
import { createReactionServer } from './reactionServer.js'
import { logRejectionWarn } from './diagnostics.js'

const MESSAGE_LIMIT = 400
const BATCH_MESSAGE_LIMIT = 50
const BATCH_ESTIMATED_BYTE_LIMIT = 400 * 1024
const BATCH_SAVE_INTERVAL_MS = 5000
const PRESENCE_GRACE_PERIOD_MS = 10_000
const ROOM_MEMORY_CLEANUP_DELAY_MS = 30_000
const DEFAULT_SLOW_MODE_INTERVAL_SECONDS = 2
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
const SLOW_MODE_SECONDS_FIELD = 'chatSlowModeIntervalSeconds'
const LEGACY_SLOW_MODE_MS_FIELD = 'chatSlowModeIntervalMs'
const SLOW_MODE_INTERVALS_SECONDS = Object.freeze([2, 5, 10, 30, 60, 300, 900, 3600])
const HISTORY_PAGE_SIZE = 50
const CONTROL_CHARACTERS = /[\u0000-\u0009\u000b-\u000c\u000e-\u001f\u007f-\u009f]/g
const DEFAULT_AVATAR = '/assets/design/dprofile.svg'
const CHAT_DEBUG = process.env.CHAT_DEBUG === 'true' || process.env.CHAT_DEBUG === '1'
const ALLOWED_GIF_HOSTS = new Set(['static.klipy.com', 'static1.klipy.com', 'static2.klipy.com'])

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
  const text = value.replace(/\r\n?/g, '\n').replace(CONTROL_CHARACTERS, '').trim()
  if (!text) throw createError('empty-message', 'A message cannot be empty.')
  if (Array.from(text).length > MESSAGE_LIMIT) {
    throw createError('message-too-long', `Messages can contain up to ${MESSAGE_LIMIT} characters.`)
  }
  return text
}

function validateGifUrl(value) {
  if (typeof value !== 'string' || value.length > 2048) {
    throw createError('invalid-gif', 'Choose a valid Klipy GIF to send.')
  }
  let url
  try {
    url = new URL(value)
  } catch {
    throw createError('invalid-gif', 'Choose a valid Klipy GIF to send.')
  }
  if (
    url.protocol !== 'https:' ||
    !ALLOWED_GIF_HOSTS.has(url.hostname.toLowerCase()) ||
    (url.port && url.port !== '443') ||
    url.username ||
    url.password
  ) {
    throw createError('invalid-gif', 'Choose a valid Klipy GIF to send.')
  }
  return value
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

function wouldExceedWindow(timestamps, now, limit) {
  while (timestamps.length && now - timestamps[0] >= ACTION_RATE_WINDOW_MS) timestamps.shift()
  return timestamps.length >= limit
}

function recordWindowHit(timestamps, now) {
  timestamps.push(now)
}

function normalizeSlowModeSeconds(value, fallback = DEFAULT_SLOW_MODE_INTERVAL_SECONDS, legacyMilliseconds = false) {
  const numeric = Number(value)
  if (!Number.isFinite(numeric) || numeric <= 0) return fallback
  const isCurrentStep = SLOW_MODE_INTERVALS_SECONDS.includes(numeric)
  const seconds = numeric < 1
    ? 1 / numeric
    : legacyMilliseconds
      ? numeric / 1000
      : !isCurrentStep && numeric >= 1000
        ? numeric / 1000
        : numeric
  return SLOW_MODE_INTERVALS_SECONDS.reduce((closest, candidate) =>
    Math.abs(candidate - seconds) < Math.abs(closest - seconds) ? candidate : closest,
  SLOW_MODE_INTERVALS_SECONDS[0])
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
    slowModeIntervalSeconds: DEFAULT_SLOW_MODE_INTERVAL_SECONDS,
    nextMessageSequence: 0,
    deliveryStreamId: randomBytes(8).toString('hex'),
    highestAckByUser: new Map(),
    deliveryReceipts: new Map(),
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
    historyBatchCache: new Map(),
    historyOlderCursor: null,
    hasOlderHistory: false,
    buffer: null,
    queuedBatches: [],
    queuedBatchDeletes: [],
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
  room.buffer = {
    id: randomBatchId(),
    messages: [],
    clientTempIds: [],
    estimatedBytes: 0,
    nextOrdinal: 1,
    revision: 0,
    persistedRevision: 0,
    persistRequested: false,
  }
  return room.buffer
}

function makeSavedBatch(buffer) {
  const messages = buffer.messages.map((message) => ({ ...message }))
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

function cacheHistoryBatch(room, batchId, data) {
  const cached = {
    ...data,
    messages: (data.messages || []).map((message) => ({ ...message })),
    clientTempIds: [...(data.clientTempIds || [])],
  }
  room.historyBatchCache.set(batchId, cached)
  return cached
}

function scheduleBatchWriteRetry(room, batchId, error) {
  room.retryAttempt += 1
  const delay = Math.min(
    SAVE_RETRY_MAX_MS,
    SAVE_RETRY_BASE_MS * (2 ** Math.min(room.retryAttempt - 1, 8)),
  )
  room.log(`Could not save chat batch ${batchId}; it remains queued.`, error)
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
}

function sealBuffer(room) {
  if (!room.buffer?.messages.length) {
    room.buffer = null
    return false
  }
  const savedBatch = makeSavedBatch(room.buffer)
  room.queuedBatches.push(savedBatch)
  cacheHistoryBatch(room, savedBatch.id, savedBatch.data)
  room.buffer = null
  if (room.flushTimer) clearTimeout(room.flushTimer)
  room.flushTimer = null
  return true
}

function queueBatchDelete(room, batchId) {
  if (!batchId || room.queuedBatchDeletes.includes(batchId)) return
  room.queuedBatchDeletes.push(batchId)
}

function scheduleBufferFlush(room) {
  if (room.flushTimer || !room.buffer?.messages.length) return
  room.flushTimer = setTimeout(() => {
    room.flushTimer = null
    if (room.isDeleting) return
    if (room.buffer?.messages.length) room.buffer.persistRequested = true
    void flushQueuedBatches(room)
  }, BATCH_SAVE_INTERVAL_MS)
}

async function flushQueuedBatches(room) {
  if (room.isDeleting) return
  if (room.flushPromise) return room.flushPromise
  room.flushPromise = (async () => {
    while (!room.isDeleting) {
      if (room.queuedBatches.length > 0) {
        const batch = room.queuedBatches[0]
        try {
          await room.firestore
            .collection('roomCodes')
            .doc(room.code)
            .collection('chatBatches')
            .doc(batch.id)
            .set(batch.data)
          room.queuedBatches.shift()
          cacheHistoryBatch(room, batch.id, batch.data)
          room.retryAttempt = 0
          room.saveErrorNotified = false
          room.log(`Saved chat batch ${batch.id} for room ${room.code}.`)
        } catch (error) {
          scheduleBatchWriteRetry(room, batch.id, error)
          break
        }
        continue
      }

      const openBuffer = room.buffer
      if (openBuffer?.messages.length && openBuffer.persistRequested) {
        const revision = openBuffer.revision
        const batch = makeSavedBatch(openBuffer)
        try {
          await room.firestore
            .collection('roomCodes')
            .doc(room.code)
            .collection('chatBatches')
            .doc(batch.id)
            .set(batch.data)
          cacheHistoryBatch(room, batch.id, batch.data)
          room.retryAttempt = 0
          room.saveErrorNotified = false
          room.log(`Saved open chat batch ${batch.id} for room ${room.code}.`)
          if (room.buffer === openBuffer) {
            openBuffer.persistedRevision = revision
            openBuffer.persistRequested = openBuffer.revision !== revision
          }
        } catch (error) {
          scheduleBatchWriteRetry(room, batch.id, error)
          break
        }
        continue
      }

      if (room.queuedBatchDeletes.length > 0) {
        const batchId = room.queuedBatchDeletes[0]
        try {
          await room.firestore
            .collection('roomCodes')
            .doc(room.code)
            .collection('chatBatches')
            .doc(batchId)
            .delete()
          room.queuedBatchDeletes.shift()
          room.historyBatchCache.delete(batchId)
          room.retryAttempt = 0
          room.saveErrorNotified = false
        } catch (error) {
          scheduleBatchWriteRetry(room, batchId, error)
          break
        }
        continue
      }

      break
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

  for (const [batchId, data] of room.historyBatchCache) {
    if (!(data.clientTempIds || []).includes(clientTempId)) continue
    const match = (data.messages || []).find((message) =>
      message.senderUid === uid && message.clientTempId === clientTempId,
    )
    if (match) {
      room.clientMessageCache.set(tempKey(uid, clientTempId), match)
      return match
    }
    room.log(`Found deleted chat message ${clientTempId} in cached batch ${batchId}.`)
    throw createError('message-deleted', 'This message was deleted and cannot be retried.')
  }

  const snapshot = await room.firestore
    .collection('roomCodes')
    .doc(room.code)
    .collection('chatBatches')
    .where('clientTempIds', 'array-contains', clientTempId)
    .get()

  for (const batchDoc of snapshot.docs) {
    const savedData = cacheHistoryBatch(room, batchDoc.id, batchDoc.data() || {})
    const savedMessages = savedData.messages || []
    const match = savedMessages.find((message) =>
      message.senderUid === uid && message.clientTempId === clientTempId,
    )
    if (match) {
      room.clientMessageCache.set(tempKey(uid, clientTempId), match)
      return match
    }
    if (!match && (savedData.clientTempIds || []).includes(clientTempId)) {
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
      const loadedBatchDocs = []
      let cursor = null
      while (loadedMessages.length < HISTORY_PAGE_SIZE) {
        let query = batches.orderBy('lastServerTimeMs', 'desc').orderBy(FieldPath.documentId(), 'desc').limit(1)
        if (cursor) query = query.startAfter(cursor)
        const snapshot = await query.get()
        if (snapshot.empty) break
        const batchDoc = snapshot.docs[0]
        cursor = batchDoc
        const batchData = cacheHistoryBatch(room, batchDoc.id, batchDoc.data() || {})
        loadedBatchDocs.push({ id: batchDoc.id, data: batchData })
        loadedMessages.push(...(batchData.messages || []))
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
      room.hasOlderHistory = Boolean(room.historyOlderCursor && loadedMessages.length >= HISTORY_PAGE_SIZE)
      room.lastServerTimeMs = room.messages.reduce((latest, message) =>
        Math.max(latest, Number(message.serverTimeMs) || 0), 0,
      )
      for (const message of room.messages) {
        room.clientMessageCache.set(tempKey(message.senderUid, message.clientTempId), message)
        room.lastSentAtByUser.set(message.senderUid, Math.max(
          room.lastSentAtByUser.get(message.senderUid) || 0,
          Number(message.serverTimeMs) || 0,
        ))
      }
      const newestBatch = loadedBatchDocs[0]
      if (newestBatch && newestBatch.data.messages?.length > 0 && newestBatch.data.messages.length < BATCH_MESSAGE_LIMIT) {
        const messages = newestBatch.data.messages
        const estimatedBytes = messages.reduce((total, message) => total + messageBytes(message), 0)
        if (estimatedBytes < BATCH_ESTIMATED_BYTE_LIMIT) {
          const lastOrdinal = messages.reduce((largest, message) =>
            Math.max(largest, Number(parseMessageId(message.id)?.ordinal) || 0), 0,
          )
          const highestAllocatedOrdinal = Math.max(lastOrdinal, newestBatch.data.clientTempIds?.length || 0)
          room.buffer = {
            id: newestBatch.id,
            messages: messages.map((message) => ({ ...message })),
            clientTempIds: [...(newestBatch.data.clientTempIds || [])],
            estimatedBytes,
            nextOrdinal: highestAllocatedOrdinal + 1,
            revision: 1,
            persistedRevision: 1,
            persistRequested: false,
          }
        }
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
  const cached = room.historyBatchCache.get(batchId)
  if (cached) return { id: batchId, data: cached, source: 'cached' }
  return null
}

function refreshBatchRanges(batch) {
  const messages = batch.data.messages || []
  const batchId = batch.id || batch.batchId
  const previousLastId = parseMessageId(batch.data.lastMessageId)
  batch.data.clientTempIds = Array.from(new Set([
    ...(batch.data.clientTempIds || []),
    ...messages.map((message) => message.clientTempId).filter(Boolean),
  ]))
  if (messages.length) {
    batch.data.firstMessageId = messages[0].id
    const currentLastId = parseMessageId(messages.at(-1).id)
    const highestAllocatedOrdinal = Math.max(
      Number(previousLastId?.batchId === batchId ? previousLastId.ordinal : 0),
      Number(currentLastId?.ordinal) || 0,
    )
    batch.data.lastMessageId = `${batchId}:${highestAllocatedOrdinal}`
    batch.data.firstServerTimeMs = Number(messages[0].serverTimeMs) || 0
    batch.data.lastServerTimeMs = Math.max(
      Number(batch.data.lastServerTimeMs) || 0,
      Number(messages.at(-1).serverTimeMs) || 0,
    )
  }
}

function findLocalMessage(room, batchId, messageId) {
  const localBatch = localBatchData(room, batchId)
  if (!localBatch) return null
  const message = localBatch.data.messages.find((item) => item.id === messageId)
  return message ? { ...localBatch, message } : null
}

const globalProfileCache = new Map()
const profileFetchPromises = new Map()
const profileListeners = new Map()
const activeSocketsByUid = new Map()

function parseProfileDoc(data) {
  if (!data) return null
  const username = String(data.username || data.usernameLower || '').trim()
  const name = String(data.publicName || data.displayName || (username ? username.split('#')[0] : '') || '').trim() || 'Deleted user'
  const avatar = typeof data.photoURL === 'string' && data.photoURL.trim()
    ? data.photoURL.slice(0, 2048)
    : DEFAULT_AVATAR
  return {
    name: name.slice(0, 100),
    username: username.slice(0, 64),
    avatar,
  }
}

async function fetchUserProfile(firestore, uid, log = console.error) {
  if (!uid || typeof uid !== 'string') return null
  try {
    const snapshot = await firestore.collection('usernames').where('uid', '==', uid).limit(1).get()
    if (!snapshot.empty) {
      return parseProfileDoc(snapshot.docs[0].data())
    }
  } catch (err) {
    if (CHAT_DEBUG) log(`[chat] Failed to fetch username doc for ${uid}: ${err.message}`)
  }

  try {
    const [profileSnap, accountSnap] = await Promise.all([
      firestore.collection('users').doc(uid).collection('loginDetails').doc('profile').get(),
      firestore.collection('users').doc(uid).collection('settings').doc('account').get(),
    ])
    if (profileSnap.exists || accountSnap.exists) {
      const pData = profileSnap.exists ? profileSnap.data() : {}
      const aData = accountSnap.exists ? accountSnap.data() : {}
      const username = String(aData.username || aData.usernameLower || '').trim()
      const name = String(pData.displayName || (username ? username.split('#')[0] : '') || '').trim() || 'Deleted user'
      const avatar = typeof pData.photoURL === 'string' && pData.photoURL.trim()
        ? pData.photoURL.slice(0, 2048)
        : DEFAULT_AVATAR
      return {
        name: name.slice(0, 100),
        username: username.slice(0, 64),
        avatar,
      }
    }
  } catch (err) {
    if (CHAT_DEBUG) log(`[chat] Failed to fetch users doc for ${uid}: ${err.message}`)
  }

  return {
    name: 'Deleted user',
    username: '',
    avatar: DEFAULT_AVATAR,
  }
}

async function getUserProfile(firestore, uid, log = console.error) {
  if (!uid || typeof uid !== 'string') return null

  // A uid with a live listener has its cache kept fresh by Firestore snapshots —
  // serve it directly with no read.
  if (profileListeners.has(uid)) {
    const cached = globalProfileCache.get(uid)
    if (cached) return { name: cached.name, username: cached.username, avatar: cached.avatar }
    // Listener attached but cache not populated yet — fall through to fetch below.
  }

  // No live listener: never trust a stale cached entry.  Deduplicate concurrent
  // callers (e.g. simultaneous joiners) so only one Firestore read fires per uid.
  if (profileFetchPromises.has(uid)) {
    return profileFetchPromises.get(uid)
  }

  const promise = (async () => {
    const profile = await fetchUserProfile(firestore, uid, log)
    // Store in the global cache so that the live-listener path and
    // onProfileUpdatedFromFirestore can still populate socket.data.profile.
    // We intentionally do NOT set a long expiresAt here: without a listener the
    // entry will be bypassed next time anyway (we always re-fetch non-live uids).
    globalProfileCache.set(uid, { ...profile })
    return profile
  })().finally(() => {
    profileFetchPromises.delete(uid)
  })

  profileFetchPromises.set(uid, promise)
  return promise
}

function attachProfileListener(firestore, uid, io, rooms, log = console.error) {
  if (!uid || profileListeners.has(uid)) return
  try {
    const unsubscribe = firestore
      .collection('usernames')
      .where('uid', '==', uid)
      .limit(1)
      .onSnapshot(
        (snapshot) => {
          try {
            if (!snapshot.empty) {
              const updated = parseProfileDoc(snapshot.docs[0].data())
              onProfileUpdatedFromFirestore(uid, updated, io, rooms, log)
            } else {
              fetchUserProfile(firestore, uid, log).then((fallback) => {
                if (fallback && (fallback.username || fallback.name !== 'Deleted user')) {
                  onProfileUpdatedFromFirestore(uid, fallback, io, rooms, log)
                }
              }).catch(() => {})
            }
          } catch (err) {
            log(`[chat] Error in profile onSnapshot for ${uid}: ${err.message}`)
          }
        },
        (error) => {
          log(`[chat] Profile listener error for ${uid}: ${error.message}`)
        }
      )

    profileListeners.set(uid, { unsubscribe })
  } catch (err) {
    log(`[chat] Failed to attach profile listener for ${uid}: ${err.message}`)
  }
}

function detachProfileListener(uid, log = console.error) {
  const listener = profileListeners.get(uid)
  if (!listener) return
  try {
    listener.unsubscribe()
  } catch (err) {
    if (CHAT_DEBUG) log(`[chat] Error detaching profile listener for ${uid}: ${err.message}`)
  }
  profileListeners.delete(uid)
  // Remove the cached entry so that any future caller (e.g. a joining user who
  // reads history messages from this uid) always gets a fresh Firestore read
  // instead of a potentially stale snapshot that was current only while the
  // listener was alive.
  globalProfileCache.delete(uid)
}

function onProfileUpdatedFromFirestore(uid, newProfile, io, rooms, log = console.error) {
  if (!newProfile) return
  const current = globalProfileCache.get(uid)
  if (
    current &&
    current.name === newProfile.name &&
    current.username === newProfile.username &&
    current.avatar === newProfile.avatar
  ) {
    return
  }

  globalProfileCache.set(uid, {
    ...newProfile,
    expiresAt: profileListeners.has(uid) ? undefined : Date.now() + 10 * 60_000,
  })

  const sockets = activeSocketsByUid.get(uid)
  const roomCodes = new Set()
  if (sockets) {
    for (const socket of sockets) {
      if (socket.data) {
        socket.data.profile = newProfile
      }
      const room = socket.data?.chatRoomState
      if (room?.profileCache) {
        room.profileCache.set(uid, newProfile)
      }
      if (socket.data?.chatRoomCode) {
        roomCodes.add(socket.data.chatRoomCode)
      }
    }
  }

  if (rooms) {
    for (const room of rooms.values()) {
      if (room.userSockets?.has(uid)) {
        room.profileCache.set(uid, newProfile)
        roomCodes.add(room.code)
      }
    }
  }

  for (const code of roomCodes) {
    try {
      io.to(code).emit('chat:profile-updated', {
        uid,
        name: newProfile.name,
        username: newProfile.username,
        avatar: newProfile.avatar,
      })
    } catch (err) {
      log(`[chat] Failed to broadcast chat:profile-updated for ${uid} in ${code}: ${err.message}`)
    }
  }
}

function trackSocketJoined(uid, socket, firestore, io, rooms, log) {
  let sockets = activeSocketsByUid.get(uid)
  if (!sockets) {
    sockets = new Set()
    activeSocketsByUid.set(uid, sockets)
  }
  const wasEmpty = sockets.size === 0
  sockets.add(socket)
  if (wasEmpty) {
    attachProfileListener(firestore, uid, io, rooms, log)
  }
}

function trackSocketLeft(uid, socket, log) {
  const sockets = activeSocketsByUid.get(uid)
  if (!sockets) return
  sockets.delete(socket)
  if (sockets.size === 0) {
    activeSocketsByUid.delete(uid)
    detachProfileListener(uid, log)
  }
}

function stopProfileListeners() {
  for (const listener of profileListeners.values()) {
    try {
      listener.unsubscribe()
    } catch { /* ignore */ }
  }
  profileListeners.clear()
  activeSocketsByUid.clear()
}

async function getRoomProfile(room, uid) {
  const profile = await getUserProfile(room.firestore, uid, room.log)
  if (!profile || (profile.name === 'Deleted user' && !profile.username)) {
    throw createError('profile-unavailable', 'Your chat profile could not be loaded. Please try again.')
  }
  room.profileCache.set(uid, profile)
  return profile
}

async function verifyRoomAccess(firestore, uid, code) {
  const roomRef = firestore.collection('roomCodes').doc(code)
  const roomSnapshot = await roomRef.get()
  if (!roomSnapshot.exists) {
    logRejectionWarn('room_not_found', code, uid)
    throw createError('room_not_found', 'This room could not be found.')
  }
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
    logRejectionWarn('not_a_member', code, uid)
    throw createError('not_a_member', 'Your account no longer has access to this room.')
  }

  const joinedSnapshot = await firestore.collection('users').doc(uid).collection('joinedRooms').doc(code).get()
  if (!joinedSnapshot.exists) {
    logRejectionWarn('not_a_member', code, uid)
    if (roomData.visibility === 'private') {
      throw createError('not_a_member', 'This room is private and your account has not joined it.')
    }
    throw createError('not_a_member', 'This room is not in your account. Add it before joining.')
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
  return 'You have been removed from the room.'
}

function presenceTimerKey(uid, connectionId) {
  return JSON.stringify([uid, connectionId])
}

function clearPresenceDisconnectTimers(room, uid, connectionId = null) {
  for (const [key, entry] of room.presenceDisconnectTimers) {
    if (entry.uid !== uid || (connectionId && entry.connectionId !== connectionId)) continue
    clearTimeout(entry.timer)
    room.presenceDisconnectTimers.delete(key)
  }
}

function getJoinedChatSocket(socket, roomId) {
  const room = socket.data.chatRoomState
  const code = socket.data.chatRoomCode
  const uid = socket.data.uid
  if (
    !room ||
    !code ||
    code !== room.code ||
    room.userSockets.get(uid)?.id !== socket.id ||
    typeof roomId !== 'string' ||
    roomId !== code
  ) return null
  return { room, code, uid }
}

function broadcastTypingStopped(room, socket, uid) {
  if (!room || !socket || !uid || room.userSockets.get(uid)?.id !== socket.id) return
  try {
    socket.to(room.code).emit('user-stopped-typing', { uid })
  } catch { /* Typing state is ephemeral; cleanup must not affect chat. */ }
}

function disconnectUser(room, uid, reason, expectedSocketId) {
  const socket = room.userSockets.get(uid)
  if (!socket || socket.id !== expectedSocketId) return
  broadcastTypingStopped(room, socket, uid)
  socket.emit('chat:forced-leave', { reason, message: forcedLeaveMessage(reason) })
  room.userSockets.delete(uid)
  socket.data.chatRoomCode = null
  socket.data.chatForcedLeave = true
  trackSocketLeft(uid, socket, room.log)
  room.profileCache.delete(uid)
  room.profilePromises.delete(uid)
  setTimeout(() => socket.disconnect(true), 50).unref?.()
  if (room.userSockets.size === 0) handleLastMemberLeft(room)
}

function handlePresenceUpdate(room, value) {
  room.presenceSnapshot = value || {}
  for (const [uid, socket] of room.userSockets) {
    if (Object.prototype.hasOwnProperty.call(room.presenceSnapshot, uid)) {
      clearPresenceDisconnectTimers(room, uid)
      continue
    }
    const connectionId = socket.id
    const key = presenceTimerKey(uid, connectionId)
    if (room.presenceDisconnectTimers.has(key)) continue
    const entry = { uid, connectionId, timer: null }
    entry.timer = setTimeout(async () => {
      try {
        if (room.presenceDisconnectTimers.get(key) !== entry) return
        room.presenceDisconnectTimers.delete(key)
        if (Object.prototype.hasOwnProperty.call(room.presenceSnapshot || {}, uid)) return
        const current = room.userSockets.get(uid)
        if (!current || current.id !== connectionId) return
        const currentMember = await room.realtimeDatabase.ref(`roomMembers/${room.code}/${uid}`).get()
        if (currentMember.exists()) {
          room.presenceSnapshot = { ...(room.presenceSnapshot || {}), [uid]: currentMember.val() }
          return
        }
        const reason = await classifyPresenceRemoval(room)
        if (Object.prototype.hasOwnProperty.call(room.presenceSnapshot || {}, uid)) return
        const latestMember = await room.realtimeDatabase.ref(`roomMembers/${room.code}/${uid}`).get()
        if (latestMember.exists()) {
          room.presenceSnapshot = { ...(room.presenceSnapshot || {}), [uid]: latestMember.val() }
          return
        }
        disconnectUser(room, uid, reason, connectionId)
      } catch (error) {
        room.log(`Could not complete the presence grace check for ${uid} in room ${room.code}.`, error)
      }
    }, PRESENCE_GRACE_PERIOD_MS)
    entry.timer.unref?.()
    room.presenceDisconnectTimers.set(key, entry)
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
    try {
      if (room.userSockets.size > 0 || Object.keys(room.presenceSnapshot || {}).length > 0) return
      await flushRoom(room)
      if (room.userSockets.size > 0 || Object.keys(room.presenceSnapshot || {}).length > 0) return
      if (room.buffer?.messages.length || room.queuedBatches.length > 0 || room.queuedBatchDeletes.length > 0 || room.flushPromise || room.pendingSavedMutations.size > 0) {
        scheduleRoomCleanup(room, rooms, log)
        return
      }
      if (room.retryTimer) clearTimeout(room.retryTimer)
      if (room.flushTimer) clearTimeout(room.flushTimer)
      for (const entry of room.presenceDisconnectTimers.values()) clearTimeout(entry.timer)
      room.presenceDisconnectTimers.clear()
      room.presenceUnsubscribe?.()
      room.presenceUnsubscribe = null
      room.io?.reactionServer?.cleanupRoom(room.code)
      rooms.delete(room.code)
      log(`Cleared inactive chat room ${room.code}.`)
    } catch (error) {
      log(`Could not clean inactive chat room ${room.code}.`, error)
      if (room.userSockets.size === 0 && Object.keys(room.presenceSnapshot || {}).length === 0) scheduleRoomCleanup(room, rooms, log)
    }
  }, ROOM_MEMORY_CLEANUP_DELAY_MS)
  room.cleanupTimer.unref?.()
}

function handleLastMemberLeft(room) {
  if (room.userSockets.size > 0 || room.isDeleting) return
  if (room.cleanupTimer) clearTimeout(room.cleanupTimer)
  room.cleanupTimer = null
  void flushRoom(room).catch((error) => room.log(`Could not flush chat room ${room.code} after its last member left.`, error))
  scheduleRoomCleanup(room, room.io.chatRooms, room.log)
}

function removeSocketFromRoom(socket, { suppressLastLeave = false } = {}) {
  socket.server?.reactionServer?.cleanupSocket(socket)
  const code = socket.data.chatRoomCode
  if (!code) return
  const room = socket.data.chatRoomState
  const uid = socket.data.uid
  if (room) broadcastTypingStopped(room, socket, uid)
  socket.data.chatRoomCode = null
  socket.leave(code)
  if (uid) trackSocketLeft(uid, socket, room?.log)
  if (!room) return
  clearPresenceDisconnectTimers(room, uid, socket.id)
  if (room.userSockets.get(uid)?.id === socket.id) {
    room.userSockets.delete(uid)
    room.profileCache.delete(uid)
    room.profilePromises.delete(uid)
  }
  if (!suppressLastLeave && room.userSockets.size === 0) handleLastMemberLeft(room)
}

function normalizeRoomCode(value) {
  const normalized = String(value || '').trim()
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(normalized)) {
    throw createError('room_not_found', 'The room code is invalid.')
  }
  return normalized
}

export function createChatServer({
  io,
  firestore,
  realtimeDatabase,
  removePlaybackMember = () => false,
  removeLiveKitParticipant = async () => {},
  log = console.error,
}) {
  const rooms = new Map()
  const completedDeleteOperations = new Map()
  let savedBatchMutationWriteDay = new Date().toISOString().slice(0, 10)
  let savedBatchMutationWritesToday = 0
  io.chatRooms = rooms
  const reactionServer = createReactionServer({ io, log })
  io.reactionServer = reactionServer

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

  const verifyJoinedSocket = (socket) => {
    const room = socket.data.chatRoomState
    const code = socket.data.chatRoomCode
    const uid = socket.data.uid
    if (
      !code ||
      !room ||
      room.userSockets.get(uid)?.id !== socket.id ||
      socket.data.chatRoomState !== room
    ) {
      throw createError('not-joined', 'Join this room before using chat.')
    }
    if (room.isDeleting) throw createError('room-deleting', 'This room is being deleted.')
    if (!Object.prototype.hasOwnProperty.call(room.presenceSnapshot || {}, uid)) {
      throw createError('not-in-room', 'Your room presence is no longer active.')
    }
    return { room, code, uid }
  }

  const getRoomDataForAction = async (code) => {
    const reference = firestore.collection('roomCodes').doc(code)
    const snapshot = await reference.get()
    if (!snapshot.exists) throw createError('room-not-found', 'This room could not be found.')
    return { reference, data: snapshot.data() || {} }
  }

  const getCanonicalRoomDataForAction = async (code) => {
    const { data: mirrorData } = await getRoomDataForAction(code)
    const ownerUid = mirrorData.ownerUid || mirrorData.uid
    const roomId = mirrorData.roomId || mirrorData.id
    if (!ownerUid || !roomId || (mirrorData.uid && mirrorData.uid !== ownerUid)) {
      throw createError('room-role-unavailable', 'The room permissions could not be verified.')
    }

    const reference = firestore.collection('users').doc(ownerUid).collection('rooms').doc(roomId)
    const snapshot = await reference.get()
    if (!snapshot.exists) {
      throw createError('room-role-unavailable', 'The room permissions could not be verified.')
    }
    const data = snapshot.data() || {}
    const storedOwnerUid = data.ownerUid || data.uid
    if ((storedOwnerUid && storedOwnerUid !== ownerUid) || (data.roomCode && data.roomCode !== code)) {
      throw createError('room-role-unavailable', 'The room permissions could not be verified.')
    }
    return { reference, data: { ...data, ownerUid } }
  }

  const roleForUser = (uid, roomData) => {
    const ownerUid = roomData.ownerUid || roomData.uid
    if (ownerUid === uid) return { isOwner: true, isAdmin: true, isModerator: true }
    const admins = Array.isArray(roomData.admins) ? roomData.admins : []
    const isAdmin = admins.includes(uid)
    return { isOwner: false, isAdmin, isModerator: isAdmin }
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
      cacheHistoryBatch(room, pending.batchId, dataToWrite)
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
    let current = localBatchData(room, cursor.batchId)
    if (!current) {
      const currentSnapshot = await batches.doc(cursor.batchId).get()
      if (!currentSnapshot.exists) return { messages: [], cursor: null, hasOlder: false }
      current = {
        id: cursor.batchId,
        data: cacheHistoryBatch(room, cursor.batchId, currentSnapshot.data() || {}),
        source: 'cached',
      }
    }

    const olderInCurrent = (current.data.messages || [])
      .filter((message) => Number(parseMessageId(message.id)?.ordinal) < Number(cursor.ordinal))
      .sort((left, right) => Number(parseMessageId(right.id)?.ordinal) - Number(parseMessageId(left.id)?.ordinal))
    const olderMessages = [...olderInCurrent]
    let afterTime = Number(current.data.lastServerTimeMs) || 0
    let afterBatchId = cursor.batchId
    while (olderMessages.length < HISTORY_PAGE_SIZE) {
      const query = batches.orderBy('lastServerTimeMs', 'desc').orderBy(FieldPath.documentId(), 'desc')
        .startAfter(afterTime, afterBatchId).limit(1)
      const querySnapshot = await query.get()
      if (querySnapshot.empty) break
      const batchDoc = querySnapshot.docs[0]
      const localBatch = localBatchData(room, batchDoc.id)
      const batchData = localBatch?.data || cacheHistoryBatch(room, batchDoc.id, batchDoc.data() || {})
      const batchMessages = (batchData.messages || []).slice().sort((left, right) =>
        Number(parseMessageId(right.id)?.ordinal) - Number(parseMessageId(left.id)?.ordinal),
      )
      olderMessages.push(...batchMessages)
      afterTime = Number(batchData.lastServerTimeMs) || Number(batchDoc.get('lastServerTimeMs')) || 0
      afterBatchId = batchDoc.id
    }

    olderMessages.sort((left, right) =>
      Number(right.serverTimeMs) - Number(left.serverTimeMs) || right.id.localeCompare(left.id),
    )
    const pageDescending = olderMessages.slice(0, HISTORY_PAGE_SIZE)
    const messages = pageDescending.reverse()
    const pageHasOlder = olderMessages.length >= HISTORY_PAGE_SIZE
    return {
      messages,
      cursor: parseMessageId(messages[0]?.id),
      hasOlder: Boolean(messages.length && pageHasOlder),
    }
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
        // Retry the presence check to handle the race where the browser is
        // still writing its roomMembers entry (slower in production).
        const PRESENCE_CHECK_RETRIES = 5
        const PRESENCE_CHECK_DELAY_MS = 1000
        let memberExists = false
        for (let attempt = 0; attempt < PRESENCE_CHECK_RETRIES; attempt++) {
          const memberSnapshot = await realtimeDatabase.ref(`roomMembers/${code}/${uid}`).get()
          if (memberSnapshot.exists()) {
            memberExists = true
            break
          }
          if (attempt < PRESENCE_CHECK_RETRIES - 1) {
            await new Promise((resolve) => setTimeout(resolve, PRESENCE_CHECK_DELAY_MS))
          }
        }
        if (!memberExists) {
          logRejectionWarn('not_a_member', code, uid)
          throw createError('not_a_member', 'Your room presence is not active. Rejoin the room and try again.')
        }
        const membersSnapshot = await realtimeDatabase.ref(`roomMembers/${code}`).get()
        const currentMembers = membersSnapshot.val() || {}
        if (!Object.prototype.hasOwnProperty.call(currentMembers, uid)) {
          logRejectionWarn('not_a_member', code, uid)
          throw createError('not_a_member', 'Your room presence is no longer active.')
        }
        const presentMemberCount = Object.keys(currentMembers).length
        if (presentMemberCount > (Number(roomData.maxMembers) || 10)) {
          throw createError('room-full', 'This room has reached its member limit.')
        }

        const room = ensureRoom(code)
        if (room.isDeleting) throw createError('room-deleting', 'This room is being deleted.')
        room.presenceSnapshot = {
          ...(room.presenceSnapshot || {}),
          [uid]: currentMembers[uid],
        }
        clearPresenceDisconnectTimers(room, uid)
        const configuredIntervalSeconds = roomData[SLOW_MODE_SECONDS_FIELD]
        room.slowModeIntervalSeconds = configuredIntervalSeconds !== undefined && configuredIntervalSeconds !== null
          ? normalizeSlowModeSeconds(configuredIntervalSeconds)
          : normalizeSlowModeSeconds(roomData[LEGACY_SLOW_MODE_MS_FIELD], DEFAULT_SLOW_MODE_INTERVAL_SECONDS, true)
        joiningRoom = room
        const existing = room.userSockets.get(uid)
        if (existing && existing.id !== socket.id) {
          clearPresenceDisconnectTimers(room, uid)
          broadcastTypingStopped(room, existing, uid)
          existing.emit('chat:forced-leave', {
            reason: 'taken-over',
            message: forcedLeaveMessage('taken-over'),
          })
          existing.data.chatForcedLeave = true
          existing.data.chatRoomCode = null
          existing.leave(code)
          room.userSockets.delete(uid)
          trackSocketLeft(uid, existing, log)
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
        socket.data.profile = profile
        trackSocketJoined(uid, socket, firestore, io, rooms, log)
        room.profileCache.set(uid, profile)

        const neededUids = new Set()
        for (const msg of history) {
          if (msg.senderUid && (!msg.name || !msg.avatar || !msg.username)) {
            neededUids.add(msg.senderUid)
          }
        }
        for (const memberUid of room.userSockets.keys()) {
          neededUids.add(memberUid)
        }
        neededUids.add(uid)

        const profiles = {}
        await Promise.all(
          Array.from(neededUids).map(async (targetUid) => {
            try {
              const p = await getUserProfile(firestore, targetUid, log)
              if (p) profiles[targetUid] = p
            } catch (err) {
              if (CHAT_DEBUG) log(`[chat] Failed to resolve profile for ${targetUid}: ${err?.message || err}`)
            }
          })
        )

        if (!socket.data.knownProfileUids) {
          socket.data.knownProfileUids = new Set()
        }
        for (const u of Object.keys(profiles)) {
          socket.data.knownProfileUids.add(u)
        }

        socket.emit('chat:profiles', profiles)

        const lastSentAt = room.lastSentAtByUser.get(uid) || 0
        const cooldownRemainingMs = lastSentAt
          ? Math.max(0, room.slowModeIntervalSeconds * 1000 - (Date.now() - lastSentAt))
          : 0
        acknowledge({
          ok: true,
          history,
          historyCursor: room.historyOlderCursor,
          hasOlder: room.hasOlderHistory,
          slowModeIntervalSeconds: room.slowModeIntervalSeconds,
          cooldownRemainingMs,
          deliveryStreamId: room.deliveryStreamId,
          room: { code },
          clientTempIdPrefix: room.clientTempIdPrefix,
          profiles,
        })
        for (const receipt of room.deliveryReceipts.values()) {
          if (receipt.recipientUids.has(uid) && !receipt.ackedUids.has(uid)) {
            if (receipt.senderUid && !socket.data.knownProfileUids.has(receipt.senderUid)) {
              try {
                const sp = await getUserProfile(firestore, receipt.senderUid, log)
                if (sp) {
                  socket.emit('chat:profiles', { [receipt.senderUid]: sp })
                  socket.data.knownProfileUids.add(receipt.senderUid)
                }
              } catch {}
            }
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
        const reasonCode = error?.code || 'server_error'
        if (reasonCode === 'room_not_found') {
          logRejectionWarn('room_not_found', payload?.roomCode || 'none', socket.data.uid)
        } else if (reasonCode !== 'not_a_member' && reasonCode !== 'room-full') {
          logRejectionWarn('firebase_admin_error', payload?.roomCode || 'none', socket.data.uid, error?.message)
        }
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

        const messageType = payload?.type || 'text'
        if (messageType !== 'text' && messageType !== 'gif') {
          throw createError('invalid-message-type', 'This message type is not supported.')
        }
        const gifUrl = messageType === 'gif' ? validateGifUrl(payload?.gifUrl) : null
        const text = messageType === 'gif' ? '' : cleanText(payload?.text)
        const now = Math.max(Date.now(), room.lastServerTimeMs + 1)
        const lastSentAt = room.lastSentAtByUser.get(uid) || 0
        const retryAfterMs = lastSentAt
          ? Math.max(0, room.slowModeIntervalSeconds * 1000 - (now - lastSentAt))
          : 0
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
          text,
          serverTimeMs: now,
          clientTempId,
          ...(messageType === 'gif' ? { type: 'gif', gifUrl } : {}),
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
        buffer.revision += 1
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
        acknowledge({ ok: true, message, sequence, cooldownUntilMs: now + room.slowModeIntervalSeconds * 1000 })

        const senderProfile = { name: profile.name, username: profile.username, avatar: profile.avatar }
        for (const memberSocket of room.userSockets.values()) {
          if (!memberSocket.data.knownProfileUids) {
            memberSocket.data.knownProfileUids = new Set()
          }
          if (!memberSocket.data.knownProfileUids.has(uid)) {
            memberSocket.emit('chat:profiles', { [uid]: senderProfile })
            memberSocket.data.knownProfileUids.add(uid)
          }
        }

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

    socket.on('chat:get-profiles', async (payload, acknowledge = () => {}) => {
      try {
        await verifyJoinedSocket(socket)
        const rawUids = payload?.uids
        if (!Array.isArray(rawUids)) {
          acknowledge({ ok: false, code: 'invalid-request', message: 'uids must be an array.' })
          return
        }
        const uids = rawUids
          .filter((u) => typeof u === 'string' && u.length > 0 && u.length <= 128)
          .slice(0, 100)

        const profiles = {}
        await Promise.all(
          uids.map(async (targetUid) => {
            try {
              const prof = await getUserProfile(firestore, targetUid, log)
              if (prof) profiles[targetUid] = prof
            } catch (err) {
              if (CHAT_DEBUG) log(`[chat] Failed to resolve profile for ${targetUid}: ${err?.message || err}`)
            }
          })
        )

        if (!socket.data.knownProfileUids) {
          socket.data.knownProfileUids = new Set()
        }
        for (const u of Object.keys(profiles)) {
          socket.data.knownProfileUids.add(u)
        }

        socket.emit('chat:profiles', profiles)
        acknowledge({ ok: true, profiles })
      } catch (error) {
        acknowledge(errorPayload(error))
      }
    })

    socket.on('chat:slow-mode', async (payload, acknowledge = () => {}) => {
      try {
        const { room, code, uid } = await verifyJoinedSocket(socket)
        const { reference } = await getRoomDataForAction(code)
        const { data } = await getCanonicalRoomDataForAction(code)
        const role = roleForUser(uid, data)
        if (!role.isModerator) throw createError('not-authorized', 'Only the owner or admins can change slow mode.')
        const intervalSeconds = Number(payload?.intervalSeconds)
        if (!SLOW_MODE_INTERVALS_SECONDS.includes(intervalSeconds)) {
          throw createError('invalid-slow-mode', 'Choose one of the available slow-mode limits.')
        }
        try {
          await reference.update({ [SLOW_MODE_SECONDS_FIELD]: intervalSeconds })
        } catch (error) {
          throw createError('slow-mode-save-failed', 'Slow mode could not be saved. Please try again.', { cause: error })
        }
        room.slowModeIntervalSeconds = intervalSeconds
        io.to(code).emit('chat:slow-mode', { intervalSeconds })
        acknowledge({ ok: true, intervalSeconds })
      } catch (error) {
        acknowledge(errorPayload(error))
      }
    })

    socket.on('chat:close-room', async (payload, acknowledge = () => {}) => {
      try {
        const { room, code, uid } = await verifyJoinedSocket(socket)
        const requestedCode = normalizeRoomCode(payload?.roomCode)
        if (requestedCode !== code) throw createError('invalid-room-code', 'The room code is invalid.')
        const { data } = await getCanonicalRoomDataForAction(code)
        const role = roleForUser(uid, data)
        if (!role.isModerator) throw createError('not-authorized', 'Only the owner or admins can close the room.')
        await realtimeDatabase.ref(`roomShutdown/${code}`).set(Date.now())
        acknowledge({ ok: true })
      } catch (error) {
        acknowledge(errorPayload(error))
      }
    })

    socket.on('room:remove-member', async (payload, acknowledge = () => {}) => {
      try {
        const { room, code, uid } = await verifyJoinedSocket(socket)
        const requestedCode = normalizeRoomCode(payload?.roomCode)
        if (requestedCode !== code) throw createError('invalid-room-code', 'The room code is invalid.')
        const targetUid = typeof payload?.targetUid === 'string' ? payload.targetUid.trim() : ''
        if (!targetUid || targetUid.length > 128) {
          throw createError('invalid-request', 'Choose a valid room member to remove.')
        }
        if (targetUid === uid) throw createError('not-authorized', 'You cannot remove yourself from the room.')

        const { data } = await getCanonicalRoomDataForAction(code)
        const ownerUid = data.ownerUid
        const requesterRole = roleForUser(uid, data)
        if (!requesterRole.isOwner && !requesterRole.isAdmin) {
          throw createError('not-authorized', 'Only the owner or admins can remove room members.')
        }
        if (targetUid === ownerUid) throw createError('not-authorized', 'The room owner cannot be removed.')

        const targetPresenceRef = realtimeDatabase.ref(`roomMembers/${code}/${targetUid}`)
        const targetPresenceSnapshot = await targetPresenceRef.get()
        if (!targetPresenceSnapshot.exists()) {
          throw createError('not-in-room', 'This member is no longer in the room.')
        }
        if (!requesterRole.isOwner) {
          const admins = Array.isArray(data.admins) ? data.admins : []
          const targetIsAdmin = admins.includes(targetUid)
          if (targetIsAdmin) throw createError('not-authorized', 'Admins can remove members only.')
        }

        await removeLiveKitParticipant(code, targetUid)
        await targetPresenceRef.remove()

        const nextPresence = { ...(room.presenceSnapshot || {}) }
        delete nextPresence[targetUid]
        room.presenceSnapshot = nextPresence
        clearPresenceDisconnectTimers(room, targetUid)
        room.profileCache.delete(targetUid)
        room.profilePromises.delete(targetUid)

        try {
          removePlaybackMember(code, targetUid)
        } catch (error) {
          room.log(`Could not immediately clear playback for removed member ${targetUid} in room ${code}.`, error)
        }

        const targetSocket = room.userSockets.get(targetUid)
        if (targetSocket) {
          disconnectUser(room, targetUid, 'removed', targetSocket.id)
          targetSocket.leave(code)
          targetSocket.data.chatRoomState = null
        }

        acknowledge({ ok: true })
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
          const { data: roomData } = await getCanonicalRoomDataForAction(code)
          if (room.isDeleting) throw createError('room-deleting', 'This room is being deleted.')
          const role = roleForUser(uid, roomData)
          let located = findLocalMessage(room, parsed.batchId, payload.messageId)
          if (located?.source === 'queued') {
            if (room.flushPromise) await room.flushPromise
            located = findLocalMessage(room, parsed.batchId, payload.messageId)
          }
          let current = located?.message
          let savedBatch = null
          if (!current) {
            let batchData = room.historyBatchCache.get(parsed.batchId) || null
            if (!batchData) {
              const ref = firestore.collection('roomCodes').doc(code).collection('chatBatches').doc(parsed.batchId)
              const snapshot = await ref.get()
              if (!snapshot.exists) throw createError('message-not-found', 'This message could not be found.')
              batchData = cacheHistoryBatch(room, parsed.batchId, snapshot.data() || {})
            }
            savedBatch = {
              id: parsed.batchId,
              data: batchData,
            }
            current = savedBatch.data.messages.find((message) => message.id === payload.messageId)
            if (!current) throw createError('message-not-found', 'This message could not be found.')
          }

          const isOwn = current.senderUid === uid
          const isModeratorDelete = type === 'delete' && role.isModerator
          const isModerating = isModeratorDelete && !isOwn
          if (type === 'edit' && !isOwn) throw createError('not-your-message', 'You can edit only your own messages.')
          if (type === 'edit' && current.type === 'gif') throw createError('message-not-editable', 'GIF messages cannot be edited.')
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
            const buffer = room.buffer
            if (type === 'delete') {
              const hadPersistRequest = buffer.persistRequested
              located.data.messages.splice(located.data.messages.findIndex((message) => message.id === current.id), 1)
              buffer.estimatedBytes = located.data.messages.reduce((sum, message) => sum + messageBytes(message), 0)
              buffer.revision += 1
              buffer.persistRequested = true
              if (!buffer.messages.length) {
                if (buffer.persistedRevision > 0 || hadPersistRequest) queueBatchDelete(room, buffer.id)
                room.historyBatchCache.delete(buffer.id)
                room.buffer = null
                void flushQueuedBatches(room)
              } else {
                void flushQueuedBatches(room)
              }
            } else {
              Object.assign(current, apply(current))
              buffer.estimatedBytes = buffer.messages.reduce((sum, message) => sum + messageBytes(message), 0)
              buffer.revision += 1
              buffer.persistRequested = true
              void flushQueuedBatches(room)
            }
          } else if (located?.source === 'queued') {
            if (type === 'delete') located.data.messages.splice(located.data.messages.findIndex((message) => message.id === current.id), 1)
            else Object.assign(current, apply(current))
            refreshBatchRanges(located)
            cacheHistoryBatch(room, parsed.batchId, located.data)
          } else if (located?.source === 'saved-pending') {
            if (located.pending.writing) located.pending.dirtyDuringWrite = true
            const index = located.data.messages.findIndex((message) => message.id === current.id)
            if (type === 'delete') located.data.messages.splice(index, 1)
            else Object.assign(located.data.messages[index], apply(current))
            refreshBatchRanges(located)
            cacheHistoryBatch(room, parsed.batchId, located.data)
            persistence = new Promise((resolve) => located.pending.waiters.push(resolve))
            scheduleSavedMutationFlush(room, located.pending)
          } else {
            persistence = queueSavedBatchMutation(
              room,
              parsed.batchId,
              { type, messageId: current.id, apply },
              savedBatch?.data || located?.data,
            )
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
        const { reference } = await getRoomDataForAction(code)
        const { data } = await getCanonicalRoomDataForAction(code)
        if (data.ownerUid !== uid) throw createError('not-authorized', 'Only the room owner can delete this room.')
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
            broadcastTypingStopped(room, memberSocket, memberUid)
            memberSocket.emit('chat:forced-leave', { reason: 'room-deleted', message: forcedLeaveMessage('room-deleted') })
            memberSocket.data.chatRoomCode = null
            memberSocket.data.chatForcedLeave = true
            memberSocket.leave(code)
            trackSocketLeft(memberUid, memberSocket, log)
            if (memberSocket === requestingMemberSocket) {
              memberSocket.data.chatRoomState = null
              setTimeout(() => memberSocket.disconnect(true), 15_000).unref?.()
            } else setTimeout(() => memberSocket.disconnect(true), 50).unref?.()
            room.userSockets.delete(memberUid)
          }
          for (const entry of room.presenceDisconnectTimers.values()) clearTimeout(entry.timer)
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
          room.queuedBatchDeletes = []
          room.pendingSavedMutations.clear()
          room.messages = []
          room.historyBatchCache.clear()
          room.clientMessageCache.clear()
          room.deliveryReceipts.clear()
          rooms.delete(code)
          reactionServer.cleanupRoom(code)
          completedDeleteOperations.set(`${code}:${uid}:${operationId}`, { expiresAt: Date.now() + DELETE_OPERATION_CACHE_MS })
          const success = { ok: true }
          acknowledge(success)
          for (const resolve of room.deletionWaiters.splice(0)) resolve(success)
        } catch (error) {
          room.isDeleting = false
          room.deleteOperationId = null
          if (room.buffer?.messages.length) scheduleBufferFlush(room)
          if (room.queuedBatches.length || room.queuedBatchDeletes.length) void flushQueuedBatches(room)
          for (const pending of room.pendingSavedMutations.values()) scheduleSavedMutationFlush(room, pending)
          const failure = errorPayload(createError('room-cleanup-failed', 'Chat cleanup did not finish. The room was not deleted. Please retry.', { cause: error }))
          for (const resolve of room.deletionWaiters.splice(0)) resolve(failure)
          acknowledge(failure)
        }
      } catch (error) {
        acknowledge(errorPayload(error))
      }
    })

    socket.on('reaction:send', (payload) => {
      reactionServer.handleReactionSend(socket, payload)
    })

    socket.on('typing', (payload) => {
      try {
        const joined = getJoinedChatSocket(socket, payload?.roomId)
        if (!joined) return
        const profile = socket.data?.profile || joined.room.profileCache.get(joined.uid) || globalProfileCache.get(joined.uid)
        if (!profile) return
        socket.to(joined.code).emit('user-typing', {
          uid: joined.uid,
          name: profile.name,
          avatar: profile.avatar,
        })
      } catch { /* Typing notifications must not interrupt other chat traffic. */ }
    })

    socket.on('stop-typing', (payload) => {
      try {
        const joined = getJoinedChatSocket(socket, payload?.roomId)
        if (!joined) return
        broadcastTypingStopped(joined.room, socket, joined.uid)
      } catch { /* Typing notifications must not interrupt other chat traffic. */ }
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
        if (room.buffer?.messages.length || room.queuedBatches.length || room.queuedBatchDeletes.length || room.flushPromise || room.pendingSavedMutations.size) {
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
      for (const entry of room.presenceDisconnectTimers.values()) clearTimeout(entry.timer)
      room.presenceDisconnectTimers.clear()
      if (room.cleanupTimer) clearTimeout(room.cleanupTimer)
      room.cleanupTimer = null
    }
    stopProfileListeners()
    reactionServer.destroy()
  }

  return { rooms, flushAllRooms, stopPresenceListeners, stopProfileListeners }
}

export const CHAT_SERVER_CONSTANTS = Object.freeze({
  MESSAGE_LIMIT,
  BATCH_MESSAGE_LIMIT,
  BATCH_ESTIMATED_BYTE_LIMIT,
  BATCH_SAVE_INTERVAL_MS,
  PRESENCE_GRACE_PERIOD_MS,
  ROOM_MEMORY_CLEANUP_DELAY_MS,
  DEFAULT_SLOW_MODE_INTERVAL_SECONDS,
  SERVER_MESSAGE_TIMEOUT_MS,
})
