import { it, expect } from 'vitest'
import { hasFreshNearby, nearest, type Station } from '../src/core/stations'
import { observe, community, recent, needsRecentMeasurementCheck, cpcbRows, cpcbTimestamp } from '../scripts/refresh-stations'
import { grounds, quality, compareReports } from '../src/core/practice'
const now = Date.parse('2026-12-18T07:00:00Z')
const field = grounds['iit-delhi'][0]
const a: Station = {
  id: 'aq-1',
  lat: field[1],
  lon: field[2],
  pm: 0,
  at: now,
  name: 'Monitor',
  provider: 'CPCB',
  source: 'OpenAQ',
}
it('never assigns faraway, expired or invalid readings to a ground', () => {
  for (const [g] of Object.values(grounds)) expect(nearest([], g, now)).toBeNull()
  for (const patch of [
    { pm: null },
    { pm: -1 },
    { at: now + 1 },
    { at: now - 86400001 },
    { lat: 0 },
    { lon: NaN },
  ])
    expect(nearest([{ ...a, ...patch } as Station], field, now)).toBeNull()
})
it('keeps distant readings as context and gives fresh nearby monitors priority', () => {
  const far = { ...a, lat: a.lat + 0.1 }
  expect(quality(nearest([far], field, now)!, now)).toBe('Beyond 5 km')
  const stale = { ...a, at: now - 3700000 }
  const fresh = { ...a, lat: a.lat + 0.02, id: 'aq-2' }
  expect(nearest([far, stale, fresh], field, now)?.id).toBe('aq-2')
  expect(quality(nearest([stale], field, now)!, now)).toBe('Older than 1 h')
  expect(
    compareReports(
      grounds['iit-delhi'].map((g) => nearest([a], g, now)),
      now,
    ),
  ).toBeNull()
})
it('detects when a campus needs direct upstream collection', () => {
  expect(hasFreshNearby([a], field, now)).toBe(true)
  expect(hasFreshNearby([{ ...a, at: now - 3600001 }], field, now)).toBe(false)
  expect(hasFreshNearby([{ ...a, lat: a.lat + 0.05 }], field, now)).toBe(false)
  expect(needsRecentMeasurementCheck([a], now)).toBe(false)
  expect(needsRecentMeasurementCheck([{ ...a, at: now - 3600001 }], now)).toBe(true)
  expect(needsRecentMeasurementCheck([], now)).toBe(true)
})
it('selects only PM2.5 mass sensors and deduplicates by newest timestamp', () => {
  const m = {
    id: 1,
    name: 'Monitor',
    coordinates: { latitude: a.lat, longitude: a.lon },
    provider: { name: 'CPCB' },
    isMobile: false,
    isMonitor: true,
    sensors: [
      { id: 4, parameter: { name: 'pm25', units: 'µg/m³' } },
      { id: 5, parameter: { name: 'pm25', units: 'AQI' } },
    ],
  }
  const rows = observe(
    m,
    [4, 5].map((sensorsId) => ({
      sensorsId,
      datetime: { utc: new Date(now).toISOString() },
      value: 0,
    })),
  )
  expect(rows).toEqual([a])
  expect(recent([...rows, { ...a, at: now - 1000, pm: 34 }], now)).toEqual([a])
})
it('reads outdoor P2 as PM2.5 and excludes indoor sensors', () => {
  const rows = community(
    [0, 1].map((indoor) => ({
      timestamp: '2026-12-18 07:00:00',
      location: { latitude: '28.5', longitude: '77.1', indoor },
      sensor: { id: 8, sensor_type: { name: 'SDS011' } },
      sensordatavalues: [{ value_type: 'P2', value: '42.3' }],
    })),
  )
  expect(rows).toHaveLength(1)
  expect(rows[0]).toMatchObject({ at: now, pm: 42.3 })
})
it('parses CPCB PM2.5 averages with stable station ids and IST timestamps', () => {
  const rows = cpcbRows([
    {
      state: 'Delhi', city: 'Delhi', station: 'Campus monitor', latitude: '28.5455', longitude: '77.193',
      last_update: '18-12-2026 12:30:00', pollutant_id: 'PM2.5', pollutant_avg: '43', pollutant_unit: 'NA',
    },
    {
      state: 'Delhi', city: 'Delhi', station: 'Campus monitor', latitude: '28.5455', longitude: '77.193',
      last_update: '18-12-2026 12:30:00', pollutant_id: 'PM10', pollutant_avg: '80',
    },
    {
      state: 'Delhi', city: 'Delhi', station: 'Missing coordinates', last_update: '18-12-2026 12:30:00',
      pollutant_id: 'PM2.5', pollutant_avg: '43',
    },
  ])
  expect(cpcbTimestamp('18-12-2026 12:30:00')).toBe(now)
  expect(cpcbTimestamp('31-02-2026 12:30:00')).toBeNaN()
  expect(rows).toHaveLength(1)
  expect(rows[0]).toMatchObject({ source: 'CPCB', provider: 'Delhi, Delhi', at: now, pm: 43 })
  expect(rows[0].id).toMatch(/^cpcb-[a-f0-9]{20}$/)
  expect(cpcbRows([{
    state: 'Delhi', city: 'Delhi', station: 'Campus monitor', latitude: 28.5455, longitude: 77.193,
    last_update: '18-12-2026 12:30:00', pollutant_id: 'PM2.5', pollutant_avg: 44,
  }])[0].id).toBe(rows[0].id)
  expect(recent(rows, now)).toHaveLength(1)
  expect(recent(rows, now + 86400001)).toHaveLength(0)
})
