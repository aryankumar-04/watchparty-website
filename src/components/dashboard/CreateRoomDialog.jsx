import React, { useState, useEffect, useLayoutEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { Copy } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useSettings } from '../../context/SettingsContext'
import { createRoom, joinRoom, parseRoomCodeFromUrl, rememberRoomAccountAccess } from '../../services/roomService'
import { validateAvatarFile } from '../../services/avatar'
import { isNetworkError, getNetworkMessage } from '../../services/networkUtils'
import { addRoomToUserCache } from '../../services/roomCache'
import RoomImageEditorModal from './RoomImageEditorModal'

export default function CreateRoomDialog({ isOpen, onClose, onToast, onCreated, initialRoomName = '', initialMode = 'create' }) {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { displayName, username, avatarSrc } = useSettings()

  const [dialogMode, setDialogMode] = useState('create') // 'create' | 'join'
  const [isTransitioning, setIsTransitioning] = useState(false)
  const [containerHeight, setContainerHeight] = useState(null)
  const [roomName, setRoomName] = useState(initialRoomName)
  const [isFriendRoomChecked, setIsFriendRoomChecked] = useState(true)
  const [avatarBlob, setAvatarBlob] = useState(null)
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState(null)
  const [uploadedRoomAvatarUrl, setUploadedRoomAvatarUrl] = useState(null)
  const [rawImageForCrop, setRawImageForCrop] = useState(null)
  const [isCropperOpen, setIsCropperOpen] = useState(false)
  const [isCreating, setIsCreating] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  // Join Room state
  const [joinLink, setJoinLink] = useState('')
  const [isJoining, setIsJoining] = useState(false)
  const [joinErrorMessage, setJoinErrorMessage] = useState('')
  const [createdRoom, setCreatedRoom] = useState(null)

  const inputRef = useRef(null)
  const joinInputRef = useRef(null)
  const fileInputRef = useRef(null)
  const containerRef = useRef(null)
  const joinViewRef = useRef(null)
  const createViewRef = useRef(null)
  const createdViewRef = useRef(null)
  const createdLinkInputRef = useRef(null)
  const wasOpenRef = useRef(false)
  const transitionTimeoutRef = useRef(null)
  const isCreatingRef = useRef(false)

  // Dynamically measure active view height for smooth animated resizing
  useLayoutEffect(() => {
    if (!isOpen) return

    const updateHeight = () => {
      const activeEl = dialogMode === 'join'
        ? joinViewRef.current
        : dialogMode === 'created' ? createdViewRef.current : createViewRef.current
      if (activeEl) {
        const height = activeEl.offsetHeight
        if (height > 0) {
          setContainerHeight(height)
        }
      }
    }

    updateHeight()

    let ro = null
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        updateHeight()
      })
      if (joinViewRef.current) ro.observe(joinViewRef.current)
      if (createViewRef.current) ro.observe(createViewRef.current)
      if (createdViewRef.current) ro.observe(createdViewRef.current)
    }

    return () => {
      if (ro) ro.disconnect()
    }
  }, [isOpen, dialogMode, joinErrorMessage, errorMessage])

  useEffect(() => {
    if (isOpen) {
      if (!wasOpenRef.current) {
        setDialogMode(initialMode === 'join' ? 'join' : 'create')
        setIsTransitioning(false)
        if (transitionTimeoutRef.current) clearTimeout(transitionTimeoutRef.current)
        setRoomName(initialRoomName || '')
        setIsFriendRoomChecked(true)
        setErrorMessage('')
        setIsCreating(false)
        isCreatingRef.current = false
        setAvatarBlob(null)
        setAvatarPreviewUrl(null)
        setUploadedRoomAvatarUrl(null)
        setJoinLink('')
        setIsJoining(false)
        setJoinErrorMessage('')
        setCreatedRoom(null)
        setContainerHeight(null)

        if (containerRef.current) {
          containerRef.current.scrollLeft = 0
          containerRef.current.scrollTop = 0
        }

        // Focus the active view on fresh open.
        setTimeout(() => {
          const activeInput = initialMode === 'join' ? joinInputRef.current : inputRef.current
          if (activeInput) {
            activeInput.focus()
            activeInput.select()
          }
        }, 50)
      }
      document.body.style.overflow = 'hidden'
    } else {
      setDialogMode('create')
      setIsTransitioning(false)
      if (transitionTimeoutRef.current) clearTimeout(transitionTimeoutRef.current)
      setJoinLink('')
      setJoinErrorMessage('')
      setCreatedRoom(null)
      setErrorMessage('')
      setIsJoining(false)
      setIsCreating(false)
      setContainerHeight(null)
      if (containerRef.current) {
        containerRef.current.scrollLeft = 0
        containerRef.current.scrollTop = 0
      }
      document.body.style.overflow = ''
    }
    wasOpenRef.current = isOpen

    return () => {
      document.body.style.overflow = ''
      if (transitionTimeoutRef.current) clearTimeout(transitionTimeoutRef.current)
    }
  }, [isOpen, initialRoomName, initialMode])

  // Handle escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen && !isCropperOpen && !isCreating && !isJoining) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, isCropperOpen, isCreating, isJoining, onClose])

  // Clean up object URLs on unmount
  useEffect(() => {
    return () => {
      if (avatarPreviewUrl) {
        URL.revokeObjectURL(avatarPreviewUrl)
      }
    }
  }, [avatarPreviewUrl])

  if (!isOpen) return null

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
    // Clear input so same file can be re-selected if desired
    e.target.value = ''
  }

  const handleCropComplete = ({ blob, previewUrl }) => {
    if (avatarPreviewUrl) {
      URL.revokeObjectURL(avatarPreviewUrl)
    }
    setAvatarBlob(blob)
    setAvatarPreviewUrl(previewUrl)
    setUploadedRoomAvatarUrl(null)
  }

  const handleCreate = async () => {
    if (isCreating || isCreatingRef.current) return

    const trimmed = roomName.trim()
    if (!trimmed) {
      setErrorMessage('Room name is required.')
      if (inputRef.current) inputRef.current.focus()
      return
    }

    if (!user || !user.uid) {
      setErrorMessage('You must be signed in to create a room.')
      return
    }

    isCreatingRef.current = true
    setIsCreating(true)
    setErrorMessage('')

    try {
      const ownerAvatar = avatarSrc
      let roomAvatarPublicId = null
      if (avatarBlob && !uploadedRoomAvatarUrl) {
        const uidPrefix = String(user.uid).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64)
        const randomId = typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID().replace(/-/g, '')
          : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`
        roomAvatarPublicId = `room-avatar-${uidPrefix}-${randomId}`
      }

      const result = await createRoom({
        uid: user.uid,
        userDisplayName: displayName || user.displayName || 'User',
        username: username || displayName || 'User',
        roomTitle: trimmed,
        roomAvatarBlob: avatarBlob,
        roomAvatarUrl: uploadedRoomAvatarUrl,
        roomAvatarPublicId,
        onRoomAvatarUploaded: setUploadedRoomAvatarUrl,
        visibility: isFriendRoomChecked ? 'public' : 'private',
        ownerAvatar,
      })

      // Add to user's browser cache directly (0 Firestore reads required)
      addRoomToUserCache(user.uid, result)
      rememberRoomAccountAccess(user.uid, result.roomCode, true)
      onCreated?.(result)
      setCreatedRoom(result)
      setDialogMode('created')
      setIsTransitioning(true)
      if (containerRef.current) {
        containerRef.current.scrollLeft = 0
        containerRef.current.scrollTop = 0
      }
      if (transitionTimeoutRef.current) clearTimeout(transitionTimeoutRef.current)
      transitionTimeoutRef.current = setTimeout(() => {
        setIsTransitioning(false)
        if (containerRef.current) {
          containerRef.current.scrollLeft = 0
          containerRef.current.scrollTop = 0
        }
      }, 310)
    } catch (err) {
      console.error('Error creating room:', err)
      // Stop spinner, keep inputs and chosen image intact, show network error or server message
      if (isNetworkError(err)) {
        setErrorMessage(getNetworkMessage(err))
      } else {
        setErrorMessage(err.message || 'Failed to create room. Please try again.')
      }
    } finally {
      isCreatingRef.current = false
      setIsCreating(false)
    }
  }

  const handleJoin = async () => {
    if (isJoining || isCreating) return

    const code = parseRoomCodeFromUrl(joinLink)
    if (!code) {
      setJoinErrorMessage('Please enter a valid room link.')
      if (joinInputRef.current) joinInputRef.current.focus()
      return
    }

    if (!user || !user.uid) {
      setJoinErrorMessage('You must be signed in to join a room.')
      return
    }

    setIsJoining(true)
    setJoinErrorMessage('')

    try {
      const result = await joinRoom({
        joinerUid: user.uid,
        roomCode: code,
      })

      rememberRoomAccountAccess(user.uid, result.roomCode || code, true)

      onClose()
      navigate(`/room/${result.roomCode || code}`)
    } catch (err) {
      console.error('Error joining room:', err)
      if (isNetworkError(err)) {
        setJoinErrorMessage(getNetworkMessage(err))
      } else {
        setJoinErrorMessage(err.message || 'Failed to join room. Please check the link.')
      }
    } finally {
      setIsJoining(false)
    }
  }

  const createdRoomLink = createdRoom?.roomCode && typeof window !== 'undefined'
    ? `${window.location.origin}/room/${createdRoom.roomCode}`
    : ''

  const handleCopyCreatedRoomLink = async () => {
    if (!createdRoomLink) return
    let copied = false
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard API is unavailable')
      await navigator.clipboard.writeText(createdRoomLink)
      copied = true
    } catch {
      let textarea = null
      try {
        textarea = document.createElement('textarea')
        textarea.value = createdRoomLink
        textarea.setAttribute('readonly', '')
        textarea.style.position = 'fixed'
        textarea.style.opacity = '0'
        textarea.style.pointerEvents = 'none'
        document.body.appendChild(textarea)
        textarea.select()
        copied = document.execCommand('copy')
      } catch {
        copied = false
      } finally {
        textarea?.remove()
      }
    }

    onToast?.(copied
      ? { type: 'success', title: 'Copied', message: 'Room link copied to clipboard.' }
      : { type: 'error', title: 'Could not copy room link', message: 'You can select the link and copy it manually.' })
  }

  const handleStartBrowsing = () => {
    const roomCode = createdRoom?.roomCode
    if (!roomCode) return
    rememberRoomAccountAccess(user?.uid, roomCode, true)
    onClose()
    navigate(`/room/${roomCode}`)
  }

  const handleSwitchToJoin = () => {
    if (isCreating || isJoining || isTransitioning) return
    setIsTransitioning(true)
    setDialogMode('join')
    setJoinErrorMessage('')

    if (containerRef.current) {
      containerRef.current.scrollLeft = 0
      containerRef.current.scrollTop = 0
    }

    if (transitionTimeoutRef.current) clearTimeout(transitionTimeoutRef.current)
    transitionTimeoutRef.current = setTimeout(() => {
      setIsTransitioning(false)
      if (containerRef.current) {
        containerRef.current.scrollLeft = 0
        containerRef.current.scrollTop = 0
      }
      if (joinInputRef.current) {
        joinInputRef.current.focus()
        joinInputRef.current.select()
      }
    }, 310)
  }

  const handleSwitchToCreate = () => {
    if (isCreating || isJoining || isTransitioning) return
    setIsTransitioning(true)
    setDialogMode('create')
    setErrorMessage('')

    if (containerRef.current) {
      containerRef.current.scrollLeft = 0
      containerRef.current.scrollTop = 0
    }

    if (transitionTimeoutRef.current) clearTimeout(transitionTimeoutRef.current)
    transitionTimeoutRef.current = setTimeout(() => {
      setIsTransitioning(false)
      if (containerRef.current) {
        containerRef.current.scrollLeft = 0
        containerRef.current.scrollTop = 0
      }
      if (inputRef.current) {
        inputRef.current.focus()
        inputRef.current.select()
      }
    }, 310)
  }

  return (
    <>
      <div
        className="fixed inset-0 z-[1000] flex items-center justify-center bg-[rgba(20,20,20,0.8)] backdrop-blur-[2px] p-4 select-none animate-fadeIn"
        onClick={(e) => {
          if (e.target === e.currentTarget && !isCreating && !isJoining) onClose()
        }}
      >
        {/* Dialog container with smooth transition between modes */}
        <div
          ref={containerRef}
          onScroll={(e) => {
            e.currentTarget.scrollLeft = 0
            e.currentTarget.scrollTop = 0
          }}
          className={`relative bg-[var(--hb-bg-100)] rounded-[4px] shadow-[0_0_14px_0_rgba(0,0,0,0.1)] overflow-hidden w-[calc(100vw-32px)] text-[var(--hb-on-bg-primary)] font-lato transition-all duration-300 ease-in-out ${
            dialogMode === 'join' || dialogMode === 'created'
              ? 'max-w-[400px] md:w-[calc(100vw-80px)] md:max-w-[440px]'
              : 'max-w-[400px] md:w-[calc(100vw-80px)] md:max-w-[480px]'
          }`}
          style={{
            height: containerHeight ? `${containerHeight}px` : undefined,
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Hidden file input safely nested with stopPropagation */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onClick={(e) => e.stopPropagation()}
            onChange={handleFileChange}
          />

          {/* Close Button X (fixed at top-right of container) */}
          <button
            type="button"
            onClick={onClose}
            disabled={isCreating || isJoining}
            className="absolute top-4 right-4 md:top-6 md:right-6 w-8 h-8 flex items-center justify-center rounded cursor-pointer text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] hover:bg-[var(--hb-bg-screen)] active:bg-[var(--hb-bg-screen-lighten)] transition-colors border-none bg-transparent p-0 z-[200] disabled:opacity-50"
            title="Close"
            aria-label="Close"
          >
            <svg className="w-6 h-6 fill-current" viewBox="0 0 24 24">
              <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12 19 6.41z" />
            </svg>
          </button>

          {/* VIEW 1: JOIN ROOM (Slides in from left on Create->Join, slides out to left on Join->Create) */}
          <div
            ref={joinViewRef}
            className="absolute top-0 left-0 w-full pt-4 md:pt-6 px-4 md:px-6 pb-4 md:pb-6 flex flex-col transition-transform duration-300 ease-in-out"
            style={{
              transform: dialogMode === 'join' ? 'translateX(0%)' : 'translateX(-100%)',
              visibility: dialogMode === 'join' || isTransitioning ? 'visible' : 'hidden',
              pointerEvents: dialogMode === 'join' && !isTransitioning ? 'auto' : 'none',
            }}
            aria-hidden={dialogMode !== 'join'}
          >
            <div>
              <h3 className="text-[22px] font-bold text-[var(--hb-on-bg-primary)] mb-4 pr-8 flex items-center leading-tight">
                Join Room
              </h3>

              <div className="joinRoomForm flex flex-col py-2">
                <label
                  htmlFor="join-invite-link-input"
                  className="block text-[12px] font-bold text-[var(--hb-on-bg-secondary)] tracking-[1.25px] uppercase mb-2 select-none"
                >
                  ACTIVE INVITE LINK
                </label>
                <input
                  id="join-invite-link-input"
                  ref={joinInputRef}
                  type="text"
                  value={joinLink}
                  disabled={isJoining}
                  tabIndex={dialogMode === 'join' ? 0 : -1}
                  onChange={(e) => {
                    setJoinLink(e.target.value)
                    if (joinErrorMessage) setJoinErrorMessage('')
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      handleJoin()
                    }
                  }}
                  placeholder="Paste link or room code..."
                  className="w-full h-[40px] px-3 bg-[var(--hb-bg-screen)] hover:bg-[var(--hb-bg-screen-lighten)] focus:bg-[var(--hb-bg-screen-lighten)] border border-[var(--hb-on-bg-disabled)] focus:border-[var(--hb-purple)] rounded-[4px] text-[var(--hb-on-bg-primary)] text-[16px] outline-none transition-colors"
                />
                {joinErrorMessage && (
                  <span className="text-[var(--hb-red)] text-[13px] mt-2 font-normal block leading-tight">
                    {joinErrorMessage}
                  </span>
                )}
              </div>
            </div>

            {/* Join Room Footer */}
            <div className="dialog-footer relative z-[200] flex items-center justify-between w-full mt-6 bg-[var(--hb-bg-100)]">
              <button
                type="button"
                disabled={isJoining || isTransitioning}
                tabIndex={dialogMode === 'join' ? 0 : -1}
                onClick={handleSwitchToCreate}
                className="flex items-center text-[var(--hb-purple)] hover:text-[var(--hb-purple-lighten)] active:text-[var(--hb-purple-darken)] font-semibold text-[15px] md:text-[16px] bg-transparent border-0 cursor-pointer p-0 select-none transition-colors disabled:opacity-50"
              >
                <span className="text-[18px] mr-1 leading-none font-bold">+</span>
                <span>Create new room</span>
              </button>

              <button
                type="button"
                onClick={handleJoin}
                disabled={isJoining || isTransitioning}
                tabIndex={dialogMode === 'join' ? 0 : -1}
                className="dialog-primary-btn h-[38px] px-6 bg-[var(--hb-purple)] hover:bg-[var(--hb-purple-lighten)] active:bg-[var(--hb-purple-darken)] text-[var(--hb-on-accent)] font-semibold text-[16px] rounded-[4px] border-none cursor-pointer flex items-center justify-center transition-colors ml-auto select-none disabled:opacity-60"
              >
                {isJoining ? (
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
                    <span>Joining...</span>
                  </div>
                ) : (
                  'Join'
                )}
              </button>
            </div>
          </div>

          {/* VIEW 2: CREATE ROOM (Slides out to right on Create->Join, slides in from right on Join->Create) */}
          <div
            ref={createViewRef}
            className="absolute top-0 left-0 w-full pt-4 md:pt-6 px-4 md:px-6 pb-4 md:pb-6 flex flex-col transition-transform duration-300 ease-in-out"
            style={{
              transform: dialogMode === 'create'
                ? 'translateX(0%)'
                : dialogMode === 'created' ? 'translateX(-100%)' : 'translateX(100%)',
              visibility: dialogMode === 'create' || isTransitioning ? 'visible' : 'hidden',
              pointerEvents: dialogMode === 'create' && !isTransitioning ? 'auto' : 'none',
            }}
            aria-hidden={dialogMode !== 'create'}
          >
            <div>
              <h3 className="text-[22px] font-bold text-[var(--hb-on-bg-primary)] mb-4 pr-8 flex items-center leading-tight">
                Create Room
              </h3>

              {/* Form */}
              <div className="newRoomForm_294e0 flex flex-col py-2">
                {/* Row: Upload circle + Room name */}
                <div className="row_3s6Xk flex justify-between items-center">
                  {/* Upload circle */}
                  <div
                    onClick={() => {
                      if (!isCreating && fileInputRef.current) {
                        fileInputRef.current.click()
                      }
                    }}
                    className="roomPic_3uUdi w-[88px] h-[88px] mr-4 border-2 border-dashed border-[var(--hb-on-bg-disabled)] hover:border-[var(--hb-on-bg-secondary)] rounded-full flex flex-col items-center justify-center cursor-pointer hover:bg-[var(--hb-bg-screen)] transition-all flex-shrink-0 select-none group overflow-hidden relative"
                    title="Upload room picture"
                  >
                    {avatarPreviewUrl ? (
                      <div className="w-full h-full relative group">
                        <img
                          src={avatarPreviewUrl}
                          alt="Room Avatar Preview"
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center transition-opacity">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--hb-on-bg-primary)]">
                            Edit
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="emptyPlaceholder_Jw9lO flex flex-col items-center pb-[2px] uppercase">
                        <svg
                          className="w-6 h-6 text-[var(--hb-on-bg-secondary)] group-hover:text-[var(--hb-on-bg-primary)] transition-colors"
                          viewBox="0 0 25 25"
                          fill="none"
                        >
                          <g clipPath="url(#clip0_upload)">
                            <path
                              d="M5.102 3.482a2 2 0 00-2 2v14a2 2 0 002 2h9.09c-.06-.33-.09-.66-.09-1 0-.68.12-1.36.35-2h-9.35l3.5-4.5 2.5 3 3.5-4.5 2.23 2.97c.97-.63 2.11-.97 3.27-.97.34 0 .67.03 1 .09v-9.09a2 2 0 00-2-2h-14zm14 13v3h-3v2h3v3h2v-3h3v-2h-3v-3h-2z"
                              fill="currentColor"
                            />
                          </g>
                          <defs>
                            <clipPath id="clip0_upload">
                              <path fill="#fff" transform="translate(.102 .482)" d="M0 0h24v24H0z" />
                            </clipPath>
                          </defs>
                        </svg>
                        <span className="placeholderText_Thy-u mt-1 text-[var(--hb-on-bg-primary)] text-[14px] font-bold tracking-wider">
                          Upload
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Room name column: label above field */}
                  <div className="roomName_2lRHL flex-1 min-w-0 mx-0.5 flex flex-col">
                    <label
                      htmlFor="room-name-dialog-input"
                      className="text-[13px] font-semibold uppercase tracking-wider text-[var(--hb-on-bg-secondary)] mb-2 select-none"
                    >
                      Room name
                    </label>
                    <input
                      ref={inputRef}
                      id="room-name-dialog-input"
                      type="text"
                      value={roomName}
                      disabled={isCreating}
                      tabIndex={dialogMode === 'create' ? 0 : -1}
                      onChange={(e) => {
                        setRoomName(e.target.value)
                        if (errorMessage) setErrorMessage('')
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          handleCreate()
                        }
                      }}
                      placeholder="My Awesome Room!"
                      className="w-full h-[42px] bg-[var(--hb-bg-screen)] hover:bg-[var(--hb-bg-screen-lighten)] text-[var(--hb-on-bg-primary)] text-[16px] rounded-[4px] px-3 outline-none border border-[var(--hb-on-bg-disabled)] focus:border-[var(--hb-on-bg-primary)] transition-colors font-lato disabled:opacity-50"
                    />
                    {errorMessage && (
                      <span className="text-[var(--hb-red)] text-[13px] mt-1.5 font-normal block leading-tight">
                        {errorMessage}
                      </span>
                    )}
                  </div>
                </div>

                {/* Checkbox Row */}
                <div className="checkboxRow_31qWz w-full my-6 md:px-4 flex items-start">
                  <button
                    type="button"
                    role="checkbox"
                    disabled={isCreating}
                    tabIndex={dialogMode === 'create' ? 0 : -1}
                    aria-checked={isFriendRoomChecked}
                    onClick={() => setIsFriendRoomChecked(!isFriendRoomChecked)}
                    className={`w-[22px] h-[22px] mt-1 rounded-[4px] border-2 flex items-center justify-center cursor-pointer flex-shrink-0 transition-colors p-0 outline-none disabled:opacity-50 ${
                      isFriendRoomChecked
                        ? 'bg-[var(--hb-purple)] border-[var(--hb-purple)]'
                        : 'bg-[var(--hb-bg-screen)] border-[var(--hb-on-bg-disabled)] hover:border-[var(--hb-on-bg-secondary)]'
                    }`}
                  >
                    {isFriendRoomChecked && (
                      <svg className="w-3.5 h-3.5 text-[var(--hb-on-accent)] stroke-current" viewBox="0 0 14 14" fill="none">
                        <path
                          d="M11.6666 3.5L5.24992 9.91667L2.33325 7"
                          stroke="currentColor"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    )}
                  </button>

                  <div
                    className="ml-2.5 cursor-pointer select-none text-left"
                    onClick={() => {
                      if (!isCreating) setIsFriendRoomChecked(!isFriendRoomChecked)
                    }}
                  >
                    <h4 className="text-[16px] font-bold text-[var(--hb-on-bg-primary)] mb-1 leading-snug">
                      Make room visible to friends and their friends
                    </h4>
                    <p className="text-[14px] font-normal text-[var(--hb-on-bg-secondary)] leading-[1.4]">
                      This will display the room card on their home page. They will be required to &quot;knock&quot; if they want to join, however.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Create Room Footer */}
            <div className="dialog-footer relative z-[200] flex items-center justify-between w-full pt-2 bg-[var(--hb-bg-100)]">
              <button
                type="button"
                disabled={isCreating || isTransitioning}
                tabIndex={dialogMode === 'create' ? 0 : -1}
                onClick={handleSwitchToJoin}
                className="dialog-secondary-btn flex items-center text-[var(--hb-purple)] hover:text-[var(--hb-purple-lighten)] active:text-[var(--hb-purple-darken)] font-semibold text-[16px] bg-transparent border-0 cursor-pointer p-0 select-none transition-colors disabled:opacity-50"
              >
                <svg className="w-5 h-5 mr-1.5 -ml-0.5 fill-current" viewBox="0 0 24 24">
                  <path d="M10.59 13.41c.41.39.41 1.03 0 1.42-.39.39-1.03.39-1.42 0a5.003 5.003 0 010-7.07l3.54-3.54a5.003 5.003 0 017.07 0 5.003 5.003 0 010 7.07l-1.49 1.49c.01-.82-.12-1.64-.4-2.42l.47-.48a2.982 2.982 0 000-4.24 2.982 2.982 0 00-4.24 0l-3.53 3.53a2.982 2.982 0 000 4.24zm2.82-4.24c.39-.39 1.03-.39 1.42 0a5.003 5.003 0 010 7.07l-3.54 3.54a5.003 5.003 0 01-7.07 0 5.003 5.003 0 010-7.07l1.49-1.49c-.01.82.12 1.64.4 2.43l-.47.47a2.982 2.982 0 000 4.24 2.982 2.982 0 004.24 0l3.53-3.53a2.982 2.982 0 000-4.24.973.973 0 010-1.42z" />
                </svg>
                <span>Join with link</span>
              </button>

              <button
                type="button"
                onClick={handleCreate}
                disabled={isCreating || isTransitioning}
                tabIndex={dialogMode === 'create' ? 0 : -1}
                className="dialog-primary-btn h-[38px] px-4 bg-[var(--hb-purple)] hover:bg-[var(--hb-purple-lighten)] active:bg-[var(--hb-purple-darken)] text-[var(--hb-on-accent)] font-semibold text-[16px] rounded-[4px] border-none cursor-pointer flex items-center justify-center transition-colors ml-auto select-none disabled:opacity-60"
              >
                {isCreating ? (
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
                    <span>Creating...</span>
                  </div>
                ) : (
                  'Create'
                )}
              </button>
            </div>
          </div>

          {/* VIEW 3: ROOM CREATED (reuses the Create/Join slide and resize transition) */}
          <div
            ref={createdViewRef}
            className="absolute top-0 left-0 w-full pt-4 md:pt-6 px-4 md:px-6 pb-4 md:pb-6 flex flex-col transition-transform duration-300 ease-in-out"
            style={{
              transform: dialogMode === 'created' ? 'translateX(0%)' : 'translateX(100%)',
              visibility: dialogMode === 'created' || isTransitioning ? 'visible' : 'hidden',
              pointerEvents: dialogMode === 'created' && !isTransitioning ? 'auto' : 'none',
            }}
            aria-hidden={dialogMode !== 'created'}
          >
            <div>
              <h3 className="text-[22px] font-bold text-[var(--hb-on-bg-primary)] mb-4 pr-8 flex items-center leading-tight">
                Room Created!
              </h3>
              <div className="flex flex-col py-2">
                <label
                  htmlFor="created-room-share-link"
                  className="block text-[12px] font-bold text-[var(--hb-on-bg-secondary)] tracking-[1.25px] uppercase mb-2 select-none"
                >
                  Share this link with your friends:
                </label>
                <input
                  ref={createdLinkInputRef}
                  id="created-room-share-link"
                  type="text"
                  readOnly
                  value={createdRoomLink}
                  className="w-full h-[40px] px-3 bg-[var(--hb-bg-screen)] border border-[var(--hb-on-bg-disabled)] rounded-[4px] text-[var(--hb-on-bg-primary)] text-[16px] outline-none"
                  aria-label="Room invite link"
                />
              </div>
            </div>
            <div className="dialog-footer relative z-[200] flex items-center justify-between w-full mt-6 bg-[var(--hb-bg-100)]">
              <button
                type="button"
                onClick={handleCopyCreatedRoomLink}
                disabled={isTransitioning || !createdRoomLink}
                tabIndex={dialogMode === 'created' ? 0 : -1}
                className="flex items-center text-[var(--hb-purple)] hover:text-[var(--hb-purple-lighten)] active:text-[var(--hb-purple-darken)] font-semibold text-[15px] md:text-[16px] bg-transparent border-0 cursor-pointer p-0 select-none transition-colors disabled:opacity-50"
              >
                <Copy className="w-4 h-4 mr-1.5" />
                <span>Copy link</span>
              </button>
              <button
                type="button"
                onClick={handleStartBrowsing}
                disabled={isTransitioning || !createdRoomLink}
                tabIndex={dialogMode === 'created' ? 0 : -1}
                className="dialog-primary-btn h-[38px] px-4 bg-[var(--hb-purple)] hover:bg-[var(--hb-purple-lighten)] active:bg-[var(--hb-purple-darken)] text-[var(--hb-on-accent)] font-semibold text-[16px] rounded-[4px] border-none cursor-pointer flex items-center justify-center transition-colors ml-auto select-none disabled:opacity-60"
              >
                Start Browsing
              </button>
            </div>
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
