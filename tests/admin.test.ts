import { expect, it, vi } from 'vitest'
import { createAuth } from '../server/src/auth/email.js'
import { createAdmin, loadRules } from '../server/src/features/admin.js'
import { createInventory } from '../server/src/features/inventory.js'
import { createStore } from '../server/src/db.js'
import { openSession } from '../server/src/session.js'
import { World } from '../server/src/world.js'

it('registra tentativas, protege ações com novo código, aplica config ao vivo e impede login banido', async () => {
  const store = createStore(':memory:')
  let code = ''
  const auth = createAuth(store,'owner@example.com',async (_,value) => { code=value })
  const visitor=auth.gameLogin(undefined,'2001:db8::1')
  const ownerGuest=auth.gameLogin(undefined,'2001:db8::2')
  const challenge = await auth.request('owner@example.com','2001:db8::2',ownerGuest.account)
  const owner = auth.verify(challenge.id,code,ownerGuest.account,'2001:db8::2','identify')
  if (!('token' in owner)) throw new Error('Token indisponível.')
  const account=auth.accountByToken(owner.token)
  expect(account?.verified).toBe(1)
  const world = new World({width:40,height:40,tile:32,blocked:[]},[],store)
  const player=openSession(visitor.character,0)
  player.ip='2001:db8::1'
  world.players.set(player.id,player)
  let rules=loadRules(store,{})
  world.rules=()=>rules
  const kick=vi.fn()
  const admin=createAdmin({store,world,auth,inventory:createInventory(store),ownerEmail:'owner@example.com',
    getRules:()=>rules,updateRules:next=>{ rules=next??loadRules(store,{grassChance:.2}); return rules },notify:()=>{},kick,saveAll:()=>{},serverAction:()=>{}})
  expect(() => admin.dispatch(visitor.token,'2001:db8::1',{action:'save'})).toThrow('dono')
  expect(() => admin.dispatch(owner.token,'2001:db8::2',{action:'save'})).toThrow('novo código')
  const step=await auth.request('owner@example.com','2001:db8::2',account,'admin')
  auth.verify(step.id,code,account,'2001:db8::2','admin',false,owner.token)
  expect(admin.dispatch(owner.token,'2001:db8::2',{action:'save'})).toEqual({ok:true})
  expect(admin.dispatch(owner.token,'2001:db8::2',{action:'reloadConfig'})).toMatchObject({grassChance:.2})
  admin.dispatch(owner.token,'2001:db8::2',{action:'season',season:'none',snow:false})
  expect(world.snapshot(player,0)).toMatchObject({season:'none',snow:false})
  expect(() => admin.dispatch(owner.token,'2001:db8::2',{action:'ban',target:player.id,reason:'Teste',minutes:3})).toThrow()
  admin.dispatch(owner.token,'2001:db8::2',{action:'ban',target:player.id,reason:'Teste',minutes:3,confirm:true})
  expect(kick).toHaveBeenCalledWith(player.id,4003,expect.any(String))
  expect(() => auth.gameLogin(visitor.token,'2001:db8::3')).toThrow('suspenso')
  expect(() => auth.gameLogin(undefined,'2001:db8::1')).toThrow('suspenso')
  expect(store.db.prepare('SELECT action,success FROM admin_logs ORDER BY id').all()).toMatchObject([
    {action:'save',success:0},{action:'save',success:0},{action:'save',success:1},
    {action:'reloadConfig',success:1},{action:'season',success:1},{success:0},{action:'ban',success:1},
  ])
  store.close()
})
