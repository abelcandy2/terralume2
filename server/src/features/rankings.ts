import type { Runtime } from '../../../shared/config/game.js'
import type { Metric, Period } from '../../../shared/rankings.js'
import type { Store } from '../db.js'
import type { Session } from '../session.js'

const formatters = new Map<string,Intl.DateTimeFormat>()
const two = (n: number) => String(n).padStart(2,'0')
export function periodKeys(now: number, timezone: string): Record<Period,string> {
  let formatter = formatters.get(timezone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA',{ timeZone: timezone, year:'numeric', month:'2-digit', day:'2-digit' })
    formatters.set(timezone,formatter)
  }
  const fields = Object.fromEntries(formatter.formatToParts(now).map(({ type,value }) => [type,Number(value)]))
  const { year, month, day } = fields
  const thursday = new Date(Date.UTC(year,month-1,day))
  thursday.setUTCDate(thursday.getUTCDate() + 3 - (thursday.getUTCDay()+6)%7)
  const weekYear = thursday.getUTCFullYear()
  const week = Math.ceil(((thursday.getTime()-Date.UTC(weekYear,0,1))/86_400_000 + 1)/7)
  return { day:`${year}-${two(month)}-${two(day)}`, week:`${weekYear}-W${two(week)}`, month:`${year}-${two(month)}` }
}
interface Row { id:number; name:string; value:number; position:number }

export function createRankings({ db }: Store, config: () => Runtime, clock = Date.now) {
  const increment = db.prepare('INSERT INTO ranking_scores VALUES(?,?,?,?,1) ON CONFLICT DO UPDATE SET value=value+1')
  const scoreboard = `
    SELECT s.character_id AS id,c.nome AS name,s.value,
      row_number() OVER(ORDER BY s.value DESC,s.character_id ASC) AS position
    FROM ranking_scores s JOIN characters c ON c.id=s.character_id JOIN accounts a ON a.id=c.account_id
    WHERE s.metric=? AND s.period_type=? AND s.period_key=? AND s.value>0 AND a.retired=0
      AND NOT EXISTS (SELECT 1 FROM bans b WHERE b.account_id=a.id AND b.expires>?)
  `
  const top = db.prepare<[Metric,Period,string,number], Row>(`${scoreboard} ORDER BY position LIMIT 50`)
  const isBanned = db.prepare<[number,number]>('SELECT 1 FROM bans b JOIN characters c ON c.account_id=b.account_id WHERE c.id=? AND b.expires>?')
  const award = db.prepare('INSERT OR IGNORE INTO awards(character_id,metric,period_key,position,tipo) VALUES(?,?,?,?,?)')
  const pending = db.prepare<[string], { metric:Metric; period_key:string }>(`
    SELECT DISTINCT s.metric,s.period_key FROM ranking_scores s WHERE s.period_type='month' AND s.period_key<?
      AND NOT EXISTS(SELECT 1 FROM ranking_months m WHERE m.metric=s.metric AND m.period_key=s.period_key)
  `)
  const runMonthly = db.transaction((now = clock()) => {
    const key = periodKeys(now,config().timezone).month
    for (const batch of pending.all(key)) {
      for (const row of top.all(batch.metric,'month',batch.period_key,now)) {
        const type = ['Ouro','Prata','Bronze'][row.position-1] ?? 'Participação'
        award.run(row.id,batch.metric,batch.period_key,row.position,type)
      }
      db.prepare('INSERT OR IGNORE INTO ranking_months VALUES(?,?)').run(batch.metric,batch.period_key)
    }
  })
  const score = db.transaction((player: Session, metric: Metric, victim?: Session) => {
    const now = clock()
    const settings = config()
    if (isBanned.get(player.id,now) || (victim && isBanned.get(victim.id,now))) return false
    if (player.owner && (player.god || player.invisible || player.noclip || player.speed)) return false
    if (victim) {
      const pair = db.prepare<[number,number], { last_counted:number }>('SELECT last_counted FROM ranking_kills WHERE attacker=? AND victim=?').get(player.id,victim.id)
      if (pair && now-pair.last_counted < settings.repeatKillMs) return false
      db.prepare('INSERT INTO ranking_kills VALUES(?,?,?) ON CONFLICT DO UPDATE SET last_counted=excluded.last_counted').run(player.id,victim.id,now)
    }
    const keys = periodKeys(now,settings.timezone)
    for (const period of ['day','week','month'] as const) increment.run(player.id,metric,period,keys[period])
    return true
  })
  function view(id: number, metric: Metric, period: Period) {
    const now = clock()
    const key = periodKeys(now, config().timezone)[period]
    const rows = top.all(metric,period,key,now)
    const self = rows.find(row => row.id === id) ?? db.prepare<[Metric,Period,string,number,number], Row>(`SELECT * FROM (${scoreboard}) WHERE id=?`).get(metric,period,key,now,id) ?? null
    return { rows,self,key }
  }
  function unseen(id: number) {
    return db.prepare<[number], { metric:Metric; tipo:string; period_key:string }>('SELECT metric,tipo,period_key FROM awards WHERE character_id=? AND notified=0 ORDER BY period_key').all(id)
  }
  const markNotified = (id: number) => db.prepare('UPDATE awards SET notified=1 WHERE character_id=?').run(id)
  return { view, score, runMonthly, unseen, markNotified }
}
