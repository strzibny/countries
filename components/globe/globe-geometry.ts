import { geoBounds, geoContains } from 'd3-geo'
import { GLOBE, hexToRgb, srgbToLinear } from './globe-theme'

// ---------------------------------------------------------------- data types

export interface GeoProperties {
  ISO_A2?: string
  ISO_A2_EH?: string
  ADMIN?: string
  NAME?: string
  ISO_3166_2?: string // region features (us-states.geojson)
}

export interface GeoFeature {
  type: string
  properties: GeoProperties
  geometry: {
    type: 'Polygon' | 'MultiPolygon' | string
    coordinates: number[][][] | number[][][][]
  }
}

export interface GeoJSON {
  type: string
  features: GeoFeature[]
}

export function getCountryCode(properties: GeoProperties | undefined): string {
  if (!properties) return ''
  const code = properties.ISO_A2 || ''
  // ISO_A2 is -99 for France, Norway, etc.; ISO_A2_EH has the real code
  if (code === '-99' && properties.ISO_A2_EH) return properties.ISO_A2_EH
  return code
}

export function getCountryName(properties: GeoProperties | undefined): string {
  if (!properties) return 'Unknown'
  return properties.ADMIN || properties.NAME || 'Unknown'
}

// ---------------------------------------------------------------- coordinates
// lng/lat <-> cartesian, y up (same convention three-globe used).

export function toCartesian(lng: number, lat: number, r: number): [number, number, number] {
  const phi = ((90 - lat) * Math.PI) / 180
  const theta = ((90 - lng) * Math.PI) / 180
  return [r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta)]
}

function toLngLat(x: number, y: number, z: number): [number, number] {
  const r = Math.sqrt(x * x + y * y + z * z)
  const phi = Math.acos(y / r)
  const theta = Math.atan2(z, x)
  const lat = 90 - (phi * 180) / Math.PI
  let lng = 90 - (theta * 180) / Math.PI
  if (lng > 180) lng -= 360
  return [lng, lat]
}

// ---------------------------------------------------------------- triangulation
// Countries are cut into GRID-degree cells and each piece is triangulated exactly
// (earcut). Small pieces keep every flat triangle close to the sphere, and the
// triangulation never drops area (the old Delaunay-based one left holes that looked
// like lakes). Cut points on shared cell edges are computed identically on both
// sides, so neighbouring pieces meet without cracks.

const GRID = 5

type Pt = [number, number]

/** Sutherland–Hodgman: keep the part of a ring where coord[axis] is >= k (keepAbove) or <= k. */
function clipRing(ring: Pt[], axis: 0 | 1, k: number, keepAbove: boolean): Pt[] {
  const out: Pt[] = []
  const inside = (p: Pt) => (keepAbove ? p[axis] >= k : p[axis] <= k)
  const cut = (a: Pt, b: Pt): Pt => {
    const t = (k - a[axis]) / (b[axis] - a[axis])
    const other = a[1 - axis] + t * (b[1 - axis] - a[1 - axis])
    return axis === 0 ? [k, other] : [other, k]
  }
  for (let i = 0; i < ring.length; i++) {
    const cur = ring[i]
    const prev = ring[(i + ring.length - 1) % ring.length]
    if (inside(cur)) {
      if (!inside(prev)) out.push(cut(prev, cur))
      out.push(cur)
    } else if (inside(prev)) {
      out.push(cut(prev, cur))
    }
  }
  return out
}

function clipToBand(rings: Pt[][], axis: 0 | 1, lo: number, hi: number): Pt[][] {
  const res: Pt[][] = []
  for (const r of rings) {
    const c = clipRing(clipRing(r, axis, lo, true), axis, hi, false)
    if (c.length >= 3) res.push(c)
  }
  return res
}

