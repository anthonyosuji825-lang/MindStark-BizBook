import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

/**
 * After the build, lists every file of this release inside dist/sw.js so the service worker can
 * save the whole app when it installs. Without this the app could fail to open offline right
 * after the first visit. The build id changes only when a file changes.
 */
function precache(): Plugin {
  let root = ''
  let outDir = 'dist'
  // Files the app needs just to open. Code that is only loaded on demand (the PDF export, say) is
  // left out so a first visit does not download it; the worker saves it the first time it is used.
  const eager = new Set<string>()
  return {
    name: 'bizbook-precache',
    apply: 'build',
    configResolved(config) {
      root = config.root
      outDir = config.build.outDir
    },
    generateBundle(_options, bundle) {
      const visit = (name: string) => {
        const chunk = bundle[name]
        if (!chunk || eager.has(name)) return
        eager.add(name)
        if (chunk.type !== 'chunk') return
        chunk.imports.forEach(visit)
        const meta = (chunk as unknown as { viteMetadata?: { importedCss: Set<string>; importedAssets: Set<string> } }).viteMetadata
        meta?.importedCss.forEach((f) => eager.add(f))
        meta?.importedAssets.forEach((f) => eager.add(f))
      }
      for (const [name, item] of Object.entries(bundle)) if (item.type === 'chunk' && item.isEntry) visit(name)
    },
    closeBundle() {
      const dist = join(root, outDir)
      const files: string[] = []
      const walk = (dir: string) => {
        for (const name of readdirSync(dir)) {
          const full = join(dir, name)
          if (statSync(full).isDirectory()) walk(full)
          else files.push(full)
        }
      }
      walk(dist)
      const skip = new Set(['sw.js', 'index.html'])
      const assets = files
        .map((f) => relative(dist, f).split(sep).join('/'))
        .filter((f) => !skip.has(f) && !f.endsWith('.map') && (!f.startsWith('assets/') || eager.has(f)))
        .sort()
      const hash = createHash('sha256')
      for (const f of [...assets, 'index.html']) hash.update(f).update(readFileSync(join(dist, f)))
      const build = { id: hash.digest('hex').slice(0, 12), assets: assets.map((f) => `/${f}`) }

      const swPath = join(dist, 'sw.js')
      const source = readFileSync(swPath, 'utf8')
      const marker = /const BUILD = .*; \/\/ @build/
      if (!marker.test(source)) throw new Error('sw.js is missing its "// @build" line, so the app could not be saved for offline use.')
      writeFileSync(swPath, source.replace(marker, () => `const BUILD = ${JSON.stringify(build)}; // @build`))
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  plugins: [react(), tailwindcss(), precache()],
})
