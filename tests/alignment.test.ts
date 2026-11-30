import { expect, it } from 'vitest'
import { createStore } from '../server/src/db.js'
import { getGuest } from '../server/src/auth/guest.js'
import { createCombat } from '../server/src/features/combat.js'
import { openSession } from '../server/src/session.js'
import { alignmentColor } from '../shared/config/alignment.js'
import { DEFAULT_RUNTIME } from '../shared/config/game.js'

it('recupera alignment, protege contra espada em 100, aplica pontos e proteção no respawn', () => {
  const store = createStore(':memory:')
  const a = openSession(getGuest(store).character,0), b = openSession(getGuest(store).character,0)
  const combat = createCombat(store,() => DEFAULT_RUNTIME)
  combat.tick(a,0)
  combat.tick(a,60_000)
  expect(a.alignment).toBe(51)
  b.alignment = 100
  expect(combat.hit(a,b,'sword',60_100)).toBe(false)
  expect(combat.hit(a,b,'bomb',60_100)).toBe(true)
  expect(combat.hit(a,b,'arrow',60_200)).toBe(true)
  expect(combat.hit(a,b,'arrow',60_300)).toBe(true)
  expect(a.alignment).toBe(35)
  expect(b.hearts).toBe(3)
  expect(combat.hit(a,b,'arrow',63_299)).toBe(false)
  expect(combat.hit(a,b,'arrow',63_300)).toBe(true)
  expect(store.db.prepare('SELECT kills,kill_streak FROM character_stats WHERE character_id=?').get(a.id)).toMatchObject({ kills:1,kill_streak:1 })
  expect(alignmentColor(0)).toBe('rgb(115, 21, 24)')
  expect(alignmentColor(50)).toBe('rgb(255, 255, 255)')
  expect(alignmentColor(100)).toBe('rgb(244, 201, 35)')
  store.close()
})
