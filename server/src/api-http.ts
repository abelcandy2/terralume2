import type { IncomingMessage, ServerResponse } from 'node:http'
import type { z } from 'zod'

export const json = (res: ServerResponse, status: number, data: unknown) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
  res.end(JSON.stringify(data))
}
export async function readJson<T>(req: IncomingMessage, schema: z.ZodType<T>) {
  let raw = ''
  for await (const chunk of req) {
    raw += String(chunk)
    if (raw.length > 24_000) throw new Error('Pedido grande demais.')
  }
  let data: unknown
  try { data = JSON.parse(raw || '{}') } catch { throw new Error('Pedido inválido.') }
  const parsed = schema.safeParse(data)
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? 'Pedido inválido.')
  return parsed.data
}
export const bearer = (req: IncomingMessage) => req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1]
