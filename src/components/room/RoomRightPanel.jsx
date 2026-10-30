import React, { useState, useRef, useEffect, useLayoutEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { ArrowDown, ArrowLeft, Check, CheckCheck, CircleAlert, Clock3, MoreVertical, Pencil, Plus, Trash2 } from 'lucide-react'
import Avatar from '../common/Avatar'
import {
  DEFAULT_ROOM_AVATAR_URL,
  getRoomAvatarKey,
  hasRoomAvatarImageData,
  resolveRoomAvatarSource,
} from '../../services/roomCache'
import { SlowModeSlider } from './RoomMembersSheet'
import { SvgPower } from './RoomControls'
import { getRoomMemberRole } from './RoomMemberAvatar'
import { REACTION_CLIENT_CONFIG, getDeviceReactionCap } from './reactionConfig'
import { fetchKlipyGifs, getCachedTrendingGifs } from '../../services/klipyGifService'
import { DEFAULT_AVATAR_URL } from '../../services/avatar'

// Exact Hyperbeam vector SVGs extracted from original app.js
const SvgAddUser = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} xmlns="http://www.w3.org/2000/svg">
    <path d="M15 14c-2.67 0-8 1.33-8 4v2h16v-2c0-2.67-5.33-4-8-4zm-9-4V7H4v3H1v2h3v3h2v-3h3v-2H6zm9 2a4 4 0 100-8 4 4 0 000 8z"/>
  </svg>
)

const SvgMoreVertical = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} xmlns="http://www.w3.org/2000/svg">
    <path d="M12 16a2 2 0 110 4 2 2 0 010-4zm0-6a2 2 0 110 4 2 2 0 010-4zm0-6a2 2 0 110 4 2 2 0 010-4z"/>
  </svg>
)

const SvgChatTab = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} xmlns="http://www.w3.org/2000/svg">
    <path d="M17 12V3a1 1 0 00-1-1H3a1 1 0 00-1 1v14l4-4h10a1 1 0 001-1zm4-6h-2v9H6v2a1 1 0 001 1h11l4 4V7a1 1 0 00-1-1z"/>
  </svg>
)

const SvgHistoryTab = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} xmlns="http://www.w3.org/2000/svg">
    <path d="M13 3a9 9 0 0 0-9 9H1l3.89 3.89.07.14L9 12H6a7 7 0 1 1 2.05 4.95l-1.42 1.42A9 9 0 1 0 13 3zm-1 5v5l4.25 2.52.77-1.28-3.52-2.09V8z" />
  </svg>
)

const SvgQueueTab = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} xmlns="http://www.w3.org/2000/svg">
    <path d="M19 9H2v2h17V9zm0-4H2v2h17V5zM2 15h13v-2H2v2zm15-2v6l5-3-5-3z"/>
  </svg>
)

const SvgGif = ({ className = 'w-5 h-3.5' }) => (
  <svg viewBox="0 0 18 8" fill="currentColor" className={className} xmlns="http://www.w3.org/2000/svg">
    <path d="M8 0h2v8H8V0zM4.67 0H1.33C.53 0 0 .67 0 1.33v5.34C0 7.33.53 8 1.33 8h3.34C5.47 8 6 7.33 6 6.67V4H4v2H2V2h4v-.67C6 .67 5.47 0 4.67 0zM18 2V0h-6v8h2V6h2.5V4H14V2h4z"/>
  </svg>
)

const SvgEmoji = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} xmlns="http://www.w3.org/2000/svg">
    <path d="M12 2C6.47 2 2 6.5 2 12A10 10 0 1012 2zm3.5 6a1.5 1.5 0 110 3 1.5 1.5 0 010-3zm-7 0a1.5 1.5 0 110 3 1.5 1.5 0 010-3zm3.5 9.5c-2.33 0-4.31-1.46-5.11-3.5h10.22c-.81 2.04-2.78 3.5-5.11 3.5z"/>
  </svg>
)

const ROOM_TABS = ['chat', 'queue', 'history']
const EMPTY_TYPING_USERS = Object.freeze([])

function getTypingLabel(typingUsers) {
  const names = typingUsers.map((user) => user.name || 'Someone')
  if (names.length === 1) return `${names[0]} is typing`
  if (names.length === 2) return `${names[0]} and ${names[1]} are typing`
  if (names.length === 3) return `${names[0]}, ${names[1]} and ${names[2]} are typing`
  if (names.length > 3) return `${names[0]}, ${names[1]} and ${names.length - 2} others are typing`
  return ''
}

function RoomChatTypingIndicator({ typingUsers = EMPTY_TYPING_USERS }) {
  const [displayUsers, setDisplayUsers] = useState(typingUsers)
  const displayUsersRef = useRef(typingUsers)
  const exitTimersRef = useRef(new Map())

  useEffect(() => {
    const previousUsers = displayUsersRef.current
    const currentByUid = new Map(typingUsers.map((user) => [user.uid, user]))
    const previouslyActiveUids = new Set(previousUsers.filter((user) => !user.isLeaving).map((user) => user.uid))
    const nextUsers = previousUsers.flatMap((user) => {
      const currentUser = currentByUid.get(user.uid)
      if (user.isLeaving) return currentUser ? [] : [user]
      if (!currentUser) return [{ ...user, isLeaving: true }]
      return [{ ...currentUser, isLeaving: false }]
    })
    nextUsers.push(...typingUsers
      .filter((user) => !previouslyActiveUids.has(user.uid))
      .map((user) => ({ ...user, isLeaving: false })))

    for (const user of typingUsers) {
      const timer = exitTimersRef.current.get(user.uid)
      if (timer) window.clearTimeout(timer)
      exitTimersRef.current.delete(user.uid)
    }

    previousUsers.forEach((user) => {
      if (currentByUid.has(user.uid) || user.isLeaving) return
      const timer = window.setTimeout(() => {
        const next = displayUsersRef.current.filter((entry) => entry.uid !== user.uid || !entry.isLeaving)
        displayUsersRef.current = next
        setDisplayUsers(next)
        exitTimersRef.current.delete(user.uid)
      }, 180)
      exitTimersRef.current.set(user.uid, timer)
    })

    displayUsersRef.current = nextUsers
    setDisplayUsers(nextUsers)
  }, [typingUsers])

  useEffect(() => () => {
    exitTimersRef.current.forEach((timer) => window.clearTimeout(timer))
    exitTimersRef.current.clear()
  }, [])

  const visibleUsers = displayUsers.slice(0, 3)
  const label = getTypingLabel(typingUsers)
  const hasTypingUsers = typingUsers.length > 0

  return (
    <div
      className={`room-chat-typing-row min-h-0 flex-shrink-0 overflow-hidden bg-[var(--hb-bg-100)] transition-[max-height] duration-200 ease-out ${hasTypingUsers ? 'max-h-8' : 'max-h-0'}`}
      aria-hidden={!hasTypingUsers}
    >
      <div className="flex h-8 items-center gap-2 px-4">
        <div className="flex flex-shrink-0 items-center -space-x-2" aria-hidden="true">
          {visibleUsers.map((user) => (
            <span
              key={user.uid}
              className={`room-typing-avatar-wrap relative block h-6 w-6 flex-shrink-0 overflow-hidden rounded-full border-2 border-[var(--hb-bg-300)] bg-[var(--hb-bg-100)] ${user.isLeaving ? 'room-typing-avatar-wrap--leaving' : ''}`}
            >
              <Avatar src={user.avatar || undefined} alt={user.name || 'Member'} className="h-full w-full rounded-full object-cover" />
            </span>
          ))}
          {hasTypingUsers && typingUsers.length > 3 && (
            <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full border-2 border-[var(--hb-bg-300)] bg-[var(--hb-bg-100)] font-sans text-xs font-semibold text-[var(--hb-on-bg-primary)]">
              +{typingUsers.length - 3}
            </span>
          )}
        </div>
        {hasTypingUsers && (
          <>
            <span className="min-w-0 flex-1 truncate whitespace-nowrap font-sans text-xs text-[var(--hb-on-bg-secondary)]" title={label}>
              {label}
            </span>
            <span className="room-typing-dots flex flex-shrink-0 items-center gap-0.5" aria-hidden="true">
              <span className="room-typing-dot h-1 w-1 rounded-full bg-[var(--hb-purple)]" />
              <span className="room-typing-dot h-1 w-1 rounded-full bg-[var(--hb-purple)]" />
              <span className="room-typing-dot h-1 w-1 rounded-full bg-[var(--hb-purple)]" />
            </span>
          </>
        )}
      </div>
    </div>
  )
}

export function RoomTabBar({ activeTab, onChange, className = '', mobile = false }) {
  const activeIndex = Math.max(ROOM_TABS.indexOf(activeTab), 0)

  return (
    <div className={`relative h-10 border-t border-[var(--hb-on-bg-highlight)] bg-[var(--hb-bg-300)] flex items-center flex-shrink-0 overflow-hidden ${className}`}>
      <div
        aria-hidden="true"
        className="absolute inset-y-0 left-0 w-1/3 bg-[var(--hb-bg-100)] transition-transform duration-200 ease-out"
        style={{ transform: `translateX(${activeIndex * 100}%)` }}
      />
      <div
        aria-hidden="true"
        className="absolute top-0 left-0 w-1/3 h-[3px] bg-[var(--hb-purple)] transition-transform duration-200 ease-out pointer-events-none z-20"
        style={{ transform: `translateX(${activeIndex * 100}%)` }}
      />
      {ROOM_TABS.map((tab) => {
        const Icon = tab === 'chat' ? SvgChatTab : tab === 'queue' ? SvgQueueTab : SvgHistoryTab
        const title = tab === 'queue' ? 'Recent Queue' : tab === 'history' ? 'History' : 'Chat'
        const isActive = activeTab === tab
        return (
          <button
            key={tab}
            type="button"
            onClick={() => onChange(tab)}
            className={`relative z-10 flex-1 h-full flex items-center justify-center transition-colors cursor-pointer ${isActive ? 'text-[var(--hb-on-bg-primary)]' : 'text-[var(--hb-on-bg-tertiary)] hover:text-[var(--hb-on-bg-secondary)]'}`}
            title={title}
            aria-label={title}
            aria-pressed={isActive}
          >
            <Icon className={mobile ? 'w-6 h-6' : 'w-5 h-5'} />
          </button>
        )
      })}
    </div>
  )
}

const SvgSend = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} xmlns="http://www.w3.org/2000/svg">
    <path d="M9.78 18.65l.28-4.23 7.68-6.92c.34-.31-.07-.46-.52-.19L7.74 13.3 3.64 12c-.88-.25-.89-.86.2-1.3l15.97-6.16c.73-.33 1.43.18 1.15 1.3l-2.72 12.81c-.19.91-.74 1.13-1.5.71L12.6 16.3l-1.99 1.93c-.23.23-.42.42-.83.42z"/>
  </svg>
)

