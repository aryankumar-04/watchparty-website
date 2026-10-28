import React, { useEffect, useRef } from 'react'
import { ChevronRight, Gauge, Keyboard, Subtitles } from 'lucide-react'

export default function SubtitleMenuMainPanel({
  onSelectView,
  extrasInBar,
  onOpenAudioSubs,
  onOpenSpeed,
  roomSpeedLabel,
  isMatched,
}) {
  const scrollRef = useRef(null)

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0
    }
  }, [])

  const rowBaseClass =
    'flex w-full min-h-[44px] cursor-pointer items-center justify-between gap-3 border-none bg-transparent px-3.5 py-2.5 text-left font-lato text-sm font-medium text-white/90 transition-colors hover:bg-white/[0.08] focus-visible:bg-white/[0.12] focus-visible:outline-none'

  return (
    <div
      ref={scrollRef}
      role="menu"
      onWheel={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      className="flex flex-1 min-h-0 w-full flex-col overflow-y-auto overscroll-contain room-scrollbar dropdown-scrollbar py-1"
    >
      {/* Fallbacks for narrow screens when Audio & Subtitles or Speed don't fit in the main bar */}
      {!extrasInBar && (
        <button
          type="button"
          role="menuitem"
          onClick={() => onSelectView('audiosubs')}
          className={rowBaseClass}
        >
          <div className="flex items-center gap-3">
            <Subtitles className="h-4 w-4 shrink-0 text-white/70" />
            <span>Audio & Subtitles</span>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-white/40" />
        </button>
      )}

      {!extrasInBar && (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            if (isMatched) onSelectView('speed')
          }}
          aria-disabled={!isMatched}
          className={`${rowBaseClass} ${isMatched ? '' : 'cursor-default text-white/35 hover:bg-transparent'}`}
        >
          <div className="flex items-center gap-3">
            <Gauge className="h-4 w-4 shrink-0 text-white/70" />
            <span>Playback speed ({roomSpeedLabel})</span>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-white/40" />
        </button>
      )}

      {/* Main item 1: Subtitles Settings */}
      <button
        type="button"
        role="menuitem"
        onClick={() => onSelectView('subtitles')}
        className={rowBaseClass}
      >
        <div className="flex items-center gap-3">
          <Subtitles className="h-4 w-4 shrink-0 text-white/70" />
          <span>Subtitles Settings</span>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-white/40" />
      </button>

      {/* Main item 2: Keyboard shortcuts */}
      <button
        type="button"
        role="menuitem"
        onClick={() => onSelectView('shortcuts')}
        className={rowBaseClass}
      >
        <div className="flex items-center gap-3">
          <Keyboard className="h-4 w-4 shrink-0 text-white/70" />
          <span>Keyboard shortcuts</span>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-white/40" />
      </button>
    </div>
  )
}
