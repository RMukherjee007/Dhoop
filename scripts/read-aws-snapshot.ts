import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { assembleSnapshot, decodeSnapshot, maxChunks } from '../infra/aws/snapshotFormat.ts'
import { campuses } from '../src/core/campuses.ts'
import { grounds } from '../src/core/practice.ts'
import { hasFreshNearby } from '../src/core/stations.ts'

const [table, output] = process.argv.slice(2)
if (!table || !output) throw Error('Missing table or output path')
function aws(operation: string, args: string[]) {
  const raw = execFileSync('aws', ['--no-cli-pager', 'dynamodb', operation, '--table-name', table,
    '--consistent-read', '--output', 'json', ...args], { maxBuffer: 500000, timeout: 20000 })
  return JSON.parse(raw.toString('utf8'))
}
const key = { stationId: { S: '__snapshot__' }, observedAt: { N: '0' } }
const manifest = aws('get-item', ['--key', JSON.stringify(key)]).Item
const refreshed = Number(manifest?.refreshedAt?.N)
const count = Number(manifest?.chunkCount?.N)
const now = Date.now()
if (!Number.isSafeInteger(refreshed) || refreshed > now || now - refreshed > 4500000 ||
    !Number.isInteger(count) || count < 1 || count > maxChunks)
  throw Error('AWS snapshot is missing or stale')
const items = []
let cursor
do {
  const values = { ':id': { S: '__snapshot__' }, ':lo': { N: String(refreshed * 100 + 1) },
    ':hi': { N: String(refreshed * 100 + count) } }
  const args = ['--no-paginate', '--limit', '4', '--key-condition-expression',
    'stationId = :id AND observedAt BETWEEN :lo AND :hi',
    '--expression-attribute-values', JSON.stringify(values)]
  if (cursor) args.push('--exclusive-start-key', JSON.stringify(cursor))
  const page = aws('query', args)
  items.push(...(page.Items ?? []))
  if (items.length > count) throw Error('Invalid snapshot chunks')
  cursor = page.LastEvaluatedKey
  if (cursor) await delay(1100)
} while (cursor)
const payload = assembleSnapshot(items, refreshed, count)
const rows = decodeSnapshot(payload, refreshed).filter((r) => now - r.at <= 86400000)
const uncovered = campuses.filter(
  (site) => !grounds[site.id].some((ground) => hasFreshNearby(rows, ground, now)),
)
if (uncovered.length)
  throw Error('No fresh nearby station report for: ' + uncovered.map((site) => site.name).join(', '))
writeFileSync(output, JSON.stringify({ refreshedAt: { N: String(refreshed) }, payload: { S: payload } }))
