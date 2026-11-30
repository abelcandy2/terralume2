import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  server: {
    host: '0.0.0.0',
    port: Number(process.env.CLIENT_PORT ?? 5173),
    strictPort: true,
    fs: {
      allow: [fileURLToPath(new URL('..', import.meta.url))],
      deny: ['.env','.env.*','*.{crt,pem}','**/.git/**','**/server/**','**/data/**','**/scripts/**','**/tests/**'],
    },
    proxy: Object.fromEntries(['/status', '/ws', '/api'].map(route => [route, {
      target: `http://127.0.0.1:${process.env.PORT ?? '3001'}`,
      ws: route === '/ws',
      configure(proxy) {
        proxy.on('proxyReq', (outgoing, incoming) => {
          outgoing.setHeader('x-terralume-ip', incoming.socket.remoteAddress ?? 'unknown')
        })
        proxy.on('proxyReqWs', (outgoing, incoming) => {
          outgoing.setHeader('x-terralume-ip', incoming.socket.remoteAddress ?? 'unknown')
        })
      },
    }])),
  },
})
