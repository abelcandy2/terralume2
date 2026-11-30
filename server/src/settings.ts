import { readFileSync } from 'node:fs'
import { z } from 'zod'
import { DEFAULT_FILTER_WORDS, CHAT_RADIUS, VIEW_RADIUS } from '../../shared/config/index.js'

const settingsSchema = z.object({
  game: z.unknown().optional(),
  chatFilter: z.array(z.string().trim().min(1).max(80)).default(DEFAULT_FILTER_WORDS),
  chatRadius: z.number().positive().max(VIEW_RADIUS).default(CHAT_RADIUS),
  allowedOrigins: z.array(z.string().trim().min(1)).default(['*']),
})
export type Settings = z.infer<typeof settingsSchema>

export function readSettings(path?: string): Settings {
  return settingsSchema.parse(path ? JSON.parse(readFileSync(path, 'utf8')) : {})
}
