import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

// Video-specific connection/sync status pill. Kept visually identical to the
// server "Reconnecting... / Reconnected" pill but always rendered below it so
// the two separate statuses never overlap.
export default function PlaybackStatusPill({ status, onDone }) {
  const [elapsedSeconds, setElapsedSeconds] = useState(1)
  const [isFading, setIsFading] = useState(false)
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone

  useEffect(() => {
    if (status !== 'reconnecting' && status !== 'syncing') {
      setElapsedSeconds(1)
      return undefined
    }
    const startedAt = Date.now()
    const updateElapsed = () => {
      setElapsedSeconds(Math.floor(Math.max(0, Date.now() - startedAt) / 1000) + 1)
    }
    updateElapsed()
    const timer = setInterval(updateElapsed, 1000)
    return () => clearInterval(timer)
  }, [status])

  useEffect(() => {
    if (status !== 'insync') return undefined
    const reduceMotion = typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    const fadeTimer = reduceMotion ? null : setTimeout(() => setIsFading(true), 1300)
    const removeTimer = setTimeout(() => onDoneRef.current?.(), reduceMotion ? 1500 : 1650)
    return () => {
      if (fadeTimer !== null) clearTimeout(fadeTimer)
      clearTimeout(removeTimer)
    }
  }, [status])

  useEffect(() => {
    if (status === 'insync') return undefined
    setIsFading(false)
  }, [status])

  if (!status || typeof document === 'undefined' || !document.body) return null

  const text = status === 'reconnecting'
    ? `Reconnecting video (${elapsedSeconds}s)`
    : status === 'syncing'
      ? `Syncing video (${elapsedSeconds}s)`
      : 'Video in sync'
  const isSuccess = status === 'insync'

  return createPortal(
    <div
      role="status"
      aria-live="polite"
      className={`pointer-events-none fixed z-[1200] -translate-x-1/2 whitespace-nowrap rounded-md border bg-hb-notification px-3 py-2 font-lato text-sm font-medium text-white shadow-lg ${
        isSuccess ? 'border-[#4dcc57]/70' : 'border-white/10'
      } ${isFading ? 'presence-reconnect-banner-exit' : ''}`}
      style={{
        top: 'calc(max(env(safe-area-inset-top, 0px), 1rem) + 3.25rem)',
        left: 'calc(env(safe-area-inset-left) + (100vw - env(safe-area-inset-left) - env(safe-area-inset-right)) / 2)',
        maxWidth: 'calc(100vw - env(safe-area-inset-left) - env(safe-area-inset-right) - 2rem)',
      }}
    >
      {isSuccess ? (
        <span className="inline-flex items-center gap-2">
          <span className="presence-reconnect-success-text">Video in sync</span>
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
        text
      )}
    </div>,
    document.body,
  )
}
