import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  geoArea, geoCentroid, geoGraticule10, geoNaturalEarth1, geoOrthographic, geoPath,
  type GeoPermissibleObjects, type GeoProjection,
} from 'd3-geo'
import type { Feature, MultiPolygon, Polygon } from 'geojson'

// Maps for the social cards (Open Graph images), drawn as SVG from the globe's own data
// (public/data/countries.geojson), which is read once per process.

type Country = Feature<Polygon | MultiPolygon, { ISO_A2?: string; ISO_A2_EH?: string }> & { code: string }

const LAND = '#334155'
const BORDER = '#0b1220'

let countries: Country[] | null = null

function countryCode(p: Country['properties']) {
  // ISO_A2 is -99 for France, Norway, etc.; ISO_A2_EH has the real code (as in globe-geometry.ts)
  const code = p.ISO_A2 && p.ISO_A2 !== '-99' ? p.ISO_A2 : p.ISO_A2_EH
  return code && code !== '-99' ? code : ''
}

function loadCountries(): Country[] {
  if (countries) return countries
  const file = join(process.cwd(), 'public/data/countries.geojson')
  const { features } = JSON.parse(readFileSync(file, 'utf8')) as { features: Country[] }
  countries = features.map((f) => Object.assign(f, { code: countryCode(f.properties) }))
  return countries
}

const collection = (features: GeoPermissibleObjects[]) =>
  ({ type: 'FeatureCollection', features }) as unknown as GeoPermissibleObjects

const toDataUri = (svg: string) => `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`

function countryPaths(projection: GeoProjection, colors: Record<string, string>, features: Country[], digits: number) {
  const path = geoPath(projection).digits(digits)
  return features
    .map((f) => {
      const d = path(f)
      return d ? `<path d="${d}" fill="${colors[f.code] ?? LAND}"/>` : ''
    })
    .join('')
}

/** Area of a polygon in steradians, whichever way its rings wind (d3 reads the other way as "the rest of the sphere"). */
function polygonArea(coordinates: Polygon['coordinates']) {
  const a = geoArea({ type: 'Polygon', coordinates })
  return a > 2 * Math.PI ? 4 * Math.PI - a : a
}

/**
 * The part of a country to frame: its main landmass and any piece at least a quarter its size.
 * Leaves out far-off bits that would pull the view across an ocean: French Guiana for France,
 * Alaska for the US, the Russian Far East past the antimeridian.
 */
function mainland(f: Country): Polygon | MultiPolygon {
  if (f.geometry.type === 'Polygon') return f.geometry
  const parts = f.geometry.coordinates.map((c) => ({ c, area: polygonArea(c) }))
  const largest = Math.max(...parts.map((p) => p.area))
  return { type: 'MultiPolygon', coordinates: parts.filter((p) => p.area >= largest / 4).map((p) => p.c) }
}

export interface MapBox {
  width: number
  height: number
  /** Where the list's countries should sit, [[left, top], [right, bottom]]. The rest of the map shows around them. */
  focus: [[number, number], [number, number]]
}

/**
 * Map for a list's card: zoomed to fit the list's countries in `focus`, every other country drawn
 * around them for context. A list spread across the world gets the whole world map. Keys of
 * `colors` are ISO 3166-1 alpha-2 codes. `zoomed` says which of the two it drew.
 */
export function listMapDataUri(colors: Record<string, string>, { width, height, focus }: MapBox) {
  const land = loadCountries().filter((f) => f.code !== 'AQ') // Antarctica: big on a flat map, never listed
  const world = geoNaturalEarth1().fitSize([width, height], collection(land))
  const selected = land.filter((f) => colors[f.code])

  let projection = world
  let target: GeoPermissibleObjects | null = null
  if (selected.length) {
    target = { type: 'GeometryCollection', geometries: selected.map(mainland) } as GeoPermissibleObjects
    const zoomed = geoNaturalEarth1().fitExtent(focus, target)
    // Not much closer than the world view (or nothing to fit): show the world
    if (zoomed.scale() > world.scale() * 1.15) {
      projection = zoomed
      // A small country (Singapore) would fill the card on its own: stop at 20× and centre it
      const maxScale = world.scale() * 20
      if (zoomed.scale() > maxScale) {
        zoomed.scale(maxScale).translate([0, 0])
        const [x, y] = zoomed(geoCentroid(target)) ?? [0, 0]
        const [[left, top], [right, bottom]] = focus
        zoomed.translate([(left + right) / 2 - x, (top + bottom) / 2 - y])
      }
    }
  }
  // Drop what falls outside the card, which keeps a zoomed-in SVG small
  projection.clipExtent([[-10, -10], [width + 10, height + 10]])
  const zoomedIn = projection !== world
  const paths = countryPaths(projection, colors, land, zoomedIn ? 1 : 0)

  // Ring the list's countries when they're still too small to see (an island or a city state)
  let ring = ''
  if (target && selected.length <= 3) {
    const [[x0, y0], [x1, y1]] = geoPath(projection).bounds(target)
    if (Math.max(x1 - x0, y1 - y0) < 24) {
      const color = colors[selected[0].code]
      ring = `<circle cx="${((x0 + x1) / 2).toFixed(1)}" cy="${((y0 + y1) / 2).toFixed(1)}" r="26" fill="${color}" fill-opacity="0.18" stroke="${color}" stroke-width="3"/>`
    }
  }
  const uri = toDataUri(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
      `<g stroke="${BORDER}" stroke-width="${zoomedIn ? 0.9 : 0.6}" stroke-linejoin="round">${paths}</g>${ring}</svg>`,
  )
  return { uri, zoomed: zoomedIn }
}

