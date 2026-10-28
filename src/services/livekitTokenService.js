/**
 * LiveKit Token Service
 * Fetches short-lived room tokens from backend POST /livekit-token.
 * Uses the exact same backend resolution as the chat/Socket.IO service.
 */

function resolveBackendApiUrl() {
  if (import.meta.env.DEV) {
    return ''
  }

  const explicit = import.meta.env.VITE_CHAT_SERVER_URL
  if (explicit) return explicit.replace(/\/+$/, '')

  console.error('[livekit] VITE_CHAT_SERVER_URL is not set. Token requests will fail in production.')
  return ''
}

export const BACKEND_API_URL = resolveBackendApiUrl()

const MAX_TOTAL_RETRY_WINDOW_MS = 90_000 // Retry for ~90 seconds to handle Render cold-start and RTDB write propagation

export async function fetchLiveKitToken({ roomCode, user, signal, onStatusChange }) {
  if (!user) {
    throw Object.assign(new Error('User must be signed in.'), { code: 'not-logged-in' })
  }
  const cleanRoomCode = String(roomCode || '').trim()
  if (!cleanRoomCode) {
    throw Object.assign(new Error('Room code is required.'), { code: 'room_not_found' })
  }

  const endpoint = `${BACKEND_API_URL}/livekit-token`
  const startTime = Date.now()
  let attempt = 0
  let authRefreshedOnce = false
  let forceTokenRefresh = false

  while (Date.now() - startTime < MAX_TOTAL_RETRY_WINDOW_MS) {
    if (signal?.aborted) {
      throw Object.assign(new Error('Token request aborted.'), { code: 'aborted' })
    }

    try {
      if (attempt > 0) {
        onStatusChange?.('Connecting... (waking server and verifying access)')
      }

      // Always send a fresh Firebase ID token. If auth failed previously, force network refresh.
      const idToken = await user.getIdToken(forceTokenRefresh)
      forceTokenRefresh = false

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          roomCode: cleanRoomCode,
          name: user.displayName || user.email?.split('@')[0] || 'User',
        }),
        signal,
      })

      const data = await response.json().catch(() => ({}))

      if (response.ok && data?.token && data?.url) {
        return {
          token: data.token,
          url: data.url,
        }
      }

      const reasonCode = data?.code || data?.error || 'server_error'

      // 401 Auth error: refresh once with getIdToken(true) and retry once immediately
      if (response.status === 401) {
        if (!authRefreshedOnce) {
          authRefreshedOnce = true
          forceTokenRefresh = true
          attempt++
          await new Promise((r) => setTimeout(r, 600))
          continue
        }
        console.warn('[livekit] Token rejection from server:', { code: reasonCode, message: data?.message })
        throw Object.assign(new Error(data?.message || 'Authentication failed. Please sign in again.'), {
          code: reasonCode,
          status: 401,
        })
      }

      // 403 Membership error: room presence in Realtime Database may be propagating; retry with backoff up to 90s
      if (response.status === 403) {
        const isMemberCode = reasonCode === 'not_a_member' || reasonCode === 'not-in-room'
        if (isMemberCode && (Date.now() - startTime < MAX_TOTAL_RETRY_WINDOW_MS)) {
          attempt++
          const backoffMs = Math.min(4000, 1000 * Math.pow(1.3, attempt))
          onStatusChange?.('Connecting... (confirming room membership)')
          await new Promise((r) => setTimeout(r, backoffMs))
          continue
        }
        console.warn('[livekit] Membership rejection from server:', { code: reasonCode, message: data?.message })
        throw Object.assign(new Error(data?.message || 'You are not recognized as a member of this room.'), {
          code: reasonCode,
          status: 403,
        })
      }

      // 429 Rate limited
      if (response.status === 429) {
        console.warn('[livekit] Rate limit rejection from server:', { code: 'rate_limited' })
        throw Object.assign(new Error(data?.message || 'Too many call token requests. Please wait a moment.'), {
          code: 'rate_limited',
          status: 429,
        })
      }

      // 500, 502, 503, 504 server errors / cold start: retry with backoff up to 90s
      if (response.status >= 500 && (Date.now() - startTime < MAX_TOTAL_RETRY_WINDOW_MS)) {
        attempt++
        const backoffMs = Math.min(5000, 1500 * Math.pow(1.25, attempt))
        onStatusChange?.('Connecting... (call server starting)')
        await new Promise((r) => setTimeout(r, backoffMs))
        continue
      }

      const message = data?.message || `Token request failed with status ${response.status}.`
      console.warn('[livekit] Token request failed:', { code: reasonCode, status: response.status, message })
      throw Object.assign(new Error(message), { code: reasonCode, status: response.status })
    } catch (err) {
      if (signal?.aborted || err?.code === 'aborted') {
        throw err
      }

      // Non-retriable codes
      if (err?.code === 'token_invalid' || err?.code === 'token_expired' || err?.code === 'rate_limited' || err?.code === 'room_not_found') {
        throw err
      }

      // Network / CORS / Fetch timeout error (Render cold start)
      const isNetwork = err?.name === 'TypeError' || err?.message?.includes('Failed to fetch') || err?.code === 'network/offline'
      if (isNetwork && (Date.now() - startTime < MAX_TOTAL_RETRY_WINDOW_MS)) {
        attempt++
        const backoffMs = Math.min(5000, 1500 * Math.pow(1.25, attempt))
        onStatusChange?.('Connecting... (call server is waking)')
        await new Promise((r) => setTimeout(r, backoffMs))
        continue
      }

      if (isNetwork) {
        console.warn('[livekit] Connection failed to server:', { code: 'server_error', message: err.message })
        throw Object.assign(
          new Error(`Could not connect to the call server. Please verify your connection.`),
          { code: 'server_error', original: err }
        )
      }

      throw err
    }
  }

  console.warn('[livekit] Token request timed out after retries:', { code: 'server_error' })
  throw Object.assign(new Error('Unable to connect to call server. Please click Rejoin to try again.'), { code: 'server_error' })
}
