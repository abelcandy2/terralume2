import { z } from 'zod'
export const codeRequest = z.strictObject({ email: z.email().max(254) })
export const codeVerify = z.strictObject({ id: z.string().regex(/^[0-9a-f]{36}$/), code: z.string().regex(/^\d{6}$/), confirm: z.boolean().optional() })
export const accountResult = z.union([
  z.object({ id: z.string() }), z.object({ confirm: z.literal(true) }),
  z.object({ token: z.string().regex(/^[a-f0-9]{64}$/) }), z.object({ ok: z.literal(true) }),
  z.object({ verified: z.boolean(), owner: z.boolean() }),
])
