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

const maps = import.meta.glob<CampusData>('./generated/iit-*.json', { import: 'default' })
export async function loadCampus(site: Site): Promise<Atlas> {
  const data = await maps['./generated/' + site.id + '.json']()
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