export interface GlobeScene {
  width: number
  height: number
  /** Centre and radius of the globe; it may run off the card's edges */
  cx: number
  cy: number
  r: number
  /** [longitude, latitude] that faces the viewer */
  facing: [number, number]
  colors: Record<string, string>
}

/** Small deterministic star field, so the image is the same on every render */
function stars(width: number, height: number, count: number) {
  let seed = 7
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  let out = ''
  for (let i = 0; i < count; i++) {
    const x = (rand() * width).toFixed(1)
    const y = (rand() * height).toFixed(1)
    const r = (0.4 + rand() * 1.1).toFixed(2)
    const o = (0.15 + rand() * 0.55).toFixed(2)
    out += `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" fill-opacity="${o}"/>`
  }
  return out
}

/** A lit 3D globe in space, the app's look (globe-theme.ts colors), for the site's card. */
export function globeSceneDataUri({ width, height, cx, cy, r, facing, colors }: GlobeScene) {
  const projection = geoOrthographic()
    .rotate([-facing[0], -facing[1]])
    .scale(r)
    .translate([cx, cy])
  const path = geoPath(projection).digits(1)
  const land = loadCountries()
    .map((f) => {
      const d = path(f)
      return d ? `<path d="${d}" fill="${colors[f.code] ?? '#9ca3af'}"/>` : ''
    })
    .join('')
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
    `<defs>` +
    `<radialGradient id="space" cx="${cx / width}" cy="${cy / height}" r="0.9"><stop offset="0" stop-color="#0f2547"/><stop offset="0.55" stop-color="#060d1f"/><stop offset="1" stop-color="#030712"/></radialGradient>` +
    `<radialGradient id="air" cx="${cx}" cy="${cy}" r="${r * 1.16}" gradientUnits="userSpaceOnUse"><stop offset="0.84" stop-color="#8cc8ff" stop-opacity="0"/><stop offset="0.87" stop-color="#8cc8ff" stop-opacity="0.55"/><stop offset="0.93" stop-color="#5aa7ff" stop-opacity="0.16"/><stop offset="1" stop-color="#5aa7ff" stop-opacity="0"/></radialGradient>` +
    `<radialGradient id="sea" cx="${cx - r * 0.35}" cy="${cy - r * 0.4}" r="${r * 1.5}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#2f7fd0"/><stop offset="0.55" stop-color="#1c5d9e"/><stop offset="1" stop-color="#0d2f57"/></radialGradient>` +
    `<radialGradient id="light" cx="${cx - r * 0.4}" cy="${cy - r * 0.45}" r="${r * 1.55}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" stop-opacity="0.28"/><stop offset="0.35" stop-color="#fff" stop-opacity="0"/><stop offset="0.7" stop-color="#020617" stop-opacity="0.2"/><stop offset="1" stop-color="#020617" stop-opacity="0.75"/></radialGradient>` +
    `</defs>` +
    `<rect width="${width}" height="${height}" fill="url(#space)"/>` +
    stars(width, height, 140) +
    `<circle cx="${cx}" cy="${cy}" r="${r * 1.16}" fill="url(#air)"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#sea)"/>` +
    `<path d="${path(geoGraticule10())}" fill="none" stroke="#ffffff" stroke-opacity="0.07" stroke-width="0.8"/>` +
    `<g stroke="#ffffff" stroke-opacity="0.45" stroke-width="0.6" stroke-linejoin="round">${land}</g>` +
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#light)"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${r - 0.5}" fill="none" stroke="#bfe0ff" stroke-opacity="0.35" stroke-width="1.5"/>` +
    `</svg>`
  return toDataUri(svg)
}
