import { z } from 'zod'
import { COLORS, MAX_HEARTS, SPAWN } from '../../../shared/config/index.js'
import { COSMETICS } from '../../../shared/config/profile.js'
import { DEFAULT_RUNTIME } from '../../../shared/config/game.js'
import { ALIGNMENT_INITIAL } from '../../../shared/config/alignment.js'
import {
  colors, cosmetics, DEFAULT_PREFERENCES, info, inventoryCommands, inventoryView, preferences,
  profileCommands, stats, type InventoryView, type ItemId, type ProfileView, type SlotId,
} from '../../../shared/features.js'
import type { readMap } from '../../../shared/map.js'
import { mapCommand } from '../../../shared/rankings.js'
import { overlapsMap } from '../../../shared/movement.js'
import { fromClient, type ClientMessage, type ServerMessage } from '../../../shared/protocol.js'
import { createFieldItems } from '../../../server/src/features/item-world.js'
import { applyInput, openSession, selfView } from '../../../server/src/session.js'
import { World } from '../../../server/src/world.js'

const saveSchema = z.object({
  version: z.literal(1),
  x: z.number(), y: z.number(), hearts: z.number().int().min(1).max(MAX_HEARTS),
  gralats: z.number().int().nonnegative(), playedMs: z.number().nonnegative(),
  optionsStored: z.boolean(), options: preferences, info, colors, cosmetics, stats, inventory: inventoryView,
})
type Save = z.infer<typeof saveSchema>
export const SOLO_SAVE_KEY = 'terralume.offline.save.v1'
const playerId = 1
const commandSchema = z.discriminatedUnion('kind',[...profileCommands, ...inventoryCommands, mapCommand])

function initialSave(): Save {
  return {
    version: 1, ...SPAWN, hearts: MAX_HEARTS, gralats: 0, playedMs: 0,
    info: { name: 'Viajante', country: '', language: 'Português', timezone:'America/Sao_Paulo', gender: '', birthday:'', bio:'' },
    options: { ...DEFAULT_PREFERENCES }, optionsStored: false, colors: { ...COLORS },
    cosmetics: cosmetics.parse(Object.fromEntries(COSMETICS.map(name => [name, 0]))),
    stats: { kills:0, kill_streak:0, baddy_kills:0, baddy_streak:0, spar_wins:0, spar_losses:0, spar_streak:0, carnival_wins:0, ctf_wins:0 },
    inventory: {
      items: [{ item:'bomb', quantity:3 },{ item:'bow', quantity:1 },{ item:'arrow', quantity:20 },{ item:'potion', quantity:3 }],
      slots: [{ slot:1, item:'bomb' },{ slot:2, item:'bow' }],
    },
  }
}

export function createSoloGame(map: ReturnType<typeof readMap>, storage: Pick<Storage,'getItem'|'setItem'>, now: number) {
  const raw = storage.getItem(SOLO_SAVE_KEY)
  let data: Save
  try { data = raw === null ? initialSave() : saveSchema.parse(JSON.parse(raw)) }
  catch { throw new Error('O progresso local não pôde ser lido. Seus dados foram preservados.') }
  const player = openSession({ ...data, id:playerId, name:data.info.name }, now)
  if (overlapsMap(player.x,player.y,map.collisionMap)) Object.assign(player,SPAWN)
  player.cosmetics = data.cosmetics
  player.alignment = ALIGNMENT_INITIAL
  let saved = raw ?? ''
  function save() {
    data = { ...data, x:player.x, y:player.y, hearts:player.hearts,
      gralats:player.gralats, playedMs:player.playedMs, colors:player.colors }
    const next = JSON.stringify(data)
    if (next !== saved) { storage.setItem(SOLO_SAVE_KEY,next); saved=next }
  }
  const get = (item: ItemId) => data.inventory.items.find(row => row.item === item)
  const inventory = {
    view: () => data.inventory,
    quantity: (_id: number, item: ItemId) => get(item)?.quantity ?? 0,
    change: (_id: number, item: ItemId, delta: number, preserveSlot = false) => {
      const row = get(item)
      const quantity = (row?.quantity ?? 0) + delta
      if (quantity < 0 || quantity > 9999) throw new Error('Quantidade indisponível.')
      if (row) row.quantity = quantity
      else if (quantity) data.inventory.items.push({item,quantity})
      if (!quantity) {
        data.inventory.items = data.inventory.items.filter(row => row.quantity > 0)
        if (!preserveSlot) for (const slot of data.inventory.slots) if (slot.item === item) slot.item = null
      }
      return quantity
    },
  }
  const world = new World(map.collisionMap,map.grass,{
    changeGralats: (_id,delta) => player.gralats + delta,
    kill: () => { data.stats.baddy_kills++; data.stats.baddy_streak++ },
    resetStreak: () => { data.stats.baddy_streak = 0 },
  })
  world.players.set(playerId,player)
  world.rules = () => ({ ...DEFAULT_RUNTIME, pvp_enabled:false })
  const field = createFieldItems(world,inventory)
  world.field = field

  function profile(): ProfileView {
    return { ...data.info, id:playerId, own:true, owner:false, online:false,
      gralats:player.gralats, time:Math.floor(player.playedMs/1000), alignment:player.alignment ?? ALIGNMENT_INITIAL,
      stats:data.stats, awards:[], cosmetics:data.cosmetics, colors:player.colors,
      options:data.options, optionsStored:data.optionsStored }
  }
  function equip(slot: SlotId, item: NonNullable<InventoryView['slots'][number]['item']>) {
    if (!inventory.quantity(playerId,item)) throw new Error('Item indisponível.')
    const current = data.inventory.slots.find(row => row.slot === slot)
    if (!current) throw new Error('Slot indisponível.')
    const other = data.inventory.slots.find(row => row.slot !== slot && row.item === item)
    if (other) other.item = current.item
    current.item = item
  }
  function request(path: string, body: object | undefined, now: number): unknown {
    if (path !== '/api/game') throw new Error('Este recurso pertence à edição online.')
    const cmd = commandSchema.parse(body)
    switch (cmd.kind) {
      case 'profile': return profile()
      case 'worldMap': return {
        width:world.map.width*world.map.tile, height:world.map.height*world.map.tile,
        points:[{ id:playerId, name:player.name, x:player.x, y:player.y, friend:false, self:true }],
      }
      case 'profileInfo':
        data.info=cmd.info
        player.name=cmd.info.name
        break
      case 'profileReset': data.info.name=player.name='player'; break
      case 'profileOptions': data.options=cmd.options; data.optionsStored=true; break
      case 'profileLook':
        if (cmd.cosmetics.Hat === 4 || cmd.cosmetics.Accessory === 4) throw new Error('Escolha um cosmético local.')
        data.cosmetics=player.cosmetics=cmd.cosmetics
        player.colors=cmd.colors
        break
      case 'inventory': return inventory.view()
      case 'equip': equip(cmd.slot,cmd.item); save(); return inventory.view()
      case 'drop': field.drop(player,cmd.item,cmd.quantity,now); save(); return inventory.view()
    }
    save()
    return profile()
  }

  function send(input: ClientMessage, now: number): ServerMessage | undefined {
    const msg = fromClient.parse(input)
    switch (msg.type) {
      case 'input': applyInput(player,msg,now,map.collisionMap); world.collect(player,now); break
      case 'action': world.action(player,msg.action,now); break
      case 'useSlot': field.use(player,msg.slot,now); save(); break
    }
    return undefined
  }
  return { save, request, send, you: () => selfView(player,now),
    tick: (now: number) => { world.tick(now); return world.snapshot(player,now) } }
}