/** Triangulate one polygon (outer ring + holes) in lng/lat; returns flat [lng, lat, ...] triangles. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function triangulatePolygon(THREE: any, polygon: number[][][]): number[] {
  const rings = polygon.map((r) => {
    const pts = r.map((p) => [p[0], p[1]] as Pt)
    const [f, l] = [pts[0], pts[pts.length - 1]]
    if (pts.length > 1 && f[0] === l[0] && f[1] === l[1]) pts.pop() // GeoJSON repeats the first point
    return pts
  })
  const [outer, ...holes] = rings
  let [w, e, s, n] = [Infinity, -Infinity, Infinity, -Infinity]
  for (const [x, y] of outer) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y) }

  const tris: number[] = []
  for (let x0 = Math.floor(w / GRID) * GRID; x0 < e; x0 += GRID) {
    const outerCol = clipToBand([outer], 0, x0, x0 + GRID)
    if (!outerCol.length) continue
    const holesCol = clipToBand(holes, 0, x0, x0 + GRID)
    for (let y0 = Math.floor(s / GRID) * GRID; y0 < n; y0 += GRID) {
      const [cell] = clipToBand(outerCol, 1, y0, y0 + GRID)
      if (!cell) continue
      const cellHoles = clipToBand(holesCol, 1, y0, y0 + GRID)
      const contour = cell.map(([x, y]) => new THREE.Vector2(x, y))
      const holeVecs = cellHoles.map((h) => h.map(([x, y]) => new THREE.Vector2(x, y)))
      // triangulateShape may drop a repeated end point from these arrays, so index into them afterwards
      const faces = THREE.ShapeUtils.triangulateShape(contour, holeVecs) as number[][]
      const all = [contour, ...holeVecs].flat()
      for (const [a, b, c] of faces) {
        tris.push(all[a].x, all[a].y, all[b].x, all[b].y, all[c].x, all[c].y)
      }
    }
  }
  return tris
}

// ---------------------------------------------------------------- meshes

interface CountryEntry {
  key: string           // ISO A2 code, or ISO 3166-2 for a region ('US-TX'); features without a code get a synthetic key
  code: string          // country code; a region's is its country's
  name: string          // country name
  region: { code: string; name: string } | null
  feature: GeoFeature
  bounds: [[number, number], [number, number]]
  start: number         // first vertex of this country in the merged land geometry
  count: number         // number of vertices
}

export interface CountryMeshes {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  land: any
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  borders: any
  /** Borders between regions of the same country (e.g. US states); hidden unless needed. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  regionBorders: any
  entries: CountryEntry[]
  /** Entry keys making up a target: a key itself, or all regions of a country code drawn as regions. */
  keysFor(target: string): string[]
  entry(key: string): CountryEntry | undefined
  /** Fill an entry with one color; hover lightens it. */
  setColor(key: string, hex: string, hover?: boolean): void
  commitColors(): void
  dispose(): void
}

const yieldToBrowser = () => new Promise((resolve) => setTimeout(resolve, 0))

const polygonsOf = (feature: GeoFeature) => (feature.geometry.type === 'Polygon'
  ? [feature.geometry.coordinates]
  : feature.geometry.coordinates) as number[][][][]

/** Segment a-b as line points on the sphere, split every ~1° along straight lng/lat
 *  lines, the same path the fill edges follow (e.g. the 49th parallel). */
function pushSegment(out: number[], a: number[], b: number[], r: number) {
  const [ax, ay] = a, [bx, by] = b
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay))))
  for (let k = 0; k < steps; k++) {
    const t0 = k / steps, t1 = (k + 1) / steps
    out.push(
      ...toCartesian(ax + (bx - ax) * t0, ay + (by - ay) * t0, r),
      ...toCartesian(ax + (bx - ax) * t1, ay + (by - ay) * t1, r),
    )
  }
}

/**
 * Build all countries as ONE merged mesh (per-vertex colors) and all borders as ONE
 * line mesh. Work is chunked so building doesn't freeze the page.
 *
 * `regions` maps a country code to its regions' GeoJSON (e.g. US -> states). Such a
 * country is filled from its regions, one entry per region keyed by ISO 3166-2, so a
 * single state can be colored; its outline still comes from the country feature.
 */
