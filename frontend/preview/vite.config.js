import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const here = (path) => fileURLToPath(new URL(path, import.meta.url))

// A standalone entry and a separate origin keep preview data out of the real till.
export default defineConfig({
  root: here('./'),
  publicDir: here('../public/'),
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5188,
    strictPort: true,
    fs: { allow: [here('../')] },
  },
  resolve: {
    alias: [
      { find: /^(?:\.\.\/)+api\/client(?:\.js)?$/, replacement: here('./demoApi.js') },
      { find: 'socket.io-client', replacement: here('./demoApi.js') },
    ],
  },
})
