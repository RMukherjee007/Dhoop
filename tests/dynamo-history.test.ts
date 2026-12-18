import { expect, it } from 'vitest'
import { historyBatch, mergeHistory, persistHistory, type HistoryStore } from '../infra/aws/history'

const now = Date.now()
const station = {
  id: 'aq-1', source: 'OpenAQ' as const, name: 'Monitor', provider: 'Provider',
  lat: 28.5, lon: 77.2, at: now, pm: 42,
}

it('merges database history with the snapshot, deduplicating and expiring samples', () => {
  const merged = mergeHistory({ ...station, history: [[now - 1000, 30]] }, [
    [now - 1000, 31], [now - 86400001, 1], [now + 1, 3],
  ], now)
  expect(merged.history).toEqual([[now - 1000, 31], [now, 42]])
})

it('persists and reads history through the store without requiring AWS', async () => {
  const calls: string[] = []
  const store: HistoryStore = {
    async put(s) { calls.push('put:' + s.id) },
    async read(id) { calls.push('read:' + id); return [[now - 1000, 30]] },
  }
  const [result] = await persistHistory([station], store, now, new AbortController().signal, async () => {})
  expect(calls).toEqual(['put:aq-1', 'read:aq-1'])
  expect(result.history).toEqual([[now - 1000, 30], [now, 42]])
})

it('bounds each batch and rotates community stations', () => {
  const rows = [station, ...Array.from({ length: 50 }, (_, i) => ({
    ...station, id: 'sc-' + i, source: 'Sensor.Community' as const,
  }))]
  const first = historyBatch(rows, 0)
  const next = historyBatch(rows, 1800000)
  expect(first).toHaveLength(32)
  expect(first[0].id).toBe('aq-1')
  expect(first[1].id).not.toBe(next[1].id)
})
