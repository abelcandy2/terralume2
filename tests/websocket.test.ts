import { spawn } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { expect, it } from 'vitest'
import { fromServer, parseMessage, type ClientMessage, type ServerMessage, type Snapshot } from '../shared/protocol.js'

type Message<Type extends ServerMessage['type']> = Extract<ServerMessage, { type: Type }>

class Peer {
  readonly messages: ServerMessage[] = []
  readonly socket: WebSocket
  constructor(url: string) {
    this.socket = new WebSocket(url)
    this.socket.on('message', (raw, binary) => {
      const msg = binary ? null : parseMessage(fromServer, String(raw))
      if (msg) this.messages.push(msg)
    })
    this.socket.on('error', () => undefined)
  }

  send(msg: ClientMessage) { this.socket.send(JSON.stringify(msg)) }

  async next<Type extends ServerMessage['type']>(type: Type, match: (msg: Message<Type>) => boolean = () => true): Promise<Message<Type>> {
    for (let n = 0; n < 140; n++) {
      const index = this.messages.findIndex(msg => msg.type === type && match(msg as Message<Type>))
      if (index !== -1) return this.messages.splice(index, 1)[0] as Message<Type>
      await wait(12)
    }
    throw new Error(`Mensagem ${type} não recebida`)
  }

  async close() {
    if (this.socket.readyState === WebSocket.CLOSED) return
    const event = once(this.socket, 'close')
    this.socket.close()
    await event
  }
}

it('integra dois convidados pelo WebSocket, chat, CORS e reconexão com posição salva', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'terralume-ws-'))
  const settings = join(dir, 'settings.json')
  await writeFile(settings, JSON.stringify({ allowedOrigins: ['https://vilarejo.test'] }))
  const server = spawn(process.execPath, ['--import', 'tsx', 'server/src/index.ts'], {
    env: { ...process.env, PORT: '0', DB_PATH: join(dir, 'world.sqlite'), SETTINGS_PATH: settings },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let log = ''
  const record = (data: Buffer) => { log += String(data) }
  server.stdout.on('data', record)
  server.stderr.on('data', record)
  const peers: Peer[] = []
  try {
    let base: string | undefined
    for (let attempt = 0; attempt < 120; attempt++) {
      base = log.match(/http:\/\/localhost:(\d+)/)?.[1]
      if (base) break
      await wait(25)
    }
    if (!base) throw new Error(log || 'Servidor indisponível')
    const url = `ws://127.0.0.1:${base}/ws`
    const open = async (token?: string) => {
      const peer = new Peer(url)
      peers.push(peer)
      await once(peer.socket, 'open')
      peer.send({ type: 'hello', token })
      return { peer, welcome: await peer.next('welcome') }
    }
    const a = await open()
    const b = await open()
    const status = await fetch(`http://127.0.0.1:${base}/status`, { headers: { Origin: 'https://vilarejo.test' } })
    expect(status.headers.get('Access-Control-Allow-Origin')).toBe('https://vilarejo.test')
    expect(await status.json()).toMatchObject({ online: 2, version: expect.any(String) })
    expect(a.welcome.you.name).toBe('player')
    expect(a.welcome.you.id).not.toBe(b.welcome.you.id)
    expect((await b.peer.next('snapshot')).players[0].id).toBe(a.welcome.you.id)

    a.peer.socket.send('{"type":"input","seq":999,"x":5}')
    await wait(65)
    a.peer.send({ type: 'input', seq: 1, x: 1, y: -1, axis: 'y', dtMs: 50 })
    const moved = await a.peer.next('snapshot', (s: Snapshot) => s.you.lastSeq === 1)
    expect(moved.you.x - a.welcome.you.x).toBeCloseTo(a.welcome.you.y - moved.you.y)
    expect(moved.you.x).toBeGreaterThan(a.welcome.you.x)
    expect((await b.peer.next('snapshot', s => s.players.some(p => p.x === moved.you.x))).players).toHaveLength(1)

    a.peer.send({ type: 'chat', text: 'Olá, vilarejo!' })
    expect(await b.peer.next('chat')).toMatchObject({ from: a.welcome.you.handle, text: 'Olá, vilarejo!', private: false })
    b.peer.send({ type: 'chat', text: `/w ${a.welcome.you.handle} Oi!` })
    expect(await a.peer.next('chat', msg => msg.private)).toMatchObject({ to: a.welcome.you.handle, text: 'Oi!' })

    await a.peer.close()
    await b.peer.next('snapshot', s => s.online === 1)
    const rejoined = await open(a.welcome.token)
    expect(rejoined.welcome.you).toMatchObject({ id: a.welcome.you.id, x: moved.you.x, y: moved.you.y })
    expect(log).toContain('Mensagem inválida ignorada')
  } finally {
    await Promise.all(peers.map(peer => peer.close()))
    if (server.exitCode === null) {
      const closed = once(server, 'exit')
      server.kill('SIGTERM')
      await closed
    }
    await rm(dir, { recursive: true, force: true })
  }
}, 12_000)
