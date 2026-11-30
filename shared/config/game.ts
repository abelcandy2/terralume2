import { z } from 'zod'
import { ALIGNMENT_HIT, ALIGNMENT_KILL, ALIGNMENT_RECOVERY_MS, RESPAWN_PROTECTION_MS } from './alignment.js'
import { GRASS_DROP_CHANCE, GRASS_RESPAWN_MS, GRASS_VALUES, MONSTER_RESPAWN_MS } from './farm.js'
const duration = z.number().int().min(50).max(86_400_000)
const damage = z.number().int().min(1).max(3)
export const runtimeSchema = z.strictObject({
  pvp_enabled: z.boolean().default(true),
  protectionMs: z.number().int().min(0).max(60_000).default(RESPAWN_PROTECTION_MS),
  swordDamage: damage.default(1), bombDamage: damage.default(1), arrowDamage: damage.default(1), monsterDamage: damage.default(1),
  alignmentRecoveryMs: duration.default(ALIGNMENT_RECOVERY_MS),
  alignmentHit: z.number().int().min(0).max(100).default(ALIGNMENT_HIT),
  alignmentKill: z.number().int().min(0).max(100).default(ALIGNMENT_KILL),
  grassChance: z.number().min(0).max(1).default(GRASS_DROP_CHANCE),
  grassValues: z.array(z.strictObject({ value: z.number().int().min(1).max(10000), probability: z.number().min(0).max(1) }))
    .min(1).max(20).refine(values => Math.abs(values.reduce((sum, x) => sum + x.probability, 0) - 1) < 1e-6, 'Probabilidades devem somar 1.')
    .default(GRASS_VALUES.map(entry => ({ ...entry }))),
  grassRespawnMs: duration.default(GRASS_RESPAWN_MS), monsterRespawnMs: duration.default(MONSTER_RESPAWN_MS),
  repeatKillMs: duration.default(60_000),
  timezone: z.string().refine(value => {
    try { new Intl.DateTimeFormat('en',{timeZone:value}); return true } catch { return false }
  }, 'Fuso inválido.').default('America/Sao_Paulo'),
  season: z.enum(['christmas','none']).default('christmas'), snow: z.boolean().default(true),
})
export type Runtime = z.infer<typeof runtimeSchema>
export const DEFAULT_RUNTIME = runtimeSchema.parse({})
