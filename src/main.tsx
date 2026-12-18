import { AirButton } from './Practice'
import { createRoot } from 'react-dom/client'
import { useState, useMemo, useEffect, useRef } from 'react'
import {
  CalendarDays,
  Map,
  Link2,
  Check,
  Route,
  CircleHelp,
  Layers3,
  MapPin,
  Play,
  Pause,
  X,
  MoveUpRight,
  Compass,
  MousePointerClick,
  ChevronDown,
} from 'lucide-react'
import '@fontsource-variable/dm-sans/index.css'
import './style.css'
import { CampusMap, type Layers } from './Map'
import { Sky } from './Sky'
import { start, end, step, sunAt, clock, meridiem } from './core/sun'

import { Planner, type Trip } from './Planner'
import { readPlan, planUrl } from './core/link'
import { Timeline, useDay } from './Timeline'
import { AtlasContext, loadCampus, useAtlas, type Atlas } from './atlas'
import { campuses, resolveCampus } from './core/campuses'

function Root() {
  const [atlas, setAtlas] = useState<Atlas | null>(null)
  const [planning, setPlanning] = useState(true)
  const [status, setStatus] = useState<'loading' | 'error' | 'ready'>('loading')
  const [search, setSearch] = useState(location.search)
  useEffect(() => {
    const back = () => setSearch(location.search)
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [])
  useEffect(() => {
    let active = true
    const site = resolveCampus(search)
    setStatus('loading')
    loadCampus(site)
      .then((data) => {
        if (!active) return
        document.title = 'Dhoop · ' + site.name + ' sunlight map'
        setAtlas(data)
        setStatus('ready')
      })
      .catch(() => {
        if (active) setStatus('error')
      })
    return () => {
      active = false
    }
  }, [search])
  function change(id: string) {
    const url = new URL(location.href)
    url.search = ''
    if (id !== 'iit-delhi') url.searchParams.set('campus', id)
    history.pushState(null, '', url)
    setSearch(url.search)
  }
  if (status === 'error')
    return (
      <div className="map-status" role="alert">
        Couldn’t load this map. <button onClick={() => location.reload()}>Retry</button>
        <a href="/">Open IIT Delhi</a>
      </div>
    )
  if (!atlas || status === 'loading')
    return (
      <div className="map-status" role="status">
        Loading {resolveCampus(search).name}…
      </div>
    )
  return (
    <AtlasContext.Provider value={atlas}>
      <App key={atlas.site.id} planning={planning} setPlanning={setPlanning} change={change} />
    </AtlasContext.Provider>
  )
}

function App({
  planning,
  setPlanning,
  change,
}: {
  planning: boolean
  setPlanning: (n: boolean) => void
  change: (id: string) => void
}) {
  const { site, network, heights } = useAtlas()
  const [from, to, at] = site.example
  const initial = readPlan(location.search, network.names.length, { from, to, time: at, budget: 2 })
  const [trip, setTrip] = useState<Trip>({
    from: initial.from,
    to: initial.to,
    budget: initial.budget,
  })
  const [time, setTime] = useState(initial.time)
  const day = useDay(trip)
  const result = planning ? day[(time - start) / step] : null
  const [collapsed, setCollapsed] = useState(false)
  const [copied, setCopied] = useState(false)
  const share = useRef<HTMLDialogElement>(null)
  const link = planUrl(location.href, { ...trip, time }, site.id)
  const copyLink = async () => {
    setPlaying(false)
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
    } catch {
      share.current?.showModal()
    }
  }
  useEffect(() => {
    if (!copied) return
    const timeout = setTimeout(() => setCopied(false), 2200)
    return () => clearTimeout(timeout)
  }, [copied])
  useEffect(() => setCopied(false), [link])
  const [playing, setPlaying] = useState(false)
  const [open, setOpen] = useState(false)
  const [layers, setLayers] = useState<Layers>({ shadows: true, buildings: true, labels: true })
  const help = useRef<HTMLDialogElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const sun = useMemo(() => sunAt(time, site.center), [time, site])
  useEffect(() => {
    if (!playing) return
    if (time >= end) {
      setPlaying(false)
      return
    }
    const timer = setTimeout(() => setTime(time + step), 245)
    return () => clearTimeout(timer)
  }, [time, playing])
  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', esc)
    return () => {
      window.removeEventListener('pointerdown', close)
      window.removeEventListener('keydown', esc)
    }
  }, [open])
  return (
    <>
      <header>
        <h1>
          <img src="/sun.svg" alt="" />
          Dhoop
        </h1>
        <label className="campus-picker">
          <MapPin size={16} />
          <select aria-label="Campus map" value={site.id} onChange={(e) => change(e.target.value)}>
            {campuses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <ChevronDown size={15} />
        </label>
        <nav aria-label="Map mode">
          <button aria-pressed={planning} onClick={() => setPlanning(true)}>
            <Route size={17} />
            Plan walk
          </button>
          <button aria-pressed={!planning} onClick={() => setPlanning(false)}>
            <Map size={17} />
            Explore map
          </button>
          <AirButton from={trip.from} pause={() => setPlaying(false)} />
        </nav>
        <div className="menu" ref={menu}>
          <button
            className="header-button"
            aria-label="Map layers"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            <Layers3 size={18} />
            <span>Layers</span>
            <ChevronDown size={14} />
          </button>
          {open && (
            <div className="popover panel">
              {(['shadows', 'buildings', 'labels'] as const).map((k) => (
                <label key={k}>
                  <input
                    type="checkbox"
                    checked={layers[k]}
                    onChange={() => setLayers({ ...layers, [k]: !layers[k] })}
                  />
                  {k}
                </label>
              ))}
            </div>
          )}
        </div>
        <button
          className="header-button help"
          aria-label="How it works"
          onClick={() => {
            setPlaying(false)
            help.current?.showModal()
          }}
        >
          <CircleHelp size={18} />
          <span>How it works</span>
        </button>
        {planning && (
          <button
            className="copy header-button"
            aria-label="Copy walk link"
            title="Copy walk link"
            onClick={copyLink}
          >
            {copied ? <Check size={17} /> : <Link2 size={17} />}
            <span>{copied ? 'Copied' : 'Share walk'}</span>
          </button>
        )}
      </header>
      {copied && (
        <div className="notice" role="status">
          <Check size={16} />
          Walk link copied
        </div>
      )}
      <main className={planning ? 'planning' + (collapsed ? ' compact' : '') : ''}>
        <CampusMap
          key={planning ? trip.from + '-' + trip.to : 'explore'}
          sun={sun}
          layers={layers}
          result={result}
          collapsed={collapsed}
          endpoints={planning ? [network.names[trip.from], network.names[trip.to]] : []}
        />
        {planning && (
          <Planner
            trip={trip}
            onChange={(p) => {
              setPlaying(false)
              setTrip(p)
            }}
            result={result}
            time={time}
            collapsed={collapsed}
            toggle={() => setCollapsed(!collapsed)}
          />
        )}
        <section aria-label="Sunlight explorer" className="panel explorer">
          <div className="date">
            <CalendarDays size={16} />
            Saturday, 19 Dec 2026
          </div>
          <div className="display-time">
            <strong>{clock(time)}</strong>
            <span>{meridiem(time)}</span>
            <small>IST</small>
            <button
              className="play"
              aria-label={playing ? 'Pause sunlight animation' : 'Play sunlight animation'}
              onClick={() => {
                if (time === end) setTime(start)
                setPlaying(!playing)
              }}
            >
              {playing ? (
                <Pause size={19} fill="currentColor" />
              ) : (
                <Play size={19} fill="currentColor" />
              )}
            </button>
          </div>
          {!planning && <Sky time={time} />}
          <div className="slider">
            {planning && (
              <Timeline
                day={day}
                time={time}
                onChange={(n) => {
                  setPlaying(false)
                  setTime(n)
                }}
              />
            )}
            <input
              type="range"
              aria-label="Time of day"
              aria-valuetext={clock(time) + ' ' + meridiem(time) + ' IST'}
              min={start}
              max={end}
              step={step}
              value={time}
              style={{
                background: `linear-gradient(90deg,#ffb208 ${((time - start) / (end - start)) * 100}%,#eae8df 0)`,
              }}
              onChange={(e) => {
                setPlaying(false)
                setTime(Number(e.target.value))
              }}
            />
            <div className="ticks">
              <span>9 AM</span>
              <span>12 PM</span>
              <span>3:30 PM</span>
            </div>
          </div>
          <div className="metrics">
            <div>
              <MoveUpRight />
              <span>Sun elevation</span>
              <b>{sun.altitude.toFixed(1)}°</b>
            </div>
            <div>
              <Compass />
              <span>Azimuth</span>
              <b>{sun.azimuth.toFixed(1)}°</b>
            </div>
          </div>
        </section>
        {planning ? (
          <div className="route-key panel">
            <span>Sun</span>
            <span>Shade</span>
            {result && result.best !== result.fast && <span>Fastest</span>}
          </div>
        ) : (
          <>
            <div className="legend panel">
              <span>
                <i />
                Sunlight
              </span>
              <span>
                <i />
                Shade
              </span>
              <span>
                <i />
                Building
              </span>
            </div>
            <div className="hint panel">
              <MousePointerClick size={16} />
              Tap the map to check sunlight
            </div>
          </>
        )}
      </main>
      <dialog ref={share}>
        <article>
          <button
            className="close"
            aria-label="Close share dialog"
            onClick={() => share.current?.close()}
          >
            <X size={20} />
          </button>
          <h2>Share this walk</h2>
          <p>Copy the link to share your stops, departure time and detour limit.</p>
          <input
            aria-label="Walk link"
            className="share-link"
            readOnly
            value={link}
            onFocus={(e) => e.target.select()}
          />
        </article>
      </dialog>
      <dialog
        ref={help}
        onClick={(e) => {
          if (e.target === help.current) help.current.close()
        }}
      >
        <article>
          <button className="close" aria-label="Close" onClick={() => help.current?.close()}>
            <X size={20} />
          </button>
          <h2>How Dhoop works</h2>
          <p>
            Drag the slider or press play to see winter shadows move across {site.name}. Tap a spot
            to check its estimated direct sunlight. You can also focus the map, pan with the arrow
            keys and press Enter to check the centre.
          </p>
          <h3>Choosing a walk</h3>
          <p>
            We compare up to 12 loop-free routes at 1.3 m/s. Dhoop chooses the least time in shade
            within your limit if it saves at least 15 seconds of shade and adds sunlight. Otherwise
            it keeps the fastest walk.
          </p>
          <p>
            Each timeline bar shows how much of the recommended walk is in sunlight at that
            departure time. Tap Sunniest to jump to the highest percentage. The line shows sunlight
            at departure. The totals account for moving shadows as you walk. The range shows how
            much sun the selected walk gets if unknown building heights are 6, 9 or 12 metres. The
            central estimate uses 9 m.
          </p>
          <p>
            Markers are nearby path points. Routes can include steps, service roads and covered
            passages. Campus access and entrances have not been verified on site.
          </p>
          <h3>Sun and shade</h3>
          <p>
            SunCalc gives the sun’s angle above the horizon and its compass bearing clockwise from
            north. We project each building away from the sun using its height, the coordinates of{' '}
            {site.name} and the selected time in IST.
          </p>
          <h3>What’s estimated</h3>
          <p>
            This clear-sky model assumes flat ground. {heights.known} of {heights.total} building
            footprints in the central study area have mapped heights or floor counts. We use 3 m per
            floor, otherwise 9 m for most buildings and 3 m for sheds.
          </p>
          <p>
            Trees, clouds and fog can change actual sunlight. The model doesn’t predict temperature
            or access to a path.
          </p>
          <a href="https://www.openstreetmap.org/copyright" rel="noreferrer" target="_blank">
            Map data © OpenStreetMap contributors · ODbL
          </a>
        </article>
      </dialog>
    </>
  )
}
createRoot(document.getElementById('root')!).render(<Root />)
