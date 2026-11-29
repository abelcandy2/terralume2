import { expect, it, vi } from 'vitest'
import { loadEntry, splashFit, SPLASH_MIN_MS } from '../shared/splash.js'

it.each([[16,9,'cover'],[16,10,'cover'],[4,3,'contain'],[20,9,'cover'],[21,9,'cover']])(
  'calcula %s:%s', (w, h, fit) => expect(splashFit(w, h)).toBe(fit),
)
it('carrega mapa, conexão e personagem antes de entrar', async () => {
  const progress = vi.fn()
  const wait = vi.fn(async () => undefined)
  await expect(loadEntry(async () => 'mapa', async phase => { phase('character'); return 'personagem' }, progress, wait))
    .resolves.toEqual({ map: 'mapa', character: 'personagem' })
  expect(progress.mock.calls.flat()).toEqual(['map', 'connection', 'character', 'ready'])
  expect(wait).toHaveBeenCalledWith(SPLASH_MIN_MS)
})
it('permite nova tentativa depois que a conexão falha', async () => {
  const connect = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce('online')
  const getMap = async () => ({})
  const wait = async () => undefined
  await expect(loadEntry(getMap, connect, vi.fn(), wait)).rejects.toThrow('offline')
  await expect(loadEntry(getMap, connect, vi.fn(), wait)).resolves.toMatchObject({ character: 'online' })
})
