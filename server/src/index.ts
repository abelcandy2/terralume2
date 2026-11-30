import { ConnectionTraffic } from './connection-traffic.js'
import { AdminAccessError, createAdmin, loadRules } from './features/admin.js'
import { adminMarkup } from './features/admin-panel.js'
import type { Runtime } from '../../shared/config/game.js'
import { rankingCommand, mapCommand } from '../../shared/rankings.js'
import { createRankings } from './features/rankings.js'
import { worldMap } from './features/world-map.js'
import { socialCommands } from '../../shared/social.js'
import { createSocial } from './features/social.js'
import { createInventory } from './features/inventory.js'
import { createCombat } from './features/combat.js'
import { createFieldItems } from './features/item-world.js'
import { z } from 'zod'
import { inventoryCommands, profileCommands } from '../../shared/features.js'
import { createProfiles } from './features/profile.js'
import { normalizeEmail } from './auth/email.js'
import { createAuth, smtpMailer } from './auth/email.js'
import { bearer, json, readJson } from './api-http.js'
import { codeRequest, codeVerify } from '../../shared/account.js'
import { createServer, type IncomingMessage } from 'node:http'
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { extname, resolve, sep } from 'node:path'
import { WebSocket, WebSocketServer } from 'ws'
import { MAP_PATH, SAVE_MS, SNAPSHOT_MS, SPAWN, VERSION } from '../../shared/config/index.js'
import { readMap } from '../../shared/map.js'
import { overlapsMap } from '../../shared/movement.js'
import { fromClient, parseMessage, type ServerMessage } from '../../shared/protocol.js'
import { ConnectionLimit } from './auth/guest.js'
import { routeChat } from './chat.js'
import { createStore } from './db.js'
import { applyInput, openSession, selfView, type Session } from './session.js'
import { readSettings } from './settings.js'
import { World } from './world.js'

const port = Number(process.env.PORT ?? 3001)
const { collisionMap, grass } = readMap(JSON.parse(readFileSync(resolve('client/public', '.' + MAP_PATH), 'utf8')))
const store = createStore(process.env.DB_PATH ?? 'data/terralume.sqlite')
const auth = createAuth(store, process.env.OWNER_EMAIL ?? '', smtpMailer(process.env))
const world = new World(collisionMap, grass, store)
let settings = readSettings(process.env.SETTINGS_PATH)
let rules = loadRules(store, settings.game)
world.rules = () => rules
const inventory = createInventory(store)
const rankings = createRankings(store, () => rules)
const combat = createCombat(store, () => rules, (attacker,victim) => rankings.score(attacker,'kills',victim))
world.onMonsterKill = player => { rankings.score(player,'monsters') }
rankings.runMonthly()
let monthlyAt = 0
const field = createFieldItems(world, inventory, combat)
world.combat = combat
world.field = field
const profiles = createProfiles(store, world.players, normalizeEmail(process.env.OWNER_EMAIL ?? ''), () => settings.chatFilter)
process.on('SIGHUP', () => {
  try {
    updateRules()
    console.info('Configuração recarregada.')
  } catch (error) { console.error('Configuração rejeitada:', error) }
})
const social = createSocial(store, world.players, profiles)
const originAllowed = (origin?: string) => !origin || settings.allowedOrigins.includes('*') || settings.allowedOrigins.includes(origin)
const devProxy = process.env.TERRALUME_DEV_PROXY === '1'
const staticDir = resolve('client/dist')
const media: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.woff': 'font/woff',
}
const server = createServer((req, res) => {
  let path: string
  try { path = decodeURIComponent(new URL(req.url ?? '/', 'http://local').pathname) }
  catch { res.writeHead(400).end(); return }
  if (path.startsWith('/api/account/') || path.startsWith('/api/admin/') || path === '/api/game') {
    void accountApi(path, req, res).catch(error => json(res, error instanceof AdminAccessError ? 403 : 400, { error: error instanceof Error ? error.message : 'Pedido inválido.' }))
    return
  }
  if (path === '/status' && req.method === 'GET') {
    const origin = req.headers.origin
    if (origin && originAllowed(origin)) res.setHeader('Access-Control-Allow-Origin', settings.allowedOrigins.includes('*') ? '*' : origin)
    res.setHeader('Vary', 'Origin')
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify({ online: world.players.size, version: VERSION }))
    return
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return }
  const file = resolve(staticDir, '.' + (path === '/' ? '/index.html' : path))
  if (!file.startsWith(staticDir + sep) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404).end(); return }
  res.writeHead(200, { 'Content-Type': media[extname(file)] ?? 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' })
  if (req.method === 'HEAD') res.end()
  else createReadStream(file).on('error', () => res.destroy()).pipe(res)
})

