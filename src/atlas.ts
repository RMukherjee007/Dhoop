import { createContext, useContext } from 'react'
import type { Campus, Point } from './core/geo'
import type { Network } from './core/routes'
import type { Site } from './core/campuses'

type CampusData = {
  campus: Campus
  landscape: { kind: string; points: Point[] }[]
  heights: { known: number; total: number }
  stops: Point[]
  network: Network
}
export type Atlas = CampusData & { site: Site; tables: Uint8Array[] }

// Explicit imports keep each map lazy and make a missing file fail the build.
const maps = {
  'iit-delhi': () => import('./generated/iit-delhi.json'),
  'iit-bombay': () => import('./generated/iit-bombay.json'),
  'iit-kanpur': () => import('./generated/iit-kanpur.json'),
  'iit-kharagpur': () => import('./generated/iit-kharagpur.json'),
} satisfies Record<Site['id'], () => Promise<{ default: unknown }>>

export async function loadCampus(site: Site): Promise<Atlas> {
  const data = (await maps[site.id]()).default as unknown as CampusData
  return {
    ...data,
    site,
    tables: data.network.tables.map((s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))),
  }
}

export const AtlasContext = createContext<Atlas | null>(null)
export function useAtlas() {
  const atlas = useContext(AtlasContext)
  if (!atlas) throw Error('Missing campus data')
  return atlas
}
