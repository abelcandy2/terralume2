import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { createSoloGame, SOLO_SAVE_KEY } from '../client/src/offline/solo.js'
import { readMap } from '../shared/map.js'
import { inventoryView, profileView } from '../shared/features.js'
import { SPAWN } from '../shared/config/index.js'

const map = readMap(JSON.parse(readFileSync('client/public/assets/vilarejo.json','utf8')))
const memory = () => {
  const values = new Map<string,string>()
  return { getItem:(key:string) => values.get(key) ?? null, setItem:(key:string,value:string) => { values.set(key,value) } }
}

it('salva progresso solo, perfil, posição e itens no mesmo dispositivo', () => {
  const storage = memory()
  const first = createSoloGame(map,storage,0)
  first.send({type:'input',x:1,y:0,axis:'x',seq:1,dtMs:50},50)
  expect(first.you().x).toBeGreaterThan(SPAWN.x)
  expect(first.tick(50).players).toEqual([])
  first.send({type:'useSlot',slot:1},60)
  expect(first.tick(2100).items?.some(item => item.kind === 'blast')).toBe(true)
  const profile = profileView.parse(first.request('/api/game',{kind:'profile'},2100))
  first.request('/api/game',{kind:'profileInfo',info:{
    name:'Explorador',country:'',language:profile.language,timezone:profile.timezone,gender:'',birthday:'',bio:'',
  }},2101)
  first.save()
  const reopened = createSoloGame(map,storage,0)
  expect(reopened.you()).toMatchObject({x:first.you().x,y:first.you().y,name:'Explorador'})
  const inventory = inventoryView.parse(reopened.request('/api/game',{kind:'inventory'},0))
  expect(inventory.items.find(row => row.item === 'bomb')?.quantity).toBe(2)
  expect(() => reopened.request('/api/account/me',undefined,0)).toThrow('edição online')
})

it('mantém intacto um save que não consegue interpretar', () => {
  const storage = memory()
  storage.setItem(SOLO_SAVE_KEY,'dados incompletos')
  expect(() => createSoloGame(map,storage,0)).toThrow('preservados')
  expect(storage.getItem(SOLO_SAVE_KEY)).toBe('dados incompletos')
})
