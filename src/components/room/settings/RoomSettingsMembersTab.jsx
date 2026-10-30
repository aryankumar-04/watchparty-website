import React, { useContext, useMemo, useState } from 'react'
import { AuthContext } from '../../../context/AuthContext'
import { SettingsContext } from '../../../context/SettingsContext'

function MemberAvatar({ member, name }) {
  const [imgFailed, setImgFailed] = useState(false)
  const avatarUrl =
    member?.photoURL ||
    member?.avatar ||
    member?.avatarUrl ||
    member?.photoUrl ||
    member?.image ||
    null

  const initialLetter = (name && name.trim().charAt(0).toUpperCase()) || 'U'

  return (
    <div className="relative h-[52px] w-[52px] shrink-0">
      {avatarUrl && !imgFailed ? (
        <img
          src={avatarUrl}
          alt={name}
          onError={() => setImgFailed(true)}
          className="h-[52px] w-[52px] rounded-full object-cover"
        />
      ) : (
        <div className="flex h-[52px] w-[52px] select-none items-center justify-center rounded-full border border-[var(--hb-on-bg-disabled)] bg-[var(--hb-bg-screen)] font-lato text-lg font-semibold uppercase text-[var(--hb-on-bg-primary)]">
          {initialLetter}
        </div>
      )}
      {/* Online status dot at bottom-right of avatar: green dot */}
      <span
        className="absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full border-2 border-[var(--hb-bg-100)] bg-[var(--hb-green)]"
        aria-hidden="true"
      />
    </div>
  )
}

function formatMemberDisplayName(member) {
  if (!member) return 'User'
  // If username already has #tag
  if (typeof member.username === 'string' && member.username.includes('#')) {
    return member.username
  }
  // If name already has #tag
  if (typeof member.name === 'string' && member.name.includes('#')) {
    return member.name
  }

  const baseName = member.name || member.displayName || member.username || 'User'
  const tag = member.tag ?? member.discriminator
  if (tag !== undefined && tag !== null && tag !== '') {
    const formattedTag = String(tag).startsWith('#') ? String(tag) : `#${tag}`
    return `${baseName}${formattedTag}`
  }

  return baseName
}

export default function RoomSettingsMembersTab({
  members = [],
  ownerUid,
  isOwner = false,
  currentUid = '',
}) {
  const authContext = useContext(AuthContext)
  const settingsContext = useContext(SettingsContext)

  const effectiveMembers = useMemo(() => {
    if (Array.isArray(members) && members.length > 0) {
      return members
    }

    // Fallback to display current user/owner as member
    const userObj = authContext?.user
    const fallbackName =
      userObj?.displayName ||
      settingsContext?.displayName ||
      'User'

    const fallbackTag = settingsContext?.tag || ''
    const fallbackUsername =
      settingsContext?.username ||
      (fallbackTag ? `${fallbackName}${fallbackTag}` : `${fallbackName}#0001`)

    const activeUid = currentUid || ownerUid || userObj?.uid || 'user-1'
    const isOwnerRole = isOwner || (ownerUid && activeUid === ownerUid)

    return [
      {
        uid: activeUid,
        name: fallbackName,
        username: fallbackUsername,
        photoURL: settingsContext?.avatarSrc || userObj?.photoURL || null,
        role: isOwnerRole ? 'owner' : 'member',
      },
    ]
  }, [members, currentUid, ownerUid, isOwner, authContext, settingsContext])

  return (
    <div className="w-full font-lato">
      {/* Card 1: MEMBERS */}
      <h3 className="mb-2 text-[14px] font-semibold uppercase tracking-[1.25px] text-[var(--hb-on-bg-secondary)]">
        MEMBERS
      </h3>
      <div className="rounded-xl bg-[var(--hb-bg-100)] p-6">
        <div className="flex flex-col gap-4">
          {effectiveMembers.map((member, index) => {
            const memberUid = member?.uid || member?.id || `member-${index}`
            const isMemberOwner = Boolean(
              (ownerUid && memberUid === ownerUid) ||
              member?.role === 'owner' ||
              (isOwner && currentUid && memberUid === currentUid) ||
              (isOwner && !currentUid && index === 0)
            )
            const displayName = formatMemberDisplayName(member)

            return (
              <div
                key={memberUid}
                className="flex items-center gap-4"
              >
                <MemberAvatar member={member} name={displayName} />
                <div className="flex min-w-0 items-center">
                  <span className="truncate text-[16px] font-semibold text-[var(--hb-on-bg-primary)]">
                    {displayName}
                  </span>
                  {isMemberOwner && (
                    <span
                      className="ml-2 inline-flex items-center text-[var(--hb-yellow)]"
                      title="Room Owner"
                      aria-label="Room Owner"
                    >
                      <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current">
                        <path d="M5 16L3 5l5.5 5L12 4l3.5 6L21 5l-2 11H5zm14 3c0 .6-.4 1-1 1H6c-.6 0-1-.4-1-1v-1h14v1z" />
                      </svg>
                    </span>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Card 2: BANNED USERS */}
      <h3 className="mb-2 mt-5 text-[14px] font-semibold uppercase tracking-[1.25px] text-[var(--hb-on-bg-secondary)]">
        BANNED USERS
      </h3>
      <div className="rounded-xl bg-[var(--hb-bg-100)] p-6">
        <h4 className="text-[16px] font-semibold text-[var(--hb-on-bg-primary)]">
          There are no banned users
        </h4>
        <p className="mt-1 text-[14px] text-[var(--hb-on-bg-secondary)]">
          Looks like you have everything under control 🧑‍⚖️
        </p>
      </div>
    </div>
  )
}
