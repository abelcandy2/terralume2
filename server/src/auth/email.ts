import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import nodemailer from 'nodemailer'
import type { Store } from '../db.js'
import {
  ADMIN_UNLOCK_MS, CODE_ATTEMPTS, CODE_EMAIL_LIMIT, CODE_IP_LIMIT, CODE_MS, SESSION_MS,
} from '../../../shared/config/account.js'

type Purpose = 'identify' | 'admin'
interface Account { id: number; email: string | null; verified: number; retired: number; characterId: number }
interface Code { id: string; email: string; purpose: Purpose; guest_id: number | null; hash: string; expires: number; attempts: number; used: number; verified: number }
export const normalizeEmail = (email: string) => email.trim().toLowerCase()
const digest = (token: string) => createHash('sha256').update(token).digest('hex')
export type Mailer = (email: string, code: string, purpose: Purpose) => Promise<void>

export function smtpMailer(env: NodeJS.ProcessEnv): Mailer {
  const port = Number(env.SMTP_PORT ?? 587)
  const transport = env.SMTP_HOST ? nodemailer.createTransport({
    host: env.SMTP_HOST, port, secure: port === 465, requireTLS: port !== 465,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  }) : undefined
  return async (to, code, purpose) => {
    if (!transport) { console.info(`[SMTP dev] ${purpose} ${to} código ${code}`); return }
    await transport.sendMail({
      from: env.MAIL_FROM ?? env.SMTP_USER, to, subject: 'Código do Vilarejo Terralume',
      text: `Seu código de uso único é ${code}. Ignore esta mensagem se não solicitou acesso.`,
    })
  }
}

