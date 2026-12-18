// Fail the release if Vite omits a lazy map or emits an incomplete exposure table.
import { readFileSync, readdirSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { campuses } from '../src/core/campuses.ts'
const html = readFileSync('dist/index.html', 'utf8')
assert.match(html, /http-equiv="Content-Security-Policy"/i, 'Missing production CSP')
assert.match(html, /name="referrer" content="no-referrer"/i, 'Missing referrer policy')
const entry = html.match(/src="\/(assets\/index-[^"]+\.js)"/)?.[1]
assert(entry, 'Missing browser entry')
const js = readFileSync('dist/' + entry, 'utf8')
const files = readdirSync('dist/assets')
for (const site of campuses) {
  const file = files.find((name) => name.startsWith(site.id + '-') && name.endsWith('.js'))
  assert(file && js.includes(file), 'Missing map import for ' + site.name)
  const data = (await import('../dist/assets/' + file)).default
  assert.equal(data.stops.length, site.stops.length)
  assert.equal(data.network.tables.length, 3)
  for (const table of data.network.tables) assert(Buffer.from(table, 'base64').length > 0)
  console.log('Verified map and sunlight tables:', site.name)
}
