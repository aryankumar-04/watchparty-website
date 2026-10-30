import React, { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, MoreVertical, Users, X } from 'lucide-react'
import Avatar from '../common/Avatar'
import {
  getRoomMemberRole,
  RoomMemberTransition,
  useRoomMemberTransitions,
} from './RoomMemberAvatar'

const MEMBER_SYNC_STATUS_META = {
  matched: { label: 'In sync', className: 'border-[var(--hb-green)]/40 bg-[var(--hb-green)]/10 text-[var(--hb-green)]' },
  'not-matched': { label: 'Off sync', className: 'border-[var(--hb-red)]/40 bg-[var(--hb-red)]/10 text-[var(--hb-red)]' },
  pending: { label: 'No file', className: 'border-[var(--hb-on-bg-disabled)] bg-[var(--hb-bg-screen)] text-[var(--hb-on-bg-tertiary)]' },
}

const MemberListRow = memo(function MemberListRow({
  member,
  avatar,
  role,
  canManage = false,
  isManageOpen = false,
  isSelected = false,
  syncStatus = null,
  showSyncStatus = false,
  isExiting,
  exitId,
  onExitEnd,
  onSelect,
  onManage,
}) {
  const name = member?.name || member?.username || 'User'
  const username = member?.username ? `@${member.username.replace(/^@/, '')}` : 'Username unavailable'
  const roleLabel = role === 'owner' ? 'Owner' : role === 'admin' ? 'Admin' : null
  const syncMeta = showSyncStatus ? MEMBER_SYNC_STATUS_META[syncStatus] || MEMBER_SYNC_STATUS_META.pending : null

  return (
    <li
      className={`rounded-xl border transition-colors ${isSelected
        ? 'border-[var(--hb-purple)] bg-[var(--hb-purple)]/[0.08]'
        : 'border-[var(--hb-on-bg-highlight)] bg-white/[0.025] hover:border-[var(--hb-on-bg-disabled)] hover:bg-[var(--hb-bg-screen)]'}`}
    >
      <RoomMemberTransition
        isExiting={isExiting}
        exitId={exitId}
        onExitEnd={onExitEnd}
        className="w-full rounded-xl"
      >
        <div className="flex min-h-[104px] w-full min-w-0 flex-nowrap items-center gap-2.5 rounded-xl px-3 py-3">
          <button
            type="button"
            onClick={() => onSelect?.(member)}
            aria-pressed={isSelected}
            aria-label={`Select ${name}`}
            className="flex min-w-0 flex-1 items-center gap-2.5 self-stretch text-left"
          >
            <span className={`h-[52px] w-[52px] shrink-0 rounded-full border-2 p-[2px] transition-colors ${isSelected ? 'border-[var(--hb-purple)]' : 'border-[var(--hb-on-bg-disabled)]'}`}>
              {avatar ? (
                <Avatar
                  src={avatar}
                  alt={name}
                  className="h-full w-full rounded-full object-cover"
                  measureLayoutWidth
                />
              ) : (
                <span className="flex h-full w-full items-center justify-center rounded-full bg-[var(--hb-bg-100)] font-lato text-lg font-semibold text-[var(--hb-on-bg-primary)]" aria-hidden="true">
                  {name.trim().slice(0, 1).toUpperCase() || '?'}
                </span>
              )}
            </span>
            <span className="flex min-w-0 flex-1 flex-col items-start justify-center self-stretch">
              <span className="max-w-full truncate font-lato text-base font-semibold text-[var(--hb-on-bg-primary)]">{name}</span>
              <span className="max-w-full truncate font-lato text-sm text-[var(--hb-on-bg-secondary)]">{username}</span>
              <span className="mt-1.5 flex min-w-0 flex-wrap items-center gap-1.5">
                {roleLabel && (
                  <span className="rounded-full border border-[var(--hb-purple)]/40 bg-[var(--hb-purple)] px-2 py-0.5 font-lato text-[10px] font-semibold leading-none text-[var(--hb-on-accent)]">
                    {roleLabel}
                  </span>
                )}
                {syncMeta && (
                  <span className={`rounded-full border px-2 py-0.5 font-lato text-[10px] font-semibold leading-none ${syncMeta.className}`}>
                    {syncMeta.label}
                  </span>
                )}
              </span>
            </span>
          </button>
          {canManage && !isExiting && (
            <button
              type="button"
              onClick={(event) => onManage?.(member, event.currentTarget)}
              data-menu-open={isManageOpen ? 'true' : 'false'}
              className="room-member-manage-button ml-auto flex h-9 w-9 shrink-0 self-center cursor-pointer items-center justify-center rounded-full bg-[var(--hb-bg-screen)] text-[var(--hb-on-bg-secondary)] transition-colors hover:bg-[var(--hb-bg-screen-lighten)] hover:text-[var(--hb-on-bg-primary)]"
              aria-label={`Manage ${name}`}
              title={`Manage ${name}`}
            >
              <MoreVertical className="h-5 w-5" />
            </button>
          )}
        </div>
      </RoomMemberTransition>
    </li>
  )
})

