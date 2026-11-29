import { expect, it } from 'vitest'
import { ConnectionLimit, getGuest } from '../server/src/auth/guest.js'
import { routeChat } from '../server/src/chat.js'
import { createStore } from '../server/src/db.js'
import { applyInput, openSession } from '../server/src/session.js'
import { readSettings } from '../server/src/settings.js'
import { fromClient, parseMessage } from '../shared/protocol.js'

it('limita upgrades por IP e libera depois de um minuto', () => {
  const limit = new ConnectionLimit()
  for (let i = 0; i < 5; i++) expect(limit.accept('pc', i)).toBe(true)
  expect(limit.accept('pc', 10)).toBe(false)
  expect(limit.accept('tablet', 10)).toBe(true)
  expect(limit.accept('pc', 60_000)).toBe(true)
})
it('recupera o mesmo personagem e sua posição pelo token', () => {
  const store = createStore(':memory:')
  const guest = getGuest(store)
  store.save({ ...guest.character, x: 400, y: 410 })
  expect(getGuest(store, guest.token).character).toMatchObject({ id: guest.character.id, name: 'player', x: 400, y: 410 })
  store.close()
})
it('valida JSON e duração e limita tempo e sequências duplicadas', () => {
  const store = createStore(':memory:')
  const s = openSession(getGuest(store).character, 100)
  const map = { tile: 32, width: 40, height: 40, blocked: [] }
  const start = s.x
  for (let i = 1; i < 25; i++) applyInput(s, { x: 1, y: 0, seq: i, dtMs: 50, axis: 'x' }, 100, map)
  expect(s.x - start).toBeCloseTo(2.88)
  applyInput(s, { x: 1, y: 0, seq: 2, dtMs: 50, axis: 'x' }, 1000, map)
  expect(s.x - start).toBeCloseTo(2.88)
  expect(parseMessage(fromClient, '{"type":"input","x":100}')).toBeNull()
  expect(parseMessage(fromClient, 'oops')).toBeNull()
  store.close()
})
it('limita o chat, aplica filtro e separa chat local e privado', () => {
  const store = createStore(':memory:')
  const a = openSession(getGuest(store).character, 0)
  const b = openSession(getGuest(store).character, 0)
  const c = openSession({ ...getGuest(store).character, x: 60 }, 0)
  const players = [a, b, c], settings = readSettings()
  expect(routeChat(a, 'olá MERDÁ', players, 0, settings)).toMatchObject({ recipients: [a, b], message: { text: 'olá *****', private: false } })
  expect(routeChat(a, 'cedo', players, 999, settings)).toMatchObject({ error: expect.stringContaining('segundo') })
  expect(routeChat(a, 'x'.repeat(121), players, 1000, settings)).toMatchObject({ error: expect.stringContaining('120') })
  expect(routeChat(a, '/w player segredo', players, 1000, settings)).toMatchObject({ error: expect.stringContaining('repetido') })
  expect(routeChat(a, `/w player#${c.id} oi`, players, 2000, settings)).toMatchObject({ recipients: [a, c], message: { text: 'oi', private: true } })
  store.close()
})
