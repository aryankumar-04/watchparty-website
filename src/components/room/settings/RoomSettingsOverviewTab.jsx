import React, { useState, useEffect, useRef } from 'react'
import RoomSettingsCheckbox from './RoomSettingsCheckbox'
import { resolveRoomAvatarSource, DEFAULT_ROOM_AVATAR_URL } from '../../../services/roomCache'

/**
 * Default SVG fallback icon for the room planet avatar
 */
function DefaultPlanetIcon() {
  return (
    <svg
      className="w-full h-full text-[var(--hb-purple)] p-3"
      viewBox="0 0 88 88"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <circle cx="44" cy="44" r="30" fill="currentColor" fillOpacity="0.2" />
      <circle cx="44" cy="44" r="24" fill="currentColor" fillOpacity="0.85" />
      <ellipse
        cx="44"
        cy="44"
        rx="36"
        ry="9"
        stroke="var(--hb-on-accent)"
        strokeWidth="2.5"
        strokeOpacity="0.6"
        transform="rotate(-25 44 44)"
      />
    </svg>
  )
}

/**
 * RoomSettingsOverviewTab
 *
 * Recreates the Hyperbeam room settings Overview tab with:
 * - Room Details card (avatar, room name, creator, demo online/members count, 3-dots room options dropdown)
 * - Voice & Video card (checkbox)
 * - Text Chat card (checkbox + Clear chat button)
 * - Other card (2 checkboxes)
 */
