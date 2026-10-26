import { performance } from 'node:perf_hooks'
import v8 from 'node:v8'

export const REACTION_SERVER_CONFIG = Object.freeze({
  // 4A. Per-socket sliding window rate limit
  RATE_LIMIT_MAX_PER_WINDOW: 30,
  RATE_LIMIT_WINDOW_MS: 10_000,

  // 4B. Batching window per room (ms)
  BATCH_WINDOW_MS: 120,

  // 4B. Health monitor check interval & thresholds
  HEALTH_CHECK_INTERVAL_MS: 2000,
  EVENT_LOOP_LAG_WARN_MS: 70,
  EVENT_LOOP_LAG_CRITICAL_MS: 150,
  HEAP_USAGE_WARN_RATIO: 0.80,
  HEAP_USAGE_CRITICAL_RATIO: 0.90,

  // 4B. Adaptive thinning thresholds (room reactions per second)
  ROOM_RPS_LIGHT: 10,   // up to 10 rps -> 100% relay (ratio 1.0)
  ROOM_RPS_MEDIUM: 25,  // 10-25 rps   -> ~60% relay (ratio 0.6)
  ROOM_RPS_HEAVY: 50,   // 25-50 rps   -> ~35% relay (ratio 0.35)
  // > 50 rps          -> ~20% relay (ratio 0.20)

  GLOBAL_RPS_WARN: 120,
  GLOBAL_RPS_CRITICAL: 250,

  MIN_RELAY_RATIO: 0.15, // Minimum relay floor under severe load/degradation

  // Allowed reaction identifiers
  ALLOWED_REACTIONS: Object.freeze(['heart', 'happy', 'party', 'flushed', '100']),

  // Log throttling
  LOG_INTERVAL_MS: 15_000,
})

