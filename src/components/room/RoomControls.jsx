import React, { useCallback, useLayoutEffect, useRef } from 'react'
import { RoomMemberAvatar, RoomMemberTransition, useRoomMemberTransitions } from './RoomMemberAvatar'

// Exact Hyperbeam vector SVGs extracted from original app.js
export const SvgPower = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 16 17" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
    <path d="M12.56 2.44l-1.45 1.45A5.969 5.969 0 0114 9 6 6 0 112 9c0-2.17 1.16-4.06 2.88-5.12L3.44 2.44A7.961 7.961 0 000 9a8 8 0 0016 0c0-2.72-1.36-5.12-3.44-6.56zM9 0H7v10h2" fill="currentColor"/>
  </svg>
)

// Bottom participants dock: member avatar tiles filling the panel.
export default function RoomControls({
  members = [],
  ownerUid = null,
  ownerUsername = null,
  controllers = [],
  panelStyle,
}) {
  const { slots: memberSlots, finishExit } = useRoomMemberTransitions(members)
  const elementsRef = useRef(new Map())
  const prevPositionsRef = useRef(new Map())

  const registerTile = useCallback((uid, element) => {
    if (element) {
      elementsRef.current.set(uid, element)
    } else {
      elementsRef.current.delete(uid)
    }
  }, [])

  useLayoutEffect(() => {
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    const prevPositions = prevPositionsRef.current
    const newPositions = new Map()

    elementsRef.current.forEach((node, uid) => {
      if (node) {
        newPositions.set(uid, node.getBoundingClientRect().left)
      }
    })

    if (!reducedMotion) {
      elementsRef.current.forEach((node, uid) => {
        const prevLeft = prevPositions.get(uid)
        const newLeft = newPositions.get(uid)
        if (prevLeft !== undefined && newLeft !== undefined) {
          const dx = prevLeft - newLeft
          if (Math.abs(dx) > 0.5) {
            node.animate(
              [
                { transform: `translate3d(${dx}px, 0, 0)` },
                { transform: 'translate3d(0, 0, 0)' },
              ],
              {
                duration: 300,
                easing: 'cubic-bezier(0.2, 0, 0, 1)',
              }
            )
          }
        }
      })
    }

    prevPositionsRef.current = newPositions
  }, [memberSlots])

  return (
    <div
      className={`flex flex-col bg-[#1e1f25] border-t border-white/[0.08] select-none z-20 flex-shrink-0 w-full font-sans ${
        panelStyle ? 'h-full min-h-0' : 'h-24'
      }`}
      style={panelStyle}
    >
      <div className="flex-1 min-h-0 py-2.5 px-4 bg-[#1e1f25] flex items-center relative">
        <div className="h-full w-full min-w-0 overflow-x-auto overflow-y-hidden room-scrollbar">
          <div className="flex h-full w-max min-w-full items-center justify-center gap-3.5 px-2">
            {memberSlots.map(({ member, isExiting, exitId }) => (
              <RoomMemberTransition
                key={member.uid}
                memberUid={member.uid}
                registerRef={registerTile}
                isExiting={isExiting}
                exitId={exitId}
                onExitEnd={finishExit}
                className="flex h-full max-h-28 aspect-video shrink-0"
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
          </div>
        </div>
      </div>
    </div>
  )
}
