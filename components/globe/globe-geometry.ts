import { geoBounds, geoContains, geoDistance, geoInterpolate } from 'd3-geo'
import { GLOBE, hexToRgb, srgbToLinear } from './globe-theme'

// ---------------------------------------------------------------- data types

export interface GeoProperties {
  ISO_A2?: string
  ISO_A2_EH?: string
  ADMIN?: string
  NAME?: string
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
// Same convention as three-globe / three-conic-polygon-geometry.

function toCartesian(lng: number, lat: number, r: number): [number, number, number] {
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

// ---------------------------------------------------------------- meshes

interface CountryEntry {
  key: string           // ISO A2 code (unique); features without a code get a synthetic key
  code: string
  name: string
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
  entries: CountryEntry[]
  codes(): IterableIterator<string>
  setColor(key: string, hex: string): void
  setRaised(key: string, raised: boolean): void
  commitColors(): void
  commitPositions(): void
  dispose(): void
}

const yieldToBrowser = () => new Promise((resolve) => setTimeout(resolve, 0))

/**
 * Build all countries as ONE merged mesh (per-vertex colors) and all borders as ONE
 * line mesh. Work is chunked so building doesn't freeze the page.
 */
export async function buildCountryMeshes(geo: GeoJSON): Promise<CountryMeshes> {
  const [THREE, { ConicPolygonGeometry }] = await Promise.all([
    import('three'),
    import('three-conic-polygon-geometry').then((m) => ({ ConicPolygonGeometry: m.default })),
  ])

  const R = GLOBE.radius
  const landR = R * (1 + GLOBE.landAltitude)
  const borderR = R * (1 + GLOBE.borderAltitude)

  const positionChunks: Float32Array[] = []
  const indexChunks: { index: ArrayLike<number>; offset: number }[] = []
  const borderPoints: number[] = []
  const entries: CountryEntry[] = []
  const usedKeys = new Set<string>()
  let vertexCount = 0
  let sliceStart = performance.now()

  for (const feature of geo.features) {
    const code = getCountryCode(feature.properties)
    const name = getCountryName(feature.properties)
    let key = code && code !== '-99' ? code : `-99:${name}`
    if (usedKeys.has(key)) key = `${key}:${entries.length}`
    usedKeys.add(key)

    const polygons = (feature.geometry.type === 'Polygon'
      ? [feature.geometry.coordinates]
      : feature.geometry.coordinates) as number[][][][]

    const start = vertexCount
    for (const polygon of polygons) {
      // Cap only (no sides, no bottom), subdivided to follow the sphere's curvature
      const g = new ConicPolygonGeometry(polygon, R, landR, false, true, false, 4)
      const pos = g.getAttribute('position').array as Float32Array
      const index = g.getIndex()
      positionChunks.push(new Float32Array(pos))
      indexChunks.push({
        index: index ? index.array : Array.from({ length: pos.length / 3 }, (_, i) => i),
        offset: vertexCount,
      })
      vertexCount += pos.length / 3
      g.dispose()

      // Borders: every ring as line segments, subdivided along great circles
      for (const ring of polygon) {
        for (let i = 0; i < ring.length - 1; i++) {
          const a = ring[i] as [number, number]
          const b = ring[i + 1] as [number, number]
          const steps = Math.max(1, Math.ceil((geoDistance(a, b) * 180) / Math.PI / 2)) // every ~2°
          const interp = steps > 1 ? geoInterpolate(a, b) : null
          let prev = a
          for (let s = 1; s <= steps; s++) {
            const next = s === steps ? b : (interp!(s / steps) as [number, number])
            borderPoints.push(...toCartesian(prev[0], prev[1], borderR), ...toCartesian(next[0], next[1], borderR))
            prev = next
          }
        }
      }
    }

    entries.push({
      key, code, name, feature,
      bounds: geoBounds(feature as never) as [[number, number], [number, number]],
      start, count: vertexCount - start,
    })

    if (performance.now() - sliceStart > 12) {
      await yieldToBrowser()
      sliceStart = performance.now()
    }
  }

  // ---- merge into single buffers
  const positions = new Float32Array(vertexCount * 3)
  let p = 0
  for (const chunk of positionChunks) { positions.set(chunk, p); p += chunk.length }
  const indexTotal = indexChunks.reduce((n, c) => n + c.index.length, 0)
  const indices = vertexCount > 65535 ? new Uint32Array(indexTotal) : new Uint16Array(indexTotal)
  let k = 0
  for (const { index, offset } of indexChunks) {
    for (let i = 0; i < index.length; i++) indices[k++] = index[i] + offset
  }

  const basePositions = new Float32Array(positions)
  const normals = new Float32Array(vertexCount * 3)
  for (let i = 0; i < vertexCount; i++) {
    const x = positions[i * 3], y = positions[i * 3 + 1], z = positions[i * 3 + 2]
    const len = Math.sqrt(x * x + y * y + z * z) || 1
    normals[i * 3] = x / len; normals[i * 3 + 1] = y / len; normals[i * 3 + 2] = z / len
  }
  const colors = new Float32Array(vertexCount * 3)

  const landGeometry = new THREE.BufferGeometry()
  const positionAttr = new THREE.BufferAttribute(positions, 3)
  const colorAttr = new THREE.BufferAttribute(colors, 3)
  positionAttr.setUsage(THREE.DynamicDrawUsage)
  colorAttr.setUsage(THREE.DynamicDrawUsage)
  landGeometry.setAttribute('position', positionAttr)
  landGeometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  landGeometry.setAttribute('color', colorAttr)
  landGeometry.setIndex(new THREE.BufferAttribute(indices, 1))
  landGeometry.computeBoundingSphere()

  const land = new THREE.Mesh(
    landGeometry,
    new THREE.MeshLambertMaterial({ vertexColors: true }),
  )

  const borderGeometry = new THREE.BufferGeometry()
  borderGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(borderPoints), 3))
  const borders = new THREE.LineSegments(
    borderGeometry,
    new THREE.LineBasicMaterial({ color: GLOBE.border, transparent: true, opacity: GLOBE.borderOpacity, depthWrite: false }),
  )

  const byKey = new Map(entries.map((e) => [e.key, e]))
  const raiseScale = (1 + GLOBE.raisedAltitude) / (1 + GLOBE.landAltitude)

  return {
    land,
    borders,
    entries,
    codes: () => byKey.keys(),
    setColor(key, hex) {
      const e = byKey.get(key)
      if (!e) return
      const [r, g, b] = hexToRgb(hex).map(srgbToLinear)
      for (let i = e.start; i < e.start + e.count; i++) {
        colors[i * 3] = r; colors[i * 3 + 1] = g; colors[i * 3 + 2] = b
      }
    },
    setRaised(key, raised) {
      const e = byKey.get(key)
      if (!e) return
      const s = raised ? raiseScale : 1
      for (let i = e.start * 3; i < (e.start + e.count) * 3; i++) positions[i] = basePositions[i] * s
    },
    commitColors() { colorAttr.needsUpdate = true },
    commitPositions() { positionAttr.needsUpdate = true },
    dispose() {
      landGeometry.dispose(); land.material.dispose()
      borderGeometry.dispose(); borders.material.dispose()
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
    if (geoContains(e.feature as never, [lng, lat])) return { key: e.key, code: e.code, name: e.name }
  }
  return null
}
