import { AirHistory } from './AirHistory'
import { monitors } from './core/fieldMap'
import { pairedEvidence, distinctEvidence } from './core/airEvidence'
import { EvidenceLab } from './EvidenceLab'
import { Captain } from './Captain'
import { readSession, sessionLabel } from './core/team'
import { FieldMap } from './FieldMap'
import { local } from './core/geo'
import { createPortal } from 'react-dom'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Snowflake, Wind, X, Sun, ExternalLink } from './icons'
import { useAtlas } from './atlas'
import {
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
import { loadStations, nearest, type Station } from './core/stations'
import { confidence, practiceHour, caution, groundChoice, outlook } from './core/recommend'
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
function Practice({ close, from }: { close: () => void; from: number }) {
  const { site, campus, stops, network } = useAtlas()
  const [now, tick] = useState(Date.now)
  const [data, set] = useState<Forecast>()
  const [error, fail] = useState(false)
  const [retry, bump] = useState(0)
  const [invite] = useState(() => readSession(location.search, site))
  const [chosen, choose] = useState(invite?.time ?? '')
  const [fieldOverride, selectField] = useState<number | null>(invite?.field ?? null)
  const [day, pick] = useState(invite?.time.slice(0, 10) ?? '')
  const [manual, save] = useState<(Report | null)[]>([null, null])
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
  const top = practiceHour(slots)
  const selected = slots.find((r) => r.time === chosen) ?? top
  const fields = grounds[site.id]
  const sun = useMemo(
    () => (selected ? fields.map((g) => sunlight(g, selected.time, site, campus.buildings)) : []),
    [fields, selected, site, campus],
  )
  const [stations, update] = useState<Station[]>()
  const interval = Math.floor(now / 900000)
  useEffect(() => {
    let active = true
    loadStations().then((rows) => {
      if (active) update(rows)
    })
    return () => {
      active = false
    }
  }, [interval, retry])
  const automatic = fields.map((g) => nearest(stations ?? [], g, now))
  const reports = manual.map((r, i) => r ?? automatic[i])
  const blends = pairedEvidence(stations ?? [], fields, now)
  const shared = !manual.some(Boolean) && !!automatic[0] && automatic[0].id === automatic[1]?.id
  const comparable =
    manual.every(Boolean) || (!manual.some(Boolean) && distinctEvidence(blends[0], blends[1]))
  const comparison = manual.some(Boolean)
    ? reports
    : blends.map((g) => (g.conflict ? null : g.estimate))
  const lower = comparable ? compareReports(comparison, now) : null
  const nearby = monitors(site, stations ?? [], now).map((m) => m.station)
  const topSun = useMemo(
    () => (top ? fields.map((g) => sunlight(g, top.time, site, campus.buildings)) : []),
    [top, fields, site, campus],
  )
  const origin = network.names[from]
  const distances = fields.map(([, lat, lon]) => {
    const [x, y] = local(lat, lon, site.center)
    return Math.round(Math.hypot(x - stops[from][0], y - stops[from][1]) / 10) * 10
  })
  const choice = top
    ? groundChoice(top, topSun, comparison, comparable, now, { origin, distances })
    : null
  const selectedChoice = selected
    ? groundChoice(selected, sun, comparison, comparable, now, { origin, distances })
    : null
  const field = fieldOverride ?? selectedChoice?.index ?? 0
  const unavailable = invite && chosen === invite.time && selected?.time !== invite.time
  const conditions = selected ? outlook(selected) : null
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
        {unavailable && (data || error) && (
          <div className="air-alert" role="status">
            <b>
              {fields[invite.field][0]} · {sessionLabel(invite.time)}
            </b>
            <p>
              {stamp(invite.time) < now
                ? 'This session has already started or ended.'
                : 'No forecast for this session.'}{' '}
              {selected ? 'The options below are for a new practice.' : ''}
            </p>
          </div>
        )}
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
            {invite && invite.time === selected.time && (
              <p className="air-note">
                Shared session · <b>{fields[invite.field][0]}</b> · {sessionLabel(invite.time)}
              </p>
            )}
            {choice && (
              <section
                className={'practice-pick' + (caution(top) ? ' guarded' : '')}
                aria-live="polite"
              >
                <small>
                  {caution(top)
                    ? 'Every available hour has a caution'
                    : 'Practice pick · ' + date(active)}
                </small>
                <h3>
                  {caution(top)
                    ? 'Consider postponing'
                    : (choice.index === null ? 'Either ground' : fields[choice.index][0]) +
                      ' · ' +
                      label(top.time) +
                      ' – ' +
                      label(ist(stamp(top.time) + 3600000))}
                </h3>
                <p>
                  {caution(top)
                    ? 'Lowest PM2.5 at ' +
                      label(top.time) +
                      '. Check local conditions before choosing a ground.'
                    : choice.reason}
                </p>
                <p>
                  {top.pm.toFixed(1)} µg/m³ ·{' '}
                  {slots.some((r) => r.pm < top.pm)
                    ? 'Lower PM2.5 hours have warnings or incomplete forecasts.'
                    : 'Lowest forecast PM2.5 of the available hours.'}{' '}
                  {outlook(top).missing && 'Some forecast checks are unavailable.'}
                </p>
                {selected !== top && (
                  <button onClick={() => choose('')}>View {label(top.time)} conditions</button>
                )}
              </section>
            )}
            <h3>Compare starts · {label(selected.time)}</h3>
            <div className="air-hours">
              {slots.map((r) => (
                <button key={r.time} aria-pressed={selected === r} onClick={() => choose(r.time)}>
                  <span>{label(r.time)}</span>
                  <b>{r.pm.toFixed(1)}</b>
                  <span className="hour-flag">
                    {caution(r) ? 'Check' : outlook(r).missing ? 'Partial' : '—'}
                  </span>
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
            {conditions && (
              <div
                className={'winter-status ' + (conditions.flags.length ? 'air-alert' : 'air-note')}
                role="status"
              >
                <b>
                  {conditions.status} ·{' '}
                  {conditions.weather === 'Unknown' ? 'Weather unavailable' : conditions.weather}
                </b>
                <p>
                  {conditions.flags.length
                    ? conditions.flags.join(' · ') +
                      '. Check local advisories and the pitch before play.'
                    : conditions.missing
                      ? 'Some checks are unavailable. Confirm local conditions.'
                      : 'Check the pitch and local advisories before play.'}
                </p>
              </div>
            )}
            <p>
              Campus model shared by both grounds · Retrieved {ist(data!.fetched).slice(11)} IST.
              Missing weather appears as —.
            </p>
          </>
        )}
        {selected && (
          <Captain
            hour={selected}
            field={field}
            select={selectField}
            sun={sun}
            invited={invite?.time === selected.time && invite.field === field}
          />
        )}
        <FieldMap field={field} setField={selectField} stations={stations} now={now} sun={sun} />
        <h3>Compare grounds {selected && '· ' + label(selected.time)}</h3>
        <p>
          {!stations
            ? 'Checking nearby monitors…'
            : shared
              ? 'One monitor covers both grounds. Its reading cannot distinguish them.'
              : 'Latest observed PM2.5 within 25 km. Check pitch access before practice.'}
        </p>
        <div className="air-fields">
          {fields.map(([name, , , way], i) => {
            const r = reports[i]
            const auto = manual[i] ? null : automatic[i]
            const evidence = confidence(r, now)
            const blend = blends[i]
            const fallback =
              (!manual[i] && blend.conflict) || !r || quality(r, now) !== 'Recent & nearby'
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
                <p>
                  ~{distances[i]} m from {origin} in a straight line
                </p>
                {!manual[i] && blend.used.length > 1 && (
                  <details>
                    <summary>
                      {blend.used.length} nearby stations ·{' '}
                      {blend.conflict
                        ? 'Readings disagree'
                        : blend.estimate?.pm + ' µg/m³ weighted'}
                    </summary>
                    {blend.used.map((r) => (
                      <p key={r.id}>
                        {r.name} · {r.pm} µg/m³ · {r.km.toFixed(1)} km · {r.time.slice(11)} IST
                      </p>
                    ))}
                  </details>
                )}
                {evidence && (
                  <div className="air-score">
                    <span>
                      {evidence.label} confidence · {evidence.score}/100
                    </span>
                    <meter
                      aria-label={name + ' observation confidence'}
                      min="0"
                      max="100"
                      value={evidence.score}
                    />
                  </div>
                )}
                {r ? (
                  <p>
                    <b>{r.pm} µg/m³</b> · {r.name}
                    <br />
                    {r.km.toFixed(1)} km · {date(r.time.slice(0, 10))} {r.time.slice(11)} IST ·{' '}
                    {Math.floor((now - stamp(r.time)) / 60000)} min ago
                    <br />
                    {quality(r, now)}
                    <br />
                    {auto ? auto.source + ' · ' + auto.provider : 'Manual report'}
                  </p>
                ) : (
                  <p>{stations ? 'No recent station in range' : 'Checking reports…'}</p>
                )}
                {fallback && selected && (
                  <p className="air-fallback">
                    Campus forecast · {label(selected.time)}
                    <br />
                    <b>{selected.pm.toFixed(1)} µg/m³</b>
                  </p>
                )}
                {manual[i] && (
                  <button
                    className="air-action"
                    onClick={() => save(manual.map((v, j) => (i === j ? null : v)))}
                  >
                    Use automatic
                  </button>
                )}
                <details>
                  <summary>{manual[i] ? 'Edit report' : 'Enter manually'}</summary>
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
                      save(manual.map((v, j) => (i === j ? report : v)))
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
        <section className="air-note" aria-live="polite">
          <h3>Decision evidence</h3>
          {selectedChoice && <p><b>{selectedChoice.index === null ? 'Either ground' : fields[selectedChoice.index][0]}</b> · {selectedChoice.reason}</p>}
          <p>
            {lower !== null
              ? 'Comparable observations differ now. They do not predict conditions at practice time.'
              : blends.some((b) => b.conflict)
                ? 'Nearby stations disagree. Air evidence is excluded from the ground choice.'
                : 'Available reports cannot establish a reliable air difference between grounds.'}
          </p>
        </section>
        <AirHistory nearby={nearby} rows={data?.rows ?? []} now={now} />
        <details>
          <summary>Data health</summary>
          <p>Forecast · {error ? 'Unavailable' : data && now - data.fetched < 3600000 ? 'Available · retrieved ' + ist(data.fetched).slice(11) + ' IST' : 'Unavailable or expired'}</p>
          <p>Station snapshot · {!stations ? 'Loading' : stations.length ? stations.length + ' reports loaded' : 'No reports available'}</p>
          <p>Each report is checked for age and distance. When local evidence is insufficient, the planner uses the campus forecast if available.</p>
        </details>
        <EvidenceLab />
        <details>
          <summary>Sources & comparison rules</summary>
          <p>
            Up to four fresh stations from one feed contribute per ground. A station must be at least
            twice as close to one ground and separated in distance by at least 60% of the distance
            between grounds, capped at 500 m. More recent, closer
            readings near the median weigh more. A spread above 10 µg/m³ or 30% of the median,
            whichever is larger, triggers a disagreement flag. Shared stations cannot establish a
            cleaner pitch. History uses the last observation in each hour. Change compares the
            oldest and newest displayed values when at least three hours have samples spanning two
            hours and the latest is within two hours.
          </p>
          <p>
            Hourly forecasts from{' '}
            <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
              Open-Meteo
            </a>{' '}
            and CAMS ENSEMBLE / CAMS Global. US AQI differs from India’s AQI. These are regional
            estimates, not station observations or safety advice.
          </p>
          <p>
            From 8 AM to 4 PM, we prefer hours without known US AQI above 100, visibility below 1
            km, fog, precipitation or storms. We favour complete checks, then lower PM2.5 and less
            cloud. A station reading only influences the pick if it will be at most an hour old when
            practice starts. Sun potential samples five points near the ground centre at mid-session
            using mapped buildings, ignoring trees and clouds.
          </p>
          <p>
            Confidence describes local coverage, not safety or sensor accuracy. Distance and
            freshness each start at 50 points. Distance loses five points per km and freshness loses
            25 per hour, each down to zero. Beyond 5 km or one hour we cap the total at 49. High
            starts at 80, moderate at 50.
          </p>
          <p>
            Automatic readings via{' '}
            <a href="https://openaq.org/" target="_blank" rel="noreferrer">
              OpenAQ
            </a>{' '}
            and{' '}
            <a href="https://sensor.community/" target="_blank" rel="noreferrer">
              Sensor.Community
            </a>{' '}
            (ODbL), plus the{' '}
            <a href="https://data.gov.in/resource/real-time-air-quality-index-various-locations" target="_blank" rel="noreferrer">
              CPCB real-time feed
            </a>{' '}
            published through data.gov.in when `DATA_GOV_API_KEY` is configured. The portal requires
            an account key, which belongs in the GitHub secret and optional Lambda environment only.
            CPCB publishes hourly-updated PM2.5 averages; its resource does not document the averaging
            window. Stale or missing values are excluded. Availability varies. A
            shared reading cannot establish a cleaner ground. With no
            clear difference in air, sun or coverage, we favour the ground closer to your walk
            start. Confirm pitch access. Forecasts cover the whole campus. We compare two distinct
            reports from the same feed or two manual entries within 5 km and one hour, at most 30
            minutes apart. These are comparison heuristics. Manual reports stay in this panel until
            closed. Grounds © OpenStreetMap contributors.
          </p>
        </details>
      </div>
    </>
  )
}
export function AirButton({ pause, from }: { pause: () => void; from: number }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [open, set] = useState(false)
  useEffect(() => {
    if (new URLSearchParams(location.search).has('practice')) {
      set(true)
      ref.current?.showModal()
    }
  }, [])
  function closePanel() {
    set(false)
    const url = new URL(location.href)
    if (url.searchParams.has('practice')) {
      url.searchParams.delete('practice')
      url.searchParams.delete('ground')
      history.replaceState(null, '', url)
    }
  }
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
        <dialog ref={ref} aria-labelledby="air-title" className="air" onClose={closePanel}>
          {open && <Practice from={from} close={() => ref.current?.close()} />}
        </dialog>,
        document.body,
      )}
    </>
  )
}
