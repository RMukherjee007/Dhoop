import { confidence } from './recommend'
import type { Ground, Report } from './practice'
import { ist, quality, stamp } from './practice'
export type Station = {
  id: string
  name: string
  source: 'OpenAQ' | 'Sensor.Community'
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
    ['OpenAQ', 'Sensor.Community'].includes(s.source) &&
    [s.id, s.name, s.provider].every((v) => typeof v === 'string' && v.trim() && v.length <= 180) &&
    Number.isFinite(s.lat) &&
    Number.isFinite(s.lon) &&
    Math.abs(s.lat) <= 90 &&
    Math.abs(s.lon) <= 180 &&
    Number.isFinite(s.pm) &&
    s.pm >= 0 &&
    Number.isFinite(s.at) &&
    s.at <= now &&
    now - s.at <= 86400000
  )
}
export function nearest(stations: Station[], [, lat, lon]: Ground, now: number): Reading | null {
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
  return (
    nearby.sort(
      (a, b) =>
        rank(a) - rank(b) ||
        (confidence(b, now)?.score ?? 0) - (confidence(a, now)?.score ?? 0) ||
        a.km - b.km ||
        stamp(b.time) - stamp(a.time),
    )[0] ?? null
  )
}
let cached: Promise<Station[]> | undefined
let expires = 0
export function loadStations() {
  if (!cached || Date.now() >= expires) {
    expires = Date.now() + 900000
    cached = fetch(
      'https://raw.githubusercontent.com/RMukherjee007/Dhoop/station-data/stations.json',
      { signal: AbortSignal.timeout(7000), referrerPolicy: 'no-referrer' },
    )
      .then(async (res) => {
        if (!res.ok) throw Error('Unavailable')
        const rows = await res.json()
        if (!Array.isArray(rows)) throw Error('Invalid station snapshot')
        return rows as Station[]
      })
      .catch(() => {
        expires = Date.now() + 60000
        return []
      })
  }
  return cached
}
