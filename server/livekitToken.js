import { AccessToken } from 'livekit-server-sdk'

// In-memory sliding window rate limiter: max 15 requests per 60 seconds per key (uid or IP)
const rateLimitMap = new Map()
const RATE_LIMIT_WINDOW_MS = 60_000
const MAX_REQUESTS_PER_WINDOW = 15

function isRateLimited(key) {
  const now = Date.now()
  const history = rateLimitMap.get(key) || []
  const validHistory = history.filter((timestamp) => now - timestamp < RATE_LIMIT_WINDOW_MS)
  if (validHistory.length >= MAX_REQUESTS_PER_WINDOW) {
    rateLimitMap.set(key, validHistory)
    return true
  }
  validHistory.push(now)
  rateLimitMap.set(key, validHistory)
  return false
}

// Periodically clean stale rate limiter entries
setInterval(() => {
  const now = Date.now()
  for (const [key, history] of rateLimitMap.entries()) {
    const validHistory = history.filter((timestamp) => now - timestamp < RATE_LIMIT_WINDOW_MS)
    if (validHistory.length === 0) {
      rateLimitMap.delete(key)
    } else {
      rateLimitMap.set(key, validHistory)
    }
  }
}, 120_000).unref()

/**
 * Creates the express route handler for POST /livekit-token.
 */
export function createLiveKitTokenHandler({ auth, realtimeDatabase, log = console.info }) {
  return async function handleLiveKitToken(req, res) {
    const livekitUrl = process.env.LIVEKIT_URL
    const apiKey = process.env.LIVEKIT_API_KEY
    const apiSecret = process.env.LIVEKIT_API_SECRET

    if (!livekitUrl || !apiKey || !apiSecret) {
      log('[livekit] Error: Missing LIVEKIT_URL, LIVEKIT_API_KEY, or LIVEKIT_API_SECRET environment variables.')
      return res.status(500).json({
        error: 'server-config-error',
        message: 'LiveKit server configuration is incomplete.',
      })
    }

    const authHeader = req.headers.authorization
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : req.body?.idToken
    if (!token || typeof token !== 'string') {
      return res.status(401).json({
        error: 'not-logged-in',
        message: 'A valid Firebase sign-in token is required.',
      })
    }

    let decoded
    try {
      decoded = await auth.verifyIdToken(token)
    } catch (cause) {
      const code = cause?.code === 'auth/id-token-expired' ? 'token-expired' : 'invalid-token'
      const reason = code === 'token-expired'
        ? 'Your sign-in expired. Reconnect to refresh your session.'
        : 'Your sign-in token is invalid.'
      return res.status(401).json({ error: code, message: reason })
    }

    const uid = decoded.uid
    const roomCode = String(req.body?.roomCode || '').trim()
    if (!roomCode) {
      return res.status(400).json({
        error: 'invalid-room',
        message: 'Room code is required to request a call token.',
      })
    }

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown'
    const rateLimitKey = `${uid}:${clientIp}`
    if (isRateLimited(rateLimitKey)) {
      return res.status(429).json({
        error: 'rate-limited',
        message: 'Too many token requests. Please wait a moment and try again.',
      })
    }

    // Verify user is an active member in Realtime Database roomMembers/${roomCode}/${uid}
    // Retry up to 3 times to account for in-flight presence handshake
    const PRESENCE_CHECK_RETRIES = 3
    const PRESENCE_CHECK_DELAY_MS = 600
    let memberExists = false

    try {
      for (let attempt = 0; attempt < PRESENCE_CHECK_RETRIES; attempt++) {
        const memberSnapshot = await realtimeDatabase.ref(`roomMembers/${roomCode}/${uid}`).get()
        if (memberSnapshot.exists()) {
          memberExists = true
          break
        }
        if (attempt < PRESENCE_CHECK_RETRIES - 1) {
          await new Promise((resolve) => setTimeout(resolve, PRESENCE_CHECK_DELAY_MS))
        }
      }
    } catch (dbError) {
      log(`[livekit] Error verifying room presence for uid=${uid}: ${dbError?.message}`)
      return res.status(500).json({
        error: 'database-error',
        message: 'Unable to verify room presence.',
      })
    }

    if (!memberExists) {
      return res.status(403).json({
        error: 'not-in-room',
        message: 'Your room presence is not active. Rejoin the room and try again.',
      })
    }

    // Construct short-lived token (10 minutes)
    try {
      const displayName = decoded.name || decoded.email?.split('@')[0] || req.body?.name || 'User'
      const at = new AccessToken(apiKey, apiSecret, {
        identity: uid,
        name: displayName,
        ttl: '10m',
      })

      at.addGrant({
        room: roomCode,
        roomJoin: true,
        canPublish: true,
        canSubscribe: true,
      })

      const jwt = await at.toJwt()
      return res.status(200).json({
        token: jwt,
        url: livekitUrl,
      })
    } catch (genError) {
      log(`[livekit] Failed to generate AccessToken for uid=${uid}: ${genError?.message}`)
      return res.status(500).json({
        error: 'server-error',
        message: 'Could not generate call token.',
      })
    }
  }
}
