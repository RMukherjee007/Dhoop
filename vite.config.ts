import { defineConfig } from 'vite'

// Bound concurrent file reads on small Amplify build workers.
export default defineConfig({ build: { rollupOptions: { maxParallelFileOps: 32 } } })
