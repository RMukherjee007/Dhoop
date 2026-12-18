import { expect, it } from 'vitest'
import { campuses } from '../src/core/campuses'
import { fieldPoints, frame, monitors } from '../src/core/fieldMap'
import { merge, stamp } from '../src/core/practice'
import { outlook, practiceHour } from '../src/core/recommend'
const time = '2026-12-19T12:00'
const now = stamp(time)
const [hour] = merge(
  { time: [time], pm2_5: [18], us_aqi: [79] },
  { time: [time], weather_code: [45], visibility: [700] },
)
it('uses reported fog codes separately from poor visibility', () => {
  expect(outlook(hour).flags).toEqual(['Visibility below 1 km', 'Fog forecast'])
  expect(outlook({ ...hour, code: 3 }).flags).toEqual(['Visibility below 1 km'])
  expect(outlook({ ...hour, code: 48, visibility: 3000 }).weather).toBe('Fog')
})
it('prefers an hour with complete checks over missing data, fog, rain or storms', () => {
  const clear = { ...hour, code: 1, visibility: 3500, pm: 19 }
  const others = [null, 45, 61, 71, 95].map((code) => ({ ...hour, code, visibility: 2000 }))
  expect(practiceHour([...others, clear])).toBe(clear)
  expect(outlook(others[0]).missing).toBe(true)
})
it.each(campuses)('places both grounds and filters monitor coverage at $name', (site) => {
  const points = fieldPoints(site)
  const { place } = frame(points, 255, 202)
  const [a, b] = points.map(place)
  for (const p of [a, b]) {
    expect(p.left).toBeGreaterThan(30)
    expect(p.left).toBeLessThan(225)
    expect(p.top).toBeGreaterThan(30)
    expect(p.top).toBeLessThan(172)
  }
  expect(Math.hypot(a.left - b.left, a.top - b.top)).toBeGreaterThan(40)
  const sensor = {
    id: 'test',
    name: 'Monitor',
    provider: 'provider',
    source: 'OpenAQ' as const,
    ...site.center,
    at: now,
    pm: 10,
  }
  expect(
    monitors(site, [sensor, { ...sensor, at: now - 90000000 }, { ...sensor, lon: 1 }], now),
  ).toHaveLength(1)
})
