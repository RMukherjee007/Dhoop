import { useLayoutEffect, useRef, useState } from 'react'
import { useAtlas } from './atlas'
import { Buildings, Ground } from './Map'
import { grounds, ist } from './core/practice'
import { fieldPoints, frame, monitors } from './core/fieldMap'
import type { Station } from './core/stations'
import type { Point } from './core/geo'

export function FieldMap({
  field,
  setField,
  stations,
  now,
  sun,
}: {
  field: number
  setField: (i: number) => void
  stations?: Station[]
  now: number
  sun: number[]
}) {
  const { site } = useAtlas()
  const box = useRef<HTMLDivElement>(null)
  const [width, resize] = useState(300)
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => resize(Math.max(180, entry.contentRect.width)))
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [])
  const [region, setRegion] = useState(false)
  const [sensor, setSensor] = useState('')
  const fields = grounds[site.id]
  const points = fieldPoints(site)
  const list = monitors(site, stations ?? [], now)
  const selected = list.find((m) => m.station.id === sensor) ?? list[0]
  const origin: Point = [0, 0]
  const height = 202
  const { scale, dx, dy, place } = frame(
    region ? [origin, ...list.map((m) => m.point)] : points,
    width,
    height,
  )
  const step =
    [10000, 5000, 2000, 1000, 500, 200, 100, 50, 20, 10].find((d) => d * scale <= 78) ?? 10
  return (
    <section className="field-view" aria-label="Practice map">
      <div className="air-line">
        <button aria-pressed={!region} onClick={() => setRegion(false)}>
          Grounds
        </button>
        <button aria-pressed={region} onClick={() => setRegion(true)}>
          Stations {stations ? '(' + list.length + ')' : '…'}
        </button>
      </div>
      <div ref={box} className={'field-canvas' + (region ? ' regional' : '')}>
        <svg width="100%" height={height} aria-hidden="true">
          {region ? (
            <g stroke="#91afa7" strokeDasharray="3 4" fill="none">
              {list.map(({ point, station }) => (
                <line
                  key={station.id}
                  x1={dx}
                  y1={dy}
                  x2={place(point).left}
                  y2={place(point).top}
                />
              ))}
              <circle cx={dx} cy={dy} r={5} fill="#163c39" />
            </g>
          ) : (
            <g transform={'translate(' + dx + ' ' + dy + ') scale(' + scale + ' ' + -scale + ')'}>
              <Ground />
              <Buildings texture={false} />
            </g>
          )}
        </svg>
        <span className="field-north">↑ N</span>
        <span className="field-scale" style={{ width: step * scale }}>
          {step >= 1000 ? step / 1000 + ' km' : step + ' m'}
        </span>
        {!region
          ? points.map((p, i) => (
              <button
                key={i}
                className="field-pin"
                aria-label={'Show ' + fields[i][0]}
                aria-pressed={field === i}
                style={place(p)}
                onClick={() => setField(i)}
              >
                {i ? 'B' : 'A'}
              </button>
            ))
          : list.map(({ station, point }, i) => (
              <button
                key={station.id}
                className="field-pin"
                aria-label={'Show ' + station.name}
                aria-pressed={selected === list[i]}
                style={place(point)}
                onClick={() => setSensor(station.id)}
              >
                {i + 1}
              </button>
            ))}
        {region && !list.length && (
          <span className="field-empty">
            {stations ? 'No reports within 25 km in the last day' : 'Looking for monitors…'}
          </span>
        )}
        {!region && (
          <a
            className="field-credit"
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noreferrer"
          >
            © OpenStreetMap
          </a>
        )}
      </div>
      <div className="field-tabs">
        {region
          ? list.map(({ station }, i) => (
              <button
                key={station.id}
                onClick={() => setSensor(station.id)}
                aria-pressed={selected?.station.id === station.id}
              >
                {i + 1} · {station.name}
              </button>
            ))
          : fields.map(([name], i) => (
              <button key={name} onClick={() => setField(i)} aria-pressed={i === field}>
                {i ? 'B' : 'A'} · {name}
              </button>
            ))}
      </div>
      <div aria-live="polite">
        {region ? (
          selected ? (
            <p>
              <b>
                {selected.station.name} · {selected.station.pm} µg/m³
              </b>
              <br />
              {selected.station.provider} via {selected.station.source} ·{' '}
              {ist(selected.station.at).replace('T', ' ')} IST
              <br />{' '}
              {selected.km
                .map(
                  (k, i) =>
                    (i ? 'B' : 'A') +
                    ' · ' +
                    (Number.isFinite(k) ? k.toFixed(1) + ' km' : '>25 km'),
                )
                .join(' / ')}{' '}
              · Lines start at the campus centre.
            </p>
          ) : (
            <p>
              Regional view · The dot marks the campus centre. Ground forecasts remain available
              when monitors are missing.
            </p>
          )
        ) : (
          <p>
            <b>{fields[field][0]}</b>
            {sun[field] != null && ' · ' + sun[field] + '% sun potential'} ·{' '}
            <a
              href={'https://www.openstreetmap.org/way/' + fields[field][3]}
              target="_blank"
              rel="noreferrer"
            >
              Open map ↗
            </a>
          </p>
        )}
      </div>
    </section>
  )
}
