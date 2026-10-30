import React, { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { AlertCircle, Check, RefreshCw, Volume2 } from 'lucide-react'

export default function CallStatusBanner({
  reconnecting = false,
  reconnected = false,
  disconnected = false,
  audioBlocked = false,
  onRejoin,
  onResumeAudio,
}) {
  const [fadingSuccess, setFadingSuccess] = useState(false)

  useEffect(() => {
    if (!reconnected) {
      setFadingSuccess(false)
      return undefined
    }
    const timer = setTimeout(() => setFadingSuccess(true), 2000)
    return () => clearTimeout(timer)
  }, [reconnected])

  if (typeof document === 'undefined' || !document.body) return null

  // Priority 1: Audio Autoplay Blocked Prompt
  if (audioBlocked && onResumeAudio) {
    return createPortal(
      <div
        role="alert"
        className="fixed z-[1250] -translate-x-1/2 rounded-md border border-[var(--hb-purple)]/40 bg-[var(--hb-bg-100)] px-3.5 py-2 font-lato text-sm font-medium text-[var(--hb-on-bg-primary)] shadow-2xl flex items-center gap-2.5 animate-fadeIn"
        style={{
          top: 'max(env(safe-area-inset-top, 0px), 1rem)',
          left: '50%',
          maxWidth: 'calc(100vw - 2rem)',
        }}
      >
        <Volume2 className="h-4 w-4 text-[var(--hb-purple)] shrink-0" />
        <span>Audio is muted by browser autoplay policy.</span>
        <button
          type="button"
          onClick={onResumeAudio}
          className="ml-1 cursor-pointer rounded bg-[var(--hb-purple)] px-2.5 py-1 text-xs font-semibold text-[var(--hb-on-accent)] hover:bg-[var(--hb-purple-lighten)] transition-colors"
        >
          Click to enable audio
        </button>
      </div>,
      document.body,
    )
  }

  // Priority 2: Disconnected with Rejoin button
  if (disconnected && onRejoin) {
    return createPortal(
      <div
        role="alert"
        className="fixed z-[1250] -translate-x-1/2 rounded-md border border-[var(--hb-red)]/40 bg-[var(--hb-bg-100)] px-3.5 py-2 font-lato text-sm font-medium text-[var(--hb-on-bg-primary)] shadow-2xl flex items-center gap-2.5 animate-fadeIn"
        style={{
          top: 'max(env(safe-area-inset-top, 0px), 1rem)',
          left: '50%',
          maxWidth: 'calc(100vw - 2rem)',
        }}
      >
        <AlertCircle className="h-4 w-4 text-[var(--hb-red)] shrink-0" />
        <span>Call disconnected.</span>
        <button
          type="button"
          onClick={onRejoin}
          className="ml-1 flex items-center gap-1.5 cursor-pointer rounded bg-[var(--hb-red)] px-2.5 py-1 text-xs font-semibold text-[var(--hb-on-dark-accent)] hover:bg-[var(--hb-red-lighten)] transition-colors"
        >
          <RefreshCw className="h-3 w-3" />
          <span>Rejoin</span>
        </button>
      </div>,
      document.body,
    )
  }

  // Priority 3: Reconnected banner
  if (reconnected) {
    return createPortal(
      <div
        role="status"
        aria-live="polite"
        className={`pointer-events-none fixed z-[1250] -translate-x-1/2 whitespace-nowrap rounded-md border border-[var(--hb-green)]/70 bg-hb-notification px-3.5 py-2 font-lato text-sm font-medium text-[var(--hb-on-bg-primary)] shadow-lg transition-opacity duration-300 flex items-center gap-2 ${
          fadingSuccess ? 'opacity-0' : 'opacity-100'
        }`}
        style={{
          top: 'max(env(safe-area-inset-top, 0px), 1rem)',
          left: '50%',
          maxWidth: 'calc(100vw - 2rem)',
        }}
      >
        <span>Reconnected</span>
        <Check className="h-4 w-4 text-[var(--hb-green)]" />
      </div>,
      document.body,
    )
  }

  // Priority 4: Reconnecting banner
  if (reconnecting) {
    return createPortal(
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed z-[1250] -translate-x-1/2 whitespace-nowrap rounded-md border border-[var(--hb-on-bg-disabled)] bg-hb-notification px-3.5 py-2 font-lato text-sm font-medium text-[var(--hb-on-bg-primary)] shadow-lg flex items-center gap-2"
        style={{
          top: 'max(env(safe-area-inset-top, 0px), 1rem)',
          left: '50%',
          maxWidth: 'calc(100vw - 2rem)',
        }}
      >
        <RefreshCw className="h-3.5 w-3.5 animate-spin text-[var(--hb-purple)]" />
        <span>Reconnecting call...</span>
      </div>,
      document.body,
    )
  }

  return null
}
