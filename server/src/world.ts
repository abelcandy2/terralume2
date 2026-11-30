import type { Combat } from './features/combat.js'
import type { FieldItems } from './features/item-world.js'
import type { Runtime } from '../../shared/config/game.js'
import { MAX_HEARTS, SPAWN, SWORD_MS, SWORD_REACH, VIEW_RADIUS } from '../../shared/config/index.js'
import {
  GRALAT_CONTACT_RADIUS, GRALAT_LIFETIME_MS, GRASS_DROP_CHANCE, GRASS_RESPAWN_MS, GRASS_VALUES,
  MONSTER_AGGRO, MONSTER_CONTACT_MS, MONSTER_COUNT, MONSTER_HEARTS, MONSTER_MAX_GRALAT, MONSTER_MIN_GRALAT, MONSTER_RESPAWN_MS, MONSTER_SPEED,
} from '../../shared/config/farm.js'
import type { CollisionMap, GrassTile } from '../../shared/map.js'
import { facing, normalized, overlapsMap, type Point } from '../../shared/movement.js'
import type { Snapshot } from '../../shared/protocol.js'
import type { GralatReason } from './db.js'
import { playerView, selfView, type Session } from './session.js'

interface WorldStore {
  changeGralats(id: number, amount: number, reason: GralatReason, now: number): number
  kill(id: number): void
  resetStreak(id: number): void
}
interface Gem extends Point { id: number; value: number; expires: number; reason: GralatReason }
interface Monster extends Point {
  variant?: 'slime' | 'floresta'
  id: number; home: Point; hearts: number; chasing: boolean
  respawnAt: number; turnAt: number; heading: Point
}
interface Crate extends Point { id: number; carrier: number | null }
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

export function rollGrass(random = Math.random, chance = GRASS_DROP_CHANCE, values: readonly { value:number; probability:number }[] = GRASS_VALUES) {
  if (random() >= chance) return 0
  let sample = random()
  for (const { value, probability } of values) {
    sample -= probability
    if (sample < 0) return value
  }
  return values[values.length - 1].value
}

export function inFront(s: Session, target: Point, reach: number) {
  const dx = target.x - s.x, dy = target.y - s.y
  const length = Math.hypot(dx, dy)
  const vector = facing(s.direction)
  return length <= reach && (length < 10 || dx * vector.x + dy * vector.y >= length * .2)
}

export class World {
  readonly players = new Map<number, Session>()
  readonly cut = new Map<number, number>()
  readonly gems = new Map<number, Gem>()
  readonly monsters: Monster[]
  readonly crates: Crate[]
  combat?: Combat
  field?: FieldItems
  rules?: () => Runtime
  onMonsterKill?: (player: Session) => void
  private nextGem = 0
  private readonly grass: (GrassTile & { center: Point })[]
  private tickAt?: number

  constructor(
    readonly map: CollisionMap, grass: readonly GrassTile[],
    private readonly store: WorldStore,
    private readonly random = Math.random,
  ) {
    const center = (x: number, y: number) => ({ x: (x + .5) * map.tile, y: (y + .5) * map.tile })
    this.grass = grass.map(tile => ({ ...tile, center: center(tile.x, tile.y) }))
    const homes = [[7, 21], [18, 31], [18, 10], [34, 21], [28, 8], [35, 34]]
    this.monsters = homes.slice(0, MONSTER_COUNT).map(([x, y], id) => {
      const home = center(x, y)
      return { ...home, id, home, hearts: MONSTER_HEARTS, chasing: false, respawnAt: 0, turnAt: 0, heading: { x: 0, y: 0 } }
    })
    this.crates = [[16, 21], [24, 23], [12,9]].map(([x, y], id) => ({ ...center(x, y), id, carrier: null }))
  }

  private spawnGem(at: Point, value: number, reason: GralatReason, now: number) {
    const id = ++this.nextGem
    this.gems.set(id, { x: at.x, y: at.y, id, value, reason, expires: now + GRALAT_LIFETIME_MS })
  }

  private sword(s: Session, now: number) {
    if (now - s.lastSwordAt < SWORD_MS) return false
    s.lastSwordAt = now
    s.action = 'sword'
    s.actionUntil = now + 220
    for (const tuft of this.grass) {
      if ((this.cut.get(tuft.id) ?? 0) > now || !inFront(s, tuft.center, SWORD_REACH)) continue
      this.cut.set(tuft.id, now + (this.rules?.().grassRespawnMs ?? GRASS_RESPAWN_MS))
      const gralat = rollGrass(this.random, this.rules?.().grassChance, this.rules?.().grassValues)
      if (gralat) this.spawnGem(tuft.center, gralat, 'grass_drop', now)
    }
    const config = this.rules?.()
    for (const m of this.monsters) if (inFront(s,m,SWORD_REACH)) this.hitMonster(s,m,config?.swordDamage ?? 1,now)
    for (const victim of this.players.values()) if (inFront(s,victim,SWORD_REACH)) this.combat?.hit(s,victim,'sword',now)
    return true
  }

  hitMonster(s: Session, monster: Monster, damage: number, now: number) {
    if (!monster.hearts) return
    monster.hearts = Math.max(0, monster.hearts - damage)
    if (monster.hearts) return
    monster.respawnAt = now + (this.rules?.().monsterRespawnMs ?? MONSTER_RESPAWN_MS)
    if (!(s.owner && (s.god || s.invisible || s.noclip || s.speed))) {
      this.store.kill(s.id)
      this.onMonsterKill?.(s)
    }
    const value = MONSTER_MIN_GRALAT + Math.floor(this.random() * (MONSTER_MAX_GRALAT - MONSTER_MIN_GRALAT + 1))
    this.spawnGem(monster, value, 'monster_drop', now)
  }

