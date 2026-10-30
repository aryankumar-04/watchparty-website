import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  connectRoomPlayback,
  getServerTimeOffsetMs,
  selectRoomFile,
  sendPlaybackPause,
  sendPlaybackPlay,
  sendPlaybackSeek,
  sendPlaybackSkip,
  sendPlaybackSpeed,
} from '../../services/playbackSocketService'
import {
  PLAYBACK_SPEED_STEPS,
  formatSpeedLabel,
  nearestSpeedIndex,
} from '../../utils/playbackFormat'

const DRIFT_CHECK_INTERVAL_MS = 3000
const DRIFT_IGNORE_SECONDS = 0.3
const DRIFT_JUMP_SECONDS = 2
const DRIFT_NUDGE_FACTOR = 0.05
const ARROW_COMBINE_WINDOW_MS = 300
const OVERLAY_VISIBLE_MS = 1600

function serverNow() {
  return Date.now() + getServerTimeOffsetMs()
}

function expectedPositionOf(state) {
  if (!state?.file) return 0
  const base = Number(state.position) || 0
  if (!state.playing) return base
  const elapsedSeconds = Math.max(0, (serverNow() - (Number(state.updatedAt) || serverNow())) / 1000)
  return Math.min(
    Number(state.file.duration) || Number.MAX_SAFE_INTEGER,
    base + elapsedSeconds * (Number(state.speed) || 1),
  )
}

function clampPosition(value, duration) {
  return Math.max(0, Math.min(Number(duration) || Number.MAX_SAFE_INTEGER, Number(value) || 0))
}

