import { useState } from 'react'
import { CalendarDays, Check, Link2 } from './icons'
import { useAtlas } from './atlas'
import { grounds, type Hour } from './core/practice'
import { outlook } from './core/recommend'
import { calendar, sessionLabel, teamLink } from './core/team'

export function Captain({
  hour,
  field,
  select,
  sun,
  invited,
}: {
  hour: Hour
  field: number
  select: (i: number) => void
  sun: number[]
  invited: boolean
}) {
  const { site } = useAtlas()
  const fields = grounds[site.id]
  const plan = { time: hour.time, field }
  const url = teamLink(location.href, site, plan)
  const [copied, setCopied] = useState('')
  const [fallback, setFallback] = useState('')
  const conditions = outlook(hour)
  const warning = conditions.flags.length > 0
  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(url)
      setFallback('')
    } catch {
      setFallback(url)
    }
  }
  function download() {
    const blob = new Blob([calendar(location.href, site, plan, Date.now())], {
      type: 'text/calendar;charset=utf-8',
    })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = 'dhoop-practice.ics'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 10000)
  }
  return (
    <section className="captain" aria-label="Captain dashboard">
      <small>{invited ? 'Shared practice plan' : 'Captain dashboard'}</small>
      <h3>{sessionLabel(hour.time)}</h3>
      <div className="team-fields">
        {fields.map(([name], i) => (
          <button key={name} aria-pressed={field === i} onClick={() => select(i)}>
            <b>
              {i ? 'B' : 'A'} · {name}
            </b>
            <span>{sun[i]}% sun potential</span>
          </button>
        ))}
      </div>
      <p aria-live="polite">
        <b>{fields[field][0]}</b> · {hour.pm.toFixed(1)} µg/m³ PM2.5
      </p>
      <p className={warning ? 'team-warning' : ''}>
        {warning
          ? conditions.flags.join(' · ') + '. Consider postponing.'
          : conditions.missing
            ? 'Forecast incomplete. Check local conditions.'
            : 'Tentative session. Confirm pitch access before play.'}
      </p>
      <div className="team-buttons">
        <button className="air-action" onClick={copy}>
          {copied === url ? <Check size={16} /> : <Link2 size={16} />}
          {copied === url ? 'Link copied' : warning ? 'Copy for review' : 'Copy team link'}
        </button>
        <button
          onClick={download}
          disabled={warning}
          title={
            warning ? 'Choose an hour without forecast flags' : 'Download tentative calendar event'
          }
        >
          <CalendarDays size={16} />
          Calendar
        </button>
      </div>
      {fallback === url && (
        <input aria-label="Team link" readOnly value={url} onFocus={(e) => e.target.select()} />
      )}
      <p>Links open this ground and hour with updated forecasts. Manual reports stay private.</p>
    </section>
  )
}
