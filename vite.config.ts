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

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), engineDataPlugin()],
  // Module workers (e.g. the BVH builder) so worker code can import packages like three
  worker: { format: 'es' },
  resolve: {
    alias: {
      '@core': path.resolve(import.meta.dirname, 'src/core')
    }
  }
})
