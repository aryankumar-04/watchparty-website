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

export async function fetchLiveKitToken({ roomCode, user, signal, onStatusChange }) {
  if (!user) {
    throw Object.assign(new Error('User must be signed in.'), { code: 'not-logged-in' })
  }
  if (!roomCode) {
    throw Object.assign(new Error('Room code is required.'), { code: 'invalid-room' })
  }

  const endpoint = `${BACKEND_API_URL}/livekit-token`
  const MAX_RETRIES = 2 // Bounded retries to avoid wasting LiveKit free-tier
  let attempt = 0

  while (attempt <= MAX_RETRIES) {
    if (signal?.aborted) {
      throw Object.assign(new Error('Token request aborted.'), { code: 'aborted' })
    }

    try {
      if (attempt > 0) {
        onStatusChange?.('Connecting... (retrying token request)')
      }

      const idToken = await user.getIdToken(attempt > 0)

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          roomCode,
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

      // Non-retriable client errors
      if (response.status === 401) {
        throw Object.assign(new Error(data?.message || 'Authentication failed. Please sign in again.'), {
          code: data?.error || 'not-logged-in',
          status: 401,
        })
      }

      if (response.status === 403) {
        // If room presence write was slightly delayed, give it one retry after a brief pause
        if (data?.error === 'not-in-room' && attempt < 1) {
          attempt++
          await new Promise((r) => setTimeout(r, 800))
          continue
        }
        throw Object.assign(new Error(data?.message || 'You are not recognized as a member of this room.'), {
          code: data?.error || 'not-in-room',
          status: 403,
        })
      }

      if (response.status === 429) {
        throw Object.assign(new Error(data?.message || 'Too many call token requests. Please wait a moment.'), {
          code: 'rate-limited',
          status: 429,
        })
      }

      // 500 or 502/503 cold-start
      if (response.status >= 500 && attempt < MAX_RETRIES) {
        attempt++
        await new Promise((r) => setTimeout(r, 1500 * attempt))
        continue
      }

      const message = data?.message || `Token request failed with status ${response.status}.`
      throw Object.assign(new Error(message), { code: data?.error || 'server-error', status: response.status })
    } catch (err) {
      if (signal?.aborted || err?.code === 'aborted') {
        throw err
      }

      // Don't retry non-retriable codes
      if (err?.code === 'not-logged-in' || err?.code === 'not-in-room' || err?.code === 'rate-limited') {
        throw err
      }

      // Network / CORS / Fetch error
      const isNetwork = err?.name === 'TypeError' || err?.message?.includes('Failed to fetch') || err?.code === 'network/offline'
      if (isNetwork && attempt < MAX_RETRIES) {
        attempt++
        onStatusChange?.(`Connecting... (attempt ${attempt + 1}/${MAX_RETRIES + 1})`)
        await new Promise((r) => setTimeout(r, 1500 * attempt))
        continue
      }

      if (isNetwork) {
        throw Object.assign(
          new Error(`Could not connect to the call server at ${BACKEND_API_URL || 'the backend proxy'}. Please ensure the server is running.`),
          { code: 'cors-or-network-error', original: err }
        )
      }

      throw err
    }
  }

  throw Object.assign(new Error('Unable to connect to call server. Please try again.'), { code: 'token-timeout' })
}
