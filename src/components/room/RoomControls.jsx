import React from 'react'
import { RoomMemberAvatar, RoomMemberTransition, useRoomMemberTransitions } from './RoomMemberAvatar'

// Exact Hyperbeam vector SVGs extracted from original app.js
export const SvgPower = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 16 17" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
    <path d="M12.56 2.44l-1.45 1.45A5.969 5.969 0 0114 9 6 6 0 112 9c0-2.17 1.16-4.06 2.88-5.12L3.44 2.44A7.961 7.961 0 000 9a8 8 0 0016 0c0-2.72-1.36-5.12-3.44-6.56zM9 0H7v10h2" fill="currentColor"/>
  </svg>
)

const SvgAddUser = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
    <path d="M15 14c-2.67 0-8 1.33-8 4v2h16v-2c0-2.67-5.33-4-8-4zm-9-4V7H4v3H1v2h3v3h2v-3h3v-2H6zm9 2a4 4 0 100-8 4 4 0 000 8z" fill="currentColor"/>
  </svg>
)

// Bottom participants dock: member avatars and the invite action filling the panel.
export default function RoomControls({
  members = [],
  ownerUid = null,
  ownerUsername = null,
  controllers = [],
  panelStyle,
}) {
  const { slots: memberSlots, finishExit } = useRoomMemberTransitions(members)

  return (
    <div className={`flex flex-col bg-[#1e1f25] border-t border-white/[0.08] select-none z-20 flex-shrink-0 w-full font-sans ${panelStyle ? 'h-full min-h-0' : 'h-20'}`} style={panelStyle}>
      <div className="flex-1 min-h-0 py-3 bg-[#1e1f25] flex items-center relative">
        <div className="h-full w-full min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="flex h-full w-max min-w-full items-center justify-center gap-4 px-4">
            {memberSlots.map(({ member, isExiting, exitId }) => (
              <RoomMemberTransition
                key={member.uid}
                isExiting={isExiting}
                exitId={exitId}
                onExitEnd={finishExit}
                className="flex h-full max-h-28 aspect-square shrink-0"
              >
                <RoomMemberAvatar
                  member={member}
                  ownerUid={ownerUid}
                  ownerUsername={ownerUsername}
                  controllers={controllers}
                  isExiting={isExiting}
                />
              </RoomMemberTransition>
            ))}

            {/* Keep the invite action in the participants dock. */}
            <button
              type="button"
              onClick={() => alert('Invite link copied!')}
              className="h-full max-h-28 aspect-square rounded-full bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center text-white/70 hover:text-white transition-colors cursor-pointer shadow-xl shrink-0"
              title="Invite member"
            >
              <SvgAddUser className="w-8 h-8" />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
