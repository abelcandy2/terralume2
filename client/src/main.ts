import '@fontsource/crimson-text/latin-400.css'
import '@fontsource/crimson-text/latin-700.css'
import './ui/style.css'
import { MAP_PATH } from '../../shared/config/index.js'
import { TIPS } from '../../shared/config/tips.js'
import { readMap } from '../../shared/map.js'
import { loadEntry } from '../../shared/splash.js'
import { getStatus, Network, type GameTransport } from './net.js'
import { startMusic, unlockAudio } from './ui/audio.js'
import { bootSplash, byId, requestMobileLandscape } from './ui/splash.js'
import { offlineEdition } from './offline/mode.js'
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
let net: GameTransport | undefined
let atlasUrl: string | undefined

async function showStatus() {
  if (splash.hidden) return
  try {
    const { online } = await getStatus()
    status.textContent = `Servidor online · ${online} ${online === 1 ? 'jogador' : 'jogadores'}`
  } catch { status.textContent = 'Servidor offline' }
}
if (offlineEdition) {
  document.title = 'Terralume Offline'
  document.documentElement.dataset.edition = 'offline'
  document.querySelector('#fallback-title p')!.textContent = 'Edição offline'
  byId('identify').hidden = true
  status.textContent = 'Jogo solo · progresso salvo neste aparelho'
} else {
  void showStatus()
  setInterval(() => void showStatus(), 7000)
}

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
  if (!offlineEdition) void showStatus()
}

async function play() {
  if (connecting || connected) return
  unlockAudio()
  if (!offlineEdition && !entered) requestMobileLandscape()
  entered = true
  connecting = true
  splash.classList.add('is-loading')
  if (bottom) bottom.hidden = true
  if (loading) loading.hidden = false
  retry.hidden = true
  const tips = offlineEdition ? TIPS.filter(tip => !tip.includes('chat')) : TIPS
  byId('tip').textContent = tips[Math.floor(Math.random() * tips.length)]
  let interrupted: string | undefined
  try {
    const { map, character, network } = await (async () => {
      let transport: GameTransport | undefined
      let assets: Awaited<ReturnType<typeof fetchAssets>> | undefined
      const entry = await loadEntry(async () => (assets = await fetchAssets()), async phase => {
        if (!assets) throw new Error('Mapa indisponível.')
        transport = offlineEdition ? new (await import('./offline/transport.js')).SoloTransport(assets.parsed) : new Network()
        net = transport
        transport.onClosed = event => {
          interrupted = [4000,4001,4003,1008].includes(event.code) && event.reason ? event.reason : 'Conexão com o servidor perdida.'
          if (connected) presentError(interrupted)
        }
        return transport.connect(phase)
      }, phase => {
        if (phase === 'map') { progress.value = 0; label.textContent = 'Carregando o mapa…' }
        if (phase === 'connection') { progress.value = 1; label.textContent = offlineEdition ? 'Preparando o vilarejo…' : 'Conectando…' }
        if (phase === 'character') { progress.value = 2; label.textContent = 'Chamando seu personagem…' }
      })
      if (!transport) throw new Error('Jogo indisponível.')
      return { ...entry, network:transport }
    })()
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
window.addEventListener('pagehide', event => { if (!offlineEdition || !event.persisted) net?.close() })
window.addEventListener('pageshow', event => {
  if (!offlineEdition && event.persisted && entered) presentError('Conexão pausada. Entre de novo para continuar.')
})
byId('identify').onclick = () => { void import('./ui/account.js').then(({ identify }) => identify()) }

if (sessionStorage.getItem('terralume.enter') === 'yes') {
  sessionStorage.removeItem('terralume.enter')
  void play()
  window.addEventListener('pointerdown',unlockAudio,{ once:true })
}
