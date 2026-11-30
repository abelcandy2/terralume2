import { z } from 'zod'
import { charId, itemId } from '../../../shared/features.js'
import { runtimeSchema } from '../../../shared/config/game.js'

const target = charId
const position = { x: z.number().min(0).max(50000), y: z.number().min(0).max(50000) }
const confirm = z.literal(true)
const duration = z.number().int().min(1).max(525600)
export const adminCommand = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('players'), query: z.string().max(32).default('') }),
  z.strictObject({ action: z.literal('goto'), target }),
  z.strictObject({ action: z.literal('bring'), target }),
  z.strictObject({ action: z.literal('kick'), target, confirm }),
  z.strictObject({ action: z.literal('mute'), target, muted: z.boolean() }),
  z.strictObject({ action: z.literal('ban'), target, reason: z.string().trim().min(1).max(200), minutes: duration, confirm }),
  z.strictObject({ action: z.literal('unban'), target, confirm }),
  z.strictObject({ action: z.literal('inventory'), target }),
  z.strictObject({ action: z.literal('transactions'), target: target.optional(), reason: z.enum(['grass_drop','monster_drop','guild_create','admin_adjustment']).optional() }),
  z.strictObject({ action: z.literal('gralats'), target, delta: z.number().int().min(-1000000).max(1000000).refine(n => n !== 0), confirm }),
  z.strictObject({ action: z.literal('items'), target, item: itemId, delta: z.number().int().min(-9999).max(9999).refine(n => n !== 0), confirm }),
  z.strictObject({ action: z.literal('clearGround'), confirm }),
  z.strictObject({ action: z.literal('spawn'), ...position, count: z.number().int().min(1).max(20), monster: z.enum(['slime','floresta']) }),
  z.strictObject({ action: z.literal('respawn'), what: z.enum(['grass','monsters']), confirm }),
  z.strictObject({ action: z.literal('announce'), text: z.string().trim().min(1).max(200) }),
  z.strictObject({ action: z.literal('teleport'), ...position }),
  z.strictObject({ action: z.literal('mode'), mode: z.enum(['invisible','god','noclip','speed']), enabled: z.boolean(), speed: z.number().min(.5).max(3).optional() }),
  z.strictObject({ action: z.literal('config') }),
  z.strictObject({ action:z.literal('season'), season:z.enum(['christmas','none']), snow:z.boolean() }),
  z.strictObject({ action: z.literal('applyConfig'), settings: runtimeSchema }),
  z.strictObject({ action: z.literal('reloadConfig') }),
  z.strictObject({ action: z.literal('newsList') }),
  z.strictObject({ action: z.literal('newsSave'), target: target.optional(), title: z.string().trim().min(1).max(100), text: z.string().trim().min(1).max(1000) }),
  z.strictObject({ action: z.literal('newsDelete'), target, confirm }),
  z.strictObject({ action: z.literal('feedbackList') }),
  z.strictObject({ action: z.literal('feedbackRead'), target }),
  z.strictObject({ action: z.literal('feedbackDelete'), target, confirm }),
  z.strictObject({ action: z.literal('vipList') }),
  z.strictObject({ action: z.literal('vipSet'), target, minutes: duration }),
  z.strictObject({ action: z.literal('vipRemove'), target, confirm }),
  z.strictObject({ action: z.literal('save') }),
  z.strictObject({ action: z.literal('server'), kind: z.enum(['shutdown','restart']), seconds: z.number().int().min(3).max(60), confirm }),
  z.strictObject({ action: z.literal('bans') }),
  z.strictObject({ action: z.literal('logs') }),
])
export type AdminCommand = z.infer<typeof adminCommand>
