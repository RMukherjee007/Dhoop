import { build } from 'esbuild'

await build({
  entryPoints: ['infra/aws/collector.ts'],
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  outfile: 'infra/aws/build/collector.mjs',
  // The bundled AWS SDK includes CommonJS modules that require Node built-ins.
  banner: { js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);" },
})
await import('./build/collector.mjs')
