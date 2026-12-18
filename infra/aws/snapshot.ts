import { DynamoDBClient, GetItemCommand, PutItemCommand, QueryCommand, type AttributeValue } from '@aws-sdk/client-dynamodb'
import { setTimeout as delay } from 'node:timers/promises'
import type { Station } from '../../src/core/stations.ts'
import { assembleSnapshot, decodeSnapshot, encodeSnapshot, snapshotChunks } from './snapshotFormat.ts'

const partition = '__snapshot__'
const manifestKey = { stationId: { S: partition }, observedAt: { N: '0' } }

export function snapshotStore(table: string) {
  const client = new DynamoDBClient({ maxAttempts: 3 })
  return {
    async read(signal: AbortSignal): Promise<Station[]> {
      const result = await client.send(new GetItemCommand({
        TableName: table, Key: manifestKey, ConsistentRead: true,
      }), { abortSignal: signal })
      if (!result.Item) return []
      const refreshed = Number(result.Item.refreshedAt?.N)
      const count = Number(result.Item.chunkCount?.N)
      const now = Date.now()
      if (!Number.isSafeInteger(refreshed) || refreshed > now || now - refreshed >= 86400000) return []
      if (!Number.isInteger(count) || count < 1 || count > 80) throw Error('Invalid snapshot manifest')
      const items: Record<string, AttributeValue>[] = []
      let cursor: Record<string, AttributeValue> | undefined
      do {
        const page = await client.send(new QueryCommand({
          TableName: table, ConsistentRead: true, Limit: 4,
          KeyConditionExpression: 'stationId = :id AND observedAt BETWEEN :lo AND :hi',
          ExpressionAttributeValues: {
            ':id': { S: partition }, ':lo': { N: String(refreshed * 100 + 1) },
            ':hi': { N: String(refreshed * 100 + count) },
          },
          ExclusiveStartKey: cursor,
        }), { abortSignal: signal })
        items.push(...(page.Items ?? []))
        if (items.length > count) throw Error('Invalid snapshot chunks')
        cursor = page.LastEvaluatedKey
        if (cursor) await delay(1100, undefined, { signal })
      } while (cursor)
      const encoded = assembleSnapshot(items, refreshed, count)
      return decodeSnapshot(encoded, refreshed).filter((r) => now - r.at <= 86400000)
    },
    async write(rows: Station[], now: number, signal: AbortSignal) {
      const chunks = snapshotChunks(encodeSnapshot(rows, now))
      const expiresAt = { N: String(Math.floor(now / 1000) + 86400) }
      // Each chunk fits within one write capacity unit. Publish the manifest last.
      for (const [i, payload] of chunks.entries()) {
        await client.send(new PutItemCommand({
          TableName: table,
          Item: { stationId: { S: partition }, observedAt: { N: String(now * 100 + i + 1) },
            payload: { S: payload }, expiresAt },
        }), { abortSignal: signal })
        await delay(1100, undefined, { signal })
      }
      await client.send(new PutItemCommand({
        TableName: table,
        Item: { ...manifestKey, refreshedAt: { N: String(now) },
          chunkCount: { N: String(chunks.length) }, expiresAt },
        ConditionExpression: 'attribute_not_exists(refreshedAt) OR refreshedAt < :now',
        ExpressionAttributeValues: { ':now': { N: String(now) } },
      }), { abortSignal: signal })
    },
  }
}
