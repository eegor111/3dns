import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'fs'
import path from 'path'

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

      // Handle saving anatomy JSON files
      if (req.url === '/api/save-anatomy-json' && req.method === 'POST') {
        let body = ''
        req.on('data', (chunk: any) => { body += chunk })
        req.on('end', () => {
          try {
            const { filename, data } = JSON.parse(body)
            if (!/^[a-zA-Z0-9_]+\.json$/.test(filename)) {
              throw new Error("Invalid filename")
            }
            const filePath = path.join(import.meta.dirname, 'public', 'data', 'anatomy', filename)
            fs.writeFileSync(filePath, JSON.stringify(data, null, 2))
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
})
