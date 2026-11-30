import { z } from 'zod'
import { charId } from './features.js'
export const identity = z.object({ id: charId, name: z.string(), online: z.boolean() })
export const newsRow = z.object({ id: charId, title: z.string(), text: z.string(), created: z.number(), read: z.boolean() })
export const pmRow = z.object({ id: charId, sender: charId, name: z.string(), text: z.string(), created: z.number(), read: z.boolean() })
export const badges = z.object({ news: z.number(), pm: z.number(), friends: z.number() })
export const socialView = z.object({ friends: z.array(identity), pending: z.array(identity) })
export const searchPage = z.object({ players: z.array(identity), more: z.boolean() })
export const vipView = z.object({ expires: z.number().nullable() })
export const feedbackCategory = z.enum(['Sugestão','Bug','Outro'])
export const socialCommands = [
  z.strictObject({ kind: z.literal('social') }),
  z.strictObject({ kind: z.literal('search'), text: z.string().trim().min(2).max(16), page: z.number().int().min(0).max(1000) }),
  z.strictObject({ kind: z.literal('friendRequest'), id: charId }),
  z.strictObject({ kind: z.literal('friendReply'), id: charId, accept: z.boolean() }),
  z.strictObject({ kind: z.literal('friendRemove'), id: charId }),
  z.strictObject({ kind: z.literal('news') }),
  z.strictObject({ kind: z.literal('newsRead'), id: charId }),
  z.strictObject({ kind: z.literal('pm') }),
  z.strictObject({ kind: z.literal('pmRead'), id: charId }),
  z.strictObject({ kind: z.literal('badges') }),
  z.strictObject({ kind: z.literal('vip') }),
  z.strictObject({ kind: z.literal('feedback'), category: feedbackCategory, text: z.string().trim().min(1).max(500) }),
] as const
export type SocialCommand = z.infer<typeof socialCommands[number]>
