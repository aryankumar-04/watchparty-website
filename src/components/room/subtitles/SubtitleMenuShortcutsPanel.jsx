import React, { useEffect, useRef } from 'react'
import { ChevronLeft } from 'lucide-react'

const SHORTCUTS = [
  { label: 'Play or pause', keys: 'Space / Backspace' },
  { label: 'Skip 10 seconds', keys: '← / →' },
  { label: 'Slower / faster playback', keys: '− / +' },
  { label: 'Fullscreen (only for you)', keys: 'F' },
  { label: 'Mute (only for you)', keys: 'M' },
]

export default function SubtitleMenuShortcutsPanel({ onBack }) {
  const scrollRef = useRef(null)

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0
    }
  }, [])

  return (
    <div role="region" aria-label="Keyboard shortcuts" className="flex h-full w-full flex-col">
      {/* Fixed Header with back button */}
      <div className="flex h-[44px] min-h-[44px] flex-shrink-0 items-center gap-2 border-b border-white/10 px-2 py-1">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to main menu"
          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded text-white/80 transition-colors hover:bg-white/[0.08] hover:text-white"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <span className="font-lato text-sm font-semibold text-white">Keyboard shortcuts</span>
      </div>

      {/* Shortcuts list */}
      <div
        ref={scrollRef}
        onWheel={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        className="flex flex-1 min-h-0 flex-col gap-2 p-3 overflow-y-auto overscroll-contain room-scrollbar dropdown-scrollbar font-lato text-sm text-white"
      >
        {SHORTCUTS.map((item) => (
          <div key={item.label} className="flex min-h-[44px] items-center justify-between gap-4 py-1">
            <span className="text-white/70">{item.label}</span>
            <span className="shrink-0 rounded border border-white/20 bg-white/[0.04] px-2 py-0.5 text-xs font-semibold text-white/90">
              {item.keys}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
