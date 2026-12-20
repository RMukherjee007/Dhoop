import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { campuses } from '../src/core/campuses.ts'
import { grounds, type Ground } from '../src/core/grounds.ts'
import type { Station } from '../src/core/stations.ts'
import { collectStations, recent, rolling } from './refresh-stations.ts'

// Keep the Actions runner dependency-free. The dashboard displays minute precision.
function distance(row: Station, [, lat, lon]: Ground) {
  const rad = Math.PI / 180
  const a = Math.sin((row.lat - lat) * rad / 2) ** 2 +
    Math.cos(lat * rad) * Math.cos(row.lat * rad) * Math.sin((row.lon - lon) * rad / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(a))
}

export async function resolveCampuses(
  aws: Station[], previous: Station[], collect: (sites: typeof campuses) => Promise<Station[]>,
  clock = Date.now,
) {
  let now = clock()
  const tag = (rows: Station[], pipeline: Station['pipeline']) =>
    recent(rows, now).map(row => ({ ...row, pipeline }))
  const groups = campuses.map(site => {
    const km = (row: Station) => Math.min(...grounds[site.id].map(g => distance(row, g)))
    const local = (row: Station) => km(row) <= 25
    const fresh = (row: Station) => km(row) <= 5 && now - Math.floor(row.at / 60000) * 60000 <= 3600000
    const primary = tag(aws, 'dynamodb').filter(local)
    return { site, local, fresh, primary, needsFallback: !primary.some(fresh) }
  })
  const missing = groups.filter(g => g.needsFallback).map(g => g.site)
  let direct: Station[] = []
  if (missing.length) {
    try {
      direct = await collect(missing)
    } catch {
      console.warn('Direct feeds unavailable. Retaining valid observations.')
    }
  }
  // Include readings that arrived while the direct requests were in flight.
  now = clock()
  return groups.flatMap(({ site, local, fresh, primary, needsFallback }) => {
    const extra = needsFallback ? tag(direct, 'direct').filter(local) : []
    const prior = tag(previous, 'previous').filter(local)
    // rolling keeps the first row on ties. Make its current value authoritative in history too.
    const rows = rolling([...primary, ...extra, ...prior], now)
      .sort((a, b) => Number(fresh(b)) - Number(fresh(a)) || b.at - a.at)
      .slice(0, 32)
    for (const row of rows)
      for (const point of row.history) if (point[0] === row.at) point[1] = row.pm
    console.log(site.id, needsFallback ? 'fallback requested' : 'covered',
      'DynamoDB', rows.filter(r => r.pipeline === 'dynamodb').length,
      'direct', rows.filter(r => r.pipeline === 'direct').length,
      'previous', rows.filter(r => r.pipeline === 'previous').length)
    return rows
  })
}

function read(file: string): Station[] {
  if (statSync(file).size > 1000000) throw Error('Snapshot too large')
  const rows = JSON.parse(readFileSync(file, 'utf8'))
  if (!Array.isArray(rows) || rows.length > 128) throw Error('Invalid station snapshot')
  return rows
}

async function run() {
  const aws = process.env.AWS_READ_OK === 'true' ? read('aws-snapshot.json') : []
  let previous: Station[] = []
  try {
    if (existsSync('previous.json')) previous = read('previous.json')
  } catch {
    console.warn('Previous snapshot unavailable')
  }
  const rows = await resolveCampuses(aws, previous, sites =>
    collectStations([], process.env.OPENAQ_API_KEY, AbortSignal.timeout(210000), process.env.DATA_GOV_API_KEY, sites))
  writeFileSync('stations.json', JSON.stringify(rows))
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await run()
