import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { readMap } from '../shared/map.js'
import { SPAWN, TILE } from '../shared/config/index.js'

it('usa o mesmo mapa Tiled com ponto inicial livre e mato sem colisão', () => {
  const result = readMap(JSON.parse(readFileSync('client/public/assets/vilarejo.json', 'utf8')))
  expect([result.map.width, result.map.height, result.map.tilewidth]).toEqual([40, 40, TILE])
  expect(result.collisionMap.blocked[Math.floor(SPAWN.y / TILE) * 40 + Math.floor(SPAWN.x / TILE)]).toBe(0)
  expect(result.grass.length).toBeGreaterThan(100)
  expect(result.grass.every(tile => !result.collisionMap.blocked[tile.id])).toBe(true)
})
