import { memo } from 'react'
import {
  ArrowDownUp,
  Sun,
  Clock3,
  ChevronDown,
  ChevronUp,
  Footprints,
  ArrowRight,
} from 'lucide-react'
import type { Comparison, Walk } from './core/routes'
import type { Point } from './core/geo'
import type { Shadow } from './core/shadow'
import { covers } from './core/shadow'
import { samples } from './core/exposure'
import { Sky } from './Sky'
import { useAtlas } from './atlas'

export type Trip = { from: number; to: number; budget: number }
export const duration = (seconds: number) => {
  const s = Math.round(seconds)
  return s >= 60 ? Math.floor(s / 60) + 'm ' + String(s % 60).padStart(2, '0') + 's' : s + 's'
}

function Stats({
  walk,
  heading,
  recommended,
}: {
  walk: Walk
  heading: string
  recommended: boolean
}) {
  return (
    <div className={'walk' + (recommended ? ' recommended' : '')}>
      <div className="walk-head">
        {recommended ? <Sun size={16} /> : <Clock3 size={15} />}
        {heading}
      </div>
      <div className="walk-value">
        <strong>{duration(walk.seconds)}</strong> <small>{Math.round(walk.metres)} m</small>
      </div>
      <div className="bar">
        <div style={{ width: (100 * walk.sun) / walk.seconds + '%' }} />
      </div>
      <div className="walk-stat">
        <span>
          Sun <em>· {Math.round((100 * walk.sun) / walk.seconds)}%</em>
        </span>
        <b>{duration(walk.sun)}</b>
      </div>
      <div className="walk-stat">
        <span>Shade</span>
        <b>{duration(walk.shade)}</b>
      </div>
    </div>
  )
}
export function Planner({
  trip,
  onChange,
  result,
  time,
  collapsed,
  toggle,
}: {
  time: number
  collapsed: boolean
  toggle: () => void
  trip: Trip
  onChange: (s: Trip) => void
  result: Comparison | null
}) {
  const {
    network: { names },
  } = useAtlas()
  const swap = () => onChange({ ...trip, from: trip.to, to: trip.from })
  const different = result && result.best !== result.fast
  return (
    <section aria-label="Walk planner" className="planner panel">
      <div className="walk-title">
        <Sky time={time} />
        <h2>Plan a walk</h2>
      </div>
      <button
        className="sheet-toggle"
        aria-label={collapsed ? 'Expand walk details' : 'Collapse walk details'}
        aria-expanded={!collapsed}
        onClick={toggle}
      >
        {collapsed ? (
          <>
            <span>{names[trip.from]}</span>
            <ArrowRight size={15} />
            <span>{names[trip.to]}</span>
            <ChevronUp size={18} />
          </>
        ) : (
          <>
            <span>Walk details</span>
            <ChevronDown size={18} />
          </>
        )}
      </button>
      <div className="endpoints">
        {(['from', 'to'] as const).map((key, i) => (
          <label key={key}>
            <b>{i ? 'B' : 'A'}</b>
            <small>{i ? 'To' : 'From'}</small>
            <select
              aria-label={i ? 'Destination' : 'Start'}
              value={trip[key]}
              onChange={(e) => {
                const n = Number(e.target.value)
                if (n === trip[i ? 'from' : 'to']) swap()
                else onChange({ ...trip, [key]: n })
              }}
            >
              {names.map((name, j) => (
                <option key={name} value={j}>
                  {name}
                </option>
              ))}
            </select>
            <ChevronDown size={15} />
          </label>
        ))}
        <button className="swap" aria-label="Reverse walk" onClick={swap}>
          <ArrowDownUp size={17} />
        </button>
      </div>
      <div className="budget">
        Extra walking
        <div role="group" aria-label="Maximum detour">
          {[0, 1, 2].map((n) => (
            <button
              key={n}
              aria-pressed={trip.budget === n}
              onClick={() => onChange({ ...trip, budget: n })}
            >
              {n ? '+' + n + ' min' : 'None'}
            </button>
          ))}
        </div>
      </div>
      {!result ? (
        <p>No connected walk found between these points.</p>
      ) : (
        <>
          <div className="stats">
            {different && <Stats walk={result.fast} heading="Fastest" recommended={false} />}
            <Stats walk={result.best} heading={different ? 'Dhoop' : 'Fastest walk'} recommended />
          </div>
          <div className="verdict">
            <Footprints size={19} />
            <p>
              {different ? (
                <>
                  <b>
                    {duration(Math.round(result.fast.shade) - Math.round(result.best.shade))} less
                    shade
                  </b>{' '}
                  for {duration(Math.round(result.best.seconds) - Math.round(result.fast.seconds))}{' '}
                  extra walking.
                </>
              ) : trip.budget === 0 ? (
                'Showing the fastest walk.'
              ) : (
                'Stay on the fastest walk. No worthwhile detour found.'
              )}
            </p>
          </div>
          <div className="estimate">
            {result.count} {result.count === 1 ? 'walk' : 'walks'} checked · Est. sun{' '}
            {duration(result.range[0])}
            {duration(result.range[0]) !== duration(result.range[1]) && (
              <>–{duration(result.range[1])}</>
            )}
            {result.sensitive && <strong>Route may change with height estimates.</strong>}
          </div>
        </>
      )}
    </section>
  )
}

// The overlay shows shadows at departure. Scores use each edge's arrival time.
export const WalkOverlay = memo(function WalkOverlay({
  result,
  shadows,
}: {
  result: Comparison
  shadows: (Shadow | null)[]
}) {
  const { network } = useAtlas()
  const { fast, best } = result
  const line = (pts: Point[]) => 'M' + pts.join('L')
  const shade: string[] = []
  for (const [k, id] of best.ids.entries()) {
    const a = best.line[k],
      b = best.line[k + 1]
    const pts = samples(a, b)
    const covered = network.segments[Math.abs(id) - 1].covered
    const at = (i: number) =>
      [a[0] + ((b[0] - a[0]) * i) / pts.length, a[1] + ((b[1] - a[1]) * i) / pts.length].join(',')
    let dark = false
    pts.forEach((p, i) => {
      const current = covered || shadows.some((s) => !s || covers(p, s))
      if (current !== dark) shade.push((current ? 'M' : 'L') + at(i))
      dark = current
    })
    if (dark) shade.push('L' + at(pts.length))
  }
  return (
    <g className="walk-overlay" strokeLinejoin="round" strokeLinecap="round" fill="none">
      {fast !== best && (
        <>
          <path d={line(fast.line)} stroke="#fff" strokeWidth={8} />
          <path d={line(fast.line)} stroke="#514e48" strokeWidth={4.5} strokeDasharray="5 8" />
        </>
      )}
      <path d={line(best.line)} stroke="#fff" strokeWidth={13} />
      <path d={line(best.line)} stroke="#fa9d05" strokeWidth={8} />
      <path d={shade.join('')} stroke="#516d95" strokeWidth={8} strokeLinecap="butt" />
    </g>
  )
})
