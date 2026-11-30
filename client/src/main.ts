import '@fontsource/crimson-text/latin-400.css'
import '@fontsource/crimson-text/latin-700.css'
import './ui/style.css'
import { MAP_PATH } from '../../shared/config/index.js'
import { TIPS } from '../../shared/config/tips.js'
import { readMap } from '../../shared/map.js'
import { loadEntry } from '../../shared/splash.js'
import { getStatus, Network } from './net.js'
import { startMusic, unlockAudio } from './ui/audio.js'
import { bootSplash, byId, requestMobileLandscape } from './ui/splash.js'
import type { launchGame } from './world-scene.js'

bootSplash()
const splash = byId('splash')
const status = byId('status')
const bottom = splash.querySelector<HTMLElement>('.splash-bottom')
const loading = splash.querySelector<HTMLElement>('.loading')
const label = byId('load-label')
const progress = byId<HTMLProgressElement>('progress')
const retry = byId<HTMLButtonElement>('retry')
let connecting = false
let connected = false
let entered = false
let game: ReturnType<typeof launchGame> | undefined
let net: Network | undefined
let atlasUrl: string | undefined

async function showStatus() {
  if (splash.hidden) return
  try {
    const { online } = await getStatus()
    status.textContent = `Servidor online · ${online} ${online === 1 ? 'jogador' : 'jogadores'}`
  } catch { status.textContent = 'Servidor offline' }
}
void showStatus()
setInterval(() => void showStatus(), 7000)

async function fetchAssets() {
  const response = await fetch(MAP_PATH, { signal: AbortSignal.timeout(6500) })
  if (!response.ok) throw new Error('Não foi possível carregar o mapa.')
  const raw: unknown = await response.json()
  const parsed = readMap(raw)
  const tileSet = parsed.map.tilesets.find(set => set.name === 'Terralume')
  if (!tileSet) throw new Error('O mapa está sem o tileset Terralume.')
  const atlasResponse = await fetch(new URL(tileSet.image, new URL(MAP_PATH, location.href)), { signal: AbortSignal.timeout(6500) })
  if (!atlasResponse.ok) throw new Error('Não foi possível carregar os sprites do mapa.')
  atlasUrl = URL.createObjectURL(await atlasResponse.blob())
  const atlas = atlasUrl
  return { raw, parsed, atlas }
}

function disposeGame() {
  game?.destroy()
  game = undefined
  net?.close()
  net = undefined
  if (atlasUrl) { URL.revokeObjectURL(atlasUrl); atlasUrl = undefined }
  connected = false
}

function presentError(message: string) {
  disposeGame()
  splash.hidden = false
  splash.classList.add('is-loading')
  if (bottom) bottom.hidden = true
  if (loading) loading.hidden = false
  label.textContent = message
  retry.hidden = false
  connecting = false
  void showStatus()
}

async function play() {
  if (connecting || connected) return
  unlockAudio()
  if (!entered) requestMobileLandscape()
  entered = true
  connecting = true
  splash.classList.add('is-loading')
  if (bottom) bottom.hidden = true
  if (loading) loading.hidden = false
  retry.hidden = true
  byId('tip').textContent = TIPS[Math.floor(Math.random() * TIPS.length)]
  const network = new Network()
  net = network
  let interrupted: string | undefined
  network.onClosed = event => {
    interrupted = [4000,4001,4003,1008].includes(event.code) && event.reason ? event.reason : 'Conexão com o servidor perdida.'
    if (connected) presentError(interrupted)
  }
  try {
    const { map, character } = await loadEntry(fetchAssets, phase => network.connect(phase), phase => {
      if (phase === 'map') { progress.value = 0; label.textContent = 'Carregando o mapa…' }
      if (phase === 'connection') { progress.value = 1; label.textContent = 'Conectando…' }
      if (phase === 'character') { progress.value = 2; label.textContent = 'Chamando seu personagem…' }
    })
    if (interrupted) throw new Error(interrupted)
    const { launchGame: launch } = await import('./world-scene.js')
    game = launch(map, network, character.you)
    await game.loaded
    if (interrupted) throw new Error(interrupted)
    if (atlasUrl) { URL.revokeObjectURL(atlasUrl); atlasUrl = undefined }
    progress.value = 3
    splash.hidden = true
    connected = true
    startMusic()
  } catch (error) {
    console.warn('Entrada no jogo:', error)
    presentError(error instanceof Error ? error.message : 'Não foi possível entrar no vilarejo.')
  } finally { connecting = false }
}

byId('play').onclick = () => void play()
retry.onclick = () => void play()
window.addEventListener('pagehide', () => net?.close())
window.addEventListener('pageshow', event => {
  if (event.persisted && entered) presentError('Conexão pausada. Entre de novo para continuar.')
})
byId('identify').onclick = () => { void import('./ui/account.js').then(({ identify }) => identify()) }

if (sessionStorage.getItem('terralume.enter') === 'yes') {
  sessionStorage.removeItem('terralume.enter')
  void play()
  window.addEventListener('pointerdown',unlockAudio,{ once:true })
}
