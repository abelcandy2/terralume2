import { expect, it } from 'vitest'
import { GRALAT_LIFETIME_MS, GRASS_RESPAWN_MS, MONSTER_RESPAWN_MS } from '../shared/config/farm.js'
import { MAX_HEARTS, SPAWN } from '../shared/config/index.js'
import { getGuest } from '../server/src/auth/guest.js'
import { createStore } from '../server/src/db.js'
import { openSession } from '../server/src/session.js'
import { rollGrass, World } from '../server/src/world.js'

function setup() {
  const store = createStore(':memory:')
  const guest = getGuest(store)
  const world = new World(
    { width: 40, height: 40, tile: 32, blocked: [] },
    [{ id: 10, x: 20, y: 22, cutGid: 15 }],
    store,
    () => .25,
  )
  const player = openSession(guest.character, 0)
  world.players.set(player.id, player)
  return { store, guest, player, world }
}

it('valida cooldown de 500 ms e só corta mato no alcance à frente', () => {
  const { store, player, world } = setup()
  player.direction = 'up'
  expect(world.action(player, 'sword', 0)).toBe(true)
  expect(world.cut.size).toBe(0)
  player.direction = 'down'
  expect(world.action(player, 'sword', 499)).toBe(false)
  expect(world.action(player, 'sword', 500)).toBe(true)
  expect(world.cut.has(10)).toBe(true)
  expect(world.gems.size).toBe(1)
  store.close()
})

it('o tufo renasce no prazo de 3,8 s e pode ser cortado novamente', () => {
  const { store, player, world } = setup()
  world.action(player, 'sword', 0)
  world.tick(GRASS_RESPAWN_MS - 1)
  expect(world.cut.has(10)).toBe(true)
  world.tick(GRASS_RESPAWN_MS)
  expect(world.cut.has(10)).toBe(false)
  world.action(player, 'sword', GRASS_RESPAWN_MS)
  expect(world.cut.get(10)).toBe(7600)
  store.close()
})

it('em 50 mil cortes obtém 50% de chance e valores 70/25/5 entre os drops', () => {
  let seed = 932105
  const random = () => { seed = (Math.imul(1664525, seed) + 1013904223) >>> 0; return seed / 2 ** 32 }
  const results: Record<number, number> = { 0: 0, 1: 0, 5: 0, 10: 0 }
  for (let i = 0; i < 50_000; i++) results[rollGrass(random)]++
  const total = 50_000 - results[0]
  expect(total / 50_000).toBeCloseTo(.50, 2)
  for (const [value, share] of [[1, .7], [5, .25], [10, .05]] as const) {
    expect(Math.abs(results[value] / total - share)).toBeLessThan(.012)
  }
})

it('expira em 10 s inclusive se houver contato exatamente no prazo', () => {
  const { store, player, world } = setup()
  world.action(player, 'sword', 0)
  world.tick(GRALAT_LIFETIME_MS - 1)
  expect(world.gems.size).toBe(1)
  player.y += 32
  world.tick(GRALAT_LIFETIME_MS)
  expect(world.gems.size).toBe(0)
  expect(player.gralats).toBe(0)
  store.close()
})

it('coleta ao contato uma única vez e registra o motivo e o saldo no SQLite', () => {
  const { store, player, world, guest } = setup()
  world.action(player, 'sword', 0)
  world.collect(player, 500)
  expect(player.gralats).toBe(0)
  player.y += 18
  world.collect(player, 501)
  world.collect(player, 502)
  expect(player.gralats).toBe(1)
  expect(store.getCharacter(guest.token)?.gralats).toBe(1)
  expect(store.db.prepare('SELECT character_id, valor, motivo, data FROM gralat_transactions').all()).toEqual([
    { character_id: player.id, valor: 1, motivo: 'grass_drop', data: expect.any(Number) },
  ])
  expect(() => store.changeGralats(player.id, -2, 'grass_drop', 0)).toThrow()
  expect(store.getCharacter(guest.token)?.gralats).toBe(1)
  store.close()
})

it('seis monstros, queda de 5 a 15, stats e renascimento em 15 s', () => {
  const { store, player, world } = setup()
  expect(world.monsters).toHaveLength(6)
  const m = world.monsters[0]
  Object.assign(m, { x: player.x, y: player.y + 29 })
  world.action(player, 'sword', 10)
  world.action(player, 'sword', 510)
  expect(m.hearts).toBe(0)
  expect([...world.gems.values()].find(gem => gem.reason === 'monster_drop')?.value).toBe(7)
  expect(store.db.prepare('SELECT baddy_kills, baddy_streak FROM character_stats').get()).toEqual({ baddy_kills: 1, baddy_streak: 1 })
  world.tick(510 + MONSTER_RESPAWN_MS - 1)
  expect(m.hearts).toBe(0)
  world.tick(510 + MONSTER_RESPAWN_MS)
  expect(m.hearts).toBe(2)
  store.close()
})

it('dano de contato no máximo uma vez por segundo e retorno ao ponto inicial', () => {
  const { store, player, world } = setup()
  store.kill(player.id)
  player.x -= 128
  Object.assign(world.monsters[0], { x: player.x, y: player.y })
  world.tick(0)
  expect(player.hearts).toBe(2)
  world.tick(999)
  expect(player.hearts).toBe(2)
  world.tick(1000)
  expect(player.hearts).toBe(1)
  world.tick(2000)
  expect(player).toMatchObject({ ...SPAWN, hearts: MAX_HEARTS, spawnCount: 1 })
  expect(store.db.prepare('SELECT baddy_streak FROM character_stats').get()).toEqual({ baddy_streak: 0 })
  store.close()
})

it('a luva carrega e empurra caixas, e abraçar não reduz vida', () => {
  const { store, player, world } = setup()
  const crate = world.crates[0]
  Object.assign(crate, { x: player.x, y: player.y + 29 })
  expect(world.action(player, 'glove', 0)).toBe(true)
  expect(crate.carrier).toBe(player.id)
  world.action(player, 'glove', 350)
  expect(crate).toMatchObject({ carrier: null, y: player.y + 36 })
  const friend = openSession({ ...getGuest(store).character, x: player.x, y: player.y + 19 }, 0)
  world.players.set(friend.id, friend)
  world.action(player, 'glove', 700)
  expect(player.action).toBe('hug')
  expect(friend.hearts).toBe(MAX_HEARTS)
  store.close()
})
