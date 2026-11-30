import { offlineEdition } from '../offline/mode.js'
import { GAME_NAME, MAX_HEARTS } from '../../../shared/config/index.js'
import { normalized, IDLE, type Vector } from '../../../shared/movement.js'
import type { ClientMessage, ServerMessage, SelfView } from '../../../shared/protocol.js'
import { KEYBINDS } from '../config/keybinds.js'
import { Keyboard, joystickVector } from '../keyboard.js'
import { effect } from './audio.js'
import { byId } from './splash.js'

type Chat = Extract<ServerMessage, { type: 'chat' }>
type Control = 'sword' | 'glove'

export class GameUI {
  private readonly overlay = byId('overlay')
  readonly keyboard: Keyboard
  private readonly chat: HTMLFormElement
  private readonly debug: HTMLElement
  private readonly stopKeyboard: () => void
  private noticeTimer?: ReturnType<typeof setTimeout>
  private lastBalance?: number
  private joystick = IDLE
  private stickId: number | null = null
  private debugOn = new URLSearchParams(location.search).get('debug') === '1'

  constructor(private readonly send: (msg: ClientMessage) => void, change: (vector: Vector) => void, act: (control: Control) => void) {
    this.overlay.innerHTML = `
      <div class="game-hud">
        <div class="mobile-left"><button type="button" id="mobile-chat" aria-label="Abrir chat"><span class="speech-icon" aria-hidden="true">···</span></button><button type="button" id="game-menu" aria-label="Menu">☰</button></div>
        <div class="game-brand"><span class="world-name">${GAME_NAME}</span><span id="player-handle"></span></div>
        <div class="hud-right">
          <div class="game-vitals"><span id="hearts" aria-label="Corações"></span><span class="gem-icon" aria-hidden="true"></span><span id="balance" aria-label="Gralats">0</span></div>
          <div class="connection"><span id="population">1 online</span><span id="ping">— ms</span></div>
        </div>
      </div>
      <div class="touch-controls">
        <div id="joystick" aria-label="Joystick" role="img"><div id="stick"></div></div>
        <div class="actions"><button type="button" id="glove" aria-label="Luva">Luva <small>A</small></button><button type="button" id="sword" aria-label="Espada">Espada <small>S</small></button><button type="button" id="slot1" aria-label="Usar item 1">1</button><button type="button" id="slot2" aria-label="Usar item 2">2</button></div>
      </div>
      <div class="desktop-controls"><kbd>↑ ↓ ← →</kbd> mover <kbd>S</kbd> espada <kbd>A</kbd> luva <kbd>Tab</kbd> chat</div>
      <form id="chat-form" class="paper" hidden>
        <div id="chat-log" aria-label="Histórico do chat" role="log"></div>
        <div class="chat-row">
          <input id="chat-input" aria-label="Mensagem" placeholder="Mensagem para quem está por perto" autocomplete="off" enterkeyhint="send" maxlength="240">
          <button type="submit">Enviar</button><button type="button" id="chat-close" aria-label="Fechar chat">×</button>
        </div>
      </form>
      <p id="game-notice" role="status" hidden></p>
      <pre id="debug" hidden></pre>`
    if (offlineEdition) byId('mobile-chat').remove()
    this.chat = byId<HTMLFormElement>('chat-form')
    this.debug = byId('debug')
    this.debug.hidden = !this.debugOn
    const input = byId<HTMLInputElement>('chat-input')
    const currentVector = () => this.joystick.x || this.joystick.y ? this.joystick : this.keyboard.vector()
    const update = () => change(currentVector())
    const use = (control: Control | 'slot1' | 'slot2') => {
      if (control === 'slot1' || control === 'slot2') this.send({ type: 'useSlot', slot: control === 'slot1' ? 1 : 2 })
      else act(control)
    }
    this.keyboard = new Keyboard(update, action => {
      if (action === 'chat' && !offlineEdition) this.openChat()
      if (action === 'debug') {
        this.debugOn = !this.debugOn
        this.debug.hidden = !this.debugOn
      }
      if (action === 'sword' || action === 'glove' || action === 'slot1' || action === 'slot2') use(action)
    })
    this.stopKeyboard = this.keyboard.attach()
    const pad = byId('joystick')
    const stick = byId('stick')
    const resetStick = () => {
      this.stickId = null
      this.joystick = IDLE
      stick.style.transform = ''
      update()
    }
    const moveStick = (event: PointerEvent) => {
      if (this.stickId !== event.pointerId) return
      const bounds = pad.getBoundingClientRect()
      const dx = event.clientX - bounds.left - bounds.width / 2
      const dy = event.clientY - bounds.top - bounds.height / 2
      this.joystick = joystickVector(dx, dy, this.joystick)
      const k = Math.min(1, 28 / Math.max(1, Math.hypot(dx, dy)))
      stick.style.transform = `translate(${dx * k}px,${dy * k}px)`
      update()
    }
    pad.onpointerdown = event => {
      if (this.stickId !== null || this.keyboard.blocked) return
      event.preventDefault()
      this.stickId = event.pointerId
      pad.setPointerCapture(event.pointerId)
      moveStick(event)
    }
    pad.onpointermove = moveStick
    pad.onpointerup = pad.onpointercancel = pad.onlostpointercapture = event => {
      if (this.stickId === event.pointerId) resetStick()
    }
    for (const action of ['sword', 'glove', 'slot1', 'slot2'] as const) {
      const button = byId(action)
      button.onpointerdown = event => {
        event.preventDefault()
        button.setPointerCapture(event.pointerId)
        if (!this.keyboard.blocked) use(action)
      }
    }
    if (!offlineEdition) byId('mobile-chat').onclick = () => this.openChat()
    byId('chat-close').onclick = () => this.closeChat()
    input.onkeydown = event => {
      if (event.code === KEYBINDS.close) {
        event.preventDefault()
        this.closeChat()
      }
      if (event.code === KEYBINDS.send && !event.isComposing && !event.repeat) {
        event.preventDefault()
        this.chat.requestSubmit()
      }
    }
    this.chat.onsubmit = event => {
      event.preventDefault()
      const text = input.value.trim()
      if (!text) return
      if (Array.from(text).length > 120) { this.log('A mensagem pode ter até 120 caracteres.'); return }
      this.send({ type: 'chat', text })
      input.value = ''
      if (matchMedia('(any-pointer: coarse)').matches) input.blur()
      else input.focus()
    }
    this.overlay.addEventListener('terralume:clear', resetStick)
    const abort = new AbortController()
    const options = { signal: abort.signal }
    window.addEventListener('terralume:panel', () => {
      this.keyboard.blocked = true
      resetStick()
      this.keyboard.clear()
    }, options)
    window.addEventListener('terralume:panel-close', () => {
      this.keyboard.blocked = !this.chat.hidden
      this.keyboard.clear()
    }, options)
    window.addEventListener('blur', resetStick, options)
    document.addEventListener('visibilitychange', resetStick, options)
    this.dispose = () => {
      clearTimeout(this.noticeTimer)
      abort.abort()
      this.stopKeyboard()
      this.overlay.removeEventListener('terralume:clear', resetStick)
      this.overlay.replaceChildren()
    }
  }