const wss = new WebSocketServer({ noServer: true, maxPayload: 2048 })
const limiter = new ConnectionLimit()
const sessions = new Map<number, { session: Session; socket: WebSocket }>()
const active = new Set<WebSocket>()
const heartbeats = new WeakMap<WebSocket,number>()
const notify = (message: string) => { for (const {socket} of sessions.values()) send(socket,{type:'notice',message}) }
const saveAll = () => { for (const {session} of sessions.values()) store.save(session) }
function updateRules(next?: Runtime) {
  const incoming = readSettings(process.env.SETTINGS_PATH)
  const updated = next ?? loadRules(store,incoming.game)
  if (next) store.db.prepare('INSERT INTO runtime_config VALUES(1,?) ON CONFLICT DO UPDATE SET settings=excluded.settings').run(JSON.stringify(next))
  settings = incoming
  rules = updated
  return rules
}
let serverJob = false
const admin = createAdmin({
  store,world,auth,inventory,ownerEmail:process.env.OWNER_EMAIL ?? '', getRules:()=>rules,updateRules,notify,saveAll,
  kick: (id,code,reason) => sessions.get(id)?.socket.close(code,reason),
  serverAction: (kind,seconds) => {
    if (serverJob) throw new Error('Uma operação já foi programada.')
    serverJob = true
    let left = seconds
    const countdown = () => notify(`Servidor vai ${kind === 'restart' ? 'reiniciar' : 'desligar'} em ${left} s.`)
    countdown()
    const timer = setInterval(() => {
      if (--left > 0) { countdown(); return }
      clearInterval(timer)
      if (kind === 'restart') process.exitCode = 75
      stop()
    },1000)
  },
})
const send = (socket: WebSocket, msg: ServerMessage) => {
  if (socket.readyState === WebSocket.OPEN && socket.bufferedAmount < 128 * 1024) socket.send(JSON.stringify(msg))
}
const ipFor = (req: IncomingMessage) => {
  const addr = req.socket.remoteAddress ?? 'unknown'
  const proxied = req.headers['x-terralume-ip']
  return devProxy && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(addr) && typeof proxied === 'string' ? proxied : addr
}
async function accountApi(path: string, req: IncomingMessage, res: import('node:http').ServerResponse) {
  const origin = req.headers.origin
  if (!originAllowed(origin)) { json(res, 403, { error: 'Origem recusada.' }); return }
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', settings.allowedOrigins.includes('*') ? '*' : origin)
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
    res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS')
    res.setHeader('Vary', 'Origin')
  }
  if (req.method === 'OPTIONS') { res.writeHead(204).end(); return }
  const token = bearer(req)
  const account = auth.accountByToken(token)
  const ip = ipFor(req)
  if (!path.startsWith('/api/admin/') && auth.banned(account?.id, ip)) { json(res, 403, { error: 'Acesso suspenso.' }); return }
  if (path.startsWith('/api/admin/')) {
    const action = path.slice('/api/admin/'.length)
    if (action === 'action' && req.method === 'POST') {
      const payload = await readJson(req,z.unknown()).catch(() => undefined)
      json(res,200,admin.dispatch(token,ip,payload))
      return
    }
    try {
      const owner = admin.owner(token,ip,action === 'ui')
      if (action === 'code' && req.method === 'POST' && token) {
        auth.lockAdmin(token)
        json(res,200,await auth.request(owner.email,ip,owner,'admin'))
      }
      else if (action === 'verify' && req.method === 'POST') {
        const {id,code} = await readJson(req,codeVerify)
        json(res,200,auth.verify(id,code,owner,ip,'admin',false,token))
      } else if (action === 'ui' && req.method === 'GET') json(res,200,{ markup:adminMarkup() })
      else throw new Error('Pedido inválido.')
      admin.audit(`admin_${action}`,owner.characterId,{},true)
    } catch (error) {
      admin.audit('admin_access',account?.characterId,{},false)
      throw error
    }
  } else if (path === '/api/game' && req.method === 'POST') {
    if (!account) { json(res, 401, { error: 'Entre no jogo para continuar.' }); return }
    const command = await readJson(req, z.discriminatedUnion('kind', [...profileCommands,...inventoryCommands,...socialCommands,rankingCommand,mapCommand]))
    const id = account.characterId
    if (command.kind === 'ranking') json(res, 200, rankings.view(id,command.metric,command.period))
    else if (command.kind === 'worldMap') json(res,200,worldMap(id,auth.role(account) === 'owner',world,profiles,social))
    else if (command.kind === 'inventory') json(res, 200, inventory.view(id))
    else if (command.kind === 'equip') json(res, 200, inventory.equip(id, command.slot, command.item))
    else if (command.kind === 'drop') {
      const player = world.players.get(id)
      if (!player) throw new Error('Entre no mapa para largar itens.')
      field.drop(player, command.item, command.quantity, performance.now())
      json(res, 200, inventory.view(id))
    } else if (command.kind === 'profile' || command.kind === 'profileInfo' || command.kind === 'profileLook' || command.kind === 'profileOptions' || command.kind === 'profileReset') {
      json(res, 200, profiles.run(id, command))
    } else json(res, 200, social.run(id, command))
  } else if (path === '/api/account/me' && req.method === 'GET') {
    json(res, 200, { verified: Boolean(account?.verified), owner: auth.role(account) === 'owner' })
  } else if (path === '/api/account/code' && req.method === 'POST') {
    const { email } = await readJson(req, codeRequest)
    json(res, 200, await auth.request(email, ip, account))
  } else if (path === '/api/account/verify' && req.method === 'POST') {
    const { id, code, confirm } = await readJson(req, codeVerify)
    const result = auth.verify(id, code, account, ip, 'identify', confirm)
    if ('token' in result) {
      if (result.previousId) sessions.get(result.previousId)?.socket.close(4000, 'Sessão alterada')
      json(res, 200, { token: result.token })
    } else json(res, 200, result)
  } else if (path === '/api/account/logout' && req.method === 'POST' && token) {
    auth.logout(token)
    if (account) sessions.get(account.characterId)?.socket.close(4000, 'Sessão encerrada')
    json(res, 200, { ok: true })
  } else json(res, 404, { error: 'Rota indisponível.' })
}
server.on('upgrade', (req, socket, head) => {
  const ip = ipFor(req)
  const allowed = req.url === '/ws' && originAllowed(req.headers.origin)
  const pass = allowed && limiter.accept(ip, performance.now())
  if (!pass) {
    const status = allowed ? '429 Too Many Requests' : '403 Forbidden'
    socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`)
    return
  }
  wss.handleUpgrade(req, socket, head, websocket => wss.emit('connection', websocket, req))
})

wss.on('connection', (socket, req) => {
  let session: Session | undefined
  const traffic = new ConnectionTraffic()
  const timeout = setTimeout(() => socket.close(1008, 'Login'), 4500)
  const error = (message: string) => send(socket, { type: 'error', message })
  socket.on('pong', () => {
    active.add(socket)
    const sent = heartbeats.get(socket)
    if (session && sent !== undefined) session.serverPing = Math.round(performance.now()-sent)
  })
  active.add(socket)
  socket.on('error', err => console.warn('WebSocket:', err.message))
  socket.on('message', (buffer, binary) => {
    const now = performance.now()
    if (!traffic.accept(now)) { socket.close(1008, 'Limite de mensagens'); return }
    const msg = binary ? null : parseMessage(fromClient, buffer.toString())
    if (!msg) {
      console.warn('Mensagem inválida ignorada de', ipFor(req))
      if (traffic.malformed(now)) socket.close(1008,'Mensagens inválidas repetidas')
      return
    }
    if (msg.type === 'hello') {
      if (session) return
      clearTimeout(timeout)
      try {
        const guest = auth.gameLogin(msg.token, ipFor(req))
        const previous = sessions.get(guest.character.id)
        if (previous) {
          store.save(previous.session)
          world.remove(previous.session)
          guest.character.x = previous.session.x
          guest.character.y = previous.session.y
          guest.character.hearts = previous.session.hearts
          guest.character.playedMs = previous.session.playedMs
          previous.socket.close(4000, 'Convidado aberto em outra aba')
        }
        if (overlapsMap(guest.character.x, guest.character.y, collisionMap)) Object.assign(guest.character, SPAWN)
        session = openSession(guest.character, now)
        session.ip = ipFor(req)
        session.expiresAt = auth.expiresAt(guest.token)
        session.statusAt = now - 900
        session.owner = auth.role(guest.account) === 'owner'
        session.alignment = profiles.row.get(session.id)?.alignment
        session.cosmetics = profiles.appearance(session.id)
        session.vip = Boolean(profiles.vip(session.id))
        world.players.set(session.id, session)
        sessions.set(session.id, { session, socket })
        send(socket, { type: 'welcome', token: guest.token, you: selfView(session, now) })
        const pending = social.unread(session.id)
        session.unreadPm = pending.pm
        if (pending.pm) setTimeout(() => send(socket, { type: 'notice', message: `Você tem ${pending.pm} mensagens privadas no histórico.` }), 900)
      } catch (err) {
        console.error('Login convidado:', err)
        error(err instanceof Error ? err.message : 'Não foi possível abrir o convidado.')
        socket.close(1011)
      }
      return
    }
    if (!session || sessions.get(session.id)?.socket !== socket) return
    switch (msg.type) {
      case 'input':
        applyInput(session, msg, now, collisionMap)
        world.collect(session, now)
        break
      case 'useSlot':
        try { field.use(session, msg.slot, now) }
        catch (reason) { error(reason instanceof Error ? reason.message : 'Item indisponível.') }
        break
      case 'action':
        world.action(session, msg.action, now)
        break
      case 'chat': {
        if (social.muted(session.id)) { error('Você está mutado.'); break }
        if (/^\s*\/w(?:\s|$)/i.test(msg.text)) {
          try {
            const { target, text } = social.whisper(session, msg.text, now, settings.chatFilter)
            const recipient = sessions.get(target.id)
            const pm = { type: 'chat' as const, id: session.id, from: `${session.name}#${session.id}`, to: target.name.startsWith('player#') ? target.name : `${target.name}#${target.id}`, text, private: true, vip: session.vip, owner: session.owner }
            send(socket, pm)
            if (recipient) send(recipient.socket, pm)
            else send(socket, { type: 'notice', message: 'Mensagem salva para entrega quando o jogador entrar.' })
          } catch (reason) { error(reason instanceof Error ? reason.message : 'Mensagem indisponível.') }
          break
        }
        const routed = routeChat(session, msg.text, world.players.values(), now, settings)
        if ('error' in routed) error(routed.error)
        else {
          for (const player of routed.recipients) {
            const peer = sessions.get(player.id)
            if (peer) send(peer.socket, { ...routed.message, vip: session.vip, owner: session.owner })
          }
        }
        break
      }
      case 'ping': send(socket, { type: 'pong', stamp: msg.stamp }); break
    }
  })
  socket.on('close', () => {
    clearTimeout(timeout)
    active.delete(socket)
    if (!session || sessions.get(session.id)?.socket !== socket) return
    store.save(session)
    world.remove(session)
    sessions.delete(session.id)
  })
})

