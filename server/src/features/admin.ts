import { SPAWN } from '../../../shared/config/index.js'
import { DEFAULT_RUNTIME, runtimeSchema, type Runtime } from '../../../shared/config/game.js'
import { MONSTER_HEARTS } from '../../../shared/config/farm.js'
import { normalizeEmail, type Auth } from '../auth/email.js'
import type { Store } from '../db.js'
import { overlapsMap, type Point } from '../../../shared/movement.js'
import type { World } from '../world.js'
import type { Session } from '../session.js'
import type { Inventory } from './inventory.js'
import { adminCommand, type AdminCommand } from './admin-schema.js'

interface Dependencies {
  store: Store
  world: World
  auth: Auth
  ownerEmail: string
  inventory: Inventory
  getRules: () => Runtime
  updateRules: (next?: Runtime) => Runtime
  notify: (message: string) => void
  kick: (id: number, code: number, reason: string) => void
  saveAll: () => void
  serverAction: (kind: 'shutdown' | 'restart', seconds: number) => void
}
export class AdminAccessError extends Error {}

const success = { ok: true } as const

export function createAdmin(d: Dependencies) {
  const { db } = d.store
  const auditStatement = db.prepare('INSERT INTO admin_logs(action,target,params,created,success) VALUES(?,?,?,?,?)')
  function audit(action: string, target: number | undefined, params: unknown, success: boolean) {
    auditStatement.run(action,target ?? null,JSON.stringify(params ?? {}),Date.now(),Number(success))
  }
  function owner(token: string | undefined, ip: string, unlocked: boolean) {
    const account = d.auth.accountByToken(token)
    if (!token || !account?.email || d.auth.role(account) !== 'owner' || normalizeEmail(d.ownerEmail) !== account.email || d.auth.banned(account.id,ip)) throw new AdminAccessError('Acesso restrito ao dono.')
    if (unlocked && !d.auth.adminUnlocked(token)) throw new AdminAccessError('Confirme um novo código para abrir o painel.')
    return { ...account, email: account.email }
  }
  const active = (id: number) => {
    const player = d.world.players.get(id)
    if (!player) throw new Error('Jogador offline.')
    return player
  }
  function applyPosition(s: Session, point: Point) {
    if (overlapsMap(point.x,point.y,d.world.map,8)) throw new Error('Coordenadas bloqueadas ou fora do mapa.')
    Object.assign(s, { x:point.x, y:point.y, spawnCount:s.spawnCount+1 })
  }
  function enforceTarget(id: number, actor: number) {
    const row = db.prepare<[number],{ id:number; email:string | null }>('SELECT a.id,a.email FROM accounts a JOIN characters c ON a.id=c.account_id WHERE c.id=? AND a.retired=0').get(id)
    if (!row) throw new Error('Jogador indisponível.')
    if (id === actor || row.email === normalizeEmail(d.ownerEmail)) throw new Error('Esta ação não pode ser aplicada ao dono.')
    return row.id
  }
  function perform(id: number, command: AdminCommand) {
    const now = Date.now()
    switch (command.action) {
      case 'players':
        return [...d.world.players.values()].filter(p => p.name.toLowerCase().includes(command.query.toLowerCase()) || String(p.id) === command.query)
          .map(p => ({ id:p.id, nome:p.name, x:Math.round(p.x), y:Math.round(p.y), gralats:p.gralats, ping:p.serverPing ?? null }))
      case 'goto': applyPosition(active(id),active(command.target)); break
      case 'bring': applyPosition(active(command.target),active(id)); break
      case 'teleport': applyPosition(active(id),command); break
      case 'kick':
        enforceTarget(command.target,id)
        active(command.target)
        d.kick(command.target,4003,'Desconectado pela moderação.')
        break
      case 'mute':
        enforceTarget(command.target,id)
        db.prepare('INSERT INTO moderation VALUES(?,?) ON CONFLICT DO UPDATE SET muted=excluded.muted').run(command.target,Number(command.muted))
        break
      case 'ban': {
        const account = enforceTarget(command.target,id)
        const record = active(command.target)
        db.prepare('INSERT INTO bans(account_id,ip,reason,expires) VALUES(?,?,?,?)')
          .run(account,record.ip ?? '',command.reason,now+command.minutes*60_000)
        for (const player of d.world.players.values()) {
          if (player.id === record.id || (record.ip && record.ip === player.ip && !player.owner)) d.kick(player.id,4003,'Acesso suspenso.')
        }
        break
      }
      case 'unban': db.prepare('DELETE FROM bans WHERE id=?').run(command.target); break
      case 'inventory': return d.inventory.view(command.target)
      case 'transactions':
        return db.prepare('SELECT * FROM gralat_transactions WHERE (? IS NULL OR character_id=?) AND (? IS NULL OR motivo=?) ORDER BY id DESC LIMIT 200')
          .all(command.target ?? null,command.target ?? null,command.reason ?? null,command.reason ?? null)
      case 'gralats': {
        const total = d.store.changeGralats(command.target,command.delta,'admin_adjustment',now)
        const player = d.world.players.get(command.target)
        if (player) player.gralats = total
        return { gralats:total }
      }
      case 'items': return { quantidade:d.inventory.change(command.target,command.item,command.delta) }
      case 'clearGround':
        d.world.field?.drops.clear()
        d.world.gems.clear()
        break
      case 'spawn': {
        if (overlapsMap(command.x,command.y,d.world.map,7)) throw new Error('Coordenadas bloqueadas ou fora do mapa.')
        if (d.world.monsters.length + command.count > 100) throw new Error('Limite de monstros atingido.')
        for (let n=0;n<command.count;n++) {
          const x=command.x, y=command.y, home={x,y}
          d.world.monsters.push({ id:d.world.monsters.length, x,y,home,hearts:MONSTER_HEARTS,chasing:false,respawnAt:0,turnAt:0,heading:{x:0,y:0},variant:command.monster })
        }
        break
      }
      case 'respawn':
        if (command.what === 'grass') d.world.cut.clear()
        else for (const m of d.world.monsters) Object.assign(m,m.home,{ hearts:MONSTER_HEARTS,respawnAt:0,chasing:false })
        break
      case 'announce': d.notify(command.text); break
      case 'mode': {
        const admin = active(id)
        if (command.mode === 'speed') admin.speed = command.enabled ? command.speed ?? 1.5 : undefined
        else admin[command.mode] = command.enabled
        if (command.mode === 'noclip' && !admin.noclip && overlapsMap(admin.x,admin.y,d.world.map,8)) applyPosition(admin,SPAWN)
        return { invisible:!!admin.invisible, god:!!admin.god, noclip:!!admin.noclip, speed:admin.speed ?? 1 }
      }
      case 'config': return d.getRules()
      case 'season': return d.updateRules({ ...d.getRules(), season:command.season, snow:command.snow })
      case 'applyConfig': return d.updateRules(command.settings)
      case 'reloadConfig': return d.updateRules()
      case 'newsList': return db.prepare('SELECT * FROM news ORDER BY created DESC LIMIT 200').all()
      case 'newsSave': {
        if (command.target) db.prepare('UPDATE news SET title=?,text=? WHERE id=?').run(command.title,command.text,command.target)
        else db.prepare('INSERT INTO news(title,text,created) VALUES(?,?,?)').run(command.title,command.text,now)
        break
      }
      case 'newsDelete': db.prepare('DELETE FROM news WHERE id=?').run(command.target); break
      case 'feedbackList': return db.prepare('SELECT * FROM feedback ORDER BY created DESC LIMIT 200').all()
      case 'feedbackRead': db.prepare('UPDATE feedback SET read=1 WHERE id=?').run(command.target); break
      case 'feedbackDelete': db.prepare('DELETE FROM feedback WHERE id=?').run(command.target); break
      case 'vipList': return db.prepare('SELECT * FROM vip WHERE expires>? ORDER BY expires').all(now)
      case 'vipSet':
        db.prepare('INSERT INTO vip VALUES(?,?) ON CONFLICT DO UPDATE SET expires=excluded.expires').run(command.target,now + command.minutes*60_000)
        break
      case 'vipRemove': db.prepare('DELETE FROM vip WHERE character_id=?').run(command.target); break
      case 'save': d.saveAll(); break
      case 'server': d.serverAction(command.kind,command.seconds); break
      case 'bans': return db.prepare('SELECT * FROM bans WHERE expires>? ORDER BY expires').all(now)
      case 'logs': return db.prepare('SELECT * FROM admin_logs ORDER BY id DESC LIMIT 200').all()
    }
    return success
  }

  function dispatch(token: string | undefined, ip: string, payload: unknown) {
    const parsed = adminCommand.safeParse(payload)
    const command = parsed.success ? parsed.data : undefined
    const action = command?.action ?? 'invalid'
    const target = command && 'target' in command ? command.target : undefined
    try {
      const account = owner(token,ip,true)
      if (!command) throw new Error(parsed.error?.issues[0]?.message ?? 'Ação inválida.')
      const result = perform(account.characterId,command)
      audit(action,target,command,true)
      return result
    } catch (error) {
      audit(action,target,command ?? {},false)
      throw error
    }
  }
  return { owner, audit, dispatch }
}

export function loadRules(store: Store, fromFile: unknown, timezone = process.env.TZ) {
  const saved = store.db.prepare<[], { settings:string }>('SELECT settings FROM runtime_config WHERE id=1').get()
  const cli = timezone ? { timezone } : {}
  const file = runtimeSchema.partial().parse(fromFile ?? {})
  const data = saved ? JSON.parse(saved.settings) as Partial<Runtime> : {}
  return runtimeSchema.parse({ ...DEFAULT_RUNTIME, ...cli, ...Object.fromEntries(Object.keys(fromFile && typeof fromFile === 'object' ? fromFile : {}).map(key => [key,file[key as keyof Runtime]])), ...data })
}
