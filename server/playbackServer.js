// Local file sync playback server.
// Holds official playback state in memory per room. Membership is confirmed
// against the existing Realtime Database member list only — no Firestore use.

const CONTROL_USER_BURST_LIMIT = 10
const CONTROL_USER_RATE_PER_SECOND = 5
const CONTROL_ROOM_RATE_PER_SECOND = 20
const FILE_SELECT_MIN_INTERVAL_MS = 500
const FILE_SELECT_WINDOW_MS = 60_000
const FILE_SELECT_WINDOW_LIMIT = 8
const MAX_FILE_NAME_LENGTH = 255
const MAX_DURATION_SECONDS = 24 * 60 * 60
const MAX_SKIP_SECONDS = 60
const MAX_CLOCK_SYNC_PAYLOAD_BYTES = 64
const SPEED_STEPS = Object.freeze([0.5, 0.75, 1, 1.25, 1.5, 2, 3])
const ALLOWED_EXTENSIONS = Object.freeze([
  'mp4', 'm4v', 'webm', 'ogg', 'ogv', 'mov', 'mkv', 'avi', 'mpg', 'mpeg', '3gp', 'ts', 'wmv', 'flv',
])
const ROOM_MEMORY_CLEANUP_DELAY_MS = 30_000
const PRESENCE_GRACE_PERIOD_MS = 10_000
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f]/g
import { logRejectionWarn } from './diagnostics.js'

const CHAT_DEBUG = process.env.CHAT_DEBUG === 'true' || process.env.CHAT_DEBUG === '1'

export const PLAYBACK_SERVER_CONSTANTS = Object.freeze({
  CONTROL_USER_BURST_LIMIT,
  CONTROL_USER_RATE_PER_SECOND,
  CONTROL_ROOM_RATE_PER_SECOND,
  SPEED_STEPS,
})

function createError(code, message, extra = {}) {
  return Object.assign(new Error(message), { code, ...extra })
}

function errorPayload(error) {
  return {
    ok: false,
    code: error?.code || 'playback-error',
    message: error?.message || 'The playback request could not be completed.',
    ...(Number.isFinite(error?.retryAfterMs) ? { retryAfterMs: error.retryAfterMs } : {}),
  }
}

function normalizeRoomCode(value) {
  const normalized = String(value || '').trim()
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(normalized)) {
    throw createError('room_not_found', 'The room code is invalid.')
  }
  return normalized
}

function cleanFileName(value) {
  if (typeof value !== 'string') throw createError('invalid-file', 'A video file name is required.')
  const name = value.replace(CONTROL_CHARACTERS, '').trim()
  if (!name) throw createError('invalid-file', 'A video file name is required.')
  if (name.length > MAX_FILE_NAME_LENGTH) {
    throw createError('invalid-file', `File names can contain up to ${MAX_FILE_NAME_LENGTH} characters.`)
  }
  return name.normalize('NFC')
}

function fileExtensionOf(name) {
  const dot = name.lastIndexOf('.')
  if (dot <= 0 || dot === name.length - 1) return ''
  return name.slice(dot + 1).toLowerCase()
}

// Duration is stored for seek validation only — it never affects match status.
function normalizeDurationValue(value) {
  if (value === null || value === undefined) return null
  const duration = Number(value)
  if (!Number.isFinite(duration) || duration <= 0 || duration > MAX_DURATION_SECONDS) return null
  return duration
}

function durationValueOf(file) {
  return normalizeDurationValue(file?.duration)
}

function validateSpeed(value) {
  const speed = Number(value)
  if (!SPEED_STEPS.includes(speed)) {
    throw createError('invalid-speed', 'Choose one of the available playback speeds.')
  }
  return speed
}

function validatePosition(value, duration) {
  const position = Number(value)
  if (!Number.isFinite(position) || position < 0) {
    throw createError('invalid-position', 'The position is outside the video.')
  }
  if (duration != null && position > duration) {
    throw createError('invalid-position', 'The position is outside the video.')
  }
  return position
}