function ChatGifImage({ src, alt }) {
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)
  if (failed) {
    return <div className="flex aspect-video w-full items-center justify-center rounded-lg bg-black/20 text-xs text-[var(--hb-on-bg-secondary)]">GIF unavailable</div>
  }
  return (
    <img
      src={src}
      alt={alt || 'Shared GIF'}
      loading="lazy"
      decoding="async"
      onLoad={() => setLoaded(true)}
      onError={() => setFailed(true)}
      className={`block max-h-[min(40dvh,20rem)] max-w-full rounded-lg object-contain transition-opacity duration-200 ${loaded ? 'opacity-100' : 'opacity-0'}`}
    />
  )
}

function KlipyPreviewImage({ src, alt }) {
  const [failed, setFailed] = useState(false)
  if (failed) {
    return <div className="absolute inset-0 flex items-center justify-center bg-[var(--hb-bg-100)] px-2 text-center text-xs text-[var(--hb-on-bg-secondary)]">GIF unavailable</div>
  }
  return <img src={src} alt={alt} loading="lazy" decoding="async" onError={() => setFailed(true)} className="h-full w-full object-cover transition-opacity duration-200 group-hover:opacity-80" />
}

function formatSlowModeCountdown(milliseconds) {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
  return `${Math.floor(totalSeconds / 60)}:${String(seconds).padStart(2, '0')}`
}

// Grow a chat textarea to at most three lines of its own line-height; beyond
// that it keeps a fixed height and scrolls inside (themed scrollbar) while the
// caret stays in view. Used by the composer and the message edit box.
function autosizeChatTextarea(el) {
  const previousScrollTop = el.scrollTop
  el.style.height = 'auto'
  const style = window.getComputedStyle(el)
  const lineHeight = Number.parseFloat(style.lineHeight)
  const paddingY = (Number.parseFloat(style.paddingTop) || 0) + (Number.parseFloat(style.paddingBottom) || 0)
  const maxHeight = Number.isFinite(lineHeight) && lineHeight > 0
    ? lineHeight * 3 + paddingY
    : el.scrollHeight
  el.style.height = `${Math.min(el.scrollHeight, maxHeight)}px`
  // Typing scrolls to the caret before this runs; restoring it keeps the view
  // stable because the height:auto reset clamps scrollTop to 0.
  el.scrollTop = previousScrollTop
}

const FloatingReactionItem = React.memo(function FloatingReactionItem({ reaction, onComplete }) {
  const elementRef = useRef(null)

  useEffect(() => {
    const el = elementRef.current
    if (!el) return undefined

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    if (prefersReducedMotion) {
      const anim = el.animate(
        [
          { transform: 'translate3d(0, 0, 0) scale(0.9)', opacity: 0 },
          { transform: 'translate3d(0, -60px, 0) scale(1)', opacity: 1, offset: 0.2 },
          { transform: 'translate3d(0, -160px, 0) scale(0.95)', opacity: 0 },
        ],
        {
          duration: 1600,
          easing: 'ease-out',
          fill: 'forwards',
        }
      )
      anim.onfinish = () => onComplete(reaction.id)
      return () => anim.cancel()
    }

    const {
      durationMs,
      travelY,
      amplitude,
      frequency,
      phase,
      drift,
      maxRot,
      baseScale,
      popScale,
      endShrinkScale,
    } = reaction.motion

    // Generate smooth 24-step keyframes along the wavy curved spline
    const keyframes = []
    const steps = 24
    const initialSine = Math.sin(phase)

    for (let i = 0; i <= steps; i++) {
      const t = i / steps

      // Ease-out curve for vertical climb (fast launch, gradually slowing down)
      const easeY = 1 - Math.pow(1 - t, 1.7)
      const y = -travelY * easeY

      // Sideways sway: sine wave + overall lateral drift (starts exactly at x = 0)
      const sway = amplitude * (Math.sin(t * frequency * 2 * Math.PI + phase) - initialSine)
      const x = drift * t + sway

      // Gentle back-and-forth rotational rocking
      const rot = maxRot * Math.sin(t * frequency * 2 * Math.PI + phase)

      // Scale & Opacity timeline
      let scale = baseScale
      let opacity = 1

      if (t === 0) {
        scale = 0.2
        opacity = 0
      } else if (t <= 0.07) {
        // Pop-in overshoot
        const progress = t / 0.07
        scale = 0.2 + (popScale - 0.2) * progress
        opacity = Math.min(1, progress * 1.5)
      } else if (t <= 0.15) {
        // Settle from pop-in overshoot to base scale
        const progress = (t - 0.07) / 0.08
        scale = popScale - (popScale - baseScale) * progress
        opacity = 1
      } else if (t <= 0.78) {
        // Subtle organic expansion while floating
        const progress = (t - 0.15) / 0.63
        scale = baseScale * (1 + 0.04 * progress)
        opacity = 1
      } else {
        // Smooth fade out and shrink near the end of journey
        const progress = (t - 0.78) / 0.22
        const peakScale = baseScale * 1.04
        scale = peakScale - (peakScale - endShrinkScale) * progress
        opacity = Math.max(0, 1 - progress)
      }

      keyframes.push({
        transform: `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${scale.toFixed(3)}) rotate(${rot.toFixed(1)}deg)`,
        opacity: Number(opacity.toFixed(2)),
      })
    }

    const anim = el.animate(keyframes, {
      duration: durationMs,
      easing: 'linear',
      fill: 'forwards',
    })

    anim.onfinish = () => onComplete(reaction.id)

    return () => {
      anim.cancel()
    }
  }, [reaction, onComplete])

  return (
    <span
      ref={elementRef}
      className="floating-reaction-item absolute text-2xl select-none pointer-events-none will-change-transform will-change-opacity"
      style={{
        right: `${reaction.startRight}px`,
        bottom: `${reaction.startBottom}px`,
        opacity: 0,
      }}
      aria-hidden="true"
    >
      {reaction.emoji}
    </span>
  )
})

