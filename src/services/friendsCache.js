const FRIENDS_CACHE_PREFIX = 'hyperbeam_friends_'
const PENDING_PROFILE_FANOUT_PREFIX = 'hyperbeam_pendingProfileFanout_'

export function getFriendsCache(uid) {
  if (!uid || typeof window === 'undefined') return null

  try {
    const raw = window.localStorage.getItem(`${FRIENDS_CACHE_PREFIX}${uid}`)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return {
      incoming: Array.isArray(parsed.incoming) ? parsed.incoming : [],
      outgoing: Array.isArray(parsed.outgoing) ? parsed.outgoing : [],
      friends: Array.isArray(parsed.friends) ? parsed.friends : [],
    }
  } catch (err) {
    console.warn('Failed to read cached friends:', err)
    return null
  }
}

export function setFriendsCache(uid, data) {
  if (!uid || !data || typeof window === 'undefined') return

  try {
    window.localStorage.setItem(
      `${FRIENDS_CACHE_PREFIX}${uid}`,
      JSON.stringify({
        incoming: data.incoming || [],
        outgoing: data.outgoing || [],
        friends: data.friends || [],
      })
    )
  } catch (err) {
    console.warn('Failed to cache friends:', err)
  }
}

export function clearFriendsCache(uid) {
  if (!uid || typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(`${FRIENDS_CACHE_PREFIX}${uid}`)
  } catch (err) {
    console.warn('Failed to clear cached friends:', err)
  }
}

export function getPendingProfileFanout(uid) {
  if (!uid || typeof window === 'undefined') return null

  try {
    const raw = window.localStorage.getItem(`${PENDING_PROFILE_FANOUT_PREFIX}${uid}`)
    return raw ? JSON.parse(raw) : null
  } catch (err) {
    console.warn('Failed to read pending friend profile sync:', err)
    return null
  }
}

export function setPendingProfileFanout(uid, pending) {
  if (!uid || !pending || typeof window === 'undefined') return

  try {
    window.localStorage.setItem(`${PENDING_PROFILE_FANOUT_PREFIX}${uid}`, JSON.stringify(pending))
  } catch (err) {
    console.warn('Failed to persist pending friend profile sync:', err)
  }
}

export function clearPendingProfileFanout(uid) {
  if (!uid || typeof window === 'undefined') return

  try {
    window.localStorage.removeItem(`${PENDING_PROFILE_FANOUT_PREFIX}${uid}`)
  } catch (err) {
    console.warn('Failed to clear pending friend profile sync:', err)
  }
}