  dispose: () => void

  openChat() {
    if (!this.chat.hidden) return
    this.keyboard.blocked = true
    this.keyboard.clear()
    this.overlay.dispatchEvent(new Event('terralume:clear'))
    this.chat.hidden = false
    byId<HTMLInputElement>('chat-input').focus()
  }

  closeChat() {
    this.chat.hidden = true
    this.keyboard.clear()
    this.keyboard.blocked = false
    byId<HTMLInputElement>('chat-input').blur()
  }

  notice(text: string) {
    this.log(text)
    const node = byId('game-notice')
    node.textContent = text
    node.hidden = false
    clearTimeout(this.noticeTimer)
    this.noticeTimer = setTimeout(() => { node.hidden = true }, 3500)
  }

  whisper(name: string) {
    document.querySelector<HTMLDialogElement>('#feature-dialog')?.close()
    this.openChat()
    const input = byId<HTMLInputElement>('chat-input')
    input.value = `/w ${name} `
    input.focus()
  }

  private appendChat(row: HTMLDivElement) {
    const log = byId('chat-log')
    log.append(row)
    if (log.children.length > 35) log.firstElementChild?.remove()
    log.scrollTop = log.scrollHeight
  }

  log(message: string) {
    const row = document.createElement('div')
    row.textContent = message
    this.appendChat(row)
  }

  chatLine(msg: Chat) {
    const row = document.createElement('div')
    const sender = document.createElement('strong')
    sender.textContent = msg.owner ? `[ADM] ${msg.from}` : msg.vip ? `★ ${msg.from}` : msg.from
    if (msg.owner) sender.className = 'admin-chat'
    else if (msg.vip) sender.className = 'vip-chat'
    if (msg.private) row.append('Privado · ')
    row.append(sender, msg.private ? ` → ${msg.to}: ${msg.text}` : `: ${msg.text}`)
    this.appendChat(row)
  }

  updateHud(you: SelfView, online: number, ping: number | undefined) {
    byId('player-handle').textContent = you.handle
    const hearts = byId('hearts')
    const heartLabel = `${you.hearts} de ${MAX_HEARTS} corações`
    if (hearts.getAttribute('aria-label') !== heartLabel) {
      hearts.setAttribute('aria-label', heartLabel)
      hearts.replaceChildren(...Array.from({ length: MAX_HEARTS }, (_, index) => {
        const heart = document.createElement('span')
        heart.className = index < you.hearts ? 'heart' : 'heart empty'
        return heart
      }))
    }
    byId('balance').textContent = String(you.gralats)
    byId('population').textContent = offlineEdition ? 'Jogo solo' : `${online} online`
    byId('ping').hidden = offlineEdition
    byId('ping').textContent = ping === undefined ? '— ms' : `${Math.round(ping)} ms`
    if (this.lastBalance !== undefined && you.gralats > this.lastBalance) effect('collect')
    this.lastBalance = you.gralats
  }

  debugInfo(vector: Vector, x: number, y: number, direction: string, fps: number, ping: number | undefined) {
    if (!this.debugOn) return
    const unit = normalized(vector.x, vector.y)
    this.debug.dataset.x = String(x)
    this.debug.dataset.y = String(y)
    this.debug.dataset.vx = String(vector.x)
    this.debug.dataset.vy = String(vector.y)
    this.debug.textContent = `Teclas ${[...this.keyboard.pressed].join(' + ') || '—'}
Vetor ${unit.x.toFixed(2)}, ${unit.y.toFixed(2)} · ${direction}
Posição ${x.toFixed(1)}, ${y.toFixed(1)}
${Math.round(fps)} FPS · ${ping === undefined ? '—' : Math.round(ping)} ms`
  }
}
