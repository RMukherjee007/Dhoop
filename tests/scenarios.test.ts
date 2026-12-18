import { expect, it } from 'vitest'
import { campuses } from '../src/core/campuses'
import { scenario } from '../src/core/scenarios'

it.each(campuses)('distinguishes local, stale and conflicting evidence at $name', (site) => {
  const local = scenario(site, 'nearby')
  expect(local.comparable).toBe(true)
  expect(local.choice.index).toBe(1)
  const stale = scenario(site, 'stale')
  expect(stale.comparable).toBe(false)
  expect(stale.blends[1].used).toHaveLength(0)
  const conflict = scenario(site, 'conflict')
  expect(conflict.blends[0].conflict).toBe(true)
  expect(conflict.comparable).toBe(false)
})
