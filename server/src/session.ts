import type { ProfileView } from '../../shared/features.js'
import { MOVE_SPEED, INPUT_TOLERANCE_MS, MAX_INPUT_MS } from '../../shared/config/index.js'
import { applyMovement, type Direction, type MoveInput } from '../../shared/movement.js'
import type { CollisionMap } from '../../shared/map.js'
import type { SelfView } from '../../shared/protocol.js'
import type { Character } from './db.js'

export interface Session extends Character {
  expiresAt?: number
  ip?: string
  serverPing?: number
  statusAt?: number
  unreadPm?: number
  lastItemAt?: number
  protectedUntil?: number
  nextAlignmentAt?: number
  alignment?: number
  cosmetics?: ProfileView['cosmetics']
  owner?: boolean
  vip?: boolean
  showNames?: boolean
  invisible?: boolean
  god?: boolean
  speed?: number
  noclip?: boolean
  direction: Direction
  lastSeq: number
  spawnCount: number
  lastSave: number
  lastInputAt: number
  lastChatAt: number
  lastSwordAt: number
  lastGloveAt: number
  lastHitAt: number
  lastMoveAt: number
  actionUntil: number
  budget: number
  action: SelfView['action']
}
export function openSession(character: Character, now: number): Session {
  return {
    ...character, direction: 'down', lastSeq: 0, spawnCount: 0, lastSave: now,
    lastInputAt: now, budget: 20, lastChatAt: -Infinity, lastSwordAt: -Infinity,
    lastGloveAt: -Infinity, lastHitAt: -Infinity, lastMoveAt: -Infinity,
    actionUntil: 0, action: null,
  }
}

export function applyInput(session: Session, input: MoveInput, now: number, map: CollisionMap) {
  if (input.seq <= session.lastSeq) return
  session.lastSeq = input.seq
  session.budget = Math.min(INPUT_TOLERANCE_MS + MAX_INPUT_MS, session.budget + Math.max(0, now - session.lastInputAt))
  session.lastInputAt = now
  const dt = Math.min(session.budget, input.dtMs)
  session.budget -= dt
  const moved = applyMovement(session, input, dt, session.noclip ? { ...map, blocked: [] } : map, MOVE_SPEED * (session.speed ?? 1))
  const changed = moved.x !== session.x || moved.y !== session.y
  Object.assign(session, { x: moved.x, y: moved.y, direction: moved.direction })
  if (changed) session.lastMoveAt = now
  if (!input.x && !input.y) session.lastMoveAt = -Infinity
}

export function playerView(s: Session, now: number) {
  return {
    id: s.id, name: s.name, handle: `${s.name}#${s.id}`, direction: s.direction, x: s.x, y: s.y,
    colors: s.colors, cosmetics: s.cosmetics, owner: s.owner, vip: s.vip, action: now < s.actionUntil ? s.action : null, moving: now - s.lastMoveAt < 105,
  }
}

export function selfView(s: Session, now: number): SelfView {
  return { ...playerView(s, now), hearts: s.hearts, gralats: s.gralats, lastSeq: s.lastSeq, spawnCount: s.spawnCount, speed: s.speed, noclip: s.noclip }
}
