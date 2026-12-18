import { ranked, type Reading, type Station } from './stations'
import { quality, stamp, ist, type Ground } from './practice'

// Only attribute a station to a ground when its location meaningfully separates
// the two. Shared regional monitors remain visible in the station map.
export function pairedEvidence(rows: Station[], grounds: Ground[], now: number) {
  const rad = Math.PI / 180
  const [, a, b] = grounds[0], [, c, d] = grounds[1]
  const separation = 6371 * Math.hypot((a - c) * rad, (b - d) * rad * Math.cos((a + c) * rad / 2))
  const margin = Math.min(0.5, separation * 0.6)
  const distances = grounds.map((g) => new Map(ranked(rows, g, now).map((r) => [r.id, r.km])))
  return grounds.map((g, i) => evidence(rows.filter((r) => {
    const near = distances[i].get(r.id) ?? Infinity
    const far = distances[1 - i].get(r.id) ?? Infinity
    return near <= 5 && far - near >= margin && near <= far / 2
  }), g, now))
}

export function evidence(rows: Station[], ground: Ground, now: number) {
  const candidates = ranked(rows, ground, now)
  const eligible = candidates.filter((r) => quality(r, now) === 'Recent & nearby')
  const first = eligible[0]
  const used: Reading[] = []
  for (const r of eligible) {
    if (
      r.source !== first.source ||
      Math.abs(stamp(r.time) - stamp(first.time)) > 1800000 ||
      used.some((x) => x.id === r.id)
    )
      continue
    used.push(r)
    if (used.length === 4) break
  }
  if (!used.length) return { used, conflict: false, estimate: null }
  const values = used.map((r) => r.pm).sort((a, b) => a - b)
  const median =
    (values[Math.floor(values.length / 2)] + values[Math.floor((values.length - 1) / 2)]) / 2
  const tolerance = Math.max(10, median * 0.3)
  const conflict = values[values.length - 1] - values[0] > tolerance
  let sum = 0,
    total = 0
  for (const r of used) {
    const age = (now - stamp(r.time)) / 3600000
    const weight = 1 / ((1 + r.km) * (1 + age) * (1 + Math.abs(r.pm - median) / tolerance))
    sum += r.pm * weight
    total += weight
  }
  // Conservative time and distance ensure every contributor is eligible at practice start.
  const estimate = {
    ...first,
    pm: Math.round((10 * sum) / total) / 10,
    km: Math.max(...used.map((r) => r.km)),
    time: ist(Math.min(...used.map((r) => stamp(r.time)))),
  }
  return { used, conflict, estimate }
}
export function distinctEvidence(a: ReturnType<typeof evidence>, b: ReturnType<typeof evidence>) {
  if (
    a.conflict ||
    b.conflict ||
    !a.estimate ||
    !b.estimate ||
    a.estimate.source !== b.estimate.source
  )
    return false
  const all = [...a.used, ...b.used]
  const times = all.map((r) => stamp(r.time))
  return (
    new Set(all.map((r) => r.id)).size === all.length &&
    Math.max(...times) - Math.min(...times) <= 1800000
  )
}

export function trend(samples: [number, number][], now: number) {
  const buckets = new Map<number, [number, number]>()
  for (const [at, value] of samples) {
    if (
      !Number.isFinite(at) ||
      !Number.isFinite(value) ||
      value < 0 ||
      at > now ||
      at <= now - 86400000
    )
      continue
    const i = 23 - Math.floor((now - at) / 3600000)
    if ((buckets.get(i)?.[0] ?? 0) < at) buckets.set(i, [at, value])
  }
  const points = Array.from({ length: 24 }, (_, i) => buckets.get(i))
  const available = points.filter((p) => p !== undefined)
  const first = available[0],
    last = available.at(-1)
  const delta =
    first &&
    last &&
    available.length >= 3 &&
    last[0] - first[0] >= 2 * 3600000 &&
    now - last[0] <= 2 * 3600000
      ? Math.round((last[1] - first[1]) * 10) / 10
      : null
  return { points, delta, first, last, count: available.length }
}
