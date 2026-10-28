import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import SubtitleMenuMainPanel from './SubtitleMenuMainPanel'
import SubtitleMenuSettingsPanel from './SubtitleMenuSettingsPanel'
import SubtitleMenuSettingOptionsPanel from './SubtitleMenuSettingOptionsPanel'
import SubtitleMenuShortcutsPanel from './SubtitleMenuShortcutsPanel'
import PlaybackSpeedPanel from './PlaybackSpeedPanel'
import AudioSubtitlesPanel from './AudioSubtitlesPanel'
import { getPanelNaturalHeight } from './subtitleConfig'

export default function SubtitleMenuContainer({
  open,
  onClose,
  anchorRef,
  stageRef,
  settings,
  onUpdateSetting,
  onResetSettings,
  controlsVisible,
  isMobile,
  isLandscapeTouch,
  reducedMotion = false,
  extrasInBar = true,
  roomSpeed = 1,
  roomSpeedLabel = '1.0×',
  onSelectSpeed,
  tracksState,
  onSelectAudioTrack,
  onSelectSubtitleTrack,
  isMatched = true,
}) {
  const [currentView, setCurrentView] = useState('main')
  const [direction, setDirection] = useState('forward')
  const [transitioning, setTransitioning] = useState(false)
  const [prevView, setPrevView] = useState(null)
  const menuRef = useRef(null)
  const [stageDimensions, setStageDimensions] = useState({ width: 0, height: 0 })

  // Reopening always starts at Level 1 (main)
  useEffect(() => {
    if (open) {
      setCurrentView('main')
      setDirection('forward')
      setPrevView(null)
      setTransitioning(false)
    }
  }, [open])

  // Track stage / window dimensions to dynamically compute max-height caps
  const updateDimensions = useCallback(() => {
    const stage = stageRef?.current
    if (stage) {
      setStageDimensions({
        width: stage.clientWidth,
        height: stage.clientHeight,
      })
    } else {
      setStageDimensions({
        width: typeof window !== 'undefined' ? window.innerWidth : 800,
        height: typeof window !== 'undefined' ? window.innerHeight : 600,
      })
    }
  }, [stageRef])

  useLayoutEffect(() => {
    if (!open) return undefined
    updateDimensions()

    const handleResize = () => updateDimensions()
    window.addEventListener('resize', handleResize)
    window.addEventListener('orientationchange', handleResize)
    document.addEventListener('fullscreenchange', handleResize)

    const stage = stageRef?.current
    let observer = null
    if (stage && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updateDimensions)
      observer.observe(stage)
    }

    return () => {
      window.removeEventListener('resize', handleResize)
      window.removeEventListener('orientationchange', handleResize)
      document.removeEventListener('fullscreenchange', handleResize)
      observer?.disconnect()
    }
  }, [open, updateDimensions, stageRef])

  // Close on outside pointer click or Escape key (desktop, tablet, and mobile tap-outside)
  useEffect(() => {
    if (!open) return undefined

    const handlePointerDown = (event) => {
      const menu = menuRef.current
      const anchor = anchorRef?.current
      if (menu?.contains(event.target) || anchor?.contains(event.target)) return
      onClose()
    }

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [open, onClose, anchorRef])

  // Transition handler when changing views
  const navigateTo = useCallback(
    (nextView, navDirection = 'forward') => {
      if (nextView === currentView) return
      if (reducedMotion) {
        setDirection(navDirection)
        setCurrentView(nextView)
        setPrevView(null)
        setTransitioning(false)
        return
      }

      setPrevView(currentView)
      setDirection(navDirection)
      setCurrentView(nextView)
      setTransitioning(true)

      const timer = setTimeout(() => {
        setTransitioning(false)
        setPrevView(null)
      }, 240)
      return () => clearTimeout(timer)
    },
    [currentView, reducedMotion],
  )

  const handleBack = useCallback(() => {
    if (currentView.startsWith('setting:')) {
      navigateTo('subtitles', 'back')
    } else if (
      currentView === 'subtitles' ||
      currentView === 'shortcuts' ||
      currentView === 'speed' ||
      currentView === 'audiosubs'
    ) {
      navigateTo('main', 'back')
    } else {
      onClose()
    }
  }, [currentView, navigateTo, onClose])

  if (!open) return null

  const stageH = stageDimensions.height || (typeof window !== 'undefined' ? window.innerHeight : 600)
  const stageW = stageDimensions.width || (typeof window !== 'undefined' ? window.innerWidth : 800)

  // Compute natural content height of the view
  const naturalHeight = getPanelNaturalHeight(currentView, extrasInBar)

  // Compute bottom anchor offset based on device view & controls visibility
  let bottomPosition = 16
  if (isLandscapeTouch) {
    bottomPosition = controlsVisible ? 56 : 14
  } else if (isMobile) {
    bottomPosition = controlsVisible ? 52 : 12
  } else {
    bottomPosition = controlsVisible ? 68 : 16
  }

  // Max-height cap: fits inside player stage above the button with at least 8px margin from top
  const availableSpaceAbove = Math.max(88, stageH - bottomPosition - 8)
  const maxHeightCap = Math.min(420, availableSpaceAbove)

  const computedHeight = Math.min(naturalHeight, maxHeightCap)

  // Compute width depending on view level
  let targetWidth = 240
  if (currentView === 'subtitles') {
    targetWidth = 280
  } else if (currentView === 'shortcuts') {
    targetWidth = 310
  } else if (currentView.startsWith('setting:')) {
    targetWidth = 260
  } else if (currentView === 'speed') {
    targetWidth = 220
  } else if (currentView === 'audiosubs') {
    targetWidth = 280
  }

  const computedWidth = Math.min(targetWidth, stageW > 16 ? stageW - 16 : targetWidth)

  // Align right edge to the anchor button or stage right margin (8px), bounded inside player
  let rightOffset = 8
  if (anchorRef?.current && stageRef?.current) {
    try {
      const anchorRect = anchorRef.current.getBoundingClientRect()
      const stageRect = stageRef.current.getBoundingClientRect()
      const distFromRight = stageRect.right - anchorRect.right
      if (Number.isFinite(distFromRight) && distFromRight >= 0) {
        rightOffset = Math.max(8, Math.min(distFromRight, stageW - computedWidth - 8))
      }
    } catch {
      rightOffset = 8
    }
  }

  // Render a specific view panel
  const renderPanel = (viewKey) => {
    if (viewKey === 'main') {
      return (
        <SubtitleMenuMainPanel
          onSelectView={(v) => navigateTo(v, 'forward')}
          extrasInBar={extrasInBar}
          roomSpeedLabel={roomSpeedLabel}
          isMatched={isMatched}
        />
      )
    }
    if (viewKey === 'speed') {
      return (
        <PlaybackSpeedPanel
          currentSpeed={roomSpeed}
          onSelectSpeed={onSelectSpeed}
          onBack={handleBack}
        />
      )
    }
    if (viewKey === 'audiosubs') {
      return (
        <AudioSubtitlesPanel
          tracksState={tracksState}
          onSelectAudioTrack={onSelectAudioTrack}
          onSelectSubtitleTrack={onSelectSubtitleTrack}
          onBack={handleBack}
          isWide={false}
        />
      )
    }
    if (viewKey === 'subtitles') {
      return (
        <SubtitleMenuSettingsPanel
          settings={settings}
          onBack={handleBack}
          onSelectSetting={(key) => navigateTo(`setting:${key}`, 'forward')}
          onResetDefaults={onResetSettings}
        />
      )
    }
    if (viewKey === 'shortcuts') {
      return <SubtitleMenuShortcutsPanel onBack={handleBack} />
    }
    if (viewKey.startsWith('setting:')) {
      const settingKey = viewKey.replace('setting:', '')
      return (
        <SubtitleMenuSettingOptionsPanel
          settingKey={settingKey}
          currentValue={settings[settingKey]}
          onBack={handleBack}
          onSelectOption={(key, val) => {
            onUpdateSetting(key, val)
          }}
        />
      )
    }
    return null
  }

  // Compact floating popup box anchored to the three-dot button on desktop, tablet, and mobile
  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Player options"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      className="absolute z-50 flex flex-col overflow-hidden rounded-[8px] border border-white/10 bg-[#1c1c1cf0] font-lato text-white shadow-2xl backdrop-blur-md animate-fadeIn select-none"
      style={{
        right: `${rightOffset}px`,
        bottom: `${bottomPosition}px`,
        width: `${computedWidth}px`,
        maxWidth: 'calc(100% - 16px)',
        height: `${computedHeight}px`,
        transition: reducedMotion
          ? 'none'
          : 'width 240ms cubic-bezier(0.4, 0, 0.2, 1), height 240ms cubic-bezier(0.4, 0, 0.2, 1), bottom 200ms ease-in-out, right 200ms ease-in-out',
      }}
    >
      <div className="relative flex-1 min-h-0 w-full overflow-hidden">
        {transitioning && prevView && (
          <div
            className="absolute inset-0 w-full h-full pointer-events-none"
            style={{
              transform: direction === 'forward' ? 'translateX(-100%)' : 'translateX(100%)',
              opacity: 0,
              transition: reducedMotion
                ? 'none'
                : 'transform 240ms cubic-bezier(0.4, 0, 0.2, 1), opacity 240ms cubic-bezier(0.4, 0, 0.2, 1)',
            }}
          >
            {renderPanel(prevView)}
          </div>
        )}
        <div
          className={`${transitioning ? 'absolute inset-0 w-full h-full' : 'relative w-full h-full'}`}
          style={{
            transform: 'none',
            opacity: 1,
            transition: reducedMotion
              ? 'none'
              : 'transform 240ms cubic-bezier(0.4, 0, 0.2, 1), opacity 240ms cubic-bezier(0.4, 0, 0.2, 1)',
          }}
        >
          {renderPanel(currentView)}
        </div>
      </div>
    </div>
  )
}
