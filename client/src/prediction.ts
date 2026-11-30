import { MAX_INPUT_MS, MOVE_SPEED, TILE } from '../../shared/config/index.js'
import type { CollisionMap } from '../../shared/map.js'
import { applyMovement, IDLE, type MoveInput, type Point, type Pose, type Vector } from '../../shared/movement.js'

export class Prediction {
  private base: Pose
  private speed = MOVE_SPEED
  private collision: CollisionMap
  private vector = IDLE
  private duration = 0
  private seq = 0
  private acknowledged = 0
  private pending: MoveInput[] = []
  private offset: Point = { x: 0, y: 0 }
  lastNow: number

  constructor(initial: Pose, private readonly map: CollisionMap, private readonly send: (input: MoveInput) => void, now: number) {
    this.collision = map
    this.base = initial
    this.lastNow = now
  }

  setMode(speed?: number, noclip?: boolean) {
    this.speed = MOVE_SPEED * (speed ?? 1)
    this.collision = noclip ? { ...this.map, blocked: [] } : this.map
  }

  current() { return applyMovement(this.base, this.vector, this.duration, this.collision, this.speed) }

  advance(now: number) {
    const elapsed = Math.max(0, now - this.lastNow)
    const dt = Math.min(elapsed, MAX_INPUT_MS)
    this.lastNow = Math.max(this.lastNow, now)
    if (this.vector.x || this.vector.y) {
      this.duration += dt
      if (this.duration >= MAX_INPUT_MS - 1e-6) {
        const remainder = Math.max(0, this.duration - MAX_INPUT_MS)
        this.duration = MAX_INPUT_MS
        this.flush()
        this.duration = remainder
      }
    }
    const decay = Math.exp(-dt / 85)
    this.offset.x *= decay
    this.offset.y *= decay
  }

  setVector(vector: Vector, now: number) {
    this.advance(now)
    if (vector.x === this.vector.x && vector.y === this.vector.y && vector.axis === this.vector.axis) return
    if (this.duration > 0) this.flush()
    this.vector = vector
    this.flush()
  }

  flush() {
    const input = { ...this.vector, dtMs: this.duration, seq: ++this.seq }
    this.base = applyMovement(this.base, input, input.dtMs, this.collision, this.speed)
    this.duration = 0
    this.pending.push(input)
    this.send(input)
  }

  reconcile(state: Pose, lastSeq: number, teleport = false) {
    if (lastSeq < this.acknowledged) return
    this.acknowledged = lastSeq
    const old = this.current()
    this.pending = this.pending.filter(input => input.seq > lastSeq)
    this.base = this.pending.reduce((pose, input) => applyMovement(pose, input, input.dtMs, this.collision, this.speed), state)
    const next = this.current()
    const dx = old.x - next.x, dy = old.y - next.y
    if (teleport || Math.hypot(dx, dy) > TILE * 2) {
      this.offset = { x: 0, y: 0 }
    } else {
      this.offset.x += dx
      this.offset.y += dy
    }
  }

  rendered(): Pose {
    const pose = this.current()
    return { ...pose, x: pose.x + this.offset.x, y: pose.y + this.offset.y }
  }
}
