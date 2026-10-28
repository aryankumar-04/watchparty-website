import React, { useEffect, useRef } from 'react'
import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react'
import { SETTING_DEFINITIONS } from './subtitleConfig'

export default function SubtitleMenuSettingsPanel({
  settings,
  onBack,
  onSelectSetting,
  onResetDefaults,
}) {
  const scrollRef = useRef(null)

  // Reset scroll position to top when panel opens
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0
    }
  }, [])

  const rowBaseClass =
    'flex w-full min-h-[44px] cursor-pointer items-center justify-between gap-3 border-none bg-transparent px-3.5 py-2.5 text-left font-lato text-sm font-medium text-white/90 transition-colors hover:bg-white/[0.08] focus-visible:bg-white/[0.12] focus-visible:outline-none'

  return (
    <div role="menu" className="flex h-full w-full flex-col">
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
        <span className="font-lato text-sm font-semibold text-white">Subtitles</span>
      </div>

      {/* 7 Settings items, scrolls with themed scrollbar when taller than popup */}
      <div
        ref={scrollRef}
        onWheel={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        className="flex flex-1 min-h-0 flex-col overflow-y-auto overscroll-contain room-scrollbar dropdown-scrollbar py-1"
      >
        {SETTING_DEFINITIONS.map((def) => {
          const currentValue = settings[def.key] ?? ''
          return (
            <button
              key={def.key}
              type="button"
              role="menuitem"
              onClick={() => onSelectSetting(def.key)}
              className={rowBaseClass}
            >
              <span className="shrink-0">{def.title}</span>
              <div className="flex items-center gap-1.5 overflow-hidden pl-2 text-right">
                <span className="truncate text-xs font-normal text-white/60">{currentValue}</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-white/40" />
              </div>
            </button>
          )
        })}

        {/* Reset to defaults option */}
        <div className="my-1 border-t border-white/10" />
        <button
          type="button"
          role="menuitem"
          onClick={onResetDefaults}
          className={rowBaseClass}
        >
          <div className="flex items-center gap-2.5">
            <RotateCcw className="h-4 w-4 text-white/70" />
            <span>Reset to defaults</span>
          </div>
        </button>
      </div>
    </div>
  )
}
