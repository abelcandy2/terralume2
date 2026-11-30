import { cosmetics, itemId, slotId } from './features.js'
import { z } from 'zod'
import { MAX_INPUT_MS } from './config/index.js'

const point = z.object({ x: z.number(), y: z.number() })
const direction = z.enum(['up', 'down', 'left', 'right'])
const seq = z.number().int().nonnegative()
const pose = point.extend({ direction })
const colors = z.object({ Glove: z.string(), Coat: z.string(), Sleeves: z.string(), Shoes: z.string(), Belt: z.string() })
const action = z.enum(['sword', 'glove', 'hug'])
export const tokenSchema = z.string().regex(/^[a-f0-9]{64}$/)
const step = z.union([z.literal(-1), z.literal(0), z.literal(1)])
const limitText = (limit: number) => z.string().refine(s => Array.from(s).length <= limit, `Máximo de ${limit} caracteres`)
export const CHAT_LIMIT = 120
const player = pose.extend({
  id: z.number().int(), name: z.string(), handle: z.string(), colors, moving: z.boolean(),
  action: action.nullable(), cosmetics: cosmetics.optional(), owner: z.boolean().optional(), vip: z.boolean().optional(),
})
const yourPlayer = player.extend({ hearts: z.number().int(), gralats: z.number().int(), lastSeq: seq, spawnCount: seq, speed: z.number().optional(), noclip: z.boolean().optional() })
const monster = point.extend({ id: seq, hearts: seq, chasing: z.boolean(), variant: z.enum(['slime','floresta']).optional() })
const gem = point.extend({ id: seq, value: z.number().int() })
const crate = point.extend({ id: seq, carrier: seq.nullable() })

export const fromClient = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('hello'), token: tokenSchema.optional() }),
  z.strictObject({ type: z.literal('input'), seq, x: step, y: step, axis: z.enum(['x', 'y']), dtMs: z.number().min(0).max(MAX_INPUT_MS) }),
  z.strictObject({ type: z.literal('action'), action: z.enum(['sword', 'glove']) }),
  z.strictObject({ type: z.literal('useSlot'), slot: slotId }),
  z.strictObject({ type: z.literal('chat'), text: limitText(CHAT_LIMIT) }),
  z.strictObject({ type: z.literal('ping'), stamp: z.number().nonnegative() }),
])

export const fromServer = z.discriminatedUnion('type', [
  z.object({ type: z.literal('welcome'), token: tokenSchema, you: yourPlayer }),
  z.object({
    type: z.literal('snapshot'), time: z.number(), online: seq, you: yourPlayer, players: z.array(player),
    grass: z.array(seq), monsters: z.array(monster), gems: z.array(gem), crates: z.array(crate),
    items: z.array(point.extend({ id: seq, item: itemId, kind: z.enum(['drop','bomb','arrow','blast']) })).optional(),
    season: z.enum(['christmas','none']).optional(), snow: z.boolean().optional(),
  }),
  z.object({ type: z.literal('chat'), id: seq, from: z.string(), to: z.string().optional(), text: limitText(CHAT_LIMIT), private: z.boolean(), vip: z.boolean().optional(), owner: z.boolean().optional() }),
  z.object({ type: z.literal('pong'), stamp: z.number() }),
  z.object({ type: z.literal('error'), message: z.string() }),
  z.object({ type: z.literal('notice'), message: z.string() }),
])

export const statusSchema = z.object({ online: z.number().int().nonnegative(), version: z.string() })
export type ClientMessage = z.infer<typeof fromClient>
export type ServerMessage = z.infer<typeof fromServer>
export type Snapshot = Extract<ServerMessage, { type: 'snapshot' }>
export type Welcome = Extract<ServerMessage, { type: 'welcome' }>
export type PlayerView = z.infer<typeof player>
export type SelfView = z.infer<typeof yourPlayer>
export type PlayerColors = z.infer<typeof colors>
export const colorsSchema = colors

export function parseMessage<T>(schema: z.ZodType<T>, raw: string): T | null {
  try {
    const result = schema.safeParse(JSON.parse(raw))
    if (result.success) return result.data
  } catch { /* JSON inválido */ }
  return null
}
