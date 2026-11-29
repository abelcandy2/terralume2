import { spawn } from 'node:child_process'
import { networkInterfaces } from 'node:os'
import { setTimeout as wait } from 'node:timers/promises'
const portFlag = process.argv.indexOf('--port')
const port = (portFlag >= 0 ? process.argv[portFlag + 1] : process.env.CLIENT_PORT) ?? '5173'
const serverPort = process.env.PORT ?? '3001'
const server = spawn(process.execPath, ['--watch', '--import', 'tsx', 'server/src/index.ts'], {
  stdio: 'inherit', env: { ...process.env, TERRALUME_DEV_PROXY: '1' },
})
const client = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'client'], {
  stdio: 'inherit', env: { ...process.env, CLIENT_PORT: port },
})
const urls = Object.values(networkInterfaces()).flat().filter(iface => iface?.family === 'IPv4' && !iface.internal)
  .map(iface => `http://${iface.address}:${port}`)
console.log(`Terralume no navegador: http://localhost:${port}${urls.length ? '\nNa mesma Wi-Fi: ' + urls.join(', ') : ''}`)
let closing = false
const stop = code => {
  if (closing) return
  closing = true
  process.exitCode = code
  for (const child of [server, client]) if (child.exitCode === null) child.kill('SIGTERM')
}
for (const child of [server, client]) {
  child.on('error', err => { console.error(err); stop(1) })
  child.on('exit', code => stop(code ?? 1))
}
process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))
for (let attempt = 0; attempt < 35 && !closing; attempt++) {
  try {
    if ((await fetch(`http://127.0.0.1:${serverPort}/status`)).ok) break
  } catch { /* tsx ainda está carregando */ }
  await wait(200)
}
