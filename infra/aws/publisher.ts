import type { Station } from '../../src/core/stations.ts'
import { boundedJson } from '../../src/core/boundedJson.ts'

const endpoint = 'https://api.github.com/repos/RMukherjee007/Dhoop/contents/stations.json'
const branch = 'station-data'

// Only publish the fields needed by the public dashboard. Never replace a good
// snapshot with an empty or malformed response after an upstream outage.
export function publicSnapshot(rows: Station[], now: number): Station[] {
  if (!Array.isArray(rows) || !rows.length || rows.length > 128) throw Error('Invalid snapshot size')
  const ids = new Set<string>()
  return rows.map((s) => {
    if (
      !s || typeof s !== 'object' || !/^(?:(?:aq|sc)-\d{1,20}|cpcb-[a-f0-9]{20})$/.test(s.id) || ids.has(s.id) ||
      !['OpenAQ', 'Sensor.Community', 'CPCB'].includes(s.source) ||
      ![s.name, s.provider].every((v) => typeof v === 'string' && v.trim() && v.length <= 180 && !/[\x00-\x1f\x7f]/.test(v)) ||
      !Number.isFinite(s.lat) || Math.abs(s.lat) > 90 || !Number.isFinite(s.lon) || Math.abs(s.lon) > 180 ||
      !Number.isFinite(s.pm) || s.pm < 0 || s.pm > 5000 || !Number.isFinite(s.at) || s.at > now || now - s.at > 86400000
    ) throw Error('Invalid station record')
    ids.add(s.id)
    const clean: Station = {
      id: s.id, name: s.name, provider: s.provider, source: s.source,
      lat: s.lat, lon: s.lon, pm: s.pm, at: s.at,
    }
    if (s.pipeline === 'dynamodb' || s.pipeline === 'direct' || s.pipeline === 'previous')
      clean.pipeline = s.pipeline
    if (Array.isArray(s.history)) {
      clean.history = s.history.slice(-96).filter((p): p is [number, number] =>
        Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]) &&
        p[0] <= s.at && p[0] > now - 86400000 && p[1] >= 0 && p[1] <= 5000,
      ).slice(-96)
    }
    return clean
  })
}

export function githubHeaders(token: string) {
  if (!token) throw Error('Missing GitHub publisher token')
  return {
    Authorization: 'Bearer ' + token,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'Dhoop-station-collector',
  }
}

export async function syncSnapshot(
  token: string,
  collect: (previous: Station[]) => Promise<Station[]>,
  request: typeof fetch = fetch,
) {
  const headers = githubHeaders(token)
  const read = await request(endpoint + '?ref=' + branch, {
    headers, redirect: 'error', signal: AbortSignal.timeout(12000),
  })
  if (!read.ok) throw Error('GitHub snapshot read failed: HTTP ' + read.status)
  const file = await boundedJson(read, 1400000) as { sha?: string; content?: string; encoding?: string }
  if (!file.sha || !file.content || file.content.length > 1200000 || file.encoding !== 'base64')
    throw Error('Invalid GitHub snapshot')
  const original = Buffer.from(file.content, 'base64').toString('utf8')
  const previous: unknown = JSON.parse(original)
  if (!Array.isArray(previous) || previous.length > 128) throw Error('Invalid station snapshot')
  const rows = await collect(previous as Station[])
  const content = JSON.stringify(publicSnapshot(rows, Date.now())) + '\n'
  if (Buffer.byteLength(content) > 900000) throw Error('Snapshot exceeds GitHub content limit')
  if (content === original) return { changed: false, count: rows.length }
  const write = await request(endpoint, {
    method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json' },
    redirect: 'error', signal: AbortSignal.timeout(12000),
    body: JSON.stringify({
      message: 'Refresh campus observations', branch, sha: file.sha,
      content: Buffer.from(content).toString('base64'),
    }),
  })
  // A concurrent writer produces a conflict. Preserve its data and retry next schedule.
  if (!write.ok) throw Error('GitHub snapshot write failed: HTTP ' + write.status)
  return { changed: true, count: rows.length }
}
