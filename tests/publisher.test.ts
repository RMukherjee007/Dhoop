import { expect, it, vi } from 'vitest'
import { publicSnapshot, syncSnapshot } from '../infra/aws/publisher'

const station = {
  id: 'aq-1', name: 'Test', provider: 'Test', source: 'OpenAQ' as const,
  lat: 28.5, lon: 77.2, pm: 42, at: Date.now(),
}
const file = (rows: unknown) => Response.json({
  sha: 'abc', encoding: 'base64', content: Buffer.from(JSON.stringify(rows) + '\n').toString('base64'),
})

it('avoids writes when the snapshot is unchanged', async () => {
  const request = vi.fn(async () => file([station]))
  expect(await syncSnapshot('test-token', async (rows) => rows, request)).toEqual({ changed: false, count: 1 })
  expect(request).toHaveBeenCalledTimes(1)
})

it('uses the current blob SHA and branch when publishing', async () => {
  const request = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(file([station]))
    .mockResolvedValueOnce(Response.json({}))
  await syncSnapshot('test-token', async () => [{ ...station, pm: 21 }], request)
  const [, options] = request.mock.calls[1]
  const body = JSON.parse(String(options?.body))
  expect(body).toMatchObject({ sha: 'abc', branch: 'station-data' })
  expect(JSON.parse(Buffer.from(body.content, 'base64').toString())).toMatchObject([{ pm: 21 }])
})

it('fails safely on a concurrent update', async () => {
  const request = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(file([station]))
    .mockResolvedValueOnce(new Response(null, { status: 409 }))
  await expect(syncSnapshot('test-token', async () => [{ ...station, pm: 21 }], request)).rejects.toThrow('HTTP 409')
})

it('rejects empty, stale, duplicate and malformed public snapshots', () => {
  const now = Date.now()
  for (const rows of [[], [station, station], [{ ...station, at: now - 86400001 }], [{ ...station, lat: 100 }]])
    expect(() => publicSnapshot(rows, now)).toThrow()
})

it('only publishes allowlisted fields and valid history', () => {
  const input = { ...station, secret: 'never publish', history: [[station.at, 42], [Infinity, 5]] as [number, number][] }
  const [clean] = publicSnapshot([input], Date.now())
  expect(clean).not.toHaveProperty('secret')
  expect(clean.history).toEqual([[station.at, 42]])
})

it('publishes validated CPCB station records with source attribution', () => {
  const cpcb = { ...station, id: 'cpcb-0123456789abcdef0123', source: 'CPCB' as const }
  expect(publicSnapshot([cpcb], Date.now())).toEqual([cpcb])
})
