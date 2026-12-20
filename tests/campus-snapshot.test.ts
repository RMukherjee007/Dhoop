import { expect, it, vi } from 'vitest'
import { resolveCampuses } from '../scripts/campus-snapshot'
import { publicSnapshot } from '../infra/aws/publisher'
import { campuses } from '../src/core/campuses'
import { grounds } from '../src/core/grounds'
import { parseStations, type Station } from '../src/core/stations'

const now = Date.UTC(2026, 11, 20, 10)
const clock = () => now
const rows: Station[] = campuses.map(({ id }, i) => {
  const [, lat, lon] = grounds[id][0]
  return { id: 'aq-' + i, lat, lon, name: id, at: now - 60000, pm: 25, provider: 'Test', source: 'OpenAQ' }
})

it('uses only DynamoDB when all four campuses have nearby readings', async () => {
  const collect = vi.fn(async () => [])
  const result = await resolveCampuses(rows, [], collect, clock)
  expect(collect).not.toHaveBeenCalled()
  expect(parseStations(publicSnapshot(result, now), now)?.map(r => r.pipeline))
    .toEqual(Array(4).fill('dynamodb'))
})
it('limits direct requests to uncovered campuses and ignores cross-campus results', async () => {
  const collect = vi.fn(async () => [{ ...rows[0], at: now }, rows[2], rows[3]])
  const result = await resolveCampuses([...rows.slice(0, 2), { ...rows[2], at: now - 7200000 }], [], collect, clock)
  expect(collect).toHaveBeenCalledWith(campuses.slice(2))
  expect(result.map(r => r.pipeline)).toEqual(['dynamodb', 'dynamodb', 'direct', 'direct'])
  expect(result[2].history).toEqual([[now - 7200000, 25], [now - 60000, 25]])
})
it('prefers DynamoDB on ties and keeps newer cached observations', async () => {
  const far = { ...rows[0], lat: rows[0].lat + 0.1 }
  const result = await resolveCampuses([far, rows[1]], [{ ...rows[1], at: now }],
    async () => [{ ...far, pm: 99 }], clock)
  expect(result[0]).toMatchObject({ pipeline: 'dynamodb', pm: 25, history: [[far.at, 25]] })
  expect(result[1].pipeline).toBe('previous')
})
it('retains valid AWS rows through a fallback outage without reviving expired readings', async () => {
  const result = await resolveCampuses([rows[0]], [{ ...rows[1], at: now - 86400001 }],
    async () => { throw Error('offline') }, clock)
  expect(result.map(r => r.pipeline)).toEqual(['dynamodb'])
})
it('collects all four when the AWS read fails', async () => {
  const collect = vi.fn(async () => rows)
  const result = await resolveCampuses([], [], collect, clock)
  expect(collect).toHaveBeenCalledWith(campuses)
  expect(result.map(r => r.pipeline)).toEqual(Array(4).fill('direct'))
})
