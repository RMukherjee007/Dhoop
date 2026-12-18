import { createPortal } from 'react-dom'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Snowflake, Wind, X, Sun, ExternalLink } from 'lucide-react'
import { useAtlas } from './atlas'
import {
  best,
  compareReports,
  forecast,
  grounds,
  ist,
  quality,
  stamp,
  sunlight,
  windows,
  type Forecast,
  type Report,
} from './core/practice'
import './practice.css'

function label(time: string) {
  const h = Number(time.slice(11, 13))
  return (h % 12 || 12) + (h < 12 ? ' AM' : ' PM')
}
function date(day: string) {
  return new Date(day + 'T12:00Z').toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Kolkata',
  })
}
function Practice({ close }: { close: () => void }) {
  const { site, campus } = useAtlas()
  const [now, tick] = useState(Date.now)
  const [data, set] = useState<Forecast>()
  const [error, fail] = useState(false)
  const [retry, bump] = useState(0)
  const [chosen, choose] = useState('')
  const [day, pick] = useState('')
  const [reports, save] = useState<(Report | null)[]>([null, null])
  useEffect(() => {
    const id = setInterval(() => tick(Date.now()), 60000)
    return () => clearInterval(id)
  }, [])
  useEffect(() => {
    let alive = true
    fail(false)
    forecast(site)
      .then((d) => {
        if (alive) set(d)
      })
      .catch(() => {
        if (alive) fail(true)
      })
    return () => {
      alive = false
    }
  }, [site, retry])
  const rows = windows(data && now - data.fetched < 3600000 ? data.rows : [], now)
  const days = [...new Set(rows.map((r) => r.time.slice(0, 10)))]
  const active = days.includes(day) ? day : days[0]
  const slots = rows.filter((r) => r.time.startsWith(active))
  const top = best(slots)
  const selected = slots.find((r) => r.time === chosen) ?? top
  const fields = grounds[site.id]
  const sun = useMemo(
    () => (selected ? fields.map((g) => sunlight(g, selected.time, site, campus.buildings)) : []),
    [fields, selected, site, campus],
  )
  const lower = compareReports(reports, now)
  const high = selected?.aqi != null && selected.aqi > 100
  return (
    <>
      <div className="frost">
        <button aria-label="Close Clear Air Window" onClick={close}>
          <X size={20} />
        </button>
        <small>
          <Snowflake size={15} /> {site.name} · Winter practice
        </small>
        <h2 id="air-title">Clear Air Window</h2>
        <p>Compare one-hour outdoor sessions · All times IST</p>
      </div>
      <div className="air-body">
        {!selected ? (
          <p role="status">
            {error || data
              ? 'No upcoming air forecast. You can still compare monitor reports below.'
              : 'Checking the campus forecast…'}
            {(error || data) && (
              <button
                className="air-action"
                onClick={() => {
                  set(undefined)
                  bump((v) => v + 1)
                }}
              >
                Retry forecast
              </button>
            )}
          </p>
        ) : (
          <>
            <div className="air-line">
              {days.map((d) => (
                <button
                  key={d}
                  aria-pressed={d === active}
                  onClick={() => {
                    pick(d)
                    choose('')
                  }}
                >
                  {d === ist(now).slice(0, 10) ? 'Today' : 'Tomorrow'} · {date(d)}
                </button>
              ))}
            </div>
            <h3>Lowest forecast PM2.5 · {label(top.time)}</h3>
            <div className="air-hours">
              {slots.map((r) => (
                <button key={r.time} aria-pressed={selected === r} onClick={() => choose(r.time)}>
                  <span>{label(r.time)}</span>
                  <b>{r.pm.toFixed(1)}</b>
                </button>
              ))}
            </div>
            <p>PM2.5 in µg/m³ · Select an hour to compare conditions.</p>
            <div className="air-metrics">
              {[
                ['US AQI', selected.aqi == null ? '—' : Math.round(selected.aqi)],
                ['Feels like', selected.temp == null ? '—' : Math.round(selected.temp) + '°C'],
                [
                  'Visibility',
                  selected.visibility == null
                    ? '—'
                    : (selected.visibility / 1000).toFixed(1) + ' km',
                ],
                ['Cloud', selected.cloud == null ? '—' : selected.cloud + '%'],
              ].map(([k, v]) => (
                <div key={k}>
                  {k}
                  <strong>{v}</strong>
                </div>
              ))}
            </div>
            {high && (
              <p className="air-alert">
                US AQI above 100. Even the lowest PM2.5 hour may have poor air. Check local
                advisories before practice.
              </p>
            )}
            {selected.visibility != null && selected.visibility < 1000 && (
              <p className="air-alert">Low visibility forecast. Check the field for fog.</p>
            )}
            <p>
              Campus model shared by both grounds · Retrieved {ist(data!.fetched).slice(11)} IST.
              Missing weather appears as —.
            </p>
          </>
        )}
        <h3>Compare grounds {selected && '· ' + label(selected.time)}</h3>
        <p>
          Check pitch access first. Add local PM2.5 readings below to compare recent air at each
          ground.
        </p>
        <div className="air-fields">
          {fields.map(([name, , , way], i) => {
            const r = reports[i]
            return (
              <div key={way}>
                <a
                  href={'https://www.openstreetmap.org/way/' + way}
                  target="_blank"
                  rel="noreferrer"
                >
                  {name} <ExternalLink size={13} />
                </a>
                {selected && (
                  <small>
                    <Sun size={15} />
                    {sun[i]}% sun potential
                  </small>
                )}
                {r ? (
                  <p>
                    <b>{r.pm} µg/m³</b> · {r.name}
                    <br />
                    {r.km} km · {date(r.time.slice(0, 10))} {r.time.slice(11)} IST ·{' '}
                    {Math.floor((now - stamp(r.time)) / 60000)} min ago
                    <br />
                    {quality(r, now)}
                  </p>
                ) : (
                  <p>No station report yet</p>
                )}
                <details>
                  <summary>{r ? 'Edit' : 'Add'} station report</summary>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      const f = new FormData(e.currentTarget)
                      const report = {
                        name: String(f.get('name')).trim(),
                        km: Number(f.get('km')),
                        pm: Number(f.get('pm')),
                        time: String(f.get('time')),
                      }
                      const t = Date.now()
                      if (quality(report, t) === 'Invalid') return
                      tick(t)
                      save(reports.map((v, j) => (i === j ? report : v)))
                      e.currentTarget.closest('details')!.open = false
                    }}
                  >
                    <label>
                      Station name
                      <input name="name" required pattern=".*\S.*" maxLength={50} />
                    </label>
                    <label>
                      Distance (km)
                      <input name="km" type="number" min="0" step="any" required />
                    </label>
                    <label>
                      PM2.5 (µg/m³)
                      <input name="pm" type="number" min="0" step="any" required />
                    </label>
                    <label>
                      Reported (IST)
                      <input
                        name="time"
                        type="datetime-local"
                        required
                        max={ist(now)}
                        defaultValue={ist(now)}
                      />
                    </label>
                    <button className="air-action">Save report</button>
                  </form>
                </details>
              </div>
            )
          })}
        </div>
        <p className="air-note" aria-live="polite">
          {lower !== null
            ? fields[lower][0] +
              ' has the lower reported PM2.5 now. Reports do not predict future conditions.'
            : selected && sun[0] !== sun[1]
              ? fields[sun[0] > sun[1] ? 0 : 1][0] +
                ' has more potential sunlight. Air comparison inconclusive.'
              : 'No clear ground preference. Confirm access and pitch availability.'}
        </p>
        <details>
          <summary>Sources & comparison rules</summary>
          <p>
            Hourly forecasts from{' '}
            <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
              Open-Meteo
            </a>{' '}
            and CAMS ENSEMBLE / CAMS Global. US AQI differs from India’s AQI. These are regional
            estimates, not station observations or safety advice.
          </p>
          <p>
            We compare available starts from 8 AM through 4 PM by PM2.5, then cloud cover. Sun
            potential samples five points near the ground centre at mid-session using mapped
            buildings, ignoring trees and clouds.
          </p>
          <p>
            Enter comparable readings from two different monitors. We use reports within 5 km and
            one hour, at most 30 minutes apart. These are comparison heuristics. Reports stay in
            this panel until closed. Grounds © OpenStreetMap contributors.
          </p>
        </details>
      </div>
    </>
  )
}
export function AirButton({ pause }: { pause: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [open, set] = useState(false)
  return (
    <>
      <button
        aria-label="Clear Air Window"
        aria-haspopup="dialog"
        onClick={() => {
          pause()
          set(true)
          ref.current?.showModal()
          ref.current?.scrollTo(0, 0)
        }}
      >
        <Wind size={17} />
        Clear Air
      </button>
      {createPortal(
        <dialog ref={ref} aria-labelledby="air-title" className="air" onClose={() => set(false)}>
          {open && <Practice close={() => ref.current?.close()} />}
        </dialog>,
        document.body,
      )}
    </>
  )
}
