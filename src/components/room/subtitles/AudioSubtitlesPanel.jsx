import React, { useEffect, useRef } from 'react'
import { Check, ChevronLeft } from 'lucide-react'

export default function AudioSubtitlesPanel({
  tracksState,
  onSelectAudioTrack,
  onSelectSubtitleTrack,
  onBack,
  isWide = false,
  title = 'Audio & Subtitles',
}) {
  const scrollRef = useRef(null)
  const audioScrollRef = useRef(null)
  const subsScrollRef = useRef(null)

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0
    if (audioScrollRef.current) audioScrollRef.current.scrollTop = 0
    if (subsScrollRef.current) subsScrollRef.current.scrollTop = 0
  }, [])

  const rowBaseClass =
    'flex w-full min-h-[44px] cursor-pointer items-center justify-between gap-3 border-none bg-transparent px-3.5 py-2.5 text-left font-lato text-sm font-medium text-white/90 transition-colors hover:bg-white/[0.08] focus-visible:bg-white/[0.12] focus-visible:outline-none'
  const trackHeadingClass =
    'px-3.5 pb-1 pt-2 font-plein text-[11px] font-semibold uppercase tracking-wider text-white/45'
  const trackNoteClass = 'mt-0.5 block text-[11px] font-normal leading-tight text-white/45'

  const renderAudioSection = () => (
    <div className="flex flex-col">
      <p className={trackHeadingClass}>Audio</p>
      {!tracksState?.audioKnown ? (
        <p className="px-3.5 py-2.5 font-lato text-sm text-white/55 animate-pulse">Reading tracks…</p>
      ) : !tracksState.audio || tracksState.audio.length === 0 ? (
        <p className="px-3.5 py-2.5 font-lato text-sm text-white/55">Not available</p>
      ) : (
        tracksState.audio.map((track) => {
          const selected = track.id === tracksState.selectedAudioId
          if (!track.playable) {
            return (
              <div
                key={track.id}
                className="min-h-[44px] w-full cursor-default px-3.5 py-2 font-lato text-sm font-medium text-white/35"
              >
                <span className="block truncate">{track.label}</span>
                <span className={trackNoteClass}>
                  {track.note || 'This audio codec is not supported by your browser.'}
                </span>
              </div>
            )
          }
          return (
            <button
              key={track.id}
              type="button"
              role="menuitemradio"
              aria-checked={selected}
              onClick={() => onSelectAudioTrack?.(track)}
              className={rowBaseClass}
            >
              <span className="truncate">
                {track.label}
                {track.isDefault ? ' [Original]' : ''}
              </span>
              {selected && <Check className="h-4 w-4 shrink-0 text-[#a888ff]" />}
            </button>
          )
        })
      )}
    </div>
  )

  const renderSubtitlesSection = () => (
    <div className="flex flex-col">
      <p className={trackHeadingClass}>Subtitles</p>
      {!tracksState?.subtitlesKnown ? (
        <p className="px-3.5 py-2.5 font-lato text-sm text-white/55 animate-pulse">Reading tracks…</p>
      ) : !tracksState.subtitles || tracksState.subtitles.length === 0 ? (
        <p className="px-3.5 py-2.5 font-lato text-sm text-white/55">Not available</p>
      ) : (
        <>
          <button
            type="button"
            role="menuitemradio"
            aria-checked={tracksState.selectedSubtitleId == null}
            onClick={() => onSelectSubtitleTrack?.(null)}
            className={rowBaseClass}
          >
            <span>Off</span>
            {tracksState.selectedSubtitleId == null && (
              <Check className="h-4 w-4 shrink-0 text-[#a888ff]" />
            )}
          </button>
          {tracksState.subtitles.map((track, index) => {
            const selected = track.id === tracksState.selectedSubtitleId
            const rowLabel = track.label || `Subtitle track ${index + 1}`
            if (!track.playable) {
              return (
                <div
                  key={track.id}
                  className="min-h-[44px] w-full cursor-default px-3.5 py-2 font-lato text-sm font-medium text-white/35"
                >
                  <span className="block truncate">
                    {rowLabel}
                    {track.isDefault ? ' [Default]' : ''}
                  </span>
                  <span className={trackNoteClass}>
                    {track.note || 'This subtitle format is not supported.'}
                  </span>
                </div>
              )
            }
            return (
              <button
                key={track.id}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                onClick={() => onSelectSubtitleTrack?.(track.id)}
                className={rowBaseClass}
              >
                <span className="truncate">
                  {rowLabel}
                  {track.isDefault ? ' [Default]' : ''}
                </span>
                {selected && <Check className="h-4 w-4 shrink-0 text-[#a888ff]" />}
              </button>
            )
          })}
        </>
      )}
    </div>
  )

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

      {/* Content: side-by-side columns on wide desktop view; stacked vertically on narrow/mobile view */}
      {isWide ? (
        <div
          onWheel={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
          className="flex min-h-0 flex-1 divide-x divide-white/10 overflow-hidden"
        >
          <div
            ref={audioScrollRef}
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain room-scrollbar dropdown-scrollbar py-1"
          >
            {renderAudioSection()}
          </div>
          <div
            ref={subsScrollRef}
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain room-scrollbar dropdown-scrollbar py-1"
          >
            {renderSubtitlesSection()}
          </div>
        </div>
      ) : (
        <div
          ref={scrollRef}
          onWheel={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
          className="flex flex-1 min-h-0 flex-col overflow-y-auto overscroll-contain room-scrollbar dropdown-scrollbar py-1"
        >
          {renderAudioSection()}
          <div className="my-1 border-t border-white/10" />
          {renderSubtitlesSection()}
        </div>
      )}
    </div>
  )
}
