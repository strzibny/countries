// Look of the globe in one place. Colors are sRGB hex.

import { DEFAULT_COLOR } from '@/types/database'

export const GLOBE = {
  radius: 100,
  // versioned by a hash of the file (next.config.ts), so a changed file is never served from cache
  dataUrl: `/data/countries.geojson?v=${process.env.NEXT_PUBLIC_GEO_DATA_VERSION ?? 'dev'}`,
  regionDataUrl: (file: string) => `/data/${file}?v=${process.env.NEXT_PUBLIC_GEO_DATA_VERSION ?? 'dev'}`,

  ocean: '#1c5d9e',
  oceanSpecular: '#28415e',
  atmosphere: '#8cc8ff',

  land: '#9ca3af',               // all unselected countries: one neutral grey (was green '#93ad74')
  hoverLighten: 0.35,
  selectedDefault: DEFAULT_COLOR, // selected without a group color
  border: '#ffffff',
  borderOpacity: 0.45,
  regionBorderOpacity: 0.3,
  // A selected country with some regions picked: its other regions get this much of its color (rest is land)
  unpickedRegionTint: 0.35,

  ambientLight: 1.7,
  sunLight: 1.5,

  // Land vertices sit exactly on the sphere (radius). Its flat triangles dip up to ~0.2
  // below it between vertices, so the ocean sphere sits a bit lower: under a pixel at
  // the globe's edge, so no visible elevation.
  oceanRadius: 0.995,
  borderAltitude: 0.002,        // lines have no thickness, so this never reads as elevation
} as const

/**
 * Display color for one globe entry: a country, or a region of a country drawn by
 * region (key 'US-TX', code 'US'). A selected region has its own color. When the
 * country is selected, its unselected regions are filled with the country's color if
 * no region is picked, or a light tint of it if some are.
 */
export function colorForEntry(
  entry: { key: string; code: string; region: unknown },
  selected: Set<string>,
  customColors: Record<string, string>,
  countriesWithRegions: Set<string>,
): string {
  if (selected.has(entry.key)) return customColors[entry.key] || GLOBE.selectedDefault
  if (!entry.region || !selected.has(entry.code)) return GLOBE.land
  const countryColor = customColors[entry.code] || GLOBE.selectedDefault
  return countriesWithRegions.has(entry.code) ? mixHex(countryColor, GLOBE.land, GLOBE.unpickedRegionTint) : countryColor
}

/** Codes of countries that have at least one selected region ('US-TX' -> 'US'). */
export function countriesWithSelectedRegions(selected: Set<string>): Set<string> {
  const out = new Set<string>()
  for (const key of selected) if (key.includes('-')) out.add(key.split('-')[0])
  return out
}

/** Average of several colors (a country in several groups is drawn in a blend of their colors). */
export function blendHex(colors: string[]): string {
  if (colors.length <= 1) return colors[0] ?? GLOBE.selectedDefault
  const sums = [0, 0, 0]
  for (const c of colors) hexToRgb(c).forEach((v, i) => { sums[i] += v })
  return `#${sums.map(v => Math.round(v / colors.length).toString(16).padStart(2, '0')).join('')}`
}

/** `amount` of a over b. */
function mixHex(a: string, b: string, amount: number): string {
  const [ra, ga, ba] = hexToRgb(a)
  const [rb, gb, bb] = hexToRgb(b)
  const mix = (x: number, y: number) => Math.round(x * amount + y * (1 - amount)).toString(16).padStart(2, '0')
  return `#${mix(ra, rb)}${mix(ga, gb)}${mix(ba, bb)}`
}

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '')
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h
  const n = parseInt(full.slice(0, 6), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}


/** sRGB 0-255 -> linear 0-1 (three.js vertex colors are linear). */
export function srgbToLinear(c: number): number {
  const s = c / 255
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
}