export function createReactionServer({ io, log = console.log }) {
  // Global reaction tracking for adaptive thinning
  let globalIncomingCount = 0
  let globalRps = 0
  let serverHealthRatio = 1.0
  let lastHealthCheck = Date.now()
  let lastLoggedAt = 0

  // Per-room reaction state: code -> { buffer: Map(reactionKey -> count), timer, rpsCounter, currentRps, lastRpsCheck }
  const roomReactions = new Map()

  // Track event loop lag continuously
  let lastLagCheckTime = performance.now()
  let currentEventLoopLag = 0

  function measureEventLoopLag() {
    const start = performance.now()
    setImmediate(() => {
      const now = performance.now()
      currentEventLoopLag = Math.max(0, now - start)
    })
  }

  // Periodic health monitor
  const healthTimer = setInterval(() => {
    try {
      measureEventLoopLag()

      const now = Date.now()
      const elapsedSec = Math.max(0.001, (now - lastHealthCheck) / 1000)
      lastHealthCheck = now

      // Global RPS
      globalRps = globalIncomingCount / elapsedSec
      globalIncomingCount = 0

      // Memory check: compare against actual heap limit (capped at 400MB for Render free tier)
      const mem = process.memoryUsage()
      const heapLimit = Math.min(v8.getHeapStatistics?.().heap_size_limit || 400 * 1024 * 1024, 400 * 1024 * 1024)
      const heapRatio = heapLimit > 0 ? mem.heapUsed / heapLimit : 0

      // Compute health multiplier
      let healthMultiplier = 1.0

      // Lag penalty
      if (currentEventLoopLag >= REACTION_SERVER_CONFIG.EVENT_LOOP_LAG_CRITICAL_MS) {
        healthMultiplier *= 0.3
      } else if (currentEventLoopLag >= REACTION_SERVER_CONFIG.EVENT_LOOP_LAG_WARN_MS) {
        healthMultiplier *= 0.6
      }

      // Memory penalty
      if (heapRatio >= REACTION_SERVER_CONFIG.HEAP_USAGE_CRITICAL_RATIO) {
        healthMultiplier *= 0.4
      } else if (heapRatio >= REACTION_SERVER_CONFIG.HEAP_USAGE_WARN_RATIO) {
        healthMultiplier *= 0.7
      }

      // Global RPS penalty
      if (globalRps >= REACTION_SERVER_CONFIG.GLOBAL_RPS_CRITICAL) {
        healthMultiplier *= 0.5
      } else if (globalRps >= REACTION_SERVER_CONFIG.GLOBAL_RPS_WARN) {
        healthMultiplier *= 0.8
      }

      serverHealthRatio = Math.max(REACTION_SERVER_CONFIG.MIN_RELAY_RATIO, healthMultiplier)

      // Throttled logging if degraded
      if (serverHealthRatio < 1.0 && now - lastLoggedAt >= REACTION_SERVER_CONFIG.LOG_INTERVAL_MS) {
        lastLoggedAt = now
        log(`[reactions] Server under load (lag=${currentEventLoopLag.toFixed(1)}ms, heap=${(heapRatio * 100).toFixed(0)}%, globalRps=${globalRps.toFixed(1)}). Health ratio: ${serverHealthRatio.toFixed(2)}`)
      }
    } catch (err) {
      log(`[reactions] Health check error: ${err.message}`)
    }
  }, REACTION_SERVER_CONFIG.HEALTH_CHECK_INTERVAL_MS)

  if (healthTimer.unref) healthTimer.unref()

  function getOrCreateRoomState(code) {
    let state = roomReactions.get(code)
    if (!state) {
      state = {
        code,
        // Map of `${type}:::${senderUid}` -> count
        pending: new Map(),
        timer: null,
        incomingWindowCount: 0,
        lastRpsCheck: Date.now(),
        currentRps: 0,
      }
      roomReactions.set(code, state)
    }
    return state
  }

  function flushRoomBatch(code) {
    const state = roomReactions.get(code)
    if (!state) return

    state.timer = null
    if (state.pending.size === 0) return

    try {
      const now = Date.now()
      const elapsedSec = Math.max(0.001, (now - state.lastRpsCheck) / 1000)
      state.currentRps = state.incomingWindowCount / elapsedSec
      state.incomingWindowCount = 0
      state.lastRpsCheck = now

      // Compute room RPS relay ratio
      let roomRatio = 1.0
      if (state.currentRps > REACTION_SERVER_CONFIG.ROOM_RPS_HEAVY) {
        roomRatio = 0.20
      } else if (state.currentRps > REACTION_SERVER_CONFIG.ROOM_RPS_MEDIUM) {
        roomRatio = 0.35
      } else if (state.currentRps > REACTION_SERVER_CONFIG.ROOM_RPS_LIGHT) {
        roomRatio = 0.60
      }

      // Combined adaptive relay ratio
      const effectiveRatio = Math.max(
        REACTION_SERVER_CONFIG.MIN_RELAY_RATIO,
        Math.min(1.0, roomRatio * serverHealthRatio)
      )

      // Collect pending reactions
      const totalPendingItems = []
      for (const [key, count] of state.pending.entries()) {
        const [type, senderUid] = key.split(':::')
        for (let i = 0; i < count; i++) {
          totalPendingItems.push({ type, senderUid })
        }
      }
      state.pending.clear()

      if (totalPendingItems.length === 0) return

      // Determine how many items to relay
      let relayCount = Math.round(totalPendingItems.length * effectiveRatio)
      if (relayCount < 1 && totalPendingItems.length > 0) {
        relayCount = 1
      }
      relayCount = Math.min(relayCount, totalPendingItems.length)

      // Select items evenly across the sample
      let selectedItems
      if (relayCount >= totalPendingItems.length) {
        selectedItems = totalPendingItems
      } else {
        // Sample evenly so diverse reactions are preserved
        selectedItems = []
        const step = totalPendingItems.length / relayCount
        for (let i = 0; i < relayCount; i++) {
          const index = Math.min(totalPendingItems.length - 1, Math.floor(i * step))
          selectedItems.push(totalPendingItems[index])
        }
      }

      // Compact into aggregated summary: [{ type, count, senderUid }]
      const compactedMap = new Map()
      for (const item of selectedItems) {
        const key = `${item.type}:::${item.senderUid}`
        compactedMap.set(key, (compactedMap.get(key) || 0) + 1)
      }

      const payloadItems = []
      for (const [key, count] of compactedMap.entries()) {
        const [type, senderUid] = key.split(':::')
        payloadItems.push({ type, count, senderUid })
      }

      // Emit compact batch to the room
      io.to(code).emit('reaction:batch', {
        items: payloadItems,
        timestamp: Date.now(),
      })
    } catch (err) {
      log(`[reactions] Batch flush error in room ${code}: ${err.message}`)
    }
  }

  function handleReactionSend(socket, payload) {
    try {
      const code = socket.data?.chatRoomCode
      const room = socket.data?.chatRoomState
      const uid = socket.data?.uid

      // Validation 1: Sender must be in the room
      if (!code || !room || room.userSockets?.get(uid)?.id !== socket.id) {
        socket.emit('reaction:error', {
          code: 'not-in-room',
          message: 'You must be in the room to send reactions.',
        })
        return
      }

      // Validation 2: Room is deleting
      if (room.isDeleting) {
        socket.emit('reaction:error', {
          code: 'room-deleting',
          message: 'This room is being deleted.',
        })
        return
      }

      // Validation 3: Reaction type must be one of allowed
      const type = typeof payload?.type === 'string' ? payload.type.trim().toLowerCase() : ''
      if (!REACTION_SERVER_CONFIG.ALLOWED_REACTIONS.includes(type)) {
        socket.emit('reaction:error', {
          code: 'invalid-reaction',
          message: 'Unknown reaction type.',
        })
        return
      }

      // 4A: Per-socket rate limit (sliding window: 30 reactions per 10s)
      const now = Date.now()
      if (!socket.data.reactionTimestamps) {
        socket.data.reactionTimestamps = []
      }
      const timestamps = socket.data.reactionTimestamps
      const windowStart = now - REACTION_SERVER_CONFIG.RATE_LIMIT_WINDOW_MS
      while (timestamps.length && timestamps[0] <= windowStart) {
        timestamps.shift()
      }

      if (timestamps.length >= REACTION_SERVER_CONFIG.RATE_LIMIT_MAX_PER_WINDOW) {
        // Silently drop over the cap (Section 4A)
        return
      }

      timestamps.push(now)
      globalIncomingCount += 1

      // 4B: Add to room reaction batch
      const state = getOrCreateRoomState(code)
      state.incomingWindowCount += 1

      const itemKey = `${type}:::${uid}`
      state.pending.set(itemKey, (state.pending.get(itemKey) || 0) + 1)

      if (!state.timer) {
        state.timer = setTimeout(() => {
          flushRoomBatch(code)
        }, REACTION_SERVER_CONFIG.BATCH_WINDOW_MS)
      }
    } catch (err) {
      log(`[reactions] Unexpected error in handleReactionSend: ${err.message}`)
    }
  }

  function cleanupRoom(code) {
    const state = roomReactions.get(code)
    if (state) {
      if (state.timer) clearTimeout(state.timer)
      state.pending.clear()
      roomReactions.delete(code)
    }
  }

  function cleanupSocket(socket) {
    if (socket.data) {
      socket.data.reactionTimestamps = null
    }
  }

  function destroy() {
    clearInterval(healthTimer)
    for (const [code, state] of roomReactions.entries()) {
      if (state.timer) clearTimeout(state.timer)
      state.pending.clear()
    }
    roomReactions.clear()
  }

  return {
    handleReactionSend,
    cleanupRoom,
    cleanupSocket,
    destroy,
  }
}
