import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MicOff, MoreVertical } from 'lucide-react'
import { ConnectionQuality } from 'livekit-client'
import Avatar from '../common/Avatar'
import { useAvatarGradient, NEUTRAL_TILE_GRADIENT } from '../../utils/avatarGradient'
import { useLiveKitCall } from '../../context/LiveKitCallContext'
import SignalBars from './SignalBars'
import VoiceVisualizer from './VoiceVisualizer'

export function getRoomMemberRole(member, { ownerUid, admins = [] } = {}) {
  if (ownerUid && member?.uid === ownerUid) return 'owner'
  return admins.includes(member?.uid) ? 'admin' : 'member'
}

export function useRoomMemberTransitions(members = []) {
  const exitSequenceRef = useRef(0)
  const [transitionState, setTransitionState] = useState(() => ({
    members: [...members],
    exitingMembers: [],
  }))
  const hasSameMembers = transitionState.members.length === members.length
    && transitionState.members.every((member, index) => member === members[index])

  if (!hasSameMembers) {
    const currentUids = new Set(members.map((member) => member.uid))
    const removedMembers = transitionState.members.filter((member) => !currentUids.has(member.uid))
    const retained = transitionState.exitingMembers.filter(({ member }) => !currentUids.has(member.uid))
    const retainedUids = new Set(retained.map(({ member }) => member.uid))
    const additions = removedMembers
      .filter((member) => !retainedUids.has(member.uid))
      .map((member) => ({ member, exitId: ++exitSequenceRef.current }))

    setTransitionState({
      members: [...members],
      exitingMembers: [...retained, ...additions],
    })
  }

  const slots = useMemo(() => {
    const activeUids = new Set(members.map((member) => member.uid))
    return [
      ...members.map((member) => ({ member, isExiting: false, exitId: null })),
      ...transitionState.exitingMembers
        .filter(({ member }) => !activeUids.has(member.uid))
        .map(({ member, exitId }) => ({ member, isExiting: true, exitId })),
    ].sort((left, right) => {
      const joinedDifference = (Number(left.member?.joinedAt) || 0) - (Number(right.member?.joinedAt) || 0)
      if (joinedDifference !== 0) return joinedDifference
      return 0
    })
  }, [members, transitionState.exitingMembers])

  const finishExit = useCallback((exitId) => {
    setTransitionState((current) => ({
      ...current,
      exitingMembers: current.exitingMembers.filter((entry) => entry.exitId !== exitId),
    }))
  }, [])

  return { slots, finishExit }
}

function cancelAnimationAtCurrentFrame(node, animation) {
  const computedStyle = window.getComputedStyle(node)
  const currentFrame = {
    opacity: computedStyle.opacity,
    transform: computedStyle.transform,
  }
  try {
    animation.commitStyles()
  } catch {
    node.style.opacity = currentFrame.opacity
    node.style.transform = currentFrame.transform
  }
  animation.onfinish = null
  animation.cancel()
  return currentFrame
}