export const SLOW_MODE_STEPS = Object.freeze([
  { seconds: 2, label: '2s', description: '2 seconds' },
  { seconds: 5, label: '5s', description: '5 seconds' },
  { seconds: 10, label: '10s', description: '10 seconds' },
  { seconds: 30, label: '30s', description: '30 seconds' },
  { seconds: 60, label: '1m', description: 'minute' },
  { seconds: 300, label: '5m', description: '5 minutes' },
  { seconds: 900, label: '15m', description: '15 minutes' },
  { seconds: 3600, label: '1h', description: 'hour' },
])

export function SlowModeSlider({ slowModeIntervalSeconds = 2, onSlowModeChange = () => {} }) {
  const selectedIndex = Math.max(0, SLOW_MODE_STEPS.findIndex((step) => step.seconds === slowModeIntervalSeconds))
  const [draftIndex, setDraftIndex] = useState(selectedIndex)
  const [isSaving, setIsSaving] = useState(false)
  const draftIndexRef = useRef(selectedIndex)
  const savingRef = useRef(false)

  useEffect(() => {
    draftIndexRef.current = selectedIndex
    setDraftIndex(selectedIndex)
  }, [selectedIndex])

  const updateDraft = (value) => {
    const nextIndex = Math.max(0, Math.min(SLOW_MODE_STEPS.length - 1, Number(value)))
    draftIndexRef.current = nextIndex
    setDraftIndex(nextIndex)
  }
  const commitDraft = async () => {
    const nextIndex = draftIndexRef.current
    const nextStep = SLOW_MODE_STEPS[nextIndex]
    if (!nextStep || nextStep.seconds === slowModeIntervalSeconds || savingRef.current) return
    savingRef.current = true
    setIsSaving(true)
    try {
      const result = await onSlowModeChange(nextStep.seconds)
      if (result === false) throw new Error('Slow mode was not saved.')
    } catch {
      draftIndexRef.current = selectedIndex
      setDraftIndex(selectedIndex)
    } finally {
      savingRef.current = false
      setIsSaving(false)
    }
  }
  const visibleIndex = isSaving ? selectedIndex : draftIndex
  const progress = (visibleIndex / (SLOW_MODE_STEPS.length - 1)) * 100
  const selectedStep = SLOW_MODE_STEPS[visibleIndex]

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-8 gap-0.5">
        {SLOW_MODE_STEPS.map((step, index) => (
          <span
            key={step.seconds}
            className={`text-center font-plein text-[10px] font-semibold leading-none ${index === visibleIndex ? 'text-[var(--hb-purple)]' : 'text-[var(--hb-on-bg-tertiary)]'}`}
          >
            {step.label}
          </span>
        ))}
      </div>
      <div className="relative flex h-6 items-center px-1">
        <div className="absolute left-1 right-1 top-1/2 h-1 -translate-y-1/2 rounded-full bg-[var(--hb-on-bg-disabled)]">
          <span className="absolute inset-y-0 left-0 rounded-full bg-[var(--hb-purple)]" style={{ width: `${progress}%` }} />
        </div>
        <div className="pointer-events-none absolute left-1 right-1 top-1/2 flex -translate-y-1/2 justify-between">
          {SLOW_MODE_STEPS.map((step, index) => (
            <span key={step.seconds} className={`h-2 w-2 rounded-full ${index <= visibleIndex ? 'bg-[var(--hb-purple)]' : 'bg-[var(--hb-on-bg-tertiary)]'}`} />
          ))}
        </div>
        <input
          type="range"
          min="0"
          max={SLOW_MODE_STEPS.length - 1}
          step="1"
          value={visibleIndex}
          onChange={(event) => updateDraft(event.target.value)}
          onPointerUp={() => void commitDraft()}
          onKeyUp={() => void commitDraft()}
          disabled={isSaving}
          aria-label="Slow mode interval"
          aria-valuetext={`1 message every ${selectedStep.description}`}
          aria-busy={isSaving}
          className="relative z-10 h-6 w-full cursor-pointer appearance-none bg-transparent accent-[var(--hb-purple)] disabled:cursor-wait"
        />
      </div>
      <p className="font-plein text-xs text-[var(--hb-on-bg-secondary)]" aria-live="polite">
        1 message every {selectedStep.description}
      </p>
    </div>
  )
}

