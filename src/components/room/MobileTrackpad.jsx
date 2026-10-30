import React, { useState, useRef } from 'react'
import { Keyboard as KeyboardIcon, Move } from 'lucide-react'

// Custom SVG Mouse icons matching mobile (11).jpg
export function MouseLeftIcon({ className = 'w-5 h-5 text-current' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <rect x="6" y="2" width="12" height="20" rx="6" />
      <line x1="12" y1="2" x2="12" y2="9" />
      <line x1="6" y1="9" x2="18" y2="9" />
      <path
        d="M 6 8 A 6 6 0 0 1 12 2 L 12 9 L 6 9 Z"
        fill="currentColor"
        stroke="none"
      />
    </svg>
  )
}

export function MouseRightIcon({ className = 'w-5 h-5 text-current' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <rect x="6" y="2" width="12" height="20" rx="6" />
      <line x1="12" y1="2" x2="12" y2="9" />
      <line x1="6" y1="9" x2="18" y2="9" />
      <path
        d="M 12 2 A 6 6 0 0 1 18 8 L 18 9 L 12 9 Z"
        fill="currentColor"
        stroke="none"
      />
    </svg>
  )
}

export default function MobileTrackpad({ onCursorMove, onAction }) {
  const [cursorPos, setCursorPos] = useState({ x: 50, y: 50 })
  const [isDragging, setIsDragging] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const hiddenInputRef = useRef(null)
  const trackpadRef = useRef(null)

  const triggerFeedback = (text) => {
    setFeedback(text)
    if (onAction) onAction(text)
    setTimeout(() => setFeedback(null), 1200)
  }

  const updatePosition = (clientX, clientY) => {
    if (!trackpadRef.current) return
    const rect = trackpadRef.current.getBoundingClientRect()
    const x = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100))
    const y = Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100))
    const newPos = { x, y }
    setCursorPos(newPos)
    if (onCursorMove) onCursorMove(newPos)
  }

  const handleTouchMove = (e) => {
    if (!e.touches[0]) return
    updatePosition(e.touches[0].clientX, e.touches[0].clientY)
  }

  const handleMouseMove = (e) => {
    if (e.buttons === 1) {
      updatePosition(e.clientX, e.clientY)
    }
  }

  const handleOpenKeyboard = () => {
    triggerFeedback('Keyboard Active')
    if (hiddenInputRef.current) {
      hiddenInputRef.current.focus()
    }
  }

  return (
    <div className="flex-1 w-full h-full flex flex-col justify-between p-3 select-none bg-[var(--hb-bg-300)]">
      {/* Hidden input to invoke native mobile keyboard */}
      <input
        ref={hiddenInputRef}
        type="text"
        className="absolute -top-40 opacity-0 pointer-events-none w-0 h-0"
        aria-hidden="true"
      />

      {/* Floating feedback toast */}
      {feedback && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-40 bg-black/85 border border-[var(--hb-purple)]/50 text-[var(--hb-purple)] text-xs font-semibold px-3 py-1 rounded-full shadow-lg pointer-events-none animate-in fade-in duration-150">
          {feedback}
        </div>
      )}

      {/* Upper Area: Trackpad + Scroll Up/Down Column */}
      <div className="flex-1 flex gap-2 min-h-0 mb-3">
        {/* Main Trackpad Canvas */}
        <div
          ref={trackpadRef}
          onTouchStart={(e) => {
            setIsDragging(true)
            if (e.touches[0]) updatePosition(e.touches[0].clientX, e.touches[0].clientY)
          }}
          onTouchMove={handleTouchMove}
          onTouchEnd={() => setIsDragging(false)}
          onMouseDown={(e) => {
            setIsDragging(true)
            updatePosition(e.clientX, e.clientY)
          }}
          onMouseMove={handleMouseMove}
          onMouseUp={() => setIsDragging(false)}
          className="flex-1 relative bg-[var(--hb-bg-300)] border border-[var(--hb-on-bg-disabled)] rounded-xl flex items-center justify-center cursor-crosshair overflow-hidden touch-none"
        >
          {/* Subtle grid background */}
          <div
            className="absolute inset-0 opacity-10 pointer-events-none"
            style={{
              backgroundImage:
                'radial-gradient(circle, rgba(255,255,255,0.4) 1px, transparent 1px)',
              backgroundSize: '24px 24px',
            }}
          />

          {/* Center 4-way arrow icon matching mobile (11).jpg */}
          <div className="flex flex-col items-center justify-center text-[var(--hb-on-bg-tertiary)] pointer-events-none">
            <Move className="w-9 h-9 stroke-[1.75]" />
          </div>

          {/* Interactive touch ripple follower */}
          {isDragging && (
            <div
              className="absolute w-8 h-8 -ml-4 -mt-4 pointer-events-none transition-transform duration-75 flex items-center justify-center"
              style={{
                left: `${cursorPos.x}%`,
                top: `${cursorPos.y}%`,
              }}
            >
              <div className="w-5 h-5 rounded-full bg-[var(--hb-purple)]/30 border-2 border-[var(--hb-purple)] shadow-[0_0_12px_rgba(168,136,255,0.8)] animate-ping" />
            </div>
          )}
        </div>

        {/* Right Scroll Buttons Column matching mobile (11).jpg */}
        <div className="w-14 flex flex-col border border-[var(--hb-on-bg-disabled)] rounded-xl overflow-hidden bg-[var(--hb-bg-300)] flex-shrink-0">
          {/* Scroll Up button */}
          <button
            type="button"
            onClick={() => triggerFeedback('Scrolled Up')}
            className="flex-1 flex items-center justify-center text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] hover:bg-[var(--hb-bg-screen)] active:bg-[var(--hb-purple)]/20 border-b border-[var(--hb-on-bg-disabled)] transition-colors cursor-pointer"
            title="Scroll Up"
          >
            <span className="text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] text-base">▲</span>
          </button>

          {/* Scroll Down button */}
          <button
            type="button"
            onClick={() => triggerFeedback('Scrolled Down')}
            className="flex-1 flex items-center justify-center text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] hover:bg-[var(--hb-bg-screen)] active:bg-[var(--hb-purple)]/20 transition-colors cursor-pointer"
            title="Scroll Down"
          >
            <span className="text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] text-base">▼</span>
          </button>
        </div>
      </div>

      {/* Bottom Button Row: Keyboard, Left Click, Right Click matching mobile (11).jpg */}
      <div className="h-14 flex items-center gap-2 flex-shrink-0">
        {/* Keyboard button (purple) */}
        <button
          type="button"
          onClick={handleOpenKeyboard}
          className="w-24 h-full bg-[var(--hb-purple)] hover:bg-[var(--hb-purple-darken)] active:scale-[0.98] text-[var(--hb-on-accent)] rounded-xl flex items-center justify-center transition-all cursor-pointer shadow-sm"
          title="Open Mobile Keyboard"
        >
          <KeyboardIcon className="w-6 h-6 stroke-[2]" />
        </button>

        {/* Left Click button (Wide purple) */}
        <button
          type="button"
          onClick={() => triggerFeedback('Left Click')}
          className="flex-1 h-full bg-[var(--hb-purple)] hover:bg-[var(--hb-purple-darken)] active:scale-[0.98] text-[var(--hb-on-accent)] rounded-xl flex items-center justify-center transition-all cursor-pointer shadow-sm"
          title="Left Click"
        >
          <MouseLeftIcon className="w-6 h-6 stroke-[2.2]" />
        </button>

        {/* Right Click button (Dark) */}
        <button
          type="button"
          onClick={() => triggerFeedback('Right Click')}
          className="w-20 h-full bg-[var(--hb-bg-200)] hover:bg-[var(--hb-bg-200-lighten)] active:scale-[0.98] border border-[var(--hb-on-bg-disabled)] text-[var(--hb-on-bg-primary)] rounded-xl flex items-center justify-center transition-all cursor-pointer shadow-sm"
          title="Right Click"
        >
          <MouseRightIcon className="w-6 h-6 text-[var(--hb-on-bg-secondary)] stroke-[2.2]" />
        </button>
      </div>
    </div>
  )
}
