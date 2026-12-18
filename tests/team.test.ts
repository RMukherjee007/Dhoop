import { expect, it } from 'vitest'
import { calendar, readSession, sessionLabel, teamLink } from '../src/core/team'
import { campuses } from '../src/core/campuses'
import { grounds, stamp } from '../src/core/practice'
const base = 'https://dhoop.amplify.app/?from=2&to=1&report=private#old'
const time = '2026-12-19T09:00'
it.each(campuses)('round trips both practice fields for $name without manual data', (site) => {
  for (const field of [0, 1]) {
    const url = new URL(teamLink(base, site, { field, time }))
    expect([...url.searchParams.keys()]).toEqual(['campus', 'practice', 'ground'])
    expect(url.hash).toBe('')
    expect(readSession(url.search, site)).toEqual({ field, time })
    expect(url.searchParams.get('ground')).toBe(String(grounds[site.id][field][3]))
  }
})
it('rejects invalid dates, times, campuses and grounds', () => {
  const url = new URL(teamLink(base, campuses[0], { field: 1, time }))
  expect(readSession(url.search, campuses[1])).toBeNull()
  for (const t of ['2026-02-31T10:00', '2026-12-19T18:00', '2026-12-19T09:30', 'not-a-time']) {
    url.searchParams.set('practice', t)
    expect(readSession(url.search, campuses[0])).toBeNull()
  }
  url.searchParams.set('practice', time)
  url.searchParams.set('ground', '0')
  expect(readSession(url.search, campuses[0])).toBeNull()
})
it('exports an hour in IST as a tentative calendar entry with the correct link', () => {
  const plan = { time, field: 1 }
  const event = calendar(base, campuses[1], plan, stamp(time))
  expect(event).toContain('DTSTART:20261219T033000Z\r\nDTEND:20261219T043000Z')
  expect(event).toContain('STATUS:TENTATIVE')
  expect(event.replaceAll('\r\n ', '')).toContain(teamLink(base, campuses[1], plan))
  expect(event.split('\r\n').every((l) => l.length <= 75)).toBe(true)
  expect(sessionLabel(time)).toContain('09:00–10:00 IST')
})
