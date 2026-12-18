import { best, compareReports, quality, stamp, type Report, type Hour } from './practice'

/** Evidence quality only. No claim about sensor precision or health risk. */
export function confidence(r: Report | null, now: number) {
  if (!r || quality(r, now) === 'Invalid') return null
  const age = (now - stamp(r.time)) / 60000
  const score = Math.round(50 * Math.max(0, 1 - r.km / 10) + 50 * Math.max(0, 1 - age / 120))
  if (age > 60 || r.km > 5) return { score: Math.min(49, score), label: 'Low' }
  return { score, label: score >= 80 ? 'High' : 'Moderate' }
}

// WMO weather codes. A visibility estimate alone cannot identify the cause.
export function weatherName(code: Hour['code']) {
  if (code == null) return 'Unknown'
  if (code === 45 || code === 48) return 'Fog'
  if ([95, 96, 99].includes(code)) return 'Thunderstorm'
  if ([56, 57, 66, 67].includes(code)) return 'Freezing rain'
  if ([71, 73, 75, 77, 85, 86].includes(code)) return 'Snow'
  if ([51, 53, 55].includes(code)) return 'Drizzle'
  if ([61, 63, 65, 80, 81, 82].includes(code)) return 'Rain'
  return ['Clear', 'Mostly clear', 'Partly cloudy', 'Overcast'][code] ?? 'Unknown'
}
export function outlook(h: Hour) {
  const weather = weatherName(h.code)
  const flags: string[] = []
  if (h.aqi != null && h.aqi > 100) flags.push('US AQI above 100')
  if (h.visibility != null && h.visibility < 1000) flags.push('Visibility below 1 km')
  if (['Fog', 'Thunderstorm', 'Freezing rain', 'Snow', 'Rain', 'Drizzle'].includes(weather))
    flags.push(weather + ' forecast')
  const missing = h.aqi == null || h.visibility == null || weather === 'Unknown'
  return {
    weather,
    flags,
    missing,
    status: flags.length ? 'Review practice' : missing ? 'Partial forecast' : 'No forecast flags',
  }
}
export function caution(h: Hour) {
  return outlook(h).flags.length > 0
}

export function practiceHour(hours: Hour[]) {
  // Prefer an hour without a known caution. PM2.5 dominates within each group.
  const preferred = hours.filter((h) => !caution(h))
  const complete = preferred.filter((h) => !outlook(h).missing)
  return best(complete.length ? complete : preferred.length ? preferred : hours)
}

export function groundChoice(
  hour: Hour,
  sun: number[],
  reports: (Report | null)[],
  comparable: boolean,
  now: number,
  proximity?: { origin: string; distances: number[] },
) {
  const start = stamp(hour.time)
  // Keep measured conditions separate from the forecast. Only use observations
  // that would still meet the freshness criterion at the start of practice.
  const lower = comparable ? compareReports(reports, now) : null
  if (
    lower !== null &&
    start >= now &&
    reports.every((r) => r && quality(r, start) === 'Recent & nearby')
  ) {
    return {
      index: lower,
      reason: 'Lower observed PM2.5 at comparable nearby monitors. Recheck before play.',
    }
  }
  if (sun[0] !== sun[1] && (hour.cloud === null || hour.cloud < 90)) {
    return {
      index: sun[0] > sun[1] ? 0 : 1,
      reason: 'More potential sunlight at mid-session. No reliable air difference for this hour.',
    }
  }
  const reliable = reports.map(
    (r) => r && quality(r, now) === 'Recent & nearby' && quality(r, start) === 'Recent & nearby',
  )
  if (reliable.filter(Boolean).length === 1) {
    return {
      index: reliable[0] ? 0 : 1,
      reason: 'Better local monitoring coverage. Cleaner air is unconfirmed.',
    }
  }
  if (proximity && Math.abs(proximity.distances[0] - proximity.distances[1]) >= 30) {
    return {
      index: proximity.distances[0] < proximity.distances[1] ? 0 : 1,
      reason:
        'Closer to ' +
        proximity.origin +
        ' in a straight line. No clear air or sunlight advantage.',
    }
  }
  return { index: null, reason: 'No reliable ground advantage. Choose by pitch availability.' }
}