export default function RoomRightPanel({
  room = null,
  onClose,
  isMobile = false,
  className = '',
  hideHeader = false,
  activeMobileTab = 'chat',
  onMobileTabChange = () => {},
  showMobileTabs = false,
  isOwner = false,
  ownerUid = null,
  admins = [],
  messages = [],
  chatProfiles = {},
  currentUid = '',
  chatStatus = 'connecting',
  cooldownUntilMs = 0,
  onSendMessage = () => {},
  onRetryMessage = () => {},
  canManageSlowMode = false,
  slowModeIntervalSeconds = 2,
  onSlowModeChange = () => {},
  canModerateChat = false,
  onEditMessage = () => Promise.resolve(),
  onDeleteMessage = () => Promise.resolve(),
  onLoadOlderHistory = () => Promise.resolve({ messages: [], hasOlder: false }),
  hasOlderHistory = false,
  onDeleteRoom = () => {},
  onRemoveRoom = () => {},
  onAddUser = () => {},
  onInvite = () => {},
  onDisconnect = () => {},
  panelStyle,
  onSendReaction = () => ({ ok: true }),
  reactionBatch = null,
  onReactionError = () => {},
  onSendGifMessage = () => {},
  onGifError = () => {},
  typingUsers = EMPTY_TYPING_USERS,
  onChatTypingChange = () => {},
  onChatTypingStop = () => {},
}) {
  const [failedRoomAvatar, setFailedRoomAvatar] = useState({ key: '', sources: [] })
  const roomAvatarKey = getRoomAvatarKey(room)
  const failedAvatarSources = failedRoomAvatar.key === roomAvatarKey ? failedRoomAvatar.sources : []
  const roomAvatarSrc = resolveRoomAvatarSource(room, failedAvatarSources)
  const isRoomAvatarReady = Boolean(room?.roomAvatarResolved || hasRoomAvatarImageData(room))
  const currentRoom = {
    name: room?.roomTitle || room?.name || 'Room',
    avatarUrl: roomAvatarSrc,
    onlineCount: room?.onlineCount ?? 1,
  }

  const [activeTab, setActiveTab] = useState('chat') // 'chat' | 'queue' | 'history'
  const [inputText, setInputText] = useState('')
  const onChatTypingStopRef = useRef(onChatTypingStop)
  onChatTypingStopRef.current = onChatTypingStop
  const [cooldownRemainingMs, setCooldownRemainingMs] = useState(0)
  const [isReactionStripOpen, setIsReactionStripOpen] = useState(false)
  const [floatingReactions, setFloatingReactions] = useState([])
  const activeFloatingCountRef = useRef(0)
  const reactionStripRef = useRef(null)
  const emojiButtonRef = useRef(null)
  const gifButtonRef = useRef(null)
  const gifPickerRef = useRef(null)
  const gifPanelAreaRef = useRef(null)
  const gifSearchRef = useRef(null)
  const gifSearchTimerRef = useRef(null)
  const gifCloseTimerRef = useRef(null)
  const gifRequestIdRef = useRef(0)
  const lastRequestedGifQueryRef = useRef('')
  const panelRef = useRef(null)
  const [showGifPicker, setShowGifPicker] = useState(false)
  const [isGifPickerClosing, setIsGifPickerClosing] = useState(false)
  const [gifSearch, setGifSearch] = useState('')
  const [gifResults, setGifResults] = useState([])
  const [isGifLoading, setIsGifLoading] = useState(false)
  const [gifPanelError, setGifPanelError] = useState('')
  const [gifPickerPosition, setGifPickerPosition] = useState(null)
  const [gifCooldownSource, setGifCooldownSource] = useState('text')
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const [isRoomSettingsOpen, setIsRoomSettingsOpen] = useState(false)
  const [activeMessageMenu, setActiveMessageMenu] = useState(null)
  const [fullscreenPortalTarget, setFullscreenPortalTarget] = useState(() =>
    typeof document !== 'undefined' ? document.fullscreenElement : null
  )
  const [canHoverMessages, setCanHoverMessages] = useState(false)
  const [editingMessageId, setEditingMessageId] = useState(null)
  const [editDraft, setEditDraft] = useState('')
  const [editFailedId, setEditFailedId] = useState(null)
  const [deleteConfirmId, setDeleteConfirmId] = useState(null)
  const [deleteFailedId, setDeleteFailedId] = useState(null)
  const [isLoadingOlder, setIsLoadingOlder] = useState(false)
  const [feedAtBottom, setFeedAtBottom] = useState(true)
  const [newMessageCount, setNewMessageCount] = useState(0)
  const isMobileLandscapeViewport = typeof window !== 'undefined' &&
    window.matchMedia('(orientation: landscape) and (max-height: 520px)').matches
  const shouldPortalGifPicker = isMobile || isMobileLandscapeViewport
  const latestOwnMessage = messages.reduce((latest, message) => {
    if (message.senderUid !== currentUid) return latest
    return !latest || Number(message.serverTimeMs) >= Number(latest.serverTimeMs) ? message : latest
  }, null)
  const feedRef = useRef(null)
  const inputRef = useRef(null)
  const editInputRef = useRef(null)
  const shouldRestoreInputFocusRef = useRef(false)
  const cooldownWasActiveRef = useRef(false)
  const feedAtBottomRef = useRef(true)
  const renderedMessageCountRef = useRef(0)
  const pendingPrependScrollRef = useRef(null)
  const loadingOlderRef = useRef(false)
  const lastFeedScrollRef = useRef({ top: 0, time: 0 })
  const menuRef = useRef(null)
  const messageActionMenuRef = useRef(null)
  const fullscreenPortalTargetRef = useRef(fullscreenPortalTarget)
  const fullscreenResizePendingRef = useRef(false)
  const touchLongPressTimerRef = useRef(null)
  const touchLongPressOriginRef = useRef(null)
  const touchLongPressHandledRef = useRef(null)
  const effectiveTab = showMobileTabs ? activeMobileTab : activeTab
  const effectiveTabRef = useRef(effectiveTab)
  effectiveTabRef.current = effectiveTab

  const stopChatTyping = useCallback(() => {
    onChatTypingStopRef.current?.()
  }, [])

  useEffect(() => () => stopChatTyping(), [stopChatTyping])
  useEffect(() => {
    if (effectiveTab !== 'chat') stopChatTyping()
  }, [effectiveTab, stopChatTyping])

  useEffect(() => {
    const media = window.matchMedia?.('(hover: hover)')
    if (!media) return undefined
    const update = () => setCanHoverMessages(media.matches)
    update()
    media.addEventListener?.('change', update)
    return () => media.removeEventListener?.('change', update)
  }, [])

  useLayoutEffect(() => {
    const feed = feedRef.current
    if (!feed || effectiveTabRef.current !== 'chat') return
    if (pendingPrependScrollRef.current) {
      const previous = pendingPrependScrollRef.current
      feed.scrollTop = previous.top + (feed.scrollHeight - previous.height)
      pendingPrependScrollRef.current = null
    } else if (renderedMessageCountRef.current === 0 || feedAtBottomRef.current) {
      feed.scrollTop = feed.scrollHeight
      feedAtBottomRef.current = true
      setFeedAtBottom(true)
      setNewMessageCount(0)
    } else if (messages.length > renderedMessageCountRef.current) {
      setNewMessageCount((count) => count + messages.length - renderedMessageCountRef.current)
    }
    renderedMessageCountRef.current = messages.length
  }, [messages, effectiveTab])

  useLayoutEffect(() => {
    const feed = feedRef.current
    if (!feed || typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(() => {
      if (feedAtBottomRef.current) feed.scrollTop = feed.scrollHeight
    })
    observer.observe(feed)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!cooldownUntilMs) {
      setCooldownRemainingMs(0)
      return undefined
    }
    const updateCooldown = () => setCooldownRemainingMs(Math.max(0, cooldownUntilMs - Date.now()))
    updateCooldown()
    const timer = window.setInterval(updateCooldown, 250)
    return () => window.clearInterval(timer)
  }, [cooldownUntilMs])

  useEffect(() => {
    if (latestOwnMessage) setGifCooldownSource(latestOwnMessage.type === 'gif' ? 'gif' : 'text')
  }, [latestOwnMessage?.id, latestOwnMessage?.type])

  // Handle outside click and Escape key to close the top-right room options menu
  useEffect(() => {
    if (!isMenuOpen) return

    const handleOutsideClick = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setIsMenuOpen(false)
        setIsRoomSettingsOpen(false)
      }
    }

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsMenuOpen(false)
        setIsRoomSettingsOpen(false)
      }
    }

    document.addEventListener('pointerdown', handleOutsideClick)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handleOutsideClick)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isMenuOpen])

  useEffect(() => {
    const syncFullscreenPortalTarget = () => {
      const nextTarget = document.fullscreenElement
      fullscreenPortalTargetRef.current = nextTarget
      fullscreenResizePendingRef.current = true
      setFullscreenPortalTarget(nextTarget)
      window.requestAnimationFrame(() => {
        fullscreenResizePendingRef.current = false
      })
    }
    document.addEventListener('fullscreenchange', syncFullscreenPortalTarget)
    return () => document.removeEventListener('fullscreenchange', syncFullscreenPortalTarget)
  }, [])

  useEffect(() => {
    if (!activeMessageMenu) return undefined
    const closeMessageMenu = (event) => {
      if (event?.type === 'resize') {
        const currentTarget = document.fullscreenElement
        if (fullscreenResizePendingRef.current || currentTarget !== fullscreenPortalTargetRef.current) {
          fullscreenPortalTargetRef.current = currentTarget
          setFullscreenPortalTarget(currentTarget)
          return
        }
      }
      if (event?.target?.closest?.('[data-message-action-trigger]')) return
      if (messageActionMenuRef.current?.contains(event?.target)) return
      setActiveMessageMenu(null)
    }
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setActiveMessageMenu(null)
    }
    document.addEventListener('pointerdown', closeMessageMenu)
    document.addEventListener('scroll', closeMessageMenu, true)
    window.addEventListener('resize', closeMessageMenu)
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeMessageMenu)
      document.removeEventListener('scroll', closeMessageMenu, true)
      window.removeEventListener('resize', closeMessageMenu)
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [activeMessageMenu])

  useEffect(() => () => {
    if (touchLongPressTimerRef.current) window.clearTimeout(touchLongPressTimerRef.current)
    const origin = touchLongPressOriginRef.current
    if (origin?.element) {
      origin.element.style.userSelect = ''
      origin.element.style.webkitUserSelect = ''
    }
  }, [])

  useLayoutEffect(() => {
    const menu = messageActionMenuRef.current
    if (!menu || !activeMessageMenu) return
    const bounds = menu.getBoundingClientRect()
    const margin = 8
    const maxLeft = Math.max(margin, window.innerWidth - bounds.width - margin)
    const maxTop = Math.max(margin, window.innerHeight - bounds.height - margin)
    menu.style.left = `${Math.max(margin, Math.min(activeMessageMenu.left, maxLeft))}px`
    menu.style.top = `${Math.max(margin, Math.min(activeMessageMenu.top, maxTop))}px`
  }, [activeMessageMenu, fullscreenPortalTarget])

  useEffect(() => {
    const handlePointerDown = (event) => {
      if (!inputRef.current?.contains(event.target)) shouldRestoreInputFocusRef.current = false
    }
    const handleFocusIn = (event) => {
      if (event.target !== inputRef.current) shouldRestoreInputFocusRef.current = false
    }
    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('focusin', handleFocusIn)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('focusin', handleFocusIn)
    }
  }, [])

  // Use mobile tab if supplied from parent
  const previousEffectiveTabRef = useRef(effectiveTab)
  const tabTransitionTimerRef = useRef(null)
  const [tabTransition, setTabTransition] = useState(null)

  useLayoutEffect(() => {
    const from = previousEffectiveTabRef.current
    if (from === effectiveTab) return undefined

    previousEffectiveTabRef.current = effectiveTab
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setTabTransition(null)
      return undefined
    }

    const direction = ROOM_TABS.indexOf(effectiveTab) > ROOM_TABS.indexOf(from) ? 1 : -1
    setTabTransition({ from, to: effectiveTab, direction, phase: 'prepare' })

    let secondFrameId
    const frameId = window.requestAnimationFrame(() => {
      secondFrameId = window.requestAnimationFrame(() => {
        setTabTransition((current) =>
          current?.from === from && current?.to === effectiveTab
            ? { ...current, phase: 'animate' }
            : current,
        )
      })
    })
    tabTransitionTimerRef.current = window.setTimeout(() => {
      setTabTransition((current) => current?.to === effectiveTab ? null : current)
      tabTransitionTimerRef.current = null
    }, 250)

    return () => {
      window.cancelAnimationFrame(frameId)
      if (secondFrameId != null) window.cancelAnimationFrame(secondFrameId)
      window.clearTimeout(tabTransitionTimerRef.current)
      tabTransitionTimerRef.current = null
    }
  }, [effectiveTab])

  const getTabPanelStyle = (tab) => {
    const isActive = tab === effectiveTab
    let isVisible = isActive
    let translateX = 0
    let opacity = isActive ? 1 : 0
    const isAnimating = tabTransition?.phase === 'animate' &&
      (tab === tabTransition.from || tab === tabTransition.to)

    if (tabTransition && (tab === tabTransition.from || tab === tabTransition.to)) {
      isVisible = true
      if (tabTransition.phase === 'prepare') {
        if (tab === tabTransition.to) {
          translateX = tabTransition.direction * 100
          opacity = 0
        }
      } else if (tab === tabTransition.from) {
        translateX = tabTransition.direction * -100
        opacity = 0
      }
    }

    return {
      transform: `translateX(${translateX}%)`,
      opacity,
      visibility: isVisible ? 'visible' : 'hidden',
      pointerEvents: isActive ? 'auto' : 'none',
      willChange: isAnimating ? 'transform, opacity' : 'auto',
    }
  }

  const getTabPanelClassName = (tab) =>
    tabTransition?.phase === 'animate' &&
    (tab === tabTransition.from || tab === tabTransition.to)
      ? 'transition-[transform,opacity] duration-200 ease-out motion-reduce:transition-none'
      : ''

  const handleTabPanelTransitionEnd = (event, tab) => {
    if (
      tab === tabTransition?.to &&
      event.target === event.currentTarget &&
      event.propertyName === 'transform'
    ) {
      window.clearTimeout(tabTransitionTimerRef.current)
      tabTransitionTimerRef.current = null
      setTabTransition(null)
    }
  }

  const handleSendMessage = (e) => {
    if (e) e.preventDefault()
    if (!inputText.trim() || chatStatus !== 'joined' || cooldownRemainingMs > 0) return
    stopChatTyping()
    shouldRestoreInputFocusRef.current = true
    setGifCooldownSource('text')
    onSendMessage(inputText)
    setInputText('')
    setIsReactionStripOpen(false)
    closeGifPicker()
    inputRef.current?.focus({ preventScroll: true })
  }

  const handleInputKeyDown = (event) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
    // On-screen keyboards use Enter for a new line; only physical keyboards send.
    const usesTouchKeyboard = window.matchMedia?.('(hover: none) and (pointer: coarse)').matches
    if (usesTouchKeyboard) return
    event.preventDefault()
    handleSendMessage()
  }

  const handleChatInputChange = (event) => {
    const value = event.target.value
    setInputText(value)
    if (value.length > 0) onChatTypingChange(value)
    else stopChatTyping()
  }

  // Grow the composer with its content, capped at three lines (then it scrolls
  // inside a fixed-height box); it collapses back to one line after sending.
  useLayoutEffect(() => {
    const el = inputRef.current
    if (!el || el.offsetWidth === 0) return
    autosizeChatTextarea(el)
  }, [inputText, effectiveTab])

  // Size the message edit box the same way so multi-line edits stay readable.
  useLayoutEffect(() => {
    const el = editInputRef.current
    if (!el || el.offsetWidth === 0) return
    autosizeChatTextarea(el)
  }, [editDraft, editingMessageId])

  const getReactionSpawnPosition = useCallback(() => {
    const panel = panelRef.current
    const strip = reactionStripRef.current
    const button = emojiButtonRef.current

    const panelRect = panel?.getBoundingClientRect()

    // Default fallback if DOM is not ready
    let startBottom = 72
    let startRight = 44

    if (!panelRect) {
      return { startBottom, startRight }
    }

    if (isReactionStripOpen && strip && button) {
      const buttonRect = button.getBoundingClientRect()
      // Strip's bottom edge aligns with buttonRect.bottom in the button spot
      const stripHeight = strip.offsetHeight || 240
      const stripTop = buttonRect.bottom - stripHeight
      // Distance from bottom of panel to the top curved edge of strip
      startBottom = Math.max(72, Math.round(panelRect.bottom - stripTop))
      // Horizontal center aligned with the strip / button
      startRight = Math.round(panelRect.right - (buttonRect.left + buttonRect.width / 2) - 14)
    } else if (button) {
      const buttonRect = button.getBoundingClientRect()
      // Just above the text field / reaction button area
      startBottom = Math.max(50, Math.round(panelRect.bottom - buttonRect.top + 6))
      startRight = Math.round(panelRect.right - (buttonRect.left + buttonRect.width / 2) - 14)
    }

    return { startBottom, startRight }
  }, [isReactionStripOpen])

  const spawnFloatingReaction = useCallback((emoji, isLocal = false) => {
    try {
      if (!isLocal) {
        if (typeof document !== 'undefined' && document.hidden) return
        const cap = getDeviceReactionCap({ isMobile })
        if (activeFloatingCountRef.current >= cap) return
      }

      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
      const { startBottom, startRight } = getReactionSpawnPosition()
      const panel = panelRef.current
      const panelHeight = panel ? panel.offsetHeight : 600

      const { MOTION } = REACTION_CLIENT_CONFIG

      const durationMs = Math.round(
        MOTION.DURATION_MIN_MS + Math.random() * (MOTION.DURATION_MAX_MS - MOTION.DURATION_MIN_MS)
      )

      // Clamped travel height: ensures the emoji stays inside the chat panel area below header
      const maxAvailableTravel = Math.max(140, panelHeight - startBottom - 80)
      const rawTravelY =
        MOTION.TRAVEL_HEIGHT_MIN_PX +
        Math.random() * (MOTION.TRAVEL_HEIGHT_MAX_PX - MOTION.TRAVEL_HEIGHT_MIN_PX)
      const travelY = Math.round(Math.min(rawTravelY, maxAvailableTravel))

      const amplitude =
        MOTION.SWAY_AMPLITUDE_MIN_PX +
        Math.random() * (MOTION.SWAY_AMPLITUDE_MAX_PX - MOTION.SWAY_AMPLITUDE_MIN_PX)

      const frequency =
        MOTION.FREQUENCY_MIN + Math.random() * (MOTION.FREQUENCY_MAX - MOTION.FREQUENCY_MIN)

      const phase = Math.random() * Math.PI * 2

      const drift =
        MOTION.DRIFT_MIN_PX + Math.random() * (MOTION.DRIFT_MAX_PX - MOTION.DRIFT_MIN_PX)

      const maxRot =
        (MOTION.ROTATION_MIN_DEG +
          Math.random() * (MOTION.ROTATION_MAX_DEG - MOTION.ROTATION_MIN_DEG)) *
        (Math.random() > 0.5 ? 1 : -1)

      const baseScale = Number(
        (MOTION.SCALE_MIN + Math.random() * (MOTION.SCALE_MAX - MOTION.SCALE_MIN)).toFixed(3)
      )
      const popScale = Number((baseScale * MOTION.POP_OVERSHOOT_FACTOR).toFixed(3))
      const endShrinkScale = Number((baseScale * MOTION.END_SHRINK_FACTOR).toFixed(3))

      activeFloatingCountRef.current += 1

      setFloatingReactions((prev) => [
        ...prev,
        {
          id,
          emoji,
          startBottom,
          startRight,
          motion: {
            durationMs,
            travelY,
            amplitude,
            frequency,
            phase,
            drift,
            maxRot,
            baseScale,
            popScale,
            endShrinkScale,
          },
        },
      ])
    } catch (err) {
      console.error('[reactions] Error spawning reaction:', err)
    }
  }, [isMobile, getReactionSpawnPosition])

  const removeFloatingReaction = useCallback((id) => {
    activeFloatingCountRef.current = Math.max(0, activeFloatingCountRef.current - 1)
    setFloatingReactions((prev) => prev.filter((r) => r.id !== id))
  }, [])

  const handleReactionClick = (id, emoji, event) => {
    // Visual press/pop feedback on the clicked button inside the strip
    if (event?.currentTarget) {
      event.currentTarget.animate(
        [
          { transform: 'scale(1)' },
          { transform: 'scale(1.35)' },
          { transform: 'scale(0.92)' },
          { transform: 'scale(1)' },
        ],
        {
          duration: 200,
          easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
        }
      )
    }

    const result = onSendReaction?.(id)
    if (result && !result.ok) {
      onReactionError?.(result.error)
      return
    }
    spawnFloatingReaction(emoji, true)
  }

  // Dismiss reaction strip when clicking outside
  useEffect(() => {
    if (!isReactionStripOpen) return undefined
    const handlePointerDownOutside = (event) => {
      if (
        reactionStripRef.current &&
        !reactionStripRef.current.contains(event.target) &&
        emojiButtonRef.current &&
        !emojiButtonRef.current.contains(event.target)
      ) {
        setIsReactionStripOpen(false)
      }
    }
    window.addEventListener('pointerdown', handlePointerDownOutside)
    return () => window.removeEventListener('pointerdown', handlePointerDownOutside)
  }, [isReactionStripOpen])

  // Close strip if switching tabs away from chat
  useEffect(() => {
    if (effectiveTab !== 'chat') {
      setIsReactionStripOpen(false)
    }
  }, [effectiveTab])

  // Process incoming server reaction batches
  useEffect(() => {
    if (!reactionBatch?.items?.length) return
    if (typeof document !== 'undefined' && document.hidden) return

    const cap = getDeviceReactionCap({ isMobile })
    const timers = []

    for (const item of reactionBatch.items) {
      // Dedupe sender: sender already saw their local reaction!
      if (item.senderUid && item.senderUid === currentUid) continue

      const reactionObj = REACTION_CLIENT_CONFIG.REACTIONS.find((r) => r.id === item.type)
      if (!reactionObj) continue

      const count = Math.min(item.count || 1, 10)
      for (let i = 0; i < count; i++) {
        if (activeFloatingCountRef.current >= cap) break
        const delay = Math.floor(Math.random() * REACTION_CLIENT_CONFIG.MAX_BATCH_STAGGER_MS)
        const timer = setTimeout(() => {
          spawnFloatingReaction(reactionObj.emoji, false)
        }, delay)
        timers.push(timer)
      }
    }

    return () => {
      timers.forEach(clearTimeout)
    }
  }, [reactionBatch, currentUid, isMobile, spawnFloatingReaction])

  const closeGifPicker = useCallback(() => {
    if (!showGifPicker) return
    window.clearTimeout(gifSearchTimerRef.current)
    gifRequestIdRef.current += 1
    window.clearTimeout(gifCloseTimerRef.current)
    setIsGifPickerClosing(true)
    gifCloseTimerRef.current = window.setTimeout(() => {
      setShowGifPicker(false)
      setIsGifPickerClosing(false)
      setGifPanelError('')
    }, 150)
  }, [showGifPicker])

  useLayoutEffect(() => {
    if (!showGifPicker || !shouldPortalGifPicker) {
      setGifPickerPosition(null)
      return undefined
    }

    const updatePosition = () => {
      const button = gifButtonRef.current
      const anchor = button?.closest('form')?.getBoundingClientRect() || button?.getBoundingClientRect()
      const chatArea = gifPanelAreaRef.current?.getBoundingClientRect()
      const rightPanel = isMobileLandscapeViewport ? panelRef.current?.getBoundingClientRect() : null
      if (!anchor || !chatArea || (isMobileLandscapeViewport && !rightPanel)) return

      const visualViewport = window.visualViewport
      const viewport = {
        left: visualViewport?.offsetLeft || 0,
        top: visualViewport?.offsetTop || 0,
        width: visualViewport?.width || window.innerWidth,
        height: visualViewport?.height || window.innerHeight,
      }
      const rootFontSize = Number.parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16
      const margin = rootFontSize * 0.75
      const gap = rootFontSize * 0.5
      const isLandscape = isMobileLandscapeViewport
      const sizeBounds = isLandscape ? rightPanel : chatArea
      const areaLeft = Math.max(sizeBounds.left + margin, viewport.left + margin)
      const areaRight = Math.min(sizeBounds.right - margin, viewport.left + viewport.width - margin)
      const availableWidth = Math.max(0, areaRight - areaLeft)
      const width = availableWidth * (isLandscape ? 1 : 0.76)
      const left = isLandscape
        ? areaLeft
        : Math.min(
            Math.max(anchor.right - margin - width, areaLeft),
            areaRight - width,
          )
      const topLimit = isLandscape
        ? viewport.top + margin
        : Math.max(chatArea.top, viewport.top + margin)
      const bottom = Math.min(
        anchor.top - gap,
        isLandscape ? rightPanel.bottom : chatArea.bottom,
        viewport.top + viewport.height - margin,
      )
      const availableHeight = Math.max(0, bottom - topLimit)
      const height = availableHeight * 0.92

      setGifPickerPosition({ left, top: bottom - height, width, height })
    }

    updatePosition()
    window.addEventListener('resize', updatePosition)
    window.addEventListener('orientationchange', updatePosition)
    window.visualViewport?.addEventListener('resize', updatePosition)
    window.visualViewport?.addEventListener('scroll', updatePosition)
    const resizeObserver = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(updatePosition)
      : null
    if (gifPanelAreaRef.current) resizeObserver?.observe(gifPanelAreaRef.current)
    return () => {
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('orientationchange', updatePosition)
      window.visualViewport?.removeEventListener('resize', updatePosition)
      window.visualViewport?.removeEventListener('scroll', updatePosition)
      resizeObserver?.disconnect()
    }
  }, [showGifPicker, shouldPortalGifPicker, isMobileLandscapeViewport])

  const loadGifResults = useCallback(async (query = '') => {
    const normalizedQuery = String(query || '').trim().replace(/\s+/g, ' ')
    lastRequestedGifQueryRef.current = normalizedQuery.toLocaleLowerCase()
    const requestId = ++gifRequestIdRef.current
    setIsGifLoading(true)
    setGifPanelError('')
    try {
      const response = await fetchKlipyGifs({ query: normalizedQuery })
      if (requestId !== gifRequestIdRef.current) return
      setGifResults(response.gifs)
      if (response.stale) {
        setGifPanelError('Showing recently loaded GIFs while search is busy.')
      }
    } catch (error) {
      if (requestId !== gifRequestIdRef.current) return
      const message = error?.message || 'GIFs could not be loaded. Please try again.'
      setGifPanelError(message)
      onGifError(error, () => void loadGifResults(normalizedQuery))
    } finally {
      if (requestId === gifRequestIdRef.current) setIsGifLoading(false)
    }
  }, [onGifError])

  const openGifPicker = () => {
    window.clearTimeout(gifCloseTimerRef.current)
    setIsGifPickerClosing(false)
    setGifSearch('')
    setGifResults([])
    setGifPanelError('')
    setShowGifPicker(true)
    void loadGifResults('')
  }

  const toggleGifPicker = () => {
    if (showGifPicker && !isGifPickerClosing) closeGifPicker()
    else openGifPicker()
    setIsReactionStripOpen(false)
  }

  const handleSendGif = (gif) => {
    if (!gif?.url || !isChatConnected || cooldownRemainingMs > 0) return
    closeGifPicker()
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      onGifError(Object.assign(new Error("You're offline"), { code: 'network/offline' }))
      return
    }
    setGifCooldownSource('gif')
    stopChatTyping()
    onSendGifMessage(gif.url)
  }

  useEffect(() => {
    if (!showGifPicker) return undefined
    const handleOutsidePointer = (event) => {
      if (gifPickerRef.current?.contains(event.target) || gifButtonRef.current?.contains(event.target)) return
      closeGifPicker()
    }
    const handleEscape = (event) => {
      if (event.key === 'Escape') closeGifPicker()
    }
    document.addEventListener('pointerdown', handleOutsidePointer)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointer)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [showGifPicker, closeGifPicker])

  useEffect(() => () => {
    window.clearTimeout(gifSearchTimerRef.current)
    window.clearTimeout(gifCloseTimerRef.current)
    gifRequestIdRef.current += 1
  }, [])

  const isChatConnected = chatStatus === 'joined'
  const isInputDisabled = !isChatConnected
  const canSendMessage = isChatConnected && cooldownRemainingMs <= 0
  const cooldownCountdown = formatSlowModeCountdown(cooldownRemainingMs)
  const inputPlaceholder = cooldownRemainingMs > 0
    ? 'Message'
    : chatStatus === 'connecting' || chatStatus === 'reconnecting'
      ? 'Connecting…'
      : chatStatus === 'joined'
        ? 'Message'
        : 'Chat unavailable'

  useEffect(() => {
    if (cooldownRemainingMs > 0) {
      cooldownWasActiveRef.current = true
      return
    }
    if (!cooldownWasActiveRef.current) return
    cooldownWasActiveRef.current = false
    if (!shouldRestoreInputFocusRef.current) return
    const isTouchDevice = window.matchMedia?.('(pointer: coarse)').matches || (navigator.maxTouchPoints || 0) > 0
    if (isTouchDevice) {
      shouldRestoreInputFocusRef.current = false
      return
    }
    if (document.activeElement === document.body) inputRef.current?.focus({ preventScroll: true })
    shouldRestoreInputFocusRef.current = false
  }, [cooldownRemainingMs])

  const handleFeedScroll = () => {
    clearTouchLongPress()
    const feed = feedRef.current
    if (!feed) return
    const now = performance.now()
    const previous = lastFeedScrollRef.current
    const elapsed = Math.max(16, now - previous.time)
    const upwardSpeed = Math.max(0, previous.top - feed.scrollTop) / elapsed
    lastFeedScrollRef.current = { top: feed.scrollTop, time: now }
    const atBottom = feed.scrollHeight - feed.scrollTop - feed.clientHeight <= 48
    feedAtBottomRef.current = atBottom
    setFeedAtBottom(atBottom)
    if (atBottom) setNewMessageCount(0)
    const loadThreshold = Math.min(300, 24 + Math.round(upwardSpeed * 500))
    if (feed.scrollTop <= loadThreshold && hasOlderHistory && !loadingOlderRef.current) {
      void handleLoadOlder()
    }
  }

  const openMessageMenuAt = (messageId, left, top) => {
    setActiveMessageMenu({ messageId, left, top })
  }

  const clearTouchLongPress = (event) => {
    const origin = touchLongPressOriginRef.current
    if (!origin) return
    if (event && origin && event.pointerId !== origin.pointerId) return
    if (touchLongPressTimerRef.current) window.clearTimeout(touchLongPressTimerRef.current)
    touchLongPressTimerRef.current = null
    if (origin?.element) {
      origin.element.style.userSelect = ''
      origin.element.style.webkitUserSelect = ''
    }
    touchLongPressOriginRef.current = null
  }

  const handleMessagePointerDown = (event, messageId, canOpenMenu) => {
    touchLongPressHandledRef.current = null
    if (event.pointerType !== 'touch' || !canOpenMenu || event.target.closest?.('button, input, textarea')) return
    clearTouchLongPress()
    const origin = {
      messageId,
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      element: event.currentTarget,
    }
    touchLongPressOriginRef.current = origin
    event.currentTarget.style.userSelect = 'none'
    event.currentTarget.style.webkitUserSelect = 'none'
    touchLongPressTimerRef.current = window.setTimeout(() => {
      if (touchLongPressOriginRef.current !== origin) return
      touchLongPressHandledRef.current = { messageId, expiresAt: Date.now() + 1500 }
      openMessageMenuAt(messageId, origin.x, origin.y)
    }, 500)
  }

  const handleMessagePointerMove = (event) => {
    const origin = touchLongPressOriginRef.current
    if (!origin || event.pointerId !== origin.pointerId) return
    if (Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > 10) clearTouchLongPress(event)
  }

  const handleMessageContextMenu = (event, messageId, canOpenMenu) => {
    const origin = touchLongPressOriginRef.current
    if (origin?.messageId === messageId) {
      event.preventDefault()
      touchLongPressHandledRef.current = { messageId, expiresAt: Date.now() + 1500 }
      openMessageMenuAt(messageId, origin.x, origin.y)
      return
    }
    if (touchLongPressHandledRef.current?.messageId === messageId && touchLongPressHandledRef.current.expiresAt > Date.now()) {
      event.preventDefault()
      return
    }
    if (!canHoverMessages || !canOpenMenu || event.target.closest?.('button, input, textarea')) return
    event.preventDefault()
    openMessageMenuAt(messageId, event.clientX, event.clientY)
  }

  const handleLoadOlder = async () => {
    if (loadingOlderRef.current || !hasOlderHistory) return
    loadingOlderRef.current = true
    setIsLoadingOlder(true)
    const feed = feedRef.current
    pendingPrependScrollRef.current = feed
      ? { height: feed.scrollHeight, top: feed.scrollTop }
      : null
    try {
      const result = await onLoadOlderHistory()
      if (!result?.messages?.length) pendingPrependScrollRef.current = null
    } catch {
      pendingPrependScrollRef.current = null
    } finally {
      loadingOlderRef.current = false
      setIsLoadingOlder(false)
    }
  }

  const handleSaveEdit = async (message) => {
    const text = editDraft.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u000c\u000e-\u001f\u007f-\u009f]/g, '').trim()
    if (!text || Array.from(text).length > 400) return
    try {
      await onEditMessage(message.id, text)
      setEditingMessageId(null)
      setEditFailedId(null)
    } catch {
      setEditFailedId(message.id)
    }
  }

  const handleConfirmDelete = async (message) => {
    try {
      await onDeleteMessage(message.id)
      setDeleteConfirmId(null)
      setDeleteFailedId(null)
    } catch {
      setDeleteFailedId(message.id)
    }
  }

  const scrollFeedToBottom = () => {
    const feed = feedRef.current
    if (!feed) return
    feed.scrollTop = feed.scrollHeight
    feedAtBottomRef.current = true
    setFeedAtBottom(true)
    setNewMessageCount(0)
  }

  return (
    <aside
      ref={panelRef}
      className={`bg-[var(--hb-bg-200)] flex flex-col justify-between select-none z-10 relative ${
        isMobile
          ? 'w-full h-full'
          : 'w-[300px] h-full border-l border-[var(--hb-on-bg-highlight)] flex-shrink-0'
      } ${className}`}
      style={panelStyle}
    >
      {/* Floating Live Reactions Layer */}
      <div
        className="absolute inset-0 pointer-events-none overflow-hidden z-30"
        aria-hidden="true"
      >
        {floatingReactions.map((reaction) => (
          <FloatingReactionItem
            key={reaction.id}
            reaction={reaction}
            onComplete={removeFloatingReaction}
          />
        ))}
      </div>
      {/* 1. Panel Header (Desktop & Tablet mode) */}
      {!hideHeader && (
        <div className="flex flex-col border-b border-[var(--hb-on-bg-highlight)] flex-shrink-0 bg-[var(--hb-bg-200)]">
          <div className="h-[72px] px-4 flex items-center justify-between">
            {/* Room Avatar & Info */}
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full overflow-hidden flex-shrink-0 border border-[var(--hb-on-bg-disabled)] shadow">
                <img
                  src={currentRoom.avatarUrl}
                  alt={currentRoom.name}
                  className={`w-full h-full object-cover ${isRoomAvatarReady ? '' : 'opacity-0'}`}
                  onError={() => {
                    if (roomAvatarSrc !== DEFAULT_ROOM_AVATAR_URL) {
                      setFailedRoomAvatar((current) => {
                        const sources = current.key === roomAvatarKey ? current.sources : []
                        if (sources.includes(roomAvatarSrc)) return current
                        return { key: roomAvatarKey, sources: [...sources, roomAvatarSrc] }
                      })
                    }
                  }}
                />
              </div>
              <div className="flex flex-col min-w-0">
                <span className="text-base font-semibold text-[var(--hb-on-bg-primary)] leading-tight truncate max-w-[150px]">
                  {currentRoom.name}
                </span>
                <span className="text-sm text-[var(--hb-green)] flex items-center gap-1.5 font-medium mt-0.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[var(--hb-green)] inline-block" />
                  {currentRoom.onlineCount} online
                </span>
              </div>
            </div>

            {/* Header Right Actions */}
            <div className="flex items-center text-[var(--hb-on-bg-secondary)]">
              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    setIsMenuOpen((prev) => !prev)
                    setIsRoomSettingsOpen(false)
                  }}
                  className="p-1.5 hover:text-[var(--hb-on-bg-primary)] rounded hover:bg-[var(--hb-bg-screen)] transition-colors cursor-pointer"
                  title="Room options"
                  aria-label="Room options"
                >
                  <SvgMoreVertical className="w-6 h-6" />
                </button>

                {/* Image 3 style Room Options Dropdown */}
                {isMenuOpen && !isRoomSettingsOpen && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute right-0 top-full mt-2 min-w-[200px] bg-[var(--hb-bg-100)] border border-[var(--hb-on-bg-disabled)] rounded-[8px] shadow-2xl py-1 z-[500] animate-fadeIn select-none"
                  >
                    {/* 1. Add members */}
                    <button
                      type="button"
                      onClick={() => {
                        setIsMenuOpen(false)
                        onAddUser?.()
                      }}
                      className="flex items-center justify-between w-full px-3.5 py-2 text-left text-sm font-medium text-[var(--hb-green)] hover:bg-[var(--hb-bg-screen)] transition-colors cursor-pointer border-none bg-transparent"
                    >
                      <span>Add members</span>
                      <svg className="w-4 h-4 fill-current text-[var(--hb-green)] shrink-0 ml-3" viewBox="0 0 24 24">
                        <path d="M15 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm-9-2V7H4v3H1v2h3v3h2v-3h3v-2H6zm9 4c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" />
                      </svg>
                    </button>

                    {/* 2. Change nickname */}
                    <button
                      type="button"
                      className="flex items-center justify-between w-full px-3.5 py-2 text-left text-sm font-medium text-[var(--hb-on-bg-secondary)] hover:bg-[var(--hb-bg-screen)] transition-colors cursor-pointer border-none bg-transparent"
                    >
                      <span>Change nickname</span>
                      <svg className="w-4 h-4 fill-current text-[var(--hb-on-bg-secondary)] shrink-0 ml-3" viewBox="0 0 24 24">
                        <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34a.9959.9959 0 00-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" />
                      </svg>
                    </button>

                    {/* 3. Room settings */}
                    {canManageSlowMode && (
                      <button
                        type="button"
                        onClick={() => setIsRoomSettingsOpen(true)}
                        className="flex items-center justify-between w-full px-3.5 py-2 text-left text-sm font-medium text-[var(--hb-on-bg-secondary)] hover:bg-[var(--hb-bg-screen)] transition-colors cursor-pointer border-none bg-transparent"
                      >
                        <span>Room settings</span>
                        <svg className="w-4 h-4 fill-current text-[var(--hb-on-bg-secondary)] shrink-0 ml-3" viewBox="0 0 24 24">
                          <path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 00.12-.61l-1.92-3.32a.488.488 0 00-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 00-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.56-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 00-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z" />
                        </svg>
                      </button>
                    )}

                    {/* 4. Members */}
                    <button
                      type="button"
                      className="flex items-center justify-between w-full px-3.5 py-2 text-left text-sm font-medium text-[var(--hb-on-bg-secondary)] hover:bg-[var(--hb-bg-screen)] transition-colors cursor-pointer border-none bg-transparent"
                    >
                      <span>Members</span>
                      <svg className="w-4 h-4 fill-current text-[var(--hb-on-bg-secondary)] shrink-0 ml-3" viewBox="0 0 24 24">
                        <path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z" />
                      </svg>
                    </button>

                    {/* 5. Report issue */}
                    <button
                      type="button"
                      className="flex items-center justify-between w-full px-3.5 py-2 text-left text-sm font-medium text-[var(--hb-on-bg-secondary)] hover:bg-[var(--hb-bg-screen)] transition-colors cursor-pointer border-none bg-transparent"
                    >
                      <span>Report issue</span>
                      <svg className="w-4 h-4 fill-current text-[var(--hb-on-bg-secondary)] shrink-0 ml-3" viewBox="0 0 24 24">
                        <path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z" />
                      </svg>
                    </button>

                    {/* Close room */}
                    <button
                      type="button"
                      onClick={() => {
                        setIsMenuOpen(false)
                        onDisconnect?.()
                      }}
                      className="flex items-center justify-between w-full px-3.5 py-2 text-left text-sm font-medium text-[var(--hb-on-bg-secondary)] hover:bg-[var(--hb-bg-screen)] transition-colors cursor-pointer border-none bg-transparent"
                    >
                      <span>Close room</span>
                      <SvgPower className="w-4 h-4 text-[var(--hb-red)] shrink-0 ml-3" />
                    </button>

                    {/* Divider */}
                    <div className="h-[1px] bg-[var(--hb-on-bg-highlight)] my-1" />

                    {/* 6. Delete or remove room */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        setIsMenuOpen(false)
                        if (isOwner) {
                          onDeleteRoom()
                        } else {
                          onRemoveRoom()
                        }
                      }}
                      className="flex items-center justify-between w-full px-3.5 py-2 text-left text-sm font-medium text-[var(--hb-red)] hover:bg-[var(--hb-bg-screen)] transition-colors cursor-pointer border-none bg-transparent"
                    >
                      <span>{isOwner ? 'Delete room' : 'Remove room'}</span>
                      <svg className="w-4 h-4 fill-current text-[var(--hb-red)] shrink-0 ml-3" viewBox="0 0 24 24">
                        <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" />
                      </svg>
                    </button>
                  </div>
                )}
                {isMenuOpen && isRoomSettingsOpen && canManageSlowMode && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute right-0 top-full mt-2 max-h-[calc(100dvh-6rem)] w-[280px] max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-[8px] border border-[var(--hb-on-bg-disabled)] bg-[var(--hb-bg-100)] p-3 shadow-2xl z-[501] animate-fadeIn select-none"
                  >
                    <div className="mb-3 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setIsRoomSettingsOpen(false)}
                        className="flex h-7 w-7 items-center justify-center rounded text-[var(--hb-on-bg-secondary)] transition-colors hover:bg-[var(--hb-bg-screen)] hover:text-[var(--hb-on-bg-primary)]"
                        aria-label="Back to room options"
                        title="Back"
                      >
                        <ArrowLeft className="h-4 w-4" />
                      </button>
                      <span className="font-plein text-sm font-semibold text-[var(--hb-on-bg-primary)]">Slow Mode</span>
                    </div>
                    <SlowModeSlider
                      slowModeIntervalSeconds={slowModeIntervalSeconds}
                      onSlowModeChange={onSlowModeChange}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Shared 3-tab strip: Chat, Queue, History */}
          <RoomTabBar activeTab={activeTab} onChange={setActiveTab} />
        </div>
      )}

      {/* 2. Main Content Body */}
      <div ref={gifPanelAreaRef} className="flex-1 min-h-0 relative overflow-hidden">
        <section
          className={`absolute inset-0 flex flex-col overflow-hidden ${getTabPanelClassName('chat')}`}
          style={getTabPanelStyle('chat')}
          aria-hidden={effectiveTab !== 'chat'}
          onTransitionEnd={(event) => handleTabPanelTransitionEnd(event, 'chat')}
        >
          <div ref={feedRef} onScroll={handleFeedScroll} className="flex-1 min-h-0 flex flex-col overflow-y-auto overflow-x-hidden room-scrollbar p-4">
          {messages.length === 0 && currentRoom.onlineCount === 1 ? (
            /* Empty state: Invite your friends */
            <div className="flex-1 flex flex-col items-center justify-center text-center my-auto py-8">
              <h3 className="font-bold text-xl text-[var(--hb-on-bg-primary)] mb-2">
                Invite your friends
              </h3>
              <p className="text-sm text-[var(--hb-on-bg-secondary)] max-w-[240px] leading-relaxed mb-6">
                Invite others so you can watch and chat together
              </p>
              <button
                type="button"
                onClick={onInvite}
                className="bg-[var(--hb-purple)] hover:bg-[var(--hb-purple-lighten)] active:scale-[0.98] text-[var(--hb-on-accent)] font-semibold text-sm px-6 py-2.5 rounded-lg flex items-center gap-2 transition-all shadow cursor-pointer"
              >
                <SvgAddUser className="w-4 h-4" />
                <span>Invite friends</span>
              </button>
            </div>
          ) : messages.length > 0 ? (
            /* Message Feed */
            <div className="flex flex-col gap-2 pb-4">
              {messages.map((msg) => {
                const isOwnMessage = msg.senderUid === currentUid
                const profile = (msg.senderUid && chatProfiles[msg.senderUid]) || null
                const hasStoredProfile = Boolean(msg.name || msg.username || msg.avatar)
                const senderName = hasStoredProfile ? msg.name : (profile?.name || (isOwnMessage ? 'You' : 'Deleted user'))
                const senderAvatar = hasStoredProfile ? msg.avatar : (profile?.avatar || DEFAULT_AVATAR_URL)
                const senderUsername = hasStoredProfile ? msg.username : (profile?.username || '')
                const senderRole = getRoomMemberRole({ uid: msg.senderUid }, { ownerUid, admins })
                const senderNameHeading = (
                  <div className="flex min-w-0 items-center gap-1.5 pr-7 text-base font-semibold text-[var(--hb-purple)]">
                    <span className="truncate">{senderName}</span>
                    {senderRole !== 'member' && (
                      <span className="shrink-0 rounded-full border border-black/15 bg-[var(--hb-purple)] px-1.5 py-0.5 font-lato text-[9px] font-bold uppercase leading-none text-[var(--hb-on-accent)]">
                        {senderRole}
                      </span>
                    )}
                  </div>
                )
                const messageStatus = isOwnMessage ? (msg.deliveryStatus || 'sent') : null
                const isConfirmedMessage = !String(msg.id).startsWith('pending:') &&
                  (!isOwnMessage || messageStatus === 'sent' || messageStatus === 'delivered')
                const canActOnOwn = isOwnMessage && isConfirmedMessage &&
                  Date.now() - Number(msg.serverTimeMs) <= 15 * 60_000
                const canEdit = canActOnOwn && !msg.editedAt && msg.type !== 'gif'
                const canDelete = canActOnOwn || (canModerateChat && !isOwnMessage && isConfirmedMessage)
                const messageTime = Number.isFinite(Number(msg.serverTimeMs))
                  ? new Date(Number(msg.serverTimeMs)).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true })
                  : ''
                const messageMeta = (
                  <span className="float-right ml-2 mt-1.5 inline-flex items-center gap-1.5 whitespace-nowrap text-[11px] leading-none text-[var(--hb-on-bg-tertiary)]">
                    {msg.editedAt && <span>Edited</span>}
                    {messageTime && <span>{messageTime}</span>}
                    {isOwnMessage && messageStatus === 'sending' && <Clock3 aria-label="Sending" className="h-3.5 w-3.5 text-[var(--hb-on-bg-secondary)]" />}
                    {isOwnMessage && messageStatus === 'sent' && <Check aria-label="Sent" className="h-4 w-4 text-[var(--hb-purple)]" />}
                    {isOwnMessage && messageStatus === 'delivered' && <CheckCheck aria-label="Delivered" className="h-5 w-5 text-[var(--hb-purple)]" />}
                    {isOwnMessage && messageStatus === 'failed' && (
                      <span className="inline-flex items-center gap-1.5">
                        <CircleAlert aria-label="Failed" className="h-3.5 w-3.5 text-[var(--hb-red)]" />
                        <button type="button" onClick={() => onRetryMessage(msg)} className="text-xs text-[var(--hb-purple)] underline hover:text-[var(--hb-on-bg-primary)]">Retry</button>
                      </span>
                    )}
                  </span>
                )
                const canOpenMessageMenu = (canEdit || canDelete) && editingMessageId !== msg.id
                const messageMenuIsOpen = activeMessageMenu?.messageId === msg.id
                const messageActions = canOpenMessageMenu ? (
                  <>
                    <button
                      type="button"
                      data-message-action-trigger
                      onClick={(event) => {
                        event.stopPropagation()
                        if (messageMenuIsOpen) {
                          setActiveMessageMenu(null)
                          return
                        }
                        const bounds = event.currentTarget.getBoundingClientRect()
                        openMessageMenuAt(msg.id, bounds.right - 160, bounds.bottom + 4)
                      }}
                      className={`absolute right-1 top-1 z-20 flex h-6 w-6 items-center justify-center rounded text-[var(--hb-on-bg-secondary)] hover:bg-[var(--hb-bg-screen)] hover:text-[var(--hb-on-bg-primary)] ${canHoverMessages ? 'opacity-0 group-hover:opacity-100 focus-within:opacity-100' : 'opacity-100'} transition-opacity`}
                      title="Message actions"
                      aria-label="Message actions"
                      aria-expanded={messageMenuIsOpen}
                    >
                      <MoreVertical className="h-4 w-4" />
                    </button>
                    {messageMenuIsOpen && createPortal(
                      <div
                        ref={messageActionMenuRef}
                        role="menu"
                        className="fixed z-[1200] min-w-[160px] rounded-[8px] border border-[var(--hb-on-bg-disabled)] bg-[var(--hb-bg-100)] py-1 shadow-2xl"
                        style={{ left: activeMessageMenu.left, top: activeMessageMenu.top }}
                      >
                        {canEdit && <button type="button" role="menuitem" onClick={() => { setEditDraft(msg.text); setEditingMessageId(msg.id); setEditFailedId(null); setActiveMessageMenu(null) }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-[var(--hb-on-bg-primary)] hover:bg-[var(--hb-bg-screen)]"><Pencil className="h-3.5 w-3.5" /><span>Edit Message</span></button>}
                        {canDelete && <button type="button" role="menuitem" onClick={() => { setDeleteConfirmId(msg.id); setDeleteFailedId(null); setActiveMessageMenu(null) }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-[var(--hb-red)] hover:bg-[var(--hb-bg-screen)]"><Trash2 className="h-3.5 w-3.5" /><span>Delete Message</span></button>}
                      </div>,
                      fullscreenPortalTarget || document.body,
                      'chat-message-actions',
                    )}
                  </>
                ) : null
                const messageBubble = (
                  <div
                    className={`room-chat-message-bubble ${isOwnMessage ? 'room-chat-message-bubble--own' : 'room-chat-message-bubble--other'} relative inline-block min-w-0 max-w-[85%] rounded-xl px-3 py-2 text-left transition-colors ${isOwnMessage ? 'bg-[var(--hb-bg-screen)] hover:bg-[var(--hb-bg-screen-lighten)]' : 'bg-black/[0.18] hover:bg-black/[0.24]'}`}
                    onPointerDown={(event) => handleMessagePointerDown(event, msg.id, canOpenMessageMenu)}
                    onPointerMove={handleMessagePointerMove}
                    onPointerUp={clearTouchLongPress}
                    onPointerCancel={clearTouchLongPress}
                    onContextMenu={(event) => handleMessageContextMenu(event, msg.id, canOpenMessageMenu)}
                    style={{ touchAction: 'pan-y' }}
                  >
                    {messageActions}
                    {editingMessageId === msg.id ? (
                      <div className="flex w-full min-w-0 flex-col gap-1.5">
                        <textarea autoFocus ref={editInputRef} rows={1} value={editDraft} maxLength={800} onChange={(event) => setEditDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Escape') setEditingMessageId(null) }} className="room-scrollbar block max-h-[4.25rem] w-full select-text resize-none overflow-y-auto rounded-md border border-[var(--hb-on-bg-disabled)] bg-[var(--hb-bg-300)] px-2 py-1 text-left text-sm text-[var(--hb-on-bg-primary)] outline-none focus:border-[var(--hb-purple)]/60" aria-label="Edit message" />
                        <div className="flex items-center gap-2">
                          <button type="button" onClick={() => setEditingMessageId(null)} className="rounded px-2 py-1 text-xs text-[var(--hb-on-bg-secondary)] hover:bg-[var(--hb-bg-screen)]">Cancel</button>
                          <button type="button" disabled={!editDraft.trim() || Array.from(editDraft.trim()).length > 400} onClick={() => void handleSaveEdit(msg)} className="rounded bg-[var(--hb-purple)] px-2.5 py-1 text-xs font-semibold text-[var(--hb-on-accent)] disabled:opacity-40">{editFailedId === msg.id ? 'Retry Save' : 'Save'}</button>
                        </div>
                      </div>
                    ) : msg.type === 'gif' ? (
                      <>
                        {senderNameHeading}
                        <div className="mt-1 flex max-w-full justify-start">
                          <ChatGifImage src={msg.gifUrl} alt={`${senderName || 'A room member'} shared a GIF`} />
                        </div>
                        <div className="mt-1 flex justify-end">{messageMeta}</div>
                      </>
                    ) : (
                      <>
                        {senderNameHeading}
                        <p className="mt-0.5 break-words whitespace-pre-wrap text-left text-base leading-relaxed text-[var(--hb-on-bg-primary)]">{msg.text}{messageMeta}</p>
                      </>
                    )}
                  </div>
                )
                return (
                  <div key={msg.id} className="group relative flex w-full items-start gap-2.5 p-1">
                    {isOwnMessage ? (
                      <>
                        <div className="flex min-w-0 flex-1 justify-end">{messageBubble}</div>
                        <img src={senderAvatar} onError={(e) => { if (e.currentTarget.src !== DEFAULT_AVATAR_URL) e.currentTarget.src = DEFAULT_AVATAR_URL }} alt={senderName || 'Your avatar'} className="mt-0.5 h-10 w-10 flex-shrink-0 rounded-full object-cover" />
                      </>
                    ) : (
                      <>
                        <img src={senderAvatar} onError={(e) => { if (e.currentTarget.src !== DEFAULT_AVATAR_URL) e.currentTarget.src = DEFAULT_AVATAR_URL }} alt={senderName || 'Member avatar'} className="mt-0.5 h-10 w-10 flex-shrink-0 rounded-full object-cover" />
                        <div className="flex min-w-0 flex-1 justify-start">{messageBubble}</div>
                      </>
                    )}
                    {deleteConfirmId === msg.id && (
                      <div className={`absolute ${isOwnMessage ? 'right-12' : 'left-12'} top-full z-30 mt-1 flex items-center gap-2 rounded-md border border-[var(--hb-on-bg-disabled)] bg-[var(--hb-bg-100)] px-2.5 py-2 shadow-xl`}>
                        <span className="text-xs text-[var(--hb-on-bg-secondary)]">Delete this message?</span>
                        <button type="button" onClick={() => { setDeleteConfirmId(null); setDeleteFailedId(null) }} className="rounded px-2 py-1 text-xs text-[var(--hb-on-bg-secondary)] hover:bg-[var(--hb-bg-screen)]">Cancel</button>
                        <button type="button" onClick={() => void handleConfirmDelete(msg)} className="rounded px-2 py-1 text-xs font-semibold text-[var(--hb-red)] hover:bg-[var(--hb-bg-screen)]">{deleteFailedId === msg.id ? 'Retry' : 'Delete'}</button>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          ) : <div className="flex-1" aria-hidden="true" />}

          </div>
          {isLoadingOlder && (
            <div className="pointer-events-none absolute left-1/2 top-2 z-20 flex -translate-x-1/2 items-center gap-2 rounded bg-[var(--hb-bg-100)]/90 px-2 py-1 text-xs text-[var(--hb-on-bg-secondary)]" aria-live="polite">
              <span className="h-3 w-3 rounded-full border-2 border-[var(--hb-on-bg-disabled)] border-t-[var(--hb-purple)] animate-spin" />
              <span>Loading older messages...</span>
            </div>
          )}
          {!feedAtBottom && (
            <button type="button" onClick={scrollFeedToBottom} className="absolute bottom-3 left-1/2 z-20 flex h-9 w-9 -translate-x-1/2 items-center justify-center rounded-full border border-[var(--hb-on-bg-disabled)] bg-[var(--hb-bg-100)] text-[var(--hb-on-bg-secondary)] shadow-lg hover:bg-[var(--hb-bg-screen)]" title="Go to latest messages" aria-label="Go to latest messages">
              <ArrowDown className="h-4 w-4" />
              {newMessageCount > 0 && <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-[var(--hb-purple)] px-1 text-[10px] font-semibold leading-4 text-[var(--hb-on-accent)]">{newMessageCount > 9 ? '9+' : newMessageCount}</span>}
            </button>
          )}
        </section>

        {/* History Tab View */}
        <section
          className={`absolute inset-0 flex flex-col overflow-hidden ${getTabPanelClassName('history')}`}
          style={getTabPanelStyle('history')}
          aria-hidden={effectiveTab !== 'history'}
          onTransitionEnd={(event) => handleTabPanelTransitionEnd(event, 'history')}
        >
          <div className="flex-1 min-h-0 flex flex-col items-center justify-center text-center p-4">
            <h3 className="font-bold text-lg text-[var(--hb-on-bg-primary)]">No history yet</h3>
          </div>
        </section>

        {/* Queue Tab View */}
        <section
          className={`absolute inset-0 flex flex-col overflow-hidden ${getTabPanelClassName('queue')}`}
          style={getTabPanelStyle('queue')}
          aria-hidden={effectiveTab !== 'queue'}
          onTransitionEnd={(event) => handleTabPanelTransitionEnd(event, 'queue')}
        >
          <div className="flex-1 min-h-0 flex flex-col overflow-y-auto overflow-x-hidden room-scrollbar p-4">
          <div className="flex-1 flex flex-col items-center justify-center text-center my-auto py-8">
            <div className="w-14 h-14 rounded-full bg-[var(--hb-bg-screen)] flex items-center justify-center text-[var(--hb-on-bg-tertiary)] mb-4">
              <SvgQueueTab className="w-7 h-7" />
            </div>
            <h3 className="font-bold text-lg text-[var(--hb-on-bg-primary)] mb-2">
              Queue is empty
            </h3>
            <p className="text-sm text-[var(--hb-on-bg-secondary)] max-w-[220px] leading-relaxed mb-6">
              Add videos or audio streams to watch in sequence
            </p>
            <button
              type="button"
              onClick={() => alert('Add to queue dialog')}
              className="bg-[var(--hb-bg-screen)] hover:bg-[var(--hb-bg-screen-lighten)] text-[var(--hb-on-bg-primary)] font-semibold text-sm px-5 py-2.5 rounded-lg flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add media</span>
            </button>
          </div>
          </div>
        </section>
      </div>

      {/* 3. Fixed Bottom Bar */}
      {/* Chat Tab Message Input Bar */}
      <div
        className={`relative flex-shrink-0 bg-[var(--hb-bg-200)] border-t border-[var(--hb-on-bg-highlight)] pb-[env(safe-area-inset-bottom)] ${effectiveTab === 'chat' ? '' : 'hidden'}`}
        aria-hidden={effectiveTab !== 'chat'}
      >
          {/* KLIPY GIF picker */}
          {showGifPicker && ((picker) => (
            shouldPortalGifPicker
              ? createPortal(picker, document.fullscreenElement || document.body)
              : picker
          ))(
            <div
              ref={gifPickerRef}
              role="dialog"
              aria-label="Choose a GIF"
              aria-busy={isGifLoading}
              className={`klipy-gif-picker ${shouldPortalGifPicker ? 'fixed z-[9999]' : 'absolute bottom-full right-2 z-50 mb-2'} flex flex-col overflow-hidden rounded-xl border border-[var(--hb-on-bg-disabled)] bg-[var(--hb-bg-200)] p-3 shadow-2xl ${isGifPickerClosing ? 'klipy-gif-picker--closing' : 'klipy-gif-picker--opening'}`}
              style={shouldPortalGifPicker
                ? {
                    left: `${gifPickerPosition?.left ?? 0}px`,
                    top: `${gifPickerPosition?.top ?? 0}px`,
                    width: `${gifPickerPosition?.width ?? 0}px`,
                    height: `${gifPickerPosition?.height ?? 0}px`,
                    maxHeight: 'none',
                    right: 'auto',
                    bottom: 'auto',
                    margin: 0,
                  }
                : {
                    width: 'min(calc(100% - 1rem), 22rem, 42dvh)',
                    height: 'min(55dvh, 28rem)',
                    maxHeight: 'calc(100dvh - env(safe-area-inset-top) - 5rem)',
                  }}
            >
              <div className="flex shrink-0 items-center gap-2 rounded-lg border border-[var(--hb-on-bg-disabled)] bg-[var(--hb-bg-300)] px-3 py-2">
                <input
                  ref={gifSearchRef}
                  type="search"
                  value={gifSearch}
                  onChange={(event) => {
                    const query = event.target.value
                    const normalizedQuery = String(query || '').trim().replace(/\s+/g, ' ')
                    setGifSearch(query)
                    window.clearTimeout(gifSearchTimerRef.current)
                    if (!normalizedQuery) {
                      lastRequestedGifQueryRef.current = ''
                      gifRequestIdRef.current += 1
                      setIsGifLoading(false)
                      const cachedTrending = getCachedTrendingGifs()
                      if (cachedTrending) {
                        setGifResults(cachedTrending.gifs)
                        setGifPanelError(cachedTrending.stale ? 'Showing recently loaded GIFs while search is busy.' : '')
                      } else {
                        void loadGifResults('')
                      }
                      return
                    }
                    const queryKey = normalizedQuery.toLocaleLowerCase()
                    if (queryKey === lastRequestedGifQueryRef.current) return
                    gifSearchTimerRef.current = window.setTimeout(() => void loadGifResults(normalizedQuery), 300)
                  }}
                  placeholder="Search KLIPY"
                  aria-label="Search KLIPY GIFs"
                  className="min-w-0 flex-1 bg-transparent text-sm text-[var(--hb-on-bg-primary)] outline-none placeholder:text-[var(--hb-on-bg-tertiary)]"
                />
              </div>

              <div className="room-scrollbar mt-3 min-h-0 flex-1 overflow-y-auto pr-1" aria-live="polite">
                {isGifLoading ? (
                  <div className="grid grid-cols-2 gap-2">
                    {Array.from({ length: 8 }, (_, index) => (
                      <div key={index} className="aspect-video animate-pulse rounded-lg bg-[var(--hb-bg-screen)]" />
                    ))}
                  </div>
                ) : gifResults.length > 0 ? (
                  <div className="grid grid-cols-2 gap-2">
                    {gifResults.map((gif) => (
                      <button
                        key={gif.id}
                        type="button"
                        onClick={() => handleSendGif(gif)}
                        disabled={!isChatConnected || cooldownRemainingMs > 0}
                        title={`Send ${gif.title || 'GIF'}`}
                        aria-label={`Send ${gif.title || 'GIF'}`}
                        className="group relative aspect-video overflow-hidden rounded-lg border border-[var(--hb-on-bg-disabled)] bg-black/20 transition-colors hover:border-[var(--hb-purple)]/70 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <KlipyPreviewImage src={gif.url} alt={gif.title || 'GIF'} />
                      </button>
                    ))}
                  </div>
                ) : gifPanelError ? (
                  <div className="flex h-full items-center justify-center px-4 text-center text-sm leading-relaxed text-[var(--hb-on-bg-secondary)]">{gifPanelError}</div>
                ) : gifSearch.trim() ? (
                  <div className="flex h-full items-center justify-center text-sm text-[var(--hb-on-bg-tertiary)]">No GIFs found</div>
                ) : (
                  <div className="flex h-full items-center justify-center text-sm text-[var(--hb-on-bg-tertiary)]">No GIFs found</div>
                )}
              </div>

              {gifPanelError && gifResults.length > 0 && (
                <div className="mt-2 shrink-0 text-center text-xs text-[var(--hb-on-bg-secondary)]">{gifPanelError}</div>
              )}
            </div>
          )}

          <RoomChatTypingIndicator typingUsers={typingUsers} />
          <form
            onSubmit={handleSendMessage}
            className="min-h-16 px-4 flex items-center justify-between"
          >
            <textarea
              ref={inputRef}
              rows={1}
              placeholder={inputPlaceholder}
              value={inputText}
              onChange={handleChatInputChange}
              onBlur={stopChatTyping}
              onKeyDown={handleInputKeyDown}
              disabled={isInputDisabled}
              title="Type a message"
              aria-label="Type a chat message"
              className="room-scrollbar block max-h-[5.25rem] w-full resize-none overflow-y-auto break-words bg-transparent font-sans text-lg text-[var(--hb-on-bg-primary)] outline-none placeholder:text-[var(--hb-on-bg-tertiary)] disabled:cursor-not-allowed"
            />

            <div className="flex items-center gap-2 text-[var(--hb-on-bg-secondary)] flex-shrink-0 ml-3">
              {/* GIF button or the shared slow-mode countdown after sending a GIF */}
              {cooldownRemainingMs > 0 && gifCooldownSource === 'gif' ? (
                <span className="min-w-[3.5rem] px-1 text-center text-sm font-semibold text-[var(--hb-on-bg-secondary)]" aria-live="off">{cooldownCountdown}</span>
              ) : (
                <button
                  ref={gifButtonRef}
                  type="button"
                  onClick={toggleGifPicker}
                  disabled={cooldownRemainingMs > 0}
                  className={`px-2 py-1.5 rounded transition-colors cursor-pointer flex items-center justify-center disabled:cursor-not-allowed disabled:opacity-50 ${showGifPicker ? 'bg-[var(--hb-purple)] text-[var(--hb-on-accent)]' : 'hover:text-[var(--hb-on-bg-primary)] hover:bg-[var(--hb-bg-screen)]'}`}
                  title="Choose a GIF"
                  aria-label="Choose a GIF"
                  aria-expanded={showGifPicker}
                >
                  <SvgGif className="w-5 h-3.5 fill-current" />
                </button>
              )}

              {/* Reaction Button & Strip Container */}
              <div className="relative flex items-center justify-center">
                {/* YouTube-Style Vertical Reaction Strip */}
                <div
                  ref={reactionStripRef}
                  className={`reaction-strip absolute bottom-0 left-1/2 -translate-x-1/2 z-40 flex flex-col items-center py-2 px-1 rounded-full bg-[var(--hb-bg-300-darken)]/95 border border-[var(--hb-on-bg-disabled)] shadow-[0_10px_35px_rgba(0,0,0,0.8)] backdrop-blur-md transition-all ${
                    isReactionStripOpen
                      ? 'opacity-100 scale-100 pointer-events-auto duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)]'
                      : 'opacity-0 scale-[0.1] pointer-events-none duration-200 ease-[cubic-bezier(0.4,0,0.2,1)]'
                  }`}
                  style={{
                    transformOrigin: '50% calc(100% - 16px)',
                  }}
                  role="toolbar"
                  aria-label="Reaction emojis"
                >
                  {REACTION_CLIENT_CONFIG.REACTIONS.map(({ id, emoji, label }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={(e) => handleReactionClick(id, emoji, e)}
                      className="w-10 h-10 rounded-full flex items-center justify-center text-xl hover:bg-[var(--hb-bg-screen)] active:scale-125 transition-transform duration-100 cursor-pointer select-none"
                      title={label}
                      aria-label={label}
                    >
                      <span>{emoji}</span>
                    </button>
                  ))}
                </div>

                {/* Emoji Button with exact SVG */}
                <button
                  ref={emojiButtonRef}
                  type="button"
                  onClick={() => {
                    setIsReactionStripOpen((prev) => !prev)
                    closeGifPicker()
                  }}
                  className={`p-1.5 rounded transition-all cursor-pointer ${
                    isReactionStripOpen
                      ? 'opacity-0 pointer-events-none scale-75 duration-200'
                      : 'opacity-100 hover:text-[var(--hb-on-bg-primary)] hover:bg-[var(--hb-bg-screen)] scale-100 duration-200'
                  }`}
                  title="React"
                  aria-label="React with emoji"
                >
                  <SvgEmoji className="w-5 h-5 fill-current" />
                </button>
              </div>

              {/* Cooldown countdown, or the Send Arrow Button with exact SVG (all views) */}
              {cooldownRemainingMs > 0 && gifCooldownSource !== 'gif' ? (
                <span className="min-w-[3.5rem] px-1 text-center text-sm font-semibold text-[var(--hb-on-bg-secondary)]" aria-live="off">
                  {cooldownCountdown}
                </span>
              ) : (
                <button
                  type="submit"
                  disabled={!inputText.trim() || !canSendMessage}
                  className={`p-1.5 rounded transition-all cursor-pointer ${
                    inputText.trim() && canSendMessage
                      ? 'text-[var(--hb-purple)] hover:text-[var(--hb-on-bg-primary)]'
                      : 'text-[var(--hb-on-bg-disabled)] cursor-not-allowed'
                  }`}
                  title="Send message"
                >
                  <SvgSend className="w-5 h-5 fill-current" />
                </button>
              )}
            </div>
          </form>
      </div>

    </aside>
  )
}
