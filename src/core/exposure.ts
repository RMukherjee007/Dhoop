import { center, type Building, type Point } from './geo.ts'
import { type Edge } from './graph.ts'
import { project, covers, type Shadow } from './shadow.ts'
import { start, end, step, sunAt } from './sun.ts'

export const slots = (end + 30 - start) / step + 1

export function samples(a: Point, b: Point, spacing = 1): Point[] {
  const n = Math.max(1, Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) / spacing))
  return Array.from({ length: n }, (_, i) => {
    const f = (i + 0.5) / n
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]
  })
}

// Small spatial buckets avoid testing every point against every building.
const cell = (v: number) => Math.floor(v / 25)
const bucket = (x: number, y: number) => x * 10000 + y
export function exposureTable(
  edges: Edge[],
  points: Map<number, Point>,
  buildings: Building[],
  spacing = 1,
  origin = center,
) {
  const table = new Uint8Array(edges.length * slots)
  const segments = edges.map((e) =>
    e.covered ? [] : samples(points.get(e.a)!, points.get(e.b)!, spacing),
  )
  for (let slot = 0; slot < slots; slot++) {
    const sun = sunAt(start + slot * step, origin)
    if (sun.altitude <= 0) continue
    const grid = new Map<number, Shadow[]>()
    for (const b of buildings) {
      const s = project(b, sun)!
      const [l, d, r, u] = s.bounds.map(cell)
      for (let x = l; x <= r; x++)
        for (let y = d; y <= u; y++) {
          const key = bucket(x, y)
          if (!grid.has(key)) grid.set(key, [])
          grid.get(key)!.push(s)
        }
    }
    segments.forEach((pts, i) => {
      if (!pts.length) return
      let count = 0
      for (const p of pts) {
        const near = grid.get(bucket(cell(p[0]), cell(p[1])))
        if (!near?.some((s) => covers(p, s))) count++
      }
      table[i * slots + slot] = Math.round((255 * count) / pts.length)
    })
  }
  return table
}
