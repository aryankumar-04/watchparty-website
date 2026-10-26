import React, { useEffect, useState } from 'react'
import {
  DEFAULT_AVATAR_URL,
  LEGACY_DEFAULT_AVATAR_URL,
  isGoogleAvatarUrl,
  resolveAvatarSource,
} from '../services/avatar'

export const NEUTRAL_TILE_GRADIENT =
  'radial-gradient(ellipse at 50% 45%, #252830 0%, #15161a 55%, #0f1013 100%)'

// In-memory cache for avatar URL -> computed CSS gradient
const gradientCache = new Map()
const pendingPromises = new Map()

/**
 * Converts RGB color values (0-255) to HSL ({ h: 0-360, s: 0-1, l: 0-1 })
 */
function rgbToHsl(r, g, b) {
  r /= 255
  g /= 255
  b /= 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  let h = 0
  let s = 0
  const l = (max + min) / 2

  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0)
        break
      case g:
        h = (b - r) / d + 2
        break
      case b:
        h = (r - g) / d + 4
        break
    }
    h /= 6
  }

  return { h: h * 360, s, l }
}

/**
 * Extracts dominant color and builds a soft Google Meet-style radial gradient
 */
function computeGradientFromImage(img) {
  const canvas = document.createElement('canvas')
  const size = 32
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return NEUTRAL_TILE_GRADIENT

  ctx.drawImage(img, 0, 0, size, size)
  const imgData = ctx.getImageData(0, 0, size, size).data

  // 16 hue bins (22.5 deg each) for quantization
  const NUM_BINS = 16
  const bins = Array.from({ length: NUM_BINS }, () => ({
    weight: 0,
    sumSin: 0,
    sumCos: 0,
    sumSat: 0,
    sumLight: 0,
    count: 0,
  }))

  let chromaticPixelCount = 0

  for (let i = 0; i < imgData.length; i += 4) {
    const a = imgData[i + 3]
    if (a < 128) continue // Ignore highly transparent pixels

    const r = imgData[i]
    const g = imgData[i + 1]
    const b = imgData[i + 2]

    const { h, s, l } = rgbToHsl(r, g, b)

    // Ignore near-black (shadows) and near-white (blown-out highlights)
    if (l < 0.10 || l > 0.90) continue

    // Ignore near-achromatic pixels from voting on hue
    if (s < 0.12) continue

    chromaticPixelCount++

    const binIdx = Math.floor(h / (360 / NUM_BINS)) % NUM_BINS
    // Favor saturated, mid-tone colors
    const weight = s * (1 - Math.abs(l - 0.5) * 1.3)
    if (weight <= 0) continue

    const bin = bins[binIdx]
    const rad = (h * Math.PI) / 180
    bin.weight += weight
    bin.sumSin += Math.sin(rad) * weight
    bin.sumCos += Math.cos(rad) * weight
    bin.sumSat += s * weight
    bin.sumLight += l * weight
    bin.count++
  }

  // If the image is monochromatic / grayscale (e.g. black and white photo like Google Meet Image 2)
  if (chromaticPixelCount < 16) {
    // Elegant deep slate / navy blue default for monochrome photos
    const h = 215
    const innerSat = 0.32
    const innerLight = 0.19
    const outerSat = 0.20
    const outerLight = 0.09
    const midSat = (innerSat + outerSat) / 2
    const midLight = (innerLight + outerLight) / 2

    return `radial-gradient(ellipse at 50% 45%, hsl(${h}, ${Math.round(innerSat * 100)}%, ${Math.round(innerLight * 100)}%) 0%, hsl(${h}, ${Math.round(midSat * 100)}%, ${Math.round(midLight * 100)}%) 55%, hsl(${h}, ${Math.round(outerSat * 100)}%, ${Math.round(outerLight * 100)}%) 100%)`
  }

  // Find the winning bin with the highest weight
  let bestBin = null
  for (const bin of bins) {
    if (!bestBin || bin.weight > bestBin.weight) {
      bestBin = bin
    }
  }

  if (!bestBin || bestBin.weight === 0) {
    return NEUTRAL_TILE_GRADIENT
  }

  // Circular mean for hue
  let dominantH = (Math.atan2(bestBin.sumSin, bestBin.sumCos) * 180) / Math.PI
  if (dominantH < 0) dominantH += 360

  const dominantS = bestBin.sumSat / bestBin.weight
  const dominantL = bestBin.sumLight / bestBin.weight

  // Tune lightness and saturation for a soft, dark-theme Google Meet aesthetic:
  // Saturation clamped: never harsh/neon (max 52%), never washed out (min 26%)
  const innerSat = Math.min(Math.max(dominantS, 0.26), 0.52)
  // Lightness clamped: bright enough to show rich tint behind avatar, dark enough for high contrast with text
  const innerLight = Math.min(Math.max(dominantL * 0.65, 0.17), 0.23)

  // Outer edge: darker and slightly desaturated for a soft vignette towards the edges
  const outerSat = Math.max(innerSat - 0.12, 0.14)
  const outerLight = Math.min(Math.max(innerLight * 0.45, 0.07), 0.10)

  const midSat = (innerSat + outerSat) / 2
  const midLight = (innerLight + outerLight) / 2

  const innerColor = `hsl(${Math.round(dominantH)}, ${Math.round(innerSat * 100)}%, ${Math.round(innerLight * 100)}%)`
  const midColor = `hsl(${Math.round(dominantH)}, ${Math.round(midSat * 100)}%, ${Math.round(midLight * 100)}%)`
  const outerColor = `hsl(${Math.round(dominantH)}, ${Math.round(outerSat * 100)}%, ${Math.round(outerLight * 100)}%)`

  return `radial-gradient(ellipse at 50% 45%, ${innerColor} 0%, ${midColor} 55%, ${outerColor} 100%)`
}

