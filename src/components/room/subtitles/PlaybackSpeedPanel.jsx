import React, { useEffect, useRef } from 'react'
import { Check, ChevronLeft } from 'lucide-react'
import { PLAYBACK_SPEED_STEPS, formatSpeedLabel } from '../../../utils/playbackFormat'

export default function PlaybackSpeedPanel({
  currentSpeed = 1,
  onSelectSpeed,
  onBack,
  title = 'Playback speed',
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
    <div role="menu" className="flex h-full w-full flex-col">
      {/* Header: back button when opened from 3-dot menu; plain title header when opened standalone */}
      <div className="flex h-[44px] min-h-[44px] flex-shrink-0 items-center gap-2 border-b border-white/10 px-2 py-1">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to main menu"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded text-white/80 transition-colors hover:bg-white/[0.08] hover:text-white"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
        ) : null}
        <span className={`font-lato text-sm font-semibold text-white ${onBack ? '' : 'px-1.5'}`}>
          {title}
        </span>
      </div>

      {/* Speed list with themed scrollbar and purple checkmark on selected row */}
      <div
        ref={scrollRef}
        onWheel={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        className="flex flex-1 min-h-0 flex-col overflow-y-auto overscroll-contain room-scrollbar dropdown-scrollbar py-1"
      >
        {PLAYBACK_SPEED_STEPS.map((speed) => {
          const isSelected = Math.abs(speed - currentSpeed) < 0.001
          return (
            <button
              key={speed}
              type="button"
              role="menuitemradio"
              aria-checked={isSelected}
              onClick={() => onSelectSpeed?.(speed)}
              className={rowBaseClass}
            >
              <span>{formatSpeedLabel(speed)}</span>
              {isSelected && <Check className="h-4 w-4 shrink-0 text-[#a888ff]" />}
            </button>
          )
        })}
      </div>
    </div>
  )
}
