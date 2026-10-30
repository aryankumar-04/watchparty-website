import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import AppSidebar, { SidebarTooltip } from '../components/common/AppSidebar'
import MobileBottomNav from '../components/common/MobileBottomNav'
import Avatar from '../components/common/Avatar'
import { useSettings } from '../context/SettingsContext'
import { useFriends } from '../context/FriendsContext'
import { createCurrentUserFriendCard } from '../services/friendsService'
import { getNetworkMessage, isNetworkError } from '../services/networkUtils'
import { retryPresence, subscribeStatus } from '../services/presenceService'
import {
  Check,
  LoaderCircle,
  MoreVertical,
  Plus,
  UserRoundMinus,
  UserRoundPlus,
  X,
} from 'lucide-react'

function getFriendErrorMessage(error, fallback) {
  if (isNetworkError(error)) return getNetworkMessage(error)

  const code = String(error?.code || '').replace(/^firestore\//, '')
  if (code === 'permission-denied') {
    return 'Access to this friend action was denied. Please refresh and try again.'
  }
  if (code === 'not-found' || error?.message === 'User not found.') {
    return 'User not found.'
  }
  return error?.message || fallback
}

function FriendActionMenu({ actions, busy, onAction, onOpen, label }) {
  const [open, setOpen] = useState(false)
  const menuRef = useRef(null)
  const triggerRef = useRef(null)
  const actionMenuRef = useRef(null)

  useLayoutEffect(() => {
    if (!open) return undefined

    const positionActionMenu = () => {
      const trigger = triggerRef.current
      const actionMenu = actionMenuRef.current
      const mobileNav = document.querySelector('[aria-label="Mobile Navigation Bar"]')
      if (!trigger || !actionMenu) return

      const rootFontSize = Number.parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16
      const spacingUnit = rootFontSize * 0.5
      const isMobile = mobileNav && window.getComputedStyle(mobileNav).display !== 'none'

      const clearPositionStyles = () => {
        actionMenu.style.removeProperty('position')
        actionMenu.style.removeProperty('left')
        actionMenu.style.removeProperty('right')
        actionMenu.style.removeProperty('top')
        actionMenu.style.removeProperty('max-height')
        actionMenu.style.removeProperty('max-width')
        actionMenu.style.removeProperty('overflow-y')
        actionMenu.style.removeProperty('transform')
        actionMenu.style.removeProperty('margin-right')
      }

      if (!isMobile) clearPositionStyles()

      const triggerRect = trigger.getBoundingClientRect()
      const actionMenuRect = actionMenu.getBoundingClientRect()
      const name = menuRef.current?.parentElement?.querySelector('[data-friend-name]')
      const nameRect = name?.getBoundingClientRect()
      const overlapsName = Boolean(nameRect &&
        actionMenuRect.left < nameRect.right &&
        actionMenuRect.right > nameRect.left &&
        actionMenuRect.top < nameRect.bottom &&
        actionMenuRect.bottom > nameRect.top)
      const leavesViewport = actionMenuRect.left < spacingUnit ||
        actionMenuRect.right > window.innerWidth - spacingUnit ||
        actionMenuRect.top < spacingUnit ||
        actionMenuRect.bottom > window.innerHeight - spacingUnit

      if (!isMobile && !overlapsName && !leavesViewport) return

      const visibleBottom = (isMobile ? mobileNav.getBoundingClientRect().top : window.innerHeight) - spacingUnit
      const fitsBelow = visibleBottom - triggerRect.bottom >= actionMenuRect.height + spacingUnit
      const fitsAbove = triggerRect.top >= actionMenuRect.height + spacingUnit * 2

      let top
      if (fitsBelow) {
        top = triggerRect.bottom + spacingUnit
      } else if (fitsAbove) {
        top = triggerRect.top - actionMenuRect.height - spacingUnit
      } else {
        top = Math.max(spacingUnit, Math.min(triggerRect.bottom + spacingUnit, visibleBottom - actionMenuRect.height))
      }

      const left = Math.max(
        spacingUnit,
        Math.min(triggerRect.right - actionMenuRect.width, window.innerWidth - actionMenuRect.width - spacingUnit)
      )
      const maxHeight = Math.max(0, visibleBottom - top - spacingUnit)
      actionMenu.style.position = 'fixed'
      actionMenu.style.left = `${left}px`
      actionMenu.style.right = 'auto'
      actionMenu.style.top = `${top}px`
      actionMenu.style.maxHeight = `${maxHeight}px`
      actionMenu.style.maxWidth = `${Math.max(0, window.innerWidth - spacingUnit * 2)}px`
      actionMenu.style.overflowY = 'auto'
      actionMenu.style.transform = 'none'
      actionMenu.style.marginRight = '0'
    }

    positionActionMenu()
    document.addEventListener('scroll', positionActionMenu, true)
    window.addEventListener('resize', positionActionMenu)
    return () => {
      document.removeEventListener('scroll', positionActionMenu, true)
      window.removeEventListener('resize', positionActionMenu)
    }
  }, [open])

  useEffect(() => {
    if (!open) return undefined

    const handlePointerDown = (event) => {
      if (!menuRef.current?.contains(event.target)) setOpen(false)
    }
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setOpen(false)
    }

    document.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  return (
    <div className="relative shrink-0" ref={menuRef}>
      <button
        type="button"
        onClick={() => {
          const nextOpen = !open
          setOpen(nextOpen)
          if (nextOpen) onOpen?.()
        }}
        className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-purple)] hover:bg-[var(--hb-bg-screen)] transition-colors cursor-pointer"
        ref={triggerRef}
        data-friend-menu-trigger="true"
        aria-label={label}
        aria-expanded={open}
      >
        <MoreVertical className="w-5 h-5" />
      </button>
      {open && (
        <div ref={actionMenuRef} className="fixed right-0 top-full mt-0 md:absolute md:right-full md:top-1/2 md:-translate-y-1/2 md:mr-2 min-w-40 bg-[var(--hb-bg-100)] border border-[var(--hb-on-bg-disabled)] rounded-lg shadow-2xl py-1 z-[100] animate-fadeIn">
          {actions.map((action) => {
            const Icon = action.icon
            return (
              <button
                key={action.label}
                type="button"
                disabled={busy}
                onClick={() => {
                  setOpen(false)
                  onAction(action.onClick)
                }}
                className={`w-full flex items-center justify-between gap-5 px-3 py-2 text-sm text-left transition-colors disabled:opacity-50 disabled:cursor-wait cursor-pointer ${action.tone}`}
              >
                <span>{action.label}</span>
                <Icon className="w-4 h-4 shrink-0" />
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

function formatLastSeen(timestamp) {
  const ageMs = Math.max(0, Date.now() - timestamp)
  const minute = 60 * 1000
  const hour = 60 * minute
  const day = 24 * hour

  if (ageMs < minute) return 'Last seen just now'

  if (ageMs < hour) {
    const minutes = Math.floor(ageMs / minute)
    return `Last seen ${minutes} ${minutes === 1 ? 'minute' : 'minutes'} ago`
  }

  if (ageMs < day) {
    const hours = Math.floor(ageMs / hour)
    return `Last seen ${hours} ${hours === 1 ? 'hour' : 'hours'} ago`
  }

  if (ageMs < 2 * day) {
    const time = new Date(timestamp).toLocaleTimeString(undefined, {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    })
    return `Last seen yesterday at ${time}`
  }

  const days = Math.floor(ageMs / day)
  if (days < 7) return `Last seen ${days} days ago`
  if (days < 28) {
    const weeks = Math.floor(days / 7)
    return `Last seen ${weeks} ${weeks === 1 ? 'week' : 'weeks'} ago`
  }
  if (days < 365) {
    const months = Math.min(11, Math.max(1, Math.floor(days / 30)))
    return `Last seen ${months} ${months === 1 ? 'month' : 'months'} ago`
  }

  const years = Math.max(1, Math.floor(days / 365))
  return `Last seen ${years} ${years === 1 ? 'year' : 'years'} ago`
}

function FriendAvatar({
  uid,
  rowId,
  src,
  name,
  tooltipOpenId,
  onTooltipOpen,
  onTooltipClose,
}) {
  const [presence, setPresence] = useState({ available: false, status: 'unavailable', lastSeen: null })
  const [tooltipText, setTooltipText] = useState('')
  const triggerRef = useRef(null)
  const tooltipRef = useRef(null)
  const rowSpacingRef = useRef(null)
  const tooltipId = `friend-last-seen-${rowId}`
  const isOpen = tooltipOpenId === rowId
  const canShowTooltip = presence.available && presence.status === 'offline' && presence.lastSeen !== null

  useEffect(() => subscribeStatus(uid, setPresence), [uid])

  useEffect(() => {
    if (isOpen && !canShowTooltip) onTooltipClose(rowId)
  }, [canShowTooltip, isOpen, onTooltipClose, rowId])

  const openTooltip = () => {
    if (!canShowTooltip || isOpen) return
    setTooltipText(formatLastSeen(presence.lastSeen))
    onTooltipOpen(rowId)
  }

  const toggleTouchTooltip = () => {
    if (!canShowTooltip) return
    if (isOpen) onTooltipClose(rowId)
    else openTooltip()
  }

  useEffect(() => {
    if (!isOpen) return undefined

    const closeIfOutside = (event) => {
      if (triggerRef.current?.contains(event.target) || tooltipRef.current?.contains(event.target)) return
      onTooltipClose(rowId)
    }
    const closeOnScroll = () => onTooltipClose(rowId)

    document.addEventListener('pointerdown', closeIfOutside)
    window.addEventListener('scroll', closeOnScroll, true)
    return () => {
      document.removeEventListener('pointerdown', closeIfOutside)
      window.removeEventListener('scroll', closeOnScroll, true)
    }
  }, [isOpen, onTooltipClose, rowId])

  useLayoutEffect(() => {
    if (!isOpen || !tooltipRef.current || !triggerRef.current) return undefined

    const positionTooltip = () => {
      const trigger = triggerRef.current
      const tooltip = tooltipRef.current
      if (!trigger || !tooltip) return

      const row = trigger.closest('[data-friend-row]')
      const nameElement = row?.querySelector('[data-friend-name]')
      const subtextElement = row?.querySelector('[data-friend-subtext]')
      const menu = row?.querySelector('[data-friend-menu-trigger]')
      const mobileNav = document.querySelector('[aria-label="Mobile Navigation Bar"]')
      const rootFontSize = Number.parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16
      const spacing = rootFontSize * 0.5
      const avatarRect = trigger.getBoundingClientRect()
      const nameRect = nameElement?.getBoundingClientRect()
      const subtextRect = subtextElement?.getBoundingClientRect()
      const menuRect = menu?.getBoundingClientRect()
      const textBottom = Math.max(nameRect?.bottom || avatarRect.bottom, subtextRect?.bottom || 0)
      const visibleBottom = mobileNav && window.getComputedStyle(mobileNav).display !== 'none'
        ? mobileNav.getBoundingClientRect().top - spacing
        : window.innerHeight - spacing
      const left = Math.max(spacing, Math.min(avatarRect.right + spacing, window.innerWidth - spacing))
      const menuLimit = menuRect ? menuRect.left - spacing : window.innerWidth - spacing
      let maxWidth = Math.max(0, Math.min(window.innerWidth - left - spacing, menuLimit - left))
      let top = textBottom + spacing

      tooltip.style.maxWidth = 'none'
      tooltip.style.whiteSpace = 'nowrap'
      const naturalWidth = tooltip.getBoundingClientRect().width
      tooltip.style.whiteSpace = 'normal'

      if (maxWidth < naturalWidth && menuRect) {
        maxWidth = Math.max(0, window.innerWidth - left - spacing)
        top = Math.max(top, menuRect.bottom + spacing)
      }

      tooltip.style.position = 'fixed'
      tooltip.style.left = `${left}px`
      tooltip.style.right = 'auto'
      tooltip.style.top = `${top}px`
      tooltip.style.margin = '0'
      tooltip.style.maxWidth = `${maxWidth}px`
      tooltip.style.maxHeight = `${Math.max(0, visibleBottom - top)}px`
      tooltip.style.whiteSpace = 'normal'
      tooltip.style.overflow = 'auto'
      tooltip.style.transform = 'none'
      tooltip.style.zIndex = '1200'
      tooltip.style.pointerEvents = 'none'

      const tooltipRect = tooltip.getBoundingClientRect()
      const clampedTop = Math.max(spacing, Math.min(top, visibleBottom - tooltipRect.height))
      tooltip.style.top = `${clampedTop}px`
      tooltip.style.maxHeight = `${Math.max(0, visibleBottom - clampedTop)}px`

      const positionedTooltipRect = tooltip.getBoundingClientRect()
      const arrowY = Math.max(0, Math.min(positionedTooltipRect.height, avatarRect.bottom - clampedTop - spacing / 2))
      const arrow = tooltip.querySelector('.sidebar-tooltip-arrow')
      if (arrow) {
        arrow.style.top = `${arrowY}px`
        arrow.style.transform = 'translateY(-50%)'
      }

      if (row) {
        if (!rowSpacingRef.current || rowSpacingRef.current.row !== row) {
          rowSpacingRef.current = {
            row,
            inlineMarginBottom: row.style.marginBottom,
            computedMarginBottom: Number.parseFloat(window.getComputedStyle(row).marginBottom) || 0,
          }
        }
        const rowRect = row.getBoundingClientRect()
        const tooltipBottom = clampedTop + positionedTooltipRect.height
        const extraSpace = Math.max(0, tooltipBottom + spacing - rowRect.bottom)
        row.style.marginBottom = `${Math.max(rowSpacingRef.current.computedMarginBottom, extraSpace)}px`
      }
    }

    positionTooltip()
    window.addEventListener('resize', positionTooltip)
    return () => {
      window.removeEventListener('resize', positionTooltip)
      if (rowSpacingRef.current) {
        rowSpacingRef.current.row.style.marginBottom = rowSpacingRef.current.inlineMarginBottom
        rowSpacingRef.current = null
      }
      if (tooltipRef.current) {
        tooltipRef.current.style.removeProperty('left')
        tooltipRef.current.style.removeProperty('right')
        tooltipRef.current.style.removeProperty('top')
        tooltipRef.current.style.removeProperty('margin')
        tooltipRef.current.style.removeProperty('max-width')
        tooltipRef.current.style.removeProperty('max-height')
        tooltipRef.current.style.removeProperty('white-space')
        tooltipRef.current.style.removeProperty('overflow')
        tooltipRef.current.style.removeProperty('transform')
        tooltipRef.current.style.removeProperty('z-index')
        tooltipRef.current.style.removeProperty('pointer-events')
      }
    }
  }, [isOpen])

  return (
    <>
      <button
        type="button"
        ref={triggerRef}
        className="friend-last-seen-trigger relative flex shrink-0 cursor-pointer appearance-none border-0 bg-transparent p-0"
        aria-label={name || 'Friend'}
        aria-describedby={isOpen ? tooltipId : undefined}
        onMouseEnter={() => {
          if (window.matchMedia?.('(hover: hover)').matches) openTooltip()
        }}
        onMouseLeave={() => {
          if (window.matchMedia?.('(hover: hover)').matches) onTooltipClose(rowId)
        }}
        onPointerUp={(event) => {
          if (event.pointerType === 'touch') toggleTouchTooltip()
        }}
        onClick={(event) => {
          if (event.detail === 0) toggleTouchTooltip()
        }}
      >
        <Avatar
          src={src}
          alt={name || 'Friend'}
          presenceStatus={presence.available ? presence.status : null}
          className="w-16 h-16 rounded-full object-cover border border-[var(--hb-on-bg-disabled)] shrink-0"
        />
      </button>
      {isOpen && canShowTooltip && createPortal(
        <SidebarTooltip
          id={tooltipId}
          className="friend-last-seen-tooltip"
          tooltipRef={tooltipRef}
          style={{
            position: 'fixed',
            left: 0,
            top: 0,
            pointerEvents: 'none',
            opacity: 1,
            visibility: 'visible',
            transform: 'none',
          }}
        >
          {tooltipText}
        </SidebarTooltip>,
        document.body
      )}
    </>
  )
}

export default function FriendsView() {
  const { username, tag, user, displayName, profile, avatarSrc } = useSettings()
  const {
    friends,
    incoming,
    outgoing,
    loading,
    refreshing,
    listenerError,
    refresh,
    sendRequest,
    acceptRequest,
    rejectRequest,
    cancelRequest,
    dismissRejected,
    removeFriend,
  } = useFriends()

  const [activeTab, setActiveTab] = useState('all')
  const [showAddModal, setShowAddModal] = useState(false)
  const [friendUsername, setFriendUsername] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [copyFeedback, setCopyFeedback] = useState(false)
  const [busyAction, setBusyAction] = useState('')
  const [tooltipOpenId, setTooltipOpenId] = useState(null)
  const [toast, setToast] = useState(null)
  const toastTimerRef = useRef(null)
  const showToastRef = useRef(null)

  const pendingCount = incoming.length + outgoing.length
  const sender = useMemo(() => {
    const resolvedProfile = { ...(profile || {}), photoURL: avatarSrc }
    const resolvedUser = user ? { ...user, photoURL: avatarSrc } : user
    return createCurrentUserFriendCard({
      uid: user?.uid,
      username,
      displayName,
      profile: resolvedProfile,
      user: resolvedUser,
    })
  }, [user, username, displayName, profile, avatarSrc])

  const closeToast = () => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = null
    setToast(null)
  }

  const showToast = (nextToast) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    setToast(nextToast)
    toastTimerRef.current = setTimeout(() => setToast(null), 6000)
  }
  showToastRef.current = showToast

  useEffect(() => () => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
  }, [])

  useEffect(() => {
    if (!listenerError) return
    showToastRef.current?.({
      type: 'error',
      title: 'Could not load friends',
      message: getFriendErrorMessage(listenerError, 'Please refresh and try again.'),
    })
  }, [listenerError])

  useEffect(() => {
    if (!showAddModal) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setShowAddModal(false)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [showAddModal])

  const handleShare = async () => {
    const inviteParam = tag ? tag.replace('#', '') : (username || 'user')
    const inviteUrl = `${window.location.origin}/friends?invite=${inviteParam}`
    try {
      await navigator.clipboard?.writeText(inviteUrl)
      setCopyFeedback(true)
      setTimeout(() => setCopyFeedback(false), 2000)
    } catch {
      showToast({ type: 'error', title: 'Could not copy invite link', message: 'Please try again.' })
    }
  }

  const handleSendFriendRequest = async (event) => {
    event.preventDefault()
    if (!friendUsername.trim() || isSubmitting) return
    setIsSubmitting(true)

    try {
      const result = await sendRequest(friendUsername, sender)
      const receiverUsername = result.outgoing.toUsername
      setShowAddModal(false)
      setFriendUsername('')
      showToast({
        type: 'success',
        title: 'Sent friend request!',
        message: `A friend request has been sent to ${receiverUsername}.`,
      })
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Could not send friend request',
        message: getFriendErrorMessage(err, 'Please try again.'),
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  const runAction = async (key, action, successMessage) => {
    if (busyAction) return
    setBusyAction(key)
    try {
      await action()
      if (successMessage) showToast({ type: 'success', title: successMessage, message: '' })
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Friend update failed',
        message: getFriendErrorMessage(err, 'Please try again.'),
      })
    } finally {
      setBusyAction('')
    }
  }

  const runRefresh = async () => {
    void retryPresence()
    try {
      await refresh()
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Could not refresh friends',
        message: getFriendErrorMessage(err, 'Please try again.'),
      })
    }
  }

  const actionFor = (kind, id, action, message) => () =>
    runAction(`${kind}:${id}`, action, message)

  const closeFriendTooltip = (id) => {
    setTooltipOpenId((current) => (current === id ? null : current))
  }

  return (
    <div className="flex h-[100dvh] md:h-auto md:min-h-screen overflow-hidden md:overflow-visible bg-[var(--hb-bg-300)] text-[var(--hb-on-bg-primary)] font-lato">
      <AppSidebar />

      <div className="flex-1 flex flex-col min-h-0 md:min-h-screen overflow-hidden md:overflow-visible w-full pb-[calc(3.5rem+env(safe-area-inset-bottom,0px))] md:pb-0 bg-[var(--hb-bg-300)]">
        <header className="hidden md:flex items-center justify-between h-[72px] px-6 bg-[var(--hb-bg-300)] z-[150] flex-shrink-0">
          <h1 className="font-lato font-bold text-[20px] text-[var(--hb-on-bg-primary)] tracking-normal">Friends</h1>
          <div className="flex items-center">
            <button
              type="button"
              onClick={handleShare}
              className="flex items-center h-[38px] px-2.5 text-[var(--hb-purple)] hover:text-[var(--hb-purple-lighten)] text-[16px] font-semibold rounded-[4px] border border-[var(--hb-on-bg-disabled)] hover:border-[var(--hb-purple)]/40 focus:border-[var(--hb-purple)]/60 focus:outline-none transition-colors cursor-pointer bg-transparent mr-1"
              title="Share invite link"
            >
              {copyFeedback ? (
                <Check className="w-6 h-6 mr-1.5 text-emerald-400" />
              ) : (
                <svg className="w-6 h-6 mr-1.5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7 0-.24-.04-.47-.09-.7l7.05-4.11a2.987 2.987 0 004.161-.069A3 3 0 1015 5c0 .24.04.47.09.7L8.04 9.81a2.987 2.987 0 00-4.161.069A3 3 0 106 15c.79 0 1.5-.31 2.04-.81l7.12 4.15c-.05.21-.08.43-.08.66 0 1.61 1.31 2.91 2.92 2.91a2.915 2.915 0 100-5.83z" />
                </svg>
              )}
              <span>{copyFeedback ? 'Copied Link' : 'Share'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="mx-1.5 pl-3 pr-3.5 h-[38px] bg-[var(--hb-purple)] hover:bg-[var(--hb-purple-lighten)] text-[var(--hb-on-accent)] font-semibold rounded-[4px] text-[16px] flex items-center justify-center transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-6 h-6 mr-0.5" />
              <span>Add Friend</span>
            </button>
            <Link
              to="/settings/subscription"
              title="Upgrade to Premium"
              className="mx-1.5 pl-2 pr-3.5 h-[38px] bg-[var(--hb-purple)] hover:bg-[var(--hb-purple-lighten)] text-[var(--hb-on-accent)] font-semibold rounded-[4px] text-[16px] flex items-center justify-center transition-colors cursor-pointer whitespace-nowrap"
            >
              <svg className="w-6 h-6 mr-0.5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.62L12 2 9.19 8.62 2 9.24l5.45 4.73L5.82 21 12 17.27z" />
              </svg>
              <span>Upgrade to Premium</span>
            </Link>
          </div>
        </header>

        <header className="flex md:hidden items-center justify-between h-14 px-4 bg-[var(--hb-bg-200)] flex-shrink-0">
          <h1 className="font-sans font-semibold text-[20px] text-[var(--hb-on-bg-primary)]">Friends</h1>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="flex items-center gap-1.5 text-[var(--hb-purple)] font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-6 h-6" />
              <span>Add Friend</span>
            </button>
            <button
              type="button"
              onClick={runRefresh}
              disabled={refreshing}
              className="w-9 h-9 flex items-center justify-center bg-transparent border-0 text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] disabled:opacity-50 transition-colors cursor-pointer"
              aria-label="Refresh friends"
              title="Refresh"
            >
              <svg
                className={`w-7 h-7 fill-current ${
                  refreshing
                    ? 'rotate-[720deg] text-[var(--hb-purple)] transition-transform duration-[600ms] ease-out'
                    : 'transition-transform duration-[600ms]'
                }`}
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path d="M17.65 6.35A7.958 7.958 0 0012 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08A5.99 5.99 0 0112 18c-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z" />
              </svg>
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="p-1 text-[var(--hb-purple)] transition-colors cursor-pointer"
              title="Share"
              aria-label="Share"
            >
              {copyFeedback ? (
                <Check className="w-5 h-5 text-emerald-400" />
              ) : (
                <svg className="w-6 h-6 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7 0-.24-.04-.47-.09-.7l7.05-4.11a2.987 2.987 0 004.161-.069A3 3 0 1015 5c0 .24.04.47.09.7L8.04 9.81a2.987 2.987 0 00-4.161.069A3 3 0 106 15c.79 0 1.5-.31 2.04-.81l7.12 4.15c-.05.21-.08.43-.08.66 0 1.61 1.31 2.91 2.92 2.91a2.915 2.915 0 100-5.83z" />
                </svg>
              )}
            </button>
          </div>
        </header>

        {copyFeedback && (
          <div className="mx-4 md:mx-8 my-2 px-3 py-1.5 bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 text-xs rounded-lg flex items-center gap-2 flex-shrink-0">
            <Check className="w-4 h-4 flex-shrink-0" />
            <span>Invite link copied to clipboard!</span>
          </div>
        )}

        <div className="flex-shrink-0 bg-[var(--hb-bg-200)] md:bg-transparent">
          <div className="mx-auto w-full max-w-4xl">
            <div className="flex w-full items-stretch">
              <div className="flex w-full md:max-w-xl border-b border-[var(--hb-on-bg-highlight)]">
                <button
                  type="button"
                  onClick={() => {
                    setTooltipOpenId(null)
                    setActiveTab('all')
                  }}
                  className={`relative flex w-1/2 items-center justify-center whitespace-nowrap px-2 py-6 text-base sm:text-lg font-semibold transition-colors cursor-pointer ${activeTab === 'all' ? 'text-[var(--hb-purple)]' : 'text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)]'}`}
                >
                  All Friends ({friends.length})
                  {activeTab === 'all' && <div className="absolute bottom-0 inset-x-0 h-0.5 bg-[var(--hb-purple)]" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTooltipOpenId(null)
                    setActiveTab('pending')
                  }}
                  className={`relative flex w-1/2 items-center justify-center whitespace-nowrap px-2 py-6 text-base sm:text-lg font-semibold transition-colors cursor-pointer ${activeTab === 'pending' ? 'text-[var(--hb-purple)]' : 'text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)]'}`}
                >
                  Pending ({pendingCount})
                  {activeTab === 'pending' && <div className="absolute bottom-0 inset-x-0 h-0.5 bg-[var(--hb-purple)]" />}
                </button>
              </div>
              <button
                type="button"
                onClick={runRefresh}
                disabled={refreshing}
                className="hidden md:flex ml-auto w-10 h-10 items-center justify-center self-center bg-transparent border-0 text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] disabled:opacity-50 transition-colors cursor-pointer"
                aria-label="Refresh friends"
                title="Refresh"
              >
                <svg
                  className={`w-7 h-7 fill-current ${
                    refreshing
                      ? 'rotate-[720deg] text-[var(--hb-purple)] transition-transform duration-[600ms] ease-out'
                      : 'transition-transform duration-[600ms]'
                  }`}
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path d="M17.65 6.35A7.958 7.958 0 0012 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08A5.99 5.99 0 0112 18c-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z" />
                </svg>
              </button>
            </div>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar md:overflow-visible p-4 md:p-8 flex flex-col items-center pb-6 md:pb-8">
          <div className="w-full max-w-4xl">
            {activeTab === 'all' && (
              loading ? (
                <div className="flex items-center justify-center py-12 text-[var(--hb-on-bg-tertiary)]" aria-label="Loading friends">
                  <LoaderCircle className="w-6 h-6 animate-spin" />
                </div>
              ) : friends.length === 0 ? (
                <div className="max-w-md w-full mx-auto flex flex-col items-center text-center px-4 pt-10 sm:pt-14">
                  <h2 className="text-[var(--hb-on-bg-primary)] text-base sm:text-lg font-semibold mb-6 max-w-xs sm:max-w-sm leading-snug">
                    Add your friends to make inviting and joining rooms easier!
                  </h2>
                  <button
                    type="button"
                    onClick={() => setShowAddModal(true)}
                    className="bg-[var(--hb-purple)] hover:bg-[var(--hb-purple-darken)] active:translate-y-[1px] text-[var(--hb-on-accent)] font-semibold px-5 py-2.5 rounded-md text-sm flex items-center gap-2 transition-all shadow-md cursor-pointer"
                  >
                    <UserRoundPlus className="w-4 h-4" />
                    <span>Add Friend</span>
                  </button>
                </div>
              ) : (
                <div className="w-full grid gap-2">
                  {friends.map((friend) => (
                    <div key={friend.id} data-friend-row="true" className="w-full flex items-center gap-4 px-3 py-3 rounded-lg hover:bg-[var(--hb-on-bg-highlight)] transition-colors">
                      <FriendAvatar
                        uid={friend.id}
                        rowId={`friend-${friend.id}`}
                        src={friend.friendAvatar}
                        name={friend.friendName}
                        tooltipOpenId={tooltipOpenId}
                        onTooltipOpen={setTooltipOpenId}
                        onTooltipClose={closeFriendTooltip}
                      />
                      <span data-friend-name="true" className="text-[var(--hb-on-bg-primary)] font-semibold text-lg md:text-xl min-w-0 flex-1 truncate">
                        {friend.friendUsername || friend.friendName}
                      </span>
                      <FriendActionMenu
                        label={`Options for ${friend.friendUsername || friend.friendName}`}
                        onOpen={() => setTooltipOpenId(null)}
                        busy={busyAction === `friend:${friend.id}`}
                        actions={[
                          { label: 'Remove friend', icon: UserRoundMinus, tone: 'text-[var(--hb-red)] hover:bg-[var(--hb-bg-screen)]', onClick: actionFor('friend', friend.id, () => removeFriend(friend.id), 'Friend removed') },
                        ]}
                        onAction={(action) => action()}
                      />
                    </div>
                  ))}
                </div>
              )
            )}

            {activeTab === 'pending' && (
              loading ? (
                <div className="flex items-center justify-center py-12 text-[var(--hb-on-bg-tertiary)]" aria-label="Loading friends">
                  <LoaderCircle className="w-6 h-6 animate-spin" />
                </div>
              ) : pendingCount === 0 ? (
                <div className="w-full pt-10 text-center">
                  <p className="text-lg sm:text-xl leading-normal text-[var(--hb-on-bg-secondary)]">No pending friend requests.</p>
                </div>
              ) : (
                <div className="w-full flex flex-col gap-7">
                  {outgoing.length > 0 && (
                    <section aria-label="Outgoing friend requests">
                      <h2 className="text-[var(--hb-on-bg-secondary)] text-sm font-semibold tracking-wide mb-3">OUTGOING</h2>
                      <div className="grid gap-1">
                        {outgoing.map((request) => (
                          <div key={request.id} data-friend-row="true" className="w-full flex items-center gap-4 px-3 py-3 rounded-lg hover:bg-[var(--hb-on-bg-highlight)] transition-colors">
                            <FriendAvatar
                              uid={request.id}
                              rowId={`outgoing-${request.id}`}
                              src={request.toAvatar}
                              name={request.toName}
                              tooltipOpenId={tooltipOpenId}
                              onTooltipOpen={setTooltipOpenId}
                              onTooltipClose={closeFriendTooltip}
                            />
                            <div className="min-w-0 flex-1">
                              <span data-friend-name="true" className="text-[var(--hb-on-bg-primary)] font-semibold text-lg md:text-xl block truncate">{request.toUsername || request.toName}</span>
                              {request.status === 'rejected' && <span data-friend-subtext="true" className="text-[var(--hb-on-bg-tertiary)] text-xs">Rejected</span>}
                            </div>
                            <FriendActionMenu
                              label={`Options for ${request.toUsername || request.toName}`}
                              onOpen={() => setTooltipOpenId(null)}
                              busy={busyAction === `outgoing:${request.id}`}
                              actions={request.status === 'rejected' ? [
                                { label: 'Dismiss', icon: X, tone: 'text-[var(--hb-red)] hover:bg-[var(--hb-bg-screen)]', onClick: actionFor('outgoing', request.id, () => dismissRejected(request.id), '') },
                              ] : [
                                { label: 'Cancel request', icon: X, tone: 'text-[var(--hb-red)] hover:bg-[var(--hb-bg-screen)]', onClick: actionFor('outgoing', request.id, () => cancelRequest(request.id), '') },
                              ]}
                              onAction={(action) => action()}
                            />
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {incoming.length > 0 && (
                    <section aria-label="Incoming friend requests">
                      <h2 className="text-[var(--hb-on-bg-secondary)] text-sm font-semibold tracking-wide mb-3">INCOMING</h2>
                      <div className="grid gap-1">
                        {incoming.map((request) => (
                          <div key={request.id} data-friend-row="true" className="w-full flex items-center gap-4 px-3 py-3 rounded-lg hover:bg-[var(--hb-on-bg-highlight)] transition-colors">
                            <FriendAvatar
                              uid={request.id}
                              rowId={`incoming-${request.id}`}
                              src={request.fromAvatar}
                              name={request.fromName}
                              tooltipOpenId={tooltipOpenId}
                              onTooltipOpen={setTooltipOpenId}
                              onTooltipClose={closeFriendTooltip}
                            />
                            <span data-friend-name="true" className="text-[var(--hb-on-bg-primary)] font-semibold text-lg md:text-xl min-w-0 flex-1 truncate">{request.fromUsername || request.fromName}</span>
                            <FriendActionMenu
                              label={`Options for ${request.fromUsername || request.fromName}`}
                              onOpen={() => setTooltipOpenId(null)}
                              busy={busyAction === `incoming:${request.id}`}
                              actions={[
                                { label: 'Accept', icon: Check, tone: 'text-[var(--hb-green)] hover:bg-[var(--hb-bg-screen)]', onClick: actionFor('incoming', request.id, () => acceptRequest(request.id), 'Friend request accepted') },
                                { label: 'Reject', icon: X, tone: 'text-[var(--hb-red)] hover:bg-[var(--hb-bg-screen)]', onClick: actionFor('incoming', request.id, () => rejectRequest(request.id), '') },
                              ]}
                              onAction={(action) => action()}
                            />
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              )
            )}
          </div>
        </div>
      </div>

      {showAddModal && (
        <div
          className="fixed inset-0 z-[1100] flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
          onClick={(event) => {
            if (event.target === event.currentTarget) setShowAddModal(false)
          }}
        >
          <div
            className="bg-[var(--hb-bg-100)] border border-[var(--hb-on-bg-disabled)] rounded-lg p-6 max-w-lg w-full shadow-2xl relative animate-in fade-in zoom-in-95 duration-150"
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-friend-title"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setShowAddModal(false)}
              className="absolute top-4 right-4 text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] p-1 rounded transition-colors cursor-pointer"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
            <h2 id="add-friend-title" className="text-xl font-semibold text-[var(--hb-on-bg-primary)] mb-4 pr-8">Add Friend</h2>
            <form onSubmit={handleSendFriendRequest}>
              <label htmlFor="friend-input" className="block text-sm font-semibold text-[var(--hb-on-bg-secondary)] mb-2 tracking-wide">
                ENTER YOUR FRIEND&apos;S USERNAME
              </label>
              <input
                id="friend-input"
                type="text"
                value={friendUsername}
                onChange={(event) => setFriendUsername(event.target.value)}
                placeholder="DekDek#9999"
                className="w-full bg-[var(--hb-bg-screen)] border border-[var(--hb-on-bg-disabled)] focus:border-[var(--hb-purple)] focus:ring-1 focus:ring-[var(--hb-purple)] rounded px-3 py-3 text-base text-[var(--hb-on-bg-primary)] placeholder-[var(--hb-on-bg-tertiary)] outline-none transition-all"
                autoFocus
                autoComplete="off"
              />
              <div className="flex items-center justify-between gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="text-[var(--hb-purple)] hover:text-[var(--hb-purple-lighten)] font-semibold text-sm transition-colors cursor-pointer px-1 py-2"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={!friendUsername.trim() || isSubmitting}
                  className="bg-[var(--hb-purple)] hover:bg-[var(--hb-purple-lighten)] disabled:opacity-50 disabled:cursor-not-allowed text-[var(--hb-on-accent)] font-semibold px-4 py-2.5 rounded text-sm transition-all cursor-pointer flex items-center gap-2"
                >
                  {isSubmitting && <LoaderCircle className="w-4 h-4 animate-spin" />}
                  <span>{isSubmitting ? 'Sending...' : 'Send Request'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {toast && (
        <div
          className={`fixed top-4 right-4 z-[1200] w-[min(500px,calc(100vw-2rem))] rounded-md px-4 py-4 shadow-xl flex items-start gap-3 animate-fadeIn ${toast.type === 'success' ? 'bg-[var(--hb-green)] text-[var(--hb-on-accent)]' : 'bg-[var(--hb-red)] text-white'}`}
          role="status"
          aria-live="polite"
        >
          {toast.type === 'success' ? <Check className="w-8 h-8 mt-1 shrink-0" /> : <X className="w-6 h-6 mt-0.5 shrink-0" />}
          <div className="min-w-0 flex-1">
            <div className="font-semibold text-base">{toast.title}</div>
            {toast.message && <div className="mt-1 text-sm leading-snug">{toast.message}</div>}
          </div>
          <button type="button" onClick={closeToast} className="shrink-0 p-1 -mr-1 -mt-1 hover:bg-black/10 rounded transition-colors" aria-label="Dismiss notification">
            <X className="w-5 h-5" />
          </button>
        </div>
      )}

      <MobileBottomNav activeTab="friends" />
    </div>
  )
}
