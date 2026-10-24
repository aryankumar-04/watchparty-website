export const PLAYBACK_SPEED_STEPS = Object.freeze([0.5, 0.75, 1, 1.25, 1.5, 2, 3])

export function formatPlaybackTime(totalSeconds) {
  const seconds = Math.max(0, Math.floor(Number(totalSeconds) || 0))
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const rest = seconds % 60
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`
  return `${minutes}:${String(rest).padStart(2, '0')}`
}

export function formatSpeedLabel(speed) {
  const value = Number(speed)
  if (!Number.isFinite(value)) return '1x'
  return `${Number.isInteger(value) ? value : Number(value.toFixed(2))}x`
}

export function nearestSpeedIndex(speed) {
  const value = Number(speed)
  if (!Number.isFinite(value)) return PLAYBACK_SPEED_STEPS.indexOf(1)
  let best = 0
  for (let index = 1; index < PLAYBACK_SPEED_STEPS.length; index += 1) {
    if (Math.abs(PLAYBACK_SPEED_STEPS[index] - value) < Math.abs(PLAYBACK_SPEED_STEPS[best] - value)) best = index
  }
  return best
}
