import { expect, it } from 'vitest'
import { getGuest } from '../server/src/auth/guest.js'
import { createStore } from '../server/src/db.js'
import { createProfiles } from '../server/src/features/profile.js'
import { createSocial } from '../server/src/features/social.js'
import { openSession, type Session } from '../server/src/session.js'

it('busca nomes, aceita amizade, atualiza presença e preserva 50 MPs com selos e limite de spam', () => {
  const store = createStore(':memory:')
  const sessions = new Map<number, Session>()
  const a = getGuest(store).character, b = getGuest(store).character, c = getGuest(store).character, d = getGuest(store).character
  const profiles = createProfiles(store,sessions,'',() => [])
  const social = createSocial(store,sessions,profiles)
  const info = { name: 'Marinheiro', bio: '', country: '', language: 'Português', timezone: 'UTC', gender: '', birthday: '' }
  profiles.run(b.id,{ kind:'profileInfo', info })
  expect(social.run(a.id,{ kind:'search', text:'ARIN', page:0 })).toMatchObject({ players:[{ id:b.id, online:false }] })
  expect(social.run(a.id,{ kind:'search', text:'player', page:0 })).toMatchObject({ players: [] })
  social.run(a.id,{ kind:'friendRequest', id:b.id })
  expect(social.unread(b.id).friends).toBe(1)
  social.run(b.id,{ kind:'friendReply', id:a.id, accept:true })
  sessions.set(a.id,openSession(a,0))
  expect(social.run(b.id,{ kind:'social' })).toMatchObject({ friends:[{ id:a.id, online:true }] })
  sessions.delete(a.id)
  expect(social.run(b.id,{ kind:'social' })).toMatchObject({ friends:[{ id:a.id, online:false }] })
  for (let i=0;i<20;i++) social.sendPm(a.id,b.id,`primeiro ${i}`)
  expect(() => social.sendPm(a.id,b.id,'limite')).toThrow('20')
  for (let i=0;i<20;i++) social.sendPm(c.id,b.id,`segundo ${i}`)
  for (let i=0;i<11;i++) social.sendPm(d.id,b.id,`terceiro ${i}`)
  expect(social.run(b.id,{ kind:'pm' })).toHaveLength(50)
  expect(social.run(b.id,{ kind:'pm' })).not.toContainEqual(expect.objectContaining({ text:'primeiro 0' }))
  expect(social.unread(b.id).pm).toBe(50)
  social.run(b.id,{ kind:'pmRead', id:51 })
  store.db.prepare("INSERT INTO news(title,text,created) VALUES('Novidade','Olá',1)").run()
  expect(social.unread(b.id)).toMatchObject({ pm:49, news:1 })
  social.run(b.id,{ kind:'newsRead', id:1 })
  expect(social.unread(b.id).news).toBe(0)
  store.close()
})
