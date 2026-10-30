import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { subscribePresenceConnection } from '../../services/presenceService'
import {
  DEFAULT_AVATAR_URL,
  getAvatarDisplayUrl,
  isGoogleAvatarUrl,
  resolveAvatarSource,
} from '../../services/avatar'

const RETRY_BACKOFF_MS = [2000, 5000, 10000]

function normalizeRoomMembers(value) {
  if (!value || typeof value !== 'object') return []

  return Object.entries(value)
    .map(([uid, connections]) => {
      if (!connections || typeof connections !== 'object') return null

      let latest = null
      Object.entries(connections).forEach(([connectionId, profile]) => {
        if (!profile || typeof profile !== 'object') return
        const joinedAt = Number(profile.j) || 0
        if (
          !latest || joinedAt > latest.joinedAt ||
          (joinedAt === latest.joinedAt && connectionId > latest.connectionId)
        ) {
          latest = {
            connectionId,
            joinedAt,
            username: typeof profile.u === 'string' ? profile.u.trim() : '',
            name: typeof profile.n === 'string' ? profile.n.trim() : '',
            avatar: typeof profile.a === 'string' ? profile.a.trim() : '',
          }
        }
      })

      return latest ? { uid, ...latest } : null
    })
    .filter(Boolean)
    .sort((left, right) => left.uid.localeCompare(right.uid))
}

function membersAreEqual(left, right) {
  return left.length === right.length && left.every((member, index) => {
    const other = right[index]
    return member.uid === other.uid && member.username === other.username &&
      member.name === other.name && member.avatar === other.avatar
  })
}

function RoomPresenceAvatar({ member, index }) {
  const avatarRef = useRef(null)
  const [imageFailed, setImageFailed] = useState(false)
  const [imageSource, setImageSource] = useState('')
  const storedAvatar = member.avatar
  const resolvedAvatar = storedAvatar ? resolveAvatarSource(storedAvatar) : DEFAULT_AVATAR_URL
  const hasPicture = Boolean(storedAvatar && resolvedAvatar !== DEFAULT_AVATAR_URL)
  useLayoutEffect(() => {
    setImageFailed(false)
    if (!hasPicture) {
      setImageSource('')
      return
    }
    const renderedWidth = avatarRef.current?.getBoundingClientRect().width || 0
    setImageSource(getAvatarDisplayUrl(resolvedAvatar, renderedWidth))
  }, [hasPicture, resolvedAvatar])

  return (
    <span
      ref={avatarRef}
      className="relative -ml-2 first:ml-0 md:-ml-1.5 lg:-ml-2 inline-flex h-6 w-6 md:h-7 md:w-7 lg:h-8 lg:w-8 shrink-0 rounded-full border-2 border-[#17181c] bg-[#2a2b33] first:z-30"
      style={{ zIndex: Math.max(1, 20 - index) }}
    >
      {imageSource && !imageFailed ? (
        <img
          src={imageSource}
          alt=""
          referrerPolicy={isGoogleAvatarUrl(imageSource) ? 'no-referrer' : undefined}
          onError={() => setImageFailed(true)}
          className="h-full w-full rounded-full object-cover"
        />
      ) : (
        <span className="flex h-full w-full items-center justify-center rounded-full text-[10px] font-semibold md:text-[11px]">
          ((member.name || member.username || '').trim().charAt(0) || '?').toUpperCase()
        </span>
      )}
    </span>
  )
}

export default function RoomPresence({ roomId }) {
  const [members, setMembers] = useState([])

  useEffect(() => {
    if (!roomId) return undefined

    let disposed = false
    let connection = null
    let membersUnsubscribe = null
    let retryTimer = null
    let retriesUsed = 0

    const isConnectionReady = () => Boolean(
      connection?.connected && connection?.browserOnline && connection?.api && connection?.database
    )

    const detachMembersListener = () => {
      try { membersUnsubscribe?.() } catch {}
      membersUnsubscribe = null
    }

    const clearRetry = () => {
      if (retryTimer !== null) window.clearTimeout(retryTimer)
      retryTimer = null
    }

    const retryQuietly = () => {
      if (disposed || retryTimer !== null || retriesUsed >= RETRY_BACKOFF_MS.length || !isConnectionReady()) return
      const delay = RETRY_BACKOFF_MS[retriesUsed]
      retriesUsed += 1
      retryTimer = window.setTimeout(() => {
        retryTimer = null
        attachMembersListener()
      }, delay)
    }

    const handleFailure = (error, generation) => {
      if (disposed || connection?.generation !== generation) return
      detachMembersListener()
      if (!isConnectionReady()) return
      console.warn(`[room-presence:${roomId}] Could not read room members.`, error)
      setMembers((current) => current.length === 0 ? current : [])
      retryQuietly()
    }

    const attachMembersListener = () => {
      if (disposed || membersUnsubscribe || retryTimer !== null || !isConnectionReady()) return
      const currentConnection = connection
      const generation = currentConnection.generation

      try {
        const reference = currentConnection.api.ref(
          currentConnection.database,
          `roomMembers/${roomId}`
        )
        const unsubscribe = currentConnection.api.onValue(
          reference,
          (snapshot) => {
            if (disposed || connection?.generation !== generation || !isConnectionReady()) return
            retriesUsed = 0
            const nextMembers = normalizeRoomMembers(snapshot.val())
            setMembers((current) => membersAreEqual(current, nextMembers) ? current : nextMembers)
          },
          (error) => handleFailure(error, generation)
        )

        if (disposed || connection?.generation !== generation) {
          unsubscribe?.()
          return
        }
        membersUnsubscribe = unsubscribe
      } catch (error) {
        handleFailure(error, generation)
      }
    }

    setMembers([])
    const unsubscribeConnection = subscribePresenceConnection((nextConnection) => {
      const previousConnection = connection
      connection = nextConnection
      const ready = isConnectionReady()
      const sessionChanged = previousConnection && (
        previousConnection.generation !== nextConnection.generation ||
        previousConnection.api !== nextConnection.api ||
        previousConnection.database !== nextConnection.database
      )

      if (!ready) {
        detachMembersListener()
        clearRetry()
        retriesUsed = 0
        return
      }

      if (sessionChanged) {
        detachMembersListener()
        clearRetry()
        retriesUsed = 0
      }
      attachMembersListener()
    })

    return () => {
      disposed = true
      unsubscribeConnection()
      detachMembersListener()
      clearRetry()
    }
  }, [roomId])

  const visibleMembers = members.slice(0, 3)
  const overflowCount = Math.max(0, members.length - visibleMembers.length)

  return (
    <div className="flex h-full w-full min-w-0 items-center justify-between gap-2">
      <span
        aria-hidden={members.length === 0}
        className={`room-presence-count min-w-0 truncate whitespace-nowrap text-xs font-medium text-[hsla(0,0%,100%,0.66)] transition-opacity duration-300 md:text-sm ${
          members.length > 0 ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        {members.length} watching
      </span>

      <div
        aria-hidden={members.length === 0}
        className={`flex shrink-0 items-center transition-opacity duration-300 ${
          members.length > 0 ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        {visibleMembers.map((member, index) => (
          <RoomPresenceAvatar
            key={member.uid}
            member={member}
            index={index}
          />
        ))}
        {overflowCount > 0 && (
          <span className="relative -ml-2 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-[#17181c] bg-[#2a2b33] text-[9px] font-semibold text-white md:-ml-1.5 md:h-7 md:w-7 md:text-[10px] lg:-ml-2 lg:h-8 lg:w-8">
            +{overflowCount}
          </span>
        )}
      </div>
    </div>
  )
}
