export const REACTION_CLIENT_CONFIG = Object.freeze({
  // Section 5: Receiver-side maximum active floating reaction caps
  MAX_FLOATING_DESKTOP: 40,
  MAX_FLOATING_TABLET: 40,
  MAX_FLOATING_MOBILE_OR_LOW_END: 20,

  // Staggering window for incoming server batches (ms)
  MAX_BATCH_STAGGER_MS: 300,

  // Floating reaction animation parameters (ms)
  ANIMATION_DURATION_MS: 2200,

  // Centralized motion settings for YouTube-style live floating reactions
  MOTION: Object.freeze({
    // Flight duration range (ms)
    DURATION_MIN_MS: 1900,
    DURATION_MAX_MS: 2600,

    // Vertical travel distance range (px)
    TRAVEL_HEIGHT_MIN_PX: 260,
    TRAVEL_HEIGHT_MAX_PX: 380,

    // Sideways sway sine-wave amplitude range (px)
    SWAY_AMPLITUDE_MIN_PX: 10,
    SWAY_AMPLITUDE_MAX_PX: 24,

    // Sine-wave frequency range (cycles across flight duration)
    FREQUENCY_MIN: 1.0,
    FREQUENCY_MAX: 1.6,

    // Lateral drift range (px, negative = left drift, positive = right drift)
    DRIFT_MIN_PX: -28,
    DRIFT_MAX_PX: 16,

    // Gentle back-and-forth rocking rotation range (degrees)
    ROTATION_MIN_DEG: 8,
    ROTATION_MAX_DEG: 18,

    // Base emoji scale range
    SCALE_MIN: 0.95,
    SCALE_MAX: 1.25,

    // Initial pop-in overshoot scale factor relative to base scale
    POP_OVERSHOOT_FACTOR: 1.35,

    // Shrink scale factor at fade-out
    END_SHRINK_FACTOR: 0.8,
  }),

  // Supported reactions (exactly these five)
  REACTIONS: Object.freeze([
    { id: 'heart', emoji: '\u{2764}\u{FE0F}', label: 'Heart' },
    { id: 'happy', emoji: '\u{1F604}', label: 'Happy face' },
    { id: 'party', emoji: '\u{1F389}', label: 'Party popper' },
    { id: 'flushed', emoji: '\u{1F633}', label: 'Flushed face' },
    { id: '100', emoji: '\u{1F4AF}', label: '100 points' },
  ]),
})

export function isLowEndDevice() {
  if (typeof navigator === 'undefined') return false
  // Hardware concurrency: 4 cores or fewer is considered low-end
  if (typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4) {
    return true
  }
  // Device memory: 4 GB or fewer is considered low-end
  if (typeof navigator.deviceMemory === 'number' && navigator.deviceMemory > 0 && navigator.deviceMemory <= 4) {
    return true
  }
  return false
}

export function getDeviceReactionCap({ isMobile = false }) {
  if (isMobile || isLowEndDevice()) {
    return REACTION_CLIENT_CONFIG.MAX_FLOATING_MOBILE_OR_LOW_END
  }
  return REACTION_CLIENT_CONFIG.MAX_FLOATING_DESKTOP
}
