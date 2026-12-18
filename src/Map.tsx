import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  BookOpen,
  Building2,
  GraduationCap,
  Landmark,
  Plus,
  Minus,
  LocateFixed,
  Sun,
  CloudSun,
  X,
  Dumbbell,
} from './icons'
import { useAtlas } from './atlas'
import { type Campus, type Point, type Ring } from './core/geo'
import { type sunAt } from './core/sun'
import { WalkOverlay } from './Planner'
import type { Comparison } from './core/routes'
import { lightAt, project } from './core/shadow'

const path = (points: Ring) => 'M' + points.join('L')
const polygon = (points: Ring) => path(points) + 'Z'

const roadPaths = (campus: Campus) =>
  [
    {
      width: 11,
      types: ['primary', 'secondary', 'tertiary', 'trunk', 'trunk_link', 'tertiary_link'],
    },
    { width: 6, types: ['service', 'residential'] },
    { width: 2.3, types: ['footway', 'pedestrian', 'path', 'steps'] },
  ].map((r) => ({
    ...r,
    d: campus.roads
      .filter((w) => r.types.includes(w.kind))
      .map((w) => path(w.points))
      .join(''),
  }))
const axis = (p: Point) => p.map((v) => +v.toFixed(2)).join(',')
const sweep = (ring: Ring) => 'M' + ring.map(axis).join('L') + 'Z'

export const Ground = memo(function Ground() {
  const { landscape, campus } = useAtlas()
  const roads = roadPaths(campus)
  return (
    <>
      {landscape.map(({ kind, points }, i) => {
        if (kind === 'tree' || kind === 'tree_row')
          return (
            <g key={i}>
              {points.map(([x, y], k) => (
                <circle
                  key={k}
                  cx={x}
                  cy={y}
                  r="3.6"
                  fill="#aec698"
                  stroke="#95b37e"
                  strokeWidth=".6"
                />
              ))}
            </g>
          )
        return (
          <path
            key={i}
            d={path(points as Ring) + 'Z'}
            fill={
              ['swimming_pool', 'water'].includes(kind)
                ? '#b4dede'
                : kind === 'pitch'
                  ? '#c6dcb4'
                  : '#d3e3bf'
            }
            stroke={kind === 'pitch' ? '#f3f8e9' : '#c3d7b0'}
            strokeWidth={kind === 'pitch' ? 1.5 : 0.8}
          />
        )
      })}
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        {['#dbd4bd', '#fffef6'].map((color, i) => (
          <g key={color} stroke={color}>
            {roads.map(({ width, d }) => (
              <path key={width} d={d} strokeWidth={width + (i ? 0 : 1.4)} />
            ))}
          </g>
        ))}
      </g>
    </>
  )
})
export const Buildings = memo(function Buildings({ texture = true }: { texture?: boolean }) {
  const { campus } = useAtlas()
  const roofs = campus.buildings.map((b) => b.rings.map(polygon).join(''))
  return (
    <g strokeLinejoin="round" fillRule="evenodd">
      <g fill="#c7bda7" stroke="#b7ad96" strokeWidth=".9" transform="translate(0 -1.8)">
        {roofs.map((d, i) => (
          <path key={i} d={d} />
        ))}
      </g>
      <g fill="#fffdf5" stroke="#c7bca5" strokeWidth=".68">
        {roofs.map((d, i) => (
          <path key={i} d={d} />
        ))}
      </g>
      {texture && (
        <g fill="url(#roof-lines)">
          {roofs.map((d, i) => (
            <path key={i} d={d} />
          ))}
        </g>
      )}
    </g>
  )
})

const delhiPlaces = [
  ['Main Building', -65, 8, Landmark],
  ['Central Library', -162, -94, BookOpen],
  ['Block 5', -188, 130, GraduationCap],
  ['Mittal Sports Complex', -349, -201, Dumbbell],
  ['Academic Complex East', 166, -164, GraduationCap],
  ['Block 1', 79, 38, GraduationCap],
  ['Central Workshop', -57, -225, Building2],
  ['Udaigiri', -350, 248, Building2],
  ['Lecture Hall Complex', -63, -300, GraduationCap],
  ['Himadri', 410, -28, Building2],
  ['Academic Complex West', -159, -295, GraduationCap],
  ['Block 6', -236, 164, GraduationCap],
  ['SIT', -271, -9, Building2],
] as const

export type Layers = { shadows: boolean; labels: boolean; buildings: boolean }

