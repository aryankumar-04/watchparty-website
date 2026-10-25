import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Check,
  Gauge,
  ListVideo,
  Lock,
  LockOpen,
  Maximize,
  Minimize,
  MoreVertical,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SkipForward,
  Subtitles,
  Sun,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { PLAYBACK_SPEED_STEPS, formatPlaybackTime, formatSpeedLabel } from '../../utils/playbackFormat'
import { createLocalTrackSession } from '../../utils/localMediaTracks'

const AUTO_HIDE_CONTROLS_MS = 3000
const DOUBLE_TAP_WINDOW_MS = 300
const VOLUME_MAX_PERCENT = 100
const BRIGHTNESS_MAX_PERCENT = 100
const SWIPE_START_THRESHOLD_PX = 10
const TITLE_SCROLL_SPEED_PX_PER_S = 40
const TITLE_SCROLL_START_DELAY_MS = 500
const TITLE_FADE_PX = 20
const TITLE_MAX_WIDTH_RATIO = 0.4
const SYNC_TIP_VISIBLE_MS = 3000
const EXTRAS_BAR_MIN_WIDTH_PX = 576
const MENU_VIEWPORT_MARGIN_PX = 8
const MENU_ANCHOR_GAP_PX = 8
const MENU_MIN_VISIBLE_PX = 140

// Netflix-style circular skip arrow with the "10" seconds label.
const Skip10Icon = ({ direction }) => (
  <span className="relative flex h-6 w-6 items-center justify-center">
    {direction === 'back' ? <RotateCcw className="h-6 w-6" /> : <RotateCw className="h-6 w-6" />}
    <span className="absolute text-[9px] font-bold leading-none">10</span>
  </span>
)

function isMenuTargetOutside(element, target) {
  return Boolean(element) && !element.contains(target)
}

function ShortcutsDialog({ onClose }) {
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  return createPortal(
    <div
      className="fixed inset-0 z-[1100] flex items-center justify-center bg-[rgba(20,20,20,0.8)] p-4 backdrop-blur-[2px] animate-fadeIn"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="video-shortcuts-title"
        className="relative w-[calc(100vw-32px)] max-w-[440px] rounded-[4px] bg-[#25272f] p-6 font-lato text-white shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 flex h-8 w-8 cursor-pointer items-center justify-center rounded text-white/60 transition-colors hover:bg-white/[0.08] hover:text-white"
          aria-label="Close keyboard shortcuts"
          title="Close"
        >
          <X className="h-5 w-5" />
        </button>
        <h2 id="video-shortcuts-title" className="mb-4 text-[20px] font-bold leading-tight">Keyboard shortcuts</h2>
        <ul className="flex flex-col gap-2.5 text-[14px]">
          <li className="flex items-center justify-between gap-4">
            <span className="text-[hsla(0,0%,100%,0.66)]">Play or pause</span>
            <span className="rounded border border-white/20 px-2 py-0.5 text-xs font-semibold">Space / Backspace</span>
          </li>
          <li className="flex items-center justify-between gap-4">
            <span className="text-[hsla(0,0%,100%,0.66)]">Skip 10 seconds</span>
            <span className="rounded border border-white/20 px-2 py-0.5 text-xs font-semibold">← / →</span>
          </li>
          <li className="flex items-center justify-between gap-4">
            <span className="text-[hsla(0,0%,100%,0.66)]">Slower / faster playback</span>
            <span className="rounded border border-white/20 px-2 py-0.5 text-xs font-semibold">− / +</span>
          </li>
          <li className="flex items-center justify-between gap-4">
            <span className="text-[hsla(0,0%,100%,0.66)]">Fullscreen (only for you)</span>
            <span className="rounded border border-white/20 px-2 py-0.5 text-xs font-semibold">F</span>
          </li>
          <li className="flex items-center justify-between gap-4">
            <span className="text-[hsla(0,0%,100%,0.66)]">Mute (only for you)</span>
            <span className="rounded border border-white/20 px-2 py-0.5 text-xs font-semibold">M</span>
          </li>
        </ul>
      </section>
    </div>,
    document.body,
  )
}

// Renders a player menu in a portal so no parent with hidden overflow (the
// stage, the room panel, the browser viewport) can clip it. The menu opens
// above its trigger button, flips below when there is no room, and shrinks
// with an inner scroll when even that does not fit. In fullscreen the portal
// moves into the fullscreen stage because content outside the top layer is
// not rendered.
function PlayerMenuPortal({ anchorRef, open, onClose, stageRef, className = '', children }) {
  const menuRef = useRef(null)
  const [placement, setPlacement] = useState(null)

  const updatePlacement = useCallback(() => {
    const anchor = anchorRef.current
    const menu = menuRef.current
    if (!anchor || !menu) return
    const rect = anchor.getBoundingClientRect()
    const viewportWidth = window.innerWidth
    const viewportHeight = window.innerHeight
    const width = menu.offsetWidth
    const height = menu.offsetHeight

    let left = rect.right - width
    left = Math.max(MENU_VIEWPORT_MARGIN_PX, Math.min(left, viewportWidth - width - MENU_VIEWPORT_MARGIN_PX))

    const spaceAbove = rect.top - MENU_ANCHOR_GAP_PX - MENU_VIEWPORT_MARGIN_PX
    const spaceBelow = viewportHeight - rect.bottom - MENU_ANCHOR_GAP_PX - MENU_VIEWPORT_MARGIN_PX
    let top
    let maxHeight
    if (spaceAbove >= Math.min(height, MENU_MIN_VISIBLE_PX) || spaceAbove >= spaceBelow) {
      top = Math.max(MENU_VIEWPORT_MARGIN_PX, rect.top - MENU_ANCHOR_GAP_PX - height)
      maxHeight = Math.max(0, spaceAbove)
    } else {
      top = rect.bottom + MENU_ANCHOR_GAP_PX
      maxHeight = Math.max(0, spaceBelow)
    }
    maxHeight = Math.max(0, Math.min(maxHeight, viewportHeight - MENU_VIEWPORT_MARGIN_PX * 2))
    setPlacement((current) => {
      if (current && current.left === left && current.top === top && current.maxHeight === maxHeight) return current
      return { left, top, maxHeight }
    })
  }, [anchorRef])

  useLayoutEffect(() => {
    if (!open) {
      setPlacement(null)
      return undefined
    }
    updatePlacement()
    const raf = requestAnimationFrame(updatePlacement)
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updatePlacement) : null
    if (observer && menuRef.current) observer.observe(menuRef.current)
    const handleReflow = () => updatePlacement()
    window.addEventListener('resize', handleReflow)
    window.addEventListener('orientationchange', handleReflow)
    document.addEventListener('scroll', handleReflow, true)
    document.addEventListener('fullscreenchange', handleReflow)
    return () => {
      cancelAnimationFrame(raf)
      observer?.disconnect()
      window.removeEventListener('resize', handleReflow)
      window.removeEventListener('orientationchange', handleReflow)
      document.removeEventListener('scroll', handleReflow, true)
      document.removeEventListener('fullscreenchange', handleReflow)
    }
  }, [open, updatePlacement])

  useEffect(() => {
    if (!open) return undefined
    const handlePointerDown = (event) => {
      const menu = menuRef.current
      const anchor = anchorRef.current
      if (menu?.contains(event.target) || anchor?.contains(event.target)) return
      onClose()
    }
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [open, onClose, anchorRef])

  if (!open || typeof document === 'undefined' || !document.body) return null
  const portalTarget = stageRef?.current && document.fullscreenElement === stageRef.current
    ? stageRef.current
    : document.body
  return createPortal(
    <div
      ref={menuRef}
      onClick={(event) => event.stopPropagation()}
      className={`fixed z-[1150] flex flex-col overflow-hidden rounded-[8px] border border-white/10 bg-[#1a1b20] shadow-2xl animate-fadeIn select-none ${className}`}
      style={{
        left: placement?.left ?? -9999,
        top: placement?.top ?? -9999,
        maxHeight: placement?.maxHeight,
        visibility: placement ? 'visible' : 'hidden',
      }}
    >
      {children}
    </div>,
    portalTarget,
  )
}

