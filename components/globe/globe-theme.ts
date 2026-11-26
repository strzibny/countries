// Look of the globe in one place. Colors are sRGB hex.

import { DEFAULT_COLOR } from '@/types/database'

export const GLOBE = {
  radius: 100,
  dataUrl: '/data/countries.geojson',

  ocean: '#1c5d9e',
  oceanSpecular: '#28415e',
  atmosphere: '#8cc8ff',

  land: '#9ca3af',               // all unselected countries: one neutral grey (was green '#93ad74')
  hoverLighten: 0.35,
  selectedDefault: DEFAULT_COLOR, // selected without a group color
  border: '#ffffff',
  borderOpacity: 0.45,

  ambientLight: 1.7,
  sunLight: 1.5,

  // Land vertices sit exactly on the sphere (radius). Its flat triangles dip up to ~0.2
  // below it between vertices, so the ocean sphere sits a bit lower: under a pixel at
  // the globe's edge, so no visible elevation.
  oceanRadius: 0.995,
  borderAltitude: 0.002,        // lines have no thickness, so this never reads as elevation
} as const

/** Display color for a country. */
export function colorForCountry(code: string, selected: Set<string>, customColors: Record<string, string>): string {
  if (!selected.has(code)) return GLOBE.land
  return customColors[code] || GLOBE.selectedDefault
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
