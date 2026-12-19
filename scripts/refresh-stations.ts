import { writeFileSync, readFileSync, existsSync, statSync } from 'node:fs'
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
      !r || typeof r.id !== 'string' || !/^(aq|sc)-\d{1,20}$/.test(r.id) ||
      !['OpenAQ', 'Sensor.Community'].includes(r.source) ||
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
export async function collectStations(previous: Station[], key?: string, deadline?: AbortSignal) {
  if (!Array.isArray(previous) || previous.length > 128) throw Error('Invalid previous snapshot')
  const rows: Station[] = [...recent(previous, Date.now())]
  const base = 'https://api.openaq.org/v3/locations'
  let successful = 0,
    openFeeds = 0
  for (const { center, id } of campuses) {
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
  }).sort((a, b) => Number(b.source === 'OpenAQ') - Number(a.source === 'OpenAQ') || b.at - a.at).slice(0, 32))
  console.log(
    output.length,
    'stations within last day, including',
    output.filter((s) => s.source === 'OpenAQ').length,
    'OpenAQ',
  )
  if (key && !openFeeds)
    console.warn('No OpenAQ feed reached. Check the repository secret and API status.')
  return bounded
}
async function run() {
  const file = 'stations.json'
  if (existsSync(file) && statSync(file).size > 1000000) throw Error('Previous snapshot exceeds size limit')
  const previous: Station[] = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []
  const output = await collectStations(previous, process.env.OPENAQ_API_KEY)
  writeFileSync(file, JSON.stringify(output) + '\n')
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  run().catch((error) => { console.error(error); process.exitCode = 1 })
