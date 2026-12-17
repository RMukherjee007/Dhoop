import type { Point } from './geo.ts'

type Tags = Record<string, string>
type Way = { nodes: number[]; tags?: Tags }
export type Edge = { a: number; b: number; metres: number; covered: boolean }
export type Graph = { edges: Edge[]; adjacency: Map<number, number[]> }
export type Path = { nodes: number[]; edges: number[]; metres: number }

const allowed = new Set(['footway', 'pedestrian', 'path', 'steps', 'residential', 'service'])
function accessible(tags: Tags) {
  const foot = tags.foot ?? tags.access
  return (
    (!foot || ['yes', 'permissive', 'designated'].includes(foot)) &&
    !tags['foot:conditional'] &&
    (!tags.barrier || tags.foot === 'yes' || tags.foot === 'designated')
  )
}

// Nodes come prefiltered to the study area. Only shared OSM IDs join two ways.
export function buildGraph(
  points: Map<number, Point>,
  ways: Iterable<Way>,
  tags: Map<number, Tags>,
): Graph {
  const adjacency = new Map<number, number[]>()
  const edges: Edge[] = []
  const seen = new Set<string>()
  for (const w of ways) {
    const t = w.tags
    if (!t || !allowed.has(t.highway) || !accessible(t) || t.area === 'yes' || t.indoor === 'yes')
      continue
    const covered = t.covered === 'yes' || !!(t.tunnel && t.tunnel !== 'no')
    for (let i = 1; i < w.nodes.length; i++) {
      const a = w.nodes[i - 1],
        b = w.nodes[i]
      const u = points.get(a),
        v = points.get(b)
      const key = a < b ? a + ':' + b : b + ':' + a
      if (
        !u ||
        !v ||
        seen.has(key) ||
        !accessible(tags.get(a) ?? {}) ||
        !accessible(tags.get(b) ?? {})
      )
        continue
      const metres = Math.hypot(u[0] - v[0], u[1] - v[1])
      if (!metres) continue
      seen.add(key)
      for (const n of [a, b]) {
        if (!adjacency.has(n)) adjacency.set(n, [])
        adjacency.get(n)!.push(edges.length)
      }
      edges.push({ a, b, metres, covered })
    }
  }
  return { edges, adjacency }
}

// Dijkstra on the small campus graph. Prune spurs outside the detour budget.
function shortest(
  g: Graph,
  from: number,
  to: number,
  blocked: Set<number>,
  banned: Set<number>,
  cap: number,
): Path | null {
  const distances = new Map([[from, 0]])
  const queue = new Set([from])
  const via = new Map<number, number>()
  while (queue.size) {
    let u = from,
      dist = Infinity
    for (const n of queue) {
      const d = distances.get(n)!
      if (d < dist) {
        u = n
        dist = d
      }
    }
    queue.delete(u)
    if (u === to) {
      const nodes = [u],
        edges: number[] = []
      while (u !== from) {
        const id = via.get(u)!
        const e = g.edges[id]
        u = e.a === u ? e.b : e.a
        edges.push(id)
        nodes.push(u)
      }
      return { nodes: nodes.reverse(), edges: edges.reverse(), metres: dist }
    }
    for (const id of g.adjacency.get(u) ?? []) {
      if (banned.has(id)) continue
      const e = g.edges[id],
        v = e.a === u ? e.b : e.a
      const d = dist + e.metres
      if (blocked.has(v) || d > cap || d >= (distances.get(v) ?? Infinity)) continue
      distances.set(v, d)
      via.set(v, id)
      queue.add(v)
    }
  }
  return null
}

// Yen's k shortest simple paths. Keep unselected spurs for the next iteration.
export function alternatives(
  g: Graph,
  from: number,
  to: number,
  extraMetres: number,
  limit = 12,
): Path[] {
  if (from === to) return []
  const first = shortest(g, from, to, new Set(), new Set(), Infinity)
  if (!first) return []
  const found = [first]
  const pool = new Map<string, Path>()
  while (found.length < limit) {
    const prev = found.at(-1)!
    let prefix = 0
    const blocked = new Set<number>()
    for (let i = 0; i < prev.edges.length; i++) {
      const root = prev.nodes.slice(0, i + 1)
      const banned = new Set(
        found.filter((p) => root.every((v, k) => v === p.nodes[k])).map((p) => p.edges[i]),
      )
      const spur = shortest(
        g,
        prev.nodes[i],
        to,
        blocked,
        banned,
        first.metres + extraMetres - prefix + 1e-8,
      )
      if (spur) {
        const edges = prev.edges.slice(0, i).concat(spur.edges)
        pool.set(edges.join(','), {
          edges,
          nodes: root.slice(0, i).concat(spur.nodes),
          metres: prefix + spur.metres,
        })
      }
      blocked.add(prev.nodes[i])
      prefix += g.edges[prev.edges[i]].metres
    }
    if (!pool.size) break
    const best = [...pool.values()].sort((a, b) => a.metres - b.metres)[0]
    found.push(best)
    pool.delete(best.edges.join(','))
  }
  return found
}
