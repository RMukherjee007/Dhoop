import { useMemo } from 'react'
import { Sun } from 'lucide-react'
import { compare, type Network } from './core/routes'
import { clock, end, meridiem, start, step } from './core/sun'
import type { Trip } from './Planner'
import data from './generated/network.json'

const net = data as unknown as Network
const tables = net.tables.map((s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)))

export function useDay(trip: Trip) {
  return useMemo(
    () =>
      Array.from({ length: 1 + (end - start) / step }, (_, i) =>
        compare(net, tables, trip.from, trip.to, start + i * step, trip.budget),
      ),
    [trip],
  )
}

export function Timeline({
  day,
  time,
  onChange,
}: {
  day: ReturnType<typeof useDay>
  time: number
  onChange: (n: number) => void
}) {
  const fractions = day.map((w) => (w ? w.best.sun / w.best.seconds : 0))
  const peak = start + fractions.indexOf(Math.max(...fractions)) * step
  return (
    <div className="timeline">
      <div className="timeline-caption">
        <span>Sunlit share of walk</span>
        <button title="Jump to the highest share of sunlight" onClick={() => onChange(peak)}>
          <Sun size={14} /> Sunniest at {clock(peak)} {meridiem(peak)}
        </button>
      </div>
      <div
        className="histogram"
        aria-hidden="true"
        onPointerDown={(e) => {
          const { left, width } = e.currentTarget.getBoundingClientRect()
          const index = Math.min(
            fractions.length - 1,
            Math.max(0, Math.floor(((e.clientX - left) * fractions.length) / width)),
          )
          onChange(start + index * step)
        }}
      >
        {fractions.map((ratio, i) => (
          <i
            key={i}
            style={{ height: Math.max(3, ratio * 100) + '%' }}
            className={i * step + start <= time ? 'past' : ''}
          />
        ))}
      </div>
    </div>
  )
}
