import React, { useEffect, useRef, useState } from 'react'

// Accumulates rapid skip events and shows a running total.
// Each new skip resets the visual but adds to the pending total.
const SKIP_RESET_MS = 700

function useSkipAccumulator(overlay) {
  const pendingRef = useRef({ total: 0, timer: null, direction: null })
  const [displaySkip, setDisplaySkip] = useState(null) // { total, direction, key }
  const keyRef = useRef(0)

  useEffect(() => {
    if (!overlay) return
    if (overlay.type !== 'skipForward' && overlay.type !== 'skipBack') return

    const direction = overlay.type === 'skipForward' ? 'forward' : 'back'
    const delta = direction === 'forward' ? 10 : -10

    const pending = pendingRef.current
    if (pending.timer) clearTimeout(pending.timer)

    // Reset if direction changed
    if (pending.direction !== direction) {
      pending.total = 0
      pending.direction = direction
    }
    pending.total += delta

    keyRef.current += 1
    const key = keyRef.current
    const total = pending.total

    setDisplaySkip({ total, direction, key })

    pending.timer = setTimeout(() => {
      pending.timer = null
      pending.total = 0
      pending.direction = null
      setDisplaySkip(null)
    }, SKIP_RESET_MS)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overlay?.id])

  // Also clear on unmount
  useEffect(() => {
    return () => {
      if (pendingRef.current.timer) clearTimeout(pendingRef.current.timer)
    }
  }, [])

  return displaySkip
}

export default function VideoFeedbackOverlay({ overlay, isMobile, isDesktopWidth, isBuffering }) {
  const displaySkip = useSkipAccumulator(overlay)

  // Sizing helpers
  const circleSizePx = isDesktopWidth ? 96 : isMobile ? 48 : 72
  const iconSizePx = isDesktopWidth ? 48 : isMobile ? 24 : 36
  const spinnerSizePx = isDesktopWidth ? 56 : isMobile ? 32 : 44
  const nameFontSize = isDesktopWidth ? '24px' : isMobile ? '12px' : '18px'
  const skipPillWidthPx = isDesktopWidth ? 120 : isMobile ? 80 : 100
  const skipIconSizePx = isDesktopWidth ? 32 : isMobile ? 20 : 26

  const showPlayIcon = overlay?.type === 'play'
  const showPauseIcon = overlay?.type === 'pause'
  const showSkip = displaySkip !== null && (overlay?.type === 'skipForward' || overlay?.type === 'skipBack')

  return (
    <>
      {/* Loading Spinner */}
      {isBuffering && (
        <div
          aria-hidden="true"
          className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none"
        >
          <div
            className="yt-spinner rounded-full border-4 border-white/20 border-t-white"
            style={{ width: spinnerSizePx, height: spinnerSizePx }}
          />
        </div>
      )}

      {/* Play Icon */}
      {showPlayIcon && (
        <div
          key={overlay.id}
          aria-hidden="true"
          className="absolute inset-0 z-20 flex flex-col items-center justify-center pointer-events-none"
        >
          <div
            className="yt-feedback-icon flex items-center justify-center rounded-full bg-black/60"
            style={{ width: circleSizePx, height: circleSizePx }}
          >
            {/* Play triangle */}
            <svg
              viewBox="0 0 24 24"
              fill="white"
              style={{ width: iconSizePx, height: iconSizePx }}
              aria-hidden="true"
            >
              <path d="M8 5v14l11-7z" />
            </svg>
          </div>
          {overlay.userName && (
            <span
              className="mt-2 text-white/90 font-lato font-semibold drop-shadow"
              style={{ fontSize: nameFontSize }}
            >
              {overlay.userName}
            </span>
          )}
        </div>
      )}

      {/* Pause Icon */}
      {showPauseIcon && (
        <div
          key={overlay.id}
          aria-hidden="true"
          className="absolute inset-0 z-20 flex flex-col items-center justify-center pointer-events-none"
        >
          <div
            className="yt-feedback-icon flex items-center justify-center rounded-full bg-black/60"
            style={{ width: circleSizePx, height: circleSizePx }}
          >
            {/* Two vertical bars */}
            <svg
              viewBox="0 0 24 24"
              fill="white"
              style={{ width: iconSizePx, height: iconSizePx }}
              aria-hidden="true"
            >
              <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />
            </svg>
          </div>
          {overlay.userName && (
            <span
              className="mt-2 text-white/90 font-lato font-semibold drop-shadow"
              style={{ fontSize: nameFontSize }}
            >
              {overlay.userName}
            </span>
          )}
        </div>
      )}

      {/* Skip Forward pill — right edge */}
      {showSkip && displaySkip.direction === 'forward' && (
        <div
          key={`skip-fwd-${displaySkip.key}`}
          aria-hidden="true"
          className="absolute right-6 top-1/2 -translate-y-1/2 z-20 pointer-events-none flex flex-col items-center gap-1"
        >
          <div
            className="yt-skip-appear flex items-center justify-center gap-1.5 rounded-full bg-black/60 px-3"
            style={{ minWidth: skipPillWidthPx, height: skipPillWidthPx * 0.45 }}
          >
            <span
              className="font-lato font-bold text-white tabular-nums tracking-wide"
              style={{ fontSize: skipIconSizePx * 0.75 }}
            >
              +{Math.abs(displaySkip.total)}
            </span>
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="text-white"
              style={{ width: skipIconSizePx, height: skipIconSizePx, flexShrink: 0 }}
              aria-hidden="true"
            >
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </div>
          {overlay.userName && (
            <span
              className="text-white/90 font-lato font-semibold drop-shadow"
              style={{ fontSize: nameFontSize }}
            >
              {overlay.userName}
            </span>
          )}
        </div>
      )}

      {/* Skip Back pill — left edge */}
      {showSkip && displaySkip.direction === 'back' && (
        <div
          key={`skip-back-${displaySkip.key}`}
          aria-hidden="true"
          className="absolute left-6 top-1/2 -translate-y-1/2 z-20 pointer-events-none flex flex-col items-center gap-1"
        >
          <div
            className="yt-skip-appear flex items-center justify-center gap-1.5 rounded-full bg-black/60 px-3"
            style={{ minWidth: skipPillWidthPx, height: skipPillWidthPx * 0.45 }}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="text-white"
              style={{ width: skipIconSizePx, height: skipIconSizePx, flexShrink: 0 }}
              aria-hidden="true"
            >
              <polyline points="15 18 9 12 15 6" />
            </svg>
            <span
              className="font-lato font-bold text-white tabular-nums tracking-wide"
              style={{ fontSize: skipIconSizePx * 0.75 }}
            >
              -{Math.abs(displaySkip.total)}
            </span>
          </div>
          {overlay.userName && (
            <span
              className="text-white/90 font-lato font-semibold drop-shadow"
              style={{ fontSize: nameFontSize }}
            >
              {overlay.userName}
            </span>
          )}
        </div>
      )}
    </>
  )
}
