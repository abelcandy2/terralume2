import { it, expect } from 'vitest'
import { createStore } from '../server/src/db.js'
import { getGuest } from '../server/src/auth/guest.js'
import { createProfiles } from '../server/src/features/profile.js'
import { DEFAULT_PREFERENCES } from '../shared/features.js'
import { ProfileTap } from '../shared/profile-input.js'

it('valida nome, aplica privacidade e salva aparência, preferências e reinicialização de nome', () => {
  const store = createStore(':memory:')
  const a = getGuest(store).character.id
  const b = getGuest(store).character.id
  const profiles = createProfiles(store, new Map(), '', () => ['ofensa'])
  const info = { name: 'Visitante', bio: 'olá', country: 'Brasil', language: 'Português', timezone: 'America/Sao_Paulo', gender: '', birthday: '' }
  profiles.run(a, { kind: 'profileInfo', info }, 50)
  expect(() => profiles.run(b, { kind: 'profileInfo', info })).toThrow('uso')
  expect(() => profiles.run(b, { kind: 'profileInfo', info: { ...info, name: 'ofensa' } })).toThrow('bloqueadas')
  expect(() => profiles.run(a, { kind: 'profileInfo', info: { ...info, name: 'Outro' } }, 100)).toThrow('30')
  profiles.run(a, { kind: 'profileOptions', options: { ...DEFAULT_PREFERENCES, country: true, gralats: true, music: 66 } })
  expect(profiles.view(b,a)).toMatchObject({ country: null, gralats: null })
  const self = profiles.view(a,a)
  expect(self).toMatchObject({ country: 'Brasil', gralats: 0, options: { music: 66 } })
  profiles.run(a, { kind: 'profileLook', colors: self.colors, cosmetics: { ...self.cosmetics, Hat: 2 } })
  profiles.run(a, { kind: 'profileReset' })
  expect(profiles.view(a,a)).toMatchObject({ name: 'player', bio: 'olá', cosmetics: { Hat: 2 } })
  expect(profiles.view(b,b).name).toBe('player')
  expect(profiles.findName('player')).toBeUndefined()
  store.close()
})
it('exige o mesmo jogador, 350 ms e distância até 24 px; um toque abre o próprio perfil', () => {
  const tap = new ProfileTap()
  expect(tap.accept(2,false,0,0,0)).toBe(false)
  expect(tap.accept(2,false,25,0,200)).toBe(false)
  expect(tap.accept(2,false,25,0,551)).toBe(false)
  expect(tap.accept(2,false,24,0,900)).toBe(true)
  expect(tap.accept(1,true,0,0,901)).toBe(true)
})
