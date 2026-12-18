import { appendFileSync, readFileSync, statSync } from 'node:fs'
import { decodeSnapshot, encodeSnapshot } from '../infra/aws/snapshotFormat.ts'
import { publicSnapshot } from '../infra/aws/publisher.ts'

const [file, mode] = process.argv.slice(2)
if (!file || !process.env.GITHUB_OUTPUT || statSync(file).size > 500000)
  throw Error('Invalid snapshot input')
const data = JSON.parse(readFileSync(file, 'utf8'))
const now = Date.now()
let rows = data
if (mode === '--dynamodb') {
  const refreshed = Number(data?.refreshedAt?.N)
  if (!Number.isFinite(refreshed) || refreshed > now || now - refreshed > 4500000)
    throw Error('AWS snapshot is missing or stale')
  rows = decodeSnapshot(data?.payload?.S, refreshed)
}
const recent = Array.isArray(rows) ? rows.filter((r) => r && r.at <= now && now - r.at <= 86400000) : []
// Job outputs contain only public, validated data and stay below GitHub's size limit.
const json = JSON.stringify(publicSnapshot(recent, now))
if (Buffer.byteLength(json) > 350000) throw Error('Snapshot exceeds publication limit')
// Check the same compressed format used by the AWS collector.
encodeSnapshot(recent, now)
appendFileSync(process.env.GITHUB_OUTPUT, 'snapshot=' + Buffer.from(json).toString('base64') + '\n')
