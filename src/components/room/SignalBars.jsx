import React, { memo } from 'react'

/**
 * Modern, polished connection quality signal indicator.
 * Displays 3 ascending bars with rounded caps, smooth transitions,
 * and high-contrast styling inspired by Google Meet and macOS status bars.
 */
export const SignalBars = memo(function SignalBars({
  qualityLevel = 0,
  connectionQuality = 'unknown',
  className = '',
}) {
  return (
    <div
      className={`room-signal-indicator flex items-center justify-center px-1.5 py-1 rounded-full bg-black/45 backdrop-blur-xs shadow-xs border border-[var(--hb-on-bg-highlight)] select-none ${className}`.trim()}
      title={`Connection: ${connectionQuality}`}
      aria-label={`Connection quality: ${connectionQuality}`}
    >
      <svg
        viewBox="0 0 14 11"
        className="h-3 w-3.5 overflow-visible"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Bar 1 (Low) */}
        <rect
          x="1"
          y="7"
          width="2.2"
          height="4"
          rx="1.1"
          fill="var(--hb-green)"
          fillOpacity={qualityLevel >= 1 ? 1 : 0.22}
          style={{ transition: 'fill-opacity 0.25s ease' }}
        />
        {/* Bar 2 (Medium) */}
        <rect
          x="5.9"
          y="3.5"
          width="2.2"
          height="7.5"
          rx="1.1"
          fill="var(--hb-green)"
          fillOpacity={qualityLevel >= 2 ? 1 : 0.22}
          style={{ transition: 'fill-opacity 0.25s ease' }}
        />
        {/* Bar 3 (High) */}
        <rect
          x="10.8"
          y="0.5"
          width="2.2"
          height="10.5"
          rx="1.1"
          fill="var(--hb-green)"
          fillOpacity={qualityLevel >= 3 ? 1 : 0.22}
          style={{ transition: 'fill-opacity 0.25s ease' }}
        />
      </svg>
    </div>
  )
})

export default SignalBars
