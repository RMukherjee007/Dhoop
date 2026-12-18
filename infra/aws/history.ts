import { DynamoDBClient, PutItemCommand, QueryCommand } from '@aws-sdk/client-dynamodb'
import { setTimeout as delay } from 'node:timers/promises'
import type { Station } from '../../src/core/stations.ts'

export type HistoryStore = {
  put: (station: Station, signal: AbortSignal) => Promise<void>
  read: (id: string, since: number, signal: AbortSignal) => Promise<[number, number][]>
}

export function dynamoStore(table: string): HistoryStore {
  if (!table) throw Error('Missing history table')
  const client = new DynamoDBClient({ maxAttempts: 3 })
  return {
    async put(s, signal) {
      await client.send(new PutItemCommand({
        TableName: table,
        Item: {
          stationId: { S: s.id }, observedAt: { N: String(s.at) }, pm: { N: String(s.pm) },
          expiresAt: { N: String(Math.floor(s.at / 1000) + 172800) },
        },
      }), { abortSignal: signal })
    },
    async read(id, since, signal) {
      const result = await client.send(new QueryCommand({
        TableName: table,
        KeyConditionExpression: 'stationId = :id AND observedAt >= :since',
        ExpressionAttributeValues: { ':id': { S: id }, ':since': { N: String(since) } },
        ScanIndexForward: false, Limit: 96,
      }), { abortSignal: signal })
      return (result.Items ?? []).flatMap((item): [number, number][] => {
        const at = Number(item.observedAt?.N), pm = Number(item.pm?.N)
        return Number.isFinite(at) && Number.isFinite(pm) && pm >= 0 ? [[at, pm]] : []
      })
    },
  }
}

export function mergeHistory(s: Station, stored: [number, number][], now: number): Station {
  const samples = new Map<number, number>()
  for (const [at, pm] of [...(s.history ?? []), ...stored, [s.at, s.pm]]) {
    if (Number.isFinite(at) && Number.isFinite(pm) && pm >= 0 && at <= s.at && at > now - 86400000)
      samples.set(at, pm)
  }
  return { ...s, history: [...samples].sort((a, b) => a[0] - b[0]).slice(-96) }
}

// A small paced batch keeps the provisioned 1 RCU / 1 WCU table predictable.
// Other stations remain available in the public snapshot and rotate into storage.
export function historyBatch(rows: Station[], now: number): Station[] {
  const open = rows.filter((r) => r.source === 'OpenAQ').sort((a, b) => a.id.localeCompare(b.id))
  const other = rows.filter((r) => r.source !== 'OpenAQ').sort((a, b) => a.id.localeCompare(b.id))
  const offset = other.length ? Math.floor(now / 1800000) % other.length : 0
  return [...open, ...other.slice(offset), ...other.slice(0, offset)].slice(0, 32)
}

export async function persistHistory(
  rows: Station[], store: HistoryStore, now: number, signal: AbortSignal,
  pause: (ms: number, signal: AbortSignal) => Promise<unknown> = (ms, s) => delay(ms, undefined, { signal: s }),
) {
  const updated = new Map(rows.map((s) => [s.id, s]))
  for (const station of historyBatch(rows, now)) {
    signal.throwIfAborted()
    await store.put(station, signal)
    await pause(1100, signal)
    const samples = await store.read(station.id, now - 86400000, signal)
    updated.set(station.id, mergeHistory(station, samples, now))
    await pause(3100, signal)
  }
  return [...updated.values()]
}
