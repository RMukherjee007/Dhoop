import { it, expect } from 'vitest'
import { confidence, groundChoice, practiceHour, caution } from '../src/core/recommend'
import { grounds, stamp, type Hour } from '../src/core/practice'
import { campuses } from '../src/core/campuses'
import { nearest, type Station } from '../src/core/stations'
const time = '2026-12-19T09:00'
const now = stamp(time) - 600000
const a = { name: 'North', km: 1, time: '2026-12-19T08:40', pm: 20 }
const b = { ...a, name: 'South', pm: 10 }
const hour: Hour = { time, aqi: 70, pm: 12, cloud: 20, temp: 14, visibility: 9000 }
it('scores proximity and age independently and caps weak reports', () => {
  expect(confidence(null, now)).toBeNull()
  expect(confidence(a, now)?.score).toBe(91)
  expect(confidence({ ...a, km: 5.1 }, now)?.label).toBe('Low')
  expect(confidence({ ...a, km: 4 }, now)?.label).toBe('Moderate')
  expect(confidence(a, now + 3600000)?.label).toBe('Low')
})
it('avoids known fog or AQI cautions before minimizing PM2.5', () => {
  const fog = { ...hour, pm: 5, visibility: 500 }
  const smog = { ...hour, pm: 8, aqi: 150 }
  expect(practiceHour([fog, smog, hour])).toBe(hour)
  expect(caution(practiceHour([fog, smog]))).toBe(true)
  expect(practiceHour([])).toBeUndefined()
})
it('uses comparable readings only within their freshness window', () => {
  expect(groundChoice(hour, [100, 60], [a, b], true, now).index).toBe(1)
  expect(groundChoice(hour, [100, 60], [a, b], false, now).index).toBe(0)
  expect(
    groundChoice({ ...hour, time: '2026-12-20T09:00' }, [80, 80], [a, b], true, now).index,
  ).toBeNull()
  expect(groundChoice(hour, [80, 80], [a, { ...b, km: 9 }], true, now).reason).toContain(
    'monitoring',
  )
  expect(groundChoice(hour, [80, 80], [a, a], false, now).index).toBeNull()
})
it.each(campuses)('selects fresh evidence over a stale station at $name', (site) => {
  const g = grounds[site.id][0]
  const s: Station = {
    id: 'test',
    name: 'station',
    source: 'OpenAQ',
    provider: 'test',
    lat: g[1],
    lon: g[2],
    pm: 10,
    at: now - 3500000,
  }
  const fresh = { ...s, lat: s.lat + 0.01, id: 'new', at: now }
  expect(nearest([s, fresh], g, now)?.id).toBe('new')
  expect(groundChoice(hour, [60, 80], [null, null], false, now).index).toBe(1)
})

it('uses distance only as a practical tie break', () => {
  const near = { origin: 'Library', distances: [200, 350] }
  expect(groundChoice(hour, [100, 100], [a, a], false, now, near).index).toBe(0)
  expect(groundChoice(hour, [100, 100], [a, b], true, now, near).index).toBe(1)
  expect(
    groundChoice(hour, [100, 100], [null, null], false, now, { ...near, distances: [200, 210] })
      .index,
  ).toBeNull()
})
