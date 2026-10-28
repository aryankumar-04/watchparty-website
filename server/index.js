import 'dotenv/config'
import cors from 'cors'
import express from 'express'
import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'
import { Server } from 'socket.io'
import { initializeFirebaseAdmin, isFirebaseAdminInitialized } from './firebase.js'
import { createChatServer } from './chatServer.js'
import { createPlaybackServer } from './playbackServer.js'
import { createLiveKitTokenHandler } from './livekitToken.js'

const PORT = Number(process.env.PORT) || 3001
const CHAT_DEBUG = process.env.CHAT_DEBUG === 'true' || process.env.CHAT_DEBUG === '1'
const IS_DEVELOPMENT = process.env.NODE_ENV !== 'production'

// Support comma-separated list of origins so both the Render URL and localhost work.
const configuredOrigins = (process.env.FRONTEND_ORIGIN || '')
  .split(',')
  .map((origin) => origin.trim().replace(/\/+$/, ''))
  .filter(Boolean)

const FRONTEND_ORIGINS = new Set(
  IS_DEVELOPMENT
    ? [
        'http://localhost:3000',
        'http://127.0.0.1:3000',
        'https://localhost:3000',
        'https://127.0.0.1:3000',
        'http://localhost:3001',
        ...configuredOrigins,
      ]
    : configuredOrigins
)

function isPrivateIpv4(hostname) {
  const octets = hostname.split('.').map(Number)
  if (octets.length !== 4 || octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)) return false
  return octets[0] === 10
    || (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31)
    || (octets[0] === 192 && octets[1] === 168)
}

function isAllowedFrontendOrigin(origin) {
  if (!origin) return true
  const normalized = origin.trim().replace(/\/+$/, '')
  if (FRONTEND_ORIGINS.has(normalized)) return true
  if (!IS_DEVELOPMENT) return false

  let parsed
  try {
    parsed = new URL(origin)
  } catch {
    return false
  }
  if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || parsed.port !== '3000' || parsed.username || parsed.password) return false
  const hostname = parsed.hostname.toLowerCase()
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === '[::1]') return true
  return isPrivateIpv4(hostname)
}

function allowFrontendOrigin(origin, callback) {
  if (isAllowedFrontendOrigin(origin)) return callback(null, true)
  if (CHAT_DEBUG) console.warn(`[cors] Rejected origin: ${origin}`)
  return callback(null, false)
}

const { auth, firestore, realtimeDatabase } = initializeFirebaseAdmin()
const app = express()
app.disable('x-powered-by')
const corsOptions = {
  origin: allowFrontendOrigin,
  credentials: true,
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  optionsSuccessStatus: 204,
}
app.use(cors(corsOptions))
app.options('*', cors(corsOptions))
app.use(express.json())

app.get('/health', (_request, response) => {
  response.status(200).json({
    status: 'ok',
    firebaseAdmin: isFirebaseAdminInitialized(),
  })
})

app.post('/livekit-token', createLiveKitTokenHandler({
  auth,
  realtimeDatabase,
  log(message) {
    if (CHAT_DEBUG) console.info(message)
  },
}))

app.use((err, _request, response, next) => {
  if (response.headersSent) {
    return next(err)
  }
  cors(corsOptions)(_request, response, () => {
    response.status(err.status || 500).json({
      error: err.code || 'server-error',
      message: err.message || 'An unexpected error occurred.',
    })
  })
})

const httpServer = createServer(app)
const io = new Server(httpServer, {
  cors: corsOptions,
  connectTimeout: 65_000,
  pingInterval: 25_000,
  pingTimeout: 20_000,
})

io.use((socket, next) => {
  const origin = socket.handshake.headers.origin
  if (isAllowedFrontendOrigin(origin)) return next()
  if (CHAT_DEBUG) console.warn(`[socket.io] Rejected origin in handshake: ${origin}`)
  return next(new Error('This origin is not allowed to access the chat server.'))
})

io.use(async (socket, next) => {
  const token = socket.handshake.auth?.token
  if (!token || typeof token !== 'string') {
    if (CHAT_DEBUG) console.warn('[socket.io] Connection without token from', socket.handshake.headers.origin)
    const error = new Error('A Firebase sign-in token is required.')
    error.data = { code: 'invalid-token', reason: 'A Firebase sign-in token is required.' }
    return next(error)
  }
  try {
    const decoded = await auth.verifyIdToken(token)
    if (CHAT_DEBUG) console.info(`[socket.io] Token verified for uid=${decoded.uid}`)
    socket.data.uid = decoded.uid
    return next()
  } catch (cause) {
    const code = cause?.code === 'auth/id-token-expired' ? 'token-expired' : 'invalid-token'
    const reason = code === 'token-expired'
      ? 'Your sign-in expired. Reconnect to refresh your session.'
      : 'Your sign-in token is invalid. Sign in again and retry.'
    if (CHAT_DEBUG) console.warn(`[socket.io] Token verification failed: ${code} - ${cause?.message}`)
    const error = new Error(reason)
    error.data = { code, reason }
    return next(error)
  }
})

const { flushAllRooms, stopPresenceListeners } = createChatServer({
  io,
  firestore,
  realtimeDatabase,
  log(message, error) {
    if (error) console.error(`[chat] ${message}`, error)
    else console.info(`[chat] ${message}`)
  },
})

createPlaybackServer({
  io,
  realtimeDatabase,
  log(message, error) {
    if (error) console.error(`[playback] ${message}`, error)
    else console.info(`[playback] ${message}`)
  },
})

console.info(`[config] Allowed frontend origins: ${[...FRONTEND_ORIGINS].join(', ')}`)
console.info(`[config] NODE_ENV=${process.env.NODE_ENV || '(not set)'}, CHAT_DEBUG=${CHAT_DEBUG}`)

httpServer.listen(PORT, '0.0.0.0', () => {
  const lanAddresses = Object.values(networkInterfaces())
    .flatMap((interfaces) => interfaces || [])
    .filter((address) => !address.internal && (address.family === 'IPv4' || address.family === 4))
    .map((address) => address.address)
    .filter(isPrivateIpv4)
  const uniqueLanAddresses = [...new Set(lanAddresses)]
  const networkUrls = uniqueLanAddresses.map((address) => `http://${address}:${PORT}`)
  console.info(`Watch Party chat server listening at http://localhost:${PORT}${networkUrls.length ? ` and ${networkUrls.join(', ')}` : ''}.`)
})

let shuttingDown = false
async function shutdown(signal) {
  if (shuttingDown) return
  shuttingDown = true
  io.chatShuttingDown = true
  console.info(`${signal} received; draining chat message and mutation queues before shutdown.`)
  try {
    await flushAllRooms()
  } catch (error) {
    console.error('Chat queues did not drain cleanly before shutdown.', error)
  }
  await new Promise((resolve) => {
    try {
      httpServer.close(() => resolve())
      io.engine.close()
    } catch {
      resolve()
    }
  })
  stopPresenceListeners()
}

process.once('SIGTERM', () => void shutdown('SIGTERM'))
process.once('SIGINT', () => void shutdown('SIGINT'))