export const RoomMemberTransition = memo(function RoomMemberTransition({
  children,
  memberUid = null,
  registerRef,
  isExiting = false,
  exitId = null,
  onExitEnd,
  className = '',
}) {
  const transitionRef = useRef(null)
  const transitionAnimationRef = useRef(null)
  const isFirstMountRef = useRef(true)

  const handleRef = useCallback(
    (node) => {
      if (registerRef && memberUid) {
        registerRef(memberUid, node)
      }
    },
    [registerRef, memberUid]
  )
  const handleInnerRef = useCallback((node) => {
    transitionRef.current = node
  }, [])

  useEffect(() => {
    const node = transitionRef.current
    if (!node) return undefined
    if (isExiting) {
      isFirstMountRef.current = false
      return undefined
    }

    const isInitialEntry = isFirstMountRef.current
    isFirstMountRef.current = false
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    if (reducedMotion || typeof node.animate !== 'function') return undefined

    let startFrame = { opacity: 0, transform: 'scale(0)' }
    if (!isInitialEntry) {
      const previousAnimation = transitionAnimationRef.current
      if (previousAnimation) {
        startFrame = cancelAnimationAtCurrentFrame(node, previousAnimation)
        transitionAnimationRef.current = null
      } else {
        const computedStyle = window.getComputedStyle(node)
        startFrame = {
          opacity: computedStyle.opacity,
          transform: computedStyle.transform === 'none' ? 'scale(1)' : computedStyle.transform,
        }
      }
    }

    const animation = node.animate(
      [
        startFrame,
        { opacity: 1, transform: 'scale(1)' },
      ],
      {
        duration: 320,
        easing: 'cubic-bezier(0.2, 0, 0, 1)',
        fill: 'both',
      }
    )
    transitionAnimationRef.current = animation

    return () => {
      if (transitionAnimationRef.current !== animation) return
      cancelAnimationAtCurrentFrame(node, animation)
      transitionAnimationRef.current = null
    }
  }, [isExiting])

  useEffect(() => {
    if (!isExiting || !transitionRef.current) return undefined
    const node = transitionRef.current
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    if (reducedMotion || typeof node.animate !== 'function') {
      onExitEnd?.(exitId)
      return undefined
    }

    const computedStyle = window.getComputedStyle(node)
    const animation = node.animate(
      [
        {
          opacity: computedStyle.opacity,
          transform: computedStyle.transform === 'none' ? 'scale(1)' : computedStyle.transform,
        },
        { opacity: 0, transform: 'scale(0)' },
      ],
      { duration: 220, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'both' }
    )
    transitionAnimationRef.current = animation
    animation.onfinish = () => {
      if (transitionAnimationRef.current === animation) {
        transitionAnimationRef.current = null
      }
      onExitEnd?.(exitId)
    }
    return () => {
      if (transitionAnimationRef.current !== animation) return
      cancelAnimationAtCurrentFrame(node, animation)
      transitionAnimationRef.current = null
    }
  }, [isExiting, exitId, onExitEnd])

  return (
    <div
      ref={handleRef}
      className={`${className} ${isExiting ? 'pointer-events-none' : ''}`.trim()}
      aria-hidden={isExiting ? 'true' : undefined}
    >
      <div ref={handleInnerRef} className="h-full w-full">
        {children}
      </div>
    </div>
  )
})

export const MemberRoleMarker = memo(function MemberRoleMarker({ role, inTile = false, compact = false }) {
  if (inTile) {
    if (role === 'owner') {
      return (
        <span className="inline-flex items-center rounded-full border border-black/20 bg-[var(--hb-purple)] px-2 py-0.5 font-plein text-[9px] font-bold uppercase tracking-wider text-[var(--hb-on-accent)] shadow-sm select-none">
          owner
        </span>
      )
    }

    if (role === 'admin') {
      return (
        <span className="inline-flex items-center rounded-full border border-black/20 bg-[var(--hb-purple)] px-2 py-0.5 font-plein text-[9px] font-bold uppercase tracking-wider text-[var(--hb-on-accent)] shadow-sm select-none" aria-label="Admin">
          admin
        </span>
      )
    }

    return null
  }

  const markerFont = compact ? 'font-lato' : 'font-plein'
  if (role === 'owner') {
    return (
      <span
        className={`absolute z-10 rounded-full border border-[var(--hb-bg-200)] bg-[var(--hb-purple)] ${markerFont} font-semibold leading-none text-[var(--hb-on-accent)] shadow ${
          compact ? 'right-0 bottom-0 px-1 py-0.5 text-[8px]' : 'right-0 bottom-0 px-1.5 py-1 text-[9px]'
        }`}
      >
        owner
      </span>
    )
  }

  if (role === 'admin') {
    return (
      <span
        className={`absolute z-10 rounded-full border border-[var(--hb-bg-200)] bg-[var(--hb-purple)] ${markerFont} font-semibold leading-none text-[var(--hb-on-accent)] shadow ${
          compact ? 'left-0 bottom-0 px-1 py-0.5 text-[8px]' : 'left-0 bottom-0 px-1.5 py-1 text-[9px]'
        }`}
        aria-label="Admin"
      >
        admin
      </span>
    )
  }

  return null
})

