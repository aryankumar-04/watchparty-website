import React, { useState, useEffect, useRef } from 'react'
import { useAuth } from '../../context/AuthContext'
import { updateRoom } from '../../services/roomService'
import { validateAvatarFile } from '../../services/avatar'
import { resolveRoomAvatarSource } from '../../services/roomCache'
import { isNetworkError, getNetworkMessage } from '../../services/networkUtils'
import RoomImageEditorModal from './RoomImageEditorModal'

export default function EditRoomDialog({
  isOpen,
  onClose,
  room = null,
  onToast,
  onUpdated = () => {},
}) {
  const { user } = useAuth()

  const [roomName, setRoomName] = useState('')
  const [description, setDescription] = useState('')
  const [avatarBlob, setAvatarBlob] = useState(null)
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState(null)
  const [rawImageForCrop, setRawImageForCrop] = useState(null)
  const [isCropperOpen, setIsCropperOpen] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  const inputRef = useRef(null)
  const fileInputRef = useRef(null)
  const containerRef = useRef(null)
  const isSavingRef = useRef(false)

  // Reset or initialize state when opening dialog
  useEffect(() => {
    if (isOpen && room) {
      setRoomName(room.roomTitle || room.name || '')
      setDescription(room.description || '')
      setAvatarBlob(null)
      setAvatarPreviewUrl(null)
      setRawImageForCrop(null)
      setIsCropperOpen(false)
      setErrorMessage('')
      setIsSaving(false)
      isSavingRef.current = false

      setTimeout(() => {
        if (inputRef.current) {
          inputRef.current.focus()
          inputRef.current.select()
        }
      }, 50)
      document.body.style.overflow = 'hidden'
    } else {
      setErrorMessage('')
      setIsSaving(false)
      isSavingRef.current = false
      document.body.style.overflow = ''
    }

    return () => {
      document.body.style.overflow = ''
    }
  }, [isOpen, room])

  // Handle escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen && !isCropperOpen && !isSaving) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, isCropperOpen, isSaving, onClose])

  // Clean up object URLs on unmount or preview change
  useEffect(() => {
    return () => {
      if (avatarPreviewUrl) {
        URL.revokeObjectURL(avatarPreviewUrl)
      }
    }
  }, [avatarPreviewUrl])

  if (!isOpen || !room) return null

  const currentAvatarSrc = resolveRoomAvatarSource(room)

  const handleFileChange = (e) => {
    const file = e.target.files?.[0]
    if (!file) return

    try {
      validateAvatarFile(file)
    } catch (err) {
      setErrorMessage(err.message || 'Choose a valid avatar image and try again.')
      e.target.value = ''
      return
    }

    const reader = new FileReader()
    reader.onload = () => {
      setRawImageForCrop(reader.result)
      setIsCropperOpen(true)
      setErrorMessage('')
    }
    reader.readAsDataURL(file)
    e.target.value = ''
  }

  const handleCropComplete = ({ blob, previewUrl }) => {
    if (avatarPreviewUrl) {
      URL.revokeObjectURL(avatarPreviewUrl)
    }
    setAvatarBlob(blob)
    setAvatarPreviewUrl(previewUrl)
  }

  const handleSave = async () => {
    if (isSaving || isSavingRef.current) return

    const trimmed = roomName.trim()
    if (!trimmed) {
      setErrorMessage('Room name is required.')
      if (inputRef.current) inputRef.current.focus()
      return
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const msg = "Editing room isn't possible right now. Please check your network connection."
      setErrorMessage(msg)
      onToast?.({ type: 'error', title: 'Editing room failed', message: msg })
      return
    }

    if (!user || !user.uid) {
      setErrorMessage('You must be signed in to edit this room.')
      return
    }

    isSavingRef.current = true
    setIsSaving(true)
    setErrorMessage('')

    try {
      const updated = await updateRoom({
        uid: user.uid,
        ownerUid: room.uid || room.ownerUid,
        roomId: room.roomId || room.id,
        roomCode: room.roomCode,
        roomTitle: trimmed,
        description: description.trim(),
        roomAvatarBlob: avatarBlob,
      })

      onUpdated?.(updated)
      onClose()
    } catch (err) {
      console.error('Error updating room:', err)
      let msg = ''
      if (isNetworkError(err)) {
        msg = "Editing room isn't possible right now. Please check your network connection."
      } else {
        msg = err.message || 'Failed to update room. Please try again.'
      }
      setErrorMessage(msg)
      onToast?.({ type: 'error', title: 'Editing room failed', message: msg })
    } finally {
      isSavingRef.current = false
      setIsSaving(false)
    }
  }

  return (
    <>
      <div
        className="fixed inset-0 z-[1000] flex items-center justify-center bg-[rgba(20,20,20,0.8)] backdrop-blur-[2px] p-4 select-none animate-fadeIn"
        onClick={(e) => {
          if (e.target === e.currentTarget && !isSaving) onClose()
        }}
      >
        <div
          ref={containerRef}
          className="relative bg-[var(--hb-bg-100)] rounded-[4px] shadow-[0_0_14px_0_rgba(0,0,0,0.1)] overflow-hidden w-[calc(100vw-32px)] max-w-[400px] md:w-[calc(100vw-80px)] md:max-w-[480px] text-[var(--hb-on-bg-primary)] font-lato p-4 md:p-6 transition-all duration-300 ease-in-out"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Hidden file input */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onClick={(e) => e.stopPropagation()}
            onChange={handleFileChange}
          />

          {/* Close Button X (top right) */}
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="absolute top-4 right-4 md:top-6 md:right-6 w-8 h-8 flex items-center justify-center rounded cursor-pointer text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] hover:bg-[var(--hb-bg-screen)] active:bg-[var(--hb-bg-screen-lighten)] transition-colors border-none bg-transparent p-0 z-[200] disabled:opacity-50"
            title="Close"
            aria-label="Close"
          >
            <svg className="w-6 h-6 fill-current" viewBox="0 0 24 24">
              <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12 19 6.41z" />
            </svg>
          </button>

          {/* Dialog Header */}
          <h3 className="text-[22px] font-bold text-[var(--hb-on-bg-primary)] mb-4 pr-8 flex items-center leading-tight">
            Edit Room
          </h3>

          {/* Form */}
          <div className="flex flex-col py-2">
            <div className="flex justify-between items-center">
              {/* Room avatar upload circle */}
              <div
                onClick={() => {
                  if (!isSaving && fileInputRef.current) {
                    fileInputRef.current.click()
                  }
                }}
                className="w-[88px] h-[88px] mr-4 border-2 border-dashed border-[var(--hb-on-bg-disabled)] hover:border-[var(--hb-on-bg-secondary)] rounded-full flex flex-col items-center justify-center cursor-pointer hover:bg-[var(--hb-bg-screen)] transition-all flex-shrink-0 select-none group overflow-hidden relative"
                title="Change room picture"
              >
                <div className="w-full h-full relative group">
                  <img
                    src={avatarPreviewUrl || currentAvatarSrc}
                    alt="Room Avatar"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center transition-opacity">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--hb-on-bg-primary)]">
                      Edit
                    </span>
                  </div>
                </div>
              </div>

              {/* Room name column */}
              <div className="flex-1 min-w-0 mx-0.5 flex flex-col">
                <label
                  htmlFor="edit-room-name-dialog-input"
                  className="text-[13px] font-semibold uppercase tracking-wider text-[var(--hb-on-bg-secondary)] mb-2 select-none"
                >
                  Room name
                </label>
                <input
                  ref={inputRef}
                  id="edit-room-name-dialog-input"
                  type="text"
                  value={roomName}
                  disabled={isSaving}
                  onChange={(e) => {
                    setRoomName(e.target.value)
                    if (errorMessage) setErrorMessage('')
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      handleSave()
                    }
                  }}
                  placeholder="Room name"
                  className="w-full h-[42px] bg-[var(--hb-bg-screen)] hover:bg-[var(--hb-bg-screen-lighten)] text-[var(--hb-on-bg-primary)] text-[16px] rounded-[4px] px-3 outline-none border border-[var(--hb-on-bg-disabled)] focus:border-[var(--hb-on-bg-primary)] transition-colors font-lato disabled:opacity-50"
                />
                {errorMessage && (
                  <span className="text-[var(--hb-red)] text-[13px] mt-1.5 font-normal block leading-tight">
                    {errorMessage}
                  </span>
                )}
              </div>
            </div>
            <div className="flex flex-col mt-4">
              <label
                htmlFor="edit-room-description-dialog-input"
                className="text-[13px] font-semibold uppercase tracking-wider text-[var(--hb-on-bg-secondary)] mb-2 select-none"
              >
                Description
              </label>
              <textarea
                id="edit-room-description-dialog-input"
                value={description}
                disabled={isSaving}
                onChange={(e) => {
                  setDescription(e.target.value)
                  if (errorMessage) setErrorMessage('')
                }}
                placeholder="Room description"
                rows={3}
                className="w-full min-h-[84px] resize-y bg-[var(--hb-bg-screen)] hover:bg-[var(--hb-bg-screen-lighten)] text-[var(--hb-on-bg-primary)] text-[14px] rounded-[4px] px-3 py-2 outline-none border border-[var(--hb-on-bg-disabled)] focus:border-[var(--hb-on-bg-primary)] transition-colors font-lato disabled:opacity-50"
              />
            </div>
          </div>

          {/* Footer with Save button */}
          <div className="dialog-footer relative z-[200] flex items-center justify-end w-full mt-6 pt-2 bg-[var(--hb-bg-100)]">
            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving}
              className="dialog-primary-btn h-[38px] px-6 bg-[var(--hb-purple)] hover:bg-[var(--hb-purple-lighten)] active:bg-[var(--hb-purple-darken)] text-[var(--hb-on-accent)] font-semibold text-[16px] rounded-[4px] border-none cursor-pointer flex items-center justify-center transition-colors ml-auto select-none disabled:opacity-60"
            >
              {isSaving ? (
                <div className="flex items-center gap-2">
                  <svg
                    className="animate-spin w-4 h-4 text-[var(--hb-on-accent)]"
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
                    ></circle>
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                    ></path>
                  </svg>
                  <span>Saving...</span>
                </div>
              ) : (
                'Save'
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Image Cropper Modal */}
      <RoomImageEditorModal
        isOpen={isCropperOpen}
        imageSrc={rawImageForCrop}
        onClose={() => setIsCropperOpen(false)}
        onCropComplete={handleCropComplete}
      />
    </>
  )
}
