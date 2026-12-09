import { defineConfig } from 'vitest/config'

export default defineConfig({
  server: {
    host: '127.0.0.1',
    port: 5179,
    allowedHosts: ['.ngrok-free.app'],
  },
  test: { include: ['src/**/*.unit.test.ts'] },
})
