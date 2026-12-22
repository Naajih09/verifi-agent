import { defineConfig, Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { handleHttp } from './server/http.js'

/**
 * Local dev: serve /api/* through the same router the Vercel serverless
 * functions use (api/*.ts), backed by the real local SQLite database.
 * In production Vercel routes /api/* to those functions instead.
 */
function apiDevPlugin(): Plugin {
  return {
    name: 'verifi-api-dev',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url?.startsWith('/api/')) {
          void handleHttp(req, res)
        } else {
          next()
        }
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), apiDevPlugin()],
})
