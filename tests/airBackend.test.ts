import { expect, it } from 'vitest'
import { airBackend, freshSnapshot } from '../src/core/airBackend'

it('keeps cloud access disabled by default and rejects unsafe origins', () => {
  const url = 'https://example.aws'
  expect(airBackend(undefined, url, 'public')).toBeNull()
  expect(airBackend('true', url, '')).toBeNull()
  for (const bad of ['http://example.aws', 'https://user@example.aws', 'https://example.aws/path', 'https://example.aws?key=x', 'invalid'])
    expect(airBackend('true', bad, 'public')).toBeNull()
  expect(airBackend('true', url + '/', ' public ')).toEqual({ url, key: 'public' })
})

it('rejects stale, malformed and future database snapshots', () => {
  const now = Date.parse('2026-12-18T12:00:00Z')
  const snapshot = (ms: number) => ({ stations: [], refreshed: new Date(now + ms).toISOString() })
  expect(freshSnapshot(snapshot(0), now)).toBe(true)
  expect(freshSnapshot(snapshot(-4500000), now)).toBe(false)
  expect(freshSnapshot(snapshot(1), now)).toBe(false)
  expect(freshSnapshot({ stations: [], refreshed: 'invalid' }, now)).toBe(false)
  expect(freshSnapshot(null, now)).toBe(false)
})
