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
        className="fixed z-[1250] -translate-x-1/2 rounded-md border border-[#a888ff]/40 bg-[#25272f] px-3.5 py-2 font-lato text-sm font-medium text-white shadow-2xl flex items-center gap-2.5 animate-fadeIn"
        style={{
          top: 'max(env(safe-area-inset-top, 0px), 1rem)',
          left: '50%',
          maxWidth: 'calc(100vw - 2rem)',
        }}
      >
        <Volume2 className="h-4 w-4 text-[#a888ff] shrink-0" />
        <span>Audio is muted by browser autoplay policy.</span>
        <button
          type="button"
          onClick={onResumeAudio}
          className="ml-1 cursor-pointer rounded bg-[#a888ff] px-2.5 py-1 text-xs font-semibold text-black hover:bg-[#bba2ff] transition-colors"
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
        className="fixed z-[1250] -translate-x-1/2 rounded-md border border-[#e66868]/40 bg-[#25272f] px-3.5 py-2 font-lato text-sm font-medium text-white shadow-2xl flex items-center gap-2.5 animate-fadeIn"
        style={{
          top: 'max(env(safe-area-inset-top, 0px), 1rem)',
          left: '50%',
          maxWidth: 'calc(100vw - 2rem)',
        }}
      >
        <AlertCircle className="h-4 w-4 text-[#e66868] shrink-0" />
        <span>Call disconnected.</span>
        <button
          type="button"
          onClick={onRejoin}
          className="ml-1 flex items-center gap-1.5 cursor-pointer rounded bg-[#e66868] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#ea7e7e] transition-colors"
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
        className={`pointer-events-none fixed z-[1250] -translate-x-1/2 whitespace-nowrap rounded-md border border-[#4dcc57]/70 bg-hb-notification px-3.5 py-2 font-lato text-sm font-medium text-white shadow-lg transition-opacity duration-300 flex items-center gap-2 ${
          fadingSuccess ? 'opacity-0' : 'opacity-100'
        }`}
        style={{
          top: 'max(env(safe-area-inset-top, 0px), 1rem)',
          left: '50%',
          maxWidth: 'calc(100vw - 2rem)',
        }}
      >
        <span>Reconnected</span>
        <Check className="h-4 w-4 text-[#4dcc57]" />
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
        className="pointer-events-none fixed z-[1250] -translate-x-1/2 whitespace-nowrap rounded-md border border-white/10 bg-hb-notification px-3.5 py-2 font-lato text-sm font-medium text-white shadow-lg flex items-center gap-2"
        style={{
          top: 'max(env(safe-area-inset-top, 0px), 1rem)',
          left: '50%',
          maxWidth: 'calc(100vw - 2rem)',
        }}
      >
        <RefreshCw className="h-3.5 w-3.5 animate-spin text-[#a888ff]" />
        <span>Reconnecting call...</span>
      </div>,
      document.body,
    )
  }

  return null
}
