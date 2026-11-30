import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'

const offlineCsp = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; connect-src 'self' blob:; media-src 'self' blob: data:; form-action 'self'; base-uri 'none'"
export default defineConfig(({ mode }) => ({
  plugins: mode === 'android' ? [{
    name: 'terralume-offline-policy',
    transformIndexHtml: () => [{
      tag: 'meta', attrs: { 'http-equiv':'Content-Security-Policy', content:offlineCsp }, injectTo:'head-prepend',
    }],
  }] : [],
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
}))
