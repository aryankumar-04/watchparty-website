import React, { memo, useEffect, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import Avatar from '../common/Avatar'
import {
  getRoomMemberRole,
  MemberRoleMarker,
  RoomMemberTransition,
  useRoomMemberTransitions,
} from './RoomMemberAvatar'

const MemberListRow = memo(function MemberListRow({
  member,
  role,
  isExiting,
  exitId,
  onExitEnd,
}) {
  const name = member?.name || member?.username || 'User'
  const username = member?.username ? `@${member.username.replace(/^@/, '')}` : 'Username unavailable'
  const roleLabel = role === 'owner' ? 'Owner / Admin' : role === 'controller' ? 'Controller' : null

  return (
    <li className="rounded-lg transition-colors hover:bg-white/[0.05]">
      <RoomMemberTransition
        isExiting={isExiting}
        exitId={exitId}
        onExitEnd={onExitEnd}
        className="flex items-center gap-3 px-3 py-2.5"
      >
        <span className="relative h-11 w-11 shrink-0 overflow-visible">
          <span className="block h-11 w-11 overflow-hidden rounded-full border border-white/10">
            <Avatar
              src={member?.avatar}
              alt={name}
              className="h-full w-full rounded-full object-cover"
            />
          </span>
          <MemberRoleMarker role={role} compact />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <span className="truncate font-lato text-sm font-semibold text-white">{name}</span>
            {roleLabel && (
              <span className={`rounded-full border px-2 py-0.5 font-lato text-[10px] font-semibold leading-none ${
                role === 'owner'
                  ? 'border-[#a888ff]/40 bg-[#a888ff] text-black'
                  : 'border-[#57c95c]/40 bg-[#57c95c]/10 text-[#57c95c]'
              }`}>
                {roleLabel}
              </span>
            )}
          </span>
          <span className="truncate font-lato text-xs text-white/55">{username}</span>
        </span>
      </RoomMemberTransition>
    </li>
  )
})

export function MobileRoomMembersMenu({
  children,
  onOpenMembers,
  canManageSlowMode = false,
  slowModeIntervalMs = 2000,
  onSlowModeChange = () => {},
}) {
  const [isOpen, setIsOpen] = React.useState(false)
  const menuRef = React.useRef(null)

  useEffect(() => {
    if (!isOpen) return undefined
    const closeIfOutside = (event) => {
      if (!menuRef.current?.contains(event.target)) setIsOpen(false)
    }
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setIsOpen(false)
    }
    document.addEventListener('pointerdown', closeIfOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeIfOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [isOpen])

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        onClick={() => setIsOpen((current) => !current)}
        className="w-8 h-10 flex items-center justify-center hover:text-white rounded-lg hover:bg-white/[0.08] transition-colors cursor-pointer"
        title="Room settings"
        aria-label="Room settings"
        aria-haspopup="menu"
        aria-expanded={isOpen}
      >
        {children}
      </button>
      {isOpen && (
        <div
          role="menu"
          className="absolute right-0 top-full mt-2 min-w-[200px] rounded-[8px] border border-white/10 bg-[#1a1b20] py-1 shadow-2xl animate-fadeIn select-none z-[500]"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setIsOpen(false)
              onOpenMembers()
            }}
            className="flex w-full cursor-pointer items-center justify-between border-none bg-transparent px-3.5 py-2 text-left font-plein text-sm font-medium text-white/80 transition-colors hover:bg-white/[0.08]"
          >
            <span>Members</span>
            <svg className="ml-3 h-4 w-4 shrink-0 fill-current text-white/70" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z" />
            </svg>
          </button>
          {canManageSlowMode && (
            <div className="border-t border-white/[0.08] mt-1 pt-1">
              <div className="px-3.5 py-1.5 font-plein text-[11px] font-semibold uppercase tracking-wide text-white/45">Slow mode</div>
              {[{ intervalMs: 2000, label: '0.5 messages / second' }, { intervalMs: 3334, label: '0.3 messages / second' }, { intervalMs: 5000, label: '0.2 messages / second' }].map((option) => (
                <button
                  key={option.intervalMs}
                  type="button"
                  role="menuitemradio"
                  aria-checked={slowModeIntervalMs === option.intervalMs}
                  onClick={() => {
                    setIsOpen(false)
                    onSlowModeChange(option.intervalMs)
                  }}
                  className={`flex w-full cursor-pointer items-center justify-between border-none bg-transparent px-3.5 py-2 text-left font-plein text-sm font-medium transition-colors hover:bg-white/[0.08] ${slowModeIntervalMs === option.intervalMs ? 'text-[#a888ff]' : 'text-white/80'}`}
                >
                  <span>{option.label}</span>
                  {slowModeIntervalMs === option.intervalMs && <span aria-hidden="true" className="ml-3 text-[#a888ff]">✓</span>}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export function RoomMembersSheet({
  members = [],
  ownerUid,
  ownerUsername,
  controllers = [],
  onClose,
}) {
  const { slots: memberSlots, finishExit } = useRoomMemberTransitions(members)
  const orderedMembers = useMemo(() => memberSlots
    .map(({ member, isExiting, exitId }) => ({
      member,
      isExiting,
      exitId,
      role: getRoomMemberRole(member, { ownerUid, ownerUsername, controllers }),
    }))
    .sort((left, right) => {
      const roleOrder = { owner: 0, controller: 1, member: 2 }
      const orderDifference = roleOrder[left.role] - roleOrder[right.role]
      if (orderDifference !== 0) return orderDifference
      const joinedDifference = (Number(left.member?.joinedAt) || 0) - (Number(right.member?.joinedAt) || 0)
      if (joinedDifference !== 0) return joinedDifference
      return 0
    }), [memberSlots, ownerUid, ownerUsername, controllers])

  useEffect(() => {
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [onClose])

  if (typeof document === 'undefined') return null

  return createPortal(
    <div
      className="fixed inset-0 z-[1200] flex items-end justify-center bg-black/70 sm:items-center"
      style={{
        paddingTop: 'max(env(safe-area-inset-top, 0px), 0.75rem)',
        paddingRight: 'max(env(safe-area-inset-right, 0px), 0.75rem)',
        paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 0.75rem)',
        paddingLeft: 'max(env(safe-area-inset-left, 0px), 0.75rem)',
      }}
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="room-members-title"
        className="flex max-h-full min-h-0 w-full max-w-lg flex-col overflow-hidden rounded-t-xl border border-white/10 bg-[#1e1f25] shadow-2xl animate-fadeIn sm:rounded-xl"
        style={{ maxHeight: 'calc(100dvh - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px) - 1.5rem)' }}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex shrink-0 items-center justify-between border-b border-white/[0.08] px-4 py-3">
          <h2 id="room-members-title" className="font-lato text-base font-semibold text-white">
            Members ({members.length})
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-white/70 transition-colors hover:bg-white/[0.08] hover:text-white"
            aria-label="Close members"
            title="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </header>
        <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain p-2">
          {orderedMembers.map(({ member, role, isExiting, exitId }) => (
            <MemberListRow
              key={member.uid}
              member={member}
              role={role}
              isExiting={isExiting}
              exitId={exitId}
              onExitEnd={finishExit}
            />
          ))}
          {orderedMembers.length === 0 && (
            <li className="px-3 py-8 text-center font-lato text-sm text-white/55">No members online.</li>
          )}
        </ul>
      </section>
    </div>,
    document.body
  )
}