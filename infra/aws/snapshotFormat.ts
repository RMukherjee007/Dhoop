import { gunzipSync, gzipSync } from 'node:zlib'
import type { Station } from '../../src/core/stations.ts'
import { publicSnapshot } from './publisher.ts'

const maxJsonBytes = 350000
const maxEncodedBytes = 64000
export const chunkSize = 800
export const maxChunks = maxEncodedBytes / chunkSize

export function snapshotChunks(encoded: string) {
  return Array.from({ length: Math.ceil(encoded.length / chunkSize) }, (_, i) =>
    encoded.slice(i * chunkSize, (i + 1) * chunkSize))
}

export function assembleSnapshot(
  items: { observedAt?: { N?: string }; payload?: { S?: string } }[],
  refreshed: number,
  count: number,
) {
  if (!Number.isSafeInteger(refreshed) || !Number.isInteger(count) || count < 1 || count > maxChunks ||
      items.length !== count) throw Error('Invalid snapshot manifest')
  return items.map((item, i) => {
    const payload = item.payload?.S
    if (Number(item.observedAt?.N) !== refreshed * 100 + i + 1 ||
        !payload || payload.length > chunkSize) throw Error('Invalid snapshot chunk')
    return payload
  }).join('')
}

export function encodeSnapshot(rows: Station[], now: number) {
  const json = JSON.stringify(publicSnapshot(rows, now))
  if (Buffer.byteLength(json) > maxJsonBytes) throw Error('Snapshot exceeds size limit')
  const encoded = gzipSync(json).toString('base64')
  if (encoded.length > maxEncodedBytes) throw Error('Compressed snapshot exceeds size limit')
  return encoded
}

export function decodeSnapshot(encoded: string, now: number) {
  if (typeof encoded !== 'string' || encoded.length > maxEncodedBytes)
    throw Error('Invalid compressed snapshot')
  const json = gunzipSync(Buffer.from(encoded, 'base64'), { maxOutputLength: maxJsonBytes }).toString('utf8')
  return publicSnapshot(JSON.parse(json), now)
}
