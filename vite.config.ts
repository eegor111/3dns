import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'fs'
import path from 'path'
import { execFile } from 'child_process'

// Custom plugin to serve pipeline data during development only
const engineDataPlugin = () => ({
  name: 'engine-data',
  configureServer(server: any) {
    server.middlewares.use((req: any, res: any, next: any) => {
      // Handle writing JSON requests from the frontend
      if (req.url === '/api/save-requests' && req.method === 'POST') {
        let body = ''
        req.on('data', (chunk: any) => { body += chunk })
        req.on('end', () => {
          try {
            const data = JSON.parse(body)
            
            // Save preview request
            if (data.previewQueue) {
              const previewData = { objects: data.previewQueue }
              const previewPath = path.join(import.meta.dirname, '.engine-data', 'data', 'preview_request.json')
              fs.writeFileSync(previewPath, JSON.stringify(previewData, null, 2))
            }
            
            // Save render request
            if (data.renderQueue) {
              const renderData = { objects: data.renderQueue }
              const renderPath = path.join(import.meta.dirname, '.engine-data', 'data', 'render_request.json')
              fs.writeFileSync(renderPath, JSON.stringify(renderData, null, 2))
            }
            
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ success: true }))
          } catch (e) {
            res.statusCode = 500
            res.end(JSON.stringify({ error: String(e) }))
          }
        })
        return
      }

      // Dev perf probe: overwrite .temp/perf.log with the latest page's report (src/utils/perfLog.ts)
      if (req.url === '/api/perf-log' && req.method === 'POST') {
        let body = ''
        req.on('data', (chunk: Buffer) => { body += chunk })
        req.on('end', () => {
          try {
            const dir = path.join(import.meta.dirname, '.temp')
            fs.mkdirSync(dir, { recursive: true })
            fs.writeFileSync(path.join(dir, 'perf.log'), body, 'utf-8')
            res.end('ok')
          } catch (e) {
            res.statusCode = 500
            res.end(String(e))
          }
        })
        return
      }

      // Handle getting chunk rules
      if (req.url === '/api/chunk-rules' && req.method === 'GET') {
        try {
          const rulesPath = path.join(import.meta.dirname, 'bundles', 'zanatomy', 'inputs', 'chunk_rules.json')
          const data = fs.readFileSync(rulesPath, 'utf-8')
          res.setHeader('Content-Type', 'application/json')
          res.end(data)
        } catch (e) {
          res.statusCode = 500
          res.end(JSON.stringify({ error: String(e) }))
        }
        return
      }

      // Handle saving chunk rules (dev build only)
      if ((req.url === '/api/save-chunk-rules' || req.url === '/api/chunk-rules') && req.method === 'POST') {
        let body = ''
        req.on('data', (chunk: Buffer) => { body += chunk })
        req.on('end', () => {
          try {
            const payload = JSON.parse(body)
            const rules = payload.rules || payload
            const rulesPath = path.join(import.meta.dirname, 'bundles', 'zanatomy', 'inputs', 'chunk_rules.json')
            fs.writeFileSync(rulesPath, JSON.stringify(rules, null, 2) + '\n', 'utf-8')

            // Trigger background bake to keep public/data/anatomy/*.json in sync
            const venvPython = path.join(import.meta.dirname, '.venv', 'Scripts', 'python.exe')
            const scriptPath = path.join(import.meta.dirname, 'bundles', 'zanatomy', 'scripts', 'chunk_rules.py')
            if (fs.existsSync(venvPython)) {
              execFile(venvPython, [scriptPath], (err) => {
                if (err) console.error('Failed to bake chunk rules:', err)
              })
            }

            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ success: true }))
          } catch (e) {
            res.statusCode = 500
            res.end(JSON.stringify({ error: String(e) }))
          }
        })
        return
      }
      
      // Serve files from .engine-data
      if (req.url.startsWith('/engine-data')) {
        const urlPath = decodeURIComponent(req.url.split('?')[0].replace('/engine-data', ''))
        const filePath = path.join(import.meta.dirname, '.engine-data', urlPath)
        
        if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
          res.setHeader('Access-Control-Allow-Origin', '*')
          if (filePath.endsWith('.json')) res.setHeader('Content-Type', 'application/json')
          if (filePath.endsWith('.glb')) res.setHeader('Content-Type', 'model/gltf-binary')
          res.end(fs.readFileSync(filePath))
          return
        }
      }
      
      next()
    })
  }
})

// Serve extensions/datasets/<name>/data/* at /data/<name>/* in dev and copy into dist/data/<name>/* on build.
// Keeps each dataset's served files inside its own extension folder alongside its LICENSE (ADR 0019).
const MIME_BY_EXT: Record<string, string> = {
  '.json': 'application/json; charset=utf-8',
  '.tsv': 'text/tab-separated-values; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.glb': 'model/gltf-binary',
}

const datasetDataPlugin = () => {
  const datasetsRoot = path.resolve(import.meta.dirname, 'extensions', 'datasets')
  let outDir = path.resolve(import.meta.dirname, 'dist')

  return {
    name: 'dataset-data',
    configResolved(config: { build: { outDir: string } }) {
      outDir = path.resolve(import.meta.dirname, config.build.outDir)
    },
    configureServer(server: any) {
      server.middlewares.use((req: any, res: any, next: any) => {
        const rawUrl: string | undefined = req.url
        if (!rawUrl || !rawUrl.startsWith('/data/')) return next()

        const cleanPath = decodeURIComponent(rawUrl.split('?')[0])
        const parts = cleanPath.slice('/data/'.length).split('/').filter(Boolean)
        if (parts.length < 2) return next()

        const [datasetName, ...rest] = parts
        const dataRoot = path.resolve(datasetsRoot, datasetName, 'data')
        const target = path.resolve(dataRoot, ...rest)
        if (!target.startsWith(dataRoot + path.sep) && target !== dataRoot) return next()

        if (fs.existsSync(target) && fs.statSync(target).isFile()) {
          const ext = path.extname(target).toLowerCase()
          res.setHeader('Content-Type', MIME_BY_EXT[ext] ?? 'application/octet-stream')
          fs.createReadStream(target).pipe(res)
          return
        }
        next()
      })
    },
    closeBundle() {
      if (!fs.existsSync(datasetsRoot)) return
      for (const entry of fs.readdirSync(datasetsRoot, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue
        const dsDir = path.join(datasetsRoot, entry.name)
        const dataDir = path.join(dsDir, 'data')
        if (!fs.existsSync(dataDir)) continue

        const destDir = path.join(outDir, 'data', entry.name)
        fs.mkdirSync(destDir, { recursive: true })
        fs.cpSync(dataDir, destDir, {
          recursive: true,
          filter: (src) => {
            // Z-Anatomy anatomy JSONs & GLBs are bundled/emitted by Vite via import.meta.glob
            if (entry.name === 'zanatomy') {
              const rel = path.relative(dataDir, src).split(path.sep)[0]
              if (rel === 'models' || rel === 'anatomy') return false
            }
            return true
          }
        })

        // Include the dataset's LICENSE alongside its copied data
        const licensePath = path.join(dsDir, 'LICENSE')
        if (fs.existsSync(licensePath)) {
          fs.copyFileSync(licensePath, path.join(destDir, 'LICENSE'))
        }
      }
    }
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), engineDataPlugin(), datasetDataPlugin()],
  // Module workers (e.g. the BVH builder) so worker code can import packages like three
  worker: { format: 'es' },
  resolve: {
    alias: {
      '@core': path.resolve(import.meta.dirname, 'src/core')
    }
  }
})
