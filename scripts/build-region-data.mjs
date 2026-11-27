// Builds public/data/us-states.geojson (50 states + DC) from Natural Earth's
// 50m admin-1 layer, the same scale as public/data/countries.geojson (admin-0),
// so state coastlines line up with the US outline.
//
//   curl -L -o /tmp/admin1.geojson \
//     https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_1_states_provinces.geojson
//   node scripts/build-region-data.mjs /tmp/admin1.geojson
//
// Only ISO_3166_2 ("US-TX") and NAME are kept; coordinates are rounded to 6 decimals.

import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const input = process.argv[2]
if (!input) {
  console.error('usage: node scripts/build-region-data.mjs <ne_50m_admin_1_states_provinces.geojson>')
  process.exit(1)
}

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'data', 'us-states.geojson')

const round = (n) => Math.round(n * 1e6) / 1e6
const roundCoords = (c) => (typeof c[0] === 'number' ? c.map(round) : c.map(roundCoords))

const src = JSON.parse(readFileSync(input, 'utf8'))
const features = src.features
  .filter((f) => f.properties.adm0_a3 === 'USA' && /^US-[A-Z]{2}$/.test(f.properties.iso_3166_2 ?? ''))
  .map((f) => ({
    type: 'Feature',
    properties: { ISO_3166_2: f.properties.iso_3166_2, NAME: f.properties.name },
    geometry: { type: f.geometry.type, coordinates: roundCoords(f.geometry.coordinates) },
  }))
  .sort((a, b) => a.properties.ISO_3166_2.localeCompare(b.properties.ISO_3166_2))

if (features.length !== 51) {
  console.error(`expected 51 features (50 states + DC), got ${features.length}`)
  process.exit(1)
}

writeFileSync(OUT, JSON.stringify({ type: 'FeatureCollection', features }))
console.log(`wrote ${features.length} features to ${OUT}`)
