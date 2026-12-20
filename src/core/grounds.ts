import type { Site } from './campuses.ts'

// Approximate centres from OSM ways. Confirm access and pitch availability locally.
export type Ground = [name: string, lat: number, lon: number, way: number]
export const grounds: Record<Site['id'], Ground[]> = {
  'iit-delhi': [
    ['Cricket ground', 28.54423, 77.18894, 358705664],
    ['Athletics infield', 28.54363, 77.1903, 358765528],
  ],
  'iit-bombay': [
    ['Cricket ground', 19.13454, 72.91227, 723515098],
    ['KV Ground', 19.12917, 72.91779, 556314751],
  ],
  'iit-kanpur': [
    ['PE Ground', 26.5092, 80.23355, 152930182],
    ['Auditorium Grounds', 26.51253, 80.23582, 343518264],
  ],
  'iit-kharagpur': [
    ['TATA Sports Complex', 22.31604, 87.3086, 133649385],
    ['MG Ground', 22.31336, 87.31774, 1492008828],
  ],
}
