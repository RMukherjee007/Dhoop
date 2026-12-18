import { campuses, type Site } from '../src/core/campuses.ts'
import { alternatives, buildGraph } from '../src/core/graph.ts'
import { exposureTable, slots } from '../src/core/exposure.ts'
import { type Network, speed, compare, score } from '../src/core/routes.ts'
import { start, end, step, clock, meridiem } from '../src/core/sun.ts'
import { createHash } from 'node:crypto'

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { local, buildingHeight, type Campus, type Point } from '../src/core/geo.ts'

type Feature = { id: number; tags?: Record<string, string> }
type Way = Feature & { type: 'way'; nodes: number[] }
type Element =
  | Way
  | (Feature & { type: 'node'; lat: number; lon: number })
  | (Feature & { type: 'relation'; members: { ref: number; role: string }[] })

function prepare(site: Site) {
  const input = 'data/' + site.id + '.osm.json'
  const target = 'src/generated/' + site.id + '.json'
  const hash = createHash('sha256').update(JSON.stringify(site))
  for (const file of [
    input,
    'scripts/prepare-map.ts',
    'package-lock.json',
    ...['graph', 'geo', 'sun', 'shadow', 'routes', 'exposure'].map((s) => 'src/core/' + s + '.ts'),
  ])
    hash.update(readFileSync(file))
  if (site.id === 'iit-delhi') hash.update(readFileSync('data/landscape.json'))
  const key = hash.digest('hex')
  if (
    !process.argv.includes('--check') &&
    existsSync(target) &&
    JSON.parse(readFileSync(target, 'utf8')).key === key
  ) {
    console.log('Reusing ' + site.name + ' map and sunlight tables')
    return
  }
  console.log(site.name)
  const elements: Element[] = JSON.parse(readFileSync(input, 'utf8')).elements
  const nodes = new Map<number, Point>()
  const ways = new Map<number, Way>()
  for (const item of elements) {
    if (item.type === 'node') nodes.set(item.id, local(item.lat, item.lon, site.center))
    if (item.type === 'way') ways.set(item.id, item)
  }

  const campus: Campus = { buildings: [], roads: [] }
  function points(w: Way) {
    return w.nodes.map((id) => {
      const pt = nodes.get(id)
      if (!pt) throw Error('Missing node: ' + id)
      return pt
    })
  }
  function footprint(feature: Feature, outlines: Way[]) {
    const tags = feature.tags!
    // In the cached extract each relation member is a complete ring.
    const rings = outlines.map((w) => {
      if (w.nodes.length < 4 || w.nodes[0] !== w.nodes.at(-1)) throw Error('Open ring: ' + w.id)
      return points(w).slice(0, -1)
    })
    campus.buildings.push({ id: feature.id, name: tags.name, rings, ...buildingHeight(tags) })
  }
  const members = new Set<number>()
  for (const item of elements) {
    if (item.type !== 'relation' || !item.tags?.building) continue
    footprint(
      item,
      item.members.map(({ ref }) => {
        members.add(ref)
        return ways.get(ref)!
      }),
    )
  }
  for (const w of ways.values()) {
    const t = w.tags
    if (t?.building && t.building !== 'no' && !members.has(w.id)) footprint(w, [w])
    if (t?.highway && t.indoor !== 'yes' && t.highway !== 'corridor' && t.area !== 'yes') {
      campus.roads.push({ kind: t.highway, points: points(w) })
    }
  }
  const landscape: { kind: string; points: Point[] }[] =
    site.id === 'iit-delhi' ? JSON.parse(readFileSync('data/landscape.json', 'utf8')) : []
  for (const item of elements) {
    const t = item.tags
    if (!t || site.id === 'iit-delhi') continue
    const kind = t.natural ?? t.leisure ?? t.landuse
    if (item.type === 'node' && kind === 'tree')
      landscape.push({ kind, points: [nodes.get(item.id)!] })
    if (
      item.type === 'way' &&
      kind &&
      [
        'park',
        'garden',
        'pitch',
        'playground',
        'swimming_pool',
        'track',
        'grass',
        'forest',
        'meadow',
        'water',
        'wood',
        'tree_row',
      ].includes(kind)
    )
      landscape.push({ kind, points: points(item) })
  }

  console.log(
    'Campus incl. buffer:',
    campus.buildings.length,
    'buildings,',
    campus.roads.length,
    'road and path geometries',
  )

  const destinations = site.stops
  const within = ([x, y]: Point) => Math.abs(x) <= 525 && Math.abs(y) <= 440
  const central = campus.buildings.filter((b) => b.rings.some((r) => r.some(within)))
  const heights = {
    total: central.length,
    known: central.filter((b) => b.source !== 'assumed').length,
  }
  function generate() {
    const study = new Map<number, Point>(),
      tags = new Map<number, Record<string, string>>()
    for (const n of elements) {
      if (n.type !== 'node') continue
      // Preserve the original Delhi study box for previously shared routes.
      if (
        site.id === 'iit-delhi'
          ? n.lat < 28.5415 || n.lat > 28.5495 || n.lon < 77.1876 || n.lon > 77.1984
          : !within(nodes.get(n.id)!)
      )
        continue
      study.set(n.id, nodes.get(n.id)!)
      if (n.tags) tags.set(n.id, n.tags)
    }
    const graph = buildGraph(study, ways.values(), tags)
    const used = new Map<number, number>()
    const net: Network = {
      names: destinations.map(([name]) => name),
      pairs: {},
      segments: [],
      tables: [],
    }
    for (let i = 0; i < destinations.length; i++)
      for (let j = i + 1; j < destinations.length; j++) {
        const paths = alternatives(graph, destinations[i][1], destinations[j][1], 120 * speed)
        if (!paths.length) throw Error(site.name + ' disconnected stops ' + i + ' and ' + j)
        net.pairs[i + '-' + j] = paths.map((path) =>
          path.edges.map((id, k) => {
            const edge = graph.edges[id]
            if (!used.has(id)) {
              used.set(id, used.size + 1)
              net.segments.push({ ...edge, a: study.get(edge.a)!, b: study.get(edge.b)! })
            }
            return used.get(id)! * (edge.a === path.nodes[k] ? 1 : -1)
          }),
        )
      }
    const edges = [...used.keys()].map((i) => graph.edges[i])
    const tables = [9, 6, 12].map((height) =>
      exposureTable(
        edges,
        study,
        campus.buildings.map((b) =>
          b.source === 'assumed' && b.height === 9 ? { ...b, height } : b,
        ),
        1,
        site.center,
      ),
    )
    net.tables = tables.map((t) => Buffer.from(t).toString('base64'))
    console.log(
      'Graph:',
      graph.adjacency.size,
      'nodes',
      graph.edges.length,
      'edges;',
      edges.length,
      'route edges ×',
      slots,
      'slots × 3 height scenarios',
    )
    if (process.argv.includes('--check')) {
      console.log(
        'Start / destination · departure minute / IST · shade saved (s) · fastest and chosen (m / walk s / sun s at 1 m / sun s at 3 m)',
      )
      const coarse = exposureTable(edges, study, campus.buildings, 3, site.center)
      for (let a = 0; a < destinations.length; a++)
        for (let b = a + 1; b < destinations.length; b++) {
          let max = 0,
            result = ''
          for (let time = start; time <= end; time += step) {
            const c = compare(net, tables, a, b, time, 2)
            if (!c || c.sensitive) continue
            const gain = c.fast.shade - c.best.shade
            if (gain <= max) continue
            max = gain
            const stats = [c.fast, c.best].map((w) =>
              [w.metres, w.seconds, w.sun, score(w.ids, net.segments, coarse, time).sun]
                .map(Math.round)
                .join('/'),
            )
            result = [
              destinations[a][0],
              '→',
              destinations[b][0],
              time,
              clock(time),
              Math.round(gain),
              ...stats,
            ].join(' ')
          }
          console.log(
            result || [destinations[a][0], destinations[b][0], 'no stable gain'].join(' '),
          )
        }
    }
    const [a, b, time] = site.example
    const demo = compare(net, tables, a, b, time, 2)
    if (demo)
      console.log(
        'Dhoop • ' +
          net.names[a] +
          ' to ' +
          net.names[b] +
          ', ' +
          clock(time) +
          ' ' +
          meridiem(time) +
          ' IST • modelled seconds in shade:',
        Math.round(demo.fast.shade),
        'fastest,',
        Math.round(demo.best.shade),
        'recommended',
      )
    return net
  }
  const network = generate()
  const stops = site.stops.map(([, id]) => nodes.get(id)!)
  writeFileSync(target, JSON.stringify({ key, campus, network, landscape, heights, stops }))
}
mkdirSync('src/generated', { recursive: true })
for (const site of campuses) prepare(site)
