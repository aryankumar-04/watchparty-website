import React, { useState, useRef } from 'react'
import {
  MousePointer,
  Keyboard as KeyboardIcon,
  ChevronUp,
  ChevronDown,
  Hand,
} from 'lucide-react'

export default function MobileControls({ onAction }) {
  const [cursorPos, setCursorPos] = useState({ x: 50, y: 50 })
  const [isDragging, setIsDragging] = useState(false)
  const [actionFeedback, setActionFeedback] = useState(null)
  const hiddenInputRef = useRef(null)
  const trackpadRef = useRef(null)

  const triggerFeedback = (text) => {
    setActionFeedback(text)
    if (onAction) onAction(text)
    setTimeout(() => setActionFeedback(null), 1000)
  }

  const handleTrackpadMove = (clientX, clientY) => {
    if (!trackpadRef.current) return
    const rect = trackpadRef.current.getBoundingClientRect()
    const x = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100))
    const y = Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100))
    setCursorPos({ x, y })
  }

  const handleTouchMove = (e) => {
    if (!e.touches[0]) return
    handleTrackpadMove(e.touches[0].clientX, e.touches[0].clientY)
  }

  const handleMouseMove = (e) => {
    if (e.buttons === 1) {
      handleTrackpadMove(e.clientX, e.clientY)
    }
  }

  const handleOpenKeyboard = () => {
    triggerFeedback('Keyboard Active')
    if (hiddenInputRef.current) {
      hiddenInputRef.current.focus()
    }
  }

  return (
    <div className="flex-1 w-full h-full flex flex-col justify-between p-2 select-none bg-[var(--hb-bg-300)]">
      {/* Hidden input to invoke native mobile keyboard */}
      <input
        ref={hiddenInputRef}
        type="text"
        className="absolute -top-40 opacity-0 pointer-events-none w-0 h-0"
        aria-hidden="true"
      />

      {/* Action feedback toast */}
      {actionFeedback && (
        <div className="absolute top-2 left-1/2 -translate-x-1/2 z-30 bg-black/80 border border-[var(--hb-purple)]/40 text-[var(--hb-purple)] text-[11px] font-semibold px-3 py-1 rounded-full shadow-lg pointer-events-none animate-fade-in">
          {actionFeedback}
        </div>
      )}

      {/* Top Section: Trackpad + Scroll buttons */}
      <div className="flex-1 flex gap-2 min-h-0 mb-2">
        {/* Trackpad */}
        <div
          ref={trackpadRef}
          onTouchStart={() => setIsDragging(true)}
          onTouchMove={handleTouchMove}
          onTouchEnd={() => setIsDragging(false)}
          onMouseDown={() => setIsDragging(true)}
          onMouseMove={handleMouseMove}
          onMouseUp={() => setIsDragging(false)}
          className="flex-1 relative bg-[var(--hb-bg-200)] hover:bg-[var(--hb-bg-200-lighten)] active:bg-[var(--hb-bg-100)] border border-[var(--hb-on-bg-disabled)] rounded-lg flex items-center justify-center cursor-crosshair overflow-hidden touch-none transition-colors"
        >
          {/* Subtle grid background */}
          <div
            className="absolute inset-0 opacity-15 pointer-events-none"
            style={{
              backgroundImage:
                'radial-gradient(circle, rgba(255,255,255,0.4) 1px, transparent 1px)',
              backgroundSize: '20px 20px',
            }}
          />

          {/* Interactive cursor follower */}
          <div
            className="absolute w-5 h-5 -ml-2.5 -mt-2.5 pointer-events-none transition-transform duration-75 flex items-center justify-center"
            style={{
              left: `${cursorPos.x}%`,
              top: `${cursorPos.y}%`,
            }}
          >
            <div className="w-4 h-4 rounded-full bg-[var(--hb-purple)]/30 border-2 border-[var(--hb-purple)] shadow-[0_0_8px_rgba(168,136,255,0.6)]" />
          </div>

          {/* Center hint */}
          <div className="flex flex-col items-center gap-1.5 text-[var(--hb-on-bg-tertiary)] pointer-events-none">
            <Hand className="w-6 h-6 animate-pulse" />
            <span className="text-[11px] tracking-wider uppercase font-medium">
              Virtual Trackpad
            </span>
          </div>
        </div>

        {/* Scroll Buttons */}
        <div className="w-13 flex flex-col gap-1.5 flex-shrink-0">
          <button
            type="button"
            onClick={() => triggerFeedback('Scrolled Up')}
            className="flex-1 bg-[var(--hb-bg-screen)] hover:bg-[var(--hb-bg-screen-lighten)] active:bg-[var(--hb-purple)]/20 border border-[var(--hb-on-bg-disabled)] rounded-lg flex flex-col items-center justify-center text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] transition-colors cursor-pointer"
            title="Scroll Up"
          >
            <ChevronUp className="w-5 h-5" />
            <span className="text-[9px] font-semibold tracking-wider">UP</span>
          </button>
          <button
            type="button"
            onClick={() => triggerFeedback('Scrolled Down')}
            className="flex-1 bg-[var(--hb-bg-screen)] hover:bg-[var(--hb-bg-screen-lighten)] active:bg-[var(--hb-purple)]/20 border border-[var(--hb-on-bg-disabled)] rounded-lg flex flex-col items-center justify-center text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] transition-colors cursor-pointer"
            title="Scroll Down"
          >
            <ChevronDown className="w-5 h-5" />
            <span className="text-[9px] font-semibold tracking-wider">DOWN</span>
          </button>
        </div>
      </div>

      {/* Bottom Section: Keyboard, Left Click, Right Click */}
      <div className="h-13 flex items-center gap-2 flex-shrink-0">
        {/* Keyboard button */}
        <button
          type="button"
          onClick={handleOpenKeyboard}
          className="flex-[2] h-full bg-[var(--hb-bg-screen)] hover:bg-[var(--hb-bg-screen-lighten)] active:bg-[var(--hb-bg-screen-lighten)] border border-[var(--hb-on-bg-disabled)] text-[var(--hb-on-bg-primary)] rounded-lg flex items-center justify-center gap-1.5 text-xs font-medium transition-colors cursor-pointer"
          title="Open Mobile Keyboard"
        >
          <KeyboardIcon className="w-4 h-4 text-[var(--hb-on-bg-secondary)]" />
          <span>Keyboard</span>
        </button>

        {/* Left Click button (Primary) */}
        <button
          type="button"
          onClick={() => triggerFeedback('Left Clicked')}
          className="flex-[4] h-full bg-[var(--hb-purple)] hover:bg-[var(--hb-purple-darken)] active:scale-[0.98] text-[var(--hb-on-accent)] rounded-lg flex items-center justify-center gap-1.5 text-sm font-bold shadow-md transition-all cursor-pointer"
          title="Left Click"
        >
          <MousePointer className="w-4 h-4 fill-[var(--hb-on-accent)]" />
          <span>Left Click</span>
        </button>

        {/* Right Click button */}
        <button
          type="button"
          onClick={() => triggerFeedback('Right Clicked')}
          className="flex-[1.5] h-full bg-[var(--hb-bg-screen)] hover:bg-[var(--hb-bg-screen-lighten)] active:bg-[var(--hb-bg-screen-lighten)] border border-[var(--hb-on-bg-disabled)] text-[var(--hb-on-bg-primary)] rounded-lg flex items-center justify-center text-xs font-semibold transition-colors cursor-pointer"
          title="Right Click"
        >
          Right
        </button>
      </div>
    </div>
  )
}