export function MobileRoomMembersMenu({
  children,
  onOpenMembers,
  onOpenSettings = () => {},
  canManageSlowMode = false,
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
        className="w-8 h-10 flex items-center justify-center hover:text-[var(--hb-on-bg-primary)] rounded-lg hover:bg-[var(--hb-bg-screen)] transition-colors cursor-pointer"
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
          className="absolute right-0 top-full mt-2 min-w-[200px] rounded-[8px] border border-[var(--hb-on-bg-disabled)] bg-[var(--hb-bg-100)] py-1 shadow-2xl animate-fadeIn select-none z-[500]"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setIsOpen(false)
              onOpenMembers()
            }}
            className="flex w-full cursor-pointer items-center justify-between border-none bg-transparent px-3.5 py-2 text-left font-plein text-sm font-medium text-[var(--hb-on-bg-secondary)] transition-colors hover:bg-[var(--hb-bg-screen)]"
          >
            <span>Members</span>
            <svg className="ml-3 h-4 w-4 shrink-0 fill-current text-[var(--hb-on-bg-secondary)]" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z" />
            </svg>
          </button>
          {canManageSlowMode && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setIsOpen(false)
                onOpenSettings()
              }}
              className="flex w-full cursor-pointer items-center justify-between border-none bg-transparent px-3.5 py-2 text-left font-plein text-sm font-medium text-[var(--hb-on-bg-secondary)] transition-colors hover:bg-[var(--hb-bg-screen)]"
            >
              <span>Room settings</span>
              <svg className="ml-3 h-4 w-4 shrink-0 fill-current text-[var(--hb-on-bg-secondary)]" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 00.12-.61l-1.92-3.32a.488.488 0 00-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 00-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 00-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z" />
              </svg>
            </button>
          )}
        </div>
      )}
    </div>
  )
}

export function RoomSettingsSheet({
  slowModeIntervalSeconds = 2,
  onSlowModeChange = () => {},
  onClose,
}) {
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
        aria-labelledby="room-settings-title"
        className="w-full max-w-lg overflow-y-auto rounded-t-xl border border-[var(--hb-on-bg-disabled)] bg-[var(--hb-bg-200)] shadow-2xl animate-fadeIn sm:rounded-xl"
        style={{ maxHeight: 'calc(100dvh - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px) - 1.5rem)' }}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex items-center justify-between border-b border-[var(--hb-on-bg-highlight)] px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-[var(--hb-on-bg-secondary)] transition-colors hover:bg-[var(--hb-bg-screen)] hover:text-[var(--hb-on-bg-primary)]"
              aria-label="Back to room"
              title="Back"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <h2 id="room-settings-title" className="font-lato text-base font-semibold text-[var(--hb-on-bg-primary)]">Slow Mode</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-[var(--hb-on-bg-secondary)] transition-colors hover:bg-[var(--hb-bg-screen)] hover:text-[var(--hb-on-bg-primary)]"
            aria-label="Close room settings"
            title="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </header>
        <div className="px-4 py-5">
          <SlowModeSlider
            slowModeIntervalSeconds={slowModeIntervalSeconds}
            onSlowModeChange={onSlowModeChange}
          />
        </div>
      </section>
    </div>,
    document.body,
  )
}

