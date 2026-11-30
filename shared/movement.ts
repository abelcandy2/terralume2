import { MAX_INPUT_MS, MOVE_SPEED, PLAYER_RADIUS } from './config/index.js'
import type { CollisionMap } from './map.js'

export type Axis = 'x' | 'y'
export type Step = -1 | 0 | 1
export type Direction = 'up' | 'down' | 'left' | 'right'
export interface Point { x: number; y: number }
export interface Vector { x: Step; y: Step; axis: Axis }
export interface Pose extends Point { direction: Direction }
export interface MoveInput extends Vector { seq: number; dtMs: number }
export const IDLE: Vector = { x: 0, y: 0, axis: 'y' }

export const facing = (direction: Direction): Point => ({
  x: Number(direction === 'right') - Number(direction === 'left'),
  y: Number(direction === 'down') - Number(direction === 'up'),
})

export function normalized(x: number, y: number): Point {
  const length = Math.hypot(x, y)
  return length ? { x: x / length, y: y / length } : { x: 0, y: 0 }
}

export function overlapsMap(x: number, y: number, map: CollisionMap, radius = PLAYER_RADIUS) {
  const left = Math.floor((x - radius) / map.tile)
  const right = Math.floor((x + radius - 1e-6) / map.tile)
  const top = Math.floor((y - radius) / map.tile)
  const bottom = Math.floor((y + radius - 1e-6) / map.tile)
  if (left < 0 || top < 0 || right >= map.width || bottom >= map.height) return true
  for (let row = top; row <= bottom; row++) for (let col = left; col <= right; col++) {
    if (map.blocked[row * map.width + col]) return true
  }
  return false
}

export function applyMovement(state: Pose, input: Vector, dt: number, map: CollisionMap, speed = MOVE_SPEED): Pose {
  if (!input.x && !input.y) return state
  const byX = input.x !== 0 && (input.y === 0 || input.axis === 'x')
  const direction = byX ? (input.x > 0 ? 'right' : 'left') : (input.y > 0 ? 'down' : 'up')
  const delta = normalized(input.x, input.y)
  const distance = speed * Math.min(MAX_INPUT_MS, Math.max(0, dt)) / 1000
  let { x, y } = state
  const slide = (amount: number, blocked: (offset: number) => boolean) => {
    if (amount === 0 || !blocked(amount)) return amount
    let low = 0
    let high = 1
    for (let i = 0; i < 12; i++) {
      const middle = (low + high) / 2
      if (blocked(amount * middle)) high = middle
      else low = middle
    }
    return amount * low
  }
  x += slide(delta.x * distance, offset => overlapsMap(x + offset, y, map))
  y += slide(delta.y * distance, offset => overlapsMap(x, y + offset, map))
  return { x, y, direction }
}
