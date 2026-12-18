import { local, type Point } from './geo'
import type { Site } from './campuses'
import { grounds } from './practice'
import { nearest, type Station } from './stations'

// North up, equal scales on both axes. Leave a margin for touch targets.
export function frame(points: Point[], width: number, height: number) {
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1])
  const left = Math.min(...xs),
    right = Math.max(...xs),
    bottom = Math.min(...ys),
    top = Math.max(...ys)
  const scale = Math.min(
    (width - 84) / Math.max(120, right - left),
    (height - 84) / Math.max(120, top - bottom),
  )
  const dx = width / 2 - (scale * (left + right)) / 2,
    dy = height / 2 + (scale * (top + bottom)) / 2
  return {
    scale,
    dx,
    dy,
    place: ([x, y]: Point) => ({ left: dx + scale * x, top: dy - scale * y }),
  }
}

export function fieldPoints(site: Site) {
  return grounds[site.id].map(([, lat, lon]) => local(lat, lon, site.center))
}
export function monitors(site: Site, rows: Station[], now: number) {
  return rows
    .flatMap((s) => {
      const readings = grounds[site.id].map((g) => nearest([s], g, now))
      if (!readings.some(Boolean)) return []
      const km = readings.map((r) => r?.km ?? Infinity)
      return [{ station: s, point: local(s.lat, s.lon, site.center), km }]
    })
    .sort((a, b) => Math.min(...a.km) - Math.min(...b.km))
}