export function RoomMembersSheet({
  members = [],
  ownerUid,
  admins = [],
  chatProfiles = {},
  viewerUid = null,
  viewerRole = 'member',
  onPromoteMember = () => {},
  onDemoteMember = () => {},
  onRemoveMember = () => {},
  roomFile = null,
  matchStatusByUid = {},
  onClose,
}) {
  const { slots: memberSlots, finishExit } = useRoomMemberTransitions(members)
  const [selectedUid, setSelectedUid] = useState(null)
  const [selectedMember, setSelectedMember] = useState(null)
  const [menuPosition, setMenuPosition] = useState(null)
  const membersPanelRef = useRef(null)
  const menuAnchorRef = useRef(null)
  const menuRef = useRef(null)
  const orderedMembers = useMemo(() => memberSlots
    .map(({ member, isExiting, exitId }) => ({
      member,
      isExiting,
      exitId,
      role: getRoomMemberRole(member, { ownerUid, admins }),
    }))
    .sort((left, right) => {
      const roleOrder = { owner: 0, admin: 1, member: 2 }
      const orderDifference = roleOrder[left.role] - roleOrder[right.role]
      if (orderDifference !== 0) return orderDifference
      const joinedDifference = (Number(left.member?.joinedAt) || 0) - (Number(right.member?.joinedAt) || 0)
      if (joinedDifference !== 0) return joinedDifference
      return 0
    }), [memberSlots, ownerUid, admins])

  useEffect(() => {
    const closeOnOutsidePress = (event) => {
      if (menuRef.current?.contains(event.target) || menuAnchorRef.current?.contains(event.target)) return
      setSelectedMember(null)
    }
    const closeOnEscape = (event) => {
      if (event.key !== 'Escape') return
      if (selectedMember) setSelectedMember(null)
      else onClose()
    }
    document.addEventListener('pointerdown', closeOnOutsidePress)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePress)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [onClose, selectedMember])

  useLayoutEffect(() => {
    if (!selectedMember || !menuAnchorRef.current || !menuRef.current || !membersPanelRef.current) {
      setMenuPosition(null)
      return undefined
    }

    const positionMenu = () => {
      const anchorRect = menuAnchorRef.current?.getBoundingClientRect()
      const menuRect = menuRef.current?.getBoundingClientRect()
      const panelRect = membersPanelRef.current?.getBoundingClientRect()
      if (!anchorRect || !menuRect || !panelRect) return

      const menuWidth = menuRect.width || 176
      const menuHeight = menuRect.height || 72
      const minLeft = Math.max(8, panelRect.left + 8)
      const maxLeft = Math.max(minLeft, Math.min(window.innerWidth - 8, panelRect.right - 8) - menuWidth)
      const leftOfButton = anchorRect.left - menuWidth - 8
      const rightOfButton = anchorRect.right + 8
      const left = leftOfButton >= minLeft
        ? leftOfButton
        : rightOfButton <= maxLeft
          ? rightOfButton
          : maxLeft

      const minTop = Math.max(8, panelRect.top + 8)
      const maxTop = Math.max(minTop, Math.min(window.innerHeight - 8, panelRect.bottom - 8) - menuHeight)
      const centeredTop = anchorRect.top + (anchorRect.height - menuHeight) / 2
      const top = Math.max(minTop, Math.min(centeredTop, maxTop))
      setMenuPosition({ left, top })
    }

    positionMenu()
    window.addEventListener('resize', positionMenu)
    window.addEventListener('scroll', positionMenu, true)
    return () => {
      window.removeEventListener('resize', positionMenu)
      window.removeEventListener('scroll', positionMenu, true)
    }
  }, [selectedMember, viewerRole])

  const canManageMember = (member) => {
    if (!member?.uid || member.uid === viewerUid) return false
    const role = getRoomMemberRole(member, { ownerUid, admins })
    if (role === 'owner') return false
    return viewerRole === 'owner' || (viewerRole === 'admin' && role === 'member')
  }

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
        ref={membersPanelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="room-members-title"
        className="flex max-h-full min-h-0 w-full max-w-lg flex-col overflow-hidden rounded-t-xl border border-[var(--hb-on-bg-disabled)] bg-[var(--hb-bg-200)] shadow-2xl animate-fadeIn sm:rounded-xl"
        style={{ maxHeight: 'calc(100dvh - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px) - 1.5rem)' }}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex shrink-0 items-center justify-between border-b border-[var(--hb-on-bg-highlight)] px-4 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <Users className="h-5 w-5 shrink-0 text-[var(--hb-purple)]" aria-hidden="true" />
            <div className="min-w-0">
              <h2 id="room-members-title" className="font-lato text-base font-semibold text-[var(--hb-on-bg-primary)]">
                Members ({members.length})
              </h2>
              <p className="font-plein text-xs text-[var(--hb-on-bg-secondary)]">People in this room</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-[var(--hb-on-bg-secondary)] transition-colors hover:bg-[var(--hb-bg-screen)] hover:text-[var(--hb-on-bg-primary)]"
            aria-label="Close members"
            title="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </header>
        <ul className="min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain p-3">
          {orderedMembers.map(({ member, role, isExiting, exitId }) => (
            <MemberListRow
              key={member.uid}
              member={member}
              avatar={member?.avatar || chatProfiles[member?.uid]?.avatar}
              role={role}
              canManage={canManageMember(member) && !isExiting}
              isManageOpen={selectedMember?.uid === member?.uid}
              isSelected={selectedUid === member?.uid}
              syncStatus={matchStatusByUid[member.uid]}
              showSyncStatus={Boolean(roomFile)}
              isExiting={isExiting}
              exitId={exitId}
              onExitEnd={finishExit}
              onSelect={(target) => setSelectedUid(target?.uid || null)}
              onManage={(target, button) => {
                if (selectedMember?.uid === target?.uid) {
                  setSelectedMember(null)
                  return
                }
                menuAnchorRef.current = button
                setSelectedMember(target)
              }}
            />
          ))}
          {orderedMembers.length === 0 && (
            <li className="px-3 py-8 text-center font-lato text-sm text-[var(--hb-on-bg-secondary)]">No members online.</li>
          )}
        </ul>
      </section>
      {selectedMember && canManageMember(selectedMember) && (
        <div
          ref={menuRef}
          role="menu"
          className="fixed z-[1300] w-44 max-w-[calc(100vw-1rem)] overflow-hidden rounded-xl border border-[var(--hb-on-bg-disabled)] bg-[var(--hb-bg-100)] p-1 shadow-2xl animate-fadeIn"
          style={{
            left: menuPosition?.left ?? 0,
            top: menuPosition?.top ?? 0,
            visibility: menuPosition ? 'visible' : 'hidden',
          }}
          onClick={(event) => event.stopPropagation()}
        >
          {viewerRole === 'owner' && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const role = getRoomMemberRole(selectedMember, { ownerUid, admins })
                if (role === 'admin') onDemoteMember(selectedMember)
                else onPromoteMember(selectedMember)
                setSelectedMember(null)
              }}
              className="w-full rounded-lg px-3 py-2 text-left font-plein text-sm font-medium text-[var(--hb-on-bg-primary)] transition-colors hover:bg-[var(--hb-bg-screen)]"
            >
              {getRoomMemberRole(selectedMember, { ownerUid, admins }) === 'admin'
                ? 'Demote to member'
                : 'Promote to admin'}
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onRemoveMember(selectedMember)
              setSelectedMember(null)
            }}
            className="w-full rounded-lg px-3 py-2 text-left font-plein text-sm font-medium text-[var(--hb-red)] transition-colors hover:bg-[var(--hb-bg-screen)]"
          >
            Remove the user
          </button>
        </div>
      )}
    </div>,
    document.body
  )
}
