import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    coverage: {
      reporter: ['text', 'html'],
      include: [
        'src/api/account.js',
        'src/components/{AccountPanel,AlertsPanel,AlertToast}.jsx',
        'src/hooks/{useSession,useCities,useAlerts}.js',
        'src/lib/alertFormat.js',
      ],
    },
  },
})