function isTypingTarget(target) {
  if (!target) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

export function useLocalPlaybackSync({ user, roomCode, enabled = true, onToast, onVideoStatus, onPlaybackReset }) {
  const [roomFile, setRoomFile] = useState(null)
  const [memberMatchStatus, setMemberMatchStatus] = useState({})
  const [roomSpeed, setRoomSpeed] = useState(1)
  const [videoStatus, setVideoStatusState] = useState('idle')
  const [overlay, setOverlay] = useState(null)
  const [tapToJoin, setTapToJoin] = useState(false)

  const videoRef = useRef(null)
  const playbackSocketOwnerRef = useRef({})
  const stageRef = useRef(null)
  const serverStateRef = useRef(null)
  const roomFileRef = useRef(null)
  const myStatusRef = useRef('pending')
  const localFileRef = useRef(null)
  const hadSyncRef = useRef(false)
  const scrubbingRef = useRef(false)
  const nudgingRef = useRef(false)
  const videoStatusRef = useRef('idle')
  const overlayTimerRef = useRef(null)
  const overlaySequenceRef = useRef(0)
  const arrowSkipRef = useRef({ delta: 0, timer: null })
  const onToastRef = useRef(onToast)
  const onVideoStatusRef = useRef(onVideoStatus)
  const onPlaybackResetRef = useRef(onPlaybackReset)
  onToastRef.current = onToast
  onVideoStatusRef.current = onVideoStatus
  onPlaybackResetRef.current = onPlaybackReset

  const setVideoStatus = useCallback((status) => {
    if (videoStatusRef.current === status) return
    videoStatusRef.current = status
    setVideoStatusState(status)
    onVideoStatusRef.current?.(status)
  }, [])

  const resetPlaybackState = useCallback(() => {
    serverStateRef.current = null
    roomFileRef.current = null
    localFileRef.current = null
    myStatusRef.current = 'pending'
    hadSyncRef.current = false
    nudgingRef.current = false
    scrubbingRef.current = false
    if (arrowSkipRef.current.timer) clearTimeout(arrowSkipRef.current.timer)
    arrowSkipRef.current = { delta: 0, timer: null }
    if (overlayTimerRef.current) {
      clearTimeout(overlayTimerRef.current)
      overlayTimerRef.current = null
    }

    const video = videoRef.current
    if (video) {
      video.pause()
      video.currentTime = 0
      video.playbackRate = 1
    }

    setRoomFile(null)
    setMemberMatchStatus({})
    setRoomSpeed(1)
    setOverlay(null)
    setTapToJoin(false)
    setVideoStatus('idle')
    onPlaybackResetRef.current?.()
  }, [setVideoStatus])

  const showPlaybackToast = useCallback((type, title, message) => {
    onToastRef.current?.({ type, title, message })
  }, [])

  const showPlaybackError = useCallback((error) => {
    const code = error?.code || ''
    let message = ''
    if (code === 'not_a_member' || code === 'not-in-room') {
      message = 'You are not recognized as a member of this room yet. Rejoin to retry.'
    } else if (code === 'token_expired' || code === 'token-expired') {
      message = 'Your session expired. Reconnecting…'
    } else if (code === 'token_invalid' || code === 'invalid-token') {
      message = 'Your sign-in token is invalid. Please sign in again.'
    } else if (code === 'origin_not_allowed') {
      message = 'Connection not allowed from this address.'
    } else if (code === 'room_not_found') {
      message = 'This room could not be found.'
    } else if (code === 'network/timeout' || code === 'server-reconnecting' || code === 'server_error') {
      message = 'Connecting to playback server…'
    } else {
      message = error?.message || 'The playback action could not be completed.'
    }
    showPlaybackToast('error', 'Playback issue', message)
  }, [showPlaybackToast])

  const showOverlay = useCallback((text, { type = 'text', userName = null } = {}) => {
    overlaySequenceRef.current += 1
    const id = overlaySequenceRef.current
    setOverlay({ id, text, type, userName })
    if (overlayTimerRef.current) clearTimeout(overlayTimerRef.current)
    overlayTimerRef.current = setTimeout(() => {
      overlayTimerRef.current = null
      setOverlay((current) => (current?.id === id ? null : current))
    }, OVERLAY_VISIBLE_MS)
  }, [])

  const applyRemoteState = useCallback((state) => {
    if (!state?.file) {
      serverStateRef.current = state || null
      return
    }
    serverStateRef.current = state
    setRoomSpeed(Number(state.speed) || 1)
    const video = videoRef.current
    if (!video || myStatusRef.current !== 'matched') return
    const speed = Number(state.speed) || 1
    nudgingRef.current = false
    if (Math.abs(video.playbackRate - speed) > 0.001) video.playbackRate = speed
    const expected = expectedPositionOf(state)
    if (state.playing) {
      if (video.paused) {
        const played = video.play()
        if (played?.catch) played.catch(() => setTapToJoin(true))
      }
      if (!scrubbingRef.current && Math.abs(video.currentTime - expected) > DRIFT_IGNORE_SECONDS) {
        video.currentTime = clampPosition(expected, video.duration)
        setVideoStatus('syncing')
      } else {
        setVideoStatus('insync')
      }
    } else {
      if (!video.paused) video.pause()
      if (!scrubbingRef.current && Math.abs(video.currentTime - expected) > DRIFT_IGNORE_SECONDS) {
        video.currentTime = clampPosition(expected, video.duration)
        setVideoStatus('syncing')
      } else {
        setVideoStatus('insync')
      }
    }
  }, [setVideoStatus])

  const describeRemoteChange = useCallback((previous, next) => {
    if (!previous?.file || !next?.file || !next.updatedByUid) return null
    // A stale anchor (server restart, long disconnect) says nothing about the action.
    if (Number(next.updatedAt) - Number(previous.updatedAt) > 30_000) return null
    if (next.updatedByUid === user?.uid) return null
    const sameFile = previous.file.name === next.file.name &&
      previous.file.extension === next.file.extension
    if (!sameFile) return null
    const name = next.updatedByName || 'Someone'
    const previousExpected = previous.playing
      ? previous.position + Math.max(0, (next.updatedAt - previous.updatedAt) / 1000) * (previous.speed || 1)
      : previous.position
    if ((next.speed || 1) !== (previous.speed || 1)) {
      return `${name} changed speed to ${formatSpeedLabel(next.speed)}`
    }
    const positionDelta = next.position - previousExpected
    if (Math.abs(positionDelta) > 0.75) {
      if (Math.abs(positionDelta - 10) < 1) return `${name} skipped 10 seconds`
      if (Math.abs(positionDelta + 10) < 1) return `${name} skipped back 10 seconds`
      return `${name} skipped to ${formatPlaybackTimeLabel(next.position)}`
    }
    if (Boolean(next.playing) !== Boolean(previous.playing)) {
      return next.playing ? `${name} played` : `${name} paused`
    }
    return null
  }, [user?.uid])

  const handlePlaybackState = useCallback((payload) => {
    if (!payload?.file) {
      resetPlaybackState()
      return
    }
    const previous = serverStateRef.current
    const remoteChange = describeRemoteChange(previous, payload)
    if (remoteChange) {
      // Parse remote action text into typed overlay
      const playedMatch = remoteChange.match(/^(.+) played$/)
      const pausedMatch = remoteChange.match(/^(.+) paused$/)
      const skipFwdMatch = remoteChange.match(/^(.+) skipped 10 seconds$/)
      const skipBackMatch = remoteChange.match(/^(.+) skipped back 10 seconds$/)
      if (playedMatch) showOverlay(remoteChange, { type: 'play', userName: playedMatch[1] })
      else if (pausedMatch) showOverlay(remoteChange, { type: 'pause', userName: pausedMatch[1] })
      else if (skipFwdMatch) showOverlay(remoteChange, { type: 'skipForward', userName: skipFwdMatch[1] })
      else if (skipBackMatch) showOverlay(remoteChange, { type: 'skipBack', userName: skipBackMatch[1] })
      else showOverlay(remoteChange, { type: 'text' })
    }
    applyRemoteState(payload)
  }, [applyRemoteState, describeRemoteChange, resetPlaybackState, showOverlay])

  const handleFileState = useCallback((payload) => {
    const file = payload.file || null
    if (!file) {
      resetPlaybackState()
      return
    }
    const matches = payload.matches || {}
    const previousFile = roomFileRef.current
    const myUid = user?.uid
    const previousMyStatus = myStatusRef.current
    const myStatus = (myUid && matches[myUid]) || 'pending'
    const fileChanged = Boolean(file) && (
      !previousFile ||
      previousFile.name.toLocaleLowerCase() !== file.name.toLocaleLowerCase() ||
      previousFile.extension !== file.extension
    )
    roomFileRef.current = file
    setRoomFile(file)
    setMemberMatchStatus(matches)
    myStatusRef.current = myStatus

    if (fileChanged && payload.updatedByUid) {
      if (payload.updatedByUid === myUid) {
        if (previousFile) showPlaybackToast('success', 'Room video replaced', 'Everyone must pick the new file.')
      } else if (previousFile) {
        const replacedByName = payload.updatedByName || 'Someone'
        showPlaybackToast('error', 'Room video replaced', `${replacedByName} replaced the room video. Pick the new file to keep watching.`)
      }
      if (payload.updatedByUid !== myUid && myStatus !== 'matched') localFileRef.current = null
      const video = videoRef.current
      if (video) {
        video.pause()
        video.currentTime = 0
      }
    }

    if (myStatus === 'matched' && previousMyStatus !== 'matched') {
      hadSyncRef.current = true
      showPlaybackToast('success', 'File matched', 'You joined the sync.')
      setVideoStatus('syncing')
      applyRemoteState(serverStateRef.current)
    } else if (previousMyStatus === 'matched' && myStatus === 'not-matched') {
      showPlaybackToast('error', 'Your file doesn\u2019t match the one playing', 'Check the file name and type.')
      setVideoStatus('idle')
    }
  }, [applyRemoteState, resetPlaybackState, setVideoStatus, showPlaybackToast, user?.uid])

  const resendLocalFileAfterRejoin = useCallback(async (fileInfo) => {
    try {
      const response = await selectRoomFile(fileInfo, {
        roomCode,
        uid: user?.uid,
        sessionOwner: playbackSocketOwnerRef.current,
      })
      if (response?.playback) applyRemoteState(response.playback)
    } catch (error) {
      if (error?.code === 'rate-limit' && Number.isFinite(error.retryAfterMs)) {
        setTimeout(() => {
          if (localFileRef.current === fileInfo) void resendLocalFileAfterRejoin(fileInfo)
        }, Math.max(250, error.retryAfterMs))
        return
      }
      showPlaybackError(error)
    }
  }, [applyRemoteState, roomCode, showPlaybackError, user?.uid])

  // Connection lifecycle: join, clock sync, reconnect statuses, state reset.
  useEffect(() => {
    if (!enabled || !user?.uid || !roomCode) return undefined
    return connectRoomPlayback({
      user,
      roomCode,
      sessionOwner: playbackSocketOwnerRef.current,
      onState: (state) => {
        if (state === 'reconnecting' && hadSyncRef.current) setVideoStatus('reconnecting')
      },
      onJoined: ({ file, playback, matches }) => {
        const hadPreviousSync = hadSyncRef.current
        serverStateRef.current = playback || null
        if (playback) {
          setRoomSpeed(Number(playback.speed) || 1)
        }
        if (file) {
          handleFileState({ file, matches: matches || {} })
        } else {
          resetPlaybackState()
        }
        if (!file) {
          if (hadPreviousSync) {
            showPlaybackToast('error', 'Playback was reset', 'The server lost the room playback state. Someone can start it again.')
          }
          return
        }
        const localFile = localFileRef.current
        if (localFile) void resendLocalFileAfterRejoin(localFile)
      },
      onFileState: handleFileState,
      onPlaybackState: handlePlaybackState,
      onClockSynced: () => {
        const video = videoRef.current
        const state = serverStateRef.current
        if (video && state?.file && myStatusRef.current === 'matched' && !video.paused) {
          const gap = video.currentTime - expectedPositionOf(state)
          if (Math.abs(gap) > DRIFT_JUMP_SECONDS && !scrubbingRef.current) {
            video.currentTime = clampPosition(expectedPositionOf(state), video.duration)
            setVideoStatus('syncing')
          }
        }
      },
      onError: (error) => showPlaybackError(error),
      onForcedLeave: () => {
        hadSyncRef.current = false
        myStatusRef.current = 'pending'
        setVideoStatus('idle')
      },
    })
  }, [enabled, user, roomCode, handleFileState, handlePlaybackState, resetPlaybackState, resendLocalFileAfterRejoin, setVideoStatus, showPlaybackError, showPlaybackToast])

  // Drift correction while playing.
  useEffect(() => {
    const timer = setInterval(() => {
      const video = videoRef.current
      const state = serverStateRef.current
      if (!video || !state?.file || myStatusRef.current !== 'matched' || !state.playing) return
      if (video.paused || video.seeking || video.readyState < 2 || scrubbingRef.current) return
      const expected = expectedPositionOf(state)
      const gap = video.currentTime - expected
      const absGap = Math.abs(gap)
      const speed = Number(state.speed) || 1
      if (absGap < DRIFT_IGNORE_SECONDS) {
        if (nudgingRef.current && Math.abs(video.playbackRate - speed) > 0.001) {
          nudgingRef.current = false
          video.playbackRate = speed
        }
      } else if (absGap <= DRIFT_JUMP_SECONDS) {
        nudgingRef.current = true
        video.playbackRate = speed * (gap < 0 ? 1 + DRIFT_NUDGE_FACTOR : 1 - DRIFT_NUDGE_FACTOR)
      } else {
        nudgingRef.current = false
        video.playbackRate = speed
        video.currentTime = clampPosition(expected, video.duration)
        setVideoStatus('syncing')
      }
    }, DRIFT_CHECK_INTERVAL_MS)
    return () => clearInterval(timer)
  }, [setVideoStatus])

  useEffect(() => () => {
    if (overlayTimerRef.current) clearTimeout(overlayTimerRef.current)
    if (arrowSkipRef.current.timer) clearTimeout(arrowSkipRef.current.timer)
  }, [])

  const registerVideo = useCallback((element) => {
    videoRef.current = element
    if (element && myStatusRef.current === 'matched' && serverStateRef.current?.file) {
      applyRemoteState(serverStateRef.current)
    }
  }, [applyRemoteState])

  const setLocalFile = useCallback((fileInfo) => {
    localFileRef.current = fileInfo
  }, [])

  const registerStage = useCallback((element) => {
    stageRef.current = element
  }, [])

  const setScrubbing = useCallback((value) => {
    scrubbingRef.current = Boolean(value)
  }, [])

  // Called by the player on timeupdate so "Syncing video..." can settle to "In sync".
  const notifyVideoTime = useCallback(() => {
    const video = videoRef.current
    const state = serverStateRef.current
    if (!video || !state?.file || myStatusRef.current !== 'matched') return
    if (videoStatusRef.current !== 'syncing' || video.seeking || scrubbingRef.current) return
    if (Math.abs(video.currentTime - expectedPositionOf(state)) <= DRIFT_IGNORE_SECONDS) {
      setVideoStatus('insync')
    }
  }, [setVideoStatus])

  const runSyncedControl = useCallback(async (send, { localApply, overlayText } = {}) => {
    if (myStatusRef.current !== 'matched') {
      showPlaybackToast('error', 'Sync unavailable', 'Your file doesn\u2019t match')
      return false
    }
    localApply?.()
    if (overlayText) showOverlay(overlayText)
    try {
      const response = await send()
      if (response?.state) applyRemoteState(response.state)
      return true
    } catch (error) {
      showPlaybackError(error)
      return false
    }
  }, [applyRemoteState, showOverlay, showPlaybackError, showPlaybackToast])

  const togglePlay = useCallback(() => {
    const video = videoRef.current
    if (!video) return false
    if (video.paused) {
      void runSyncedControl(sendPlaybackPlay, {
        localApply: () => {
          const played = video.play()
          if (played?.catch) played.catch(() => setTapToJoin(true))
        },
      })
      showOverlay('Playing', { type: 'play' })
    } else {
      void runSyncedControl(sendPlaybackPause, {
        localApply: () => video.pause(),
      })
      showOverlay('Paused', { type: 'pause' })
    }
    return true
  }, [runSyncedControl, showOverlay])

  const seekTo = useCallback((position) => {
    const video = videoRef.current
    const duration = video?.duration
    if (!Number.isFinite(Number(position)) || position < 0) return false
    if (Number.isFinite(duration) && position > duration) return false
    return runSyncedControl(() => sendPlaybackSeek(position), {
      localApply: () => {
        if (video) video.currentTime = position
      },
    })
  }, [runSyncedControl])

  const skipBy = useCallback((seconds) => {
    const video = videoRef.current
    if (!video) return false
    const target = clampPosition(video.currentTime + seconds, video.duration)
    const rounded = Math.round(seconds)
    const skipType = rounded > 0 ? 'skipForward' : 'skipBack'
    const overlayText = rounded > 0 ? `+${rounded} s` : `${rounded} s`
    showOverlay(overlayText, { type: skipType })
    return runSyncedControl(() => sendPlaybackSkip(seconds), {
      localApply: () => {
        video.currentTime = target
      },
    })
  }, [runSyncedControl, showOverlay])

  const setSpeed = useCallback((speed) => {
    return runSyncedControl(() => sendPlaybackSpeed(speed), {
      localApply: () => {
        const video = videoRef.current
        if (video) video.playbackRate = speed
      },
      overlayText: `Speed ${formatSpeedLabel(speed)}`,
    })
  }, [runSyncedControl])

  const stepSpeed = useCallback((direction) => {
    if (myStatusRef.current !== 'matched') {
      showPlaybackToast('error', 'Sync unavailable', 'Your file doesn\u2019t match')
      return false
    }
    const current = Number(serverStateRef.current?.speed) || 1
    const index = nearestSpeedIndex(current)
    const nextIndex = Math.max(0, Math.min(PLAYBACK_SPEED_STEPS.length - 1, index + direction))
    const nextSpeed = PLAYBACK_SPEED_STEPS[nextIndex]
    if (nextSpeed === current) {
      showOverlay(`Speed ${formatSpeedLabel(nextSpeed)}`)
      return false
    }
    return setSpeed(nextSpeed)
  }, [setSpeed, showOverlay, showPlaybackToast])

  const toggleMute = useCallback(() => {
    const video = videoRef.current
    if (!video) return false
    video.muted = !video.muted
    showOverlay(video.muted ? 'Muted' : 'Unmuted')
    return true
  }, [showOverlay])

  const toggleFullscreen = useCallback(() => {
    const stage = stageRef.current
    if (!stage) return false
    const fullscreenTarget = stage.closest('.room-container') || stage
    if (document.fullscreenElement === fullscreenTarget) {
      document.exitFullscreen?.().catch(() => {})
      return true
    }
    if (fullscreenTarget.requestFullscreen) {
      fullscreenTarget.requestFullscreen().catch(() => {})
    } else if (stage.requestFullscreen) {
      stage.requestFullscreen().catch(() => {})
    } else {
      const video = videoRef.current
      if (video?.webkitEnterFullscreen) video.webkitEnterFullscreen()
    }
    return true
  }, [])

  const joinPlayback = useCallback(() => {
    const video = videoRef.current
    const state = serverStateRef.current
    setTapToJoin(false)
    if (!video) return
    if (state?.file) {
      video.currentTime = clampPosition(expectedPositionOf(state), video.duration)
      setVideoStatus('syncing')
    }
    const played = video.play()
    if (played?.catch) played.catch(() => setTapToJoin(true))
  }, [setVideoStatus])

  const sendSelect = useCallback(async (fileInfo, { silent = false } = {}) => {
    try {
      const response = await selectRoomFile(fileInfo, {
        roomCode,
        uid: user?.uid,
        sessionOwner: playbackSocketOwnerRef.current,
      })
      if (response?.playback) applyRemoteState(response.playback)
      return { ok: true, matched: Boolean(response?.matched) }
    } catch (error) {
      if (!silent) showPlaybackError(error)
      return { ok: false, matched: false }
    }
  }, [applyRemoteState, roomCode, showPlaybackError, user?.uid])

  // Keyboard shortcuts (VLC style). Personal: F, M. Synced: arrows, Space, Backspace, +, -.
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.ctrlKey || event.altKey || event.metaKey) return
      if (isTypingTarget(event.target)) return
      const key = event.key
      if (key === 'f' || key === 'F') {
        event.preventDefault()
        toggleFullscreen()
        return
      }
      if (key === 'm' || key === 'M') {
        event.preventDefault()
        toggleMute()
        return
      }
      if (key === 'ArrowRight' || key === 'ArrowLeft') {
        event.preventDefault()
        if (myStatusRef.current !== 'matched') {
          showPlaybackToast('error', 'Sync unavailable', 'Your file doesn\u2019t match')
          return
        }
        const delta = key === 'ArrowRight' ? 10 : -10
        const video = videoRef.current
        if (video) video.currentTime = clampPosition(video.currentTime + delta, video.duration)
        showOverlay(delta > 0 ? '+10 s' : '-10 s', { type: delta > 0 ? 'skipForward' : 'skipBack' })
        const pending = arrowSkipRef.current
        pending.delta += delta
        if (!pending.timer) {
          pending.timer = setTimeout(() => {
            const total = pending.delta
            pending.delta = 0
            pending.timer = null
            void runSyncedControl(() => sendPlaybackSkip(total))
          }, ARROW_COMBINE_WINDOW_MS)
        }
        return
      }
      if (key === ' ' || key === 'Backspace') {
        // Let a focused button/slider handle Space natively so the action does not double-fire.
        if (event.target?.closest?.('button, a, [role="button"], [role="slider"]')) return
        if (event.repeat) return
        event.preventDefault()
        togglePlay()
        return
      }
      if (key === '+' || key === '=') {
        event.preventDefault()
        stepSpeed(1)
        return
      }
      if (key === '-' || key === '_') {
        event.preventDefault()
        stepSpeed(-1)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [runSyncedControl, showOverlay, showPlaybackToast, stepSpeed, toggleMute, togglePlay, toggleFullscreen])

  const myMatchStatus = useMemo(() => {
    if (!user?.uid) return 'pending'
    if (!roomFile) return 'pending'
    return memberMatchStatus[user.uid] || 'pending'
  }, [memberMatchStatus, roomFile, user?.uid])

  const inSync = myMatchStatus === 'matched' && videoStatus === 'insync'

  return {
    registerVideo,
    registerStage,
    setLocalFile,
    setScrubbing,
    notifyVideoTime,
    roomFile,
    myMatchStatus,
    memberMatchStatus,
    roomSpeed,
    videoStatus,
    inSync,
    overlay,
    tapToJoin,
    joinPlayback,
    togglePlay,
    seekTo,
    skipBy,
    setSpeed,
    stepSpeed,
    toggleMute,
    toggleFullscreen,
    showPlaybackToast,
    sendSelect,
  }
}

function formatPlaybackTimeLabel(totalSeconds) {
  const seconds = Math.max(0, Math.floor(Number(totalSeconds) || 0))
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const rest = seconds % 60
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`
  return `${minutes}:${String(rest).padStart(2, '0')}`
}
