// Look of the globe in one place. Colors are sRGB hex.

export const GLOBE = {
  radius: 100,
  dataUrl: '/data/countries.geojson',

  ocean: '#1d4f86',
  oceanSpecular: '#1f3a5c',
  atmosphere: '#7cc0ff',

  land: '#dfe8cf',              // unselected countries: soft sage, like a physical map
  selectedDefault: '#3b82f6',   // selected without a group color
  border: '#ffffff',
  borderOpacity: 0.55,

  ambientLight: 1.7,
  sunLight: 1.5,

  // altitudes as a fraction of the radius
  landAltitude: 0.004,
  raisedAltitude: 0.012,        // selected countries sit a little higher
  borderAltitude: 0.0128,       // above raised countries so outlines stay visible
} as const

/** Display color for a country (by its key, which is the ISO A2 code for real countries). */
export function colorForCountry(code: string, selected: Set<string>, customColors: Record<string, string>): string {
  if (!selected.has(code)) return GLOBE.land
  return customColors[code] || GLOBE.selectedDefault
}

/** Lighter version of a color for hover. */
export function hoverColor(hex: string): string {
  const [r, g, b] = hexToRgb(hex)
  const mix = (c: number) => Math.round(c + (255 - c) * 0.35)
  return `#${[mix(r), mix(g), mix(b)].map((c) => c.toString(16).padStart(2, '0')).join('')}`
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
