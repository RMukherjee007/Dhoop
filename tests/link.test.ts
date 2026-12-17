import { expect, it } from 'vitest'
import { defaultPlan, planUrl, readPlan } from '../src/core/link'
it('shares stops, departure and budget without forwarding unrelated URL parameters', () => {
  const plan = { from: 5, to: 1, time: 540, budget: 0 }
  const link = new URL(planUrl('https://example.org/?unused=1#other', plan))
  expect(link.searchParams.has('unused')).toBe(false)
  expect(link.hash).toBe('')
  expect(readPlan(link.search, 6)).toEqual(plan)
})
it('safely falls back for invalid or identical stops and invalid time slots', () => {
  expect(readPlan('?from=2&to=2&time=541&budget=-1', 6)).toEqual(defaultPlan)
  expect(readPlan('?from=6&to=-1&time=931&budget=9', 6)).toEqual(defaultPlan)
})
