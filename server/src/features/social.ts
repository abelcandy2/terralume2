import { CHAT_LIMIT } from '../../../shared/protocol.js'
import { FEEDBACK_LIMIT, FEEDBACK_WINDOW, FRIEND_LIMIT, PRIVATE_LIMIT, PRIVATE_UNREAD_PAIR_LIMIT, SEARCH_PAGE } from '../../../shared/config/social.js'
import type { SocialCommand } from '../../../shared/social.js'
import type { Store } from '../db.js'
import type { Session } from '../session.js'
import { fold, type Profiles } from './profile.js'

interface Identity { id: number; name: string }
const success = { ok: true } as const

export function createSocial({ db }: Store, live: Map<number, Session>, profiles: Profiles, clock = Date.now) {
  const markOnline = (row: Identity, viewer: number) => ({ ...row, online: Boolean(live.get(row.id) && (!live.get(row.id)?.invisible || live.get(viewer)?.owner)) })
  const friends = db.prepare<[number,number,number], Identity>(`
    SELECT c.id,c.nome AS name FROM friendships f JOIN characters c ON c.id=CASE WHEN f.a=? THEN f.b ELSE f.a END
    JOIN accounts a ON a.id=c.account_id WHERE (f.a=? OR f.b=?) AND a.retired=0 ORDER BY c.nome COLLATE NOCASE
  `)
  const getFriends = (id: number) => friends.all(id,id,id)
  const has = (id: number, other: number) => Boolean(db.prepare('SELECT 1 FROM friendships WHERE a=? AND b=?').get(Math.min(id,other),Math.max(id,other)))
  const muted = (id: number) => Boolean(db.prepare('SELECT 1 FROM moderation WHERE character_id=? AND muted=1').get(id))
  const count = (query: string, id: number) => (db.prepare<[number], { total: number }>(query).get(id)?.total ?? 0)
  const unread = (id: number) => ({
    news: count('SELECT count(*) AS total FROM news n WHERE NOT EXISTS (SELECT 1 FROM news_reads r WHERE r.news_id=n.id AND r.character_id=?)',id),
    pm: count('SELECT count(*) AS total FROM private_messages WHERE recipient=? AND read=0',id),
    friends: count('SELECT count(*) AS total FROM friend_requests WHERE recipient=?',id),
  })
  const requireOther = (id: number, other: number) => {
    if (id === other || !profiles.row.get(other)) throw new Error('Jogador indisponível.')
  }
  const reply = db.transaction((id: number, other: number, accept: boolean) => {
    requireOther(id,other)
    const request = db.prepare('SELECT 1 FROM friend_requests WHERE recipient=? AND sender=?').get(id,other)
    if (!request) throw new Error('Pedido indisponível.')
    if (accept) {
      if (getFriends(id).length >= FRIEND_LIMIT || getFriends(other).length >= FRIEND_LIMIT) throw new Error('Limite de amigos atingido.')
      db.prepare('INSERT OR IGNORE INTO friendships VALUES(?,?)').run(Math.min(id,other),Math.max(id,other))
    }
    db.prepare('DELETE FROM friend_requests WHERE recipient=? AND sender=?').run(id,other)
    if (accept) db.prepare('DELETE FROM friend_requests WHERE recipient=? AND sender=?').run(other,id)
    return success
  })
  function run(id: number, command: SocialCommand) {
    const now = clock()
    switch (command.kind) {
      case 'social':
        return {
          friends: getFriends(id).map(row => markOnline(row,id)),
          pending: db.prepare<[number], Identity>(`
            SELECT c.id,c.nome AS name FROM friend_requests r JOIN characters c ON c.id=r.sender
            JOIN accounts a ON a.id=c.account_id WHERE r.recipient=? AND a.retired=0 ORDER BY r.created DESC
          `).all(id).map(row => markOnline(row,id)),
        }
      case 'search': {
        const query = fold(command.text).replace(/[\\%_]/g, '\\$&')
        const rows = db.prepare<[number,string,number,number], Identity>(`
          SELECT c.id,c.nome AS name FROM characters c JOIN accounts a ON a.id=c.account_id
          WHERE c.id<>? AND c.name_key IS NOT NULL AND a.retired=0 AND c.name_key LIKE ? ESCAPE '\\'
          ORDER BY c.nome COLLATE NOCASE,c.id LIMIT ? OFFSET ?
        `).all(id,`%${query}%`,SEARCH_PAGE + 1,command.page * SEARCH_PAGE)
        return { players: rows.slice(0,SEARCH_PAGE).map(row => markOnline(row,id)), more: rows.length > SEARCH_PAGE }
      }
      case 'friendRequest':
        requireOther(id,command.id)
        if (has(id,command.id)) throw new Error('Este jogador já é seu amigo.')
        if (getFriends(id).length >= FRIEND_LIMIT || getFriends(command.id).length >= FRIEND_LIMIT) throw new Error('Limite de amigos atingido.')
        if (db.prepare('SELECT 1 FROM friend_requests WHERE recipient=? AND sender=?').get(id,command.id)) return reply(id,command.id,true)
        if (count('SELECT count(*) AS total FROM friend_requests WHERE sender=?',id) >= FRIEND_LIMIT) throw new Error('Limite de pedidos atingido.')
        db.prepare('INSERT OR IGNORE INTO friend_requests VALUES(?,?,?)').run(id,command.id,now)
        return success
      case 'friendReply': return reply(id,command.id,command.accept)
      case 'friendRemove':
        db.prepare('DELETE FROM friendships WHERE a=? AND b=?').run(Math.min(id,command.id),Math.max(id,command.id))
        return success
      case 'news':
        return db.prepare<[number], { id:number; title:string; text:string; created:number; read:number }>(`
          SELECT n.id,n.title,n.text,n.created,(r.news_id IS NOT NULL) AS read FROM news n LEFT JOIN news_reads r ON r.news_id=n.id AND r.character_id=? ORDER BY n.created DESC,n.id DESC
        `).all(id).map(row => ({ ...row, read: Boolean(row.read) }))
      case 'newsRead':
        db.prepare('INSERT OR IGNORE INTO news_reads SELECT id,? FROM news WHERE id=?').run(id,command.id)
        return success
      case 'pm':
        return db.prepare<[number], { id:number; sender:number; name:string; text:string; created:number; read:number }>(`
          SELECT m.id,m.sender,c.nome AS name,m.text,m.created,m.read FROM private_messages m JOIN characters c ON c.id=m.sender WHERE m.recipient=? ORDER BY m.id DESC
        `).all(id).map(row => ({ ...row, read: Boolean(row.read) }))
      case 'pmRead':
        db.prepare('UPDATE private_messages SET read=1 WHERE recipient=? AND id=?').run(id,command.id)
        return success
      case 'badges': return unread(id)
      case 'vip': return { expires: profiles.vip(id,now) }
      case 'feedback':
        return db.transaction(() => {
          db.prepare('DELETE FROM feedback_rate WHERE created<=?').run(now - FEEDBACK_WINDOW)
          if (count('SELECT count(*) AS total FROM feedback_rate WHERE character_id=?',id) >= FEEDBACK_LIMIT) throw new Error('Você pode enviar até três feedbacks por hora.')
          db.prepare('INSERT INTO feedback_rate VALUES(?,?)').run(id,now)
          db.prepare('INSERT INTO feedback(character_id,category,text,created) VALUES(?,?,?,?)').run(id,command.category,command.text,now)
          return success
        })()
    }
  }
  const sendPm = db.transaction((sender: number, recipient: number, body: string) => {
    if (muted(sender)) throw new Error('Você está mutado.')
    requireOther(sender,recipient)
    if (!body.trim() || Array.from(body).length > CHAT_LIMIT) throw new Error('Use uma mensagem de até 120 caracteres.')
    const query = db.prepare<[number,number], { total: number }>('SELECT count(*) AS total FROM private_messages WHERE sender=? AND recipient=? AND read=0')
    if ((query.get(sender,recipient)?.total ?? 0) >= PRIVATE_UNREAD_PAIR_LIMIT) throw new Error('O destinatário tem 20 mensagens suas ainda não lidas.')
    db.prepare('INSERT INTO private_messages(sender,recipient,text,created) VALUES(?,?,?,?)').run(sender,recipient,body,clock())
    db.prepare('DELETE FROM private_messages WHERE recipient=? AND id NOT IN (SELECT id FROM private_messages WHERE recipient=? ORDER BY id DESC LIMIT ?)').run(recipient,recipient,PRIVATE_LIMIT)
  })
  function whisper(sender: Session, raw: string, now: number, badWords: string[]) {
    if (muted(sender.id)) throw new Error('Você está mutado.')
    if (now - sender.lastChatAt < 1000) throw new Error('Aguarde um segundo entre mensagens.')
    sender.lastChatAt = now
    const normalized = raw.replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim()
    const [, name, content] = normalized.match(/^\/w\s+(\S+)\s+(.+)$/i) ?? []
    if (!name || !content) throw new Error('Use /w nome mensagem.')
    const oldGuest = /^player#\d+$/i.test(name) ? live.get(Number(name.slice(7))) : undefined
    const target = profiles.findName(name) ?? (oldGuest?.name === 'player' ? { id: oldGuest.id, name: `player#${oldGuest.id}` } : undefined)
    if (!target) throw new Error('Jogador não encontrado.')
    const blocked = new Set(badWords.map(fold))
    const text = content.replace(/[\p{L}\p{M}\p{N}]+/gu, word => blocked.has(fold(word)) ? '*'.repeat(Array.from(word).length) : word)
    sendPm(sender.id,target.id,text)
    return { target, text }
  }
  return { run, unread, sendPm, whisper, getFriends, has, muted }
}
export type Social = ReturnType<typeof createSocial>
