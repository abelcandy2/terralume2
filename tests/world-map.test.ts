import { expect, it } from 'vitest'
import { createProfiles } from '../server/src/features/profile.js'
import { createSocial } from '../server/src/features/social.js'
import { worldMap } from '../server/src/features/world-map.js'
import { createStore } from '../server/src/db.js'
import { getGuest } from '../server/src/auth/guest.js'
import { openSession } from '../server/src/session.js'
import { World } from '../server/src/world.js'
import { DEFAULT_PREFERENCES } from '../shared/features.js'

it('respeita mapa desativado e invisibilidade; dono visualiza todos', () => {
  const store = createStore(':memory:')
  const world = new World({width:40,height:40,tile:32,blocked:[]},[],store)
  const a = openSession(getGuest(store).character,0), b = openSession(getGuest(store).character,0), c = openSession(getGuest(store).character,0)
  c.owner=true
  c.invisible=true
  for (const p of [a,b,c]) world.players.set(p.id,p)
  const profiles = createProfiles(store,world.players,'',() => [])
  const social = createSocial(store,world.players,profiles)
  profiles.run(b.id,{ kind:'profileOptions', options:{ ...DEFAULT_PREFERENCES,map:false } })
  expect(worldMap(a.id,false,world,profiles,social).points.map(p => p.id)).toEqual([a.id])
  expect(worldMap(c.id,true,world,profiles,social).points.map(p => p.id)).toEqual([a.id,b.id,c.id])
  store.close()
})
