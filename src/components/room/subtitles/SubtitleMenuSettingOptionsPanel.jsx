import React, { useEffect, useRef } from 'react'
import { Check, ChevronLeft } from 'lucide-react'
import { SETTING_DEFINITIONS } from './subtitleConfig'

export default function SubtitleMenuSettingOptionsPanel({
  settingKey,
  currentValue,
  onBack,
  onSelectOption,
}) {
  const scrollRef = useRef(null)
  const definition = SETTING_DEFINITIONS.find((def) => def.key === settingKey)

  // Reset scroll position to top whenever opened or settingKey changes
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0
    }
  }, [settingKey])

  if (!definition) return null

  const rowBaseClass =
    'flex w-full min-h-[44px] cursor-pointer items-center justify-between gap-3 border-none bg-transparent px-3.5 py-2.5 text-left font-lato text-sm font-medium text-white/90 transition-colors hover:bg-white/[0.08] focus-visible:bg-white/[0.12] focus-visible:outline-none'

  return (
    <div role="menu" className="flex h-full w-full flex-col">
      {/* Fixed Header with back arrow and setting title */}
      <div className="flex h-[44px] min-h-[44px] flex-shrink-0 items-center gap-2 border-b border-white/10 px-2 py-1">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to Subtitles settings"
          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded text-white/80 transition-colors hover:bg-white/[0.08] hover:text-white"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <span className="font-lato text-sm font-semibold text-white">{definition.title}</span>
      </div>

      {/* Options list, scrollable with themed scrollbar for long lists */}
      <div
        ref={scrollRef}
        onWheel={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        className="flex flex-1 min-h-0 flex-col overflow-y-auto overscroll-contain room-scrollbar dropdown-scrollbar py-1"
      >
        {definition.options.map((opt) => {
          const isSelected = opt.value === currentValue
          return (
            <button
              key={opt.value}
              type="button"
              role="menuitemradio"
              aria-checked={isSelected}
              onClick={() => onSelectOption(settingKey, opt.value)}
              className={rowBaseClass}
            >
              <span>{opt.label}</span>
              {isSelected && <Check className="h-4 w-4 shrink-0 text-[#a888ff]" />}
            </button>
          )
        })}
      </div>
    </div>
  )
}
