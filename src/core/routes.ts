import { start, step } from './sun.ts'
import { slots } from './exposure.ts'
import type { Point } from './geo.ts'

export const speed = 1.3
export type Segment = { a: Point; b: Point; metres: number; covered: boolean }
export type Network = {
  names: string[]
  segments: Segment[]
  pairs: Record<string, number[][]>
  tables: string[]
}
export type Walk = {
  ids: number[]
  line: Point[]
  metres: number
  seconds: number
  sun: number
  shade: number
}
export type Choice = { fast: Walk; best: Walk; count: number }

export function score(
  ids: number[],
  segments: Segment[],
  table: Uint8Array,
  departure: number,
): Walk {
  let elapsed = 0,
    sun = 0
  const line: Point[] = []
  // Signs encode direction. IDs are one-based so edge zero can be reversed.
  for (const id of ids) {
    const i = Math.abs(id) - 1
    const edge = segments[i]
    if (!line.length) line.push(id > 0 ? edge.a : edge.b)
    line.push(id > 0 ? edge.b : edge.a)
    const duration = edge.metres / speed
    const t = (departure - start + (elapsed + duration / 2) / 60) / step
    if (t < 0 || t > slots - 1) throw Error('Walk outside sunlight table')
    const lo = Math.floor(t),
      hi = Math.ceil(t)
    const a = table[i * slots + lo],
      b = table[i * slots + hi]
    sun += (duration * (a + (b - a) * (t - lo))) / 255
    elapsed += duration
  }
  return {
    ids,
    line,
    metres: elapsed * speed,
    seconds: elapsed,
    sun,
    shade: Math.max(0, elapsed - sun),
  }
}

export function choose(walks: Walk[], extraMinutes: number): Choice | null {
  if (!walks.length) return null
  const fast = walks.reduce((a, b) => (b.seconds < a.seconds ? b : a))
  const allowed = walks.filter((w) => w.seconds <= fast.seconds + 60 * extraMinutes + 1e-7)
  const ranked = allowed.sort((a, b) => a.shade - b.shade || a.seconds - b.seconds)
  const best = ranked.find((w) => fast.shade - w.shade >= 15 && w.sun > fast.sun) ?? fast
  return { fast, best, count: allowed.length }
}

export function compare(
  net: Network,
  tables: Uint8Array[],
  from: number,
  to: number,
  time: number,
  budget: number,
) {
  const paths = net.pairs[Math.min(from, to) + '-' + Math.max(from, to)]
  if (!paths?.length) return null
  const ids =
    from < to
      ? paths
      : paths.map((path) =>
          path
            .slice()
            .reverse()
            .map((i) => -i),
        )
  const scenarios = tables.map((data) => ids.map((path) => score(path, net.segments, data, time)))
  const choice = choose(scenarios[0], budget)!
  const sensitive = scenarios
    .slice(1)
    .some((rows) => choose(rows, budget)!.best.ids !== choice.best.ids)
  const sunTimes = scenarios.map((rows) => rows.find((r) => r.ids === choice.best.ids)!.sun)
  return { ...choice, sensitive, range: [Math.min(...sunTimes), Math.max(...sunTimes)] }
}
export type Comparison = NonNullable<ReturnType<typeof compare>>
