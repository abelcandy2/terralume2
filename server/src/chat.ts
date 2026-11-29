import { CHAT_LIMIT, type ServerMessage } from '../../shared/protocol.js'
import type { Session } from './session.js'
import type { Settings } from './settings.js'

export type ChatMessage = Extract<ServerMessage, { type: 'chat' }>
const fold = (value: string) => value.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{M}/gu, '')
const handle = (p: Session) => `${p.name}#${p.id}`

export function routeChat(session: Session, raw: string, online: Iterable<Session>, now: number, settings: Settings) {
  const text = raw.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/gu, ' ').trim()
  const error = (message: string) => ({ error: message } as const)
  if (!text || Array.from(raw).length > CHAT_LIMIT) return error('Mensagem vazia ou acima de 120 caracteres.')
  if (now - session.lastChatAt < 1000) return error('Aguarde um segundo entre mensagens.')
  session.lastChatAt = now
  const banned = new Set(settings.chatFilter.map(fold))
  const filter = (value: string) => value.replace(/[\p{L}\p{M}\p{N}]+/gu, word => banned.has(fold(word)) ? '*'.repeat(Array.from(word).length) : word)
  const players = [...online]
  const whisper = /^\/w(?: |$)/i.test(text)
  let recipients: Session[]
  let body = text
  let target: Session | undefined
  if (whisper) {
    const [, name, message] = text.match(/^\/w (\S+) (.+)$/i) ?? []
    if (!name || !message) return error('Use /w nome mensagem.')
    const matches = players.filter(p => p.id !== session.id && [p.name, handle(p)].some(n => fold(n) === fold(name)))
    if (!matches.length) return error('Jogador fora do ar ou não encontrado.')
    if (matches.length > 1) return error('Nome repetido. Use o identificador player#número.')
    ;[target] = matches
    recipients = [session, target]
    body = message
  } else {
    recipients = players.filter(p => Math.hypot(p.x - session.x, p.y - session.y) <= settings.chatRadius)
  }
  const message: ChatMessage = {
    type: 'chat', id: session.id, from: handle(session), to: target && handle(target),
    text: filter(body), private: whisper,
  }
  return { recipients, message }
}
