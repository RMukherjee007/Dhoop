import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { AtlasContext, type Atlas } from '../src/atlas'
import { EvidenceLab } from '../src/EvidenceLab'
import { campuses } from '../src/core/campuses'

it.each(campuses)('renders clearly labelled sample evidence at $name without a feed', (site) => {
  const html = renderToStaticMarkup(
    createElement(AtlasContext.Provider, { value: { site } as Atlas }, createElement(EvidenceLab)),
  )
  expect(html).toContain('Fictional data')
  expect(html).toContain('Sample monitor 1')
  expect(html).toContain('Conflicting stations')
})
