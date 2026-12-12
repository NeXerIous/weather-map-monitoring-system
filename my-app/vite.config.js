import process from 'node:process'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const { DEV_API_TARGET } = loadEnv(mode, process.cwd(), 'DEV_')
  const target = DEV_API_TARGET || 'http://127.0.0.1:3000'

  return {
    plugins: [react()],
    server: {
      proxy: {
        '^/api/(auth|profile|cities|forecast|geocoding|alerts|health)(/|\\?|$)': {
          target,
          rewrite: (path) => path.replace(/^\/api/, ''),
        },
        '/socket.io': { target, ws: true },
      },
    },
  }
})