export function CampusMap({
  sun,
  layers,
  result,
  collapsed,
  endpoints,
}: {
  collapsed: boolean
  endpoints: string[]
  sun: ReturnType<typeof sunAt>
  layers: Layers
  result: Comparison | null
}) {
  const { campus, site, stops } = useAtlas()
  const places =
    site.id === 'iit-delhi'
      ? delhiPlaces
      : site.stops.map(
          ([name], i) =>
            [
              name,
              ...stops[i],
              name.includes('Library')
                ? BookOpen
                : name.includes('Hall')
                  ? GraduationCap
                  : Building2,
            ] as const,
        )
  const initial = { x: site.focus[0], y: site.focus[1], z: 1 }
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [customView, setView] = useState<typeof initial | null>(null)
  const [pin, setPin] = useState<Point | null>(null)
  const drag = useRef<{ x: number; y: number; view: typeof initial; moved: boolean } | null>(null)
  useLayoutEffect(() => {
    const el = box.current!
    const observer = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const { w, h } = size
  const mobile = w <= 720
  const bounds = result ? [...result.fast.line, ...result.best.line] : []
  const xs = bounds.map((p) => p[0]),
    ys = bounds.map((p) => p[1])
  const left = Math.min(...xs),
    right = Math.max(...xs),
    top = Math.max(...ys),
    bottom = Math.min(...ys)
  const home = result ? { x: (left + right) / 2, y: (top + bottom) / 2, z: 1 } : initial
  const view = customView ?? home
  const sheetHeight = collapsed ? 158 : Math.min(388, h * 0.57)
  const availableWidth = mobile ? w - 104 : w - 524
  const availableHeight = mobile ? h - sheetHeight - 127 : h - 293
  const fit = Math.max(
    0.32,
    Math.min(
      mobile ? 1.65 : 2.85,
      availableWidth / (right - left || 1),
      availableHeight / (top - bottom || 1),
    ),
  )
  const scale =
    (result
      ? fit
      : Math.max(
          w / 1380,
          h / 1230,
          mobile ? 1.1 : Math.min(2.05, Math.max(1.24, (w - 370) / 570)),
        )) * view.z
  const cx = result ? (mobile ? w / 2 - 16 : w / 2 + 155) : mobile ? w / 2 : w / 2 + 164,
    cy = result ? (mobile ? (h - sheetHeight) / 2 + 14 : h / 2 - 42) : mobile ? h / 2 - 94 : h / 2
  const screen = (x: number, y: number) => ({
    left: cx + (x - view.x) * scale,
    top: cy - (y - view.y) * scale,
  })
  const shadows = useMemo(() => campus.buildings.map((b) => project(b, sun)), [campus, sun])
  const shadowPaths = useMemo(() => {
    // Combine walls into a single consistently wound path. Separate roof paths
    // preserve courtyards even when neighbouring buildings overlap.
    const walls: string[] = [],
      roofs: string[] = []
    for (const s of shadows) {
      if (!s) continue
      walls.push(...s.walls.map(sweep))
      roofs.push(s.roof.map(sweep).join(''))
    }
    return { walls: walls.join(''), roofs }
  }, [shadows])

  function changeZoom(factor: number) {
    setView({ ...view, z: Math.max(0.8, Math.min(3, view.z * factor)) })
  }
  function reset() {
    setView(null)
    setPin(null)
  }
  const state = pin && lightAt(pin, shadows)
  const pinPos = pin && screen(...pin)
  const covered = (x: number, y: number, half: number) =>
    x - half < 4 ||
    x + half > w - 4 ||
    y < 24 ||
    y > h - (mobile ? 242 : 49) ||
    (!mobile && x - half < 360 && (y < 454 || y > h - 105)) ||
    (x + half > w - 90 && y > h - (mobile ? 400 : 285)) ||
    (!mobile && Math.abs(x - w / 2) < 135 + half && y > h - 96)
  const scaleMetres = scale > 6 ? 10 : scale > 3 ? 20 : 50
  const pins = result ? [result.best.line[0], result.best.line.at(-1)!] : []
  const markerPositions = pins.map((p) => screen(...p))
  const labels: { x: number; y: number; width: number }[] = []
  return (
    <div className="map" ref={box}>
      <svg
        className="surface"
        aria-label={
          'Interactive ' + site.name + ' campus map. Select a point to estimate sunlight.'
        }
        role="application"
        tabIndex={0}
        onKeyDown={(e) => {
          const moves: Record<string, Point> = {
            ArrowLeft: [-1, 0],
            ArrowRight: [1, 0],
            ArrowUp: [0, 1],
            ArrowDown: [0, -1],
          }
          if (e.key === 'Enter') setPin([view.x, view.y])
          if (e.key === 'Escape') setPin(null)
          if (moves[e.key]) {
            e.preventDefault()
            const [x, y] = moves[e.key]
            setView({
              ...view,
              x: Math.max(-510, Math.min(510, view.x + (x * 30) / scale)),
              y: Math.max(-420, Math.min(420, view.y + (y * 30) / scale)),
            })
          }
        }}
        onWheel={(e) => changeZoom(Math.exp(-e.deltaY * 0.0016))}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = { x: e.clientX, y: e.clientY, view, moved: false }
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d) return
          const dx = e.clientX - d.x,
            dy = e.clientY - d.y
          if (!d.moved && Math.hypot(dx, dy) < 5) return
          d.moved = true
          setView({
            ...d.view,
            x: Math.max(-510, Math.min(510, d.view.x - dx / scale)),
            y: Math.max(-420, Math.min(420, d.view.y + dy / scale)),
          })
        }}
        onPointerCancel={() => (drag.current = null)}
        onPointerUp={(e) => {
          const d = drag.current
          drag.current = null
          if (!d || d.moved) return
          const rect = e.currentTarget.getBoundingClientRect()
          setPin([
            view.x + (e.clientX - rect.left - cx) / scale,
            view.y - (e.clientY - rect.top - cy) / scale,
          ])
        }}
      >
        <g
          transform={`translate(${cx} ${cy}) scale(${scale} ${-scale}) translate(${-view.x} ${-view.y})`}
        >
          <defs>
            <pattern
              id="roof-lines"
              width="2"
              height="2"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(-23)"
            >
              <path d="M0 0V2" stroke="#917044" strokeOpacity=".12" strokeWidth=".32" />
            </pattern>
          </defs>
          <Ground />
          {layers.shadows && (
            <g fill="#50638e" opacity=".45">
              <path d={shadowPaths.walls} />
              {shadowPaths.roofs.map((d, i) => (
                <path key={i} d={d} fillRule="evenodd" />
              ))}
            </g>
          )}
          {layers.buildings && <Buildings />}
          {result && <WalkOverlay result={result} shadows={shadows} />}
        </g>
      </svg>
      {markerPositions.map((pos, i) => {
        const lower = pos.top > markerPositions[1 - i].top
        const labelWidth = endpoints[i].length * 7 + 18
        const minX = mobile ? 8 : 421
        const shift = Math.max(
          minX + labelWidth / 2 - pos.left,
          Math.min(0, w - labelWidth / 2 - pos.left - 15),
        )
        const below = lower && pos.top < h - (mobile ? sheetHeight + 80 : 206)
        return (
          <span className="route-marker" key={i} style={pos}>
            {i ? 'B' : 'A'}
            {layers.labels && pos.left > minX - 4 && w > minX + labelWidth + 24 && (
              <span className={'stop-name' + (below ? ' below' : '')} style={{ marginLeft: shift }}>
                {endpoints[i]}
              </span>
            )}
          </span>
        )
      })}
      {layers.labels &&
        places.map(([name, x, y, Icon]) => {
          const pos = screen(x, y),
            width = name.length * 7 + 22
          if (
            covered(pos.left, pos.top, width / 2) ||
            (result &&
              ((mobile && pos.top > h - sheetHeight - 47) ||
                (!mobile && pos.left - width / 2 < 427) ||
                markerPositions.some(
                  (p) =>
                    Math.abs(p.left - pos.left) < width / 2 + 88 && Math.abs(p.top - pos.top) < 66,
                ) ||
                bounds.some(
                  (p) =>
                    Math.abs(screen(...p).left - pos.left) < width / 2 + 8 &&
                    Math.abs(screen(...p).top - pos.top) < 28,
                ))) ||
            labels.some(
              (l) =>
                Math.abs(l.x - pos.left) < (l.width + width) / 2 && Math.abs(l.y - pos.top) < 45,
            )
          )
            return null
          labels.push({ x: pos.left, y: pos.top, width })
          return (
            <div className="place" key={name} style={pos}>
              <span>
                <Icon size={14} strokeWidth={2.2} />
              </span>
              {name}
            </div>
          )
        })}
      {pin && pinPos && (
        <div className="pin" style={pinPos}>
          <div
            className="pin-card"
            role="status"
            style={{
              bottom: pinPos.top < 77 ? 'auto' : 21,
              top: pinPos.top < 77 ? 21 : 'auto',
              marginLeft: Math.max(
                (!mobile && pinPos.top < 463 ? 451 : 95) - pinPos.left,
                Math.min(0, w - 95 - pinPos.left),
              ),
            }}
          >
            {Math.abs(pin[0]) > 525 || Math.abs(pin[1]) > 440 ? (
              'Outside study area'
            ) : (
              <>
                {state === 'Building' ? (
                  <Building2 />
                ) : state === 'In sunlight' ? (
                  <Sun color="#dd8a00" />
                ) : (
                  <CloudSun />
                )}
                {state}
              </>
            )}
            <button aria-label="Close estimate" onClick={() => setPin(null)}>
              <X size={15} />
            </button>
          </div>
        </div>
      )}
      <div className="controls">
        <button
          className="compass"
          title="North up · reset map"
          aria-label="Reset map"
          onClick={reset}
        >
          N
          <svg viewBox="0 0 24 26" width="20">
            <path d="M12 1 3 24l9-5Z" fill="#d16b43" />
            <path d="M12 1 21 24l-9-5Z" fill="#424239" />
          </svg>
        </button>
        <div className="zoom">
          <button aria-label="Zoom in" disabled={view.z >= 3} onClick={() => changeZoom(1.25)}>
            <Plus />
          </button>
          <button aria-label="Zoom out" disabled={view.z <= 0.8} onClick={() => changeZoom(0.8)}>
            <Minus />
          </button>
        </div>
        <button title="Recenter campus" aria-label="Recenter campus" onClick={reset}>
          <LocateFixed />
        </button>
      </div>
      <div className="credit">
        <span style={{ width: scaleMetres * scale }}>{scaleMetres} m</span>
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
          © OpenStreetMap contributors
        </a>
      </div>
    </div>
  )
}
