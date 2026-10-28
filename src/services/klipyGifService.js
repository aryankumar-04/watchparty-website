import { auth } from './firebase'

const REQUEST_TIMEOUT_MS = 10_000
const REQUEST_BUDGET = 90
const REQUEST_WINDOW_MS = 60_000
const REQUEST_BUDGET_STORAGE_KEY = 'klipy-request-budget-v1'
const TRENDING_TTL_MS = 60_000
const SEARCH_TTL_MS = 5 * 60_000
const STALE_TTL_MS = 30 * 60_000
const MAX_CACHE_ENTRIES = 300
const ALLOWED_MEDIA_HOSTS = new Set(['static.klipy.com', 'static1.klipy.com', 'static2.klipy.com'])

const responseCache = new Map()
const inFlightRequests = new Map()
const requestBudgetFallback = new Map()

function normalizeQuery(query) {
  return String(query || '').trim().replace(/\s+/g, ' ')
}

function isAllowedGifUrl(value) {
  if (typeof value !== 'string') return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' &&
      ALLOWED_MEDIA_HOSTS.has(url.hostname.toLowerCase()) &&
      (!url.port || url.port === '443') &&
      !url.username && !url.password
  } catch {
    return false
  }
}

function getGifUrl(item) {
  const file = item?.file || item?.media_formats || item?.media || {}
  return [
    file?.sm?.gif?.url,
    file?.md?.gif?.url,
    file?.medium?.gif?.url,
    file?.hd?.gif?.url,
    file?.gif?.url,
    file?.mediumgif?.url,
    item?.gif?.url,
    item?.url,
    item?.image,
  ].find(isAllowedGifUrl) || null
}

function normalizeResults(payload) {
  const candidates = [
    payload?.data?.data,
    payload?.data?.results,
    payload?.data?.gifs,
    payload?.results,
    payload?.gifs,
    payload?.data,
  ]
  const results = candidates.find(Array.isArray) || []
  return results.flatMap((item, index) => {
    const url = getGifUrl(item)
    if (!url) return []
    return [{
      id: String(item?.id || item?.slug || `${index}-${url}`),
      url,
      title: String(item?.title || item?.alt_text || item?.content_description || 'GIF').slice(0, 120),
    }]
  })
}

function getCachedEntry(key) {
  const entry = responseCache.get(key)
  if (!entry) return null
  const now = Date.now()
  if (entry.staleUntil <= now) {
    responseCache.delete(key)
    return null
  }
  responseCache.delete(key)
  responseCache.set(key, entry)
  return entry
}

function storeCacheEntry(key, gifs, query) {
  const now = Date.now()
  responseCache.delete(key)
  responseCache.set(key, {
    gifs,
    expiresAt: now + (query ? SEARCH_TTL_MS : TRENDING_TTL_MS),
    staleUntil: now + STALE_TTL_MS,
  })
  while (responseCache.size > MAX_CACHE_ENTRIES) {
    responseCache.delete(responseCache.keys().next().value)
  }
}

function createKlipyError(code, message) {
  return Object.assign(new Error(message), { code })
}

function getRequestUrl(apiKey, query) {
  const endpoint = query ? 'search' : 'trending'
  const params = new URLSearchParams({ page: '1', per_page: '20', content_filter: 'high' })
  if (query) params.set('q', query)
  return `https://api.klipy.com/api/v1/${encodeURIComponent(apiKey)}/gifs/${endpoint}?${params}`
}

function parseApiFailure(status, body) {
  const bodyText = JSON.stringify(body || {}).toLowerCase()
  if (status === 401 || status === 403 || bodyText.includes('invalid api key') || bodyText.includes('invalid key')) {
    return createKlipyError('klipy-invalid-key', 'GIF search is unavailable because the Klipy key was rejected.')
  }
  if (status === 429) {
    return createKlipyError('klipy-busy', 'GIF search is busy right now. Please try again shortly.')
  }
  return createKlipyError('klipy-unavailable', 'GIFs could not be loaded. Please try again.')
}