export default function RoomSettingsOverviewTab({
  room,
  ownerName,
  isOwner,
  currentUserId,
  onAddMembers,
  onChangeNickname,
  onOpenSettings,
  onOpenMembers,
  onReportIssue,
  onDeleteRoom,
  onRemoveRoom,
  onClearChat,
  className = '',
}) {
  // Demo states for settings checkboxes
  const [disableVoiceVideo, setDisableVoiceVideo] = useState(false)
  const [disableChatEmbeds, setDisableChatEmbeds] = useState(false)
  const [visibleToFriends, setVisibleToFriends] = useState(true)
  const [displayWatching, setDisplayWatching] = useState(false)

  // Dropdown menu state
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const menuRef = useRef(null)

  // Resolve room details
  const roomName = room?.name || room?.roomTitle || 'Room'
  const creatorName = ownerName || room?.ownerName || room?.createdByName || room?.creator || 'Creator'

  // Resolve isOwner
  const resolvedIsOwner =
    typeof isOwner === 'boolean'
      ? isOwner
      : Boolean(currentUserId && (room?.ownerUid === currentUserId || room?.uid === currentUserId)) || true

  // Avatar handling with reliable fallback
  const getAvatarCandidate = () =>
    room?.roomPic ||
    room?.avatarSrc ||
    room?.roomAvatarUrl ||
    room?.image ||
    (room ? resolveRoomAvatarSource(room) : null) ||
    DEFAULT_ROOM_AVATAR_URL

  const [avatarUrl, setAvatarUrl] = useState(getAvatarCandidate)
  const [avatarFailed, setAvatarFailed] = useState(false)

  useEffect(() => {
    setAvatarUrl(getAvatarCandidate())
    setAvatarFailed(false)
  }, [room])

  const handleAvatarError = () => {
    if (avatarUrl !== DEFAULT_ROOM_AVATAR_URL) {
      setAvatarUrl(DEFAULT_ROOM_AVATAR_URL)
    } else {
      setAvatarFailed(true)
    }
  }

  // Handle outside click & Escape key to close the Room Options dropdown
  useEffect(() => {
    if (!isMenuOpen) return undefined

    const handleOutsideClick = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setIsMenuOpen(false)
      }
    }

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsMenuOpen(false)
      }
    }

    document.addEventListener('pointerdown', handleOutsideClick)
    window.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('pointerdown', handleOutsideClick)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isMenuOpen])

  return (
    <div className={`flex flex-col gap-5 ${className}`}>
      {/* 1. ROOM DETAILS CARD */}
      <div className="bg-[var(--hb-bg-100)] rounded-xl p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-5 min-w-0 flex-1">
            {/* Room avatar / icon: diameter 88px */}
            <div className="w-[88px] h-[88px] rounded-full shrink-0 overflow-hidden bg-[var(--hb-bg-200)] flex items-center justify-center">
              {!avatarFailed && avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={roomName}
                  onError={handleAvatarError}
                  className="w-[88px] h-[88px] rounded-full object-cover select-none"
                />
              ) : (
                <DefaultPlanetIcon />
              )}
            </div>

            {/* Room Info */}
            <div className="min-w-0 flex flex-col justify-center">
              <h2 className="text-[22px] font-semibold text-[var(--hb-on-bg-primary)] leading-tight truncate">
                {roomName}
              </h2>
              <div className="text-base text-[var(--hb-on-bg-secondary)] mt-1.5 truncate">
                {creatorName}
              </div>
              <div className="flex items-center gap-4 mt-2 select-none">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[var(--hb-green)] shrink-0 inline-block" />
                  <span className="text-sm font-medium text-[var(--hb-on-bg-secondary)]">1 online</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[var(--hb-blue)] shrink-0 inline-block" />
                  <span className="text-sm font-medium text-[var(--hb-on-bg-secondary)]">1 members</span>
                </div>
              </div>
            </div>
          </div>

          {/* Three-dots button on the right */}
          <div className="relative shrink-0" ref={menuRef}>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                setIsMenuOpen((prev) => !prev)
              }}
              className="w-[36px] h-[36px] rounded-full flex items-center justify-center text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-purple)] hover:bg-[var(--hb-bg-screen)] active:bg-[var(--hb-bg-screen-lighten)] transition-colors cursor-pointer border-none bg-transparent p-0"
              title="Room options"
              aria-label="Room options"
              aria-haspopup="menu"
              aria-expanded={isMenuOpen}
            >
              <svg className="w-6 h-6 fill-current" viewBox="0 0 24 24">
                <path d="M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z" />
              </svg>
            </button>

            {/* Room Options Dropdown Menu */}
            {isMenuOpen && (
              <div
                role="menu"
                aria-label="Room options"
                onClick={(e) => e.stopPropagation()}
                className="absolute right-0 top-full mt-2 min-w-[190px] bg-[var(--hb-bg-100)] border border-[var(--hb-on-bg-disabled)] rounded-lg shadow-2xl py-1 z-[500] animate-fadeIn"
              >
                {/* 1. Add members */}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsMenuOpen(false)
                    onAddMembers?.()
                  }}
                  className="flex items-center justify-between w-full px-3.5 py-2.5 text-left text-sm font-medium text-[var(--hb-green)] hover:bg-[var(--hb-bg-screen)] transition-colors cursor-pointer border-none bg-transparent select-none"
                >
                  <span>Add members</span>
                  <svg className="w-4 h-4 fill-current text-[var(--hb-green)] shrink-0 ml-3" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M15 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm-9-2V7H4v3H1v2h3v3h2v-3h3v-2H6zm9 4c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" />
                  </svg>
                </button>

                {/* 2. Change nickname */}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsMenuOpen(false)
                    onChangeNickname?.()
                  }}
                  className="flex items-center justify-between w-full px-3.5 py-2.5 text-left text-sm font-medium text-[var(--hb-on-bg-primary)] hover:bg-[var(--hb-bg-screen)] transition-colors cursor-pointer border-none bg-transparent select-none"
                >
                  <span>Change nickname</span>
                  <svg className="w-4 h-4 fill-current text-[var(--hb-on-bg-secondary)] shrink-0 ml-3" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34a.9959.9959 0 00-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" />
                  </svg>
                </button>

                {/* 3. Room settings */}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsMenuOpen(false)
                    onOpenSettings?.()
                  }}
                  className="flex items-center justify-between w-full px-3.5 py-2.5 text-left text-sm font-medium text-[var(--hb-on-bg-primary)] hover:bg-[var(--hb-bg-screen)] transition-colors cursor-pointer border-none bg-transparent select-none"
                >
                  <span>Room settings</span>
                  <svg className="w-4 h-4 fill-current text-[var(--hb-on-bg-secondary)] shrink-0 ml-3" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 00.12-.61l-1.92-3.32a.488.488 0 00-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 00-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 00-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z" />
                  </svg>
                </button>

                {/* 4. Members */}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsMenuOpen(false)
                    onOpenMembers?.()
                  }}
                  className="flex items-center justify-between w-full px-3.5 py-2.5 text-left text-sm font-medium text-[var(--hb-on-bg-primary)] hover:bg-[var(--hb-bg-screen)] transition-colors cursor-pointer border-none bg-transparent select-none"
                >
                  <span>Members</span>
                  <svg className="w-4 h-4 fill-current text-[var(--hb-on-bg-secondary)] shrink-0 ml-3" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z" />
                  </svg>
                </button>

                {/* 5. Report issue */}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsMenuOpen(false)
                    onReportIssue?.()
                  }}
                  className="flex items-center justify-between w-full px-3.5 py-2.5 text-left text-sm font-medium text-[var(--hb-on-bg-primary)] hover:bg-[var(--hb-bg-screen)] transition-colors cursor-pointer border-none bg-transparent select-none"
                >
                  <span>Report issue</span>
                  <svg className="w-4 h-4 fill-current text-[var(--hb-on-bg-secondary)] shrink-0 ml-3" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M14.4 6L14 4H5v17h2v-7h5.6l.4 2h7V6z" />
                  </svg>
                </button>

                {/* 6. Delete room / Remove room */}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsMenuOpen(false)
                    if (resolvedIsOwner) {
                      onDeleteRoom?.(room)
                    } else {
                      onRemoveRoom?.(room)
                    }
                  }}
                  className="flex items-center justify-between w-full px-3.5 py-2.5 text-left text-sm font-medium text-[var(--hb-red)] hover:bg-[var(--hb-bg-screen)] transition-colors cursor-pointer border-none bg-transparent select-none"
                >
                  <span>{resolvedIsOwner ? 'Delete room' : 'Remove room'}</span>
                  <svg className="w-4 h-4 fill-current text-[var(--hb-red)] shrink-0 ml-3" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" />
                  </svg>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 2. VOICE & VIDEO SECTION */}
      <div className="bg-[var(--hb-bg-100)] rounded-xl p-6">
        <h3 className="font-semibold text-sm uppercase tracking-[1.25px] text-[var(--hb-on-bg-secondary)] mb-4 select-none">
          VOICE &amp; VIDEO
        </h3>
        <RoomSettingsCheckbox
          id="disable-voice-video"
          title="Disable Voice & Video Chat"
          description="Hides voice & video chat for all room members."
          checked={disableVoiceVideo}
          onChange={setDisableVoiceVideo}
        />
      </div>

      {/* 3. TEXT CHAT SECTION */}
      <div className="bg-[var(--hb-bg-100)] rounded-xl p-6">
        <h3 className="font-semibold text-sm uppercase tracking-[1.25px] text-[var(--hb-on-bg-secondary)] mb-4 select-none">
          TEXT CHAT
        </h3>
        <RoomSettingsCheckbox
          id="disable-chat-embeds"
          title="Disable Text Chat Embeds"
          description="Hides image and link previews in text chat."
          checked={disableChatEmbeds}
          onChange={setDisableChatEmbeds}
        />
        <div>
          <button
            type="button"
            onClick={onClearChat}
            className="bg-[var(--hb-purple)] text-[var(--hb-on-accent)] font-semibold text-base px-4 py-3 rounded mt-[15px] hover:bg-[var(--hb-purple-lighten)] transition-colors cursor-pointer border-none"
          >
            Clear all text chat messages
          </button>
        </div>
      </div>

      {/* 4. OTHER SECTION */}
      <div className="bg-[var(--hb-bg-100)] rounded-xl p-6">
        <h3 className="font-semibold text-sm uppercase tracking-[1.25px] text-[var(--hb-on-bg-secondary)] mb-4 select-none">
          OTHER
        </h3>
        <div className="flex flex-col gap-5">
          <RoomSettingsCheckbox
            id="visible-to-friends"
            title="Make room visible to friends and their friends"
            description='This will display the room card on their home page. They will be required to "knock" if they want to join, however.'
            checked={visibleToFriends}
            onChange={setVisibleToFriends}
          />
          <RoomSettingsCheckbox
            id="display-watching"
            title="Display what you are watching on the room card"
            description="Members of your room will see the title and favicon of the active site on their home page"
            checked={displayWatching}
            onChange={setDisplayWatching}
          />
        </div>
      </div>
    </div>
  )
}
