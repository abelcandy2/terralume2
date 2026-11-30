import { GAME_NAME, GAME_SUBTITLE, VERSION } from '../../../shared/config/index.js'
import { splashFit } from '../../../shared/splash.js'
import { applyTheme } from './theme.js'

export function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id)
  if (!node) throw new Error(`Elemento obrigatório: ${id}`)
  return node as T
}

function storedVolume(key: string) {
  try { return Math.min(1, Math.max(0, Number(localStorage.getItem(`terralume.${key}`) ?? '.4') || 0)) }
  catch { return .4 }
}

export const volumes = { music: storedVolume('music'), sound: storedVolume('sound') }

export function bootSplash() {
  applyTheme()
  byId('version').textContent = `v${VERSION}`
  const splash = byId('splash')
  const fit = () => splash.style.setProperty('--splash-fit', splashFit(innerWidth, innerHeight))
  fit()
  window.addEventListener('resize', fit)
  const tryArt = (format: 'webp' | 'jpg') => {
    const url = `/assets/splash.${format}`
    const art = new Image()
    art.onload = () => {
      splash.style.setProperty('--splash-image', `url("${url}")`)
      splash.classList.add('has-art')
      void fetch('/assets/splash.json').then(r => r.json()).then((meta: unknown) => {
        if (meta && typeof meta === 'object' && 'paper' in meta && typeof meta.paper === 'string' && /^#[0-9a-f]{6}$/i.test(meta.paper)) {
          splash.style.setProperty('--splash-paper', meta.paper)
        }
      }).catch(() => undefined)
    }
    art.onerror = () => { if (format === 'webp') tryArt('jpg') }
    art.src = url
  }
  tryArt('webp')
  const dialog = byId<HTMLDialogElement>('dialog')
  const content = byId('dialog-content')
  byId('about').onclick = () => {
    content.replaceChildren()
    const title = document.createElement('h2')
    title.textContent = `${GAME_NAME} · ${GAME_SUBTITLE}`
    const credits = document.createElement('p')
    credits.textContent = `Versão ${VERSION}. Código e sprites originais de Terralume. Arte de abertura fornecida para o projeto.`
    content.append(title, credits)
    dialog.showModal()
  }
  byId('options').onclick = () => {
    content.replaceChildren()
    const title = document.createElement('h2')
    title.textContent = 'Opções'
    content.append(title)
    for (const [key, text] of [['music', 'Música'], ['sound', 'Sons']] as const) {
      const label = document.createElement('label')
      label.textContent = text
      const input = document.createElement('input')
      Object.assign(input, { type: 'range', min: '0', max: '1', step: '.05', value: String(volumes[key]) })
      input.oninput = () => {
        volumes[key] = Number(input.value)
        try {
          localStorage.setItem(`terralume.${key}`, input.value)
          sessionStorage.setItem('terralume.volumeChanged','yes')
        } catch { /* armazenamento opcional */ }
      }
      label.append(input)
      content.append(label)
    }
    dialog.showModal()
  }
  window.addEventListener('contextmenu', event => event.preventDefault())
  window.addEventListener('wheel', event => {
    const scrollChat = event.target instanceof Element && event.target.closest('#chat-log, .feature-body')
    if (event.ctrlKey || !scrollChat) event.preventDefault()
  }, { passive: false })
  window.addEventListener('gesturestart', event => event.preventDefault(), { passive: false })
}

export function requestMobileLandscape() {
  if (!matchMedia('(pointer: coarse)').matches && !navigator.maxTouchPoints) return
  void (async () => {
    try { await document.documentElement.requestFullscreen?.() } catch { /* navegador sem suporte */ }
    try {
      const orientation = screen.orientation as ScreenOrientation & { lock?: (mode: string) => Promise<void> }
      await orientation?.lock?.('landscape')
    } catch { /* FIT continua disponível */ }
  })()
}