// Small status tooltip rendered through the same portal scheme as the menus
// (body, or the fullscreen stage) so no overflow setting can clip it. Opens
// below the anchor, flips above when the bottom edge is too close, and is
// shifted/clamped so it always keeps a margin from every screen edge.
function FloatingTooltip({ anchorRef, visible, stageRef, children }) {
  const tipRef = useRef(null)
  const [placement, setPlacement] = useState(null)

  const updatePlacement = useCallback(() => {
    const anchor = anchorRef.current
    const tip = tipRef.current
    if (!anchor || !tip) return
    const rect = anchor.getBoundingClientRect()
    const viewportWidth = window.innerWidth
    const viewportHeight = window.innerHeight
    const width = tip.offsetWidth
    const height = tip.offsetHeight

    let top = rect.bottom + MENU_ANCHOR_GAP_PX
    if (top + height > viewportHeight - MENU_VIEWPORT_MARGIN_PX) {
      top = rect.top - MENU_ANCHOR_GAP_PX - height
    }
    top = Math.max(MENU_VIEWPORT_MARGIN_PX, Math.min(top, viewportHeight - height - MENU_VIEWPORT_MARGIN_PX))
    let left = rect.left + rect.width / 2 - width / 2
    left = Math.max(MENU_VIEWPORT_MARGIN_PX, Math.min(left, viewportWidth - width - MENU_VIEWPORT_MARGIN_PX))
    setPlacement((current) => {
      if (current && current.left === left && current.top === top) return current
      return { left, top }
    })
  }, [anchorRef])

  useLayoutEffect(() => {
    if (!visible) {
      setPlacement(null)
      return undefined
    }
    updatePlacement()
    const raf = requestAnimationFrame(updatePlacement)
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updatePlacement) : null
    if (observer && tipRef.current) observer.observe(tipRef.current)
    const handleReflow = () => updatePlacement()
    window.addEventListener('resize', handleReflow)
    window.addEventListener('orientationchange', handleReflow)
    document.addEventListener('scroll', handleReflow, true)
    document.addEventListener('fullscreenchange', handleReflow)
    return () => {
      cancelAnimationFrame(raf)
      observer?.disconnect()
      window.removeEventListener('resize', handleReflow)
      window.removeEventListener('orientationchange', handleReflow)
      document.removeEventListener('scroll', handleReflow, true)
      document.removeEventListener('fullscreenchange', handleReflow)
    }
  }, [visible, updatePlacement])

  if (!visible || typeof document === 'undefined' || !document.body) return null
  const portalTarget = stageRef?.current && document.fullscreenElement === stageRef.current
    ? stageRef.current
    : document.body
  return createPortal(
    <div
      ref={tipRef}
      role="tooltip"
      className="pointer-events-none fixed z-[1160] rounded-md border border-white/10 bg-hb-notification px-2 py-1 font-lato text-xs font-medium text-white shadow-lg animate-fadeIn"
      style={{
        left: placement?.left ?? -9999,
        top: placement?.top ?? -9999,
        maxWidth: `calc(100vw - ${MENU_VIEWPORT_MARGIN_PX * 2}px)`,
        visibility: placement ? 'visible' : 'hidden',
      }}
    >
      {children}
    </div>,
    portalTarget,
  )
}

