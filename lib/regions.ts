// Sub-national regions a list can hold below a country. Only the US has them for now.
//
// States are picked per group: a country with regions (the US) has one row per group
// it's in, and each region row belongs to the country row of the same group. Selecting
// a region adds its country to that group; removing the country from a group removes
// its regions in that group. Rows are identified by rowKey(), globe areas by selectionKey().

export interface Region {
  code: string // ISO 3166-2, e.g. 'US-TX'
  name: string
}

export const US_STATES: Region[] = [
  { code: 'US-AL', name: 'Alabama' },
  { code: 'US-AK', name: 'Alaska' },
  { code: 'US-AZ', name: 'Arizona' },
  { code: 'US-AR', name: 'Arkansas' },
  { code: 'US-CA', name: 'California' },
  { code: 'US-CO', name: 'Colorado' },
  { code: 'US-CT', name: 'Connecticut' },
  { code: 'US-DE', name: 'Delaware' },
  { code: 'US-DC', name: 'District of Columbia' },
  { code: 'US-FL', name: 'Florida' },
  { code: 'US-GA', name: 'Georgia' },
  { code: 'US-HI', name: 'Hawaii' },
  { code: 'US-ID', name: 'Idaho' },
  { code: 'US-IL', name: 'Illinois' },
  { code: 'US-IN', name: 'Indiana' },
  { code: 'US-IA', name: 'Iowa' },
  { code: 'US-KS', name: 'Kansas' },
  { code: 'US-KY', name: 'Kentucky' },
  { code: 'US-LA', name: 'Louisiana' },
  { code: 'US-ME', name: 'Maine' },
  { code: 'US-MD', name: 'Maryland' },
  { code: 'US-MA', name: 'Massachusetts' },
  { code: 'US-MI', name: 'Michigan' },
  { code: 'US-MN', name: 'Minnesota' },
  { code: 'US-MS', name: 'Mississippi' },
  { code: 'US-MO', name: 'Missouri' },
  { code: 'US-MT', name: 'Montana' },
  { code: 'US-NE', name: 'Nebraska' },
  { code: 'US-NV', name: 'Nevada' },
  { code: 'US-NH', name: 'New Hampshire' },
  { code: 'US-NJ', name: 'New Jersey' },
  { code: 'US-NM', name: 'New Mexico' },
  { code: 'US-NY', name: 'New York' },
  { code: 'US-NC', name: 'North Carolina' },
  { code: 'US-ND', name: 'North Dakota' },
  { code: 'US-OH', name: 'Ohio' },
  { code: 'US-OK', name: 'Oklahoma' },
  { code: 'US-OR', name: 'Oregon' },
  { code: 'US-PA', name: 'Pennsylvania' },
  { code: 'US-RI', name: 'Rhode Island' },
  { code: 'US-SC', name: 'South Carolina' },
  { code: 'US-SD', name: 'South Dakota' },
  { code: 'US-TN', name: 'Tennessee' },
  { code: 'US-TX', name: 'Texas' },
  { code: 'US-UT', name: 'Utah' },
  { code: 'US-VT', name: 'Vermont' },
  { code: 'US-VA', name: 'Virginia' },
  { code: 'US-WA', name: 'Washington' },
  { code: 'US-WV', name: 'West Virginia' },
  { code: 'US-WI', name: 'Wisconsin' },
  { code: 'US-WY', name: 'Wyoming' },
]

export interface RegionCountry {
  /** Singular/plural noun for the UI: "state", "states". */
  noun: [string, string]
  /** GeoJSON with properties { ISO_3166_2, NAME }, built by scripts/build-region-data.mjs. */
  dataFile: string
  /** Where the camera looks when drilling in: the contiguous part, not the bbox (Alaska crosses the antimeridian). */
  focus: { lng: number; lat: number; distance: number }
  regions: Region[]
}

export const REGION_COUNTRIES: Record<string, RegionCountry> = {
  US: {
    noun: ['state', 'states'],
    dataFile: 'us-states.geojson',
    focus: { lng: -98.5, lat: 39.5, distance: 175 },
    regions: US_STATES,
  },
}

const REGIONS_BY_CODE = new Map(
  Object.values(REGION_COUNTRIES).flatMap((c) => c.regions.map((r) => [r.code, r] as const)),
)

export function hasRegions(countryCode: string) {
  return countryCode in REGION_COUNTRIES
}

export function findRegion(regionCode: string): Region | null {
  return REGIONS_BY_CODE.get(regionCode) ?? null
}

/** 'US-TX' -> 'US' */
export function regionParent(regionCode: string) {
  return regionCode.split('-')[0]
}

export function isRegionKey(key: string) {
  return key.includes('-')
}

interface Keyed {
  country_code: string
  region_code?: string | null
  group_id?: string | null
}

/** Globe key: 'FR', 'US', 'US-TX'. Not unique per row: the US and its states can be in several groups. */
export function selectionKey(s: Keyed) {
  return s.region_code || s.country_code
}

/** Row identity. A country with regions has one row per group, and so do its regions: 'US@<group>', 'US-TX@<group>'. */
export function rowKeyOf(countryCode: string, regionCode: string | null | undefined, groupId: string | null | undefined) {
  const key = regionCode || countryCode
  return hasRegions(countryCode) ? `${key}@${groupId ?? ''}` : key
}

export function rowKey(s: Keyed) {
  return rowKeyOf(s.country_code, s.region_code, s.group_id)
}

/** Remove a row by rowKey; removing a country also removes its regions in the same group. */
export function removeSelection<T extends Keyed>(list: T[], key: string): T[] {
  const row = list.find((s) => rowKey(s) === key)
  if (!row) return list
  if (row.region_code) return list.filter((s) => s !== row)
  return list.filter((s) => !(s.country_code === row.country_code && (s.group_id ?? null) === (row.group_id ?? null)))
}

/** Number of distinct countries, not counting region rows (the US in two groups counts once). */
export function countCountries(list: Keyed[]) {
  return new Set(list.filter((s) => !s.region_code).map((s) => s.country_code)).size
}

export function regionNoun(countryCode: string, count: number) {
  const noun = REGION_COUNTRIES[countryCode]?.noun ?? ['region', 'regions']
  return `${count} ${count === 1 ? noun[0] : noun[1]}`
}
