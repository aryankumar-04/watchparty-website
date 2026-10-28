// Subtitle configuration, defaults, and style compute helpers.
// Used by SubtitleOverlay and the YouTube-style subtitle settings menu.

export const STORAGE_KEY_SUBTITLE_SETTINGS = 'hyperbeam_subtitle_settings'

export const FONT_FAMILIES = [
  { id: 'monospaced-serif', label: 'Monospaced Serif', value: '"Courier New", monospace' },
  { id: 'proportional-serif', label: 'Proportional Serif', value: '"Times New Roman", serif' },
  { id: 'monospaced-sans', label: 'Monospaced Sans-Serif', value: '"Lucida Console", monospace' },
  { id: 'proportional-sans', label: 'Proportional Sans-Serif', value: 'Arial, Roboto, sans-serif' },
  { id: 'casual', label: 'Casual', value: '"Comic Sans MS", "Chalkboard SE", cursive' },
  { id: 'cursive', label: 'Cursive', value: '"Brush Script MT", cursive' },
  { id: 'small-caps', label: 'Small Capitals', value: 'Arial, sans-serif', isSmallCaps: true },
]

export const COLORS = [
  { id: 'white', label: 'White', value: '#FFFFFF' },
  { id: 'yellow', label: 'Yellow', value: '#FFFF00' },
  { id: 'green', label: 'Green', value: '#00FF00' },
  { id: 'cyan', label: 'Cyan', value: '#00FFFF' },
  { id: 'blue', label: 'Blue', value: '#0000FF' },
  { id: 'magenta', label: 'Magenta', value: '#FF00FF' },
  { id: 'red', label: 'Red', value: '#FF0000' },
  { id: 'black', label: 'Black', value: '#000000' },
]

export const FONT_SIZES = [
  { id: '50', label: '50%', value: '50%' },
  { id: '75', label: '75%', value: '75%' },
  { id: '100', label: '100%', value: '100%' },
  { id: '150', label: '150%', value: '150%' },
  { id: '200', label: '200%', value: '200%' },
  { id: '300', label: '300%', value: '300%' },
  { id: '400', label: '400%', value: '400%' },
]

export const ALIGNMENTS = [
  { id: 'left', label: 'Left', value: 'Left' },
  { id: 'center', label: 'Center', value: 'Center' },
  { id: 'right', label: 'Right', value: 'Right' },
]

export const OPACITIES = [
  { id: '0', label: '0%', value: '0%' },
  { id: '25', label: '25%', value: '25%' },
  { id: '50', label: '50%', value: '50%' },
  { id: '75', label: '75%', value: '75%' },
  { id: '100', label: '100%', value: '100%' },
]

export const FONT_OPACITIES = [
  { id: '25', label: '25%', value: '25%' },
  { id: '50', label: '50%', value: '50%' },
  { id: '75', label: '75%', value: '75%' },
  { id: '100', label: '100%', value: '100%' },
]

export const DEFAULT_SUBTITLE_SETTINGS = {
  fontFamily: 'Proportional Sans-Serif',
  fontColor: 'White',
  fontSize: '100%',
  alignment: 'Center',
  backgroundColor: 'Black',
  backgroundOpacity: '75%',
  fontOpacity: '100%',
}

export const SETTING_DEFINITIONS = [
  {
    key: 'fontFamily',
    title: 'Font family',
    options: FONT_FAMILIES.map((item) => ({ label: item.label, value: item.label })),
  },
  {
    key: 'fontColor',
    title: 'Font color',
    options: COLORS.map((item) => ({ label: item.label, value: item.label })),
  },
  {
    key: 'fontSize',
    title: 'Font size',
    options: FONT_SIZES.map((item) => ({ label: item.label, value: item.label })),
  },
  {
    key: 'alignment',
    title: 'Alignment',
    options: ALIGNMENTS.map((item) => ({ label: item.label, value: item.label })),
  },
  {
    key: 'backgroundColor',
    title: 'Background color',
    options: COLORS.map((item) => ({ label: item.label, value: item.label })),
  },
  {
    key: 'backgroundOpacity',
    title: 'Background opacity',
    options: OPACITIES.map((item) => ({ label: item.label, value: item.label })),
  },
  {
    key: 'fontOpacity',
    title: 'Font opacity',
    options: FONT_OPACITIES.map((item) => ({ label: item.label, value: item.label })),
  },
]

