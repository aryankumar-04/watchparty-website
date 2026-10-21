import React, { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { getPresenceUiState, subscribePresenceUi } from '../../services/presenceService'

export default function PresenceReconnectBanner() {
  const [state, setState] = useState(getPresenceUiState)

  useEffect(() => subscribePresenceUi(setState), [])

  if (!state.reconnecting || typeof document === 'undefined' || !document.body) return null

  return createPortal(
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed z-[1200] -translate-x-1/2 whitespace-nowrap rounded-md border border-white/10 bg-hb-notification px-3 py-2 font-lato text-sm font-medium text-white shadow-lg"
      style={{
        top: 'max(env(safe-area-inset-top, 0px), 1rem)',
        left: 'calc(env(safe-area-inset-left) + (100vw - env(safe-area-inset-left) - env(safe-area-inset-right)) / 2)',
        maxWidth: 'calc(100vw - env(safe-area-inset-left) - env(safe-area-inset-right) - 2rem)',
      }}
    >
      Reconnecting{state.countdown ? ` (${state.countdown}s)` : ''}
    </div>,
    document.body,
  )
}
