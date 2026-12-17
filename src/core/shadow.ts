import { inFootprint, inside, type Building, type Point, type Ring } from './geo.ts'
import { shadowVector, type sunAt } from './sun.ts'

export type Shadow = {
  building: Building
  roof: Ring[]
  walls: Ring[]
  bounds: [number, number, number, number]
}

export function project(building: Building, sun: ReturnType<typeof sunAt>): Shadow | null {
  const d = shadowVector(building.height, sun)
  if (!d) return null
  const [dx, dy] = d
  const walls: Ring[] = []
  let left = Infinity,
    right = -Infinity,
    bottom = Infinity,
    top = -Infinity
  const roof = building.rings.map((ring) => {
    const shifted = ring.map(([x, y]): Point => {
      left = Math.min(left, x, x + dx)
      right = Math.max(right, x, x + dx)
      bottom = Math.min(bottom, y, y + dy)
      top = Math.max(top, y, y + dy)
      return [x + dx, y + dy]
    })
    // Keep the same winding on every swept wall for SVG nonzero fill.
    ring.forEach(([x, y], i) => {
      const j = (i + 1) % ring.length
      const wall = [ring[i], ring[j], shifted[j], shifted[i]]
      const cross = (ring[j][0] - x) * dy - (ring[j][1] - y) * dx
      if (cross) walls.push(cross > 0 ? wall : wall.reverse())
    })
    return shifted
  })
  return { building, roof, walls, bounds: [left, bottom, right, top] }
}

export function covers(point: Point, shadow: Shadow) {
  const [x, y] = point,
    [l, b, r, t] = shadow.bounds
  if (x < l || x > r || y < b || y > t) return false
  return (
    inFootprint(point, shadow.building.rings) ||
    inFootprint(point, shadow.roof) ||
    shadow.walls.some((w) => inside(point, w))
  )
}

export function lightAt(point: Point, shadows: (Shadow | null)[]) {
  for (const shade of shadows) {
    if (!shade) return 'Night'
    if (inFootprint(point, shade.building.rings)) return 'Building'
  }
  return shadows.some((s) => s && covers(point, s)) ? 'In shade' : 'In sunlight'
}
