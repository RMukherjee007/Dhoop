import type { Site } from './campuses'
import { grounds, ist, stamp } from './practice'

export type Session = { time: string; field: number }
export function readSession(search: string, site: Site): Session | null {
  const q = new URLSearchParams(search)
  const time = q.get('practice') ?? ''
  const field = grounds[site.id].findIndex((g) => String(g[3]) === q.get('ground'))
  if (
    q.get('campus') !== site.id ||
    field < 0 ||
    !/^20\d\d-\d\d-\d\dT(0[89]|1[0-6]):00$/.test(time)
  )
    return null
  if (!Number.isFinite(stamp(time)) || ist(stamp(time)) !== time) return null
  return { field, time }
}
export function teamLink(base: string, site: Site, session: Session) {
  const url = new URL('/', base)
  url.searchParams.set('campus', site.id)
  url.searchParams.set('practice', session.time)
  url.searchParams.set('ground', String(grounds[site.id][session.field][3]))
  return url.href
}
export function sessionLabel(time: string) {
  const start = stamp(time)
  const date = new Date(start).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  })
  return date + ' · ' + time.slice(11) + '–' + ist(start + 3600000).slice(11) + ' IST'
}
const utc = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace(/[-:]/g, '') + 'Z'
export function calendar(base: string, site: Site, session: Session, now: number) {
  const [ground, , , way] = grounds[site.id][session.field]
  const start = stamp(session.time)
  // Generated values are ASCII and come from the campus catalog or a validated time.
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Dhoop//Team Practice//EN',
    'BEGIN:VEVENT',
    'UID:' + way + '-' + utc(start) + '@dhoop.amplify.app',
    'DTSTAMP:' + utc(now),
    'DTSTART:' + utc(start),
    'DTEND:' + utc(start + 3600000),
    'SUMMARY:Cricket practice at ' + site.name,
    'LOCATION:' + ground + ' - ' + site.name,
    'STATUS:TENTATIVE',
    'DESCRIPTION:Check the latest conditions and pitch access before play.',
    'URL:' + teamLink(base, site, session),
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return lines.map((line) => line.replace(/(.{74})(?=.)/g, '$1\r\n ')).join('\r\n') + '\r\n'
}