async function requestKlipy(apiKey, query, uid) {
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    const response = await fetch(getRequestUrl(apiKey, query), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
    let body = {}
    try {
      body = await response.json()
    } catch { /* An empty provider response is handled as an error below. */ }

    if (!response.ok || body?.result === false) throw parseApiFailure(response.status, body)

    const gifs = normalizeResults(body)
    const cacheKey = `${uid}:${query ? `search:${query.toLocaleLowerCase()}` : 'trending'}`
    storeCacheEntry(cacheKey, gifs, query)
    return { gifs, stale: false }
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw createKlipyError('klipy-timeout', 'GIF search is taking longer than expected.')
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw createKlipyError('network/offline', "You're offline")
    }
    if (error instanceof TypeError) {
      throw createKlipyError('klipy-network-error', 'GIFs could not be reached. Check your connection and try again.')
    }
    throw error
  } finally {
    window.clearTimeout(timeout)
  }
}

function readRequestBudgets(now) {
  let budgets = {}
  try {
    budgets = JSON.parse(window.localStorage.getItem(REQUEST_BUDGET_STORAGE_KEY) || '{}')
  } catch {
    budgets = Object.fromEntries(requestBudgetFallback)
  }

  for (const [uid, timestamps] of Object.entries(budgets)) {
    const recent = Array.isArray(timestamps)
      ? timestamps.filter((timestamp) => Number.isFinite(timestamp) && now - timestamp < REQUEST_WINDOW_MS)
      : []
    if (recent.length) budgets[uid] = recent
    else delete budgets[uid]
    requestBudgetFallback.set(uid, recent)
  }
  return budgets
}

function consumeRequestBudget(uid, now) {
  const budgets = readRequestBudgets(now)
  const timestamps = budgets[uid] || []
  if (timestamps.length >= REQUEST_BUDGET) return false

  timestamps.push(now)
  budgets[uid] = timestamps
  requestBudgetFallback.set(uid, timestamps)
  try {
    window.localStorage.setItem(REQUEST_BUDGET_STORAGE_KEY, JSON.stringify(budgets))
  } catch {
    // Keep the per-page budget when browser storage is unavailable.
  }
  return true
}

export async function fetchKlipyGifs({ query = '' } = {}) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw createKlipyError('network/offline', "You're offline")
  }

  const currentUser = auth.currentUser
  if (!currentUser) throw createKlipyError('not-logged-in', 'Sign in to search for GIFs.')

  const apiKey = import.meta.env.VITE_KLIPY_KEY
  if (!apiKey) throw createKlipyError('klipy-config-error', 'GIF search is not configured for this app.')

  const normalizedQuery = normalizeQuery(query)
  const cacheKey = `${currentUser.uid}:${normalizedQuery ? `search:${normalizedQuery.toLocaleLowerCase()}` : 'trending'}`
  const cached = getCachedEntry(cacheKey)
  const now = Date.now()
  if (cached?.expiresAt > now) return { gifs: cached.gifs, stale: false }

  const activeRequest = inFlightRequests.get(cacheKey)
  if (activeRequest) return activeRequest

  if (!consumeRequestBudget(currentUser.uid, now)) {
    if (cached) return { gifs: cached.gifs, stale: true }
    throw createKlipyError('klipy-busy', 'GIF search is busy right now. Please try again shortly.')
  }

  const request = requestKlipy(apiKey, normalizedQuery, currentUser.uid)
  inFlightRequests.set(cacheKey, request)
  try {
    return await request
  } finally {
    if (inFlightRequests.get(cacheKey) === request) inFlightRequests.delete(cacheKey)
  }
}

export function getCachedTrendingGifs() {
  const currentUser = auth.currentUser
  if (!currentUser) return null
  const entry = getCachedEntry(`${currentUser.uid}:trending`)
  return entry ? { gifs: entry.gifs, stale: entry.expiresAt <= Date.now() } : null
}
