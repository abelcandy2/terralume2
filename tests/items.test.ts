import { expect, it } from 'vitest'
import { getGuest } from '../server/src/auth/guest.js'
import { createStore } from '../server/src/db.js'
import { createInventory } from '../server/src/features/inventory.js'
import { createFieldItems } from '../server/src/features/item-world.js'
import { createCombat } from '../server/src/features/combat.js'
import { World } from '../server/src/world.js'
import { openSession } from '../server/src/session.js'
import { DEFAULT_RUNTIME } from '../shared/config/game.js'

it('empilha, troca slots, consome bomba/flecha/poção, larga, coleta e expira itens', () => {
  const store = createStore(':memory:')
  const player = openSession(getGuest(store).character,0)
  const inventory = createInventory(store)
  const world = new World({ width:40, height:40, tile:32, blocked:[] },[],store)
  const combat = createCombat(store,() => DEFAULT_RUNTIME)
  const field = createFieldItems(world,inventory,combat)
  const id = player.id
  expect(inventory.view(id).slots.map(s => s.item)).toEqual(['bomb','bow'])
  expect(inventory.equip(id,1,'bow').slots.map(s => s.item)).toEqual(['bow','bomb'])
  field.use(player,1,0)
  expect(inventory.quantity(id,'arrow')).toBe(19)
  expect([...field.projectiles.values()][0].kind).toBe('arrow')
  field.use(player,2,500)
  expect(inventory.quantity(id,'bomb')).toBe(2)
  field.tick(2499,50)
  expect([...field.projectiles.values()][0].kind).toBe('bomb')
  field.tick(2500,50)
  expect([...field.projectiles.values()][0].kind).toBe('blast')
  inventory.equip(id,1,'potion')
  player.hearts = 1
  field.use(player,1,3000)
  expect(player.hearts).toBe(2)
  field.drop(player,'arrow',6,3100)
  expect(inventory.quantity(id,'arrow')).toBe(13)
  expect(field.pick(player,3120)).toBe(true)
  expect(inventory.quantity(id,'arrow')).toBe(19)
  field.drop(player,'potion',2,3200)
  field.tick(63200,50)
  expect(field.pick(player,63200)).toBe(false)
  store.close()
})
