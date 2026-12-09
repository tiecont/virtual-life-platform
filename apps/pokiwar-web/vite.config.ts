import { defineConfig } from 'vitest/config'

const pokiwarServerTarget = process.env.POKIWAR_SERVER_URL ?? 'http://127.0.0.1:4410'

export default defineConfig({
  server: {
    host: '127.0.0.1',
    port: 5179,
    allowedHosts: ['.ngrok-free.app'],
    proxy: {
      '/api/pokiwar/health': {
        target: pokiwarServerTarget,
        changeOrigin: true,
        rewrite: () => '/health',
      },
      '/api/pokiwar': {
        target: pokiwarServerTarget,
        changeOrigin: true,
      },
    },
  },
  test: { include: ['src/**/*.unit.test.ts'] },
})
