import { it, expect } from 'vitest'
import {
  best,
  compareReports,
  merge,
  stamp,
  windows,
  grounds,
  sunlight,
  ist,
} from '../src/core/practice'
import { campuses } from '../src/core/campuses'
const t = '2026-12-19T08:00'
const now = stamp(t)
const a = { time: t, pm: 24, km: 1, name: 'North' }
const b = { ...a, name: 'South', pm: 31 }
it('aligns hourly forecasts by IST and skips missing pollution', () => {
  const rows = merge(
    { time: [t, '2026-12-19T09:00', '2026-12-19T10:00'], pm2_5: [3, 1, NaN] },
    { time: ['2026-12-19T09:00'], cloud_cover: [80] },
  )
  expect(rows).toHaveLength(2)
  expect(rows[0].cloud).toBeNull()
  expect(best(rows).cloud).toBe(80)
  expect(windows(rows, now + 1)).toEqual([rows[1]])
  expect(ist(now)).toBe(t)
})
it('only compares distinct contemporary nearby reports', () => {
  expect(compareReports([a, b], now)).toBe(0)
  for (const patch of [
    { km: 6 },
    { name: 'north' },
    { time: '2026-12-19T07:25' },
    { time: '2026-12-19T08:01' },
    { pm: 24 },
  ])
    expect(compareReports([a, { ...b, ...patch }], now)).toBeNull()
  expect(compareReports([a, b], now + 3600001)).toBeNull()
  expect(compareReports([null, b], now)).toBeNull()
})
it('supports both grounds at every campus in daylight', () => {
  for (const site of campuses) {
    expect(grounds[site.id]).toHaveLength(2)
    for (const g of grounds[site.id]) expect(sunlight(g, t, site, [])).toBe(100)
  }
})
