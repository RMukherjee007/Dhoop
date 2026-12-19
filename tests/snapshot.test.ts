import { expect, it } from 'vitest'
import { parseStations } from '../src/core/stations'

const now = Date.parse('2026-12-18T12:00:00Z')
const station = {
  id: 'a', name: 'Station A', provider: 'Provider', source: 'OpenAQ',
  lat: 28.5, lon: 77.2, at: now, pm: 42,
}

it('rejects malformed snapshots and ignores invalid station records', () => {
  expect(parseStations({}, now)).toBeNull()
  expect(parseStations([null, {}, { ...station, at: now + 1 }, { ...station, pm: -1 }], now)).toEqual([])
})

it('cleans history and keeps the latest copy of each station', () => {
  const rows = parseStations([
    { ...station, at: now - 1000 },
    { ...station, history: [null, ['bad', 4], [now + 1, 5], [now - 1000, 40]] },
  ], now)!
  expect(rows).toHaveLength(1)
  expect(rows[0].history).toEqual([[now - 1000, 40], [now, 42]])
})

it('accepts CPCB source records in the public snapshot schema', () => {
  const row = { ...station, id: 'cpcb-0123456789abcdef0123', source: 'CPCB' }
  expect(parseStations([row], now)).toEqual([{ ...row, history: [[now, 42]] }])
})
