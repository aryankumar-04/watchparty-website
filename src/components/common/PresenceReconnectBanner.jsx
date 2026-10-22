import React, { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  dismissPresenceReconnect,
  getPresenceUiState,
  subscribePresenceUi,
} from '../../services/presenceService'

export default function PresenceReconnectBanner() {
  const [state, setState] = useState(getPresenceUiState)
  const [elapsedSeconds, setElapsedSeconds] = useState(1)
  const [isFading, setIsFading] = useState(false)

  useEffect(() => subscribePresenceUi(setState), [])

  useEffect(() => {
    if (state.phase !== 'reconnecting' || !state.startedAt) {
      setElapsedSeconds(1)
      return undefined
    }

    const updateElapsed = () => {
      setElapsedSeconds(Math.floor(Math.max(0, Date.now() - state.startedAt) / 1000) + 1)
    }
    updateElapsed()
    const timer = setInterval(updateElapsed, 1000)
    return () => clearInterval(timer)
  }, [state.phase, state.startedAt])

  useEffect(() => {
    setIsFading(false)
    if (state.phase !== 'success') return undefined

    const reduceMotion = typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    const fadeTimer = reduceMotion ? null : setTimeout(() => setIsFading(true), 1300)
    const removeTimer = setTimeout(() => dismissPresenceReconnect(state.id), reduceMotion ? 1500 : 1650)
    return () => {
      if (fadeTimer !== null) clearTimeout(fadeTimer)
      clearTimeout(removeTimer)
    }
  }, [state.phase, state.id])

  if (!state.reconnecting || typeof document === 'undefined' || !document.body) return null

  const isSuccess = state.phase === 'success'
  return createPortal(
    <div
      role="status"
      aria-live="polite"
      className={`pointer-events-none fixed z-[1200] -translate-x-1/2 whitespace-nowrap rounded-md border bg-hb-notification px-3 py-2 font-lato text-sm font-medium text-white shadow-lg ${
        isSuccess ? 'border-[#4dcc57]/70' : 'border-white/10'
      } ${isFading ? 'presence-reconnect-banner-exit' : ''}`}
      style={{
        top: 'max(env(safe-area-inset-top, 0px), 1rem)',
        left: 'calc(env(safe-area-inset-left) + (100vw - env(safe-area-inset-left) - env(safe-area-inset-right)) / 2)',
        maxWidth: 'calc(100vw - env(safe-area-inset-left) - env(safe-area-inset-right) - 2rem)',
      }}
    >
      {isSuccess ? (
        <span className="inline-flex items-center gap-2">
          <span className="presence-reconnect-success-text">Reconnected</span>
          <svg
            className="presence-reconnect-check h-4 w-4 shrink-0 text-[#4dcc57]"
            viewBox="0 0 20 20"
            fill="none"
            aria-hidden="true"
          >
            <circle cx="10" cy="10" r="8.5" stroke="currentColor" strokeWidth="1.5" />
            <path d="m6.1 10.1 2.5 2.5 5.3-5.4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      ) : (
        `Reconnecting (${elapsedSeconds}s)`
      )}
    </div>,
    document.body,
  )
}
