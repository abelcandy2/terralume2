import { z } from 'zod'
import { charId } from './features.js'
export const metric = z.enum(['kills','monsters'])
export const period = z.enum(['day','week','month'])
export type Metric = z.infer<typeof metric>
export type Period = z.infer<typeof period>
export const rankingCommand = z.strictObject({ kind: z.literal('ranking'), metric, period })
export const rankingRow = z.object({ id: charId, name: z.string(), value: z.number(), position: z.number() })
export const rankingView = z.object({ rows: z.array(rankingRow), self: rankingRow.nullable(), key: z.string() })
export const mapCommand = z.strictObject({ kind: z.literal('worldMap') })
export const mapView = z.object({
  width: z.number(), height: z.number(),
  points: z.array(z.object({ id: charId, name: z.string(), x: z.number(), y: z.number(), friend: z.boolean(), self: z.boolean() })),
})
