import { writeFileSync, readFileSync, existsSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { campuses } from '../src/core/campuses.ts'
import type { Station } from '../src/core/stations.ts'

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
  return rows
    .filter((r) => Number(r.location.indoor) === 0 && r.sensor.sensor_type.name === 'SDS011')
    .map((r) => {
      const value = r.sensordatavalues.find((v) => v.value_type === 'P2')?.value
      return {
        id: 'sc-' + r.sensor.id,
        name: 'SDS011 #' + r.sensor.id,
        provider: 'Community sensor',
        source: 'Sensor.Community',
        lat: parseFloat(r.location.latitude),
        lon: parseFloat(r.location.longitude),
        at: Date.parse(r.timestamp.replace(' ', 'T') + 'Z'),
        pm: value?.trim() ? Number(value) : NaN,
      }
    })
}
// Multiple refreshes of one observation do not create extra points.
export function rolling(rows: Station[], now: number) {
  const latest = recent(rows, now)
  return latest.map((s) => {
    const samples = new Map<number, number>()
    for (const row of rows) {
      if (row.id !== s.id) continue
      for (const [at, pm] of [...(row.history ?? []), [row.at, row.pm]]) {
        if (
          Number.isFinite(at) &&
          at <= s.at &&
          at > now - 86400000 &&
          Number.isFinite(pm) &&
          pm >= 0
        )
          samples.set(at, pm)
      }
    }
    return { ...s, history: [...samples].sort((a, b) => a[0] - b[0]).slice(-96) }
  })
}
export function recent(rows: Station[], now: number) {
  const unique = new Map<string, Station>()
  for (const r of rows) {
    if (
      !Number.isFinite(r.pm) ||
      r.pm < 0 ||
      !Number.isFinite(r.at) ||
      r.at > now ||
      now - r.at > 86400000 ||
      !Number.isFinite(r.lat) ||
      !Number.isFinite(r.lon) ||
      !r.provider ||
      !r.name
    )
      continue
    if ((unique.get(r.id)?.at ?? 0) < r.at) unique.set(r.id, r)
  }
  return [...unique.values()].sort((a, b) => a.id.localeCompare(b.id))
}
async function get(url: string, key?: string) {
  const res = await fetch(url, {
    headers: key ? { 'X-API-Key': key } : {},
    signal: AbortSignal.timeout(10000),
    redirect: 'error',
  })
  if (!res.ok) throw Error('HTTP ' + res.status)
  return res.json()
}
async function run() {
  const file = 'stations.json'
  const rows: Station[] = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []
  const key = process.env.OPENAQ_API_KEY
  const base = 'https://api.openaq.org/v3/locations'
  let successful = 0,
    openFeeds = 0
  for (const { center, id } of campuses) {
    const point = center.lat + ',' + center.lon
    try {
      const readings = community(
        await get('https://data.sensor.community/airrohr/v1/filter/area=' + point + ',25'),
      )
      rows.push(...readings)
      successful++
    } catch {
      console.warn(id, 'community feed unavailable')
    }
    if (!key) continue
    try {
      const { results }: { results: Monitor[] } = await get(
        base + '?coordinates=' + point + '&radius=25000&parameters_id=2&limit=1000',
        key,
      )
      const dist = (m: Monitor) =>
        Math.hypot(
          m.coordinates.latitude - center.lat,
          (m.coordinates.longitude - center.lon) * Math.cos((center.lat * Math.PI) / 180),
        )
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
          rows.push(...observe(m, (await get(base + '/' + m.id + '/latest', key)).results))
        } catch {
          console.warn(id, 'monitor unavailable', m.id)
        }
      }
      console.log(id, monitors.length, 'OpenAQ monitors queried')
    } catch (e) {
      console.warn(id, 'OpenAQ unavailable', e instanceof Error ? e.message : '')
    }
  }
  if (!successful) throw Error('No feeds reached')
  const output = rolling(rows, Date.now())
  console.log(
    output.length,
    'stations within last day, including',
    output.filter((s) => s.source === 'OpenAQ').length,
    'OpenAQ',
  )
  writeFileSync(file, JSON.stringify(output) + '\n')
  if (key && !openFeeds)
    console.warn('No OpenAQ feed reached. Check the repository secret and API status.')
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await run()
