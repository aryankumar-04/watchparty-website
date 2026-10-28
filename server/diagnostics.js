const warnRateLimitMap = new Map()
const WARN_RATE_LIMIT_WINDOW_MS = 5000

/**
 * Logs a concise rate-limited rejection line at warn level, ALWAYS in production.
 * Never logs tokens, secrets, emails, or full uids.
 */
export function logRejectionWarn(code, roomCode = 'none', uid = 'none', detail = '') {
  const shortUid = uid && uid !== 'none' ? String(uid).slice(0, 6) : 'none'
  const cleanRoom = roomCode && roomCode !== 'none' ? String(roomCode).trim() : 'none'
  const key = `${code}:${cleanRoom}:${shortUid}`
  const now = Date.now()
  const last = warnRateLimitMap.get(key) || 0
  if (now - last < WARN_RATE_LIMIT_WINDOW_MS) {
    return
  }
  warnRateLimitMap.set(key, now)
  if (warnRateLimitMap.size > 500) {
    for (const [k, t] of warnRateLimitMap.entries()) {
      if (now - t >= WARN_RATE_LIMIT_WINDOW_MS) warnRateLimitMap.delete(k)
    }
  }
  const detailStr = detail ? ` info=${detail}` : ''
  console.warn(`[rejection] code=${code} room=${cleanRoom} uid=${shortUid}${detailStr}`)
}
