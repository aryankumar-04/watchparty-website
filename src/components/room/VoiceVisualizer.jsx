import React, { memo, useEffect, useRef } from 'react'
import { createAudioAnalyser } from 'livekit-client'

/**
 * Google Meet-style real-time voice visualizer.
 * Consists of three vertical rounded bars aligned to a single horizontal center line.
 * - Silent/resting: 3 small round dots on the center line.
 * - Speaking: Bars expand vertically equally up & down from the center line, driven by
 *   actual voice frequency levels via Web Audio Analyser (with fallback to participant.audioLevel).
 * - Fast attack & slower release smoothing for organic, jitter-free motion.
 * - Respects prefers-reduced-motion and cleans up all audio contexts and RAF loops.
 */
export const VoiceVisualizer = memo(function VoiceVisualizer({
  audioTrack = null,
  participant = null,
  isSpeaking = false,
  isMicOn = true,
  className = '',
  onVoiceLevel = null,
}) {
  const bar0Ref = useRef(null)
  const bar1Ref = useRef(null)
  const bar2Ref = useRef(null)

  const currentLevelsRef = useRef([0, 0, 0])
  const currentRippleLevelRef = useRef(0)
  const pulsePhasesRef = useRef([0, 0.5])
  const previousFrameTimestampRef = useRef(null)
  const rafIdRef = useRef(null)
  const analyserRef = useRef(null)
  const isSpeakingRef = useRef(isSpeaking)
  isSpeakingRef.current = isSpeaking
  const onVoiceLevelRef = useRef(onVoiceLevel)
  onVoiceLevelRef.current = onVoiceLevel
  const participantRef = useRef(participant)
  participantRef.current = participant

  // Setup Web Audio Analyser when audioTrack and mic are available
  useEffect(() => {
    if (!isMicOn || !audioTrack || !audioTrack.mediaStreamTrack) {
      if (analyserRef.current) {
        try {
          analyserRef.current.cleanup()
        } catch {}
        analyserRef.current = null
      }
      return undefined
    }

    let analyserInstance = null
    try {
      analyserInstance = createAudioAnalyser(audioTrack, {
        fftSize: 64,
        smoothingTimeConstant: 0.2,
      })
      analyserRef.current = analyserInstance
    } catch {
      analyserRef.current = null
    }

    return () => {
      if (analyserInstance) {
        try {
          analyserInstance.cleanup()
        } catch {}
      }
      if (analyserRef.current === analyserInstance) {
        analyserRef.current = null
      }
    }
  }, [audioTrack, isMicOn])

  // Animation frame loop with fast attack and slower release smoothing
  useEffect(() => {
    if (!isMicOn) {
      if (rafIdRef.current) {
        cancelAnimationFrame(rafIdRef.current)
        rafIdRef.current = null
      }
      currentLevelsRef.current = [0, 0, 0]
      currentRippleLevelRef.current = 0
      previousFrameTimestampRef.current = null
      onVoiceLevelRef.current?.(0, pulsePhasesRef.current)
      return undefined
    }

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    const freqData = new Uint8Array(32)

    const minHeight = 3 // 3px dot when silent
    const maxHeight = 13 // 13px vertical bar at peak volume

    const updateFrame = (timestamp) => {
      // 1. Determine target volume/frequency levels for 3 bars (range 0..1)
      let target0 = 0
      let target1 = 0
      let target2 = 0

      const analyserObj = analyserRef.current
      if (analyserObj?.analyser) {
        try {
          analyserObj.analyser.getByteFrequencyData(freqData)

          // Band 0 (Left): Low voice frequencies (bins 1-4)
          let sum0 = 0
          for (let i = 1; i <= 4; i++) sum0 += freqData[i] || 0
          target0 = Math.min(1, (sum0 / (4 * 255)) * 2.4)

          // Band 1 (Center): Mid voice frequencies (bins 5-11, voice core)
          let sum1 = 0
          for (let i = 5; i <= 11; i++) sum1 += freqData[i] || 0
          target1 = Math.min(1, (sum1 / (7 * 255)) * 2.8)

          // Band 2 (Right): Higher voice frequencies (bins 12-20)
          let sum2 = 0
          for (let i = 12; i <= 20; i++) sum2 += freqData[i] || 0
          target2 = Math.min(1, (sum2 / (9 * 255)) * 2.2)
        } catch {
          // If reading analyser fails, fallback below
        }
      }

      // Fallback: If frequency analyser has no energy or is unavailable, use participant.audioLevel
      const isAnalysing = target0 > 0.02 || target1 > 0.02 || target2 > 0.02
      if (!isAnalysing) {
        const audioLevel = participantRef.current?.audioLevel || 0
        if (audioLevel > 0.01) {
          const scaledLevel = Math.min(1, audioLevel * 2.5)
          target0 = scaledLevel * 0.75
          target1 = scaledLevel * 1.0
          target2 = scaledLevel * 0.65
        } else if (isSpeakingRef.current) {
          // Active speaking detected but audioLevel packet not yet received
          target0 = 0.25
          target1 = 0.45
          target2 = 0.25
        }
      }

      // 2. Asymmetric smoothing (fast attack, slower release)
      const current = currentLevelsRef.current
      const attackFactor = 0.42
      const releaseFactor = 0.12
      if (reducedMotion) {
        // For reduced motion: gentle static heights without rapid frame fluctuations
        current[0] = target0 > 0.1 ? 0.35 : 0
        current[1] = target1 > 0.1 ? 0.65 : 0
        current[2] = target2 > 0.1 ? 0.35 : 0
      } else {
        // Bar 0
        if (target0 > current[0]) {
          current[0] += (target0 - current[0]) * attackFactor
        } else {
          current[0] += (target0 - current[0]) * releaseFactor
        }
        if (current[0] < 0.005) current[0] = 0

        // Bar 1
        if (target1 > current[1]) {
          current[1] += (target1 - current[1]) * attackFactor
        } else {
          current[1] += (target1 - current[1]) * releaseFactor
        }
        if (current[1] < 0.005) current[1] = 0

        // Bar 2
        if (target2 > current[2]) {
          current[2] += (target2 - current[2]) * attackFactor
        } else {
          current[2] += (target2 - current[2]) * releaseFactor
        }
        if (current[2] < 0.005) current[2] = 0
      }

      // 3. Apply heights symmetrically from center line directly to DOM (zero React re-renders)
      const h0 = minHeight + current[0] * (maxHeight - minHeight)
      const h1 = minHeight + current[1] * (maxHeight - minHeight)
      const h2 = minHeight + current[2] * (maxHeight - minHeight)

      if (bar0Ref.current) bar0Ref.current.style.height = `${h0.toFixed(1)}px`
      if (bar1Ref.current) bar1Ref.current.style.height = `${h1.toFixed(1)}px`
      if (bar2Ref.current) bar2Ref.current.style.height = `${h2.toFixed(1)}px`

      // Ripple strength uses the same smoothed audio bands as the bars, released
      // when LiveKit stops reporting speech so background noise cannot hold it on.
      const targetRippleLevel = isSpeakingRef.current
        ? (current[0] + current[1] + current[2]) / 3
        : 0
      const previousRippleLevel = currentRippleLevelRef.current
      const rippleFactor = targetRippleLevel > previousRippleLevel ? attackFactor : releaseFactor
      const rippleLevel = previousRippleLevel + (targetRippleLevel - previousRippleLevel) * rippleFactor
      currentRippleLevelRef.current = rippleLevel < 0.005 ? 0 : rippleLevel
      if (previousRippleLevel <= 0.005 && currentRippleLevelRef.current > 0.005) {
        pulsePhasesRef.current = [0, 0.5]
      }

      const previousTimestamp = previousFrameTimestampRef.current
      const elapsed = previousTimestamp === null ? 0 : Math.min(timestamp - previousTimestamp, 50)
      previousFrameTimestampRef.current = timestamp
      if (currentRippleLevelRef.current > 0.005) {
        const pulsePeriod = 1400 - currentRippleLevelRef.current * 500
        const phaseAdvance = elapsed / pulsePeriod
        pulsePhasesRef.current = pulsePhasesRef.current.map((phase) => (phase + phaseAdvance) % 1)
      }
      onVoiceLevelRef.current?.(currentRippleLevelRef.current, pulsePhasesRef.current)

      rafIdRef.current = requestAnimationFrame(updateFrame)
    }

    rafIdRef.current = requestAnimationFrame(updateFrame)

    return () => {
      if (rafIdRef.current) {
        cancelAnimationFrame(rafIdRef.current)
        rafIdRef.current = null
      }
    }
  }, [isMicOn])

  if (!isMicOn) return null

  return (
    <div
      className={`room-voice-level-indicator flex h-5 items-center justify-center gap-[3px] px-2 rounded-full bg-black/60 backdrop-blur-xs shadow-sm select-none pointer-events-none ${className}`.trim()}
      title={isSpeaking ? 'Speaking' : 'Microphone on'}
      aria-label={isSpeaking ? 'Speaking' : 'Microphone on'}
    >
      {/* All bars are centered along the container's fixed horizontal center line */}
      <span
        ref={bar0Ref}
        className="w-[3px] rounded-full bg-[var(--hb-purple)] flex-shrink-0"
        style={{ height: '3px' }}
      />
      <span
        ref={bar1Ref}
        className="w-[3px] rounded-full bg-[var(--hb-purple)] flex-shrink-0"
        style={{ height: '3px' }}
      />
      <span
        ref={bar2Ref}
        className="w-[3px] rounded-full bg-[var(--hb-purple)] flex-shrink-0"
        style={{ height: '3px' }}
      />
    </div>
  )
})

export default VoiceVisualizer
