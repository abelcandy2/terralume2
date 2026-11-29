import { randomBytes } from 'node:crypto'
import type { Store } from '../db.js'

export function getGuest(store: Store, offered?: string) {
  const existing = offered && store.getCharacter(offered)
  if (existing) return { token: offered, character: existing } as const
  const token = randomBytes(32).toString('hex')
  store.createGuest(token, Date.now())
  const character = store.getCharacter(token)
  if (!character) throw new Error('Falha ao recuperar a conta de convidado')
  return { token, character } as const
}

export class ConnectionLimit {
  private accesses = new Map<string, number[]>()

  accept(ip: string, now: number) {
    const times = (this.accesses.get(ip) ?? []).filter(time => now - time < 60_000)
    if (times.length >= 5) return false
    times.push(now)
    this.accesses.set(ip, times)
    return true
  }

  prune(now: number) {
    for (const [ip, times] of this.accesses) if (now - times[times.length - 1] >= 60_000) this.accesses.delete(ip)
  }
}