export default function LocalVideoPlayer({ media, playback, isMobile = false, isDesktopWidth = false }) {
  const {
    registerVideo,
    registerStage,
    setScrubbing,
    notifyVideoTime,
    roomFile,
    roomSpeed,
    myMatchStatus,
    videoStatus,
    overlay,
    tapToJoin,
    joinPlayback,
    togglePlay,
    seekTo,
    skipBy,
    setSpeed,
    toggleMute,
    toggleFullscreen,
    showPlaybackToast,
  } = playback

  const stageRef = useRef(null)
  const videoElRef = useRef(null)
  const seekBarRef = useRef(null)
  const scrubbingRef = useRef(false)
  const lastTapRef = useRef({ time: 0, side: null })
  const singleTapTimerRef = useRef(null)
  const speedButtonRef = useRef(null)
  const audioSubsButtonRef = useRef(null)
  const dotsMenuRef = useRef(null)
  const dotsTriggerRef = useRef(null)
  const titleBoxRef = useRef(null)
  const titleInnerRef = useRef(null)
  const dotWrapRef = useRef(null)
  const swipeRef = useRef(null)
  const brightnessRef = useRef(BRIGHTNESS_MAX_PERCENT)
  const syncTipTimerRef = useRef(null)
  const titleScrollTimerRef = useRef(null)
  const titleReturnTimerRef = useRef(null)
  const tracksSessionRef = useRef(null)

  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(null)
  const [isMuted, setIsMuted] = useState(false)
  const [volumePercent, setVolumePercent] = useState(VOLUME_MAX_PERCENT)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [showControls, setShowControls] = useState(true)
  const [hideNonce, setHideNonce] = useState(0)
  const [isScrubbing, setIsScrubbing] = useState(false)
  const [isSpeedMenuOpen, setIsSpeedMenuOpen] = useState(false)
  const [isAudioSubsMenuOpen, setIsAudioSubsMenuOpen] = useState(false)
  const [isDotsMenuOpen, setIsDotsMenuOpen] = useState(false)
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false)
  const [isLandscapeTouch, setIsLandscapeTouch] = useState(false)
  const [isLocked, setIsLocked] = useState(false)
  const [brightness, setBrightnessState] = useState(BRIGHTNESS_MAX_PERCENT)
  const [swipeIndicator, setSwipeIndicator] = useState(null)
  const [tracksState, setTracksState] = useState(null)
  const [syncTipVisible, setSyncTipVisible] = useState(false)
  const [stageWidth, setStageWidth] = useState(null)
  const [titleOverflows, setTitleOverflows] = useState(false)
  const [titleTipVisible, setTitleTipVisible] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(false)
  const [isHoverDevice, setIsHoverDevice] = useState(false)
  const [speedMenuFromDots, setSpeedMenuFromDots] = useState(false)
  const [audioSubsMenuFromDots, setAudioSubsMenuFromDots] = useState(false)

  const isMatched = myMatchStatus === 'matched'
  const mismatchTitle = 'Your file doesn\u2019t match'
  const displayDuration = duration ?? media.duration ?? null
  const titleText = roomFile?.name || null
  const isMenuOpen = isSpeedMenuOpen || isAudioSubsMenuOpen || isDotsMenuOpen
  // The Audio & Subtitles and Playback speed buttons live in the bar only when
  // the measured player width leaves them room; otherwise the three-dots menu
  // hosts them. The stage ResizeObserver re-runs this on resize, rotation and
  // fullscreen changes.
  const extrasInBar = stageWidth == null || stageWidth >= EXTRAS_BAR_MIN_WIDTH_PX
  const controlsVisible = (showControls || !isPlaying) && !isLocked

  const setBrightness = useCallback((value) => {
    const next = Math.max(0, Math.min(BRIGHTNESS_MAX_PERCENT, value))
    brightnessRef.current = next
    setBrightnessState(next)
  }, [])

  const bumpControls = useCallback(() => {
    setShowControls(true)
    setHideNonce((nonce) => nonce + 1)
  }, [])

  const setStageElement = useCallback((element) => {
    stageRef.current = element
    registerStage(element)
  }, [registerStage])

  const setVideoElement = useCallback((element) => {
    videoElRef.current = element
    registerVideo(element)
    if (!element) return
    setIsPlaying(!element.paused)
    setIsMuted(element.muted)
    setCurrentTime(element.currentTime)
    setDuration(Number.isFinite(element.duration) ? element.duration : null)
  }, [registerVideo])

  // New local file: reset the player UI.
  useEffect(() => {
    setIsPlaying(false)
    setCurrentTime(0)
    setDuration(null)
    setShowControls(true)
  }, [media.url])

  // Mobile landscape layout: orientation + pointer type, never device sniffing.
  useEffect(() => {
    if (!isMobile) {
      setIsLandscapeTouch(false)
      return undefined
    }
    const update = () => {
      const landscape = window.matchMedia('(orientation: landscape)').matches
      const coarse = window.matchMedia('(pointer: coarse)').matches
      setIsLandscapeTouch(landscape && coarse)
    }
    update()
    const queries = [
      window.matchMedia('(orientation: landscape)'),
      window.matchMedia('(pointer: coarse)'),
    ]
    queries.forEach((query) => query.addEventListener?.('change', update))
    return () => queries.forEach((query) => query.removeEventListener?.('change', update))
  }, [isMobile])

  // The lock and its gestures only exist in the landscape layout.
  useEffect(() => {
    if (!isLandscapeTouch) {
      setIsLocked(false)
      setIsSpeedMenuOpen(false)
      setIsAudioSubsMenuOpen(false)
      setIsDotsMenuOpen(false)
      setBrightness(BRIGHTNESS_MAX_PERCENT)
      setSwipeIndicator(null)
    }
  }, [isLandscapeTouch, setBrightness])

  // Menu anchors are per layout branch; a flag left over from another layout
  // (rotation, resize across the mobile breakpoint) would point at a button
  // that is not rendered there.
  useEffect(() => {
    setSpeedMenuFromDots(false)
    setAudioSubsMenuFromDots(false)
  }, [isLandscapeTouch, isMobile])

  // Measured player width: drives the 40% title box cap and whether the
  // Audio & Subtitles / Playback speed buttons fit in the controls bar.
  useEffect(() => {
    const stage = stageRef.current
    if (!stage || typeof ResizeObserver === 'undefined') return undefined
    const update = () => setStageWidth(stage.clientWidth)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(stage)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReducedMotion(query.matches)
    update()
    query.addEventListener?.('change', update)
    return () => query.removeEventListener?.('change', update)
  }, [])

  useEffect(() => {
    const query = window.matchMedia('(hover: hover) and (pointer: fine)')
    const update = () => setIsHoverDevice(query.matches)
    update()
    query.addEventListener?.('change', update)
    return () => query.removeEventListener?.('change', update)
  }, [])

  // "Fits or not" is decided by measuring the real text width against the box
  // width; the observers re-check whenever the title or the box changes size.
  // The overlay unmounts while the controls are hidden, so remeasure on show.
  useLayoutEffect(() => {
    const box = titleBoxRef.current
    const inner = titleInnerRef.current
    if (!box || !inner || !titleText) {
      setTitleOverflows(false)
      return undefined
    }
    const measure = () => {
      setTitleOverflows(inner.scrollWidth - box.clientWidth > 1)
    }
    measure()
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    observer?.observe(box)
    observer?.observe(inner)
    return () => observer?.disconnect()
  }, [titleText, controlsVisible])

  // The title box and the sync dot unmount with the controls; close their
  // tooltips and stop any pending scroll so nothing floats without an anchor.
  useEffect(() => {
    if (controlsVisible) return
    if (syncTipTimerRef.current) {
      clearTimeout(syncTipTimerRef.current)
      syncTipTimerRef.current = null
    }
    setSyncTipVisible(false)
    setTitleTipVisible(false)
    clearTitleScrollTimers()
  }, [controlsVisible])

  // A replaced room file unmounts the dot without a mouseleave; close the tip.
  useEffect(() => {
    if (syncTipTimerRef.current) {
      clearTimeout(syncTipTimerRef.current)
      syncTipTimerRef.current = null
    }
    setSyncTipVisible(false)
  }, [roomFile])

  useEffect(() => {
    const element = videoElRef.current
    if (!element) return undefined
    const handleTimeUpdate = () => {
      setCurrentTime(element.currentTime)
      notifyVideoTime()
    }
    const handleLoadedMetadata = () => setDuration(Number.isFinite(element.duration) ? element.duration : null)
    const handlePlay = () => setIsPlaying(true)
    const handlePause = () => setIsPlaying(false)
    const handleVolumeChange = () => {
      setIsMuted(element.muted)
      setVolumePercent(element.muted ? 0 : Math.round(element.volume * VOLUME_MAX_PERCENT))
    }
    element.addEventListener('timeupdate', handleTimeUpdate)
    element.addEventListener('loadedmetadata', handleLoadedMetadata)
    element.addEventListener('durationchange', handleLoadedMetadata)
    element.addEventListener('play', handlePlay)
    element.addEventListener('pause', handlePause)
    element.addEventListener('volumechange', handleVolumeChange)
    return () => {
      element.removeEventListener('timeupdate', handleTimeUpdate)
      element.removeEventListener('loadedmetadata', handleLoadedMetadata)
      element.removeEventListener('durationchange', handleLoadedMetadata)
      element.removeEventListener('play', handlePlay)
      element.removeEventListener('pause', handlePause)
      element.removeEventListener('volumechange', handleVolumeChange)
    }
  }, [media.url, notifyVideoTime])

  useEffect(() => {
    const handleFullscreenChange = () => setIsFullscreen(document.fullscreenElement === stageRef.current)
    document.addEventListener('fullscreenchange', handleFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange)
  }, [])

  // Auto-hide the controls while playing; keep them when paused or a menu is open.
  useEffect(() => {
    if (!showControls || !isPlaying || isScrubbing || isMenuOpen) return undefined
    const timer = setTimeout(() => setShowControls(false), AUTO_HIDE_CONTROLS_MS)
    return () => clearTimeout(timer)
  }, [showControls, isPlaying, isScrubbing, isMenuOpen, hideNonce])

  useEffect(() => {
    if (!isPlaying) setShowControls(true)
  }, [isPlaying])

  useEffect(() => {
    if (!isDotsMenuOpen) return undefined
    const closeIfOutside = (event) => {
      if (isMenuTargetOutside(dotsMenuRef.current, event.target)) setIsDotsMenuOpen(false)
    }
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setIsDotsMenuOpen(false)
    }
    document.addEventListener('pointerdown', closeIfOutside)
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeIfOutside)
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [isDotsMenuOpen])

  // Personal audio/subtitle tracks of the picked file. Reading starts in the
  // background as soon as the file exists; choices live only in this browser.
  useEffect(() => {
    const file = media.file
    if (!file || !media.url) {
      setTracksState(null)
      return undefined
    }
    const session = createLocalTrackSession({
      file,
      video: videoElRef.current,
      sourceUrl: media.url,
      onChange: setTracksState,
      onError: (error) => showPlaybackToast('error', 'Audio & Subtitles', error?.message || 'The tracks of this video could not be read.'),
    })
    tracksSessionRef.current = session
    return () => {
      session.dispose()
      if (tracksSessionRef.current === session) tracksSessionRef.current = null
    }
  }, [media.file, media.url, showPlaybackToast])

  useEffect(() => () => {
    if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current)
    if (syncTipTimerRef.current) clearTimeout(syncTipTimerRef.current)
    if (titleScrollTimerRef.current) clearTimeout(titleScrollTimerRef.current)
    if (titleReturnTimerRef.current) clearTimeout(titleReturnTimerRef.current)
  }, [])

  const applyVolume = useCallback((percent) => {
    const video = videoElRef.current
    if (!video) return
    video.volume = percent / VOLUME_MAX_PERCENT
    if (percent > 0 && video.muted) video.muted = false
  }, [])

  const handleStagePointerMove = () => bumpControls()

  // Landscape gestures: vertical swipe on the left half dims/brightens the video,
  // on the right half it changes the personal volume. Taps and double-taps keep working.
  const handleLayerPointerDown = (event) => {
    const startVisible = showControls
    bumpControls()
    swipeRef.current = {
      pointerId: event.pointerId,
      active: false,
      side: null,
      startVisible,
      startX: event.clientX,
      startY: event.clientY,
      startPercent: 0,
    }
    if (isLandscapeTouch && !isLocked) event.currentTarget.setPointerCapture?.(event.pointerId)
  }

  const handleLayerPointerMove = (event) => {
    const swipe = swipeRef.current
    if (!swipe || swipe.pointerId !== event.pointerId) return
    if (!isLandscapeTouch || isLocked) return
    if (!swipe.active) {
      const dy = event.clientY - swipe.startY
      const dx = event.clientX - swipe.startX
      if (Math.abs(dy) <= SWIPE_START_THRESHOLD_PX || Math.abs(dy) <= Math.abs(dx)) return
      const stage = stageRef.current
      if (!stage) return
      const rect = stage.getBoundingClientRect()
      swipe.active = true
      swipe.side = (event.clientX - rect.left) < rect.width / 2 ? 'brightness' : 'volume'
      swipe.startPercent = swipe.side === 'brightness'
        ? brightnessRef.current
        : Math.round((videoElRef.current?.volume ?? 1) * VOLUME_MAX_PERCENT)
      setSwipeIndicator({ side: swipe.side, percent: swipe.startPercent })
      return
    }
    const stage = stageRef.current
    if (!stage) return
    const rect = stage.getBoundingClientRect()
    const deltaPercent = -((event.clientY - swipe.startY) / rect.height) * 100
    const percent = Math.max(0, Math.min(100, swipe.startPercent + deltaPercent))
    swipe.percent = percent
    setSwipeIndicator({ side: swipe.side, percent })
    if (swipe.side === 'volume') applyVolume(percent)
    else setBrightness(percent)
  }

  const handleStageTap = (event, startVisible = true) => {
    if (isLocked) return
    const stage = stageRef.current
    if (!stage) return
    const rect = stage.getBoundingClientRect()
    const side = (event.clientX - rect.left) > rect.width / 2 ? 'right' : 'left'
    const now = Date.now()
    if (now - lastTapRef.current.time < DOUBLE_TAP_WINDOW_MS && lastTapRef.current.side === side) {
      if (singleTapTimerRef.current) {
        clearTimeout(singleTapTimerRef.current)
        singleTapTimerRef.current = null
      }
      lastTapRef.current = { time: 0, side: null }
      skipBy(side === 'right' ? 10 : -10)
      return
    }
    lastTapRef.current = { time: now, side }
    if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current)
    singleTapTimerRef.current = setTimeout(() => {
      singleTapTimerRef.current = null
      // The pointerdown bump already revealed the controls; a tap on video
      // that was visible before hides them again, otherwise the 3 s timer
      // just restarts around the revealed controls.
      if (startVisible) setShowControls(false)
      else bumpControls()
    }, DOUBLE_TAP_WINDOW_MS)
  }

  const handleLayerPointerUp = (event) => {
    const swipe = swipeRef.current
    swipeRef.current = null
    if (swipe && swipe.pointerId === event.pointerId && swipe.active) {
      setSwipeIndicator(null)
      return
    }
    handleStageTap(event, swipe ? swipe.startVisible : showControls)
  }

  const handleLayerPointerCancel = () => {
    swipeRef.current = null
    setSwipeIndicator(null)
  }

  const positionFromPointer = (event) => {
    const bar = seekBarRef.current
    if (!bar) return 0
    const rect = bar.getBoundingClientRect()
    const ratio = rect.width > 0 ? Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) : 0
    return ratio * (displayDuration || 0)
  }

  const commitScrub = (event, sendEvent) => {
    const bar = seekBarRef.current
    if (bar && bar.hasPointerCapture?.(event.pointerId)) bar.releasePointerCapture(event.pointerId)
    scrubbingRef.current = false
    setIsScrubbing(false)
    setScrubbing(false)
    if (!sendEvent) return
    const position = positionFromPointer(event)
    setCurrentTime(position)
    seekTo(position)
  }

  const handleSeekPointerDown = (event) => {
    if (!isMatched || !displayDuration || isLocked) return
    event.preventDefault()
    event.stopPropagation()
    seekBarRef.current?.setPointerCapture?.(event.pointerId)
    scrubbingRef.current = true
    setIsScrubbing(true)
    setScrubbing(true)
    setCurrentTime(positionFromPointer(event))
    const video = videoElRef.current
    if (video) video.currentTime = positionFromPointer(event)
  }

  const handleSeekPointerMove = (event) => {
    if (!scrubbingRef.current) return
    event.stopPropagation()
    const position = positionFromPointer(event)
    setCurrentTime(position)
    const video = videoElRef.current
    if (video) video.currentTime = position
  }

  const handleSeekPointerUp = (event) => {
    if (!scrubbingRef.current) return
    event.stopPropagation()
    commitScrub(event, true)
  }

  const handleSeekPointerCancel = (event) => {
    if (!scrubbingRef.current) return
    commitScrub(event, false)
  }

  const handlePlayPauseClick = () => {
    bumpControls()
    if (!isMatched) return
    togglePlay()
  }

  const handleSkipClick = (seconds) => {
    bumpControls()
    if (!isMatched) return
    skipBy(seconds)
  }

  const handleMuteClick = () => {
    bumpControls()
    toggleMute()
  }

  const handleVolumeChange = (event) => {
    const next = Number(event.target.value)
    setVolumePercent(next)
    applyVolume(next)
  }

  const handleFullscreenClick = () => {
    bumpControls()
    toggleFullscreen()
  }

  const handleSpeedSelect = (speed) => {
    setIsSpeedMenuOpen(false)
    if (!isMatched) return
    setSpeed(speed)
  }

  // Personal audio/subtitle choices; the session applies them to the video.
  const handleAudioSubsButtonClick = () => {
    bumpControls()
    setAudioSubsMenuFromDots(false)
    setIsAudioSubsMenuOpen((current) => !current)
    setIsSpeedMenuOpen(false)
    setIsDotsMenuOpen(false)
  }

  const handleAudioTrackSelect = (track) => {
    if (!track.playable) return
    tracksSessionRef.current?.selectAudio(track.id)
  }

  const handleSubtitleTrackSelect = (id) => {
    tracksSessionRef.current?.selectSubtitle(id)
  }

  // Title overflow: when the name does not fit its box it gets a soft fade at
  // the right edge and can be read through a right-to-left scroll — on hover
  // for mouse users, one full pass per tap on touch devices. With "reduce
  // motion" there is no scrolling; tap or focus reveals the full title in a
  // tooltip instead.
  const clearTitleScrollTimers = () => {
    if (titleScrollTimerRef.current) {
      clearTimeout(titleScrollTimerRef.current)
      titleScrollTimerRef.current = null
    }
    if (titleReturnTimerRef.current) {
      clearTimeout(titleReturnTimerRef.current)
      titleReturnTimerRef.current = null
    }
  }

  const scrollTitleTo = (offset, durationSeconds) => {
    const inner = titleInnerRef.current
    if (!inner) return
    inner.style.transition = `transform ${durationSeconds}s linear`
    inner.style.transform = `translateX(-${offset}px)`
  }

  const startTitleScroll = () => {
    const box = titleBoxRef.current
    const inner = titleInnerRef.current
    if (!box || !inner) return
    const overflow = inner.scrollWidth - box.clientWidth
    if (overflow <= 0) return
    if (reducedMotion) {
      setTitleTipVisible(true)
      return
    }
    clearTitleScrollTimers()
    titleScrollTimerRef.current = setTimeout(() => {
      titleScrollTimerRef.current = null
      const nextBox = titleBoxRef.current
      const nextInner = titleInnerRef.current
      if (!nextBox || !nextInner) return
      const nextOverflow = nextInner.scrollWidth - nextBox.clientWidth
      if (nextOverflow <= 0) return
      // Slide past the fade so the end of the title is readable too.
      const distance = nextOverflow + TITLE_FADE_PX
      scrollTitleTo(distance, distance / TITLE_SCROLL_SPEED_PX_PER_S)
    }, TITLE_SCROLL_START_DELAY_MS)
  }

  const stopTitleScroll = () => {
    clearTitleScrollTimers()
    const inner = titleInnerRef.current
    if (!inner) return
    inner.style.transition = 'transform 0.3s ease-out'
    inner.style.transform = 'translateX(0)'
  }

  // Touch: one full pass per tap — scroll to the end, return to the start, stop.
  const runTitlePass = () => {
    const box = titleBoxRef.current
    const inner = titleInnerRef.current
    if (!box || !inner) return
    const overflow = inner.scrollWidth - box.clientWidth
    if (overflow <= 0) return
    if (reducedMotion) {
      setTitleTipVisible((current) => !current)
      return
    }
    clearTitleScrollTimers()
    inner.style.transition = 'none'
    inner.style.transform = 'translateX(0)'
    titleScrollTimerRef.current = setTimeout(() => {
      titleScrollTimerRef.current = null
      const nextBox = titleBoxRef.current
      const nextInner = titleInnerRef.current
      if (!nextBox || !nextInner) return
      const nextOverflow = nextInner.scrollWidth - nextBox.clientWidth
      if (nextOverflow <= 0) return
      const distance = nextOverflow + TITLE_FADE_PX
      const duration = distance / TITLE_SCROLL_SPEED_PX_PER_S
      scrollTitleTo(distance, duration)
      titleReturnTimerRef.current = setTimeout(() => {
        titleReturnTimerRef.current = null
        stopTitleScroll()
      }, duration * 1000)
    }, TITLE_SCROLL_START_DELAY_MS)
  }

  const handleTitleEnter = () => {
    if (reducedMotion) {
      if (titleOverflows) setTitleTipVisible(true)
      return
    }
    if (isHoverDevice) startTitleScroll()
  }

  const handleTitleLeave = () => {
    if (reducedMotion) {
      setTitleTipVisible(false)
      return
    }
    if (isHoverDevice) stopTitleScroll()
  }

  const handleTitleClick = () => {
    if (reducedMotion) return
    if (!isHoverDevice) runTitlePass()
  }

  const showSyncTip = () => {
    setSyncTipVisible(true)
    if (syncTipTimerRef.current) clearTimeout(syncTipTimerRef.current)
    syncTipTimerRef.current = setTimeout(() => {
      syncTipTimerRef.current = null
      setSyncTipVisible(false)
    }, SYNC_TIP_VISIBLE_MS)
  }

  const hideSyncTip = () => {
    if (syncTipTimerRef.current) {
      clearTimeout(syncTipTimerRef.current)
      syncTipTimerRef.current = null
    }
    setSyncTipVisible(false)
  }

  const progressPercent = displayDuration > 0
    ? Math.max(0, Math.min(100, (currentTime / displayDuration) * 100))
    : 0

  const seekBar = (
    <div
      ref={seekBarRef}
      role="slider"
      aria-label="Seek"
      aria-valuemin={0}
      aria-valuemax={Math.round(displayDuration || 0)}
      aria-valuenow={Math.round(currentTime)}
      aria-disabled={!isMatched}
      title={isMatched ? undefined : mismatchTitle}
      onPointerDown={handleSeekPointerDown}
      onPointerMove={handleSeekPointerMove}
      onPointerUp={handleSeekPointerUp}
      onPointerCancel={handleSeekPointerCancel}
      className={`relative flex h-8 min-w-0 flex-1 touch-none items-center px-1.5 ${
        isMatched && displayDuration ? 'cursor-pointer' : 'cursor-default'
      }`}
    >
      <div className="relative h-1 w-full rounded-full bg-white/20">
        <div className="absolute inset-y-0 left-0 rounded-full bg-[#a888ff]" style={{ width: `${progressPercent}%` }} />
        {isMatched && displayDuration ? (
          <div
            className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#a888ff] shadow"
            style={{ left: `${progressPercent}%` }}
          />
        ) : null}
      </div>
    </div>
  )

  const timeLabel = 'whitespace-nowrap font-lato text-xs font-medium tabular-nums text-white/80'
  const menuClass = 'absolute bottom-full mb-2 min-w-[180px] rounded-[8px] border border-white/10 bg-[#1a1b20] py-1 shadow-2xl animate-fadeIn select-none'
  const inactiveButton = 'flex cursor-default items-center gap-2 rounded px-2 py-1.5 font-lato text-xs font-semibold text-white/35 sm:px-2.5'
  const barButton = 'flex h-10 w-10 items-center justify-center rounded transition-colors hover:bg-white/[0.08] hover:text-white cursor-pointer'
  const trackRowBase = 'flex min-h-[40px] w-full cursor-pointer items-center justify-between gap-2 border-none bg-transparent px-3 py-2 text-left font-lato text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-[-1px] focus-visible:outline-[#a888ff]'
  const trackHeadingClass = 'px-2 pb-1 pt-1.5 font-plein text-[10px] font-semibold uppercase tracking-wider text-white/45'
  const trackNoteClass = 'mt-0.5 block text-[11px] font-normal leading-tight text-white/45'

  // The speed and Audio & Subtitles menus anchor to the bar button that opened
  // them, or to the three-dots button when they were opened from its menu.
  const speedAnchorRef = speedMenuFromDots ? dotsTriggerRef : speedButtonRef
  const audioSubsAnchorRef = audioSubsMenuFromDots ? dotsTriggerRef : audioSubsButtonRef

  const speedMenuPortal = (
    <PlayerMenuPortal
      anchorRef={speedAnchorRef}
      open={isSpeedMenuOpen}
      onClose={() => setIsSpeedMenuOpen(false)}
      stageRef={stageRef}
      className="min-w-[180px]"
    >
      <div className="min-h-0 flex-1 overflow-y-auto py-1">
        {PLAYBACK_SPEED_STEPS.map((speed) => (
          <button
            key={speed}
            type="button"
            onClick={() => handleSpeedSelect(speed)}
            className={`flex w-full cursor-pointer items-center justify-between border-none bg-transparent px-3.5 py-2 text-left font-lato text-sm font-medium transition-colors hover:bg-white/[0.08] ${
              speed === roomSpeed ? 'text-[#a888ff]' : 'text-white/80'
            }`}
          >
            <span>{formatSpeedLabel(speed)}</span>
            {speed === roomSpeed && <Check className="h-4 w-4" />}
          </button>
        ))}
      </div>
    </PlayerMenuPortal>
  )

  const audioSubsMenuPortal = (
    <PlayerMenuPortal
      anchorRef={audioSubsAnchorRef}
      open={isAudioSubsMenuOpen}
      onClose={() => setIsAudioSubsMenuOpen(false)}
      stageRef={stageRef}
      className="w-[min(92vw,540px)]"
    >
      <div className="flex min-h-0 flex-1 items-stretch">
        <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
          <p className={trackHeadingClass}>Audio</p>
          {!tracksState?.audioKnown ? (
            <p className="px-3 py-2 font-lato text-sm text-white/55 animate-pulse">Reading tracks…</p>
          ) : tracksState.audio.length === 0 ? (
            <p className="px-3 py-2 font-lato text-sm text-white/55">Not available</p>
          ) : (
            tracksState.audio.map((track) => {
              const selected = track.id === tracksState.selectedAudioId
              if (!track.playable) {
                return (
                  <div key={track.id} className="min-h-[40px] w-full cursor-default px-3 py-2 font-lato text-sm font-medium text-white/35">
                    <span className="block truncate">{track.label}</span>
                    <span className={trackNoteClass}>{track.note || 'This audio codec is not supported by your browser.'}</span>
                  </div>
                )
              }
              return (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => handleAudioTrackSelect(track)}
                  className={`${trackRowBase} ${selected ? 'text-[#a888ff]' : 'text-white/80 hover:bg-white/[0.08]'}`}
                >
                  <span className="truncate">{track.label}{track.isDefault ? ' [Original]' : ''}</span>
                  {selected && <Check className="h-4 w-4 shrink-0" />}
                </button>
              )
            })
          )}
        </div>
        <div aria-hidden="true" className="my-2 w-[1px] shrink-0 bg-white/10" />
        <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
          <p className={trackHeadingClass}>Subtitles</p>
          {!tracksState?.subtitlesKnown ? (
            <p className="px-3 py-2 font-lato text-sm text-white/55 animate-pulse">Reading tracks…</p>
          ) : tracksState.subtitles.length === 0 ? (
            <p className="px-3 py-2 font-lato text-sm text-white/55">Not available</p>
          ) : (
            <>
              <button
                type="button"
                onClick={() => handleSubtitleTrackSelect(null)}
                className={`${trackRowBase} ${tracksState.selectedSubtitleId == null ? 'text-[#a888ff]' : 'text-white/80 hover:bg-white/[0.08]'}`}
              >
                <span>Off</span>
                {tracksState.selectedSubtitleId == null && <Check className="h-4 w-4 shrink-0" />}
              </button>
              {tracksState.subtitles.map((track, index) => {
                const selected = track.id === tracksState.selectedSubtitleId
                const rowLabel = track.label || `Subtitle track ${index + 1}`
                if (!track.playable) {
                  return (
                    <div key={track.id} className="min-h-[40px] w-full cursor-default px-3 py-2 font-lato text-sm font-medium text-white/35">
                      <span className="block truncate">{rowLabel}{track.isDefault ? ' [Default]' : ''}</span>
                      <span className={trackNoteClass}>{track.note || 'This subtitle format is not supported.'}</span>
                    </div>
                  )
                }
                return (
                  <button
                    key={track.id}
                    type="button"
                    onClick={() => handleSubtitleTrackSelect(track.id)}
                    className={`${trackRowBase} ${selected ? 'text-[#a888ff]' : 'text-white/80 hover:bg-white/[0.08]'}`}
                  >
                    <span className="truncate">{rowLabel}{track.isDefault ? ' [Default]' : ''}</span>
                    {selected && <Check className="h-4 w-4 shrink-0" />}
                  </button>
                )
              })}
            </>
          )}
        </div>
      </div>
    </PlayerMenuPortal>
  )

  const dotsItemClass = 'flex w-full cursor-pointer items-center gap-2.5 border-none bg-transparent px-3.5 py-2 text-left font-lato text-sm font-medium text-white/80 transition-colors hover:bg-white/[0.08]'

  // Menus opened from the three-dots menu anchor to its button so the popup
  // always appears next to where the user tapped.
  const openAudioSubsFromDots = () => {
    bumpControls()
    setAudioSubsMenuFromDots(true)
    setIsDotsMenuOpen(false)
    setIsSpeedMenuOpen(false)
    setIsAudioSubsMenuOpen(true)
  }

  const openSpeedFromDots = () => {
    bumpControls()
    setSpeedMenuFromDots(true)
    setIsDotsMenuOpen(false)
    setIsAudioSubsMenuOpen(false)
    setIsSpeedMenuOpen(true)
  }

  const dotsMenu = (
    <div className="relative" ref={dotsMenuRef}>
      <button
        ref={dotsTriggerRef}
        type="button"
        onClick={() => {
          bumpControls()
          setIsDotsMenuOpen((current) => !current)
          setIsSpeedMenuOpen(false)
          setIsAudioSubsMenuOpen(false)
        }}
        title="More options"
        aria-label="More options"
        aria-expanded={isDotsMenuOpen}
        className={barButton}
      >
        <MoreVertical className="h-6 w-6" />
      </button>
      {isDotsMenuOpen && (
        <div
          onClick={(event) => event.stopPropagation()}
          className={`${menuClass} right-0`}
        >
          {!extrasInBar && (
            <button
              type="button"
              onClick={openAudioSubsFromDots}
              className={dotsItemClass}
            >
              <Subtitles className="h-4 w-4 shrink-0" />
              <span>Audio & Subtitles</span>
            </button>
          )}
          {!extrasInBar && (
            <button
              type="button"
              onClick={() => {
                if (isMatched) openSpeedFromDots()
              }}
              aria-disabled={!isMatched}
              className={`${dotsItemClass} ${isMatched ? '' : 'cursor-default text-white/35'}`}
            >
              <Gauge className="h-4 w-4 shrink-0" />
              <span>Playback speed</span>
            </button>
          )}
          {isDesktopWidth && (
            <button
              type="button"
              onClick={() => {
                setIsDotsMenuOpen(false)
                setIsShortcutsOpen(true)
              }}
              className={dotsItemClass}
            >
              <span>Keyboard shortcuts</span>
            </button>
          )}
        </div>
      )}
    </div>
  )

  // Top-left title area, visible together with the controls: a thin purple
  // accent bar, the file name in an invisible box (max 40% of the player
  // width, with a right-edge fade and a read-through scroll when it overflows)
  // and the personal sync dot with its portal tooltip.
  const titleOffsetLeft = isDesktopWidth ? 24 : isMobile ? 14 : 20
  const titleOffsetTop = isDesktopWidth ? 20 : isMobile ? 12 : 16
  // Safe-area insets are 0 on desktop, so the same calc covers notch/rounded
  // corners on phones and tablets in portrait, landscape and fullscreen.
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
  const titleBoxStyle = {
    // 40% of the player width, re-measured by the stage ResizeObserver on
    // resize, rotation and fullscreen changes.
    maxWidth: stageWidth != null ? `${Math.round(stageWidth * TITLE_MAX_WIDTH_RATIO)}px` : '40%',
    ...(titleOverflows
      ? {
          maskImage: `linear-gradient(to right, black calc(100% - ${TITLE_FADE_PX}px), transparent)`,
          WebkitMaskImage: `linear-gradient(to right, black calc(100% - ${TITLE_FADE_PX}px), transparent)`,
        }
      : {}),
  }
  const syncIsActive = Boolean(roomFile) && isMatched
  const syncIsGreen = syncIsActive && videoStatus === 'insync'
  const syncTipText = !syncIsActive
    ? 'Your file doesn\u2019t match'
    : syncIsGreen ? 'In sync' : 'Not in sync'
  const syncAriaLabel = syncIsGreen ? 'Video in sync' : 'Video not in sync'

  const titleAndSyncDot = titleText && roomFile ? (
    <div
      className="pointer-events-none absolute z-10 flex items-center gap-2"
      style={titleContainerStyle}
    >
      <span aria-hidden="true" className="h-5 w-1 shrink-0 rounded-sm bg-[#a888ff]" />
      <div
        ref={titleBoxRef}
        className="pointer-events-auto overflow-hidden"
        style={titleBoxStyle}
        tabIndex={reducedMotion && titleOverflows ? 0 : undefined}
        onMouseEnter={handleTitleEnter}
        onMouseLeave={handleTitleLeave}
        onClick={handleTitleClick}
        onFocus={reducedMotion && titleOverflows ? () => setTitleTipVisible(true) : undefined}
        onBlur={reducedMotion && titleOverflows ? () => setTitleTipVisible(false) : undefined}
      >
        <span
          ref={titleInnerRef}
          className="block whitespace-nowrap font-lato font-semibold text-white"
          style={{ fontSize: titleFontSize, textShadow: '0 1px 3px rgba(0,0,0,0.85)' }}
        >
          {titleText}
        </span>
      </div>
      <span
        ref={dotWrapRef}
        className="pointer-events-auto relative flex"
        onMouseEnter={isHoverDevice ? () => setSyncTipVisible(true) : undefined}
        onMouseLeave={isHoverDevice ? hideSyncTip : undefined}
      >
        <button
          type="button"
          onClick={showSyncTip}
          aria-label={syncAriaLabel}
          className={`h-2.5 w-2.5 cursor-pointer rounded-full ${syncIsGreen ? 'bg-[#57c95c]' : 'bg-[#e66868]'}`}
        />
      </span>
    </div>
  ) : null

  return (
    <div
      ref={setStageElement}
      className="relative h-full w-full select-none overflow-hidden bg-black"
      onPointerMove={handleStagePointerMove}
      onPointerDown={bumpControls}
    >
      <video
        ref={setVideoElement}
        src={media.url}
        className="pointer-events-none h-full w-full object-contain"
        playsInline
        preload="metadata"
      />

      {/* Personal brightness overlay (landscape swipe gesture) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 bg-black"
        style={{ opacity: (BRIGHTNESS_MAX_PERCENT - brightness) / BRIGHTNESS_MAX_PERCENT }}
      />

      {/* Tap / double-tap / swipe layer (mouse, touch and pen share pointer events) */}
      <div
        aria-hidden="true"
        className="absolute inset-0 z-[1]"
        onPointerDown={handleLayerPointerDown}
        onPointerMove={handleLayerPointerMove}
        onPointerUp={handleLayerPointerUp}
        onPointerCancel={handleLayerPointerCancel}
      />

      {/* Top-left video title + sync dot; visible together with the controls */}
      {controlsVisible ? titleAndSyncDot : null}

      {/* VLC-style action feedback overlay */}
      {overlay && (
        <div
          key={overlay.id}
          className="playback-overlay-appear pointer-events-none absolute left-1/2 top-[16%] z-20 rounded-md bg-black/70 px-3 py-1.5 font-lato text-sm font-semibold text-white shadow-lg"
        >
          {overlay.text}
        </div>
      )}

      {/* Swipe level indicator */}
      {swipeIndicator && (
        <div
          className={`absolute top-1/2 z-20 flex -translate-y-1/2 flex-col items-center gap-2 ${
            swipeIndicator.side === 'brightness' ? 'left-6' : 'right-6'
          }`}
        >
          {swipeIndicator.side === 'brightness'
            ? <Sun className="h-5 w-5 text-white drop-shadow" />
            : <Volume2 className="h-5 w-5 text-white drop-shadow" />}
          <div className="relative h-24 w-1 overflow-hidden rounded-full bg-white/20">
            <div
              className="absolute inset-x-0 bottom-0 rounded-full bg-white"
              style={{ height: `${swipeIndicator.percent}%` }}
            />
          </div>
        </div>
      )}

      {/* Autoplay was rejected: tap to join */}
      {tapToJoin && (
        <button
          type="button"
          onClick={joinPlayback}
          className="absolute inset-0 z-30 flex cursor-pointer flex-col items-center justify-center gap-3 bg-black/70 font-lato text-white"
        >
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[#a888ff] text-black shadow-xl">
            <Play className="h-8 w-8 fill-current" />
          </span>
          <span className="text-base font-semibold">Tap to join playback</span>
        </button>
      )}

      {/* Mobile landscape: centre skip/play controls */}
      {isLandscapeTouch && controlsVisible && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center gap-10">
          <button
            type="button"
            onClick={() => handleSkipClick(-10)}
            aria-disabled={!isMatched}
            title={isMatched ? 'Back 10 seconds' : mismatchTitle}
            className={`pointer-events-auto flex h-14 w-14 items-center justify-center rounded-full transition-colors ${
              isMatched ? 'cursor-pointer text-white hover:bg-white/[0.08]' : 'cursor-default text-white/35'
            }`}
          >
            <Skip10Icon direction="back" />
          </button>
          <button
            type="button"
            onClick={handlePlayPauseClick}
            aria-disabled={!isMatched}
            title={isMatched ? (isPlaying ? 'Pause' : 'Play') : mismatchTitle}
            className={`pointer-events-auto flex h-16 w-16 items-center justify-center rounded-full transition-colors ${
              isMatched ? 'cursor-pointer text-white hover:bg-white/[0.08]' : 'cursor-default text-white/35'
            }`}
          >
            {isPlaying ? <Pause className="h-9 w-9 fill-current" /> : <Play className="h-9 w-9 fill-current" />}
          </button>
          <button
            type="button"
            onClick={() => handleSkipClick(10)}
            aria-disabled={!isMatched}
            title={isMatched ? 'Forward 10 seconds' : mismatchTitle}
            className={`pointer-events-auto flex h-14 w-14 items-center justify-center rounded-full transition-colors ${
              isMatched ? 'cursor-pointer text-white hover:bg-white/[0.08]' : 'cursor-default text-white/35'
            }`}
          >
            <Skip10Icon direction="forward" />
          </button>
        </div>
      )}

      {/* Mobile landscape: timeline + bottom action row */}
      {isLandscapeTouch ? (
        <div
          className={`absolute inset-x-0 bottom-0 z-20 flex flex-col gap-1 bg-gradient-to-t from-black/80 via-black/40 to-transparent px-3 pb-2 pt-8 transition-opacity duration-200 ${
            controlsVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <span className={timeLabel}>{formatPlaybackTime(currentTime)}</span>
            {seekBar}
            <span className={timeLabel}>{formatPlaybackTime(displayDuration || 0)}</span>
          </div>
          <div className="flex items-center justify-between gap-1">
            <div className="relative">
              <button
                ref={speedButtonRef}
                type="button"
                onClick={() => {
                  bumpControls()
                  setSpeedMenuFromDots(false)
                  if (isMatched) {
                    setIsSpeedMenuOpen((current) => !current)
                    setIsAudioSubsMenuOpen(false)
                  }
                }}
                aria-disabled={!isMatched}
                aria-expanded={isMatched ? isSpeedMenuOpen : undefined}
                title={isMatched ? 'Playback speed' : mismatchTitle}
                className={`flex items-center gap-2 rounded px-2 py-1.5 font-lato text-xs font-semibold transition-colors ${
                  isMatched ? 'cursor-pointer text-white/85 hover:bg-white/[0.08] hover:text-white' : 'cursor-default text-white/35'
                }`}
              >
                <Gauge className="h-5 w-5" />
                <span>Speed ({formatSpeedLabel(roomSpeed)})</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setIsLocked(true)
                setIsSpeedMenuOpen(false)
                setIsAudioSubsMenuOpen(false)
                setIsDotsMenuOpen(false)
              }}
              title="Lock controls"
              className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 font-lato text-xs font-semibold text-white/85 transition-colors hover:bg-white/[0.08] hover:text-white"
            >
              <Lock className="h-5 w-5" />
              <span>Lock</span>
            </button>
            <button type="button" aria-disabled="true" title="Queue is not available yet" className={inactiveButton}>
              <ListVideo className="h-5 w-5" />
              <span>Queue</span>
            </button>
            <div className="relative">
              <button
                ref={audioSubsButtonRef}
                type="button"
                onClick={handleAudioSubsButtonClick}
                title="Audio & Subtitles"
                aria-expanded={isAudioSubsMenuOpen}
                className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 font-lato text-xs font-semibold text-white/85 transition-colors hover:bg-white/[0.08] hover:text-white"
              >
                <Subtitles className="h-5 w-5" />
                <span className="hidden min-[430px]:inline">Audio & Subtitles</span>
              </button>
            </div>
            <button type="button" aria-disabled="true" title="Next is not available yet" className={inactiveButton}>
              <SkipForward className="h-5 w-5" />
              <span>Next</span>
            </button>
          </div>
        </div>
      ) : isMobile ? (
        /* Mobile portrait and small tablets: current layout and controls unchanged */
        <div
          className={`absolute inset-x-0 bottom-0 z-20 flex flex-col bg-gradient-to-t from-black/80 via-black/40 to-transparent px-3 pb-2 pt-8 transition-opacity duration-200 ${
            controlsVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
          }`}
        >
          <div className="flex items-center gap-2 text-white/80">
            <button
              type="button"
              onClick={handlePlayPauseClick}
              aria-disabled={!isMatched}
              title={isMatched ? (isPlaying ? 'Pause (Space)' : 'Play (Space)') : mismatchTitle}
              className={`flex h-9 w-9 items-center justify-center rounded transition-colors ${
                isMatched ? 'cursor-pointer hover:bg-white/[0.08] hover:text-white' : 'cursor-default text-white/35'
              }`}
            >
              {isPlaying ? <Pause className="h-5 w-5 fill-current" /> : <Play className="h-5 w-5 fill-current" />}
            </button>

            <span className="whitespace-nowrap font-lato text-xs font-medium tabular-nums text-white/80">
              {formatPlaybackTime(currentTime)} / {formatPlaybackTime(displayDuration || 0)}
            </span>

            {seekBar}

            <button
              type="button"
              onClick={handleMuteClick}
              title={isMuted ? 'Unmute (M)' : 'Mute (M)'}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded transition-colors hover:bg-white/[0.08] hover:text-white"
            >
              {isMuted || volumePercent === 0 ? (
                <VolumeX className="h-5 w-5 text-[#ea7e7e]" />
              ) : (
                <Volume2 className="h-5 w-5" />
              )}
            </button>
            <input
              type="range"
              min="0"
              max={VOLUME_MAX_PERCENT}
              value={volumePercent}
              onChange={handleVolumeChange}
              aria-label="Volume"
              className="hidden h-1 w-16 cursor-pointer appearance-none rounded-full bg-white/20 accent-[#a888ff] sm:block"
            />

            {extrasInBar && (
              <div className="relative">
                <button
                  ref={audioSubsButtonRef}
                  type="button"
                  onClick={handleAudioSubsButtonClick}
                  title="Audio & Subtitles"
                  aria-expanded={isAudioSubsMenuOpen}
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded transition-colors hover:bg-white/[0.08] hover:text-white"
                >
                  <Subtitles className="h-5 w-5" />
                </button>
              </div>
            )}

            {extrasInBar && (
              <div className="relative">
                <button
                  ref={speedButtonRef}
                  type="button"
                  onClick={() => {
                    bumpControls()
                    setSpeedMenuFromDots(false)
                    if (isMatched) {
                      setIsSpeedMenuOpen((current) => !current)
                      setIsDotsMenuOpen(false)
                    }
                  }}
                  aria-disabled={!isMatched}
                  aria-expanded={isMatched ? isSpeedMenuOpen : undefined}
                  title={isMatched ? 'Playback speed' : mismatchTitle}
                  className={`flex h-9 min-w-9 items-center justify-center rounded font-lato text-xs font-semibold transition-colors ${
                    isMatched ? 'cursor-pointer hover:bg-white/[0.08] hover:text-white' : 'cursor-default text-white/35'
                  }`}
                >
                  {formatSpeedLabel(roomSpeed)}
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleFullscreenClick}
              title={isFullscreen ? 'Exit fullscreen (F)' : 'Fullscreen (F)'}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded transition-colors hover:bg-white/[0.08] hover:text-white"
            >
              {isFullscreen ? <Minimize className="h-5 w-5" /> : <Maximize className="h-5 w-5" />}
            </button>

            {dotsMenu}
          </div>
        </div>
      ) : (
        /* Desktop and tablet: Netflix-style control bar */
        <div
          className={`absolute inset-x-0 bottom-0 z-20 flex flex-col bg-gradient-to-t from-black/80 via-black/40 to-transparent px-3 pb-2 pt-8 transition-opacity duration-200 ${
            controlsVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
          }`}
        >
          <div className="flex items-center gap-3">
            <span className={timeLabel}>{formatPlaybackTime(currentTime)}</span>
            {seekBar}
            <span className={timeLabel}>{formatPlaybackTime(displayDuration || 0)}</span>
          </div>
          <div className="mt-1 flex items-center gap-1 sm:gap-1.5">
            <button
              type="button"
              onClick={handlePlayPauseClick}
              aria-disabled={!isMatched}
              title={isMatched ? (isPlaying ? 'Pause (Space)' : 'Play (Space)') : mismatchTitle}
              className={`${barButton} ${isMatched ? 'text-white' : 'cursor-default text-white/35 hover:bg-transparent'}`}
            >
              {isPlaying ? <Pause className="h-6 w-6 fill-current" /> : <Play className="h-6 w-6 fill-current" />}
            </button>
            <button
              type="button"
              onClick={() => handleSkipClick(-10)}
              aria-disabled={!isMatched}
              title={isMatched ? 'Back 10 seconds' : mismatchTitle}
              className={`${barButton} ${isMatched ? 'text-white' : 'cursor-default text-white/35 hover:bg-transparent'}`}
            >
              <Skip10Icon direction="back" />
            </button>
            <button
              type="button"
              onClick={() => handleSkipClick(10)}
              aria-disabled={!isMatched}
              title={isMatched ? 'Forward 10 seconds' : mismatchTitle}
              className={`${barButton} ${isMatched ? 'text-white' : 'cursor-default text-white/35 hover:bg-transparent'}`}
            >
              <Skip10Icon direction="forward" />
            </button>
            <button
              type="button"
              onClick={handleMuteClick}
              title={isMuted ? 'Unmute (M)' : 'Mute (M)'}
              className={`${barButton} text-white/85`}
            >
              {isMuted || volumePercent === 0 ? (
                <VolumeX className="h-6 w-6 text-[#ea7e7e]" />
              ) : (
                <Volume2 className="h-6 w-6" />
              )}
            </button>
            <input
              type="range"
              min="0"
              max={VOLUME_MAX_PERCENT}
              value={volumePercent}
              onChange={handleVolumeChange}
              aria-label="Volume"
              className="hidden h-1 w-20 cursor-pointer appearance-none rounded-full bg-white/20 accent-[#a888ff] sm:block"
            />

            <div className="flex-1" />

            <button type="button" aria-disabled="true" title="Next is not available yet" className={inactiveButton}>
              <SkipForward className="h-6 w-6" />
            </button>
            <button type="button" aria-disabled="true" title="Queue is not available yet" className={inactiveButton}>
              <ListVideo className="h-6 w-6" />
            </button>
            {extrasInBar && (
              <div className="relative">
                <button
                  ref={audioSubsButtonRef}
                  type="button"
                  onClick={handleAudioSubsButtonClick}
                  title="Audio & Subtitles"
                  aria-expanded={isAudioSubsMenuOpen}
                  className={`${barButton} text-white/85`}
                >
                  <Subtitles className="h-6 w-6" />
                </button>
              </div>
            )}
            {extrasInBar && (
              <div className="relative">
                <button
                  ref={speedButtonRef}
                  type="button"
                  onClick={() => {
                    bumpControls()
                    setSpeedMenuFromDots(false)
                    if (isMatched) {
                      setIsSpeedMenuOpen((current) => !current)
                      setIsAudioSubsMenuOpen(false)
                      setIsDotsMenuOpen(false)
                    }
                  }}
                  aria-disabled={!isMatched}
                  aria-expanded={isMatched ? isSpeedMenuOpen : undefined}
                  title={isMatched ? 'Playback speed' : mismatchTitle}
                  className={`${barButton} ${isMatched ? 'text-white/85' : 'cursor-default text-white/35 hover:bg-transparent'}`}
                >
                  <Gauge className="h-6 w-6" />
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={handleFullscreenClick}
              title={isFullscreen ? 'Exit fullscreen (F)' : 'Fullscreen (F)'}
              className={`${barButton} text-white/85`}
            >
              {isFullscreen ? <Minimize className="h-6 w-6" /> : <Maximize className="h-6 w-6" />}
            </button>
            {dotsMenu}
          </div>
        </div>
      )}

      {/* Locked: only the unlock button stays reachable */}
      {isLocked && (
        <button
          type="button"
          onClick={() => {
            setIsLocked(false)
            bumpControls()
          }}
          title="Unlock controls"
          aria-label="Unlock controls"
          className="absolute left-2 top-2 z-30 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-black/60 text-white/80 backdrop-blur-sm transition-colors hover:bg-black/80 hover:text-white"
        >
          <LockOpen className="h-5 w-5" />
        </button>
      )}

      {/* Portal menus: rendered in a top layer so they can never be clipped */}
      {speedMenuPortal}
      {audioSubsMenuPortal}
      <FloatingTooltip anchorRef={dotWrapRef} visible={syncTipVisible} stageRef={stageRef}>
        {syncTipText}
      </FloatingTooltip>
      <FloatingTooltip anchorRef={titleBoxRef} visible={titleTipVisible} stageRef={stageRef}>
        {titleText}
      </FloatingTooltip>

      {isShortcutsOpen && <ShortcutsDialog onClose={() => setIsShortcutsOpen(false)} />}
    </div>
  )
}
