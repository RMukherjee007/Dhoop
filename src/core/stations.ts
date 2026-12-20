import { confidence } from './recommend'
import type { Ground, Report } from './practice'
import { ist, quality, stamp } from './practice'
import { freshSnapshot, type AirBackend } from './airBackend'
import { boundedJson } from './boundedJson'
export type Station = {
  pipeline?: 'dynamodb' | 'direct' | 'previous'
  id: string
  name: string
  source: 'OpenAQ' | 'Sensor.Community' | 'CPCB'
  provider: string
  lat: number
  lon: number
  pm: number
  history?: [number, number][]
  at: number
}
export type Reading = Report & Pick<Station, 'id' | 'provider' | 'source'>
export function valid(s: Station, now: number) {
  return (
    s &&
    ['OpenAQ', 'Sensor.Community', 'CPCB'].includes(s.source) &&
    [s.id, s.name, s.provider].every((v) => typeof v === 'string' && v.trim() && v.length <= 180) &&
    Number.isFinite(s.lat) &&
    Number.isFinite(s.lon) &&
    Math.abs(s.lat) <= 90 &&
    Math.abs(s.lon) <= 180 &&
    Number.isFinite(s.pm) &&
    s.pm >= 0 && s.pm <= 5000 &&
    Number.isFinite(s.at) &&
    s.at <= now &&
    now - s.at <= 86400000
  )
}
// Treat public snapshots as untrusted JSON before rendering their histories.
export function parseStations(value: unknown, now: number): Station[] | null {
  if (!Array.isArray(value) || value.length > 128) return null
  const unique = new Map<string, Station>()
  for (const item of value) {
    if (!item || typeof item !== 'object' || !valid(item as Station, now)) continue
    const s = item as Station
    const history: [number, number][] = Array.isArray(s.history)
      ? s.history.slice(-96).filter((p): p is [number, number] =>
          Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) &&
          Number.isFinite(p[1]) && p[1] >= 0 && p[1] <= 5000 && p[0] <= s.at && p[0] > now - 86400000,
        )
      : []
    if (!history.some(([at]) => at === s.at)) history.push([s.at, s.pm])
    history.sort((a, b) => a[0] - b[0])
    const previous = unique.get(s.id)
    if (!previous || previous.at < s.at) unique.set(s.id, { ...s, history: history.slice(-96) })
  }
  return [...unique.values()]
}
export function ranked(stations: Station[], [, lat, lon]: Ground, now: number): Reading[] {
  const nearby: Reading[] = []
  for (const s of stations) {
    if (!valid(s, now)) continue
    const rad = Math.PI / 180
    const km =
      12742 *
      Math.asin(
        Math.sqrt(
          Math.sin(((s.lat - lat) * rad) / 2) ** 2 +
            Math.cos(lat * rad) * Math.cos(s.lat * rad) * Math.sin(((s.lon - lon) * rad) / 2) ** 2,
        ),
      )
    if (km <= 25) nearby.push({ ...s, time: ist(s.at), km })
  }
  // Prefer usable local observations. A weak reading remains visible as context.
  const rank = (r: Reading) =>
    quality(r, now) === 'Recent & nearby' ? 0 : now - stamp(r.time) <= 3600000 ? 1 : 2
  return nearby.sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (confidence(b, now)?.score ?? 0) - (confidence(a, now)?.score ?? 0) ||
      a.km - b.km ||
      stamp(b.time) - stamp(a.time),
  )
}
export function nearest(stations: Station[], g: Ground, now: number): Reading | null {
  return ranked(stations, g, now)[0] ?? null
}
export function hasFreshNearby(stations: Station[], g: Ground, now: number) {
  return ranked(stations, g, now).some((r) => quality(r, now) === 'Recent & nearby')
}
async function readFeed() {
  const backend = import.meta.env.VITE_AIR_BACKEND as AirBackend | null
  if (backend) {
    try {
      const response = await fetch(
        backend.url + '/rest/campus_air?select=stations,refreshed&id=eq.1',
        { headers: { apikey: backend.key }, signal: AbortSignal.timeout(6500), redirect: 'error' },
      )
      if (response.ok) {
        const result = await boundedJson(response, 1000000)
        const snapshot = Array.isArray(result) ? result[0] : null
        if (freshSnapshot(snapshot, Date.now())) {
          const rows = parseStations(snapshot.stations, Date.now())
          if (rows?.length) return rows
        }
      }
    } catch {
      /* Cold start, offline or missed update. Use the public copy. */
    }
  }
  const res = await fetch(
    'https://raw.githubusercontent.com/RMukherjee007/Dhoop/station-data/stations.json',
    { signal: AbortSignal.timeout(7000), referrerPolicy: 'no-referrer' },
  )
  if (!res.ok) throw Error('Unavailable')
  const rows = parseStations(await boundedJson(res, 1000000), Date.now())
  if (!rows) throw Error('Invalid snapshot')
  return rows as Station[]
}
let cached: Promise<Station[]> | undefined
let expires = 0
export function loadStations() {
  if (!cached || Date.now() >= expires) {
    expires = Date.now() + 900000
    cached = readFeed().catch(() => {
      expires = Date.now() + 60000
      return []
    })
  }
  return cached
}
