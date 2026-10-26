import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { MoreVertical } from 'lucide-react'
import Avatar from '../common/Avatar'
import { useAvatarGradient, NEUTRAL_TILE_GRADIENT } from '../../utils/avatarGradient'

function normalizeUsername(value) {
  return String(value || '').trim().replace(/^@/, '').toLocaleLowerCase()
}

export function getRoomMemberRole(member, { ownerUid, ownerUsername, controllers = [] } = {}) {
  const normalizedMemberUsername = normalizeUsername(member?.username)
  const normalizedOwnerUsername = normalizeUsername(ownerUsername)
  const isOwner = Boolean(
    (ownerUid && member?.uid === ownerUid) ||
    (!ownerUid && normalizedOwnerUsername && normalizedMemberUsername === normalizedOwnerUsername)
  )

  if (isOwner) return 'owner'

  const isController = normalizedMemberUsername && controllers.some(
    (username) => normalizeUsername(username) === normalizedMemberUsername
  )
  return isController ? 'controller' : 'member'
}

export function useRoomMemberTransitions(members) {
  const previousMembersRef = useRef(new Map(members.map((member) => [member.uid, member])))
  const exitSequenceRef = useRef(0)
  const [exitingMembers, setExitingMembers] = useState([])

  useLayoutEffect(() => {
    const currentMembers = new Map(members.map((member) => [member.uid, member]))
    const currentUids = new Set(currentMembers.keys())
    const removedMembers = Array.from(previousMembersRef.current.entries())
      .filter(([uid]) => !currentUids.has(uid))
      .map(([, member]) => member)
    previousMembersRef.current = currentMembers
    const removedEntries = removedMembers.map((member) => ({
      member,
      exitId: ++exitSequenceRef.current,
    }))

    setExitingMembers((current) => {
      const retained = current.filter((entry) => !currentUids.has(entry.member.uid))
      if (!removedEntries.length && retained.length === current.length) return current
      const retainedUids = new Set(retained.map((entry) => entry.member.uid))
      const additions = removedEntries.filter(({ member }) => !retainedUids.has(member.uid))
      return [...retained, ...additions]
    })
  }, [members])

  const slots = useMemo(() => {
    const activeUids = new Set(members.map((member) => member.uid))
    return [
      ...members.map((member) => ({ member, isExiting: false, exitId: null })),
      ...exitingMembers
        .filter(({ member }) => !activeUids.has(member.uid))
        .map(({ member, exitId }) => ({ member, isExiting: true, exitId })),
    ].sort((left, right) => {
      const joinedDifference = (Number(left.member?.joinedAt) || 0) - (Number(right.member?.joinedAt) || 0)
      if (joinedDifference !== 0) return joinedDifference
      return 0
    })
  }, [members, exitingMembers])

  const finishExit = useCallback((exitId) => {
    setExitingMembers((current) => current.filter((entry) => entry.exitId !== exitId))
  }, [])

  return { slots, finishExit }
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
  const isFirstMountRef = useRef(true)

  const handleRef = useCallback(
    (node) => {
      transitionRef.current = node
      if (registerRef && memberUid) {
        registerRef(memberUid, node)
      }
    },
    [registerRef, memberUid]
  )

  useEffect(() => {
    if (!transitionRef.current || isExiting) return
    if (isFirstMountRef.current) {
      isFirstMountRef.current = false
      const node = transitionRef.current
      const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
      if (!reducedMotion && typeof node.animate === 'function') {
        node.animate(
          [
            { opacity: 0, transform: 'scale(0.7)' },
            { opacity: 1, transform: 'scale(1.04)', offset: 0.7 },
            { opacity: 1, transform: 'scale(1)', offset: 1.0 },
          ],
          {
            duration: 320,
            easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
          }
        )
      }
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

    const animation = node.animate(
      [
        { opacity: 1, transform: 'scale(1)' },
        { opacity: 0, transform: 'scale(0.7)' },
      ],
      { duration: 220, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'forwards' }
    )
    animation.onfinish = () => onExitEnd?.(exitId)
    return () => {
      animation.onfinish = null
      animation.cancel()
    }
  }, [isExiting, exitId, onExitEnd])

  return (
    <div
      ref={handleRef}
      className={`${className} ${isExiting ? 'pointer-events-none' : ''}`.trim()}
      aria-hidden={isExiting ? 'true' : undefined}
    >
      {children}
    </div>
  )
})