function validateSkipSeconds(value) {
  const seconds = Number(value)
  if (!Number.isFinite(seconds) || seconds === 0 || Math.abs(seconds) > MAX_SKIP_SECONDS) {
    throw createError('invalid-skip', 'The skip amount is too large.')
  }
  return seconds
}

function hasMember(snapshot, uid) {
  return Boolean(snapshot && typeof snapshot === 'object' && Object.prototype.hasOwnProperty.call(snapshot, uid))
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

function hasPresenceDisconnectTimer(room, uid) {
  for (const entry of room.presenceDisconnectTimers.values()) {
    if (entry.uid === uid) return true
  }
  return false
}

function memberNameOf(snapshot, uid) {
  const entry = snapshot?.[uid]
  if (!entry || typeof entry !== 'object') return 'Someone'
  const connection = Object.values(entry).find((item) => item && typeof item === 'object')
  const name = String(connection?.n || connection?.u || '').trim()
  return name ? name.slice(0, 100) : 'Someone'
}

function matchesOf(room) {
  const matches = {}
  for (const [uid, status] of room.matchStatusByUid) matches[uid] = status
  return matches
}

function filePayloadOf(room) {
  if (!room.file) return null
  return { name: room.file.name, extension: room.file.extension, duration: room.file.duration }
}

function playbackPayloadOf(room) {
  if (!room.file) return null
  return {
    playing: room.playing,
    position: room.position,
    speed: room.speed,
    updatedAt: room.updatedAt,
    updatedByUid: room.updatedByUid,
    updatedByName: room.updatedByName,
    file: filePayloadOf(room),
  }
}

function effectivePositionOf(room, now) {
  if (!room.playing) return room.position
  const elapsedSeconds = Math.max(0, (now - room.updatedAt) / 1000)
  const duration = durationValueOf(room.file)
  const target = room.position + elapsedSeconds * room.speed
  return duration != null ? Math.min(duration, target) : target
}

function createPlaybackRoom(code, realtimeDatabase, io, log) {
  return {
    code,
    realtimeDatabase,
    io,
    log,
    socketsByUid: new Map(),
    presenceDisconnectTimers: new Map(),
    memberSnapshot: null,
    membersUnsubscribe: null,
    file: null,
    playing: false,
    position: 0,
    speed: 1,
    updatedAt: 0,
    updatedByUid: null,
    updatedByName: null,
    matchStatusByUid: new Map(),
    controlBucketsByUid: new Map(),
    controlBucket: null,
    fileSelectTimesByUid: new Map(),
    cleanupTimer: null,
  }
}

function channelOf(code) {
  return `playback:${code}`
}

export function createPlaybackServer({ io, realtimeDatabase, log = console.error }) {
  const rooms = new Map()
  const publishFileState = (room) => {
    room.io.to(channelOf(room.code)).emit('file:state', {
      file: filePayloadOf(room),
      matches: matchesOf(room),
      updatedByUid: room.updatedByUid,
      updatedByName: room.updatedByName,
      serverTimeMs: Date.now(),
    })
  }
  const clearRoomPlaybackState = (room) => {
    const hadState = Boolean(room.file)
      || room.playing
      || room.position !== 0
      || room.speed !== 1
      || room.updatedAt !== 0
      || room.updatedByUid !== null
      || room.updatedByName !== null
      || room.matchStatusByUid.size > 0
    room.file = null
    room.playing = false
    room.position = 0
    room.speed = 1
    room.updatedAt = 0
    room.updatedByUid = null
    room.updatedByName = null
    room.matchStatusByUid.clear()
    return hadState
  }

  // Lives inside this closure because the member-list callback must reach
  // removePlaybackSocket and the room map when a member disappears.
  const attachPlaybackMemberWatcher = (room) => {
    if (room.membersUnsubscribe) return
    const reference = realtimeDatabase.ref(`roomMembers/${room.code}`)
    const onValue = (snapshot) => {
      room.memberSnapshot = snapshot.val() || {}
      if (Object.keys(room.memberSnapshot).length === 0 && clearRoomPlaybackState(room)) {
        publishFileState(room)
      }
      for (const [uid, memberSocket] of room.socketsByUid) {
        if (hasMember(room.memberSnapshot, uid)) {
          clearPresenceDisconnectTimers(room, uid)
          continue
        }
        const connectionId = memberSocket.id
        const key = presenceTimerKey(uid, connectionId)
        if (room.presenceDisconnectTimers.has(key)) continue
        const entry = { uid, connectionId, timer: null }
        entry.timer = setTimeout(async () => {
          try {
            if (room.presenceDisconnectTimers.get(key) !== entry) return
            room.presenceDisconnectTimers.delete(key)
            if (hasMember(room.memberSnapshot, uid)) return
            const current = room.socketsByUid.get(uid)
            if (!current || current.id !== connectionId) return
            const currentMember = await realtimeDatabase.ref(`roomMembers/${room.code}/${uid}`).get()
            if (currentMember.exists()) {
              room.memberSnapshot = { ...(room.memberSnapshot || {}), [uid]: currentMember.val() }
              return
            }
            if (hasMember(room.memberSnapshot, uid)) return
            const latestMember = await realtimeDatabase.ref(`roomMembers/${room.code}/${uid}`).get()
            if (latestMember.exists()) {
              room.memberSnapshot = { ...(room.memberSnapshot || {}), [uid]: latestMember.val() }
              return
            }
            const latestSocket = room.socketsByUid.get(uid)
            if (!latestSocket || latestSocket.id !== connectionId) return
            latestSocket.emit('playback:forced-leave', {
              message: 'Your room presence is no longer active.',
            })
            removePlaybackSocket(latestSocket)
          } catch (error) {
            room.log(`Could not complete the presence grace check for ${uid} in playback room ${room.code}.`, error)
          }
        }, PRESENCE_GRACE_PERIOD_MS)
        entry.timer.unref?.()
        room.presenceDisconnectTimers.set(key, entry)
      }
      let stale = false
      for (const uid of room.matchStatusByUid.keys()) {
        if (hasMember(room.memberSnapshot, uid)) continue
        if (hasPresenceDisconnectTimer(room, uid)) continue
        room.matchStatusByUid.delete(uid)
        stale = true
      }
      if (stale && room.file && room.socketsByUid.size > 0) {
        const hasMatchedMember = Array.from(room.matchStatusByUid.values()).some((s) => s === 'matched')
        if (!hasMatchedMember) {
          clearRoomPlaybackState(room)
        }
        publishFileState(room)
      }
    }
    const onError = (error) => room.log(`RTDB member watcher failed for playback room ${room.code}.`, error)
    reference.on('value', onValue, onError)
    room.membersUnsubscribe = () => reference.off('value', onValue)
  }

  const ensurePlaybackRoom = (code) => {
    let room = rooms.get(code)
    if (!room) {
      room = createPlaybackRoom(code, realtimeDatabase, io, log)
      rooms.set(code, room)
    }
    if (room.cleanupTimer) {
      clearTimeout(room.cleanupTimer)
      room.cleanupTimer = null
    }
    attachPlaybackMemberWatcher(room)
    return room
  }

  const schedulePlaybackRoomCleanup = (room) => {
    if (room.cleanupTimer) clearTimeout(room.cleanupTimer)
    room.cleanupTimer = setTimeout(() => {
      room.cleanupTimer = null
      if (room.socketsByUid.size > 0 || Object.keys(room.memberSnapshot || {}).length > 0) return
      room.membersUnsubscribe?.()
      room.membersUnsubscribe = null
      for (const entry of room.presenceDisconnectTimers.values()) clearTimeout(entry.timer)
      room.presenceDisconnectTimers.clear()
      rooms.delete(room.code)
      log(`Cleared inactive playback room ${room.code}.`)
    }, ROOM_MEMORY_CLEANUP_DELAY_MS)
    room.cleanupTimer.unref?.()
  }

  const removePlaybackSocket = (socket) => {
    const room = socket.data.playbackRoomState
    if (!room) return
    const uid = socket.data.uid
    socket.data.playbackRoomState = null
    socket.data.playbackRoomCode = null
    clearPresenceDisconnectTimers(room, uid, socket.id)
    socket.leave(channelOf(room.code))
    if (room.socketsByUid.get(uid)?.id === socket.id) {
      room.socketsByUid.delete(uid)
      room.controlBucketsByUid.delete(uid)
      room.fileSelectTimesByUid.delete(uid)
      room.matchStatusByUid.delete(uid)
      if (room.file && room.socketsByUid.size > 0) {
        const hasMatchedMember = Array.from(room.matchStatusByUid.values()).some((s) => s === 'matched')
        if (!hasMatchedMember) {
          room.file = null
          room.playing = false
          room.position = 0
          room.updatedAt = Date.now()
          room.updatedByUid = null
          room.updatedByName = null
        }
        publishFileState(room)
      }
    }
    if (room.socketsByUid.size === 0) schedulePlaybackRoomCleanup(room)
  }

  const verifyPlaybackSocket = (socket) => {
    const room = socket.data.playbackRoomState
    const uid = socket.data.uid
    if (!room || socket.data.playbackRoomCode !== room.code || room.socketsByUid.get(uid)?.id !== socket.id) {
      throw createError('not-joined', 'Join this room before using playback.')
    }
    if (!hasMember(room.memberSnapshot, uid)) {
      throw createError('not-in-room', 'Your room presence is no longer active.')
    }
    return { room, uid }
  }

  // Token buckets for playback control events. Each user may spend up to
  // CONTROL_USER_BURST_LIMIT actions at once and sustain
  // CONTROL_USER_RATE_PER_SECOND actions per second; the whole room shares a
  // CONTROL_ROOM_RATE_PER_SECOND-per-second bucket. Normal use never empties
  // these — only flooding does.
  const consumeControlAttempt = (room, uid, now) => {
    const refill = (bucket, rate, capacity) => {
      bucket.tokens = Math.min(capacity, bucket.tokens + ((now - bucket.updatedAt) / 1000) * rate)
      bucket.updatedAt = now
    }
    const userBucket = room.controlBucketsByUid.get(uid) || {
      tokens: CONTROL_USER_BURST_LIMIT,
      updatedAt: now,
    }
    refill(userBucket, CONTROL_USER_RATE_PER_SECOND, CONTROL_USER_BURST_LIMIT)
    const roomBucket = room.controlBucket || {
      tokens: CONTROL_ROOM_RATE_PER_SECOND,
      updatedAt: now,
    }
    refill(roomBucket, CONTROL_ROOM_RATE_PER_SECOND, CONTROL_ROOM_RATE_PER_SECOND)
    const isUserEmpty = userBucket.tokens < 1
    const isRoomEmpty = roomBucket.tokens < 1
    if (isUserEmpty || isRoomEmpty) {
      const bucket = isUserEmpty ? userBucket : roomBucket
      const rate = isUserEmpty ? CONTROL_USER_RATE_PER_SECOND : CONTROL_ROOM_RATE_PER_SECOND
      throw createError(
        isUserEmpty ? 'rate-limit-user' : 'rate-limit-room',
        isUserEmpty
          ? 'You are sending playback actions too fast. Please slow down a little.'
          : 'The room is receiving too many playback actions at once. Please try again in a moment.',
        { retryAfterMs: Math.max(1, Math.ceil(((1 - bucket.tokens) / rate) * 1000)) },
      )
    }
    userBucket.tokens -= 1
    roomBucket.tokens -= 1
    room.controlBucketsByUid.set(uid, userBucket)
    room.controlBucket = roomBucket
  }

  const publishPlaybackState = (room) => {
    room.io.to(channelOf(room.code)).emit('playback:state', {
      ...playbackPayloadOf(room),
      serverTimeMs: Date.now(),
    })
  }

  io.on('connection', (socket) => {
    socket.on('playback:join', async (payload, acknowledge = () => {}) => {
      let room = null
      let code = null
      const uid = socket.data.uid
      try {
        code = normalizeRoomCode(payload?.roomCode)
        if (socket.data.playbackRoomCode && socket.data.playbackRoomCode !== code) {
          throw createError('already-in-room', 'This connection has already joined another room.')
        }
        const PRESENCE_CHECK_RETRIES = 5
        const PRESENCE_CHECK_DELAY_MS = 1000
        let memberExists = false
        let verifiedMember = null
        for (let attempt = 0; attempt < PRESENCE_CHECK_RETRIES; attempt++) {
          const memberSnapshot = await realtimeDatabase.ref(`roomMembers/${code}/${uid}`).get()
          if (memberSnapshot.exists()) {
            memberExists = true
            verifiedMember = memberSnapshot.val()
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
        room = ensurePlaybackRoom(code)
        room.memberSnapshot = {
          ...(room.memberSnapshot || {}),
          [uid]: verifiedMember || true,
        }
        clearPresenceDisconnectTimers(room, uid)
        const previous = room.socketsByUid.get(uid)
        if (previous && previous.id !== socket.id) {
          removePlaybackSocket(previous)
          setTimeout(() => previous.disconnect(true), 50).unref?.()
        }
        socket.data.playbackRoomCode = code
        socket.data.playbackRoomState = room
        room.socketsByUid.set(uid, socket)
        if (room.cleanupTimer) {
          clearTimeout(room.cleanupTimer)
          room.cleanupTimer = null
        }
        room.matchStatusByUid.set(uid, 'pending')
        await socket.join(channelOf(code))
        acknowledge({
          ok: true,
          file: filePayloadOf(room),
          matches: matchesOf(room),
          playback: playbackPayloadOf(room),
          serverTimeMs: Date.now(),
        })
        if (room.file) publishFileState(room)
      } catch (error) {
        if (room) removePlaybackSocket(socket)
        const reasonCode = error?.code || 'server_error'
        if (reasonCode === 'room_not_found') {
          logRejectionWarn('room_not_found', payload?.roomCode || 'none', uid)
        } else if (reasonCode !== 'not_a_member') {
          logRejectionWarn('firebase_admin_error', code || payload?.roomCode || 'none', uid, error?.message)
        }
        acknowledge(errorPayload(error))
      }
    })

    socket.on('clock:sync', (payload, acknowledge = () => {}) => {
      const sentAtMs = Number(payload?.t0)
      if (!Number.isFinite(sentAtMs) || JSON.stringify(payload || {}).length > MAX_CLOCK_SYNC_PAYLOAD_BYTES) {
        acknowledge(errorPayload(createError('invalid-clock-sync', 'Clock sync failed. Playback may drift slightly.')))
        return
      }
      acknowledge({ ok: true, t0: sentAtMs, serverTimeMs: Date.now() })
    })

    socket.on('file:select', (payload, acknowledge = () => {}) => {
      try {
        const { room, uid } = verifyPlaybackSocket(socket)
        const now = Date.now()
        const name = cleanFileName(payload?.name)
        const extension = fileExtensionOf(name)
        if (!extension || !ALLOWED_EXTENSIONS.includes(extension)) {
          throw createError('unsupported-file', 'This video format is not supported.')
        }
        if (typeof payload?.extension === 'string' && payload.extension.toLowerCase() !== extension) {
          throw createError('invalid-file', 'The file name and type do not match.')
        }
        const duration = normalizeDurationValue(payload?.duration)
        const nameKey = name.toLocaleLowerCase()

        // Matching uses name and extension only. A same-file select just refreshes
        // the stored duration (metadata arriving later) and never counts against
        // the pick rate limit.
        if (room.file && room.file.nameKey === nameKey && room.file.extension === extension) {
          if (duration != null) room.file.duration = duration
          room.matchStatusByUid.set(uid, 'matched')
          acknowledge({
            ok: true,
            matched: true,
            file: filePayloadOf(room),
            playback: playbackPayloadOf(room),
            serverTimeMs: now,
          })
          publishFileState(room)
          return
        }

        const times = room.fileSelectTimesByUid.get(uid) || []
        const last = times[times.length - 1]
        if (times.length && now - last < FILE_SELECT_MIN_INTERVAL_MS) {
          throw createError('rate-limit', 'You are picking files too quickly. Try again in a moment.', {
            retryAfterMs: FILE_SELECT_MIN_INTERVAL_MS - (now - last),
          })
        }
        while (times.length && now - times[0] >= FILE_SELECT_WINDOW_MS) times.shift()
        if (times.length >= FILE_SELECT_WINDOW_LIMIT) {
          throw createError('rate-limit', 'Too many file picks. Try again in a moment.', { retryAfterMs: FILE_SELECT_WINDOW_MS })
        }
        times.push(now)
        room.fileSelectTimesByUid.set(uid, times)

        // A different file replaces the room's video; the selector is matched by
        // definition and everyone else resets to "no file picked yet".
        room.file = { name, extension, duration, nameKey }
        room.playing = false
        room.position = 0
        room.speed = 1
        room.updatedAt = now
        room.updatedByUid = uid
        room.updatedByName = memberNameOf(room.memberSnapshot, uid)
        room.matchStatusByUid = new Map([[uid, 'matched']])
        acknowledge({
          ok: true,
          matched: true,
          file: filePayloadOf(room),
          playback: playbackPayloadOf(room),
          serverTimeMs: now,
        })
        publishFileState(room)
        publishPlaybackState(room)
      } catch (error) {
        acknowledge(errorPayload(error))
      }
    })

    const handleControl = (type, payload, acknowledge = () => {}) => {
      try {
        const { room, uid } = verifyPlaybackSocket(socket)
        if (!room.file) {
          throw createError('no-file', 'Pick a video file first.')
        }
        const now = Date.now()
        consumeControlAttempt(room, uid, now)
        const positionBefore = effectivePositionOf(room, now)
        let nextPlaying = room.playing
        let nextPosition = positionBefore
        let nextSpeed = room.speed
        switch (type) {
          case 'play':
            nextPlaying = true
            break
          case 'pause':
            nextPlaying = false
            break
          case 'seek':
            nextPosition = validatePosition(payload?.position, durationValueOf(room.file))
            break
          case 'skip': {
            const duration = durationValueOf(room.file)
            const target = positionBefore + validateSkipSeconds(payload?.seconds)
            nextPosition = duration != null ? Math.max(0, Math.min(duration, target)) : Math.max(0, target)
            break
          }
          case 'speed':
            nextSpeed = validateSpeed(payload?.speed)
            break
          default:
            throw createError('invalid-action', 'This playback action is not supported.')
        }
        const changed = nextPlaying !== room.playing || nextSpeed !== room.speed
        room.playing = nextPlaying
        room.speed = nextSpeed
        room.position = nextPosition
        room.updatedAt = now
        room.updatedByUid = uid
        room.updatedByName = memberNameOf(room.memberSnapshot, uid)
        const state = {
          ...playbackPayloadOf(room),
          serverTimeMs: now,
        }
        acknowledge({ ok: true, state })
        if (changed || type === 'seek' || type === 'skip') publishPlaybackState(room)
      } catch (error) {
        acknowledge(errorPayload(error))
      }
    }

    socket.on('playback:play', (payload, acknowledge) => handleControl('play', payload, acknowledge))
    socket.on('playback:pause', (payload, acknowledge) => handleControl('pause', payload, acknowledge))
    socket.on('playback:seek', (payload, acknowledge) => handleControl('seek', payload, acknowledge))
    socket.on('playback:skip', (payload, acknowledge) => handleControl('skip', payload, acknowledge))
    socket.on('playback:speed', (payload, acknowledge) => handleControl('speed', payload, acknowledge))

    socket.on('playback:leave', () => removePlaybackSocket(socket))
    socket.on('disconnect', () => removePlaybackSocket(socket))
  })

  const removePlaybackMember = (code, uid) => {
    const socket = rooms.get(code)?.socketsByUid.get(uid)
    if (!socket) return false
    socket.emit('playback:forced-leave', {
      message: 'You have been removed from the room.',
    })
    removePlaybackSocket(socket)
    setTimeout(() => socket.disconnect(true), 50).unref?.()
    return true
  }

  return { rooms, removePlaybackMember }
}
