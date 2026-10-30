import React, { useState, useEffect, useRef, useCallback } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ChevronDown, ChevronRight, Upload } from 'lucide-react'
import AppSidebar from '../components/common/AppSidebar'
import RoomControls, { SvgPower } from '../components/room/RoomControls'
import { LiveKitCallProvider } from '../context/LiveKitCallContext'
import { MobileRoomMembersMenu, RoomMembersSheet, RoomSettingsSheet } from '../components/room/RoomMembersSheet'
import InviteRoomDialog from '../components/room/InviteRoomDialog'
import ShutdownRoomDialog from '../components/room/ShutdownRoomDialog'
import { getRoomMemberRole } from '../components/room/RoomMemberAvatar'
import RoomRightPanel, { RoomTabBar } from '../components/room/RoomRightPanel'
import RoomLoadingSkeleton from '../components/room/RoomLoadingSkeleton'
import LocalVideoPlayer from '../components/room/LocalVideoPlayer'
import ReplaceVideoDialog from '../components/room/ReplaceVideoDialog'
import { useLocalPlaybackSync } from '../components/room/useLocalPlaybackSync'
import PlaybackStatusPill from '../components/common/PlaybackStatusPill'
import ToastNotice from '../components/common/ToastNotice'
import { getRoomByCode, subscribeToRoomCode, canUserEnterRoom, cleanupDeletedJoinedRoom, removeJoinedRoom, updateRoomControllers } from '../services/roomService'
import { getNetworkMessage, isNetworkError, READ_WRITE_TIMEOUT_MS } from '../services/networkUtils'
import {
  ROOM_PRESENCE_MAX_RETRY_ATTEMPTS,
  ROOM_PRESENCE_RETRY_BACKOFF_MS,
  ROOM_PRESENCE_RETRY_WINDOW_MS,
} from '../services/roomPresenceConstants'
import {
  getCachedRoom,
  getCachedUserRooms,
  hasRoomAvatarImageData,
} from '../services/roomCache'
import DeleteRoomDialog from '../components/dashboard/DeleteRoomDialog'
import { useAuth } from '../context/AuthContext'
import { useSettings } from '../context/SettingsContext'
import { resolveAvatarSource, DEFAULT_AVATAR_URL } from '../services/avatar'
import { PRESENCE_HIDDEN_DELAY_MS } from '../services/presenceService'
import {
  connectRoomChat,
  createClientTempId,
  deleteRoomChatMessage,
  editRoomChatMessage,
  loadOlderRoomChat,
  sendRoomChatMessage,
  sendRoomReaction,
  setRoomChatSlowMode,
  sendRoomChatTyping,
  stopRoomChatTyping,
  requestRoomChatProfiles,
  removeRoomMember,
  closeRoomForEveryone,
} from '../services/chatSocketService'

// Exact Hyperbeam vector SVGs extracted from original app.js
const SvgBackArrow = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} xmlns="http://www.w3.org/2000/svg">
    <path d="M20 11v2H8l5.5 5.5-1.42 1.42L4.16 12l7.92-7.92L13.5 5.5 8 11h12z"/>
  </svg>
)

const SvgSettingsGear = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} xmlns="http://www.w3.org/2000/svg">
    <path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 00.12-.61l-1.92-3.32a.488.488 0 00-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54A.484.484 0 0014 2.3h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.81 8.77c-.12.21-.08.47.12.61L4.96 11c-.05.3-.07.62-.07.94s.02.64.07.94l-2.03 1.58a.49.49 0 00-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z"/>
  </svg>
)

const SvgAddUser = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} xmlns="http://www.w3.org/2000/svg">
    <path d="M15 14c-2.67 0-8 1.33-8 4v2h16v-2c0-2.67-5.33-4-8-4zm-9-4V7H4v3H1v2h3v3h2v-3h3v-2H6zm9 2a4 4 0 100-8 4 4 0 000 8z"/>
  </svg>
)

const SUPPORTED_VIDEO_EXTENSIONS = Object.freeze([
  'mp4', 'mkv', 'webm', 'mov', 'avi', 'm4v', 'wmv', 'flv', 'ts', 'mpg', 'mpeg', '3gp', 'ogv', 'ogg',
])
const SUPPORTED_VIDEO_EXTENSION_SET = new Set(SUPPORTED_VIDEO_EXTENSIONS)

function isSupportedVideoFile(file) {
  if (!file) return false
  const lastDot = typeof file.name === 'string' ? file.name.lastIndexOf('.') : -1
  const extension = lastDot > 0 ? file.name.slice(lastDot + 1).toLowerCase() : ''
  if (extension && SUPPORTED_VIDEO_EXTENSION_SET.has(extension)) return true
  if (typeof file.type === 'string' && file.type.startsWith('video/')) return true
  return false
}

function RoomResizeHandle({ direction = 'vertical', onPointerDown, className = '', label, style }) {
  const isHorizontal = direction === 'horizontal'
  return (
    <div
      role="separator"
      aria-orientation={isHorizontal ? 'horizontal' : 'vertical'}
      aria-label={label}
      onPointerDown={onPointerDown}
      className={`${isHorizontal ? 'w-full h-1.5 cursor-row-resize' : 'w-1.5 h-full cursor-col-resize'} relative z-20 flex-shrink-0 touch-none bg-[var(--hb-bg-screen)] hover:bg-[var(--hb-purple)]/70 active:bg-[var(--hb-purple)] transition-colors ${className}`}
      style={style}
    />
  )
}

function RoomMediaStage({ media, onUpload, playback, isMobile, isDesktopWidth }) {
  const titleOffsetLeft = isDesktopWidth ? 24 : isMobile ? 14 : 20
  const titleOffsetTop = isDesktopWidth ? 20 : isMobile ? 12 : 16
  const titleContainerStyle = {
    left: `calc(${titleOffsetLeft}px + env(safe-area-inset-left, 0px))`,
    top: `calc(${titleOffsetTop}px + env(safe-area-inset-top, 0px))`,
    maxWidth: `calc(100% - ${titleOffsetLeft}px - 8px)`,
  }
  const titleFontSize = isDesktopWidth
    ? 'clamp(22px, 0.9vw + 12px, 24px)'
    : isMobile
      ? 'clamp(16px, 4.2vw, 18px)'
      : 'clamp(19px, 1.2vw + 10px, 20px)'

  return (
    <div className="relative flex-1 min-h-0 w-full bg-black flex items-center justify-center overflow-hidden">
      {!media && playback?.roomFile?.name && (
        <div
          className="pointer-events-none absolute z-10 flex items-center gap-2 select-none"
          style={titleContainerStyle}
        >
          <span aria-hidden="true" className="h-5 w-1 shrink-0 rounded-sm bg-[var(--hb-purple)]" />
          <div className="pointer-events-auto min-w-0 max-w-[70vw] sm:max-w-[50vw] md:max-w-[40vw] overflow-hidden">
            <span
              className="block truncate whitespace-nowrap font-lato font-semibold text-[var(--hb-on-bg-primary)]"
              style={{ fontSize: titleFontSize, textShadow: '0 1px 3px rgba(0,0,0,0.85)' }}
              title={playback.roomFile.name}
            >
              {playback.roomFile.name}
            </span>
          </div>
        </div>
      )}
      {media ? (
        <LocalVideoPlayer
          media={{ url: media.url, name: media.name, duration: media.duration, file: media.file }}
          playback={playback}
          isMobile={isMobile}
          isDesktopWidth={isDesktopWidth}
        />
      ) : (
        <div className="w-full h-full p-2 sm:p-4 flex flex-col items-center justify-center gap-1.5 text-center text-[var(--hb-on-bg-primary)]">
          <img
            src="/assets/images/no-media.png"
            alt=""
            aria-hidden="true"
            className="w-1/3 max-w-56 max-h-[40%] object-contain flex-shrink-0"
          />
          <h2 className="font-plein text-lg sm:text-2xl font-bold leading-tight">No media files yet</h2>
          <p className="text-xs sm:text-sm text-[var(--hb-on-bg-secondary)]">Please upload your photos or video.</p>
          <button
            type="button"
            onClick={onUpload}
            className="mt-1 bg-[var(--hb-purple)] hover:bg-[var(--hb-purple-lighten)] active:scale-[0.98] text-[var(--hb-on-accent)] font-plein font-semibold text-sm px-5 py-2.5 rounded-lg flex items-center gap-2 transition-all cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>Upload media</span>
          </button>
        </div>
      )}
    </div>
  )
}

class RoomErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error }
  }

  componentDidCatch(error, errorInfo) {
    console.error('RoomErrorBoundary caught an error:', error, errorInfo)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="room-container flex flex-col items-center justify-center h-full h-[100dvh] w-full bg-[var(--hb-bg-300)] text-[var(--hb-on-bg-primary)] p-6 select-none font-sans">
          <div className="max-w-md text-center flex flex-col items-center">
            <svg className="w-12 h-12 text-[var(--hb-red)] mb-4 fill-current" viewBox="0 0 24 24">
              <path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z" />
            </svg>
            <h2 className="text-[20px] font-bold text-[var(--hb-on-bg-primary)] mb-2">Something went wrong</h2>
            <p className="text-[var(--hb-red)] text-sm mb-6">
              {this.state.error?.message || 'Failed to display room content.'}
            </p>
            <Link
              to="/room"
              className="px-4 py-2 bg-[var(--hb-purple)] hover:bg-[var(--hb-purple-lighten)] text-[var(--hb-on-accent)] font-semibold rounded-[4px] text-sm transition-colors cursor-pointer"
            >
              Back to Rooms
            </Link>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

export default function RoomView() {
  const navigate = useNavigate()
  const { id } = useParams()
  const { user } = useAuth()
  const { displayName, username, avatarSrc } = useSettings()
  const [resolvedRoom, setResolvedRoom] = useState(() => {
    if (typeof window === 'undefined' || !id) return null
    const cached = getCachedRoom(id)
    if (cached) return cached
    if (user?.uid) {
      const owned = getCachedUserRooms(user.uid) || []
      const found = owned.find((r) => r.roomCode === id || r.id === id || r.roomId === id)
      if (found) return { ...found, uid: user.uid }
    }
    return null
  })
  const [roomLookupResolved, setRoomLookupResolved] = useState(false)
  const [loadedRoomKey, setLoadedRoomKey] = useState(null)
  const [presenceReady, setPresenceReady] = useState(false)
  const [readyRoomKey, setReadyRoomKey] = useState(null)
  const [roomMembers, setRoomMembers] = useState([])
  const [roomToast, setRoomToast] = useState(null)
  const [reactionBatch, setReactionBatch] = useState(null)
  const activeReactionErrorRef = useRef(null)
  const roleDataReadyRoomRef = useRef(null)
  const [chatMessages, setChatMessages] = useState([])
  const [chatProfiles, setChatProfiles] = useState({})
  const chatProfilesRef = useRef({})
  chatProfilesRef.current = chatProfiles
  const pendingProfileRequestsRef = useRef(new Set())
  const [chatStatus, setChatStatus] = useState('connecting')
  const [chatTypingUsers, setChatTypingUsers] = useState([])
  const chatTypingUserTimersRef = useRef(new Map())
  const roomToastRef = useRef(roomToast)
  const chatStatusRef = useRef(chatStatus)
  const chatReconnectToastTimerRef = useRef(null)
  const chatResumeToastSuppressedRef = useRef(false)
  const userRef = useRef(user)
  roomToastRef.current = roomToast
  chatStatusRef.current = chatStatus
  userRef.current = user
  const [chatCooldownUntilMs, setChatCooldownUntilMs] = useState(0)
  const [chatSlowModeIntervalSeconds, setChatSlowModeIntervalSeconds] = useState(2)
  const [hasOlderChatHistory, setHasOlderChatHistory] = useState(false)
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const [isShutdownDialogOpen, setIsShutdownDialogOpen] = useState(false)
  const [isInviteDialogOpen, setIsInviteDialogOpen] = useState(false)
  const [isMembersSheetOpen, setIsMembersSheetOpen] = useState(false)
  const [isRoomSettingsSheetOpen, setIsRoomSettingsSheetOpen] = useState(false)
  const closeMembersSheet = useCallback(() => setIsMembersSheetOpen(false), [])
  const closeRoomSettingsSheet = useCallback(() => setIsRoomSettingsSheetOpen(false), [])
  const roomKey = `${user?.uid || ''}:${id || ''}`
  const isLeavingRef = useRef(false)
  const memberProfileRef = useRef(null)
  const roomPresenceControllerRef = useRef(null)
  const roomPresenceReadyRef = useRef(false)
  const chatTempIdPrefixRef = useRef('message')
  const pendingChatSendsRef = useRef(new Map())
  const historyCursorRef = useRef(null)
  const historyLoadingRef = useRef(false)
  const lastOwnChatMessageTimeRef = useRef(0)
  const chatActionOperationsRef = useRef(new Map())
  const deletedChatMessageIdsRef = useRef(new Set())
  const chatRoomKeyRef = useRef(roomKey)
  chatRoomKeyRef.current = roomKey
  memberProfileRef.current = {
    username: username || displayName || user?.displayName || 'User',
    name: displayName || user?.displayName || username || 'User',
    avatar: avatarSrc,
  }

  const clearChatTypingUsers = useCallback(() => {
    for (const timer of chatTypingUserTimersRef.current.values()) clearTimeout(timer)
    chatTypingUserTimersRef.current.clear()
    setChatTypingUsers([])
  }, [])

  const upsertChatTypingUser = useCallback((payload) => {
    const uid = typeof payload?.uid === 'string' ? payload.uid : ''
    if (!uid || uid === userRef.current?.uid) return
    const typingUser = {
      uid,
      name: typeof payload.name === 'string' && payload.name.trim() ? payload.name.trim() : 'Someone',
      avatar: typeof payload.avatar === 'string' ? payload.avatar : '',
    }
    const existingTimer = chatTypingUserTimersRef.current.get(uid)
    if (existingTimer) clearTimeout(existingTimer)
    const timer = setTimeout(() => {
      if (chatTypingUserTimersRef.current.get(uid) !== timer) return
      chatTypingUserTimersRef.current.delete(uid)
      setChatTypingUsers((previous) => previous.filter((user) => user.uid !== uid))
    }, 3000)
    chatTypingUserTimersRef.current.set(uid, timer)
    setChatTypingUsers((previous) => {
      const index = previous.findIndex((user) => user.uid === uid)
      if (index >= 0) return previous.map((user, userIndex) => userIndex === index ? typingUser : user)
      return previous.length >= 10 ? previous : [...previous, typingUser]
    })
  }, [])

  const removeChatTypingUser = useCallback((uid) => {
    if (typeof uid !== 'string' || !uid) return
    const timer = chatTypingUserTimersRef.current.get(uid)
    if (timer) clearTimeout(timer)
    chatTypingUserTimersRef.current.delete(uid)
    setChatTypingUsers((previous) => previous.filter((user) => user.uid !== uid))
  }, [])

  const handleChatTypingChange = useCallback((value) => {
    if (typeof value === 'string' && value.trim()) sendRoomChatTyping(id)
    else stopRoomChatTyping(id)
  }, [id])

  const handleChatTypingStop = useCallback(() => stopRoomChatTyping(id), [id])

  const clearChatReconnectToastTimer = useCallback(() => {
    if (chatReconnectToastTimerRef.current !== null) {
      clearTimeout(chatReconnectToastTimerRef.current)
      chatReconnectToastTimerRef.current = null
    }
  }, [])

  const scheduleChatReconnectToast = useCallback(() => {
    if (chatResumeToastSuppressedRef.current || chatReconnectToastTimerRef.current !== null) return
    chatReconnectToastTimerRef.current = setTimeout(() => {
      chatReconnectToastTimerRef.current = null
      if (
        chatResumeToastSuppressedRef.current ||
        (chatStatusRef.current !== 'connecting' && chatStatusRef.current !== 'reconnecting')
      ) return
      const currentToast = roomToastRef.current
      if (currentToast?.title === 'Chat issue' && currentToast?.message === 'Connecting to chat server…') return
      setRoomToast({ type: 'error', title: 'Chat issue', message: 'Connecting to chat server…' })
    }, 8000)
  }, [])

  const handleChatState = useCallback((status) => {
    chatStatusRef.current = status
    setChatStatus(status)
    if (status === 'joined') {
      clearChatReconnectToastTimer()
      chatResumeToastSuppressedRef.current = false
      setRoomToast((currentToast) => (
        currentToast?.title === 'Chat issue' && currentToast?.message === 'Connecting to chat server…'
          ? null
          : currentToast
      ))
      return
    }
    if (status === 'connecting' || status === 'reconnecting') scheduleChatReconnectToast()
    else clearChatReconnectToastTimer()
  }, [clearChatReconnectToastTimer, scheduleChatReconnectToast])

  const showChatError = useCallback((error) => {
    const code = error?.code || ''
    if (code === 'network/timeout' || code === 'server-reconnecting') {
      scheduleChatReconnectToast()
      return
    }
    let message = ''
    if (code === 'not_a_member' || code === 'not-in-room') {
      message = 'You are not recognized as a member of this room yet. Rejoin to retry.'
    } else if (code === 'token_expired' || code === 'token-expired') {
      message = 'Your session expired. Reconnecting…'
    } else if (code === 'token_invalid' || code === 'invalid-token') {
      message = 'Your sign-in token is invalid. Please sign in again.'
    } else if (code === 'origin_not_allowed') {
      message = 'Connection not allowed from this address.'
    } else if (code === 'room_not_found' || code === 'room-not-found') {
      message = 'This room could not be found.'
    } else if (isNetworkError(error)) {
      message = getNetworkMessage(error)
    } else {
      message = error?.message || 'The chat request could not be completed. Please try again.'
    }
    if (error?.code === 'rate-limit' && Number.isFinite(error.retryAfterMs)) {
      setChatCooldownUntilMs(Date.now() + Math.max(0, error.retryAfterMs))
    }
    setRoomToast({ type: 'error', title: 'Chat issue', message })
  }, [scheduleChatReconnectToast])

  const showReactionError = useCallback((error) => {
    const message = isNetworkError(error)
      ? getNetworkMessage(error)
      : (error?.message || 'The reaction could not be sent. Please try again.')
    if (activeReactionErrorRef.current === message && roomToastRef.current?.type === 'error' && roomToastRef.current?.message === message) {
      return
    }
    activeReactionErrorRef.current = message
    setRoomToast({ type: 'error', title: 'Reaction issue', message })
  }, [])

  const showGifError = useCallback((error, retry) => {
    const offline = error?.code === 'network/offline' || (typeof navigator !== 'undefined' && navigator.onLine === false)
    const message = offline ? "You're offline" : (error?.message || 'GIFs could not be loaded. Please try again.')
    setRoomToast({
      type: 'error',
      title: offline ? 'Chat issue' : 'GIF issue',
      message,
      ...(typeof retry === 'function' ? { actionLabel: 'Retry', onAction: retry } : {}),
    })
  }, [])

  const handleSendReaction = useCallback((type) => {
    return sendRoomReaction(type)
  }, [])

  const mergeChatMessage = useCallback((message, deliveryStatus) => {
    if (!message?.id) return
    if (message.senderUid === user?.uid && deliveryStatus === 'sent') {
      lastOwnChatMessageTimeRef.current = Math.max(
        lastOwnChatMessageTimeRef.current,
        Number(message.serverTimeMs) || 0,
      )
    }
    if (deliveryStatus === 'sent' && message.clientTempId && pendingChatSendsRef.current.has(message.clientTempId)) {
      pendingChatSendsRef.current.set(message.clientTempId, 'confirmed')
    }
    setChatMessages((previous) => {
      const matchIndex = previous.findIndex((current) =>
        current.id === message.id || (
          message.clientTempId && current.senderUid === message.senderUid &&
          current.clientTempId === message.clientTempId
        ),
      )
      const nextMessage = {
        ...message,
        ...(deliveryStatus ? { deliveryStatus } : {}),
      }
      if (matchIndex < 0) return [...previous, nextMessage]
      const updated = previous.slice()
      updated[matchIndex] = { ...updated[matchIndex], ...nextMessage }
      if (updated[matchIndex].deliveryStatus === 'delivered' && nextMessage.deliveryStatus === 'sent') {
        updated[matchIndex].deliveryStatus = 'delivered'
      }
      return updated
    })
  }, [user?.uid])

  const replaceChatHistory = useCallback((history, metadata = {}) => {
    historyCursorRef.current = metadata.cursor || null
    setHasOlderChatHistory(Boolean(metadata.hasOlder))
    const historyMessages = history || []
    const latestOwnMessageTime = historyMessages.reduce((latest, message) =>
      message.senderUid === user?.uid ? Math.max(latest, Number(message.serverTimeMs) || 0) : latest,
      0,
    )
    lastOwnChatMessageTimeRef.current = Math.max(lastOwnChatMessageTimeRef.current, latestOwnMessageTime)
    setChatMessages((previous) => {
      const next = new Map()
      const newestHistoryTime = historyMessages.reduce((newest, message) =>
        Math.max(newest, Number(message.serverTimeMs) || 0), 0,
      )
      for (const message of historyMessages) {
        if (message.clientTempId && pendingChatSendsRef.current.has(message.clientTempId)) {
          pendingChatSendsRef.current.set(message.clientTempId, 'confirmed')
        }
        next.set(message.id, {
          ...message,
          ...(message.senderUid === user?.uid ? { deliveryStatus: 'delivered' } : {}),
        })
      }
      for (const message of previous) {
        if (deletedChatMessageIdsRef.current.has(message.id)) continue
        const byId = next.get(message.id)
        const byTempId = message.clientTempId
          ? Array.from(next.values()).find((candidate) =>
              candidate.senderUid === message.senderUid && candidate.clientTempId === message.clientTempId,
            )
          : null
        if (byId || byTempId) continue
        if (
          message.deliveryStatus === 'sending' || message.deliveryStatus === 'failed' ||
          Number(message.serverTimeMs) >= newestHistoryTime
        ) {
          next.set(message.id, message)
        }
      }
      return Array.from(next.values()).sort((left, right) => left.serverTimeMs - right.serverTimeMs)
    })
  }, [user?.uid])

  useEffect(() => {
    if (!user?.uid) return
    const ownName = displayName || user.displayName || username || 'You'
    const ownAvatar = resolveAvatarSource(avatarSrc) || DEFAULT_AVATAR_URL
    setChatProfiles((prev) => {
      const existing = prev[user.uid]
      if (existing && existing.name === ownName && existing.avatar === ownAvatar && existing.username === (username || '')) {
        return prev
      }
      return {
        ...prev,
        [user.uid]: {
          name: ownName,
          username: username || '',
          avatar: ownAvatar,
        },
      }
    })
  }, [user?.uid, user?.displayName, displayName, username, avatarSrc])

  const requestMissingProfiles = useCallback((messagesToScan) => {
    if (!Array.isArray(messagesToScan) || messagesToScan.length === 0) return
    const currentProfiles = chatProfilesRef.current
    const pending = pendingProfileRequestsRef.current
    const missingUids = []

    for (const msg of messagesToScan) {
      const uid = msg?.senderUid
      if (!uid) continue
      if (msg.name && msg.avatar) continue
      if (!currentProfiles[uid] && !pending.has(uid)) {
        pending.add(uid)
        missingUids.push(uid)
      }
    }

    if (missingUids.length === 0) return

    void requestRoomChatProfiles(missingUids)
      .then((response) => {
        if (response?.ok && response?.profiles) {
          setChatProfiles((previous) => ({
            ...previous,
            ...response.profiles,
          }))
        }
      })
      .catch((err) => {
        console.warn('[chat] Failed to fetch profiles for uids:', missingUids, err)
      })
      .finally(() => {
        for (const u of missingUids) {
          pending.delete(u)
        }
      })
  }, [])

  const submitChatMessage = useCallback((text, existingTempId = null, messageOptions = {}) => {
    if (!user?.uid) return null
    const sendRoomKey = roomKey
    const clientTempId = existingTempId || createClientTempId(chatTempIdPrefixRef.current)
    const messageType = messageOptions.type === 'gif' ? 'gif' : 'text'
    pendingChatSendsRef.current.set(clientTempId, 'sending')
    const pendingMessage = {
      id: `pending:${clientTempId}`,
      senderUid: user.uid,
      text: messageType === 'gif' ? '' : String(text),
      ...(messageType === 'gif' ? { type: 'gif', gifUrl: messageOptions.gifUrl } : {}),
      serverTimeMs: Date.now(),
      clientTempId,
      deliveryStatus: 'sending',
    }
    mergeChatMessage(pendingMessage, 'sending')
    void sendRoomChatMessage(text, clientTempId, messageOptions)
      .then((response) => {
        if (chatRoomKeyRef.current !== sendRoomKey) return
        pendingChatSendsRef.current.delete(clientTempId)
        if (Number.isFinite(response.cooldownUntilMs)) setChatCooldownUntilMs(response.cooldownUntilMs)
        mergeChatMessage(response.message, 'sent')
      })
      .catch((error) => {
        if (chatRoomKeyRef.current !== sendRoomKey) return
        const alreadyConfirmed = pendingChatSendsRef.current.get(clientTempId) === 'confirmed'
        pendingChatSendsRef.current.delete(clientTempId)
        if (alreadyConfirmed) return
        setChatMessages((previous) => previous.map((message) => {
          if (message.senderUid !== user.uid || message.clientTempId !== clientTempId) return message
          if (message.deliveryStatus === 'sent' && !String(message.id).startsWith('pending:')) return message
          return { ...message, deliveryStatus: 'failed' }
        }))
        if (messageType === 'gif' && (error?.code === 'network/offline' || (typeof navigator !== 'undefined' && navigator.onLine === false))) {
          setRoomToast({ type: 'error', title: 'Chat issue', message: "You're offline" })
        } else {
          showChatError(error)
        }
      })
    return clientTempId
  }, [user?.uid, user?.displayName, displayName, username, avatarSrc, roomKey, mergeChatMessage, showChatError])

  const retryChatMessage = useCallback((message) => {
    if (!message?.clientTempId) return
    submitChatMessage(message.text, message.clientTempId, {
      type: message.type,
      gifUrl: message.gifUrl,
    })
  }, [submitChatMessage])

  const submitChatGif = useCallback((gifUrl) => {
    if (!gifUrl || !user?.uid) return null
    return submitChatMessage('', null, { type: 'gif', gifUrl })
  }, [submitChatMessage, user?.uid])

  const getChatActionOperationId = useCallback((type, messageId, signature) => {
    const key = `${type}:${messageId}`
    const previous = chatActionOperationsRef.current.get(key)
    if (previous?.signature === signature) return previous.operationId
    const operationId = createClientTempId(type)
    chatActionOperationsRef.current.set(key, { signature, operationId })
    return operationId
  }, [])

  const editChatMessage = useCallback(async (messageId, text) => {
    const operationId = getChatActionOperationId('edit', messageId, text)
    try {
      const response = await editRoomChatMessage(messageId, text, operationId)
      chatActionOperationsRef.current.delete(`edit:${messageId}`)
      if (response.message) mergeChatMessage(response.message)
      return response
    } catch (error) {
      showChatError(error)
      throw error
    }
  }, [getChatActionOperationId, mergeChatMessage, showChatError])

  const deleteChatMessage = useCallback(async (messageId) => {
    const operationId = getChatActionOperationId('delete', messageId, messageId)
    try {
      const response = await deleteRoomChatMessage(messageId, operationId)
      chatActionOperationsRef.current.delete(`delete:${messageId}`)
      setChatMessages((previous) => previous.filter((message) => message.id !== messageId))
      return response
    } catch (error) {
      showChatError(error)
      throw error
    }
  }, [getChatActionOperationId, showChatError])

  const loadOlderChatHistory = useCallback(async () => {
    if (historyLoadingRef.current || !historyCursorRef.current || !hasOlderChatHistory) {
      return { messages: [], hasOlder: hasOlderChatHistory }
    }
    historyLoadingRef.current = true
    try {
      const page = await loadOlderRoomChat(historyCursorRef.current)
      historyCursorRef.current = page.cursor || null
      setHasOlderChatHistory(Boolean(page.hasOlder))
      const olderMessages = Array.isArray(page.messages) ? page.messages : []
      requestMissingProfiles(olderMessages)
      setChatMessages((previous) => {
        const combined = new Map(previous.map((message) => [message.id, message]))
        for (const message of olderMessages) {
          combined.set(message.id, { ...message, ...(message.senderUid === user?.uid ? { deliveryStatus: 'delivered' } : {}) })
        }
        return Array.from(combined.values()).sort((left, right) =>
          Number(left.serverTimeMs) - Number(right.serverTimeMs) || left.id.localeCompare(right.id),
        )
      })
      return { ...page, messages: olderMessages }
    } catch (error) {
      showChatError(error)
      throw error
    } finally {
      historyLoadingRef.current = false
    }
  }, [hasOlderChatHistory, requestMissingProfiles, showChatError, user?.uid])

  const changeChatSlowMode = useCallback(async (intervalSeconds) => {
    try {
      const response = await setRoomChatSlowMode(intervalSeconds)
      setChatSlowModeIntervalSeconds(response.intervalSeconds)
      return response
    } catch (error) {
      showChatError(error)
      throw error
    }
  }, [showChatError])

  useEffect(() => {
    clearChatTypingUsers()
    setChatMessages([])
    setChatProfiles({})
    pendingProfileRequestsRef.current.clear()
    chatStatusRef.current = 'connecting'
    setChatStatus('connecting')
    setChatCooldownUntilMs(0)
    setChatSlowModeIntervalSeconds(2)
    setHasOlderChatHistory(false)
    historyCursorRef.current = null
    chatActionOperationsRef.current.clear()
    deletedChatMessageIdsRef.current.clear()
    lastOwnChatMessageTimeRef.current = 0
    chatTempIdPrefixRef.current = 'message'
    pendingChatSendsRef.current.clear()
  }, [roomKey, clearChatTypingUsers])

  useEffect(() => {
    let hiddenSince = document.visibilityState === 'hidden' ? Date.now() : null
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        if (hiddenSince === null) hiddenSince = Date.now()
        return
      }

      if (hiddenSince === null) return
      const hiddenForMs = Date.now() - hiddenSince
      hiddenSince = null
      if (hiddenForMs >= PRESENCE_HIDDEN_DELAY_MS) {
        chatResumeToastSuppressedRef.current = true
        clearChatReconnectToastTimer()
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      clearChatReconnectToastTimer()
      chatResumeToastSuppressedRef.current = false
    }
  }, [id, user?.uid, clearChatReconnectToastTimer])

  const chatHandlersRef = useRef(null)
  const chatSocketOwnerRef = useRef({})
  chatHandlersRef.current = {
    replaceChatHistory,
    mergeChatMessage,
    showChatError,
    showReactionError,
    upsertChatTypingUser,
    removeChatTypingUser,
    clearChatTypingUsers,
    navigate,
    userUid: user?.uid,
    roomCode: id,
    requestMissingProfiles,
    updateProfiles: (profiles) => {
      if (!profiles || typeof profiles !== 'object') return
      setChatProfiles((previous) => ({ ...previous, ...profiles }))
    },
    updateSingleProfile: (payload) => {
      if (!payload?.uid) return
      setChatProfiles((previous) => ({
        ...previous,
        [payload.uid]: {
          name: payload.name,
          username: payload.username,
          avatar: payload.avatar,
        },
      }))
    },
  }

  useEffect(() => {
    if (!id || !user?.uid || !presenceReady || readyRoomKey !== roomKey) return undefined
    handleChatState('connecting')
    const disconnect = connectRoomChat({
      user: userRef.current,
      roomCode: id,
      sessionOwner: chatSocketOwnerRef.current,
      isPresenceReady: () => roomPresenceReadyRef.current,
      onState: handleChatState,
      onProfiles: (profiles) => {
        chatHandlersRef.current?.updateProfiles(profiles)
      },
      onProfileUpdated: (payload) => {
        chatHandlersRef.current?.updateSingleProfile(payload)
      },
      onHistory: (history, metadata) => {
        chatHandlersRef.current?.replaceChatHistory(history, metadata)
        chatHandlersRef.current?.requestMissingProfiles(history)
        const cooldownRemainingMs = Number(metadata?.cooldownRemainingMs) || 0
        setChatCooldownUntilMs(cooldownRemainingMs > 0 ? Date.now() + cooldownRemainingMs : 0)
      },
      onClientTempIdPrefix: (prefix) => {
        if (typeof prefix === 'string' && prefix) chatTempIdPrefixRef.current = prefix
      },
      onMessage: (message) => {
        chatHandlersRef.current?.mergeChatMessage(
          message,
          message.senderUid === chatHandlersRef.current?.userUid ? 'sent' : undefined,
        )
        chatHandlersRef.current?.requestMissingProfiles([message])
      },
      onMessageEdited: (message) => {
        chatHandlersRef.current?.mergeChatMessage(message)
        chatHandlersRef.current?.requestMissingProfiles([message])
      },
      onMessageDeleted: (messageId) => {
        deletedChatMessageIdsRef.current.add(messageId)
        setChatMessages((previous) => previous.filter((message) => message.id !== messageId))
      },
      onDelivered: (messageId) => setChatMessages((previous) => previous.map((message) =>
        message.id === messageId ? { ...message, deliveryStatus: 'delivered' } : message,
      )),
      onSlowMode: (intervalSeconds) => {
        const interval = Number(intervalSeconds)
        if (!Number.isFinite(interval) || interval <= 0) return
        setChatSlowModeIntervalSeconds(interval)
        const lastSentAt = lastOwnChatMessageTimeRef.current
        const remainingMs = lastSentAt
          ? Math.max(0, interval * 1000 - (Date.now() - lastSentAt))
          : 0
        setChatCooldownUntilMs(remainingMs > 0 ? Date.now() + remainingMs : 0)
      },
      onError: (error) => chatHandlersRef.current?.showChatError(error),
      onReactionBatch: (batch) => setReactionBatch(batch),
      onReactionError: (err) => chatHandlersRef.current?.showReactionError(err),
      onTyping: (payload) => chatHandlersRef.current?.upsertChatTypingUser(payload),
      onTypingStopped: (uid) => chatHandlersRef.current?.removeChatTypingUser(uid),
      onTypingReset: () => chatHandlersRef.current?.clearChatTypingUsers(),
      onForcedLeave: (payload) => {
        if (isLeavingRef.current) return
        const reason = payload?.reason
        if (!['removed', 'room-deleted', 'taken-over'].includes(reason)) return
        void roomPresenceControllerRef.current?.stop()
        const toast = reason === 'taken-over'
          ? { type: 'error', title: 'Room opened in another tab', message: 'This room was opened in another tab.' }
          : reason === 'room-deleted'
            ? { type: 'error', title: 'Room deleted', message: 'This room was deleted.' }
            : { type: 'error', title: 'Removed from room', message: 'You have been removed from the room.' }
        if (reason === 'room-deleted') {
          void cleanupDeletedJoinedRoom(chatHandlersRef.current?.userUid, chatHandlersRef.current?.roomCode).catch(() => {})
        }
        chatHandlersRef.current?.navigate('/rooms', { replace: true, state: { toast } })
      },
    })
    return () => {
      clearChatReconnectToastTimer()
      stopRoomChatTyping(id)
      clearChatTypingUsers()
      disconnect()
      setChatMessages([])
      setChatProfiles({})
      setHasOlderChatHistory(false)
      setChatStatus('connecting')
      deletedChatMessageIdsRef.current = new Set()
    }
  }, [id, user?.uid, presenceReady, readyRoomKey, roomKey, handleChatState, clearChatReconnectToastTimer, clearChatTypingUsers])

  useEffect(() => {
    if (!id) return
    let active = true
    let lookupSettled = false
    let attempts = 0
    let onlineRetryUsed = false
    let retryWindowStartedAt = null
    let activeWindowElapsedMs = 0
    let activeWindowSince = null
    let hiddenAt = null
    let retryTimer = null
    let timeoutTimer = null
    let didRoomNotExist = false
    let unsubscribeRoomCode = null
    setRoomLookupResolved(false)
    setLoadedRoomKey(null)

    const clearRetryTimers = () => {
      if (retryTimer !== null) clearTimeout(retryTimer)
      if (timeoutTimer !== null) clearTimeout(timeoutTimer)
      retryTimer = null
      timeoutTimer = null
    }
    const elapsedRetryMs = () => {
      if (retryWindowStartedAt === null) return 0
      return activeWindowElapsedMs + (activeWindowSince === null ? 0 : Math.max(0, Date.now() - activeWindowSince))
    }
    const openRetryWindow = (error) => {
      if (retryWindowStartedAt === null) {
        retryWindowStartedAt = Date.now()
        activeWindowSince = hiddenAt === null ? Date.now() : null
        setRoomToast({
          type: 'error',
          title: 'Room connection issue',
          message: isNetworkError(error)
            ? getNetworkMessage(error)
            : getNetworkMessage(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'timeout'),
        })
      }
      if (hiddenAt !== null) return
      if (timeoutTimer === null) {
        timeoutTimer = setTimeout(() => {
          timeoutTimer = null
          if (!active || lookupSettled) return
          active = false
          navigate('/rooms', {
            replace: true,
            state: {
              toast: {
                type: 'error',
                title: 'Could not open room',
                message: getNetworkMessage(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'timeout'),
              },
            },
          })
        }, Math.max(0, ROOM_PRESENCE_RETRY_WINDOW_MS - elapsedRetryMs()))
      }
      if (navigator.onLine !== false && attempts < ROOM_PRESENCE_MAX_RETRY_ATTEMPTS && retryTimer === null) {
        const delay = attempts === 0 ? 0 : ROOM_PRESENCE_RETRY_BACKOFF_MS[attempts - 1] || ROOM_PRESENCE_RETRY_BACKOFF_MS.at(-1)
        retryTimer = setTimeout(() => {
          retryTimer = null
          void loadRoom()
        }, delay)
      }
    }
    const finishLookup = () => {
      lookupSettled = true
      clearRetryTimers()
      window.removeEventListener('online', handleOnline)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
    const handleRoomMissing = () => {
      if (!active || didRoomNotExist) return
      const roomWasLoaded = roomPresenceReadyRef.current
      didRoomNotExist = true
      finishLookup()
      unsubscribeRoomCode?.()
      unsubscribeRoomCode = null
      void roomPresenceControllerRef.current?.stop()
      if (user?.uid) {
        void cleanupDeletedJoinedRoom(user.uid, id).catch((error) => {
          if (import.meta.env.DEV) console.warn('Could not clean up the missing joined room:', error)
        })
      }
      active = false
      navigate('/rooms', {
        replace: true,
        state: {
          toast: roomWasLoaded
            ? { type: 'error', title: 'Room deleted', message: 'This room was deleted.' }
            : { type: 'error', title: 'Room unavailable', message: 'This room could not be found.' },
        },
      })
    }
    const handleRoomFailure = (error) => {
      if (!active || lookupSettled || didRoomNotExist) return
      if (import.meta.env.DEV) console.warn('Failed to resolve room:', error)
      openRetryWindow(error)
    }
    const loadRoom = async () => {
      if (!active || lookupSettled || document.visibilityState === 'hidden') return
      if (navigator.onLine === false) {
        handleRoomFailure(new Error('The device is offline.'))
        return
      }
      attempts += 1
      try {
        const data = await getRoomByCode(id, {
          forceRefresh: true,
          onRoomMissing: handleRoomMissing,
        })
        if (!active || lookupSettled) return
        if (!data) {
          handleRoomFailure(new Error('Room data was not available.'))
          return
        }
        finishLookup()
        setResolvedRoom(data)
        setRoomLookupResolved(true)
        setLoadedRoomKey(roomKey)
        setRoomToast((currentToast) => currentToast?.type === 'success' ? currentToast : null)
      } catch (error) {
        handleRoomFailure(error)
      }
    }
    const handleOnline = () => {
      if (retryWindowStartedAt !== null && document.visibilityState !== 'hidden') {
        const hasScheduledRetry = retryTimer !== null && attempts < ROOM_PRESENCE_MAX_RETRY_ATTEMPTS
        const hasAttemptBudget = attempts < ROOM_PRESENCE_MAX_RETRY_ATTEMPTS
        if (hasScheduledRetry || hasAttemptBudget || !onlineRetryUsed) {
          if (retryTimer !== null) clearTimeout(retryTimer)
          retryTimer = null
          if (!hasAttemptBudget) onlineRetryUsed = true
          void loadRoom()
        }
      }
    }
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        if (hiddenAt === null) hiddenAt = Date.now()
        if (activeWindowSince !== null) {
          activeWindowElapsedMs += Math.max(0, Date.now() - activeWindowSince)
          activeWindowSince = null
        }
        if (retryTimer !== null) clearTimeout(retryTimer)
        if (timeoutTimer !== null) clearTimeout(timeoutTimer)
        retryTimer = null
        timeoutTimer = null
        return
      }
      if (hiddenAt !== null) {
        hiddenAt = null
      }
      if (retryWindowStartedAt !== null && activeWindowSince === null) activeWindowSince = Date.now()
      if (retryWindowStartedAt !== null) openRetryWindow(new Error('Room connection retry resumed.'))
      else void loadRoom()
    }

    window.addEventListener('online', handleOnline)
    document.addEventListener('visibilitychange', handleVisibilityChange)
    unsubscribeRoomCode = subscribeToRoomCode(id, {
      onRoom: (data, metadata) => {
        if (!active || document.visibilityState === 'hidden' || navigator.onLine === false) return
        if (!metadata?.fromCache) roleDataReadyRoomRef.current = roomKey
        finishLookup()
        setResolvedRoom(data)
        setRoomLookupResolved(true)
        setLoadedRoomKey(roomKey)
        setRoomToast((currentToast) => currentToast?.type === 'success' ? currentToast : null)
      },
      onMissing: handleRoomMissing,
      onError: handleRoomFailure,
    })
    if (navigator.onLine === false) handleRoomFailure(new Error('The device is offline.'))
    else void loadRoom()

    return () => {
      active = false
      clearRetryTimers()
      unsubscribeRoomCode?.()
      window.removeEventListener('online', handleOnline)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [id, user?.uid, navigate, roomKey])

  useEffect(() => {
    isLeavingRef.current = false
    setPresenceReady(false)
    roomPresenceReadyRef.current = false
    setReadyRoomKey(null)
    setRoomMembers([])
    if (!id || !user?.uid || !roomLookupResolved || loadedRoomKey !== roomKey) return undefined

    let active = true
    let controller = null
    let unsubscribeMembers = null

    const redirectWithToast = (toast) => {
      if (!active) return
      navigate('/rooms', { replace: true, state: { toast } })
    }

    import('../services/roomPresenceService').then(({ startRoomPresence, subscribeRoomMembers }) => {
      if (!active) return
      unsubscribeMembers = subscribeRoomMembers(id, (members) => {
        if (active) setRoomMembers(members)
      })
      controller = startRoomPresence({
        roomCode: id,
        uid: user.uid,
        profile: memberProfileRef.current,
        maxMembers: resolvedRoom?.maxMembers,
        validateAccess: () => canUserEnterRoom({ uid: user.uid, roomCode: id, room: resolvedRoom }),
        onReady: ({ members }) => {
          if (!active) return
          setRoomMembers(members)
          setPresenceReady(true)
          roomPresenceReadyRef.current = true
          setReadyRoomKey(roomKey)
          setRoomToast((currentToast) => currentToast?.type === 'success' ? currentToast : null)
        },
        onError: ({ message }) => {
          if (active) setRoomToast({ type: 'error', title: 'Room connection issue', message })
        },
        onDenied: () => redirectWithToast({
          type: 'error',
          title: 'Room not in your account',
          message: 'Add this room to your account first.',
        }),
        onRoomMissing: () => {
          void cleanupDeletedJoinedRoom(user.uid, id).catch(() => {})
          redirectWithToast(roomPresenceReadyRef.current
            ? { type: 'error', title: 'Room deleted', message: 'This room was deleted.' }
            : { type: 'error', title: 'Room unavailable', message: 'This room could not be found.' })
        },
        onFull: () => redirectWithToast({
          type: 'error',
          title: 'Room is full',
          message: 'This room has reached its member limit.',
        }),
        onTakenOver: () => redirectWithToast({
          type: 'error',
          title: 'Room opened in another tab',
          message: 'This room was opened in another tab.',
        }),
        onTimeout: () => redirectWithToast({
          type: 'error',
          title: 'Could not connect to room',
          message: getNetworkMessage(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'timeout'),
        }),
        onClosed: () => redirectWithToast({
          type: 'success',
          title: 'Room closed',
          message: 'The room was closed by the owner or an admin.',
        }),
      })
      roomPresenceControllerRef.current = controller
    }).catch((error) => {
      unsubscribeMembers?.()
      unsubscribeMembers = null
      if (roomPresenceControllerRef.current === controller) roomPresenceControllerRef.current = null
      void controller?.stop()
      if (active) {
        setRoomToast({ type: 'error', title: 'Room connection issue', message: getNetworkMessage(error) })
      }
    })

    return () => {
      active = false
      isLeavingRef.current = true
      unsubscribeMembers?.()
      if (roomPresenceControllerRef.current === controller) roomPresenceControllerRef.current = null
      void controller?.stop()
    }
  }, [id, user?.uid, roomLookupResolved, loadedRoomKey, roomKey, resolvedRoom?.maxMembers, navigate])

  const room = {
    id: id || '',
    name: resolvedRoom?.roomTitle || resolvedRoom?.name || 'Room',
    roomAvatar: Boolean(resolvedRoom?.roomAvatar),
    roomAvatarUrl: resolvedRoom?.roomAvatarUrl,
    avatarIndex: resolvedRoom?.avatarIndex,
    roomAvatarResolved: Boolean(
      resolvedRoom?.roomAvatarResolved ||
      hasRoomAvatarImageData(resolvedRoom) ||
      roomLookupResolved
    ),
    onlineCount: roomMembers.length,
  }

  const isOwner = Boolean(
    user?.uid && (resolvedRoom?.uid || resolvedRoom?.ownerUid)
      ? user.uid === (resolvedRoom.uid || resolvedRoom.ownerUid)
      : (user?.uid && id && (getCachedUserRooms(user.uid) || []).some(
          (r) => r.roomCode === id || r.id === id || r.roomId === id
        ))
  )
  const handleRemoveRoom = async () => {
    const roomCode = resolvedRoom?.roomCode || id
    if (!user?.uid || !roomCode) return
    isLeavingRef.current = true
    try {
      await removeJoinedRoom(user.uid, roomCode)
      navigate('/rooms', { replace: true })
    } catch (err) {
      console.warn('Failed to remove joined room:', err)
    }
  }
  const ownerAvatar = isOwner
    ? resolveAvatarSource(avatarSrc)
    : resolveAvatarSource(resolvedRoom?.ownerAvatar)
  const ownerName = isOwner
    ? (displayName || 'You')
    : (resolvedRoom?.ownerName || resolvedRoom?.name || 'Owner')
  const ownerUid = resolvedRoom?.ownerUid || resolvedRoom?.uid || (isOwner ? user?.uid : null)
  const admins = Array.isArray(resolvedRoom?.admins) ? resolvedRoom.admins : []
  const currentMemberRole = getRoomMemberRole(
    { uid: user?.uid },
    { ownerUid, admins },
  )
  const adminPromotionToastRef = useRef({ key: null, wasAdmin: null })
  useEffect(() => {
    if (
      !user?.uid ||
      !roomLookupResolved ||
      loadedRoomKey !== roomKey ||
      roleDataReadyRoomRef.current !== roomKey
    ) return
    const key = `${roomKey}:${user.uid}`
    const isAdmin = currentMemberRole === 'admin'
    const previous = adminPromotionToastRef.current
    if (previous.key !== key) {
      adminPromotionToastRef.current = { key, wasAdmin: isAdmin }
      return
    }
    if (previous.wasAdmin === false && isAdmin) {
      setRoomToast({
        type: 'success',
        title: 'Promoted to admin',
        message: 'You are now an admin in this room.',
      })
    }
    if (previous.wasAdmin !== isAdmin) {
      adminPromotionToastRef.current = { key, wasAdmin: isAdmin }
    }
  }, [currentMemberRole, loadedRoomKey, roomKey, roomLookupResolved, user?.uid])
  const canCloseRoom = isOwner || currentMemberRole === 'owner' || currentMemberRole === 'admin'
  const canManageSlowMode = currentMemberRole === 'owner' || currentMemberRole === 'admin'

  const updateMemberRole = useCallback(async (member, shouldPromote) => {
    if (!isOwner || !member?.uid || !user?.uid) return
    const roomId = resolvedRoom?.roomId || resolvedRoom?.id
    if (!roomId) {
      setRoomToast({ type: 'error', title: 'Role update failed', message: 'Room details are unavailable. Please try again.' })
      return
    }
    try {
      await updateRoomControllers(ownerUid, roomId, id, member.uid, shouldPromote ? 'add' : 'remove')
      setRoomToast({
        type: 'success',
        title: shouldPromote ? 'Admin added' : 'Admin removed',
        message: shouldPromote ? `${member.name || member.username || 'Member'} is now an admin.` : `${member.name || member.username || 'Member'} is now a member.`,
      })
    } catch (error) {
      setRoomToast({
        type: 'error',
        title: 'Role update failed',
        message: isNetworkError(error) ? getNetworkMessage(error) : (error?.message || 'Please try again.'),
      })
    }
  }, [id, isOwner, ownerUid, resolvedRoom?.id, resolvedRoom?.roomId, user?.uid])

  const handlePromoteMember = useCallback((member) => updateMemberRole(member, true), [updateMemberRole])
  const handleDemoteMember = useCallback((member) => updateMemberRole(member, false), [updateMemberRole])

  const handleRemoveMember = useCallback(async (member) => {
    if (!member?.uid || member.uid === user?.uid) return
    try {
      await removeRoomMember(id, member.uid)
      setRoomToast({ type: 'success', title: 'Member removed', message: 'Member removed from the room.' })
    } catch (error) {
      setRoomToast({
        type: 'error',
        title: 'Could not remove member',
        message: isNetworkError(error) ? getNetworkMessage(error) : (error?.message || 'Please try again.'),
      })
    }
  }, [id, user?.uid])

  const [windowSize, setWindowSize] = useState({
    width: typeof window !== 'undefined' ? window.innerWidth : 1200,
    height: typeof window !== 'undefined' ? window.innerHeight : 800,
  })
  const roomContainerRef = useRef(null)
  const [isRoomFullscreen, setIsRoomFullscreen] = useState(false)
  const [isRightPanelOpen, setIsRightPanelOpen] = useState(true)
  const [isBottomPanelOpen, setIsBottomPanelOpen] = useState(true)
  const [mobileTab, setMobileTab] = useState('chat') // 'chat' | 'queue' | 'history'
  const [uploadedMedia, setUploadedMedia] = useState(null)
  const [replaceCandidate, setReplaceCandidate] = useState(null)
  const [videoPill, setVideoPill] = useState(null)
  const [leftPanelWidthRatio, setLeftPanelWidthRatio] = useState(null)
  const [rightPanelDefaultWidthRatio, setRightPanelDefaultWidthRatio] = useState(null)
  const [rightPanelWidthRatio, setRightPanelWidthRatio] = useState(null)
  const [bottomPanelHeightRatio, setBottomPanelHeightRatio] = useState(null)
  const [rightPanelHeight, setRightPanelHeight] = useState(null)
  const [mobileStageHeight, setMobileStageHeight] = useState(null)
  const uploadInputRef = useRef(null)
  const mediaUrlRef = useRef(null)
  const resizeRef = useRef(null)

  const clearPlaybackMedia = useCallback(() => {
    const currentMediaUrl = mediaUrlRef.current
    mediaUrlRef.current = null
    if (currentMediaUrl) URL.revokeObjectURL(currentMediaUrl)
    if (replaceCandidate?.url && replaceCandidate.url !== currentMediaUrl) {
      URL.revokeObjectURL(replaceCandidate.url)
    }
    setReplaceCandidate(null)
    setUploadedMedia(null)
  }, [replaceCandidate])

  const handleVideoStatus = useCallback((status) => {
    setVideoPill(status === 'idle' ? null : status)
  }, [])
  const playback = useLocalPlaybackSync({
    user,
    roomCode: id,
    enabled: presenceReady && readyRoomKey === roomKey,
    onToast: setRoomToast,
    onVideoStatus: handleVideoStatus,
    onPlaybackReset: clearPlaybackMedia,
  })

  const openMediaPicker = () => uploadInputRef.current?.click()

  // Reads only the metadata of the picked file — the file never leaves the computer.
  // Resolves null when the duration stays unknown; only rejects for unplayable files.
  const probeVideoDuration = (url) => new Promise((resolve, reject) => {
    const probe = document.createElement('video')
    probe.preload = 'metadata'
    let settled = false
    const settle = (settleError, settleValue) => {
      if (settled) return
      settled = true
      clearTimeout(timeoutId)
      probe.removeAttribute('src')
      probe.load()
      if (settleError) reject(settleError)
      else resolve(settleValue)
    }
    const timeoutId = setTimeout(() => settle(null, null), READ_WRITE_TIMEOUT_MS)
    probe.onloadedmetadata = () => {
      const duration = Number(probe.duration)
      settle(null, Number.isFinite(duration) && duration > 0 ? duration : null)
    }
    probe.onerror = () => {
      settle(null, null)
    }
    probe.src = url
  })

  const confirmMediaSelection = async ({ file, url, duration = null, name, extension }) => {
    const result = await playback.sendSelect({ name, extension, duration })
    if (!result.ok) {
      URL.revokeObjectURL(url)
      throw new Error('selection-failed')
    }
    playback.setLocalFile({ name, extension, duration })
    if (mediaUrlRef.current && mediaUrlRef.current !== url) URL.revokeObjectURL(mediaUrlRef.current)
    mediaUrlRef.current = url
    setUploadedMedia({
      url,
      type: file.type || (extension ? `video/${extension}` : 'video/mp4'),
      name,
      duration,
      file,
    })
  }

  // Matching never waits for metadata: selection happens on pick; the duration is
  // enriched (and playability checked) in the background once it is known.
  const attachVideoMetadata = async ({ url, name, extension }) => {
    try {
      const duration = await probeVideoDuration(url)
      if (mediaUrlRef.current !== url || duration == null) return
      setUploadedMedia((current) => (current?.url === url ? { ...current, duration } : current))
      playback.setLocalFile({ name, extension, duration })
      await playback.sendSelect({ name, extension, duration }, { silent: true })
    } catch (error) {
      if (mediaUrlRef.current !== url) return
      setRoomToast({ type: 'error', title: 'Video issue', message: error?.message || 'This video cannot be played.' })
    }
  }

  const handleMediaPicked = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!isSupportedVideoFile(file)) {
      setRoomToast({
        type: 'error',
        title: 'Video required',
        message: 'Please pick a video file. Other file types cannot be synced.',
      })
      return
    }
    const url = URL.createObjectURL(file)
    const lastDot = file.name.lastIndexOf('.')
    const extension = lastDot > 0 ? file.name.slice(lastDot + 1).toLowerCase() : ''
    const roomFile = playback.roomFile
    const replacesRoomVideo = Boolean(roomFile) && (
      roomFile.name.toLocaleLowerCase() !== file.name.toLocaleLowerCase() ||
      roomFile.extension !== extension
    )
    if (replacesRoomVideo) {
      setReplaceCandidate({ file, url, name: file.name, extension })
      return
    }
    try {
      await confirmMediaSelection({ file, url, name: file.name, extension })
    } catch {
      // The failure toast was already routed by the sync engine.
      return
    }
    void attachVideoMetadata({ url, name: file.name, extension })
  }

  const closeReplaceDialog = () => {
    if (replaceCandidate) URL.revokeObjectURL(replaceCandidate.url)
    setReplaceCandidate(null)
  }

  const handleReplaceConfirm = async () => {
    const candidate = replaceCandidate
    if (!candidate) return
    await confirmMediaSelection(candidate)
    setReplaceCandidate(null)
    void attachVideoMetadata({ url: candidate.url, name: candidate.name, extension: candidate.extension })
  }

  useEffect(() => () => {
    if (mediaUrlRef.current) URL.revokeObjectURL(mediaUrlRef.current)
  }, [])

  const startResize = (type, event) => {
    event.preventDefault()
    const startValue = {
      rightWidth: rightPanelWidth,
      rightHeight: rightPanelHeight || windowSize.height,
      mobileStage: mobileStageHeight || Math.min(windowSize.width * 9 / 16, windowSize.height * 0.55),
    }[type]
    resizeRef.current = {
      type,
      startX: event.clientX,
      startY: event.clientY,
      startValue,
    }
  }

  useEffect(() => {
    const clamp = (value, min, max) => Math.max(min, Math.min(max, value))
    const handlePointerMove = (event) => {
      const drag = resizeRef.current
      if (!drag) return
      const dx = event.clientX - drag.startX
      const dy = event.clientY - drag.startY
      switch (drag.type) {
        case 'rightWidth': {
          const minWidth = rightPanelDefaultWidthRatio == null
            ? 300
            : rightPanelDefaultWidthRatio * windowSize.width
          const maxWidth = Math.max(minWidth, windowSize.width * 0.42)
          const nextWidth = clamp(drag.startValue - dx, minWidth, maxWidth)
          setRightPanelWidthRatio(nextWidth / Math.max(windowSize.width, 1))
          break
        }
        case 'rightHeight':
          setRightPanelHeight(clamp(drag.startValue - dy, windowSize.height * 0.35, windowSize.height))
          break
        case 'mobileStage':
          setMobileStageHeight(clamp(
            drag.startValue + dy,
            Math.max(Math.min(windowSize.width * 9 / 16, windowSize.height * 0.6) * 0.95, windowSize.height * 0.2),
            windowSize.height * 0.7,
          ))
          break
        default:
          break
      }
    }
    const handlePointerUp = () => { resizeRef.current = null }
    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp)
    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
    }
  }, [rightPanelDefaultWidthRatio, windowSize.width, windowSize.height])

  useEffect(() => {
    const handleResize = () => {
      setIsRoomFullscreen(document.fullscreenElement === roomContainerRef.current)
      setWindowSize({
        width: window.innerWidth,
        height: window.innerHeight,
      })
    }
    window.addEventListener('resize', handleResize)
    window.addEventListener('orientationchange', handleResize)
    document.addEventListener('fullscreenchange', handleResize)
    return () => {
      window.removeEventListener('resize', handleResize)
      window.removeEventListener('orientationchange', handleResize)
      document.removeEventListener('fullscreenchange', handleResize)
    }
  }, [])

  const isMobile = windowSize.width <= 768 && windowSize.height > windowSize.width
  const isDesktopWidth = windowSize.width > 992
  const panelLayoutCategory = isMobile
    ? 'mobile-portrait'
    : isDesktopWidth
      ? 'desktop'
      : windowSize.width <= 768
        ? 'mobile-landscape'
        : 'tablet'
  const leftPanelWidth = leftPanelWidthRatio == null
    ? 72
    : leftPanelWidthRatio * windowSize.width
  const rightPanelWidth = rightPanelWidthRatio == null
    ? 300
    : rightPanelWidthRatio * windowSize.width
  const bottomPanelHeight = bottomPanelHeightRatio == null
    ? 124
    : bottomPanelHeightRatio * windowSize.height

  useEffect(() => {
    if (panelLayoutCategory === 'mobile-portrait') return

    const width = Math.max(window.innerWidth, 1)
    const height = Math.max(window.innerHeight, 1)
    setLeftPanelWidthRatio(72 / width)
    setRightPanelDefaultWidthRatio(300 / width)
    setRightPanelWidthRatio(300 / width)
    setBottomPanelHeightRatio(124 / height)
  }, [panelLayoutCategory])

  useEffect(() => {
    if (!isMobile) {
      setIsMembersSheetOpen(false)
      setIsRoomSettingsSheetOpen(false)
    }
  }, [isMobile])

  if (!roomLookupResolved || loadedRoomKey !== roomKey || !presenceReady || readyRoomKey !== roomKey) {
    return (
      <>
        <RoomLoadingSkeleton
          isMobile={isMobile}
          leftPanelWidth={leftPanelWidth}
          rightPanelWidth={rightPanelWidth}
          bottomPanelHeight={bottomPanelHeight}
          rightPanelHeight={rightPanelHeight}
        />
        <ToastNotice toast={roomToast} onClose={() => setRoomToast(null)} />
      </>
    )
  }

  const handleDisconnect = () => {
    if (canCloseRoom) {
      setIsShutdownDialogOpen(true)
    } else {
      setRoomToast({
        type: 'error',
        title: 'Unauthorized',
        message: 'You are not authorized to do this action.',
      })
    }
  }

  const handleConfirmShutdown = async () => {
    isLeavingRef.current = true
    try {
      await closeRoomForEveryone(id)
      setIsShutdownDialogOpen(false)
      navigate('/rooms', {
        replace: true,
        state: {
          toast: {
            type: 'success',
            title: 'Room closed',
            message: 'Everyone has been returned to Rooms.',
          },
        },
      })
    } catch (error) {
      isLeavingRef.current = false
      setRoomToast({
        type: 'error',
        title: 'Could not close room',
        message: isNetworkError(error) ? getNetworkMessage(error) : (error?.message || 'Please try again.'),
      })
      throw error
    }
  }

  return (
    <RoomErrorBoundary>
      <LiveKitCallProvider
        roomCode={id}
        user={user}
        enabled={presenceReady && readyRoomKey === roomKey}
        onToast={setRoomToast}
      >
        <div ref={roomContainerRef} className="room-container flex h-full h-[100dvh] max-h-[100dvh] w-full max-w-full overflow-hidden bg-[var(--hb-bg-300)] text-[var(--hb-on-bg-primary)] font-sans">
        <input
          ref={uploadInputRef}
          type="file"
          className="hidden"
          onChange={handleMediaPicked}
          aria-label="Choose a video"
        />

      {isMobile ? (
        <div className="flex-1 flex flex-col min-h-0 w-full overflow-hidden bg-[var(--hb-bg-300)]">
          <header className="h-14 bg-[var(--hb-bg-100)] border-b border-[var(--hb-on-bg-highlight)] px-3 flex items-center justify-between z-30 flex-shrink-0">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <Link to="/rooms" className="p-1.5 -ml-1 text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] transition-colors cursor-pointer flex-shrink-0" title="Back to Rooms">
                <SvgBackArrow className="w-6 h-6" />
              </Link>
              <div className="flex min-w-0 flex-col">
                <h1 className="text-[20px] font-semibold text-[var(--hb-on-bg-primary)] leading-tight truncate min-w-0">{room.name}</h1>
                <span className="mt-0.5 flex items-center gap-1.5 text-sm font-medium leading-none text-[var(--hb-green)]">
                  <span className="inline-block h-2.5 w-2.5 rounded-full bg-[var(--hb-green)]" />
                  {room.onlineCount} online
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0 text-[var(--hb-on-bg-secondary)]">
              <button
                type="button"
                onClick={handleDisconnect}
                className={`w-8 h-10 flex items-center justify-center rounded-lg transition-colors ${canCloseRoom ? 'cursor-pointer text-[var(--hb-red)] hover:bg-[var(--hb-bg-screen)] hover:text-[var(--hb-red)]' : 'cursor-default text-[var(--hb-red)]'}`}
                title={canCloseRoom ? 'Close room for everyone' : 'Only the owner or admins can close the room'}
                aria-label="Close room for everyone"
              >
                <SvgPower className="w-5 h-5 text-[var(--hb-red)]" />
              </button>
              <MobileRoomMembersMenu
                onOpenMembers={() => setIsMembersSheetOpen(true)}
                onOpenSettings={() => setIsRoomSettingsSheetOpen(true)}
                canManageSlowMode={canManageSlowMode}
              >
                <SvgSettingsGear className="w-5 h-5" />
              </MobileRoomMembersMenu>
              <button type="button" onClick={() => navigate('/friends')} className="w-8 h-10 flex items-center justify-center hover:text-[var(--hb-on-bg-primary)] rounded-lg hover:bg-[var(--hb-bg-screen)] transition-colors cursor-pointer" title="Go to Friends" aria-label="Go to Friends">
                <SvgAddUser className="w-5 h-5" />
              </button>
              <button type="button" onClick={openMediaPicker} className="w-8 h-10 flex items-center justify-center hover:text-[var(--hb-on-bg-primary)] rounded-lg hover:bg-[var(--hb-bg-screen)] transition-colors cursor-pointer" title="Upload media" aria-label="Upload media">
                <Upload className="w-5 h-5" />
              </button>
            </div>
          </header>

          <section className="flex-1 flex flex-col min-h-0 overflow-hidden bg-black">
            <div
              className={`relative w-full min-h-0 overflow-hidden flex ${mobileStageHeight == null ? 'flex-[4]' : 'flex-none'}`}
              style={mobileStageHeight == null ? undefined : { height: mobileStageHeight }}
            >
              <RoomMediaStage media={uploadedMedia} onUpload={openMediaPicker} playback={playback} isMobile={isMobile} isDesktopWidth={isDesktopWidth} />
            </div>
            <RoomResizeHandle direction="horizontal" label="Resize media and chat panels" onPointerDown={(event) => startResize('mobileStage', event)} />
            <RoomTabBar activeTab={mobileTab} onChange={setMobileTab} mobile />
            <div className="flex-[6] min-h-0 overflow-hidden bg-[var(--hb-bg-100)]">
              <RoomRightPanel
                room={room}
                isMobile
                hideHeader
                activeMobileTab={mobileTab}
                showMobileTabs
                isOwner={isOwner}
                ownerUid={ownerUid}
                admins={admins}
                onDeleteRoom={() => setIsDeleteDialogOpen(true)}
                onRemoveRoom={handleRemoveRoom}
                onAddUser={() => navigate('/friends')}
                onInvite={() => setIsInviteDialogOpen(true)}
                messages={chatMessages}
                chatProfiles={chatProfiles}
                typingUsers={chatTypingUsers}
                onChatTypingChange={handleChatTypingChange}
                onChatTypingStop={handleChatTypingStop}
                currentUid={user?.uid}
                chatStatus={chatStatus}
                cooldownUntilMs={chatCooldownUntilMs}
                onSendMessage={submitChatMessage}
                onSendGifMessage={submitChatGif}
                onGifError={showGifError}
                onRetryMessage={retryChatMessage}
                canManageSlowMode={canManageSlowMode}
                slowModeIntervalSeconds={chatSlowModeIntervalSeconds}
                onSlowModeChange={changeChatSlowMode}
                canModerateChat={canManageSlowMode}
                onEditMessage={editChatMessage}
                onDeleteMessage={deleteChatMessage}
                onLoadOlderHistory={loadOlderChatHistory}
                hasOlderHistory={hasOlderChatHistory}
                onSendReaction={handleSendReaction}
                reactionBatch={reactionBatch}
                onReactionError={showReactionError}
                panelStyle={{ width: '100%', height: '100%' }}
              />
            </div>
          </section>
        </div>
      ) : (
        /* Desktop and tablet: resizable navigation, media, controls, and chat panels */
        <>
          <AppSidebar
            activeRoom
            onUploadMedia={openMediaPicker}
            railWidth={leftPanelWidth}
          />

          <main className="room-main-layout flex-1 flex flex-col min-w-0 h-full relative overflow-hidden bg-black">
            <div className="room-video-track flex-1 min-h-0 w-full flex overflow-hidden bg-black">
              <RoomMediaStage media={uploadedMedia} onUpload={openMediaPicker} playback={playback} isMobile={isMobile} isDesktopWidth={isDesktopWidth} />
            </div>
            <div
              className="room-bottom-panel relative w-full flex-shrink-0"
              style={{
                height: isBottomPanelOpen ? (isRoomFullscreen ? 'clamp(6rem, 15vh, 10rem)' : bottomPanelHeight) : 0,
                minHeight: 0,
                overflow: 'visible',
                transition: 'height 320ms cubic-bezier(0.2, 0, 0, 1)',
              }}
            >
              <div className="h-full w-full overflow-hidden">
                <RoomControls
                  ownerAvatar={ownerAvatar}
                  ownerName={ownerName}
                  members={roomMembers}
                  ownerUid={ownerUid}
                  admins={admins}
                  viewerUid={user?.uid}
                  viewerRole={currentMemberRole}
                  onPromoteMember={handlePromoteMember}
                  onDemoteMember={handleDemoteMember}
                  onRemoveMember={handleRemoveMember}
                  panelStyle={{ height: '100%', minHeight: 0 }}
                />
              </div>
              <button
                type="button"
                onClick={() => setIsBottomPanelOpen((open) => !open)}
                aria-label={isBottomPanelOpen ? 'Hide participants panel' : 'Show participants panel'}
                aria-expanded={isBottomPanelOpen}
                title={isBottomPanelOpen ? 'Hide participants panel' : 'Show participants panel'}
                className={`room-panel-toggle room-panel-toggle--bottom absolute left-1/2 top-0 z-30 -translate-x-1/2 ${isBottomPanelOpen ? '-translate-y-1/2' : '-translate-y-full'}`}
              >
                <ChevronDown
                  aria-hidden="true"
                  className={`h-5 w-5 md:h-6 md:w-6 transition-transform duration-300 ${isBottomPanelOpen ? '' : 'rotate-180'}`}
                />
              </button>
            </div>
          </main>

          <div
            className="room-right-panel-slot relative flex h-full flex-shrink-0 z-10 shadow-lg"
            style={{
              width: isRightPanelOpen ? rightPanelWidth + 6 : 0,
              minWidth: 0,
              height: isRoomFullscreen ? '100%' : (rightPanelHeight || '100%'),
              alignSelf: 'flex-end',
              overflow: 'visible',
              transition: 'width 320ms cubic-bezier(0.2, 0, 0, 1)',
            }}
          >
            <div className="room-right-panel-contents absolute inset-0 flex h-full overflow-hidden">
              <RoomResizeHandle
                direction="vertical"
                label="Resize chat panel width"
                onPointerDown={(event) => startResize('rightWidth', event)}
                className="room-right-resize-handle"
              />
              <div className="room-right-panel-clip flex flex-1 flex-col min-w-0 h-full overflow-hidden">
                <RoomResizeHandle direction="horizontal" label="Resize chat panel height" onPointerDown={(event) => startResize('rightHeight', event)} />
                <div className="flex-1 min-h-0 overflow-hidden">
                  <RoomRightPanel
                    room={room}
                    isOwner={isOwner}
                    ownerUid={ownerUid}
                    admins={admins}
                    onDeleteRoom={() => setIsDeleteDialogOpen(true)}
                    onRemoveRoom={handleRemoveRoom}
                    onAddUser={() => navigate('/friends')}
                    onInvite={() => setIsInviteDialogOpen(true)}
                    onDisconnect={handleDisconnect}
                    messages={chatMessages}
                    chatProfiles={chatProfiles}
                    typingUsers={chatTypingUsers}
                    onChatTypingChange={handleChatTypingChange}
                    onChatTypingStop={handleChatTypingStop}
                    currentUid={user?.uid}
                    chatStatus={chatStatus}
                    cooldownUntilMs={chatCooldownUntilMs}
                    onSendMessage={submitChatMessage}
                    onSendGifMessage={submitChatGif}
                    onGifError={showGifError}
                    onRetryMessage={retryChatMessage}
                    canManageSlowMode={canManageSlowMode}
                    slowModeIntervalSeconds={chatSlowModeIntervalSeconds}
                    onSlowModeChange={changeChatSlowMode}
                    canModerateChat={canManageSlowMode}
                    onEditMessage={editChatMessage}
                    onDeleteMessage={deleteChatMessage}
                    onLoadOlderHistory={loadOlderChatHistory}
                    hasOlderHistory={hasOlderChatHistory}
                    onSendReaction={handleSendReaction}
                    reactionBatch={reactionBatch}
                    onReactionError={showReactionError}
                    panelStyle={{ width: '100%', height: '100%' }}
                  />
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsRightPanelOpen((open) => !open)}
              aria-label={isRightPanelOpen ? 'Hide chat panel' : 'Show chat panel'}
              aria-expanded={isRightPanelOpen}
              title={isRightPanelOpen ? 'Hide chat panel' : 'Show chat panel'}
              className={`room-panel-toggle room-panel-toggle--right absolute left-0 top-3 z-30 ${isRightPanelOpen ? '-translate-x-1/2' : '-translate-x-full'}`}
            >
              <ChevronRight
                aria-hidden="true"
                className={`h-5 w-5 md:h-6 md:w-6 transition-transform duration-300 ${isRightPanelOpen ? '' : 'rotate-180'}`}
              />
            </button>
          </div>
        </>
      )}

      {/* Delete Room Dialog */}
      <DeleteRoomDialog
        isOpen={isDeleteDialogOpen}
        onClose={() => setIsDeleteDialogOpen(false)}
        room={{
          id: resolvedRoom?.id || resolvedRoom?.roomId || id,
          roomId: resolvedRoom?.roomId || resolvedRoom?.id || id,
          roomCode: resolvedRoom?.roomCode || id,
          roomTitle: resolvedRoom?.roomTitle || resolvedRoom?.name || room.name,
        }}
        onDeleted={() => {
          setIsDeleteDialogOpen(false)
          navigate('/room', { replace: true })
        }}
      />
      <ShutdownRoomDialog
        isOpen={isShutdownDialogOpen && canCloseRoom}
        onClose={() => setIsShutdownDialogOpen(false)}
        onConfirm={handleConfirmShutdown}
      />
      <ReplaceVideoDialog
        isOpen={Boolean(replaceCandidate)}
        videoName={replaceCandidate?.name || null}
        onClose={closeReplaceDialog}
        onConfirm={handleReplaceConfirm}
      />
      <InviteRoomDialog
        isOpen={isInviteDialogOpen}
        roomCode={id}
        onClose={() => setIsInviteDialogOpen(false)}
        onToast={setRoomToast}
      />
      {isMobile && isMembersSheetOpen && (
        <RoomMembersSheet
          members={roomMembers}
          ownerUid={ownerUid}
          admins={admins}
          chatProfiles={chatProfiles}
          viewerUid={user?.uid}
          viewerRole={currentMemberRole}
          onPromoteMember={handlePromoteMember}
          onDemoteMember={handleDemoteMember}
          onRemoveMember={handleRemoveMember}
          roomFile={playback.roomFile}
          matchStatusByUid={playback.memberMatchStatus}
          onClose={closeMembersSheet}
        />
      )}
      {isMobile && isRoomSettingsSheetOpen && canManageSlowMode && (
        <RoomSettingsSheet
          slowModeIntervalSeconds={chatSlowModeIntervalSeconds}
          onSlowModeChange={changeChatSlowMode}
          onClose={closeRoomSettingsSheet}
        />
      )}
      <ToastNotice
        toast={roomToast}
        onClose={() => {
          setRoomToast(null)
          activeReactionErrorRef.current = null
        }}
      />
      <PlaybackStatusPill status={videoPill} onDone={() => setVideoPill(null)} />
    </div>
    </LiveKitCallProvider>
    </RoomErrorBoundary>
  )
}
