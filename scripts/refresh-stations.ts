import { writeFileSync, readFileSync, existsSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { campuses } from '../src/core/campuses.ts'
import type { Station } from '../src/core/stations.ts'
import { boundedJson } from '../src/core/boundedJson.ts'

type Monitor = {
  id: number
  name: string
  coordinates: { latitude: number; longitude: number }
  isMobile: boolean
  isMonitor: boolean
  provider: { name: string }
  datetimeLast?: { utc: string }
  sensors: { id: number; parameter: { name: string; units: string } }[]
}
type Latest = { datetime: { utc: string }; sensorsId: number; value: number }
type Community = {
  timestamp: string
  location: { latitude: string; longitude: string; indoor: number }
  sensor: { id: number; sensor_type: { name: string } }
  sensordatavalues: { value_type: string; value: string }[]
}
type CpcbRecord = {
  country?: string
  state?: string
  city?: string
  station?: string
  latitude?: string | number
  longitude?: string | number
  last_update?: string
  pollutant_id?: string
  pollutant_avg?: string | number
  pollutant_unit?: string
}
const cpcbStates: Record<string, string> = {
  'iit-delhi': 'Delhi',
  'iit-bombay': 'Maharashtra',
  'iit-kanpur': 'Uttar_Pradesh',
  'iit-kharagpur': 'West_Bengal',
}

function cpcbNumber(value: unknown) {
  if ((typeof value !== 'string' && typeof value !== 'number') || !String(value).trim()) return NaN
  const number = Number(value)
  return Number.isFinite(number) ? number : NaN
}

// data.gov.in's CPCB timestamps are local Indian time in DD-MM-YYYY HH:mm[:ss].
export function cpcbTimestamp(value: unknown) {
  if (typeof value !== 'string') return NaN
  const text = value.trim()
  const local = /^(\d{2})-(\d{2})-(\d{4})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(text)
  if (local) {
    const [, day, month, year, hour, minute, second = '0'] = local
    const wall = Date.UTC(+year, +month - 1, +day, +hour, +minute, +second)
    const date = new Date(wall)
    if (date.getUTCFullYear() !== +year || date.getUTCMonth() !== +month - 1 ||
        date.getUTCDate() !== +day || +hour > 23 || +minute > 59 || +second > 59) return NaN
    return wall - 330 * 60000
  }
  // ISO timestamps with an explicit timezone are unambiguous. A timezone-free
  // ISO timestamp is interpreted as IST, matching the portal's local clock.
  const iso = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?)(?:\.\d+)?$/.exec(text)
  if (iso) {
    const wall = Date.parse(iso[1] + 'Z')
    return Number.isFinite(wall) ? wall - 330 * 60000 : NaN
  }
  return /(?:Z|[+-]\d{2}:?\d{2})$/i.test(text) ? Date.parse(text) : NaN
}