export function loadSubtitleSettings() {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...DEFAULT_SUBTITLE_SETTINGS }
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_SUBTITLE_SETTINGS)
    if (!raw) return { ...DEFAULT_SUBTITLE_SETTINGS }
    const parsed = JSON.parse(raw)
    return {
      fontFamily: parsed.fontFamily ?? DEFAULT_SUBTITLE_SETTINGS.fontFamily,
      fontColor: parsed.fontColor ?? DEFAULT_SUBTITLE_SETTINGS.fontColor,
      fontSize: parsed.fontSize ?? DEFAULT_SUBTITLE_SETTINGS.fontSize,
      alignment: parsed.alignment ?? DEFAULT_SUBTITLE_SETTINGS.alignment,
      backgroundColor: parsed.backgroundColor ?? DEFAULT_SUBTITLE_SETTINGS.backgroundColor,
      backgroundOpacity: parsed.backgroundOpacity ?? DEFAULT_SUBTITLE_SETTINGS.backgroundOpacity,
      fontOpacity: parsed.fontOpacity ?? DEFAULT_SUBTITLE_SETTINGS.fontOpacity,
    }
  } catch {
    return { ...DEFAULT_SUBTITLE_SETTINGS }
  }
}

export function saveSubtitleSettings(settings) {
  if (typeof window === 'undefined' || !window.localStorage) return
  try {
    window.localStorage.setItem(STORAGE_KEY_SUBTITLE_SETTINGS, JSON.stringify(settings))
  } catch {
    // Ignore storage quota or disabled localStorage exceptions
  }
}

function hexToRgb(hex) {
  const clean = hex.replace('#', '')
  const num = parseInt(clean, 16)
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  }
}

function toRgba(hex, percentStr) {
  const percent = parseFloat(percentStr)
  const alpha = Number.isFinite(percent) ? Math.max(0, Math.min(1, percent / 100)) : 1
  const { r, g, b } = hexToRgb(hex)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

export function computeSubtitleStyles(settings, viewType = 'desktop') {
  // Base font size per view: mobile 10px, tablet 18px, desktop 24px
  const baseFontSizePx = viewType === 'mobile' ? 10 : viewType === 'tablet' ? 18 : 24
  const sizeMultiplier = parseFloat(settings.fontSize) / 100
  const finalFontSizePx = Math.round(baseFontSizePx * (Number.isFinite(sizeMultiplier) ? sizeMultiplier : 1))

  const fontItem =
    FONT_FAMILIES.find((f) => f.label === settings.fontFamily || f.value === settings.fontFamily) || FONT_FAMILIES[3]
  const fontColorItem =
    COLORS.find((c) => c.label === settings.fontColor || c.value === settings.fontColor) || COLORS[0]
  const bgColorItem =
    COLORS.find((c) => c.label === settings.backgroundColor || c.value === settings.backgroundColor) || COLORS[7]

  const fontRgba = toRgba(fontColorItem.value, settings.fontOpacity)
  const bgRgba = toRgba(bgColorItem.value, settings.backgroundOpacity)

  return {
    fontFamily: fontItem.value,
    fontVariant: fontItem.isSmallCaps ? 'small-caps' : 'normal',
    fontSize: `${finalFontSizePx}px`,
    color: fontRgba,
    backgroundColor: bgRgba,
    textAlign: (settings.alignment || 'center').toLowerCase(),
  }
}

export function getPanelNaturalHeight(viewKey, extrasInBar = true) {
  if (viewKey === 'main') {
    const itemsCount = extrasInBar ? 2 : 4
    return itemsCount * 44 + 8 // 2 items: 96px, 4 items: 184px
  }
  if (viewKey === 'subtitles') {
    // Header (44px) + 7 settings (7 * 44 = 308px) + divider (9px) + Reset (44px) + padding (8px) = 413px
    return 413
  }
  if (viewKey === 'speed') {
    // Header (44px) + 7 speed options (7 * 44 = 308px) + padding (8px) = 360px
    return 360
  }
  if (viewKey === 'audiosubs') {
    // Header (44px) + Audio label/items (~120px) + divider (9px) + Subtitle label/items (~160px) = 333px
    return 340
  }
  if (viewKey === 'shortcuts') {
    // Header (44px) + 5 shortcuts (5 * 44 = 220px) + padding (24px) = 288px
    return 288
  }
  if (viewKey.startsWith('setting:')) {
    const key = viewKey.replace('setting:', '')
    const def = SETTING_DEFINITIONS.find((d) => d.key === key)
    const optionsCount = def ? def.options.length : 5
    // Header (44px) + options (optionsCount * 44px) + padding (8px)
    return 44 + optionsCount * 44 + 8
  }
  return 220
}

