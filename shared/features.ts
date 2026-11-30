import { z } from 'zod'
import { COSMETICS, MAX_BIO_LENGTH } from './config/profile.js'

export const charId = z.number().int().positive()
export const hexColor = z.string().regex(/^#[\da-f]{6}$/i)
export const colors = z.strictObject({ Glove: hexColor, Coat: hexColor, Sleeves: hexColor, Shoes: hexColor, Belt: hexColor })
export const cosmetics = z.record(z.enum(COSMETICS), z.number().int().min(0).max(4))
export const preferences = z.strictObject({
  music: z.number().int().min(0).max(100), sound: z.number().int().min(0).max(100),
  controls: z.number().int().min(80).max(150), names: z.boolean(), map: z.boolean(),
  gralats: z.boolean(), time: z.boolean(), gender: z.boolean(), birthday: z.boolean(), country: z.boolean(),
})
export const DEFAULT_PREFERENCES = { music: 40, sound: 40, controls: 100, names: true, map: true, gralats: false, time: false, gender: false, birthday: false, country: false }
export type Preferences = z.infer<typeof preferences>
export const info = z.strictObject({
  name: z.string().trim().min(3).max(16), country: z.string().trim().max(40), language: z.string().trim().min(1).max(40),
  timezone: z.string().trim().min(1).max(64), gender: z.string().trim().max(32),
  birthday: z.union([z.literal(''), z.iso.date()]), bio: z.string().trim().max(MAX_BIO_LENGTH),
})
export const stats = z.object({
  kills: z.number(), kill_streak: z.number(), baddy_kills: z.number(), baddy_streak: z.number(), spar_wins: z.number(),
  spar_losses: z.number(), spar_streak: z.number(), carnival_wins: z.number(), ctf_wins: z.number(),
})
export const award = z.object({ metric: z.string(), period_key: z.string(), position: z.number(), tipo: z.string() })
export const profileView = z.object({
  id: charId, own: z.boolean(), owner: z.boolean(), online: z.boolean(), name: z.string(),
  country: z.string().nullable(), gender: z.string().nullable(), birthday: z.string().nullable(),
  language: z.string(), timezone: z.string(), bio: z.string(), gralats: z.number().nullable(), time: z.number().nullable(),
  optionsStored: z.boolean().optional(), alignment: z.number(), stats, awards: z.array(award), cosmetics, colors, options: preferences.optional(),
})
export const ok = z.object({ ok: z.literal(true) })
export const profileCommands = [
  z.strictObject({ kind: z.literal('profile'), id: charId.optional() }),
  z.strictObject({ kind: z.literal('profileInfo'), info }),
  z.strictObject({ kind: z.literal('profileReset') }),
  z.strictObject({ kind: z.literal('profileOptions'), options: preferences }),
  z.strictObject({ kind: z.literal('profileLook'), cosmetics, colors }),
] as const
export type ProfileCommand = z.infer<typeof profileCommands[number]>
export type ProfileView = z.infer<typeof profileView>

import { EQUIPPABLE, ITEM_IDS } from './config/items.js'
export const itemId = z.enum(ITEM_IDS)
export const equippable = z.enum(EQUIPPABLE)
export const slotId = z.union([z.literal(1),z.literal(2)])
export type ItemId = z.infer<typeof itemId>
export type SlotId = z.infer<typeof slotId>
export const inventoryView = z.object({
  items: z.array(z.object({ item: itemId, quantity: z.number().int().nonnegative() })),
  slots: z.array(z.object({ slot: slotId, item: equippable.nullable() })),
})
export type InventoryView = z.infer<typeof inventoryView>
export const inventoryCommands = [
  z.strictObject({ kind: z.literal('inventory') }),
  z.strictObject({ kind: z.literal('equip'), slot: slotId, item: equippable }),
  z.strictObject({ kind: z.literal('drop'), item: itemId, quantity: z.number().int().min(1).max(99) }),
] as const