export function cpcbRows(records: CpcbRecord[]): Station[] {
  if (!Array.isArray(records) || records.length > 1000) throw Error('Invalid CPCB feed')
  return records.flatMap((record) => {
    if (!record || typeof record !== 'object' || typeof record.pollutant_id !== 'string' ||
        record.pollutant_id.trim().toLowerCase() !== 'pm2.5') return []
    const state = typeof record.state === 'string' ? record.state.trim() : ''
    const city = typeof record.city === 'string' ? record.city.trim() : ''
    const name = typeof record.station === 'string' ? record.station.trim() : ''
    const lat = cpcbNumber(record.latitude), lon = cpcbNumber(record.longitude)
    const pm = cpcbNumber(record.pollutant_avg), at = cpcbTimestamp(record.last_update)
    if (!state || !city || !name || name.length > 180 || !Number.isFinite(lat) ||
        !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 ||
        !Number.isFinite(pm) || pm < 0 || pm > 5000 || !Number.isFinite(at)) return []
    const id = createHash('sha256').update([state, city, name].join('|').toLowerCase()).digest('hex').slice(0, 20)
    return [{
      id: 'cpcb-' + id,
      source: 'CPCB',
      provider: city + ', ' + state.replaceAll('_', ' '),
      name,
      lat,
      lon,
      at,
      pm,
    }]
  })
}
export function monitorIds(m: Monitor) {
  return m.sensors
    .filter(
      (s) => s.parameter.name === 'pm25' && ['µg/m³', 'μg/m³', 'ug/m3'].includes(s.parameter.units),
    )
    .map((s) => s.id)
}
export function observe(m: Monitor, latest: Latest[]): Station[] {
  const ids = monitorIds(m)
  return latest
    .filter((r) => ids.includes(r.sensorsId))
    .map((r) => ({
      id: 'aq-' + m.id,
      source: 'OpenAQ',
      provider: m.provider.name,
      name: m.name,
      lat: m.coordinates.latitude,
      lon: m.coordinates.longitude,
      at: Date.parse(r.datetime.utc),
      pm: r.value,
    }))
}
export function community(rows: Community[]): Station[] {
  if (!Array.isArray(rows) || rows.length > 10000) throw Error('Invalid community feed')
  return rows
    .filter((r) => r?.location && r?.sensor?.sensor_type?.name === 'SDS011' &&
      Number.isSafeInteger(r.sensor.id) && typeof r.timestamp === 'string' &&
      Array.isArray(r.sensordatavalues) && Number(r.location.indoor) === 0)
    .map((r) => {
      const value = r.sensordatavalues.find((v) => v?.value_type === 'P2')?.value
      return {
        id: 'sc-' + r.sensor.id,
        name: 'SDS011 #' + r.sensor.id,
        provider: 'Community sensor',
        source: 'Sensor.Community',
        lat: parseFloat(r.location.latitude),
        lon: parseFloat(r.location.longitude),
        at: Date.parse(r.timestamp.replace(' ', 'T') + 'Z'),
        pm: typeof value === 'string' && value.trim() ? Number(value) : NaN,
      }
    })
}
// Multiple refreshes of one observation do not create extra points.
export function rolling(rows: Station[], now: number) {
  const latest = recent(rows, now)
  const histories = new Map<string, Map<number, number>>()
  for (const row of rows) {
    if (!row || typeof row.id !== 'string') continue
    const samples = histories.get(row.id) ?? new Map<number, number>()
    histories.set(row.id, samples)
    const history = Array.isArray(row.history) ? row.history.slice(-96) : []
    for (const point of [...history, [row.at, row.pm]]) {
      if (!Array.isArray(point) || point.length !== 2) continue
      const [at, pm] = point
      if (Number.isFinite(at) && at <= now && at > now - 86400000 &&
          Number.isFinite(pm) && pm >= 0 && pm <= 5000) samples.set(at, pm)
    }
  }
  return latest.map((s) => {
    const samples = [...(histories.get(s.id) ?? [])].filter(([at]) => at <= s.at)
    return { ...s, history: samples.sort((a, b) => a[0] - b[0]).slice(-96) }
  })
}
export function recent(rows: Station[], now: number) {
  const unique = new Map<string, Station>()
  for (const r of rows) {
    if (
      !r || typeof r.id !== 'string' || !/^(?:(?:aq|sc)-\d{1,20}|cpcb-[a-f0-9]{20})$/.test(r.id) ||
      !['OpenAQ', 'Sensor.Community', 'CPCB'].includes(r.source) ||
      !Number.isFinite(r.pm) ||
      r.pm < 0 || r.pm > 5000 ||
      !Number.isFinite(r.at) ||
      r.at > now ||
      now - r.at > 86400000 ||
      !Number.isFinite(r.lat) ||
      !Number.isFinite(r.lon) || Math.abs(r.lat) > 90 || Math.abs(r.lon) > 180 ||
      ![r.provider, r.name].every((v) => typeof v === 'string' && v.trim() &&
        v.length <= 180 && !/[\x00-\x1f\x7f]/.test(v))
    )
      continue
    if ((unique.get(r.id)?.at ?? 0) < r.at) unique.set(r.id, r)
  }
  return [...unique.values()].sort((a, b) => a.id.localeCompare(b.id))
}
async function get<T>(url: string, key?: string, deadline?: AbortSignal): Promise<T> {
  const timeout = AbortSignal.timeout(10000)
  const res = await fetch(url, {
    headers: key ? { 'X-API-Key': key } : {},
    signal: deadline ? AbortSignal.any([timeout, deadline]) : timeout,
    redirect: 'error',
  })
  if (!res.ok) throw Error('HTTP ' + res.status)
  return await boundedJson(res, 4000000) as T
}
type Sample = {
  value: number
  period?: { datetimeTo?: { utc?: string } }
  flagInfo?: { hasFlags?: boolean }
}
export function historySamples(m: Monitor, sensor: number, samples: Sample[]) {
  return observe(
    m,
    samples
      .filter((r) => !r.flagInfo?.hasFlags && r.period?.datetimeTo?.utc)
      .map((r) => ({
        value: r.value,
        sensorsId: sensor,
        datetime: { utc: r.period!.datetimeTo!.utc! },
      })),
  )
}
export function needsRecentMeasurementCheck(rows: Station[], now: number) {
  return !rows.length || rows.every((r) => !Number.isFinite(r.at) || r.at > now || now - r.at > 3600000)
}
export async function collectStations(
  previous: Station[], key?: string, deadline?: AbortSignal, dataGovKey?: string,
  sites = campuses,
) {
  if (!Array.isArray(previous) || previous.length > 128) throw Error('Invalid previous snapshot')
  const rows: Station[] = [...recent(previous, Date.now())]
  const base = 'https://api.openaq.org/v3/locations'
  let successful = 0,
    openFeeds = 0
  for (const { center, id } of sites) {
    deadline?.throwIfAborted()
    const point = center.lat + ',' + center.lon
    try {
      const readings = community(
        await get<Community[]>('https://data.sensor.community/airrohr/v1/filter/area=' + point + ',25', undefined, deadline),
      )
      const distance = (r: Station) => Math.hypot(r.lat - center.lat,
        (r.lon - center.lon) * Math.cos(center.lat * Math.PI / 180))
      rows.push(...recent(readings, Date.now()).sort((a, b) => distance(a) - distance(b)).slice(0, 28))
      successful++
    } catch {
      console.warn(id, 'community feed unavailable')
    }
    if (!key) continue
    try {
      const { results } = await get<{ results: Monitor[] }>(
        base + '?coordinates=' + point + '&radius=25000&parameters_id=2&limit=1000',
        key, deadline,
      )
      const dist = (m: Monitor) =>
        Math.hypot(
          m.coordinates.latitude - center.lat,
          (m.coordinates.longitude - center.lon) * Math.cos((center.lat * Math.PI) / 180),
        )
      if (!Array.isArray(results) || results.length > 1000) throw Error('Invalid OpenAQ locations')
      const monitors = results
        .filter(
          (m) =>
            !m.isMobile &&
            m.isMonitor &&
            monitorIds(m).length &&
            (!m.datetimeLast || Date.parse(m.datetimeLast.utc) > Date.now() - 86400000),
        )
        .sort((a, b) => dist(a) - dist(b))
        .slice(0, 4)
      successful++
      openFeeds++
      for (const m of monitors) {
        try {
          deadline?.throwIfAborted()
          const latest = (await get<{ results: Latest[] }>(base + '/' + m.id + '/latest', key, deadline)).results
          if (!Array.isArray(latest) || latest.length > 1000) throw Error('Invalid OpenAQ readings')
          const latestRows = observe(m, latest)
          rows.push(...latestRows)
          const sensors = monitorIds(m)
          const sensor = latest.find((r) => sensors.includes(r.sensorsId))?.sensorsId ?? sensors[0]
          // OpenAQ's /latest is not guaranteed to include the newest ingested
          // measurement. Check the bounded 24-hour series only when /latest is
          // missing or older than the app's one-hour evidence window.
          if (sensor && needsRecentMeasurementCheck(latestRows, Date.now())) {
            const to = Date.now()
            const params = new URLSearchParams({
              datetime_from: new Date(to - 86400000).toISOString(),
              datetime_to: new Date(to).toISOString(),
              limit: '1000',
            })
            const feed = await get<{ results: Sample[] }>(
              'https://api.openaq.org/v3/sensors/' + sensor + '/measurements?' + params,
              key, deadline,
            )
            const samples = feed.results
            if (!Array.isArray(samples) || samples.length > 1000) throw Error('Invalid OpenAQ history')
            rows.push(...historySamples(m, sensor, samples))
          }
        } catch {
          console.warn(id, 'monitor unavailable', m.id)
        }
      }
      console.log(id, monitors.length, 'OpenAQ monitors queried')
    } catch {
      console.warn(id, 'OpenAQ unavailable')
    }
  }
  if (dataGovKey) {
    for (const { center, id } of sites) {
      deadline?.throwIfAborted()
      const state = cpcbStates[id]
      if (!state) continue
      try {
        const params = new URLSearchParams({
          'api-key': dataGovKey,
          format: 'json',
          limit: '1000',
          offset: '0',
          'filters[state]': state,
          'filters[pollutant_id]': 'PM2.5',
        })
        const feed = await get<{ records: CpcbRecord[]; status?: string }>(
          'https://api.data.gov.in/resource/3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69?' + params,
          undefined,
          deadline,
        )
        if (feed.status && feed.status !== 'ok') throw Error('CPCB API returned an error')
        if (!Array.isArray(feed.records) || feed.records.length > 1000) throw Error('Invalid CPCB records')
        const distanceKm = (r: Station) => {
          const rad = Math.PI / 180
          const dLat = (r.lat - center.lat) * rad
          const dLon = (r.lon - center.lon) * rad
          const a = Math.sin(dLat / 2) ** 2 +
            Math.cos(center.lat * rad) * Math.cos(r.lat * rad) * Math.sin(dLon / 2) ** 2
          return 12742 * Math.asin(Math.sqrt(a))
        }
        const readings = recent(cpcbRows(feed.records), Date.now())
          .filter((r) => distanceKm(r) <= 25)
          .sort((a, b) => distanceKm(a) - distanceKm(b))
          .slice(0, 12)
        rows.push(...readings)
        successful++
        console.log(id, readings.length, 'nearby CPCB readings queried')
      } catch {
        console.warn(id, 'CPCB feed unavailable')
      }
    }
  }
  deadline?.throwIfAborted()
  if (!successful) throw Error('No feeds reached')
  const output = rolling(rows, Date.now())
  // Preserve coverage across campuses when old and new stations overlap.
  const bounded = campuses.flatMap(({ center }) => output.filter((r) => {
    const nearest = campuses.reduce((a, b) => {
      const distance = (c: typeof center) => Math.hypot(r.lat - c.lat,
        (r.lon - c.lon) * Math.cos(c.lat * Math.PI / 180))
      return distance(a.center) <= distance(b.center) ? a : b
    })
    return nearest.center === center
  }).sort((a, b) => Number(b.source !== 'Sensor.Community') - Number(a.source !== 'Sensor.Community') || b.at - a.at).slice(0, 32))
  console.log(
    output.length,
    'stations within last day, including',
    output.filter((s) => s.source === 'OpenAQ').length,
    'OpenAQ',
  )
  console.log(output.filter((s) => s.source === 'CPCB').length, 'CPCB')
  if (key && !openFeeds)
    console.warn('No OpenAQ feed reached. Check the repository secret and API status.')
  return bounded
}
async function run() {
  const file = 'stations.json'
  if (existsSync(file) && statSync(file).size > 1000000) throw Error('Previous snapshot exceeds size limit')
  const previous: Station[] = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []
  const output = await collectStations(
    previous, process.env.OPENAQ_API_KEY, undefined, process.env.DATA_GOV_API_KEY,
  )
  writeFileSync(file, JSON.stringify(output) + '\n')
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  run().catch((error) => { console.error(error); process.exitCode = 1 })
