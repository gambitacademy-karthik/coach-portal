import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const projectRoot = path.dirname(fileURLToPath(import.meta.url))
const sharedLibrariesDir = process.env.COACH_SHARED_LIBRARIES_DIR
  ? path.resolve(projectRoot, process.env.COACH_SHARED_LIBRARIES_DIR)
  : path.resolve(projectRoot, '../Shared Libraries')
const coachEditorBoardDir = path.join(sharedLibrariesDir, 'coach-editor-board')
const coachEditorBoardAssetDir = 'Shared Libraries/coach-editor-board'
const coachEditorBoardFiles = ['coach-editor-board.js', 'coach-editor-board.css']
const assetMimeTypes = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' }

function sharedCoachEditorBoardPlugin() {
  return {
    name: 'gambit-shared-coach-editor-board',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url) return next()
        let pathname = req.url.split('?')[0]
        try {
          pathname = decodeURIComponent(pathname)
        } catch {
          return next()
        }

        const prefix = `/${coachEditorBoardAssetDir}/`
        const matchedPrefix = pathname.startsWith(prefix) ? prefix : pathname.startsWith(`/pages${prefix}`) ? `/pages${prefix}` : null
        if (!matchedPrefix) return next()

        const fileName = pathname.slice(matchedPrefix.length)
        if (!coachEditorBoardFiles.includes(fileName)) return next()
        const filePath = path.join(coachEditorBoardDir, fileName)
        if (!fs.existsSync(filePath)) return next()

        res.setHeader('Content-Type', assetMimeTypes[path.extname(filePath)] || 'application/octet-stream')
        fs.createReadStream(filePath).pipe(res)
      })
    },
    writeBundle(options) {
      const outDir = options.dir ? path.resolve(options.dir) : path.resolve(projectRoot, 'dist')
      const destDir = path.join(outDir, coachEditorBoardAssetDir)
      fs.mkdirSync(destDir, { recursive: true })
      coachEditorBoardFiles.forEach((fileName) => {
        const source = path.join(coachEditorBoardDir, fileName)
        if (fs.existsSync(source)) fs.copyFileSync(source, path.join(destDir, fileName))
      })
    },
  }
}

export default defineConfig({
  base: process.env.VITE_BASE_PATH ?? (process.env.GITHUB_ACTIONS === 'true' ? '/coach-portal/' : '/'),
  plugins: [react(), sharedCoachEditorBoardPlugin()],
  resolve: {
    alias: {
      '@coach-shared': sharedLibrariesDir,
    },
  },
  server: {
    fs: {
      allow: [projectRoot, path.resolve(projectRoot, '..')],
    },
  },
})