export const MemberRoleMarker = memo(function MemberRoleMarker({ role, inTile = false, compact = false }) {
  if (inTile) {
    if (role === 'owner') {
      return (
        <span className="inline-flex items-center rounded-full border border-black/20 bg-[#a888ff] px-2 py-0.5 font-plein text-[9px] font-bold uppercase tracking-wider text-black shadow-sm select-none">
          admin
        </span>
      )
    }

    if (role === 'controller') {
      return (
        <span
          className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-black/20 bg-[#57c95c] font-plein text-[9px] font-bold text-black shadow-sm select-none"
          aria-label="Controller"
        >
          C
        </span>
      )
    }

    return null
  }

  const markerFont = compact ? 'font-lato' : 'font-plein'
  if (role === 'owner') {
    return (
      <span
        className={`absolute z-10 rounded-full border border-[#1e1f25] bg-[#a888ff] ${markerFont} font-semibold leading-none text-black shadow ${
          compact ? 'right-0 bottom-0 px-1 py-0.5 text-[8px]' : 'right-0 bottom-0 px-1.5 py-1 text-[9px]'
        }`}
      >
        admin
      </span>
    )
  }

  if (role === 'controller') {
    return (
      <span
        className={`absolute z-10 flex items-center justify-center rounded-full border border-[#1e1f25] bg-[#57c95c] ${markerFont} font-bold text-black shadow ${
          compact ? 'left-0 bottom-0 h-4 w-4 text-[8px]' : 'left-0 bottom-0 h-5 w-5 text-[9px]'
        }`}
        aria-label="Controller"
      >
        C
      </span>
    )
  }

  return null
})

export const RoomMemberAvatar = memo(function RoomMemberAvatar({
  member,
  ownerUid,
  ownerUsername,
  controllers = [],
  isExiting = false,
}) {
  const tileRef = useRef(null)
  const lastPointerTypeRef = useRef(null)
  const [isHovered, setIsHovered] = useState(false)
  const [isTouchActive, setIsTouchActive] = useState(false)

  const role = getRoomMemberRole(member, { ownerUid, ownerUsername, controllers })
  const name = member?.name || member?.username || 'User'
  const avatarGradient = useAvatarGradient(member?.avatar)

  useEffect(() => {
    if (isExiting) {
      setIsHovered(false)
      setIsTouchActive(false)
    }
  }, [isExiting])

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

  const showThreeDot = isHovered || isTouchActive

  return (
    <div
      ref={tileRef}
      className="group relative flex h-full w-full flex-col items-center justify-center rounded-2xl overflow-hidden border border-white/[0.08] hover:border-white/20 shadow-lg shadow-black/40 transition-[border-color,box-shadow] duration-500 cursor-default select-none"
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

      {/* Top Left: Admin / Controller Badge */}
      <div className="absolute top-2 left-2.5 z-20 pointer-events-none flex items-center">
        <MemberRoleMarker role={role} inTile />
      </div>

      {/* Top Right: Three-dot Action Icon (Visual Only) */}
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation()
          // Visual click feedback only
        }}
        aria-label="Participant options"
        className={`absolute top-2 right-2 z-20 flex h-6 w-6 items-center justify-center rounded-full bg-black/40 text-white/80 shadow-sm backdrop-blur-sm transition-all duration-200 hover:bg-black/60 hover:text-white active:scale-85 cursor-pointer ${
          showThreeDot
            ? 'opacity-100 scale-100 pointer-events-auto'
            : 'opacity-0 scale-90 pointer-events-none'
        }`}
      >
        <MoreVertical className="h-3.5 w-3.5" />
      </button>

      {/* Centered Circular Avatar (no outer green/red ring) */}
      <div className="relative z-10 flex h-[50%] aspect-square items-center justify-center rounded-full shadow-md overflow-hidden bg-[#17181c]">
        <Avatar
          src={member?.avatar}
          alt={name}
          className="h-full w-full rounded-full object-cover"
        />
      </div>

      {/* Bottom Left: Name Label */}
      <div className="absolute bottom-2 left-2.5 right-2 z-20 flex items-center min-w-0 pointer-events-none">
        <span className="truncate text-[11px] sm:text-xs font-medium text-white/95 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] font-sans select-none tracking-tight">
          <span className="font-semibold text-white">{name}</span>
        </span>
      </div>
    </div>
  )
})
