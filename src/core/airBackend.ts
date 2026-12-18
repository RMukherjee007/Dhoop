export type AirBackend = { url: string; key: string }

// Require an explicit opt-in and a clean HTTPS origin before enabling cloud traffic.
export function airBackend(enabled: string | undefined, url?: string, key?: string): AirBackend | null {
  if (enabled !== 'true' || !url?.trim() || !key?.trim()) return null
  try {
    const parsed = new URL(url.trim())
    if (
      parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port ||
      parsed.pathname !== '/' || parsed.search || parsed.hash
    ) return null
    return { url: parsed.origin, key: key.trim() }
  } catch {
    return null
  }
}

export function freshSnapshot(value: unknown, now: number): value is { stations: unknown[]; refreshed: string } {
  if (!value || typeof value !== 'object') return false
  const s = value as { stations?: unknown; refreshed?: unknown }
  if (!Array.isArray(s.stations) || typeof s.refreshed !== 'string') return false
  const age = now - Date.parse(s.refreshed)
  return Number.isFinite(age) && age >= 0 && age < 4500000
}
