import { describe, expect, it } from 'vitest'
import { buildingHeight, center, local, type Building, type Ring } from '../src/core/geo'
import { clock, end, instant, meridiem, shadowVector, start, step, sunAt } from '../src/core/sun'
import { covers, lightAt, project } from '../src/core/shadow'

const box: Ring = [
  [0, 0],
  [20, 0],
  [20, 20],
  [0, 20],
]
const block: Building = { id: 1, rings: [box], height: 12, source: 'mapped' }
const south = { altitude: 45, azimuth: 180 }

describe('IIT Delhi on 19 Dec 2026', () => {
  it('projects into east and north metres', () => {
    expect(local(center.lat, center.lon)).toEqual([0, 0])
    expect(local(center.lat + 0.001, center.lon + 0.001)).toEqual([97.68, 111.19])
  })
  it('always uses IST regardless of browser time zone', () => {
    expect(instant(630).toISOString()).toBe('2026-12-19T05:00:00.000Z')
    expect(clock(720) + meridiem(720)).toBe('12:00PM')
    expect(clock(end)).toBe('3:30')
    expect(sunAt(630).altitude).toBeCloseTo(31.91, 1)
    expect(sunAt(630).azimuth).toBeCloseTo(150.57, 1)
    expect(sunAt(end).azimuth).toBeGreaterThan(180)
  })
  it('keeps shadows from the tallest mapped buildings inside the 200 m buffer', () => {
    for (let t = start; t <= end + 30; t += step) {
      const offset = shadowVector(21, sunAt(t))
      expect(offset).not.toBeNull()
      expect(Math.hypot(...offset!)).toBeLessThan(200)
    }
  })
  it('prefers measured height and handles floors, feet and fallbacks', () => {
    expect(buildingHeight({ height: '10 m', 'building:levels': '4' })).toEqual({
      height: 10,
      source: 'mapped',
    })
    expect(buildingHeight({ height: '10 ft' }).height).toBeCloseTo(3.048)
    expect(buildingHeight({ height: 'unknown', 'building:levels': '2' })).toEqual({
      height: 6,
      source: 'levels',
    })
    expect(buildingHeight({ building: 'shed' }).height).toBe(3)
    expect(buildingHeight({})).toEqual({ height: 9, source: 'assumed' })
  })
})

describe('shadow geometry', () => {
  it('casts north at solar south and west at solar east', () => {
    const [east, north] = shadowVector(12, { ...south, altitude: 30 })!
    expect(east).toBeCloseTo(0)
    expect(north).toBeCloseTo(20.785)
    expect(shadowVector(12, { ...south, azimuth: 90 })![0]).toBeCloseTo(-12)
  })
  it('treats the horizon as unlit', () => {
    expect(lightAt([25, 35], [project(block, { ...south, altitude: 0 })])).toBe('Night')
  })
  it('distinguishes building, shadow and open ground, including overlapping shadows', () => {
    const s = project(block, south)!
    expect(lightAt([6, 2], [s])).toBe('Building')
    expect(lightAt([6, 31], [s, s])).toBe('In shade')
    expect(lightAt([6, 33], [s])).toBe('In sunlight')
  })
  it('covers the gap between footprint and projected roof even when the roof is far away', () => {
    const s = project({ ...block, height: 60 }, south)!
    expect(covers([8, 40], s)).toBe(true)
    expect(covers([8, 79], s)).toBe(true)
    expect(covers([8, 81], s)).toBe(false)
  })
  it('keeps the centre of a courtyard sunny and shades the inner wall', () => {
    const s = project(
      {
        ...block,
        height: 3,
        rings: [
          box,
          [
            [4, 4],
            [4, 16],
            [16, 16],
            [16, 4],
          ],
        ],
      },
      south,
    )!
    expect(lightAt([10, 5], [s])).toBe('In shade')
    expect(lightAt([10, 10], [s])).toBe('In sunlight')
  })
  it('preserves the open side of a concave block', () => {
    const s = project(
      {
        ...block,
        height: 2,
        rings: [
          [
            [0, 0],
            [20, 0],
            [20, 3],
            [3, 3],
            [3, 20],
            [0, 20],
          ],
        ],
      },
      south,
    )!
    expect(covers([7, 9], s)).toBe(false)
    expect(covers([7, 4], s)).toBe(true)
  })
})
