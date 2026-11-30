import { fromServer, parseMessage, statusSchema, tokenSchema, type ClientMessage, type ServerMessage, type Welcome } from '../../shared/protocol.js'

export const TOKEN_KEY = 'terralume.guest'
export const url = (path: string) => {
  const base = import.meta.env.VITE_SERVER_HTTP || location.origin
  return new URL(path, base)
}
const latency = Math.max(0, Math.min(1000, Number(new URLSearchParams(location.search).get('latency')) || 0)) / 2

export async function getStatus() {
  const response = await fetch(url('/status'), { signal: AbortSignal.timeout(3000), cache: 'no-store' })
  if (!response.ok) throw new Error('Servidor offline')
  return statusSchema.parse(await response.json())
}

export interface GameTransport {
  onMessage?: (msg: ServerMessage) => void
  onClosed?: (event: CloseEvent) => void
  connect(phase: (phase: 'character') => void): Promise<Welcome>
  send(msg: ClientMessage): void
  close(): void
}

export class Network implements GameTransport {
  private socket?: WebSocket
  onMessage?: (msg: ServerMessage) => void
  onClosed?: (event: CloseEvent) => void
  private readonly timers = new Set<ReturnType<typeof setTimeout>>()

  private deliver(callback: () => void) {
    if (!latency) { callback(); return }
    const timer = setTimeout(() => {
      this.timers.delete(timer)
      callback()
    }, latency)
    this.timers.add(timer)
  }

  connect(phase: (phase: 'character') => void): Promise<Welcome> {
    const address = url('/ws')
    address.protocol = address.protocol === 'https:' ? 'wss:' : 'ws:'
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(address)
      this.socket = socket
      let loggedIn = false
      const timeout = setTimeout(() => {
        reject(new Error('O servidor demorou a responder.'))
        this.close()
      }, 5500 + latency * 2)
      socket.onopen = () => {
        phase('character')
        let token: string | undefined
        try {
          const stored = tokenSchema.safeParse(localStorage.getItem(TOKEN_KEY))
          if (stored.success) token = stored.data
        } catch { /* armazenamento indisponível */ }
        this.send({ type: 'hello', token })
      }
      socket.onmessage = event => {
        const msg = typeof event.data === 'string' ? parseMessage(fromServer, event.data) : null
        if (!msg) { console.warn('Mensagem inválida do servidor ignorada.'); return }
        this.deliver(() => {
          if (msg.type === 'welcome') {
            loggedIn = true
            clearTimeout(timeout)
            try { localStorage.setItem(TOKEN_KEY, msg.token) } catch { /* convidado da sessão */ }
            resolve(msg)
          } else if (msg.type === 'error' && !loggedIn) {
            clearTimeout(timeout)
            reject(new Error(msg.message))
          } else this.onMessage?.(msg)
        })
      }
      socket.onclose = event => {
        clearTimeout(timeout)
        this.clearTimers()
        if (!loggedIn) reject(new Error('Servidor indisponível. Verifique a conexão e tente novamente.'))
        else this.onClosed?.(event)
      }
      socket.onerror = () => {
        if (!loggedIn) reject(new Error('Não foi possível conectar ao servidor.'))
      }
    })
  }

  send(msg: ClientMessage) {
    const socket = this.socket
    this.deliver(() => {
      if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(msg))
    })
  }

  private clearTimers() {
    for (const timer of this.timers) clearTimeout(timer)
    this.timers.clear()
  }

  close() {
    this.clearTimers()
    if (this.socket) {
      this.socket.onclose = null
      this.socket.close()
      this.socket = undefined
    }
  }
}
