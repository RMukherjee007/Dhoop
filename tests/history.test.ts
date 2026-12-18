import { expect, it } from 'vitest'
import { campuses } from '../src/core/campuses'
import { grounds, stamp } from '../src/core/practice'
import { distinctEvidence, evidence, trend } from '../src/core/airEvidence'
import { rolling } from '../scripts/refresh-stations'
const now = stamp('2026-12-18T16:00')
const hour = 3600000
const station = {
  id: 'aq-1',
  source: 'OpenAQ' as const,
  name: 'A',
  provider: 'Test',
  lat: 28.54,
  lon: 77.19,
  pm: 12,
  at: now,
}
it.each(campuses)('uses up to four comparable reports at $name', (site) => {
  const field = grounds[site.id][0]
  const rows = Array.from({ length: 5 }, (_, i) => ({
    ...station,
    id: String(i),
    lat: field[1] + i * 0.006,
    lon: field[2],
    pm: 10 + i,
    at: now - i * 120000,
  }))
  const a = evidence(rows, field, now)
  expect(a.used.length).toBe(4)
  expect(a.estimate!.pm).toBeLessThan(11.5)
  expect(a.estimate!.pm).toBeGreaterThan(10)
  expect(distinctEvidence(a, a)).toBe(false)
  expect(evidence([...rows.slice(0, 1), { ...rows[1], pm: 50 }], field, now).conflict).toBe(true)
  expect(evidence([{ ...rows[0], at: now - 2 * hour }], field, now).estimate).toBeNull()
})
it('retains distinct observations and removes expired readings', () => {
  const rows = rolling(
    [
      {
        ...station,
        history: [
          [now - 25 * hour, 10],
          [now - hour, 11],
        ],
      },
      station,
    ],
    now,
  )
  expect(rows[0].history).toEqual([
    [now - hour, 11],
    [now, 12],
  ])
})
it('tracks only real points and withholds stale and sparse changes', () => {
  const samples: [number, number][] = [
    [now - 4 * hour, 40],
    [now - 2 * hour, 30],
    [now, 20],
    [now + hour, 3],
  ]
  expect(trend(samples, now)).toMatchObject({ delta: -20, count: 3 })
  expect(trend(samples.slice(1), now).delta).toBeNull()
  expect(trend(samples, now + 5 * hour).delta).toBeNull()
})
