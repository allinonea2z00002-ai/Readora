// NOTE: @types/node is not installed (package.json is read-only here),
// so these two Node imports have no types. The @ts-ignore lines keep
// `tsc --noEmit` (part of `npm run build`) green; at runtime Vite runs
// this config under Node, where both modules resolve normally.
 // @ts-ignore - no @types/node in this project
import { readFileSync, writeFileSync } from 'node:fs'
// @ts-ignore - no @types/node in this project
import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * Service-worker version stamp (audit A6): public/sw.js ships a
 * `__READORA_SW_VERSION__` placeholder that Vite does not process
 * (files in public/ are copied verbatim). This tiny build-only plugin
 * rewrites dist/sw.js after bundling, stamping each build with
 * `v<package.json version>-<YYYYMMDDHHmm>`, so every deploy gets a new
 * SHELL_CACHE name and phones drop the old cached shell. If the stamp
 * ever fails, the build still succeeds — sw.js falls back to 'dev'.
 */
function stampServiceWorkerVersion() {
  return {
    name: 'readora-sw-version',
    writeBundle(options: { dir?: string }) {
      try {
        const outDir = options.dir ?? 'dist'
        const swPath = resolve(outDir, 'sw.js')
        const pkg = JSON.parse(
          readFileSync(new URL('./package.json', import.meta.url), 'utf-8'),
        ) as { version?: string }
        const stamp = new Date()
          .toISOString()
          .replace(/[-:T]/g, '')
          .slice(0, 12) // YYYYMMDDHHmm
        const version = `v${pkg.version ?? '1.0.0'}-${stamp}`
        writeFileSync(
          swPath,
          readFileSync(swPath, 'utf-8').replace(/__READORA_SW_VERSION__/g, version),
          'utf-8',
        )
      } catch {
        // Non-fatal: the service worker keeps its 'dev' fallback version.
      }
    },
  }
}

export default defineConfig({
  plugins: [react(), stampServiceWorkerVersion()],
  server: { port: 5173 },
  build: {
    target: 'es2020',
    // Audit C16 (safe bit): back to Vite's default warning limit (500 kB).
    // This only re-enables the size warning — it cannot fail the build.
    chunkSizeWarningLimit: 500,
    rollupOptions: {
      output: {
        manualChunks: {
          pdfjs: ['pdfjs-dist'],
          epubjs: ['epubjs'],
          supabase: ['@supabase/supabase-js'],
          vendor: ['react', 'react-dom', 'react-router-dom'],
        },
      },
    },
  },
})
