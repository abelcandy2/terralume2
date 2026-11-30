import { expect, it } from 'vitest'
import { createStore } from '../server/src/db.js'
import { createAuth } from '../server/src/auth/email.js'
import { CODE_MS, SESSION_MS } from '../shared/config/account.js'

it('vincula o personagem, normaliza o e-mail, consome o código e expira o token', async () => {
  const store = createStore(':memory:')
  let now = 100, code = ''
  const auth = createAuth(store, ' DONO@example.com ', async (_, value) => { code = value }, () => now)
  const guest = auth.gameLogin(undefined, 'pc')
  const { id } = await auth.request('Dono@example.com', 'pc', guest.account)
  const result = auth.verify(id, code, guest.account, 'pc', 'identify')
  if (!('token' in result)) throw new Error('Token ausente')
  expect(result.characterId).toBe(guest.character.id)
  expect(auth.accountByToken(guest.token)).toBeUndefined()
  expect(auth.role(auth.accountByToken(result.token))).toBe('owner')
  expect(() => auth.verify(id, code, guest.account, 'pc', 'identify')).toThrow('utilizado')
  now += SESSION_MS
  expect(auth.accountByToken(result.token)).toBeUndefined()
  store.close()
})

it('bloqueia após cinco erros, rejeita código expirado e pede confirmação para trocar de conta', async () => {
  const store = createStore(':memory:')
  let now = 100, code = ''
  const auth = createAuth(store, 'owner@example.com', async (_, value) => { code = value }, () => now)
  const first = auth.gameLogin(undefined, '1')
  const a = await auth.request('example@example.com', '1', first.account)
  const wrong = code === '000000' ? '111111' : '000000'
  for (let i = 0; i < 5; i++) expect(() => auth.verify(a.id, wrong, first.account, '1', 'identify')).toThrow('incorreto')
  expect(() => auth.verify(a.id, code, first.account, '1', 'identify')).toThrow('tentativas')
  const b = await auth.request('example@example.com', '1', first.account)
  now += CODE_MS
  expect(() => auth.verify(b.id, code, first.account, '1', 'identify')).toThrow('expirado')
  const c = await auth.request('example@example.com', '1', first.account)
  auth.verify(c.id, code, first.account, '1', 'identify')
  const second = auth.gameLogin(undefined, '2')
  const d = await auth.request('example@example.com', '2', second.account)
  expect(auth.verify(d.id, code, second.account, '2', 'identify')).toEqual({ confirm: true })
  expect(auth.accountByToken(second.token)).toBeDefined()
  const result = auth.verify(d.id, code, second.account, '2', 'identify', true)
  expect(result).toMatchObject({ characterId: first.character.id })
  if ('token' in result) expect(auth.role(auth.accountByToken(result.token))).toBe('player')
  expect(auth.accountByToken(second.token)).toBeUndefined()
  store.close()
})