export function createAuth(store: Store, ownerEmail: string, mail: Mailer, clock = Date.now) {
  const { db } = store
  const owner = normalizeEmail(ownerEmail)
  const secret = randomBytes(32)
  const lookup = 'SELECT a.id,a.email,a.verified,a.retired,c.id AS characterId FROM accounts a JOIN characters c ON c.account_id=a.id'
  const hashCode = (id: string, code: string) => createHmac('sha256', secret).update(id).update(code).digest()
  const role = (account?: Account) => account?.verified && owner && account.email === owner ? 'owner' as const : 'player' as const
  const banned = (accountId: number | undefined, ip: string) => {
    const exempt = owner && accountId && db.prepare('SELECT 1 FROM accounts WHERE id=? AND email=? AND verified=1').get(accountId,owner)
    return Boolean(db.prepare('SELECT 1 FROM bans WHERE expires>? AND (account_id=? OR ip=?)').get(clock(), accountId ?? -1, exempt ? null : ip))
  }
  function accountByToken(token?: string): Account | undefined {
    if (!token) return
    return db.prepare<[string, number, string], Account>(`${lookup} WHERE a.retired=0 AND (
      a.id=(SELECT account_id FROM sessions WHERE hash=? AND expires>?) OR (a.verified=0 AND a.token=?)
    )`).get(digest(token), clock(), token)
  }

  const registerToken = (id: number, token: string) => {
    db.prepare('INSERT INTO sessions(hash,account_id,expires) VALUES(?,?,?)').run(digest(token),id,clock()+SESSION_MS)
  }
  function gameLogin(token: string | undefined, ip: string) {
    const account = accountByToken(token)
    if (banned(account?.id, ip)) throw new Error('Acesso suspenso.')
    if (account && token) {
      const original = db.prepare<[number], { token: string }>('SELECT token FROM accounts WHERE id=?').get(account.id)
      const character = original && store.getCharacter(original.token)
      if (character) {
        if (original.token === token && !account.verified) db.transaction(() => {
          db.prepare('UPDATE accounts SET token=? WHERE id=?').run(randomBytes(32).toString('hex'),account.id)
          registerToken(account.id,token)
        })()
        return { token, character, account }
      }
    }
    const fresh = randomBytes(32).toString('hex')
    store.createGuest(fresh, clock())
    const character = store.getCharacter(fresh)
    const created = accountByToken(fresh)
    if (!character || !created) throw new Error('Não foi possível criar convidado.')
    const guestToken = randomBytes(32).toString('hex')
    registerToken(created.id,guestToken)
    return { token:guestToken, character, account:created }
  }

  async function request(email: string, ip: string, guest: Account | undefined, purpose: Purpose = 'identify') {
    email = normalizeEmail(email)
    if (banned(guest?.id, ip)) throw new Error('Acesso suspenso.')
    const now = clock()
    const since = now - CODE_MS
    for (const [column, value, limit] of [['email', email, CODE_EMAIL_LIMIT], ['ip', ip, CODE_IP_LIMIT]] as const) {
      const query = db.prepare<[number, string, string], { total: number }>(`SELECT count(*) AS total FROM login_codes WHERE issued>? AND ${column}=? AND purpose=?`)
      if ((query.get(since, value, purpose)?.total ?? 0) >= limit) throw new Error('Limite de códigos atingido. Tente em alguns minutos.')
    }
    db.prepare('DELETE FROM login_codes WHERE issued<?').run(now - 2 * CODE_MS)
    const id = randomBytes(18).toString('hex')
    const code = String(randomInt(1_000_000)).padStart(6, '0')
    db.prepare('INSERT INTO login_codes(id,email,ip,purpose,guest_id,hash,issued,expires) VALUES(?,?,?,?,?,?,?,?)')
      .run(id, email, ip, purpose, guest?.id ?? null, hashCode(id, code).toString('hex'), now, now + (purpose === 'admin' ? ADMIN_UNLOCK_MS : CODE_MS))
    try { await mail(email, code, purpose) }
    catch { throw new Error('Não foi possível enviar o e-mail. Tente novamente mais tarde.') }
    return { id }
  }

  function verify(id: string, code: string, guest: Account | undefined, ip: string, purpose: Purpose, confirm = false, token?: string) {
    const row = db.prepare<[string], Code>('SELECT * FROM login_codes WHERE id=?').get(id)
    if (!row || row.purpose !== purpose || row.guest_id !== (guest?.id ?? null) || row.used || row.expires <= clock()) throw new Error('Código expirado ou já utilizado.')
    if (row.attempts >= CODE_ATTEMPTS) throw new Error('Limite de tentativas atingido.')
    if (!timingSafeEqual(Buffer.from(row.hash, 'hex'), hashCode(id, code))) {
      db.prepare('UPDATE login_codes SET attempts=attempts+1 WHERE id=?').run(id)
      throw new Error('Código incorreto.')
    }
    if (purpose === 'admin') {
      if (role(guest) !== 'owner' || !token || guest?.email !== row.email) throw new Error('Acesso restrito.')
      db.transaction(() => {
        db.prepare('UPDATE login_codes SET used=1 WHERE id=?').run(id)
        db.prepare('UPDATE sessions SET admin_until=? WHERE hash=? AND account_id=?').run(clock() + ADMIN_UNLOCK_MS, digest(token), guest?.id)
      })()
      return { ok: true } as const
    }
    const existing = db.prepare<[string], Account>(`${lookup} WHERE a.email=? AND a.verified=1 AND a.retired=0`).get(row.email)
    if (banned(existing?.id ?? guest?.id, ip)) throw new Error('Acesso suspenso.')
    if (existing && guest && guest.id !== existing.id && !guest.verified && !confirm) {
      return { confirm: true } as const
    }
    return db.transaction(() => {
      let account = existing ?? guest
      if (!existing && (!account || account.verified)) account = gameLogin(undefined, ip).account
      if (!account) throw new Error('Conta indisponível.')
      if (guest && !guest.verified) {
        db.prepare('DELETE FROM sessions WHERE account_id=?').run(guest.id)
        if (guest.id !== account.id) {
          db.prepare('UPDATE accounts SET retired=1 WHERE id=?').run(guest.id)
          db.prepare("UPDATE characters SET nome='player',name_key=NULL WHERE account_id=?").run(guest.id)
        }
      }
      if (!existing) db.prepare('UPDATE accounts SET token=?, email=?, verified=1 WHERE id=?').run(randomBytes(32).toString('hex'), row.email, account.id)
      const next = randomBytes(32).toString('hex')
      db.prepare('UPDATE accounts SET role=? WHERE id=?').run(role({ ...account, email: row.email, verified: 1 }), account.id)
      registerToken(account.id,next)
      db.prepare('UPDATE login_codes SET used=1 WHERE id=?').run(id)
      return { token: next, characterId: account.characterId, previousId: guest?.characterId } as const
    })()
  }

  const logout = (token: string) => {
    db.prepare('DELETE FROM sessions WHERE hash=?').run(digest(token))
  }
  const lockAdmin = (token: string) => db.prepare('UPDATE sessions SET admin_until=0 WHERE hash=?').run(digest(token))
  const expiresAt = (token: string) => db.prepare<[string], { expires:number }>('SELECT expires FROM sessions WHERE hash=?').get(digest(token))?.expires
  const adminUnlocked = (token: string) => Boolean(db.prepare('SELECT 1 FROM sessions WHERE hash=? AND expires>? AND admin_until>?').get(digest(token), clock(), clock()))
  return { accountByToken, gameLogin, request, verify, role, banned, logout, lockAdmin, expiresAt, adminUnlocked }
}
export type Auth = ReturnType<typeof createAuth>
