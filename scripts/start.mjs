import { spawn } from 'node:child_process'
import { watch } from 'node:fs'
const dev = process.argv.includes('--dev')
let child
let closing = false
let reloading = false
let debounce
const watchers = dev ? ['server/src','shared'].map(dir => watch(dir,{recursive:true},() => {
  clearTimeout(debounce)
  debounce = setTimeout(() => {
    if (!closing && child?.exitCode === null) { reloading = true; child.kill('SIGTERM') }
  },170)
})) : []
function start() {
  const args = dev ? ['--import','tsx','server/src/index.ts'] : ['dist/server/src/index.js']
  child = spawn(process.execPath,args,{ stdio:'inherit' })
  child.on('error',error => { console.error(error); close(); process.exitCode=1 })
  child.on('exit',code => {
    if (!closing && (code === 75 || reloading)) { reloading = false; start() }
    else {
      const exitCode = closing ? 0 : code ?? 1
      close()
      process.exitCode = exitCode
    }
  })
}
function close() {
  closing = true
  clearTimeout(debounce)
  for (const watcher of watchers) watcher.close()
  if (child?.exitCode === null) child.kill('SIGTERM')
}
process.once('SIGINT',close)
process.once('SIGTERM',close)
start()