const tick = setInterval(() => {
  const now = performance.now()
  world.tick(now)
  if (now >= monthlyAt) { rankings.runMonthly(); monthlyAt = now + 15_000 }
  for (const { session, socket } of sessions.values()) {
    if (session.expiresAt && Date.now() >= session.expiresAt) { socket.close(4001,'Sessão expirada'); continue }
    if (now - session.lastSave >= SAVE_MS) {
      store.save(session)
      session.lastSave = now
    }
    if (session.statusAt === undefined || now - session.statusAt >= 2000) {
      session.statusAt = now
      const vip = Boolean(profiles.vip(session.id))
      if (vip !== session.vip) {
        session.vip = vip
        session.cosmetics = profiles.appearance(session.id)
      }
      const awards = rankings.unseen(session.id)
      if (awards.length) {
        for (const row of awards) send(socket, { type:'notice', message: `Prêmio mensal · ${row.tipo} · ${row.period_key}` })
        rankings.markNotified(session.id)
      }
      const counts = social.unread(session.id)
      if (session.unreadPm !== undefined && counts.pm > session.unreadPm) send(socket, { type: 'notice', message: 'Você tem mensagens privadas não lidas.' })
      session.unreadPm = counts.pm
    }
    send(socket, world.snapshot(session, now))
  }
}, SNAPSHOT_MS)
const heartbeat = setInterval(() => {
  limiter.prune(performance.now())
  for (const socket of wss.clients) {
    if (!active.delete(socket)) socket.terminate()
    else { heartbeats.set(socket,performance.now()); socket.ping() }
  }
}, 25_000)

const stop = () => {
  clearInterval(tick)
  clearInterval(heartbeat)
  for (const { session, socket } of sessions.values()) {
    store.save(session)
    world.remove(session)
    socket.terminate()
  }
  sessions.clear()
  for (const socket of wss.clients) socket.terminate()
  wss.close()
  server.close(() => store.close())
}
process.once('SIGINT', stop)
process.once('SIGTERM', stop)
server.listen(port, '0.0.0.0', () => {
  const address = server.address()
  if (address && typeof address === 'object') console.info(`Terralume WS/HTTP em http://localhost:${address.port}`)
})