export const RoomMemberAvatar = memo(function RoomMemberAvatar({
  member,
  ownerUid,
  admins = [],
  viewerUid = null,
  viewerRole = 'member',
  onPromoteMember = () => {},
  onDemoteMember = () => {},
  onRemoveMember = () => {},
  isExiting = false,
}) {
  const tileRef = useRef(null)
  const actionButtonRef = useRef(null)
  const actionMenuRef = useRef(null)
  const videoRef = useRef(null)
  const speakingRippleRefs = useRef([null, null])
  const lastPointerTypeRef = useRef(null)
  const [isHovered, setIsHovered] = useState(false)
  const [isTouchActive, setIsTouchActive] = useState(false)
  const [isActionMenuOpen, setIsActionMenuOpen] = useState(false)

  const role = getRoomMemberRole(member, { ownerUid, admins })
  const isOwnAvatar = Boolean(viewerUid && member?.uid === viewerUid)
  const canManageMember = !isOwnAvatar && role !== 'owner' && (
    viewerRole === 'owner' || (viewerRole === 'admin' && role === 'member')
  )
  const canManageActions = canManageMember && (
    viewerRole !== 'owner' || typeof onPromoteMember === 'function'
  )
  const name = member?.name || member?.username || 'User'
  const avatarGradient = useAvatarGradient(member?.avatar)

  const call = useLiveKitCall()
  const callState = call?.getParticipantCallState?.(member?.uid) || {
    hasParticipant: false,
    participant: null,
    isLocal: false,
    isCameraOn: false,
    isMicOn: false,
    isSpeaking: false,
    videoTrack: null,
    audioTrack: null,
    connectionQuality: ConnectionQuality.Unknown,
  }

  const {
    isCameraOn,
    isMicOn,
    isSpeaking,
    videoTrack,
    audioTrack,
    participant,
    isLocal,
    connectionQuality,
    hasParticipant,
  } = callState

  const canShowSpeakingRipplesRef = useRef(false)
  canShowSpeakingRipplesRef.current = !isCameraOn && isMicOn

  const setFirstSpeakingRippleRef = useCallback((element) => {
    speakingRippleRefs.current[0] = element
  }, [])
  const setSecondSpeakingRippleRef = useCallback((element) => {
    speakingRippleRefs.current[1] = element
  }, [])
  const handleVoiceLevel = useCallback((voiceLevel, pulsePhases) => {
    const intensity = canShowSpeakingRipplesRef.current ? voiceLevel : 0
    speakingRippleRefs.current.forEach((ripple, index) => {
      if (!ripple) return
      const phase = pulsePhases?.[index] ?? 0
      const expansion = 0.2 + intensity * 0.35
      ripple.style.transform = `scale(${0.9 + phase * expansion})`
      ripple.style.opacity = `${intensity * (0.45 + intensity * 0.4) * (1 - phase)}`
    })
  }, [])

  useEffect(() => {
    const videoEl = videoRef.current
    if (isCameraOn && videoTrack && videoEl) {
      videoEl.muted = true
      videoTrack.attach(videoEl)
      videoEl.play().catch(() => {})
      return () => {
        try {
          videoTrack.detach(videoEl)
        } catch {}
      }
    }
    return undefined
  }, [isCameraOn, videoTrack])

  useEffect(() => {
    if (isExiting) {
      setIsHovered(false)
      setIsTouchActive(false)
      setIsActionMenuOpen(false)
    }
  }, [isExiting])

  useEffect(() => {
    if (!isActionMenuOpen) return undefined
    const closeIfOutside = (event) => {
      if (actionMenuRef.current?.contains(event.target) || actionButtonRef.current?.contains(event.target)) return
      setIsActionMenuOpen(false)
    }
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setIsActionMenuOpen(false)
    }
    document.addEventListener('pointerdown', closeIfOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeIfOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [isActionMenuOpen])

  // Tap outside listener for touch devices (e.g. tablet)
  useEffect(() => {
    if (!isTouchActive) return undefined
    const handleOutsideClick = (event) => {
      if (tileRef.current && !tileRef.current.contains(event.target)) {
        setIsTouchActive(false)
      }
    }
    document.addEventListener('pointerdown', handleOutsideClick)
    return () => document.removeEventListener('pointerdown', handleOutsideClick)
  }, [isTouchActive])

  const handleTileClick = () => {
    // On touch devices without hover, toggle three-dot icon
    if (window.matchMedia?.('(hover: none)').matches || lastPointerTypeRef.current === 'touch') {
      setIsTouchActive((prev) => !prev)
    }
  }

  const showThreeDot = (isHovered || isTouchActive) && canManageActions && !isExiting

  const openActionMenu = (event) => {
    event.stopPropagation()
    if (!canManageActions) return
    setIsActionMenuOpen(true)
  }

  const closeActionMenu = () => setIsActionMenuOpen(false)

  const actionMenu = isActionMenuOpen ? (
    <div className="pointer-events-none absolute inset-0 z-[60] flex items-center justify-center p-2">
      <div
        ref={actionMenuRef}
        role="menu"
        className="pointer-events-auto w-full max-w-[156px] overflow-y-auto rounded-lg border border-[var(--hb-on-bg-disabled)] bg-[var(--hb-bg-100)] shadow-2xl animate-fadeIn"
        style={{ maxHeight: 'calc(100% - 1rem)' }}
        onClick={(event) => event.stopPropagation()}
      >
          {viewerRole === 'owner' && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                closeActionMenu()
                if (role === 'admin') onDemoteMember(member)
                else onPromoteMember(member)
              }}
              className="flex w-full cursor-pointer items-center p-1 text-left font-plein text-sm leading-4 font-medium text-[var(--hb-on-bg-primary)] transition-colors hover:bg-[var(--hb-bg-screen)]"
            >
              {role === 'admin' ? 'Demote to member' : 'Promote to admin'}
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              closeActionMenu()
              onRemoveMember(member)
            }}
            className="flex w-full cursor-pointer items-center p-1 text-left font-plein text-sm leading-4 font-medium text-[var(--hb-red)] transition-colors hover:bg-[var(--hb-bg-screen)]"
          >
            Remove the user
          </button>
      </div>
    </div>
  ) : null

  const qualityLevel = connectionQuality === ConnectionQuality.Excellent
    ? 3
    : connectionQuality === ConnectionQuality.Good
      ? 2
      : connectionQuality === ConnectionQuality.Poor
        ? 1
        : 0

  return (
    <div
      ref={tileRef}
      className="room-member-avatar-tile group relative flex h-full w-full flex-col items-center justify-center rounded-2xl overflow-hidden border border-[var(--hb-on-bg-highlight)] hover:border-[var(--hb-on-bg-disabled)] shadow-lg shadow-black/40 transition-[border-color,box-shadow] duration-500 cursor-default select-none bg-[var(--hb-bg-200)]"
      onPointerDown={(event) => {
        lastPointerTypeRef.current = event.pointerType
      }}
      onMouseEnter={() => {
        if (window.matchMedia?.('(hover: hover)').matches) {
          setIsHovered(true)
        }
      }}
      onMouseLeave={() => {
        setIsHovered(false)
      }}
      onClick={handleTileClick}
    >
      {/* Base Neutral Theme Layer (prevents layout shift / flash during extraction) */}
      <div
        className="absolute inset-0 rounded-2xl pointer-events-none"
        style={{
          background: NEUTRAL_TILE_GRADIENT,
        }}
      />

      {/* Avatar-extracted Soft Gradient Layer (animated smooth cross-fade) */}
      <div
        className="absolute inset-0 rounded-2xl pointer-events-none transition-opacity duration-700 ease-in-out"
        style={{
          opacity: avatarGradient ? 1 : 0,
          background: avatarGradient || 'transparent',
        }}
      />

      {/* Live Video Feed (Camera ON) */}
      {isCameraOn && videoTrack && (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="absolute inset-0 h-full w-full object-cover rounded-2xl z-10"
          style={isLocal ? { transform: 'scaleX(-1)' } : undefined}
        />
      )}

      {/* Top Left: Owner / Admin Badge */}
      {!isActionMenuOpen && (
        <div className="absolute top-2 left-2.5 z-20 pointer-events-none flex items-center">
          <MemberRoleMarker role={role} inTile />
        </div>
      )}

      {/* Top Right: Connection Quality Signal Bars */}
      {!isActionMenuOpen && (
        <div className="absolute top-2 right-2 z-20 flex items-center pointer-events-none">
          {hasParticipant && qualityLevel > 0 && (
            <SignalBars
              qualityLevel={qualityLevel}
              connectionQuality={connectionQuality}
            />
          )}
        </div>
      )}

      {/* Center: Three-dot Action Button on Hover / Touch (Over Avatar Circle) */}
      <div className="absolute inset-0 z-30 flex items-center justify-center pointer-events-none">
        {canManageActions && (
          <button
            ref={actionButtonRef}
            type="button"
            onClick={openActionMenu}
            aria-label="Participant options"
            aria-haspopup="menu"
            aria-expanded={isActionMenuOpen}
            className={`flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-[var(--hb-on-bg-primary)] shadow-md backdrop-blur-xs transition-all duration-200 hover:bg-black/80 hover:scale-105 active:scale-90 cursor-pointer ${
              showThreeDot || isActionMenuOpen
                ? 'opacity-100 scale-100 pointer-events-auto'
                : 'opacity-0 scale-90 pointer-events-none'
            }`}
          >
            <MoreVertical className="h-4 w-4 drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]" />
          </button>
        )}
      </div>
      {actionMenu}

      {/* Centered Circular Avatar (Camera OFF) */}
      {(!isCameraOn || !videoTrack) && (
        <div className="relative z-10 flex h-[50%] aspect-square items-center justify-center">
          {/* Concentric Expanding Ripple Waves when Mic is ON & Speaking */}
          {!isCameraOn && (
            <>
              <span ref={setFirstSpeakingRippleRef} className="speaking-ripple border-[var(--hb-purple)]" />
              <span ref={setSecondSpeakingRippleRef} className="speaking-ripple border-[var(--hb-purple)]" />
            </>
          )}

          <div
            className={`relative flex h-full w-full items-center justify-center rounded-full shadow-md overflow-hidden bg-[var(--hb-bg-300)] transition-all duration-300 ${
              isMicOn && isSpeaking ? 'ring-2 ring-[var(--hb-purple)] ring-offset-2 ring-offset-[var(--hb-bg-300)]' : ''
            }`}
          >
            <Avatar
              src={member?.avatar}
              alt={name}
              className="h-full w-full rounded-full object-cover"
              measureLayoutWidth
            />
          </div>
        </div>
      )}

      {/* Bottom Left: Name Label */}
      <div className="absolute bottom-2 left-2.5 right-10 z-20 flex items-center min-w-0 pointer-events-none">
        <span className="room-member-avatar-name truncate text-[11px] sm:text-xs font-medium text-[var(--hb-on-bg-primary)] drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] font-sans select-none tracking-tight">
          <span className="font-semibold text-[var(--hb-on-bg-primary)]">{name}</span>
        </span>
      </div>

      {/* Bottom Right: Mic Status or Voice Visualizer */}
      <div className="absolute bottom-2 right-2.5 z-20 flex items-center pointer-events-none">
        {isMicOn ? (
          // Mic ON: Google Meet-style 3 vertical rounded bars (resting dots when silent, expanding up/down when speaking)
          <VoiceVisualizer
            audioTrack={audioTrack}
            participant={participant}
            isSpeaking={isSpeaking}
            isMicOn={isMicOn}
            onVoiceLevel={handleVoiceLevel}
          />
        ) : (
          // Mic OFF: Muted mic icon sitting directly on card background (no circle or filled backdrop)
          <div
            className="room-member-avatar-mic-status flex items-center justify-center text-[var(--hb-red)] drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)] filter"
            title="Microphone muted"
            aria-label="Microphone muted"
          >
            <MicOff className="h-3.5 w-3.5" />
          </div>
        )}
      </div>
    </div>
  )
})

