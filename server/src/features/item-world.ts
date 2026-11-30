import { DEFAULT_RUNTIME } from '../../../shared/config/game.js'
import { FUSE_MS, GROUND_ITEM_MS, ITEM_COOLDOWN_MS } from '../../../shared/config/items.js'
import { MAX_HEARTS } from '../../../shared/config/index.js'
import type { InventoryView, ItemId, SlotId } from '../../../shared/features.js'
import { facing, overlapsMap, type Point } from '../../../shared/movement.js'
import type { Session } from '../session.js'
import type { World } from '../world.js'
import type { Combat } from './combat.js'

interface FieldItem extends Point { id: number; item: ItemId; kind: 'drop' | 'bomb' | 'arrow' | 'blast'; expires: number }
interface Drop extends FieldItem { kind: 'drop'; quantity: number }
interface Projectile extends FieldItem { kind: 'bomb' | 'arrow' | 'blast'; owner: Session; dx: number; dy: number }
const distance = (a: Point, b: Point) => Math.hypot(a.x-b.x,a.y-b.y)

interface FieldInventory {
  view(id: number): InventoryView
  quantity(id: number, item: ItemId): number
  change(id: number, item: ItemId, delta: number, preserveSlot?: boolean): number
}

export function createFieldItems(world: World, inventory: FieldInventory, combat?: Pick<Combat,'hit'>) {
  const drops = new Map<number, Drop>()
  const projectiles = new Map<number, Projectile>()
  let serial = 0
  function drop(player: Session, item: ItemId, quantity: number, now: number) {
    inventory.change(player.id,item,-quantity)
    const id = ++serial
    drops.set(id, { id, item, quantity, kind:'drop', x: player.x, y: player.y, expires: now + GROUND_ITEM_MS })
  }
  function pick(player: Session, now: number) {
    for (const [id, item] of drops) {
      if (item.expires <= now || distance(item,player) > 33) continue
      inventory.change(player.id,item.item,item.quantity)
      drops.delete(id)
      return true
    }
    return false
  }
  function use(player: Session, slot: SlotId, now: number) {
    if (now - (player.lastItemAt ?? -Infinity) < ITEM_COOLDOWN_MS) return
    const item = inventory.view(player.id).slots.find(entry => entry.slot === slot)?.item
    if (!item) throw new Error('Slot vazio.')
    if (!inventory.quantity(player.id, item)) throw new Error('Item esgotado.')
    if (item === 'potion') {
      if (player.hearts >= MAX_HEARTS) throw new Error('Seus corações já estão cheios.')
      inventory.change(player.id,'potion',-1,true)
      player.hearts++
    } else {
      inventory.change(player.id, item === 'bomb' ? 'bomb' : 'arrow', -1, true)
      const direction = facing(player.direction)
      const id = ++serial
      projectiles.set(id, {
        id, item, owner: player, kind: item === 'bomb' ? 'bomb' : 'arrow',
        x: player.x, y: player.y, dx: direction.x, dy: direction.y,
        expires: now + (item === 'bomb' ? FUSE_MS : 950),
      })
    }
    player.lastItemAt = now
  }
  function tick(now: number, dt: number) {
    for (const [id, item] of drops) if (item.expires <= now) drops.delete(id)
    for (const [id, item] of projectiles) {
      if (item.kind === 'bomb' && now >= item.expires) {
        item.kind = 'blast'
        item.expires = now + 250
        for (const victim of world.players.values()) if (distance(victim,item) <= 72) combat?.hit(item.owner,victim,'bomb',now)
        for (const monster of world.monsters) if (distance(monster,item) <= 72) world.hitMonster(item.owner, monster, world.rules?.().bombDamage ?? DEFAULT_RUNTIME.bombDamage, now)
      } else if (now >= item.expires) projectiles.delete(id)
      else if (item.kind === 'arrow') {
        const steps = Math.ceil(dt / 14)
        for (let step = 0; step < steps; step++) {
          const px = Math.min(7, 350 * dt / 1000 / steps)
          item.x += item.dx * px
          item.y += item.dy * px
          const victim = [...world.players.values()].find(p => p.id !== item.owner.id && !p.invisible && distance(item,p) <= 13)
          const monster = world.monsters.find(m => m.hearts > 0 && distance(item,m) <= 13)
          if (overlapsMap(item.x,item.y,world.map,2)) { projectiles.delete(id); break }
          if (victim && combat?.hit(item.owner,victim,'arrow',now)) { projectiles.delete(id); break }
          if (monster) {
            world.hitMonster(item.owner, monster, world.rules?.().arrowDamage ?? DEFAULT_RUNTIME.arrowDamage, now)
            projectiles.delete(id)
            break
          }
        }
      }
    }
  }
  function view(near: (point: Point) => boolean) {
    return [...drops.values(), ...projectiles.values()].filter(near).map(({ id, kind, item, x, y }) => ({ id, kind, item, x, y }))
  }
  return { drop, pick, use, tick, view, drops, projectiles }
}
export type FieldItems = ReturnType<typeof createFieldItems>
