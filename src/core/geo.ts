export type Point = [east: number, north: number]
export type Ring = Point[]
export type Building = {
  id: number
  name?: string
  rings: Ring[]
  height: number
  source: 'mapped' | 'levels' | 'assumed'
}
export type Campus = {
  buildings: Building[]
  roads: { kind: string; points: Ring }[]
}

import { campuses } from './campuses.ts'
export const center = campuses[0].center
export const rad = Math.PI / 180
const m = 6371000 * rad
export function local(lat: number, lon: number, origin = center): Point {
  return [
    +((lon - origin.lon) * m * Math.cos(origin.lat * rad)).toFixed(2),
    +((lat - origin.lat) * m).toFixed(2),
  ]
}

export function buildingHeight(tags: Record<string, string>): Pick<Building, 'height' | 'source'> {
  const match = tags.height?.trim().match(/^([0-9.]+)\s*(m|ft|')?$/i)
  if (match && Number(match[1]) > 0) {
    const feet = match[2] && match[2].toLowerCase() !== 'm'
    return { height: Number(match[1]) * (feet ? 0.3048 : 1), source: 'mapped' }
  }
  const floors = Number(tags['building:levels'])
  if (floors > 0 && Number.isFinite(floors)) return { height: floors * 3, source: 'levels' }
  return { height: tags.building === 'shed' ? 3 : 9, source: 'assumed' }
}

export function inside([x, y]: Point, ring: Ring) {
  let hit = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i],
      [bx, by] = ring[j]
    if (ay > y !== by > y && x < ax + ((bx - ax) * (y - ay)) / (by - ay)) hit = !hit
  }
  return hit
}

export function inFootprint(point: Point, rings: Ring[]) {
  return rings.reduce((hit, ring) => hit !== inside(point, ring), false)
}