/**
 * Extracts gradient for an avatar URL with caching and CORS fallback
 */
export function getAvatarGradient(avatarSource) {
  const url = resolveAvatarSource(avatarSource)
  if (
    !url ||
    url === DEFAULT_AVATAR_URL ||
    url === LEGACY_DEFAULT_AVATAR_URL ||
    url.endsWith('.svg')
  ) {
    return Promise.resolve(NEUTRAL_TILE_GRADIENT)
  }

  if (gradientCache.has(url)) {
    return Promise.resolve(gradientCache.get(url))
  }

  if (pendingPromises.has(url)) {
    return pendingPromises.get(url)
  }

  const promise = new Promise((resolve) => {
    let resolved = false
    const finish = (result) => {
      if (resolved) return
      resolved = true
      gradientCache.set(url, result)
      pendingPromises.delete(url)
      resolve(result)
    }

    // Safety timeout in case image loading hangs
    const timer = setTimeout(() => {
      finish(NEUTRAL_TILE_GRADIENT)
    }, 2500)

    const img = new Image()
    img.crossOrigin = 'anonymous'
    if (isGoogleAvatarUrl(url)) {
      img.referrerPolicy = 'no-referrer'
    }

    img.onload = () => {
      clearTimeout(timer)
      try {
        const gradient = computeGradientFromImage(img)
        finish(gradient || NEUTRAL_TILE_GRADIENT)
      } catch {
        // Fallback on canvas read error / CORS taint
        finish(NEUTRAL_TILE_GRADIENT)
      }
    }

    img.onerror = () => {
      clearTimeout(timer)
      finish(NEUTRAL_TILE_GRADIENT)
    }

    img.src = url
  })

  pendingPromises.set(url, promise)
  return promise
}

/**
 * Returns the cached gradient synchronously if available
 */
export function getCachedAvatarGradient(avatarSource) {
  const url = resolveAvatarSource(avatarSource)
  if (
    !url ||
    url === DEFAULT_AVATAR_URL ||
    url === LEGACY_DEFAULT_AVATAR_URL ||
    url.endsWith('.svg')
  ) {
    return NEUTRAL_TILE_GRADIENT
  }
  return gradientCache.get(url) || null
}

/**
 * React hook to get a soft, Google Meet-style avatar gradient
 */
export function useAvatarGradient(avatarSource) {
  const resolvedUrl = resolveAvatarSource(avatarSource)
  const [gradient, setGradient] = React.useState(() => getCachedAvatarGradient(resolvedUrl))

  React.useEffect(() => {
    const cached = getCachedAvatarGradient(resolvedUrl)
    if (cached) {
      setGradient(cached)
      return
    }

    let isMounted = true
    getAvatarGradient(resolvedUrl).then((computed) => {
      if (isMounted) {
        setGradient(computed)
      }
    })

    return () => {
      isMounted = false
    }
  }, [resolvedUrl])

  return gradient
}
