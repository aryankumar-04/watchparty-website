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
    <div className="flex-1 w-full h-full flex flex-col justify-between p-2 select-none bg-[#141518]">
      {/* Hidden input to invoke native mobile keyboard */}
      <input
        ref={hiddenInputRef}
        type="text"
        className="absolute -top-40 opacity-0 pointer-events-none w-0 h-0"
        aria-hidden="true"
      />

      {/* Action feedback toast */}
      {actionFeedback && (
        <div className="absolute top-2 left-1/2 -translate-x-1/2 z-30 bg-black/80 border border-[#a888ff]/40 text-[#a888ff] text-[11px] font-semibold px-3 py-1 rounded-full shadow-lg pointer-events-none animate-fade-in">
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
          className="flex-1 relative bg-[#1c1d22] hover:bg-[#202127] active:bg-[#23242c] border border-white/10 rounded-lg flex items-center justify-center cursor-crosshair overflow-hidden touch-none transition-colors"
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
            <div className="w-4 h-4 rounded-full bg-[#a888ff]/30 border-2 border-[#a888ff] shadow-[0_0_8px_rgba(168,136,255,0.6)]" />
          </div>

          {/* Center hint */}
          <div className="flex flex-col items-center gap-1.5 text-white/30 pointer-events-none">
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
            className="flex-1 bg-white/[0.06] hover:bg-white/[0.12] active:bg-[#a888ff]/20 border border-white/10 rounded-lg flex flex-col items-center justify-center text-white/70 hover:text-white transition-colors cursor-pointer"
            title="Scroll Up"
          >
            <ChevronUp className="w-5 h-5" />
            <span className="text-[9px] font-semibold tracking-wider">UP</span>
          </button>
          <button
            type="button"
            onClick={() => triggerFeedback('Scrolled Down')}
            className="flex-1 bg-white/[0.06] hover:bg-white/[0.12] active:bg-[#a888ff]/20 border border-white/10 rounded-lg flex flex-col items-center justify-center text-white/70 hover:text-white transition-colors cursor-pointer"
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
          className="flex-[2] h-full bg-white/[0.08] hover:bg-white/[0.12] active:bg-white/[0.18] border border-white/10 text-white rounded-lg flex items-center justify-center gap-1.5 text-xs font-medium transition-colors cursor-pointer"
          title="Open Mobile Keyboard"
        >
          <KeyboardIcon className="w-4 h-4 text-white/70" />
          <span>Keyboard</span>
        </button>

        {/* Left Click button (Primary) */}
        <button
          type="button"
          onClick={() => triggerFeedback('Left Clicked')}
          className="flex-[4] h-full bg-[#a888ff] hover:bg-[#956fff] active:scale-[0.98] text-black rounded-lg flex items-center justify-center gap-1.5 text-sm font-bold shadow-md transition-all cursor-pointer"
          title="Left Click"
        >
          <MousePointer className="w-4 h-4 fill-black" />
          <span>Left Click</span>
        </button>

        {/* Right Click button */}
        <button
          type="button"
          onClick={() => triggerFeedback('Right Clicked')}
          className="flex-[1.5] h-full bg-white/[0.08] hover:bg-white/[0.12] active:bg-white/[0.18] border border-white/10 text-white/90 rounded-lg flex items-center justify-center text-xs font-semibold transition-colors cursor-pointer"
          title="Right Click"
        >
          Right
        </button>
      </div>
    </div>
  )
}
