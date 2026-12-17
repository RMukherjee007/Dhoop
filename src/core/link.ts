import { start, end, step } from './sun.ts'

export const defaultPlan = { from: 1, to: 5, budget: 2, time: 905 }
export function readPlan(search: string, count: number) {
  const params = new URLSearchParams(search)
  const value = (key: keyof typeof defaultPlan, min: number, max: number) => {
    const raw = params.get(key)
    if (!raw || !/^\d+$/.test(raw)) return defaultPlan[key]
    const n = Number(raw)
    return n < min || n > max ? defaultPlan[key] : n
  }
  const from = value('from', 0, count - 1),
    to = value('to', 0, count - 1)
  const time = value('time', start, end)
  return {
    from: from === to ? defaultPlan.from : from,
    to: from === to ? defaultPlan.to : to,
    budget: value('budget', 0, 2),
    time: time % step === 0 ? time : defaultPlan.time,
  }
}
export function planUrl(base: string, plan: typeof defaultPlan) {
  const url = new URL(base)
  url.search = ''
  url.hash = ''
  for (const key of Object.keys(defaultPlan) as (keyof typeof defaultPlan)[])
    url.searchParams.set(key, String(plan[key]))
  return url.href
}
