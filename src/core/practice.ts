import { getPosition } from 'suncalc'
import type { Site } from './campuses'
import { local, type Building, type Point } from './geo'
import { covers, project } from './shadow'
import { boundedJson } from './boundedJson'

// Approximate centres from OSM ways. Confirm access and pitch availability locally.
export type Ground = [name: string, lat: number, lon: number, way: number]
export const grounds: Record<Site['id'], Ground[]> = {
  'iit-delhi': [
    ['Cricket ground', 28.54423, 77.18894, 358705664],
    ['Athletics infield', 28.54363, 77.1903, 358765528],
  ],
  'iit-bombay': [
    ['Cricket ground', 19.13454, 72.91227, 723515098],
    ['KV Ground', 19.12917, 72.91779, 556314751],
  ],
  'iit-kanpur': [
    ['PE Ground', 26.5092, 80.23355, 152930182],
    ['Auditorium Grounds', 26.51253, 80.23582, 343518264],
  ],
  'iit-kharagpur': [
    ['TATA Sports Complex', 22.31604, 87.3086, 133649385],
    ['MG Ground', 22.31336, 87.31774, 1492008828],
  ],
}
export type Hour = {
  time: string
  pm: number
  aqi: number | null
  temp: number | null
  cloud: number | null
  code?: number | null
  visibility: number | null
}
type Feed = {
  time: string[]
  pm2_5?: number[]
  us_aqi?: number[]
  apparent_temperature?: number[]
  cloud_cover?: number[]
  weather_code?: number[]
  visibility?: number[]
}
const num = (n: number | undefined, min = 0) =>
  typeof n === 'number' && Number.isFinite(n) && n >= min ? n : null
export function merge(air: Feed, weather?: Feed) {
  const rows: Hour[] = []
  air.time.forEach((time, i) => {
    if (typeof time !== 'string' || !/^20\d\d-\d\d-\d\dT\d\d:\d\d$/.test(time) ||
        !Number.isFinite(stamp(time))) return
    const pm = num(air.pm2_5?.[i])
    if (pm === null || pm > 5000) return
    const j = weather?.time.indexOf(time) ?? -1
    rows.push({
      time,
      pm,
      aqi: num(air.us_aqi?.[i]),
      temp: num(weather?.apparent_temperature?.[j], -100),
      cloud: (num(weather?.cloud_cover?.[j]) ?? 101) <= 100 ? num(weather?.cloud_cover?.[j]) : null,
      code: num(weather?.weather_code?.[j]),
      visibility: num(weather?.visibility?.[j]),
    })
  })
  return rows
}
export const ist = (ms: number) => new Date(ms + 19800000).toISOString().slice(0, 16)
export const stamp = (t: string) => Date.parse(t + '+05:30')
export function windows(rows: Hour[], now: number) {
  return rows.filter(
    (r) => stamp(r.time) >= now && r.time.slice(11, 13) >= '08' && r.time.slice(11, 13) <= '16',
  )
}
// Rank by particulate concentration, breaking ties by clearer skies then time.
export function best(rows: Hour[]) {
  return [...rows].sort(
    (a, b) => a.pm - b.pm || (a.cloud ?? 101) - (b.cloud ?? 101) || a.time.localeCompare(b.time),
  )[0]
}
export type Report = { name: string; km: number; pm: number; time: string }
export function quality(r: Report, now: number) {
  const age = now - stamp(r.time)
  if (
    !Number.isFinite(age) ||
    age < 0 ||
    !r.name.trim() ||
    num(r.pm) === null ||
    num(r.km) === null
  )
    return 'Invalid'
  if (age > 3600000) return 'Older than 1 h'
  if (r.km > 5) return 'Beyond 5 km'
  return 'Recent & nearby'
}
export function compareReports(reports: (Report | null)[], now: number) {
  const [a, b] = reports
  if (
    !a ||
    !b ||
    quality(a, now) !== 'Recent & nearby' ||
    quality(b, now) !== 'Recent & nearby' ||
    Math.abs(stamp(a.time) - stamp(b.time)) > 1800000 ||
    a.pm === b.pm ||
    a.name.trim().toLowerCase() === b.name.trim().toLowerCase()
  )
    return null
  return a.pm < b.pm ? 0 : 1
}
export function sunlight(g: Ground, time: string, site: Site, buildings: Building[]) {
  const [, lat, lon] = g
  const [x, y] = local(lat, lon, site.center)
  const sun = getPosition(new Date(stamp(time) + 1800000), lat, lon)
  if (sun.altitude <= 0) return 0
  const pts: Point[] = [
    [x, y],
    [x + 20, y],
    [x - 20, y],
    [x, y + 20],
    [x, y - 20],
  ]
  const shadows = buildings.map((b) => project(b, sun)).filter((s) => s !== null)
  return pts.filter((p) => !shadows.some((s) => covers(p, s))).length * 20
}

export type Forecast = { rows: Hour[]; fetched: number }
const pending = new Map<string, Promise<Forecast>>()
function validCachedHour(row: Hour) {
  return row && typeof row.time === 'string' && /^20\d\d-\d\d-\d\dT\d\d:\d\d$/.test(row.time) &&
    Number.isFinite(stamp(row.time)) && Number.isFinite(row.pm) && row.pm >= 0 && row.pm <= 5000 &&
    [row.aqi, row.temp, row.cloud, row.code, row.visibility].every((v) =>
      v == null || (typeof v === 'number' && Number.isFinite(v)))
}
export function forecast(site: Site) {
  const key = 'dhoop-air-v3-' + site.id
  try {
    const cache = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (
      cache &&
      Array.isArray(cache.rows) && cache.rows.length <= 200 && cache.rows.every(validCachedHour) &&
      Date.now() >= cache.fetched &&
      Date.now() - cache.fetched < 3600000
    )
      return Promise.resolve(cache as Forecast)
  } catch {
    /* Private browsing */
  }
  const active = pending.get(key)
  if (active) return active
  const query =
    '?latitude=' +
    site.center.lat +
    '&longitude=' +
    site.center.lon +
    '&timezone=Asia%2FKolkata&forecast_days=2&hourly='
  async function feed(endpoint: string, fields: string): Promise<Feed> {
    const response = await fetch('https://' + endpoint + query + fields, {
      signal: AbortSignal.timeout(10000),
      referrerPolicy: 'no-referrer',
    })
    if (!response.ok) throw Error('Forecast unavailable')
    const data = await boundedJson(response, 1000000) as { hourly?: Feed }
    if (!data?.hourly || !Array.isArray(data.hourly.time) || data.hourly.time.length > 200)
      throw Error('Invalid forecast')
    return data.hourly
  }
  const request = Promise.all([
    feed('air-quality-api.open-meteo.com/v1/air-quality', 'pm2_5,us_aqi&past_days=1'),
    feed(
      'api.open-meteo.com/v1/forecast',
      'apparent_temperature,cloud_cover,visibility,weather_code',
    ).catch(() => undefined),
  ])
    .then(([air, weather]) => {
      const rows = merge(air, weather)
      if (!windows(rows, Date.now()).length) throw Error('No upcoming data')
      const result = { rows, fetched: Date.now() }
      try {
        localStorage.setItem(key, JSON.stringify(result))
      } catch {
        /* Cache optional */
      }
      return result
    })
    .finally(() => pending.delete(key))
  pending.set(key, request)
  return request
}