export async function buildCountryMeshes(geo: GeoJSON, regions: Record<string, GeoJSON> = {}): Promise<CountryMeshes> {
  const THREE = await import('three')

  const R = GLOBE.radius
  const borderR = R * (1 + GLOBE.borderAltitude)

  const positionChunks: Float32Array[] = []
  const borderPoints: number[] = []
  const regionBorderPoints: number[] = []
  const entries: CountryEntry[] = []
  const usedKeys = new Set<string>()
  let vertexCount = 0
  let sliceStart = performance.now()

  function addFill(feature: GeoFeature) {
    const start = vertexCount
    for (const polygon of polygonsOf(feature)) {
      // Exact triangles in lng/lat, vertices placed on the sphere
      const tris = triangulatePolygon(THREE, polygon)
      const pos = new Float32Array((tris.length / 2) * 3)
      for (let i = 0, j = 0; i < tris.length; i += 2, j += 3) pos.set(toCartesian(tris[i], tris[i + 1], R), j)
      positionChunks.push(pos)
      vertexCount += pos.length / 3
    }
    return { start, count: vertexCount - start }
  }

  for (const feature of geo.features) {
    const code = getCountryCode(feature.properties)
    const name = getCountryName(feature.properties)

    for (const polygon of polygonsOf(feature)) {
      for (const ring of polygon) {
        for (let i = 0; i < ring.length - 1; i++) pushSegment(borderPoints, ring[i], ring[i + 1], borderR)
      }
    }

    const regionGeo = regions[code]
    if (regionGeo) {
      // Interior borders only: segments shared by two regions. Coastlines and the
      // national border appear once, and the country outline above already draws them.
      const segmentUses = new Map<string, [number[], number[], number]>()
      for (const rf of regionGeo.features) {
        const regionCode = rf.properties.ISO_3166_2!
        entries.push({
          key: regionCode, code, name,
          region: { code: regionCode, name: rf.properties.NAME || regionCode },
          feature: rf,
          bounds: geoBounds(rf as never) as [[number, number], [number, number]],
          ...addFill(rf),
        })
        usedKeys.add(regionCode)
        for (const polygon of polygonsOf(rf)) {
          for (const ring of polygon) {
            for (let i = 0; i < ring.length - 1; i++) {
              const a = ring[i], b = ring[i + 1]
              const [ka, kb] = [a.join(','), b.join(',')]
              const k = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`
              const seen = segmentUses.get(k)
              if (seen) seen[2]++
              else segmentUses.set(k, [a, b, 1])
            }
          }
        }
      }
      for (const [a, b, uses] of segmentUses.values()) {
        if (uses > 1) pushSegment(regionBorderPoints, a, b, borderR)
      }
    } else {
      let key = code && code !== '-99' ? code : `-99:${name}`
      if (usedKeys.has(key)) key = `${key}:${entries.length}`
      usedKeys.add(key)
      entries.push({
        key, code, name, region: null, feature,
        bounds: geoBounds(feature as never) as [[number, number], [number, number]],
        ...addFill(feature),
      })
    }

    if (performance.now() - sliceStart > 12) {
      await yieldToBrowser()
      sliceStart = performance.now()
    }
  }

  // ---- merge into single buffers
  const positions = new Float32Array(vertexCount * 3)
  let p = 0
  for (const chunk of positionChunks) { positions.set(chunk, p); p += chunk.length }

  const colors = new Float32Array(vertexCount * 3)

  const landGeometry = new THREE.BufferGeometry()
  const colorAttr = new THREE.BufferAttribute(colors, 3)
  colorAttr.setUsage(THREE.DynamicDrawUsage)
  landGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  landGeometry.setAttribute('color', colorAttr)
  landGeometry.computeBoundingSphere()

  const land = new THREE.Mesh(
    landGeometry,
    // Unlit, so countries show their exact color (lighting pushed red toward orange).
    // DoubleSide: earcut's winding isn't consistent; the far side is hidden by the ocean.
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }),
  )

  const borderGeometry = new THREE.BufferGeometry()
  borderGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(borderPoints), 3))
  const borders = new THREE.LineSegments(
    borderGeometry,
    new THREE.LineBasicMaterial({ color: GLOBE.border, transparent: true, opacity: GLOBE.borderOpacity, depthWrite: false }),
  )

  const regionBorderGeometry = new THREE.BufferGeometry()
  regionBorderGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(regionBorderPoints), 3))
  const regionBorders = new THREE.LineSegments(
    regionBorderGeometry,
    new THREE.LineBasicMaterial({ color: GLOBE.border, transparent: true, opacity: GLOBE.regionBorderOpacity, depthWrite: false }),
  )
  regionBorders.visible = false

  const byKey = new Map(entries.map((e) => [e.key, e]))
  const keysByCode = new Map<string, string[]>()
  for (const e of entries) {
    if (!e.region) continue
    keysByCode.set(e.code, [...(keysByCode.get(e.code) ?? []), e.key])
  }
  const lighten = (c: number, hover: boolean) => srgbToLinear(hover ? c + (255 - c) * GLOBE.hoverLighten : c)

  return {
    land,
    borders,
    regionBorders,
    entries,
    keysFor: (target) => (byKey.has(target) ? [target] : keysByCode.get(target) ?? []),
    entry: (key) => byKey.get(key),
    setColor(key, hex, hover = false) {
      const e = byKey.get(key)
      if (!e) return
      const [r, g, b] = hexToRgb(hex).map((c) => lighten(c, hover))
      for (let i = e.start; i < e.start + e.count; i++) {
        colors[i * 3] = r; colors[i * 3 + 1] = g; colors[i * 3 + 2] = b
      }
    },
    commitColors() { colorAttr.needsUpdate = true },
    dispose() {
      landGeometry.dispose(); land.material.dispose()
      borderGeometry.dispose(); borders.material.dispose()
      regionBorderGeometry.dispose(); regionBorders.material.dispose()
    },
  }
}

/** Country under a point on the globe (cartesian, globe-local), or null for ocean. */
export function countryAt(meshes: CountryMeshes, x: number, y: number, z: number) {
  const [lng, lat] = toLngLat(x, y, z)
  for (const e of meshes.entries) {
    const [[w, s], [east, n]] = e.bounds
    if (lat < s || lat > n) continue
    const inLng = w <= east ? lng >= w && lng <= east : lng >= w || lng <= east // crosses the antimeridian
    if (!inLng) continue
    if (geoContains(e.feature as never, [lng, lat])) return { key: e.key, code: e.code, name: e.name, region: e.region }
  }
  return null
}
