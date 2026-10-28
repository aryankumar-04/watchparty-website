import React, { memo } from 'react'
import { useLiveKitCall } from '../../context/LiveKitCallContext'

/**
 * Custom Outlined Google Meet-style Microphone Icon with animated knockout slash.
 */
export function MeetMicIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="meet-icon-svg"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {/* Microphone Capsule */}
      <rect
        x="9"
        y="3"
        width="6"
        height="11"
        rx="3"
        stroke="currentColor"
        strokeWidth="2"
      />
      {/* Microphone Cradle */}
      <path
        d="M5 10a7 7 0 0 0 14 0"
        stroke="currentColor"
        strokeWidth="2"
      />
      {/* Microphone Stem */}
      <line
        x1="12"
        y1="17"
        x2="12"
        y2="21"
        stroke="currentColor"
        strokeWidth="2"
      />
      {/* Knockout Line: cuts through capsule and cradle using button background color */}
      <line
        x1="3"
        y1="3"
        x2="21"
        y2="21"
        className="meet-knockout-line"
      />
      {/* Diagonal Slash Line: drawn from top-left (3,3) to bottom-right (21,21) */}
      <line
        x1="3"
        y1="3"
        x2="21"
        y2="21"
        className="meet-slash-line"
      />
    </svg>
  )
}

/**
 * Custom Outlined Google Meet-style Camera Icon with animated knockout slash.
 */
export function MeetCameraIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="meet-icon-svg"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {/* Camera Body */}
      <rect
        x="3"
        y="6"
        width="12"
        height="12"
        rx="2.5"
        stroke="currentColor"
        strokeWidth="2"
      />
      {/* Camera Lens */}
      <path
        d="M15 10.5L20.2 6.6C20.7 6.2 21.5 6.6 21.5 7.3V16.7C21.5 17.4 20.7 17.8 20.2 17.4L15 13.5"
        stroke="currentColor"
        strokeWidth="2"
      />
      {/* Knockout Line: cuts through body and lens using button background color */}
      <line
        x1="3"
        y1="3"
        x2="21"
        y2="21"
        className="meet-knockout-line"
      />
      {/* Diagonal Slash Line: drawn from top-left (3,3) to bottom-right (21,21) */}
      <line
        x1="3"
        y1="3"
        x2="21"
        y2="21"
        className="meet-slash-line"
      />
    </svg>
  )
}

/**
 * Reusable Google Meet Material Design 3 Toggle Button.
 * Used for both Microphone and Camera controls.
 */
export const MeetToggleButton = memo(function MeetToggleButton({
  type = 'mic', // 'mic' | 'camera'
  state = 'off', // 'on' | 'off' | 'loading' | 'disabled'
  disabledReason = '',
  onClick,
  onLabel,
  offLabel,
}) {
  const isOn = state === 'on'
  const isLoading = state === 'loading'
  const isDisabled = state === 'disabled'

  const defaultOnLabel = type === 'mic' ? 'Turn off microphone' : 'Turn off camera'
  const defaultOffLabel = type === 'mic' ? 'Turn on microphone' : 'Turn on camera'

  const resolvedOnLabel = onLabel || defaultOnLabel
  const resolvedOffLabel = offLabel || defaultOffLabel

  const ariaLabel = disabledReason || (isOn ? resolvedOnLabel : resolvedOffLabel)
  const titleText = disabledReason || (isOn ? resolvedOnLabel : resolvedOffLabel)

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={isDisabled}
      data-state={isOn ? 'on' : 'off'}
      data-loading={isLoading ? 'true' : 'false'}
      aria-label={ariaLabel}
      aria-pressed={isOn}
      aria-busy={isLoading}
      title={titleText}
      className="meet-toggle-btn"
    >
      {type === 'mic' ? <MeetMicIcon /> : <MeetCameraIcon />}
    </button>
  )
})

/**
 * Standalone Google Meet Material Design 3 Media Dock.
 * Stacks Microphone and Camera buttons vertically inside a pill container.
 */
export default function MeetControlsDock({ className = '', style }) {
  const call = useLiveKitCall()

  const micState = call?.micState || 'off'
  const cameraState = call?.cameraState || 'off'

  return (
    <div
      role="group"
      aria-label="Media controls"
      className={`meet-controls-dock ${className}`}
      style={style}
    >
      {/* Mic Button on Top */}
      <MeetToggleButton
        type="mic"
        state={micState}
        disabledReason={call?.micDisabledReason}
        onClick={call?.toggleMic}
        onLabel="Turn off microphone"
        offLabel="Turn on microphone"
      />

      {/* Camera Button Below */}
      <MeetToggleButton
        type="camera"
        state={cameraState}
        disabledReason={call?.cameraDisabledReason}
        onClick={call?.toggleCamera}
        onLabel="Turn off camera"
        offLabel="Turn on camera"
      />
    </div>
  )
}
