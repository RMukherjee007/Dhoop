import { pairedEvidence, distinctEvidence } from './airEvidence'
import { grounds, ist, type Hour } from './practice'
import { groundChoice } from './recommend'
import type { Site } from './campuses'
import type { Station } from './stations'

export type Scenario = 'nearby' | 'stale' | 'conflict'
export const scenarios: [Scenario, string][] = [
  ['nearby', 'Comparable nearby stations'],
  ['stale', 'Distant or stale station'],
  ['conflict', 'Conflicting stations'],
]

// Entirely fictional, fixed-time data. Never mixed into the live feed.
export function scenario(site: Site, kind: Scenario) {
  const now = Date.parse('2026-12-19T09:30:00+05:30')
  const fields = grounds[site.id]
  const hour: Hour = { time: ist(now + 15 * 60000).slice(0, 13) + ':45', pm: 65, aqi: 82, temp: 18, cloud: 20, code: 1, visibility: 6000 }
  const rows: Station[] = fields.map(([, lat, lon], i) => ({
    id: 'sample-' + i, name: 'Sample monitor ' + (i + 1), source: 'OpenAQ', provider: 'Fictional example',
    lat: lat + 0.0001, lon, pm: i ? 42 : 75,
    at: now - (kind === 'stale' && i ? 3 * 3600000 : 5 * 60000),
  }))
  if (kind === 'conflict') rows.push({ ...rows[0], id: 'sample-conflict', name: 'Sample conflicting monitor', pm: 150 })
  const blends = pairedEvidence(rows, fields, now)
  const comparable = distinctEvidence(blends[0], blends[1])
  const choice = groundChoice(hour, [80, 60], blends.map((b) => b.conflict ? null : b.estimate), comparable, now)
  return { rows, blends, comparable, choice, now, hour }
}
