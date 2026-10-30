import React, { useState, useEffect, useRef } from 'react'
import { useAuth } from '../../context/AuthContext'
import {
  deleteRoom,
  checkRoomDeletedOnServer,
} from '../../services/roomService'
import {
  removeRoomFromCache,
  removeJoinedRoomFromCache,
} from '../../services/roomCache'
import { deleteRoomAvatarBlob } from '../../services/avatarStorage'
import { isNetworkError, getNetworkMessage } from '../../services/networkUtils'
import { createClientTempId, requestRoomChatDeletion } from '../../services/chatSocketService'

export default function DeleteRoomDialog({
  isOpen,
  onClose,
  room = null,
  onDeleted = () => {},
}) {
  const { user } = useAuth()
  const [isDeleting, setIsDeleting] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const deleteOperationIdRef = useRef('')

  // Reset all state cleanly each time dialog opens
  useEffect(() => {
    if (isOpen) {
      setIsDeleting(false)
      setErrorMessage('')
      if (!deleteOperationIdRef.current) deleteOperationIdRef.current = createClientTempId('roomdelete')
    } else {
      deleteOperationIdRef.current = ''
    }
  }, [isOpen, room?.roomCode, room?.roomId, room?.id])

  // Handle Escape key
  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !isDeleting) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, isDeleting, onClose])

  if (!isOpen || !room) return null

  const roomTitle = room.roomTitle || room.name || 'Untitled Room'
  const roomId = room.roomId || room.id
  const roomCode = room.roomCode

  const handleDelete = async () => {
    if (isDeleting || !user?.uid || !roomId) return

    setIsDeleting(true)
    setErrorMessage('')

    try {
      await requestRoomChatDeletion(roomCode, user, deleteOperationIdRef.current || createClientTempId('roomdelete'))
      await deleteRoom({
        uid: user.uid,
        roomId,
        roomCode,
      })
      // Local cleanup: each step independent so one failure never blocks the rest
      try { onDeleted(room) } catch (e) { console.warn('onDeleted callback error:', e) }
      try { onClose() } catch (e) { console.warn('onClose callback error:', e) }
      deleteOperationIdRef.current = ''
    } catch (err) {
      const isNet = isNetworkError(err)
      const msg = isNet ? getNetworkMessage(err) : (err.message || 'Failed to delete room.')
      setErrorMessage(msg)
      setIsDeleting(false)

      // Ambiguous failure handling:
      // If a timeout occurred during commit, listen for 'online' once to verify server state
      if (roomCode) {
        const handleOnlineOnce = async () => {
          try {
            const isGone = await checkRoomDeletedOnServer(roomCode)
            if (isGone) {
              await deleteRoomAvatarBlob(roomCode).catch(() => {})
              removeRoomFromCache(user.uid, roomId, roomCode)
              removeJoinedRoomFromCache(user.uid, roomCode)
              onDeleted(room)
              onClose()
            }
          } catch (onlineErr) {
            console.warn('Ambiguous deletion check failed:', onlineErr)
          }
        }
        window.addEventListener('online', handleOnlineOnce, { once: true })
      }
    }
  }

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-[rgba(20,20,20,0.8)] backdrop-blur-[2px] p-4 select-none animate-fadeIn"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isDeleting) onClose()
      }}
    >
      <div
        className="relative bg-[var(--hb-bg-100)] rounded-[4px] shadow-[0_0_14px_0_rgba(0,0,0,0.1)] overflow-hidden w-[calc(100vw-32px)] max-w-[440px] text-[var(--hb-on-bg-primary)] font-lato p-6 transition-all duration-300 ease-in-out"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close Button X */}
        <button
          type="button"
          onClick={onClose}
          disabled={isDeleting}
          className="absolute top-4 right-4 md:top-6 md:right-6 w-8 h-8 flex items-center justify-center rounded cursor-pointer text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] hover:bg-[var(--hb-bg-screen)] active:bg-[var(--hb-bg-screen-lighten)] transition-colors border-none bg-transparent p-0 z-[200] disabled:opacity-50"
          title="Close"
          aria-label="Close"
        >
          <svg className="w-6 h-6 fill-current" viewBox="0 0 24 24">
            <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12 19 6.41z" />
          </svg>
        </button>

        {/* Warning Icon & Title */}
        <div className="flex items-center gap-3 mb-3 pr-8">
          <svg className="w-6 h-6 text-[var(--hb-red)] shrink-0 fill-current" viewBox="0 0 24 24">
            <path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z" />
          </svg>
          <h3 className="text-[20px] md:text-[22px] font-bold text-[var(--hb-on-bg-primary)] leading-tight">
            Delete this room?
          </h3>
        </div>

        {/* Warning Body */}
        <p className="text-[14px] text-[var(--hb-on-bg-secondary)] leading-relaxed mb-4">
          Are you sure you want to delete <span className="text-[var(--hb-on-bg-primary)] font-semibold">{roomTitle}</span>? It will be permanently deleted for everyone, including everyone who joined, and cannot be undone.
        </p>

        {/* Error Message */}
        {errorMessage && (
          <span className="text-[var(--hb-red)] text-[13px] mb-4 font-normal block leading-tight">
            {errorMessage}
          </span>
        )}

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-3 mt-6">
          <button
            type="button"
            onClick={onClose}
            disabled={isDeleting}
            className="h-[38px] px-5 bg-transparent hover:bg-[var(--hb-bg-screen)] active:bg-[var(--hb-bg-screen-lighten)] text-[var(--hb-on-bg-primary)] font-semibold text-[15px] rounded-[4px] border border-[var(--hb-on-bg-disabled)] cursor-pointer transition-colors disabled:opacity-50 select-none"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleDelete}
            disabled={isDeleting}
            className="h-[38px] px-6 bg-[var(--hb-red)] hover:bg-[var(--hb-red-lighten)] active:bg-[var(--hb-red-darken)] text-[var(--hb-on-dark-accent)] font-semibold text-[15px] rounded-[4px] border-none cursor-pointer flex items-center justify-center transition-colors disabled:opacity-60 select-none"
          >
            {isDeleting ? (
              <div className="flex items-center gap-2">
                <svg
                  className="animate-spin w-4 h-4 text-[var(--hb-on-dark-accent)]"
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                >
                  <circle
                    className="opacity-25"
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    strokeWidth="4"
                  />
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                  />
                </svg>
                <span>Deleting...</span>
              </div>
            ) : (
              'Delete'
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
