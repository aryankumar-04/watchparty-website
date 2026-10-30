import React, { useState, useEffect, useRef } from 'react'
import { useSettings } from '../../context/SettingsContext'
import {
  DEFAULT_ROOM_AVATAR_URL,
  getRoomAvatarKey,
  getBannerUrl,
  hasRoomAvatarImageData,
  resolveRoomAvatarSource,
} from '../../services/roomCache'
import Avatar from '../common/Avatar'
import { getRoomMemberRole } from '../room/RoomMemberAvatar'
import RoomPresence from './RoomPresence'

export default function RoomCard({ room, isOnline = false, onClick, onShare = () => {}, onEdit = () => {}, onDelete = () => {}, onRemove = () => {} }) {
  const { displayName, avatarSrc, user } = useSettings()
  const [failedRoomAvatar, setFailedRoomAvatar] = useState({ key: '', sources: [] })
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const menuRef = useRef(null)

  // Handle outside click and Escape key to close the dropdown menu
  useEffect(() => {
    if (!isMenuOpen) return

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

  const roomTitle = room.roomTitle || room.name || 'Untitled Room'
  const ownerUid = room.uid || room.ownerUid
  const isJoined = Boolean(room.isJoined || (ownerUid && user?.uid && ownerUid !== user.uid))
  const isOwner = !isJoined && Boolean(
    user?.uid && (!ownerUid || ownerUid === user.uid)
  )
  const currentRole = getRoomMemberRole(
    { uid: user?.uid },
    { ownerUid, admins: Array.isArray(room.admins) ? room.admins : [] }
  )
  const isAdmin = !isOwner && currentRole === 'admin'

  let displayAvatar = avatarSrc
  let displayOwnerName = displayName || 'User'

  if (isJoined) {
    displayOwnerName = room.ownerName || room.name || 'Owner'
    displayAvatar = room.ownerAvatar
  }

  const bannerSrc = room.bannerUrl || getBannerUrl(room.bannerIndex)
  const roomAvatarKey = getRoomAvatarKey(room)
  const failedAvatarSources = failedRoomAvatar.key === roomAvatarKey ? failedRoomAvatar.sources : []
  const roomAvatarSrc = resolveRoomAvatarSource(room, failedAvatarSources)
  const isRoomAvatarReady = Boolean(room.roomAvatarResolved || hasRoomAvatarImageData(room))

  return (
    <div
      onClick={onClick}
      className="listingCard_H33Co relative bg-transparent rounded-[12px] cursor-pointer group flex flex-col select-none"
    >
      {/* Top: Banner Image (16:9, clean, no badge, no gradient fade) */}
      <div className="relative w-full aspect-[16/9] overflow-hidden rounded-t-[12px] border border-[var(--hb-on-bg-highlight)] border-b-0 bg-black/40">
        <img
          src={bannerSrc}
          alt={roomTitle}
          className="thumbnail_1i3zK w-full h-full object-cover group-hover:brightness-110 transition-[filter] duration-150"
        />
      </div>

      {/* Bottom: Room Info Surface #1e1f25 */}
      <div className="topSection_JA_PG relative p-4 bg-[var(--hb-bg-200)] group-hover:bg-[var(--hb-bg-100)] border border-[var(--hb-on-bg-highlight)] border-t-0 rounded-b-[8px] transition-colors duration-150 flex items-center">
        {/* Room avatar (52px circular avatar from browser storage, default if none) */}
        <div className="w-[52px] h-[52px] rounded-full overflow-hidden mr-4 shrink-0 pointer-events-none bg-[var(--hb-bg-100-lighten)]">
          <img
            src={roomAvatarSrc}
            alt="Room Avatar"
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

        {/* Room Name and Owner */}
        <div className="flex flex-col min-w-0 flex-1 overflow-hidden">
          <h3 className="roomName_1rmdz text-[var(--hb-on-bg-primary)] font-semibold text-[16px] mb-2 truncate">
            {roomTitle}
          </h3>

          <div className="roomOwner_13dAE flex items-center max-w-[calc(100%-16px)] text-[14px] text-[var(--hb-on-bg-secondary)]">
            <Avatar
              src={displayAvatar}
              alt={displayOwnerName}
              className="w-[24px] h-[24px] rounded-full object-cover shrink-0"
            />
            <span className="text_3Lkyg ml-1.5 text-[14px] font-normal text-[var(--hb-on-bg-secondary)] truncate">
              {displayOwnerName}
            </span>
          </div>
        </div>

        {/* Three-dot icon (matches left sidebar icon size, stroke weight, color & hover) */}
        <div className="relative shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              setIsMenuOpen((prev) => !prev)
            }}
            className="w-[36px] h-[36px] rounded-full flex items-center justify-center text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-purple)] hover:bg-[var(--hb-bg-screen)] active:bg-[var(--hb-bg-screen-lighten)] transition-colors cursor-pointer border-none bg-transparent p-0"
            title="Room options"
            aria-label="Room options"
          >
            <svg className="w-6 h-6 fill-current" viewBox="0 0 24 24">
              <path d="M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z" />
            </svg>
          </button>

          {/* Room Menu Container (Image 3 style) */}
          {isMenuOpen && (
            <div
              ref={menuRef}
              onClick={(e) => e.stopPropagation()}
              className="absolute right-0 bottom-full mb-2 min-w-[150px] bg-[var(--hb-bg-100)] border border-[var(--hb-on-bg-disabled)] rounded-[8px] shadow-2xl py-1 z-[500] animate-fadeIn"
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  setIsMenuOpen(false)
                  onShare(room)
                }}
                className="flex items-center justify-between w-full px-3.5 py-2.5 text-left text-sm font-medium text-[var(--hb-on-bg-primary)] hover:text-[var(--hb-on-bg-primary)] hover:bg-[var(--hb-bg-screen)] transition-colors cursor-pointer border-none bg-transparent select-none"
              >
                <span>Share</span>
                <svg className="w-4 h-4 fill-current text-[var(--hb-on-bg-secondary)] shrink-0 ml-3" viewBox="0 0 24 24">
                  <path d="M18 16.08c-.76 0-1.44.3-1.96.77l-7.12-4.15a3.27 3.27 0 0 0 0-1.4l7.05-4.11A3 3 0 1 0 15 5c0 .24.03.47.08.69L8.03 9.8a3 3 0 1 0 0 4.4l7.12 4.16c-.05.2-.07.42-.07.64a2.92 2.92 0 1 0 2.92-2.92z" />
                </svg>
              </button>
              {(isOwner || isAdmin) && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    setIsMenuOpen(false)
                    onEdit(room)
                  }}
                  className="flex items-center justify-between w-full px-3.5 py-2.5 text-left text-sm font-medium text-[var(--hb-on-bg-primary)] hover:text-[var(--hb-on-bg-primary)] hover:bg-[var(--hb-bg-screen)] transition-colors cursor-pointer border-none bg-transparent select-none"
                >
                  <span>Edit Room</span>
                  <svg className="w-4 h-4 fill-current text-[var(--hb-on-bg-secondary)] shrink-0 ml-3" viewBox="0 0 24 24">
                    <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34a.9959.9959 0 00-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" />
                  </svg>
                </button>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  setIsMenuOpen(false)
                  if (isOwner) {
                    onDelete(room)
                  } else {
                    onRemove(room)
                  }
                }}
                className="flex items-center justify-between w-full px-3.5 py-2.5 text-left text-sm font-medium text-[var(--hb-red)] hover:bg-[var(--hb-bg-screen)] transition-colors cursor-pointer border-none bg-transparent select-none"
              >
                <span>{isOwner ? 'Delete room' : 'Remove room'}</span>
                <svg className="w-4 h-4 fill-current text-[var(--hb-red)] shrink-0 ml-3" viewBox="0 0 24 24">
                  <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" />
                </svg>
              </button>
            </div>
          )}
        </div>
      </div>

      {isOnline && (
        <div className="h-12 md:h-14 w-full shrink-0 px-4 bg-[var(--hb-bg-300)] flex items-center">
          <RoomPresence roomId={room.roomCode || room.roomId || room.id} />
        </div>
      )}
    </div>
  )
}
