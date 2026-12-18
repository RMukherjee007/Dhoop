import { getPosition } from 'suncalc'
import { center, rad, type Point } from './geo.ts'

export const day = '2026-12-19'
export const start = 9 * 60
export const end = 15 * 60 + 30
export const step = 5
export const clock = (t: number) =>
  (Math.floor(t / 60) % 12 || 12) + ':' + String(t % 60).padStart(2, '0')
export const meridiem = (t: number) => (t < 720 ? 'AM' : 'PM')
export const instant = (minute: number) =>
  new Date(Date.parse(day + 'T00:00:00+05:30') + minute * 60_000)

export function sunAt(minute: number, origin = center) {
  // SunCalc 2 returns degrees, clockwise from north for azimuth.
  return getPosition(instant(minute), origin.lat, origin.lon)
}

export function shadowVector(
  height: number,
  { altitude, azimuth }: ReturnType<typeof sunAt>,
): Point | null {
  if (altitude <= 0) return null
  const length = height / Math.tan(altitude * rad)
  return [-length * Math.sin(azimuth * rad), -length * Math.cos(azimuth * rad)]
}
