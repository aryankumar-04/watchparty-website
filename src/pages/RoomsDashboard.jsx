import React, { useState, useEffect, useRef, useMemo } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { getUserRooms, getJoinedRooms, refreshJoinedRooms, removeJoinedRoom, cleanupDeletedJoinedRoom, subscribeToUserRooms, subscribeToRoomRecords } from '../services/roomService'
import {
  getCachedUserRooms,
  setCachedUserRooms,
  getCachedJoinedRooms,
  setCachedJoinedRooms,
  isJoinedRoomsCacheStale,
  syncActiveUserRoomsCache,
  removeRoomFromCache,
} from '../services/roomCache'
import { isNetworkError, getNetworkMessage } from '../services/networkUtils'
import AppSidebar from '../components/common/AppSidebar'
import MobileBottomNav from '../components/common/MobileBottomNav'
import ToastNotice from '../components/common/ToastNotice'
import RoomCard from '../components/dashboard/RoomCard'
import RoomCardSkeleton from '../components/dashboard/RoomCardSkeleton'
import CreateRoomDialog from '../components/dashboard/CreateRoomDialog'
import DeleteRoomDialog from '../components/dashboard/DeleteRoomDialog'
import EditRoomDialog from '../components/dashboard/EditRoomDialog'
import { bannerOptions } from '../data/mockData'
import { useSettings } from '../context/SettingsContext'
import { Plus, Check, Link2 } from 'lucide-react'

function mergeRooms(ownedRooms = [], joinedRooms = []) {
  const seen = new Set()
  const all = []
  for (const r of [...(ownedRooms || []), ...(joinedRooms || [])]) {
    if (!r) continue
    const key = r.roomCode || r.roomId || r.id
    if (key) {
      if (seen.has(key)) continue
      seen.add(key)
    }
    all.push(r)
  }
  return all.sort((a, b) => {
    const timeA = a.createdAt?.seconds ? a.createdAt.seconds * 1000 : (a.createdAt ? new Date(a.createdAt).getTime() : 0)
    const timeB = b.createdAt?.seconds ? b.createdAt.seconds * 1000 : (b.createdAt ? new Date(b.createdAt).getTime() : 0)
    return timeA - timeB
  })
}

/**
 * Applies the authoritative roomCodes mirror data onto room card objects.
 * Joined rooms keep a denormalized copy of the room details (including the
 * avatar) from the moment they were joined. That copy can be stale after an
 * owner/admin edits the room, so the live roomCodes record must win whenever
 * it is available.
 */
function applyRoomRecordStatuses(rooms = [], statuses = {}) {
  if (!Array.isArray(rooms) || rooms.length === 0) return rooms
  let hasAnyChange = false
  const next = rooms.map((room) => {
    const code = room.roomCode || room.roomId || room.id
    const data = statuses[code]?.data
    if (!data) return room
    const currentTitle = room.roomTitle || room.name
    const hasTitleChange = data.roomTitle !== undefined && data.roomTitle !== currentTitle
    const hasAvatarUrlChange = data.roomAvatarUrl !== undefined && data.roomAvatarUrl !== room.roomAvatarUrl
    const hasAvatarFlagChange = data.roomAvatar !== undefined && data.roomAvatar !== room.roomAvatar
    const hasAdminChange = Array.isArray(data.admins) && (
      !Array.isArray(room.admins) ||
      data.admins.length !== room.admins.length ||
      data.admins.some((adminUid, index) => adminUid !== room.admins[index])
    )
    if (!hasTitleChange && !hasAvatarUrlChange && !hasAvatarFlagChange && !hasAdminChange) return room
    hasAnyChange = true
    return {
      ...room,
      ...(data.roomTitle !== undefined ? { roomTitle: data.roomTitle } : {}),
      ...(data.roomAvatar !== undefined ? { roomAvatar: data.roomAvatar } : {}),
      ...(data.roomAvatarUrl !== undefined ? { roomAvatarUrl: data.roomAvatarUrl } : {}),
      ...(Array.isArray(data.admins) ? { admins: data.admins } : {}),
      roomAvatarResolved: true,
    }
  })
  return hasAnyChange ? next : rooms
}

async function copyRoomCodeToClipboard(roomCode) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(roomCode)
      return
    }
  } catch {
    // Fall back to the browser's copy command when Clipboard API access is blocked.
  }

  const textArea = document.createElement('textarea')
  textArea.value = roomCode
  textArea.setAttribute('readonly', '')
  textArea.style.position = 'fixed'
  textArea.style.left = '-9999px'
  textArea.style.top = '0'
  document.body.appendChild(textArea)
  try {
    textArea.select()
    textArea.setSelectionRange(0, textArea.value.length)
    if (!document.execCommand?.('copy')) throw new Error('Clipboard copy failed')
  } finally {
    textArea.remove()
  }
}

