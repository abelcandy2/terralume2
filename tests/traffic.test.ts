import { expect, it } from 'vitest'
import { ConnectionTraffic } from '../server/src/connection-traffic.js'

it('limita flood por conexão e encerra após payloads inválidos repetidos', () => {
  const traffic = new ConnectionTraffic()
  for (let i=0;i<90;i++) expect(traffic.accept(0)).toBe(true)
  expect(traffic.accept(100)).toBe(false)
  expect(traffic.accept(1000)).toBe(true)
  for (let i=0;i<7;i++) expect(traffic.malformed(0)).toBe(false)
  expect(traffic.malformed(2000)).toBe(true)
  expect(traffic.malformed(10_000)).toBe(false)
})
