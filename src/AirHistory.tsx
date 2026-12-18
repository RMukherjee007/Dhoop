import { useState } from 'react'
import { trend } from './core/airEvidence'
import { ist, stamp, type Hour } from './core/practice'
import type { Station } from './core/stations'
export function AirHistory({
  rows,
  nearby,
  now,
}: {
  rows: Hour[]
  nearby: Station[]
  now: number
}) {
  const [id, select] = useState('')
  const station = id === 'model' ? undefined : (nearby.find((s) => s.id === id) ?? nearby[0])
  const samples: [number, number][] = station
    ? (station.history ?? [[station.at, station.pm]])
    : rows.map((r) => [stamp(r.time), r.pm])
  const { points, delta, first, last, count } = trend(samples, now)
  const max = Math.max(1, ...points.map((p) => p?.[1] ?? 0))
  return (
    <section className="air-history">
      <h3>Last 24 hours · PM2.5</h3>
      <select
        aria-label="History source"
        value={station?.id ?? 'model'}
        onChange={(e) => select(e.target.value)}
      >
        {nearby.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
        <option value="model">Campus model · Open-Meteo</option>
      </select>
      <p>
        {station ? 'Measured at one station' : 'Modelled campus history'} ·
        µg/m³
      </p>
      {first && last ? (
        <>
          <strong>
            {delta == null
              ? 'Limited recent data'
              : delta === 0
                ? 'Unchanged'
                : (delta > 0 ? 'Rising ↑ +' : 'Falling ↓ ') + delta + ' µg/m³'}
          </strong>
          <div className="air-bars" aria-hidden="true">
            {points.map((p, i) => (
              <span
                key={i}
                title={p ? ist(p[0]).replace('T', ' ') + ' IST · ' + p[1] + ' µg/m³' : 'No reading'}
                style={{
                  height: p ? Math.max(4, (p[1] * 100) / max) + '%' : '2px',
                  background: p ? (station ? '#286b61' : '#53799b') : '#d6dbd8',
                }}
              />
            ))}
          </div>
          <p>
            {ist(first[0]).slice(11)} · {first[1]} → {ist(last[0]).slice(11)} · {last[1]} IST ·{' '}
            {count}/24 hours sampled
          </p>
          <details>
            <summary>Hourly values</summary>
            {points.map(
              (p) =>
                p && (
                  <p key={p[0]}>
                    {ist(p[0]).replace('T', ' ')} IST · {p[1]} µg/m³
                  </p>
                ),
            )}
          </details>
        </>
      ) : (
        <p>Waiting for history.</p>
      )}
    </section>
  )
}
