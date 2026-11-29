import { INTERPOLATION_MS } from '../../shared/config/index.js'
import type { Point } from '../../shared/movement.js'
import type { Snapshot } from '../../shared/protocol.js'

const BLEND = 0.08
export class SnapshotBuffer {
  private frames: Snapshot[] = []
  private offset?: number

  add(frame: Snapshot, arrival: number) {
    if (this.frames.at(-1) && frame.time <= this.frames[this.frames.length - 1].time) return
    this.frames.push(frame)
    if (this.frames.length > 32) this.frames.shift()
    const observed = arrival - frame.time
    this.offset = this.offset === undefined ? observed : this.offset + (observed - this.offset) * BLEND
  }

  at(now: number) {
    if (!this.frames.length) return
    const target = now - (this.offset ?? 0) - INTERPOLATION_MS
    while (this.frames.length > 2 && this.frames[1].time < target) this.frames.shift()
    const a = this.frames[0]
    const b = this.frames[1] ?? a
    const alpha = a === b ? 0 : Math.max(0, Math.min(1, (target - a.time) / (b.time - a.time)))
    return { a, b, alpha }
  }
}

export function interpolate<T extends Point & { id: number }>(previous: readonly T[], latest: readonly T[], alpha: number): T[] {
  if (alpha >= 1) return [...latest]
  const later = new Map(latest.map(p => [p.id, p]))
  return previous.map(p => {
    const q = later.get(p.id)
    if (!q || Math.hypot(q.x - p.x, q.y - p.y) > 64) return p
    return { ...(alpha < .5 ? p : q), x: p.x + (q.x - p.x) * alpha, y: p.y + (q.y - p.y) * alpha }
  })
}
