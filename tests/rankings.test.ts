import { expect, it } from 'vitest'
import { periodKeys, createRankings } from '../server/src/features/rankings.js'
import { createStore } from '../server/src/db.js'
import { getGuest } from '../server/src/auth/guest.js'
import { openSession } from '../server/src/session.js'
import { DEFAULT_RUNTIME } from '../shared/config/game.js'

it('calcula meia-noite local, segunda-feira e virada de ano ISO', () => {
  const zone = 'America/Sao_Paulo'
  expect(periodKeys(Date.parse('2026-11-30T02:59:59Z'),zone)).toEqual({ day:'2026-11-29',week:'2026-W48',month:'2026-11' })
  expect(periodKeys(Date.parse('2026-11-30T03:00:00Z'),zone)).toEqual({ day:'2026-11-30',week:'2026-W49',month:'2026-11' })
  expect(periodKeys(Date.parse('2027-01-01T03:00:00Z'),zone)).toEqual({ day:'2027-01-01',week:'2026-W53',month:'2027-01' })
})
it('ignora abate repetido, mostra posição 51 e fecha mês uma vez', () => {
  const store = createStore(':memory:')
  let now = Date.parse('2026-11-30T18:00:00Z')
  const rankings = createRankings(store,() => DEFAULT_RUNTIME,() => now)
  const group = Array.from({ length:51 },() => openSession(getGuest(store).character,0))
  const [a,b] = group
  expect(rankings.score(a,'kills',b)).toBe(true)
  expect(rankings.score(a,'kills',b)).toBe(false)
  now += 60_000
  expect(rankings.score(a,'kills',b)).toBe(true)
  group.forEach(player => rankings.score(player,'monsters'))
  expect(rankings.view(group[50].id,'monsters','month')).toMatchObject({ self:{ position:51 }, rows: new Array(50).fill(expect.any(Object)) })
  now = Date.parse('2026-12-01T03:00:00Z')
  rankings.runMonthly()
  rankings.runMonthly()
  expect(rankings.view(a.id,'monsters','month').rows).toHaveLength(0)
  expect(store.db.prepare('SELECT count(*) AS total FROM awards').get()).toEqual({ total:51 })
  expect(rankings.unseen(a.id)).toHaveLength(2)
  rankings.markNotified(a.id)
  expect(rankings.unseen(a.id)).toHaveLength(0)
  store.close()
})
