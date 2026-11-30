import { MAX_HEARTS, SPAWN } from '../../../shared/config/index.js'
import { ALIGNMENT_INITIAL } from '../../../shared/config/alignment.js'
import type { Runtime } from '../../../shared/config/game.js'
import type { Store } from '../db.js'
import type { Session } from '../session.js'

export type Weapon = 'sword' | 'bomb' | 'arrow'
export function createCombat(store: Store, settings: () => Runtime, count: (attacker: Session, victim: Session) => void = () => {}) {
  const { db } = store
  const mark = (player: Session, value: number) => {
    player.alignment = Math.min(100, Math.max(0, value))
    db.prepare('UPDATE characters SET alignment=? WHERE id=?').run(player.alignment, player.id)
  }
  function respawn(victim: Session, now: number) {
    store.resetStreak(victim.id)
    db.prepare('UPDATE character_stats SET kill_streak=0 WHERE character_id=?').run(victim.id)
    Object.assign(victim, SPAWN, { hearts: MAX_HEARTS, direction: 'down', lastMoveAt: -Infinity, actionUntil: 0, protectedUntil: now + settings().protectionMs })
    victim.spawnCount++
  }
  function hit(attacker: Session, victim: Session, weapon: Weapon, now: number) {
    const config = settings()
    if (!config.pvp_enabled || attacker.id === victim.id || victim.god || victim.invisible || (victim.protectedUntil ?? 0) > now) return false
    if (weapon === 'sword' && victim.alignment === 100) return false
    const damage = weapon === 'sword' ? config.swordDamage : weapon === 'bomb' ? config.bombDamage : config.arrowDamage
    attacker.nextAlignmentAt = now + config.alignmentRecoveryMs
    mark(attacker, (attacker.alignment ?? ALIGNMENT_INITIAL) - config.alignmentHit)
    victim.hearts -= damage
    if (victim.hearts <= 0) {
      respawn(victim, now)
      mark(attacker, (attacker.alignment ?? ALIGNMENT_INITIAL) - config.alignmentKill)
      if (!(attacker.owner && (attacker.god || attacker.invisible || attacker.noclip || attacker.speed))) {
        db.prepare('UPDATE character_stats SET kills=kills+1,kill_streak=kill_streak+1 WHERE character_id=?').run(attacker.id)
        count(attacker, victim)
      }
    }
    return true
  }
  function tick(player: Session, now: number) {
    const gap = settings().alignmentRecoveryMs
    player.nextAlignmentAt ??= now + gap
    if (now >= player.nextAlignmentAt) {
      const elapsed = 1 + Math.floor((now - player.nextAlignmentAt) / gap)
      if ((player.alignment ?? ALIGNMENT_INITIAL) < 100) mark(player, (player.alignment ?? ALIGNMENT_INITIAL) + elapsed)
      player.nextAlignmentAt += gap * elapsed
    }
  }
  return { hit, respawn, tick }
}
export type Combat = ReturnType<typeof createCombat>