export default function RoomsDashboard() {
  const navigate = useNavigate()
  const location = useLocation()
  const { displayName, avatarSrc, user } = useSettings()

  // Initialize immediately from browser cache if available (0 Firestore reads)
  const [rooms, setRooms] = useState(() => {
    if (user?.uid) {
      const cachedOwned = getCachedUserRooms(user.uid) || []
      const cachedJoined = getCachedJoinedRooms(user.uid) || []
      return mergeRooms(cachedOwned, cachedJoined)
    }
    return []
  })
  const [isRotating, setIsRotating] = useState(false)
  const [copyFeedback, setCopyFeedback] = useState(false)
  const [isCreateRoomOpen, setIsCreateRoomOpen] = useState(false)
  const [dialogInitialMode, setDialogInitialMode] = useState('create')
  const [roomToEdit, setRoomToEdit] = useState(null)
  const [roomToDelete, setRoomToDelete] = useState(null)
  const [errorMessage, setErrorMessage] = useState('')
  const [navigationToast, setNavigationToast] = useState(null)
  const [areRoomsResolved, setAreRoomsResolved] = useState(false)
  const [roomLiveStatuses, setRoomLiveStatuses] = useState({})
  const [roomRecordStatuses, setRoomRecordStatuses] = useState({})

  const hasLoadedRef = useRef(false)
  const lastLoadFailedRef = useRef(false)
  const currentRoomCodesRef = useRef([])
  const roomRecordsSubscriptionRef = useRef(null)
  const joinedRoomCleanupInFlightRef = useRef(new Set())
  const roomRecordStatusesRef = useRef({})
  const roomsRef = useRef(rooms)
  roomsRef.current = rooms
  const reconcileRoomListenersRef = useRef(null)
  const roomCodesKey = useMemo(() => {
    return rooms.map((room) => room.roomCode || room.roomId || room.id).filter(Boolean).sort().join(',')
  }, [rooms])
  currentRoomCodesRef.current = rooms.map((room) => room.roomCode || room.roomId || room.id).filter(Boolean)

  useEffect(() => {
    if (!user?.uid) {
      setRoomLiveStatuses({})
      return undefined
    }

    setRoomLiveStatuses({})
    let active = true
    let subscribeRoomLiveStatus = null
    let roomLiveStatusLoadFailed = false
    const subscriptions = new Map()

    const reconcile = () => {
      if (!active) return
      const desiredCodes = new Set(currentRoomCodesRef.current)
      if (!subscribeRoomLiveStatus) {
        if (roomLiveStatusLoadFailed) {
          setRoomLiveStatuses((current) => ({
            ...current,
            ...Object.fromEntries(Array.from(desiredCodes, (code) => [code, { online: false, resolved: true }])),
          }))
        }
        return
      }
      subscriptions.forEach((unsubscribe, code) => {
        if (desiredCodes.has(code)) return
        unsubscribe()
        subscriptions.delete(code)
        setRoomLiveStatuses((current) => {
          if (!(code in current)) return current
          const next = { ...current }
          delete next[code]
          return next
        })
      })

      desiredCodes.forEach((code) => {
        if (subscriptions.has(code)) return
        setRoomLiveStatuses((current) => ({ ...current, [code]: { online: false, resolved: false } }))
        subscriptions.set(code, subscribeRoomLiveStatus(code, (status) => {
          if (active) setRoomLiveStatuses((current) => ({ ...current, [code]: status }))
        }))
      })
    }

    reconcileRoomListenersRef.current = reconcile
    import('../services/roomLiveStatusService').then((service) => {
      if (!active) return
      subscribeRoomLiveStatus = service.subscribeRoomLiveStatus
      reconcile()
    }).catch((error) => {
      if (import.meta.env.DEV) console.warn('Could not load room live status service:', error)
      roomLiveStatusLoadFailed = true
      reconcile()
    })

    return () => {
      active = false
      reconcileRoomListenersRef.current = null
      subscriptions.forEach((unsubscribe) => unsubscribe())
      subscriptions.clear()
    }
  }, [user?.uid])

  useEffect(() => {
    reconcileRoomListenersRef.current?.()
  }, [roomCodesKey, user?.uid])

  useEffect(() => {
    if (!user?.uid) {
      setRoomRecordStatuses({})
      return undefined
    }

    setRoomRecordStatuses({})
    let active = true
    const subscription = subscribeToRoomRecords(currentRoomCodesRef.current, (statuses) => {
      if (!active) return
      roomRecordStatusesRef.current = statuses
      setRoomRecordStatuses(statuses)
      const missingCodes = new Set(Object.entries(statuses)
        .filter(([, status]) => status.resolved && status.exists === false)
        .map(([code]) => code))

      if (missingCodes.size > 0) {
        setRooms((current) => {
          const next = current.filter((room) => {
            const code = room.roomCode || room.roomId || room.id
            return !missingCodes.has(code)
          })
          return next.length === current.length ? current : next
        })

        roomsRef.current.forEach((room) => {
          const code = room.roomCode || room.roomId || room.id
          if (!missingCodes.has(code)) return
          if (room.isJoined) {
            const cleanupKey = `${user.uid}:${code}`
            if (joinedRoomCleanupInFlightRef.current.has(cleanupKey)) return
            joinedRoomCleanupInFlightRef.current.add(cleanupKey)
            void cleanupDeletedJoinedRoom(user.uid, code).catch(() => {}).finally(() => {
              joinedRoomCleanupInFlightRef.current.delete(cleanupKey)
            })
            return
          }
          removeRoomFromCache(user.uid, room.roomId || room.id, code)
        })
      }

      setRooms((current) => applyRoomRecordStatuses(current, statuses))
    }, (error) => {
      if (import.meta.env.DEV) console.warn('Room record subscription failed:', error)
    })
    roomRecordsSubscriptionRef.current = subscription

    return () => {
      active = false
      roomRecordStatusesRef.current = {}
      subscription.unsubscribe()
      if (roomRecordsSubscriptionRef.current === subscription) roomRecordsSubscriptionRef.current = null
    }
  }, [user?.uid])

  useEffect(() => {
    roomRecordsSubscriptionRef.current?.update(currentRoomCodesRef.current)
  }, [roomCodesKey, user?.uid])

  useEffect(() => {
    const toast = location.state?.toast
    if (!toast) return
    setNavigationToast(toast)
    navigate(location.pathname, { replace: true, state: { ...location.state, toast: null } })
  }, [location.key, location.pathname, location.state, navigate])

  // One-time load on mount or user change: render from cache, only read server if no cache exists
  useEffect(() => {
    if (!user?.uid) {
      setRooms([])
      setAreRoomsResolved(false)
      return
    }

    setAreRoomsResolved(false)
    syncActiveUserRoomsCache(user.uid)

    const unsubscribeRooms = subscribeToUserRooms(
      user.uid,
      ({ ownedRooms, joinedRooms }) => {
        setRooms(applyRoomRecordStatuses(
          mergeRooms(ownedRooms, joinedRooms),
          roomRecordStatusesRef.current
        ))
        setAreRoomsResolved(true)
      },
      (err) => console.warn('Room subscription failed:', err)
    )

    const cachedOwned = getCachedUserRooms(user.uid)
    const cachedJoined = getCachedJoinedRooms(user.uid)

    if (cachedOwned || cachedJoined) {
      setRooms(applyRoomRecordStatuses(
        mergeRooms(cachedOwned || [], cachedJoined || []),
        roomRecordStatusesRef.current
      ))
      // A cached value for both collections is a complete room list. If either
      // collection is absent, wait for the existing Firebase reads before
      // deciding whether to show the empty state.
      if (cachedOwned && cachedJoined) {
        hasLoadedRef.current = true
        lastLoadFailedRef.current = false
        setAreRoomsResolved(true)

        // Check if joined rooms cache is older than freshness window (10 min).
        if (isJoinedRoomsCacheStale(user.uid)) {
          refreshJoinedData(user.uid, cachedJoined)
        }
      } else {
        loadAllFromServer(user.uid)
      }
    } else {
      // First login in this browser / device: execute ONE server read then cache
      loadAllFromServer(user.uid)
    }

    const handleOnline = () => {
      // Re-read only if the last load failed or data was never loaded
      if (lastLoadFailedRef.current || !hasLoadedRef.current) {
        loadAllFromServer(user.uid)
      }
    }

    window.addEventListener('online', handleOnline)
    return () => {
      window.removeEventListener('online', handleOnline)
      unsubscribeRooms()
    }
  }, [user?.uid])

  // Sync state if modal closed after creating or joining
  useEffect(() => {
    if (!isCreateRoomOpen && user?.uid) {
      const cachedOwned = getCachedUserRooms(user.uid) || []
      const cachedJoined = getCachedJoinedRooms(user.uid) || []
      setRooms(applyRoomRecordStatuses(
        mergeRooms(cachedOwned, cachedJoined),
        roomRecordStatusesRef.current
      ))
    }
  }, [isCreateRoomOpen, user?.uid])

  const refreshJoinedData = async (uid, cachedJoined) => {
    try {
      let freshJoined = []
      if (!cachedJoined || cachedJoined.length === 0) {
        freshJoined = await getJoinedRooms(uid)
      } else {
        freshJoined = await refreshJoinedRooms(uid, cachedJoined)
      }
      const currentOwned = getCachedUserRooms(uid) || []
      setRooms(applyRoomRecordStatuses(
        mergeRooms(currentOwned, freshJoined),
        roomRecordStatusesRef.current
      ))
    } catch (err) {
      console.warn('Background joined rooms refresh failed:', err)
    }
  }

  const loadOwnedFromServer = async (uid) => {
    try {
      const serverRooms = await getUserRooms(uid)
      setCachedUserRooms(uid, serverRooms || [])
      const currentJoined = getCachedJoinedRooms(uid) || []
      setRooms(applyRoomRecordStatuses(
        mergeRooms(serverRooms || [], currentJoined),
        roomRecordStatusesRef.current
      ))
    } catch (err) {
      console.warn('Failed to load owned rooms from server:', err)
    }
  }

  const loadAllFromServer = async (uid) => {
    try {
      setErrorMessage('')
      const [serverOwned, serverJoined] = await Promise.all([
        getUserRooms(uid).catch((err) => {
          console.warn('Failed to load owned rooms:', err)
          return getCachedUserRooms(uid) || []
        }),
        getJoinedRooms(uid).catch((err) => {
          console.warn('Failed to load joined rooms:', err)
          return getCachedJoinedRooms(uid) || []
        }),
      ])

      setCachedUserRooms(uid, serverOwned || [])
      setCachedJoinedRooms(uid, serverJoined || [])
      setRooms(applyRoomRecordStatuses(
        mergeRooms(serverOwned || [], serverJoined || []),
        roomRecordStatusesRef.current
      ))
      hasLoadedRef.current = true
      lastLoadFailedRef.current = false
      setAreRoomsResolved(true)
    } catch (err) {
      console.warn('Failed to load rooms from server:', err)
      lastLoadFailedRef.current = true
      const cachedOwned = getCachedUserRooms(uid) || []
      const cachedJoined = getCachedJoinedRooms(uid) || []
      if (cachedOwned.length > 0 || cachedJoined.length > 0) {
        setRooms(applyRoomRecordStatuses(
          mergeRooms(cachedOwned, cachedJoined),
          roomRecordStatusesRef.current
        ))
      } else {
        const msg = isNetworkError(err) ? getNetworkMessage(err) : (err.message || 'Network error')
        setErrorMessage(msg)
      }
    }
  }

  const handleAddRoom = () => {
    setDialogInitialMode('create')
    setIsCreateRoomOpen(true)
  }

  const handleJoinRoom = () => {
    setDialogInitialMode('join')
    setIsCreateRoomOpen(true)
  }

  const handleRemoveRoom = async (room) => {
    const roomCode = room?.roomCode || room?.id
    if (!user?.uid || !roomCode) return

    try {
      await removeJoinedRoom(user.uid, roomCode)
      setRooms((prev) => prev.filter((item) => (item.roomCode || item.id) !== roomCode))
    } catch (err) {
      const msg = isNetworkError(err) ? getNetworkMessage(err) : (err.message || 'Failed to remove room.')
      setErrorMessage(msg)
    }
  }

  const handleShareRoom = async (room) => {
    const roomCode = room?.roomCode || room?.roomId || room?.id
    try {
      if (!roomCode) throw new Error('Room code is unavailable')
      await copyRoomCodeToClipboard(String(roomCode))
      setNavigationToast({ type: 'success', title: 'Copied', message: 'Room code copied to clipboard.' })
    } catch {
      setNavigationToast({ type: 'error', title: 'Copy failed', message: 'Could not copy the room code to the clipboard.' })
    }
  }

  // Refresh icon on dashboard: performs ONE server read on demand
  const handleRefresh = async () => {
    setIsRotating(true)
    setErrorMessage('')
    if (user?.uid) {
      try {
        const cachedJoined = getCachedJoinedRooms(user.uid) || []
        const [serverOwned, freshJoined] = await Promise.all([
          getUserRooms(user.uid),
          cachedJoined.length > 0
            ? refreshJoinedRooms(user.uid, cachedJoined)
            : getJoinedRooms(user.uid),
        ])

        setCachedUserRooms(user.uid, serverOwned || [])
        setRooms(applyRoomRecordStatuses(
          mergeRooms(serverOwned || [], freshJoined || []),
          roomRecordStatusesRef.current
        ))
        lastLoadFailedRef.current = false
      } catch (err) {
        console.warn('Manual refresh error:', err)
        // Keep cached rooms intact and show existing network error message
        const cachedOwned = getCachedUserRooms(user.uid) || []
        const cachedJoined = getCachedJoinedRooms(user.uid) || []
        setRooms(applyRoomRecordStatuses(
          mergeRooms(cachedOwned, cachedJoined),
          roomRecordStatusesRef.current
        ))
        const msg = isNetworkError(err) ? getNetworkMessage(err) : (err.message || 'Network error')
        setErrorMessage(msg)
      }
    }
    setTimeout(() => setIsRotating(false), 600)
  }

  const handleShare = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(window.location.origin)
      setCopyFeedback(true)
      setTimeout(() => setCopyFeedback(false), 2000)
    }
  }

  const availableRooms = rooms.filter((room) => {
    const code = room.roomCode || room.roomId || room.id
    const status = roomRecordStatuses[code]
    return !status?.resolved || status.exists !== false
  })
  const showEmptyState = areRoomsResolved && availableRooms.length === 0
  const allRoomStatusesResolved = availableRooms.every((room) => {
    const code = room.roomCode || room.roomId || room.id
    return !/^[A-Za-z0-9]{10}$/.test(code || '') || roomLiveStatuses[code]?.resolved
  })
  const onlineRooms = availableRooms.filter((room) => roomLiveStatuses[room.roomCode || room.roomId || room.id]?.online)
  const offlineRooms = availableRooms.filter((room) => !roomLiveStatuses[room.roomCode || room.roomId || room.id]?.online)
  const renderRoomCards = (sectionRooms, isOnline = false) => sectionRooms.map((room) => (
    <RoomCard
      key={room.roomCode || room.roomId || room.id}
      room={room}
      isOnline={isOnline}
      onClick={() => navigate(`/room/${room.roomCode || room.id}`)}
      onShare={handleShareRoom}
      onEdit={(r) => setRoomToEdit(r)}
      onDelete={(r) => setRoomToDelete(r)}
      onRemove={handleRemoveRoom}
    />
  ))
  const renderRoomSection = (title, sectionRooms, showRefresh = false, isOnline = false) => (
    <section>
      <div className="px-4 pt-4 pb-2 md:p-0 flex items-center justify-between md:block relative">
        <h3 className="header_3UJYH header_U5hhX font-lato font-bold text-[14px] text-[var(--hb-on-bg-secondary)] tracking-[1.25px] uppercase mb-2">
          {title}
        </h3>
        {showRefresh && (
          <button
            type="button"
            onClick={handleRefresh}
            className="w-8 h-8 flex items-center justify-center bg-transparent border-0 text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] transition-colors cursor-pointer md:absolute md:top-0 md:right-6"
            title="Refresh rooms"
            aria-label="Refresh rooms"
          >
            <svg
              className={`w-7 h-7 fill-current ${isRotating ? 'rotate-[720deg] text-[var(--hb-purple)] transition-transform duration-[600ms] ease-out' : 'transition-transform duration-[600ms]'}`}
              viewBox="0 0 24 24"
            >
              <path d="M17.65 6.35A7.958 7.958 0 0012 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08A5.99 5.99 0 0112 18c-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z" />
            </svg>
          </button>
        )}
      </div>
      <div className="listingCardsContainer_oAhPv grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 p-4 pb-0 md:py-3 md:px-6 items-start overflow-x-hidden">
        {renderRoomCards(sectionRooms, isOnline)}
      </div>
    </section>
  )

  return (
    <div className="flex h-[100dvh] md:h-auto md:min-h-screen overflow-hidden md:overflow-visible bg-[var(--hb-bg-300)] text-[var(--hb-on-bg-primary)] font-lato">
      {/* Icon Sidebar: Desktop/Tablet 72px rail (> 768px) */}
      <AppSidebar />
      <ToastNotice toast={navigationToast} onClose={() => setNavigationToast(null)} />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-h-0 md:min-h-screen md:justify-between overflow-hidden md:overflow-visible w-full pb-[calc(3.5rem+env(safe-area-inset-bottom,0px))] md:pb-0 bg-[var(--hb-bg-300)]">
          {/* Desktop & Tablet Header Bar (> 768px, matching exact spec) */}
          <header className="hidden md:flex items-center justify-between h-[72px] px-6 bg-[var(--hb-bg-300)] z-[150]">
            {/* Title */}
            <h1 className="font-lato font-bold text-[20px] text-[var(--hb-on-bg-primary)] tracking-normal">
              Rooms
            </h1>

            {/* Desktop Actions */}
            <div className="navButtons_y6xAI flex items-center">
              <div className="roomButtons_1MGMn flex items-center">
                {/* Share Button */}
                <button
                  type="button"
                  onClick={handleShare}
                  className="shareBtn_15v-O flex items-center h-[38px] px-2.5 text-[var(--hb-purple)] hover:text-[var(--hb-purple-lighten)] text-[16px] font-semibold rounded-[4px] border border-[var(--hb-on-bg-disabled)] hover:border-[var(--hb-purple)]/40 focus:border-[var(--hb-purple)]/60 focus:outline-none transition-colors cursor-pointer bg-transparent mr-1"
                  title="Share"
                >
                  {copyFeedback ? (
                    <Check className="w-6 h-6 mr-1.5 text-emerald-400" />
                  ) : (
                    <svg className="w-6 h-6 mr-1.5 fill-current" viewBox="0 0 24 24">
                      <path d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7 0-.24-.04-.47-.09-.7l7.05-4.11a2.987 2.987 0 004.161-.069A3 3 0 1015 5c0 .24.04.47.09.7L8.04 9.81a2.987 2.987 0 00-4.161.069A3 3 0 006 15c.79 0 1.5-.31 2.04-.81l7.12 4.15c-.05.21-.08.43-.08.66 0 1.61 1.31 2.91 2.92 2.91a2.915 2.915 0 100-5.83z" />
                    </svg>
                  )}
                  <span>{copyFeedback ? 'Copied Link' : 'Share'}</span>
                </button>

                {/* Add Room Button */}
                {!showEmptyState && <button
                  type="button"
                  onClick={handleAddRoom}
                  className="addRoomBtn_2DoBD primaryBtn_1oeBc mx-1.5 pl-3 pr-3.5 h-[38px] bg-[var(--hb-purple)] hover:bg-[var(--hb-purple-lighten)] text-[var(--hb-on-accent)] font-semibold rounded-[4px] text-[16px] flex items-center justify-center transition-colors cursor-pointer whitespace-nowrap"
                >
                  <svg className="w-6 h-6 mr-0.5 fill-[var(--hb-on-accent)]" viewBox="0 0 24 24">
                    <path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z" />
                  </svg>
                  <span>Add Room</span>
                </button>}

                {/* Upgrade to Premium Button */}
                <button
                  type="button"
                  onClick={() => navigate('/settings/subscription')}
                  className="upgradeBtn_3r1Bg mx-1.5 pl-2 pr-3.5 h-[38px] bg-[var(--hb-purple)] hover:bg-[var(--hb-purple-lighten)] text-[var(--hb-on-accent)] font-semibold rounded-[4px] text-[16px] flex items-center justify-center transition-colors cursor-pointer whitespace-nowrap"
                >
                  <svg className="w-6 h-6 mr-0.5 fill-[var(--hb-on-accent)]" viewBox="0 0 24 24">
                    <path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.62L12 2 9.19 8.62 2 9.24l5.45 4.73L5.82 21 12 17.27z" />
                  </svg>
                  <span>Upgrade to Premium</span>
                </button>
              </div>
            </div>
          </header>

          {/* Mobile Header Bar (<= 768px, matching Image 5) */}
          <header className="flex md:hidden items-center justify-between h-14 px-4 bg-[var(--hb-bg-200)] flex-shrink-0">
            {/* Title */}
            <h1 className="font-sans font-semibold text-[20px] text-[var(--hb-on-bg-primary)]">
              Rooms
            </h1>

            {/* Mobile Actions */}
            <div className="flex items-center gap-4">
              {/* Add Room Button */}
              {!showEmptyState && <button
                type="button"
                onClick={handleAddRoom}
                className="flex items-center gap-1 text-[var(--hb-purple)] font-semibold text-sm transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                <span>Add Room</span>
              </button>}

              {/* Share Icon Button */}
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
                  <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
                    <path d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92s2.92-1.31 2.92-2.92c0-1.61-1.31-2.92-2.92-2.92z" />
                  </svg>
                )}
              </button>
            </div>
          </header>

        {/* Content Container: Exactly ONE content container between header and bottom tab bar */}
        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar md:overflow-visible md:flex md:flex-col md:justify-between md:pb-[80px]">
          {showEmptyState ? (
            <section className="flex min-h-full flex-1 flex-col items-center justify-center px-4 py-8 text-center md:pb-[80px]" aria-labelledby="empty-rooms-heading">
              <img src="/assets/images/wall.png" alt="" className="mb-6 w-full max-w-[22rem] sm:max-w-sm" />
              <h2 id="empty-rooms-heading" className="font-lato text-[20px] font-bold text-[var(--hb-on-bg-primary)] sm:text-[24px]">
                Welcome! You aren't in any rooms yet
              </h2>
              <p className="mt-2 max-w-xl font-lato text-[16px] text-[var(--hb-on-bg-secondary)] sm:text-[18px]">
                Create or join a room to start browsing the web with others.
              </p>
              <div className="mt-7 flex w-full max-w-md flex-col gap-3 sm:w-auto sm:flex-row sm:gap-4">
                <button
                  type="button"
                  onClick={handleAddRoom}
                  className="addRoomBtn_2DoBD primaryBtn_1oeBc h-[38px] bg-[var(--hb-purple)] px-3 pr-3.5 text-[16px] font-semibold text-[var(--hb-on-accent)] transition-colors hover:bg-[var(--hb-purple-lighten)] rounded-[4px] flex items-center justify-center cursor-pointer whitespace-nowrap"
                >
                  <Plus className="mr-0.5 h-6 w-6 stroke-[2.5]" />
                  <span>Create Room</span>
                </button>
                <button
                  type="button"
                  onClick={handleJoinRoom}
                  className="addRoomBtn_2DoBD primaryBtn_1oeBc h-[38px] bg-[var(--hb-purple)] px-3 pr-3.5 text-[16px] font-semibold text-[var(--hb-on-accent)] transition-colors hover:bg-[var(--hb-purple-lighten)] rounded-[4px] flex items-center justify-center cursor-pointer whitespace-nowrap"
                >
                  <Link2 className="mr-1 h-5 w-5 stroke-[2.5]" />
                  <span>Join Room</span>
                </button>
              </div>
            </section>
          ) : <>
          <div>
            {errorMessage && (
              <div className="px-4 md:px-6 mb-2 text-[var(--hb-red)] text-sm font-medium">
                {errorMessage}
              </div>
            )}

            {!allRoomStatusesResolved ? (
              <div className="listingCardsContainer_oAhPv grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 p-4 pb-0 md:py-3 md:px-6 items-start overflow-x-hidden" aria-label="Loading room statuses">
                {availableRooms.map((room) => <RoomCardSkeleton key={room.roomCode || room.roomId || room.id} />)}
              </div>
            ) : (
              <>
                {onlineRooms.length > 0 && renderRoomSection('YOUR ONLINE ROOMS', onlineRooms, true, true)}
                {offlineRooms.length > 0 && renderRoomSection('YOUR OFFLINE ROOMS', offlineRooms, onlineRooms.length === 0)}
              </>
            )}
          </div>

          {/* Mobile Divider Line between Room Card and Footer (matching Image 3 & Image 5) */}
          <div className="md:hidden w-[calc(100%-32px)] mx-auto mt-6 mb-5 border-t border-[var(--hb-on-bg-highlight)]" />

          {/* Dashboard Footer: Fixed at bottom on Tablet and Desktop (> 768px) */}
          <footer className="w-full md:w-auto md:fixed md:left-[72px] md:right-0 md:bottom-0 md:z-[300] md:h-[64px] md:bg-[var(--hb-bg-300)] md:px-6 md:py-0 px-4 pt-0 pb-6">
            {/* Desktop & Tablet Footer (> 768px, matching Image 4 & spec, NO divider border!) */}
            <div className="hidden md:flex items-center justify-between w-full h-full text-[14px] font-semibold text-[var(--hb-on-bg-secondary)]">
              {/* Help Center link */}
              <div className="flex items-center gap-1.5">
                <span>Need help? Visit our</span>
                <a
                  href="https://help.hyperbeam.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[var(--hb-blue)] hover:underline font-semibold"
                >
                  Help Center.
                </a>
              </div>

              {/* Social Links on Desktop (4 icons: Discord, Twitter, Reddit, Tumblr) */}
              <div className="flex items-center gap-3">
                <span className="font-semibold text-[var(--hb-on-bg-secondary)]">Follow us on</span>
                <div className="flex items-center gap-3 text-[var(--hb-on-bg-secondary)]">
                  {/* Discord */}
                  <a
                    href="https://discord.gg/hyperbeam"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-[var(--hb-on-bg-primary)] transition-colors"
                    title="Discord"
                  >
                    <svg className="w-6 h-6 fill-current" viewBox="0 0 24 24">
                      <path d="M18.93 5.264A16.491 16.491 0 0014.86 4a.062.062 0 00-.066.031c-.175.313-.37.72-.506 1.041a15.226 15.226 0 00-4.573 0A10.538 10.538 0 009.2 4.032a.064.064 0 00-.065-.031 16.447 16.447 0 00-4.07 1.263.058.058 0 00-.028.023C2.444 9.16 1.734 12.939 2.083 16.67a.069.069 0 00.026.047 16.584 16.584 0 004.994 2.525.065.065 0 00.07-.023c.385-.526.728-1.08 1.022-1.662a.063.063 0 00-.035-.088 10.917 10.917 0 01-1.56-.744.064.064 0 01-.007-.106c.105-.079.21-.16.31-.243a.062.062 0 01.065-.009c3.273 1.494 6.817 1.494 10.051 0a.062.062 0 01.066.008c.1.083.204.165.31.244a.064.064 0 01-.005.106c-.499.291-1.017.537-1.561.743a.064.064 0 00-.034.089c.3.582.643 1.135 1.02 1.66a.063.063 0 00.07.025 16.53 16.53 0 005.003-2.525.064.064 0 00.026-.046c.417-4.314-.699-8.061-2.957-11.384a.05.05 0 00-.026-.023zM8.684 14.398c-.985 0-1.797-.905-1.797-2.016 0-1.11.796-2.015 1.797-2.015 1.01 0 1.813.912 1.798 2.015 0 1.111-.796 2.016-1.798 2.016zm6.646 0c-.986 0-1.797-.905-1.797-2.016 0-1.11.796-2.015 1.797-2.015 1.009 0 1.813.912 1.797 2.015 0 1.111-.788 2.016-1.797 2.016z" />
                    </svg>
                  </a>
                  {/* Twitter */}
                  <a
                    href="https://twitter.com/hyperbeamapp"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-[var(--hb-on-bg-primary)] transition-colors"
                    title="Twitter"
                  >
                    <svg className="w-6 h-6 fill-current" viewBox="0 0 24 24">
                      <path d="M22.46 6c-.77.35-1.6.58-2.46.69.88-.53 1.56-1.37 1.88-2.38-.83.5-1.75.85-2.72 1.05C18.37 4.5 17.26 4 16 4c-2.35 0-4.27 1.92-4.27 4.29 0 .34.04.67.11.98C8.28 9.09 5.11 7.38 3 4.79c-.37.63-.58 1.37-.58 2.15 0 1.49.75 2.81 1.91 3.56-.71 0-1.37-.2-1.95-.5v.03c0 2.08 1.48 3.82 3.44 4.21a4.22 4.22 0 01-1.93.07 4.28 4.28 0 004 2.98 8.521 8.521 0 01-5.33 1.84c-.34 0-.68-.02-1.02-.06C3.44 20.29 5.7 21 8.12 21 16 21 20.33 14.46 20.33 8.79c0-.19 0-.37-.01-.56.84-.6 1.56-1.36 2.14-2.23z" />
                    </svg>
                  </a>
                  {/* Reddit */}
                  <a
                    href="https://reddit.com/r/hyperbeam"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-[var(--hb-on-bg-primary)] transition-colors"
                    title="Reddit"
                  >
                    <svg className="w-6 h-6 fill-current" viewBox="0 0 24 24">
                      <path d="M19.823 9.877c1.171 0 2.177.976 2.177 2.192 0 .901-.54 1.667-1.291 2.012.045.24.06.45.06.66 0 3.38-3.934 6.112-8.784 6.112-4.82 0-8.739-2.778-8.739-6.111 0-.24.015-.42.045-.66A2.202 2.202 0 012 12.068c0-1.186.976-2.162 2.192-2.162.586 0 1.126.225 1.517.6 1.531-1.096 3.633-1.786 5.96-1.861l1.112-5.226a.35.35 0 01.15-.255c.075-.06.18-.105.285-.06l3.649.78c.24-.525.78-.885 1.396-.885a1.57 1.57 0 011.562 1.562 1.57 1.57 0 01-1.562 1.561c-.84 0-1.531-.66-1.561-1.486L13.44 3.93l-1.006 4.7c2.298.09 4.355.78 5.856 1.861.39-.375.931-.615 1.532-.615zm-4.084 7.898c.12-.165.12-.45 0-.586a.456.456 0 00-.6 0c-.662.69-2.118.886-3.154.886-1.006 0-2.432-.195-3.123-.886a.417.417 0 00-.57 0c-.15.135-.15.42 0 .586 1.065 1.05 3.107 1.14 3.693 1.14.616 0 2.658-.09 3.754-1.14zm-5.63-4.144a1.57 1.57 0 00-1.562-1.562 1.57 1.57 0 00-1.562 1.562c0 .855.706 1.576 1.562 1.561a1.57 1.57 0 001.561-1.561zm5.314-1.562c-.855 0-1.561.75-1.561 1.577 0 .825.706 1.561 1.561 1.561a1.58 1.58 0 001.562-1.561c0-.826-.706-1.577-1.562-1.577z" />
                    </svg>
                  </a>
                  {/* Tumblr */}
                  <a
                    href="https://hyperbeamapp.tumblr.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-[var(--hb-on-bg-primary)] transition-colors"
                    title="Tumblr"
                  >
                    <svg className="w-6 h-6 fill-current" viewBox="0 0 24 24">
                      <path d="M14.136 22c-4.244 0-5.86-3.13-5.86-5.343v-6.534H6.264V7.54c3.025-1.094 3.76-3.83 3.925-5.39.012-.107.096-.15.144-.15h2.931v5.095h4.001v3.028h-4.016v6.225c.013.834.312 1.975 1.839 1.975h.075c.525-.016 1.238-.17 1.613-.349l.963 2.854c-.363.53-2 1.145-3.463 1.17h-.148l.009.002z" />
                    </svg>
                  </a>
                </div>
              </div>
            </div>

          {/* Mobile Footer (<= 768px, matching Image 5, fully visible, large text & centered) */}
          <div className="flex md:hidden flex-col items-center justify-center gap-3 text-center">
            {/* Follow us on + 4 social icons */}
            <div className="flex items-center gap-3 text-[var(--hb-on-bg-tertiary)] text-sm">
              <span>Follow us on</span>
              <div className="flex items-center gap-3.5 text-[var(--hb-on-bg-secondary)]">
                <a href="https://discord.gg/hyperbeam" target="_blank" rel="noopener noreferrer" className="hover:text-[var(--hb-on-bg-primary)]" title="Discord">
                  <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                    <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.894.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
                  </svg>
                </a>
                <a href="https://twitter.com/hyperbeamapp" target="_blank" rel="noopener noreferrer" className="hover:text-[var(--hb-on-bg-primary)]" title="Twitter">
                  <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                    <path d="M23.953 4.57a10 10 0 01-2.825.775 4.958 4.958 0 002.163-2.723c-.951.555-2.005.959-3.127 1.184a4.92 4.92 0 00-8.384 4.482C7.69 8.095 4.067 6.13 1.64 3.162a4.822 4.822 0 00-.666 2.475c0 1.71.87 3.213 2.188 4.096a4.904 4.904 0 01-2.228-.616v.06a4.923 4.923 0 003.946 4.827 4.996 4.996 0 01-2.212.085 4.936 4.936 0 004.604 3.417 9.867 9.867 0 01-6.102 2.105c-.39 0-.779-.023-1.17-.067a13.995 13.995 0 007.557 2.209c9.053 0 13.998-7.496 13.998-13.985 0-.21 0-.42-.015-.63A9.936 9.936 0 0024 4.59z" />
                  </svg>
                </a>
                <a href="https://www.reddit.com/r/Hyperbeam/" target="_blank" rel="noopener noreferrer" className="hover:text-[var(--hb-on-bg-primary)]" title="Reddit">
                  <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                    <path d="M12 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0zm5.01 4.744c.688 0 1.25.561 1.25 1.249a1.25 1.25 0 0 1-2.498.056l-2.597-.547-.8 3.747c1.824.07 3.48.632 4.674 1.488.308-.309.73-.491 1.207-.491.968 0 1.754.786 1.754 1.754 0 .716-.435 1.333-1.01 1.614a3.111 3.111 0 0 1 .042.52c0 2.694-3.13 4.87-7.004 4.87-3.874 0-7.004-2.176-7.004-4.87 0-.183.015-.366.043-.534A1.748 1.748 0 0 1 4.028 12c0-.968.786-1.754 1.754-1.754.463 0 .898.196 1.207.49 1.207-.883 2.878-1.43 4.744-1.487l.885-4.182a.342.342 0 0 1 .14-.197.35.35 0 0 1 .238-.042l2.906.617a1.214 1.214 0 0 1 1.108-.702zM9.25 12C8.561 12 8 12.562 8 13.25c0 .687.561 1.248 1.25 1.248.687 0 1.248-.561 1.248-1.249 0-.688-.561-1.249-1.249-1.249zm5.5 0c-.687 0-1.248.561-1.248 1.25 0 .687.561 1.248 1.249 1.248.688 0 1.249-.561 1.249-1.249 0-.687-.562-1.249-1.25-1.249zm-5.466 3.99a.327.327 0 0 0-.231.094.33.33 0 0 0 0 .463c.842.842 2.484.913 2.961.913.477 0 2.105-.056 2.961-.913a.361.361 0 0 0 .029-.463.33.33 0 0 0-.464 0c-.547.533-1.684.73-2.512.73-.828 0-1.979-.196-2.512-.73a.326.326 0 0 0-.232-.095z" />
                  </svg>
                </a>
                <a href="https://hyperbeamapp.tumblr.com/" target="_blank" rel="noopener noreferrer" className="hover:text-[var(--hb-on-bg-primary)]" title="Tumblr">
                  <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                    <path d="M14.136 22c-4.244 0-5.86-3.13-5.86-5.343v-6.534H6.264V7.54c3.025-1.094 3.76-3.83 3.925-5.39.012-.107.096-.15.144-.15h2.931v5.095h4.001v3.028h-4.016v6.225c.013.834.312 1.975 1.839 1.975h.075c.525-.016 1.238-.17 1.613-.349l.963 2.854c-.363.53-2 1.145-3.463 1.17h-.148l.009.002z" />
                  </svg>
                </a>
              </div>
            </div>

            {/* Need help? Visit our Help Center. */}
            <div className="text-sm text-[var(--hb-on-bg-secondary)]">
              <span>Need help? Visit our </span>
              <a
                href="https://hyperbeam.support"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[var(--hb-blue)] hover:underline font-medium"
              >
                Help Center.
              </a>
            </div>
          </div>
          </footer>
          </>}
        </div>
      </div>

      {/* Mobile Bottom Navigation Bar (Fixed at bottom on <= 768px) */}
      <MobileBottomNav activeTab="rooms" />

      {/* Create Room Dialog */}
      <CreateRoomDialog
        isOpen={isCreateRoomOpen}
        onClose={() => setIsCreateRoomOpen(false)}
        onToast={setNavigationToast}
        onCreated={() => {
          const cachedOwned = getCachedUserRooms(user?.uid) || []
          const cachedJoined = getCachedJoinedRooms(user?.uid) || []
          setRooms(mergeRooms(cachedOwned, cachedJoined))
        }}
        initialRoomName={`${displayName || 'User'}'s Room`}
        initialMode={dialogInitialMode}
      />

      {/* Edit Room Dialog */}
      <EditRoomDialog
        isOpen={Boolean(roomToEdit)}
        onClose={() => setRoomToEdit(null)}
        room={roomToEdit}
        onToast={setNavigationToast}
        onUpdated={(updated) => {
          const upId = updated?.roomId || updated?.id
          const upCode = updated?.roomCode
          setRooms((prev) =>
            prev.map((r) => {
              const match = (upId && (r.id === upId || r.roomId === upId)) ||
                            (upCode && r.roomCode === upCode)
              return match ? { ...r, ...updated, roomAvatarResolved: true } : r
            })
          )
          setRoomToEdit(null)
        }}
      />

      {/* Delete Room Dialog */}
      <DeleteRoomDialog
        isOpen={Boolean(roomToDelete)}
        onClose={() => setRoomToDelete(null)}
        room={roomToDelete}
        onDeleted={(deleted) => {
          const delId = deleted?.roomId || deleted?.id
          const delCode = deleted?.roomCode
          setRooms((prev) =>
            prev.filter((r) => {
              if (delId && (r.id === delId || r.roomId === delId)) return false
              if (delCode && r.roomCode === delCode) return false
              return true
            })
          )
          if (user?.uid) {
            removeRoomFromCache(user.uid, delId, delCode)
          }
          setRoomToDelete(null)
        }}
      />
    </div>
  )
}
