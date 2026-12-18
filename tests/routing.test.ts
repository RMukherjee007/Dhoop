import { describe, it, expect } from 'vitest'
import { alternatives, buildGraph } from '../src/core/graph'
import { samples, slots, exposureTable } from '../src/core/exposure'
import { choose, compare, score, speed, type Network } from '../src/core/routes'
import { start, end, step } from '../src/core/sun'
import type { Point } from '../src/core/geo'
import { campuses, resolveCampus } from '../src/core/campuses'
import { planUrl, readPlan } from '../src/core/link'
const maps = import.meta.glob<{ network: Network }>('../src/generated/iit-*.json', {
  eager: true,
  import: 'default',
})
const data = maps['../src/generated/iit-delhi.json'].network

const network = data as unknown as Network
const tables = network.tables.map((value) => new Uint8Array(Buffer.from(value, 'base64')))
const coords = new Map<number, Point>([
  [1, [0, 0]],
  [2, [2, 0]],
  [3, [0, 3]],
  [4, [2, 3]],
])
const foot = (...nodes: number[]) => ({ nodes, tags: { highway: 'footway' } })
describe('Walking graph', () => {
  it('finds distinct loopless alternatives sorted by length and obeys a hard cap', () => {
    const g = buildGraph(coords, [foot(1, 2, 4), foot(1, 3, 4), foot(3, 2), foot(2, 1)], new Map())
    expect(g.edges).toHaveLength(5)
    const paths = alternatives(g, 1, 4, 10)
    expect(paths).toHaveLength(4)
    expect(paths.map((p) => p.metres)).toEqual([5, 5, 4 + Math.sqrt(13), 6 + Math.sqrt(13)])
    expect(alternatives(g, 4, 1, 0)).toHaveLength(2)
    for (const p of paths) expect(new Set(p.nodes).size).toBe(p.nodes.length)
  })
  it('cannot connect paths at a geometric crossing, a forbidden node or a missing node', () => {
    for (const ways of [[foot(1, 4), foot(2, 3)], [foot(1, 5, 2)], [foot(1, 3, 2)]]) {
      const g = buildGraph(coords, ways, new Map([[3, { barrier: 'gate' }]]))
      expect(alternatives(g, 1, 2, 100)).toEqual([])
    }
    expect(choose([], 2)).toBeNull()
  })
  it('drops restricted ways and excludes indoor corridors and polygons', () => {
    const restricted: Record<string, string>[] = [
      { foot: 'no' },
      { access: 'private' },
      { indoor: 'yes' },
      { highway: 'corridor' },
      { area: 'yes' },
    ]
    for (const tags of restricted) {
      const g = buildGraph(
        coords,
        [{ nodes: [1, 2], tags: { highway: 'path', ...tags } }],
        new Map(),
      )
      expect(g.edges).toHaveLength(0)
    }
  })
})
describe('Exposure along a walk', () => {
  it('uses equal midpoints, and keeps roofed paths shaded even in an empty scene', () => {
    expect(samples([0, 0], [8, 0], 3).map((p) => p[0])).toEqual([8 / 6, 4, 40 / 6])
    const g = buildGraph(
      coords,
      [foot(1, 2), { nodes: [3, 4], tags: { highway: 'path', covered: 'yes' } }],
      new Map(),
    )
    const exposure = exposureTable(g.edges, coords, [])
    expect(exposure.slice(0, slots).every((x) => x === 255)).toBe(true)
    expect(exposure.slice(slots).every((x) => x === 0)).toBe(true)
  })
  it('scores the travel midpoint of each edge and interpolates across slots', () => {
    const segments = [
      { a: [0, 0] as Point, b: [195, 0] as Point, metres: 195, covered: false },
      { a: [195, 0] as Point, b: [390, 0] as Point, metres: 195, covered: false },
    ]
    const table = new Uint8Array(2 * slots)
    table[1] = 255
    const forward = score([1, 2], segments, table, start)
    const backward = score([-2, -1], segments, table, start)
    expect(forward.sun).toBeCloseTo(150 * 0.25)
    expect(backward.sun).toBeCloseTo(150 * 0.75)
    expect(backward.line).toEqual(forward.line.slice().reverse())
    expect(forward.shade).toBeCloseTo(300 - forward.sun)
  })
  it('keeps the fastest walk if shade savings are too small or the detour exceeds the limit', () => {
    const fast = { ids: [], line: [], seconds: 100, shade: 60, sun: 40, metres: 130 }
    const small = { ...fast, seconds: 110, shade: 46, sun: 64 }
    const long = { ...fast, seconds: 161, shade: 2, sun: 159 }
    const good = { ...fast, seconds: 160, shade: 45, sun: 115 }
    expect(choose([fast, small, long], 1)?.best).toBe(fast)
    expect(choose([long, fast, small, good], 1)?.best).toBe(good)
  })
})
describe('Real campus routes', () => {
  it('reproduces the library to lecture hall example and switches back at noon', () => {
    const result = compare(network, tables, 1, 5, 905, 2)!
    expect(result.sensitive).toBe(false)
    expect(result.fast.shade - result.best.shade).toBeGreaterThan(60)
    expect(result.best.seconds - result.fast.seconds).toBeLessThan(24)
    expect(result.fast.metres).toBeCloseTo(222, 0)
    const noon = compare(network, tables, 1, 5, 720, 2)!
    expect(noon.best).toBe(noon.fast)
    expect(compare(network, tables, 1, 5, 900, 2)?.sensitive).toBe(true)
    expect(compare(network, tables, 1, 1, 720, 2)).toBeNull()
  })
  it.each(campuses)('validates every walk and departure at $name', (site) => {
    const { network } = maps['../src/generated/' + site.id + '.json']
    const tables = network.tables.map((t) => new Uint8Array(Buffer.from(t, 'base64')))
    const [from, to, time] = site.example
    const plan = { from, to, time, budget: 2 }
    const search = new URL(planUrl('https://dhoop.amplify.app', plan, site.id)).search
    expect(resolveCampus(search)).toBe(site)
    expect(readPlan(search, 6)).toEqual(plan)
    const demo = compare(network, tables, from, to, time, 2)!
    expect(demo.sensitive).toBe(false)
    expect(demo.fast.shade - demo.best.shade).toBeGreaterThan(15)
    let checked = 0
    for (const table of tables) expect(table.length).toBe(network.segments.length * slots)
    for (const [key, paths] of Object.entries(network.pairs)) {
      const [a, b] = key.split('-').map(Number)
      expect(paths.length).toBeGreaterThan(0)
      expect(new Set(paths.map((p) => p.join(','))).size).toBe(paths.length)
      for (const ids of paths) {
        const walk = score(ids, network.segments, tables[0], start)
        expect(new Set(walk.line.map((p) => p.join(','))).size).toBe(walk.line.length)
        ids.forEach((id, i) => {
          const edge = network.segments[Math.abs(id) - 1]
          expect(walk.line[i]).toEqual(id > 0 ? edge.a : edge.b)
        })
      }
      for (const [from, to] of [
        [a, b],
        [b, a],
      ])
        for (let t = start; t <= end; t += step)
          for (let budget = 0; budget <= 2; budget++) {
            const { best, fast } = compare(network, tables, from, to, t, budget)!
            if (
              !(
                best.metres <= fast.metres + budget * 60 * speed + 1e-6 &&
                best.sun >= 0 &&
                best.shade >= 0 &&
                best.sun <= best.seconds + 1e-6 &&
                (best === fast || fast.shade - best.shade >= 15)
              )
            )
              throw Error([key, t, budget].join(' '))
            checked++
          }
    }
    expect(checked).toBe(6 * 5 * 79 * 3)
  })
})