  private glove(s: Session, now: number) {
    if (now - s.lastGloveAt < 350) return false
    s.lastGloveAt = now
    if (this.field?.pick(s, now)) { s.action = 'glove'; s.actionUntil = now + 280; return true }
    const carried = this.crates.find(c => c.carrier === s.id)
    const other = [...this.players.values()].find(p => p.id !== s.id && inFront(s, p, 30))
    s.action = other && !carried ? 'hug' : 'glove'
    s.actionUntil = now + 280
    if (carried) {
      const front = facing(s.direction)
      for (const reach of [36, 22, 0]) {
        const x = s.x + front.x * reach, y = s.y + front.y * reach
        if (overlapsMap(x, y, this.map, 7)) continue
        Object.assign(carried, { x, y, carrier: null })
        break
      }
    } else if (!other) {
      const crate = this.crates.find(c => c.carrier === null && inFront(s, c, 34))
      if (crate) crate.carrier = s.id
    }
    return true
  }

  action(s: Session, action: 'sword' | 'glove', now: number) {
    return action === 'sword' ? this.sword(s, now) : this.glove(s, now)
  }

  remove(s: Session) {
    for (const crate of this.crates) if (crate.carrier === s.id) Object.assign(crate, { x: s.x, y: s.y, carrier: null })
    this.players.delete(s.id)
  }

  collect(s: Session, now: number) {
    for (const [id, gem] of this.gems) {
      if (gem.expires <= now || distance(gem, s) > GRALAT_CONTACT_RADIUS) continue
      s.gralats = this.store.changeGralats(s.id, gem.value, gem.reason, Date.now())
      this.gems.delete(id)
    }
  }

  tick(now: number) {
    const dt = Math.min(100, Math.max(0, now - (this.tickAt ?? now)))
    this.tickAt = now
    this.field?.tick(now, dt)
    for (const [id, until] of this.cut) if (until <= now) this.cut.delete(id)
    for (const [id, gem] of this.gems) if (gem.expires <= now) this.gems.delete(id)
    for (const s of this.players.values()) {
      this.combat?.tick(s, now)
      s.playedMs += dt
      this.collect(s, now)
    }
    for (const crate of this.crates) {
      const carrier = crate.carrier === null ? undefined : this.players.get(crate.carrier)
      if (carrier) Object.assign(crate, { x: carrier.x, y: carrier.y })
    }
    for (const m of this.monsters) {
      if (!m.hearts) {
        if (now < m.respawnAt) continue
        Object.assign(m, m.home, { hearts: MONSTER_HEARTS, turnAt: now, chasing: false })
      }
      let nearest: Session | undefined
      let range = MONSTER_AGGRO
      for (const s of this.players.values()) {
        if (s.invisible) continue
        const d = distance(s, m)
        if (d < range) { nearest = s; range = d }
        if (d <= 20 && !s.god && now >= (s.protectedUntil ?? 0) && now - s.lastHitAt >= MONSTER_CONTACT_MS) {
          s.lastHitAt = now
          s.hearts -= this.rules?.().monsterDamage ?? 1
          if (s.hearts <= 0 && this.combat) this.combat.respawn(s,now)
          else if (s.hearts <= 0) {
            this.store.resetStreak(s.id)
            Object.assign(s, SPAWN, { hearts: MAX_HEARTS, direction: 'down', lastMoveAt: -Infinity, actionUntil: 0 })
            s.spawnCount++
          }
        }
      }
      m.chasing = Boolean(nearest)
      if (nearest) m.heading = normalized(nearest.x - m.x, nearest.y - m.y)
      else if (m.turnAt <= now) {
        const angle = this.random() * Math.PI * 2
        m.heading = distance(m, m.home) > 158
          ? normalized(m.home.x - m.x, m.home.y - m.y)
          : { x: Math.cos(angle), y: Math.sin(angle) }
        m.turnAt = now + 550 + this.random() * 1250
      }
      const step = MONSTER_SPEED * (nearest ? 1.45 : .6) * dt / 1000
      const x = m.x + m.heading.x * step, y = m.y + m.heading.y * step
      if (!overlapsMap(x, m.y, this.map, 7)) m.x = x
      if (!overlapsMap(m.x, y, this.map, 7)) m.y = y
    }
  }

  snapshot(s: Session, now: number): Snapshot {
    const near = (p: Point) => distance(s, p) <= VIEW_RADIUS
    return {
      type: 'snapshot', time: now, online: this.players.size, you: selfView(s, now),
      players: [...this.players.values()].filter(p => p.id !== s.id && (!p.invisible || s.owner) && near(p)).map(p => playerView(p, now)),
      grass: this.grass.filter(t => this.cut.has(t.id) && near(t.center)).map(t => t.id),
      monsters: this.monsters.filter(m => m.hearts && near(m)).map(({ id, x, y, hearts, chasing, variant }) => ({ id, x, y, hearts, chasing, variant })),
      gems: [...this.gems.values()].filter(near).map(({ id, x, y, value }) => ({ id, x, y, value })),
      crates: this.crates.filter(near), items: this.field?.view(near),
      season: this.rules?.().season, snow: this.rules?.().snow,
    }
  }
}
