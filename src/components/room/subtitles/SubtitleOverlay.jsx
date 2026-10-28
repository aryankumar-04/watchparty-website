import React from 'react'
import { computeSubtitleStyles } from './subtitleConfig'

export default function SubtitleOverlay({
  activeCueText,
  settings,
  controlsVisible,
  isMobile,
  isDesktopWidth,
  isLandscapeTouch,
  reducedMotion = false,
}) {
  if (!activeCueText) return null

  // Determine viewType for base font size: mobile 10px, tablet 18px, desktop 24px
  const viewType = isMobile ? 'mobile' : isDesktopWidth ? 'desktop' : 'tablet'
  const styles = computeSubtitleStyles(settings, viewType)

  // Compute bottom offset based on controls visibility & device layout
  // Ensures subtitles sit right above the seek bar/controls with a gap,
  // and smoothly drop down toward the bottom of the video player when controls auto-hide.
  let bottomOffsetPx = 24
  if (isLandscapeTouch) {
    bottomOffsetPx = controlsVisible ? 92 : 16
  } else if (isMobile) {
    bottomOffsetPx = controlsVisible ? 56 : 12
  } else {
    // Desktop and tablet
    bottomOffsetPx = controlsVisible ? 96 : 24
  }

  // Alignment container class: left, center, or right
  const align = (settings?.alignment || 'center').toLowerCase()
  const alignContainerClass =
    align === 'left' ? 'items-start text-left' : align === 'right' ? 'items-end text-right' : 'items-center text-center'

  const fontAlpha = parseFloat(settings?.fontOpacity) / 100
  const shadowAlpha = Number.isFinite(fontAlpha) ? Math.min(0.85, Math.max(0, fontAlpha * 0.85)) : 0.85

  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className={`pointer-events-none absolute inset-x-0 z-10 flex flex-col px-4 sm:px-8 ${alignContainerClass}`}
      style={{
        bottom: `${bottomOffsetPx}px`,
        transition: reducedMotion ? 'none' : 'bottom 250ms cubic-bezier(0.4, 0, 0.2, 1)',
      }}
    >
      <span
        className="inline-block max-w-[90%] whitespace-pre-wrap rounded-[2px] px-2 py-0.5 leading-snug tracking-normal select-none"
        style={{
          fontFamily: styles.fontFamily,
          fontVariant: styles.fontVariant,
          fontSize: styles.fontSize,
          color: styles.color,
          backgroundColor: styles.backgroundColor,
          textAlign: styles.textAlign,
          textShadow:
            shadowAlpha > 0.05
              ? `0 1px 2px rgba(0,0,0,${shadowAlpha}), 0 0 1px rgba(0,0,0,${shadowAlpha})`
              : 'none',
          boxDecorationBreak: 'clone',
          WebkitBoxDecorationBreak: 'clone',
        }}
      >
        {activeCueText}
      </span>
    </div>
  )
}
