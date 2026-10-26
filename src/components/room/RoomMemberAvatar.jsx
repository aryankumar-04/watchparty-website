import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Avatar from '../common/Avatar'
import { SidebarTooltip } from '../common/AppSidebar'
import { subscribeStatus } from '../../services/presenceService'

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
  isExiting = false,
  exitId = null,
  onExitEnd,
  className = '',
}) {
  const transitionRef = useRef(null)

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
        { opacity: 0, transform: 'scale(0.88)' },
      ],
      { duration: 150, easing: 'ease-out', fill: 'forwards' }
    )
    animation.onfinish = () => onExitEnd?.(exitId)
    return () => {
      animation.onfinish = null
      animation.cancel()
    }
  }, [isExiting, exitId, onExitEnd])

  return (
    <div
      ref={transitionRef}
      className={`${className} ${isExiting ? 'pointer-events-none' : 'animate-fadeIn'}`.trim()}
      aria-hidden={isExiting ? 'true' : undefined}
    >
      {children}
    </div>
  )
})

export const MemberRoleMarker = memo(function MemberRoleMarker({ role, compact = false }) {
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
  const triggerRef = useRef(null)
  const tooltipRef = useRef(null)
  const lastPointerTypeRef = useRef(null)
  const [isTooltipOpen, setIsTooltipOpen] = useState(false)
  const [tooltipPosition, setTooltipPosition] = useState(null)
  const role = getRoomMemberRole(member, { ownerUid, ownerUsername, controllers })
  const name = member?.name || member?.username || 'User'
  const roleLabel = role === 'owner' ? 'Owner / Admin' : role === 'controller' ? 'Controller' : 'Member'
  const tooltipId = `room-member-tooltip-${member?.uid || 'unknown'}`
  // Same presence source as the Friends page; the service shares one RTDB
  // session and deduplicates listeners per uid.
  const [presence, setPresence] = useState({ available: false, status: 'unavailable', lastSeen: null })
  useEffect(() => subscribeStatus(member?.uid, setPresence), [member?.uid])
  const isOnline = presence.available && presence.status === 'online'

  useEffect(() => {
    if (isExiting) setIsTooltipOpen(false)
  }, [isExiting])

  useLayoutEffect(() => {
    if (!isTooltipOpen || !triggerRef.current) return
    const rect = triggerRef.current.getBoundingClientRect()
    setTooltipPosition({
      left: rect.left + rect.width / 2,
      top: rect.top > 48 ? rect.top - 8 : rect.bottom + 8,
      transform: rect.top > 48 ? 'translate(-50%, -100%)' : 'translate(-50%, 0)',
    })
  }, [isTooltipOpen, name, roleLabel])

  useLayoutEffect(() => {
    if (!isTooltipOpen || !triggerRef.current || !tooltipRef.current) return
    const triggerRect = triggerRef.current.getBoundingClientRect()
    const tooltipRect = tooltipRef.current.getBoundingClientRect()
    const horizontalMargin = 8
    const minCenter = tooltipRect.width / 2 + horizontalMargin
    const maxCenter = window.innerWidth - tooltipRect.width / 2 - horizontalMargin
    const left = Math.min(Math.max(triggerRect.left + triggerRect.width / 2, minCenter), maxCenter)
    const showAbove = triggerRect.top >= tooltipRect.height + 16 ||
      triggerRect.bottom + tooltipRect.height + 16 > window.innerHeight
    const top = showAbove
      ? Math.max(8, triggerRect.top - tooltipRect.height - 8)
      : triggerRect.bottom + 8
    const transform = 'translateX(-50%)'

    setTooltipPosition((current) => {
      if (
        current &&
        Math.abs(current.left - left) < 0.5 &&
        Math.abs(current.top - top) < 0.5 &&
        current.transform === transform
      ) return current
      return { left, top, transform }
    })
  }, [isTooltipOpen, tooltipPosition])

  useEffect(() => {
    if (!isTooltipOpen) return undefined
    const closeIfOutside = (event) => {
      if (triggerRef.current?.contains(event.target)) return
      setIsTooltipOpen(false)
    }
    const closeOnScroll = () => setIsTooltipOpen(false)
    document.addEventListener('pointerdown', closeIfOutside)
    document.addEventListener('scroll', closeOnScroll, true)
    window.addEventListener('resize', closeOnScroll)
    return () => {
      document.removeEventListener('pointerdown', closeIfOutside)
      document.removeEventListener('scroll', closeOnScroll, true)
      window.removeEventListener('resize', closeOnScroll)
    }
  }, [isTooltipOpen])

  const toggleTouchTooltip = () => setIsTooltipOpen((current) => !current)
  const canHover = () => typeof window !== 'undefined' && window.matchMedia?.('(hover: hover)').matches

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="relative flex h-full w-full shrink-0 cursor-pointer appearance-none items-center justify-center overflow-visible border-0 bg-transparent p-0"
        aria-label={`${name}, ${roleLabel}`}
        aria-describedby={isTooltipOpen ? tooltipId : undefined}
        onPointerDown={(event) => {
          lastPointerTypeRef.current = event.pointerType
        }}
        onPointerEnter={() => {
          if (canHover()) setIsTooltipOpen(true)
        }}
        onPointerLeave={() => {
          if (canHover()) setIsTooltipOpen(false)
        }}
        onPointerUp={(event) => {
          if (event.pointerType === 'touch') toggleTouchTooltip()
        }}
        onClick={(event) => {
          if (event.detail === 0) setIsTooltipOpen(true)
        }}
        onFocus={() => {
          if (lastPointerTypeRef.current !== 'touch') setIsTooltipOpen(true)
        }}
        onBlur={() => {
          lastPointerTypeRef.current = null
          setIsTooltipOpen(false)
        }}
        onKeyDown={() => {
          lastPointerTypeRef.current = 'keyboard'
        }}
      >
        <span className="relative h-full w-full shrink-0 overflow-visible">
          <span className={`block h-full w-full overflow-hidden rounded-full border-2 shadow-xl transition-transform hover:scale-105 ${isOnline ? 'border-emerald-400' : 'border-[#e66868]'}`}>
            <Avatar
              src={member?.avatar}
              alt={name}
              className="h-full w-full rounded-full object-cover"
            />
          </span>
          <MemberRoleMarker role={role} />
        </span>
      </button>
      {isTooltipOpen && tooltipPosition && typeof document !== 'undefined' && createPortal(
        <SidebarTooltip
          id={tooltipId}
          className="room-member-tooltip"
          tooltipRef={tooltipRef}
          style={{
            position: 'fixed',
            left: tooltipPosition.left,
            top: tooltipPosition.top,
            margin: 0,
            opacity: 1,
            visibility: 'visible',
            transform: tooltipPosition.transform,
            zIndex: 1200,
            pointerEvents: 'none',
            maxWidth: 'calc(100vw - 1rem)',
            whiteSpace: 'normal',
          }}
          arrowStyle={{ display: 'none' }}
        >
          <span>{name}</span>
          <span className="mx-1 text-white/40">|</span>
          <span>{roleLabel}</span>
        </SidebarTooltip>,
        document.body
      )}
    </>
  )
})
