import { defineConfig } from 'vite'
import { lstatSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { airBackend } from './src/core/airBackend.ts'

function checkPublicFiles(directory: string) {
  for (const name of readdirSync(directory)) {
    const path = join(directory, name)
    const entry = lstatSync(path)
    if (name.startsWith('.') || entry.isSymbolicLink() ||
        /(?:secret|credential|service.account)|\.(?:pem|key|p12|pfx)$/i.test(name))
      throw Error('Unsafe file in public assets: ' + path)
    if (entry.isDirectory()) checkPublicFiles(path)
    else if (entry.isFile() && entry.size <= 2000000) {
      const content = readFileSync(path)
      if (/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\b(?:AKIA|ASIA)[A-Z0-9]{16}\b|\b(?:gh[pousr]_|github_pat_)[A-Za-z0-9_]{30,}/.test(content.toString('utf8')))
        throw Error('Possible credential in public assets: ' + path)
    }
  }
}

// Reject privileged database credentials before Vite embeds the key in JavaScript.
function requirePublicKey(key: string) {
  if (/^sb_publishable_[A-Za-z0-9_-]{16,}$/.test(key)) return
  const parts = key.split('.')
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
      if (payload.role === 'anon') return
    } catch {
      // Reject malformed keys below.
    }
  }
  throw Error('The frontend database key must be a publishable key or an anon JWT')
}

// Cloud access is disabled unless explicitly enabled for a reviewed deployment.
const backend = airBackend(process.env.DHOOP_ENABLE_DATA_API, process.env.AMPLIFY_BACKEND_URL, process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY)
if (process.env.DHOOP_ENABLE_DATA_API === 'true' && !backend)
  throw Error('The optional database configuration is incomplete or invalid')
if (backend) requirePublicKey(backend.key)
export default defineConfig({
  envPrefix: 'DHOOP_PUBLIC_',
  plugins: [{
    name: 'check-public-assets',
    apply: 'build',
    transformIndexHtml() {
      return [
        { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https://raw.githubusercontent.com https://air-quality-api.open-meteo.com https://api.open-meteo.com" + (backend ? ' ' + backend.url : '') + "; object-src 'none'; frame-src 'none'; base-uri 'self'; form-action 'self'" }, injectTo: 'head-prepend' },
        { tag: 'meta', attrs: { name: 'referrer', content: 'no-referrer' }, injectTo: 'head-prepend' },
      ]
    },
    buildStart() { checkPublicFiles(join(process.cwd(), 'public')) },
  }],
  build: { rollupOptions: { maxParallelFileOps: 32 } },
  define: { 'import.meta.env.VITE_AIR_BACKEND': JSON.stringify(backend) },
})
