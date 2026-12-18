import { useState } from 'react'
import { useAtlas } from './atlas'
import { scenario, scenarios, type Scenario } from './core/scenarios'
import { grounds, ist } from './core/practice'

export function EvidenceLab() {
  const { site } = useAtlas()
  const [kind, setKind] = useState<Scenario>('nearby')
  const sample = scenario(site, kind)
  return (
    <details className="air-note">
      <summary>Explore sample evidence scenarios</summary>
      <p>Fictional data for demonstration only. Live recommendations are unchanged.</p>
      <label>
        Scenario{' '}
        <select value={kind} onChange={(e) => setKind(e.target.value as Scenario)}>
          {scenarios.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      <p>Sample time · {ist(sample.now).replace('T', ' ')} IST</p>
      {sample.rows.map((r) => (
        <p key={r.id}>
          {r.name} · {r.pm} µg/m³ · reported {ist(r.at).slice(11)} IST
        </p>
      ))}
      <p><b>{sample.choice.index == null ? 'Either ground' : grounds[site.id][sample.choice.index][0]}</b> · {sample.choice.reason}</p>
      <p>{sample.comparable ? 'Distinct, comparable station evidence.' : 'Station evidence cannot distinguish the grounds.'}</p>
    </details>
  )
}
