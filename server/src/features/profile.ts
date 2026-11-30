import { COLORS } from '../../../shared/config/index.js'
import { COSMETICS, NAME_COOLDOWN_MS } from '../../../shared/config/profile.js'
import { DEFAULT_PREFERENCES, colors, cosmetics, preferences, type ProfileCommand, type ProfileView } from '../../../shared/features.js'
import type { Store } from '../db.js'
import type { Session } from '../session.js'

type ProfileRow = Omit<ProfileView, 'own' | 'owner' | 'online' | 'stats' | 'awards' | 'cosmetics' | 'colors' | 'options' | 'optionsStored'> & {
  renamed: number; storedColors: string; email: string | null; accountId: number
}
const noCosmetics = Object.fromEntries(COSMETICS.map(key => [key, 0])) as ProfileView['cosmetics']
export const fold = (value: string) => value.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{M}/gu, '')
const retrieve = <T>(raw: string | undefined, fallback: T): T => raw ? JSON.parse(raw) as T : fallback

export function createProfiles(store: Store, active: Map<number, Session>, ownerEmail: string, badWords: () => string[]) {
  const { db } = store
  const row = db.prepare<[number], ProfileRow>(`
    SELECT c.id, c.nome AS name, c.country, c.language, c.timezone, c.gender, c.birthday, c.bio, c.alignment,
      c.gralats, c.tempo_jogado AS time, c.renamed, c.cores AS storedColors, a.email, a.id AS accountId
    FROM characters c JOIN accounts a ON a.id=c.account_id WHERE c.id=? AND a.retired=0
  `)
  const options = (accountId: number) => retrieve(db.prepare<[number], { options: string }>('SELECT options FROM player_settings WHERE account_id=?').get(accountId)?.options, DEFAULT_PREFERENCES)
  const findName = (name: string) => {
    if (fold(name) === 'player') return
    return db.prepare<[string], { id: number; name: string }>('SELECT c.id,c.nome AS name FROM characters c JOIN accounts a ON a.id=c.account_id WHERE c.name_key=? AND a.retired=0').get(fold(name))
  }
  const appearance = (id: number) => {
    const look = cosmetics.parse(retrieve(db.prepare<[number], { cosmetics: string }>('SELECT cosmetics FROM character_appearance WHERE character_id=?').get(id)?.cosmetics, noCosmetics))
    if ((look.Hat === 4 || look.Accessory === 4) && !vip(id)) {
      if (look.Hat === 4) look.Hat = 0
      if (look.Accessory === 4) look.Accessory = 0
    }
    return look
  }
  const vip = (id: number, now = Date.now()) => db.prepare<[number, number], { expires: number }>('SELECT expires FROM vip WHERE character_id=? AND expires>?').get(id, now)?.expires ?? null

  function view(viewer: number, id: number): ProfileView {
    const data = row.get(id)
    if (!data) throw new Error('Jogador indisponível.')
    const owner = Boolean(ownerEmail && data.email === ownerEmail)
    const own = viewer === id
    const live = active.get(id)
    const settings = options(data.accountId)
    const show = <T>(key: 'country' | 'gender' | 'birthday' | 'time' | 'gralats', value: T): T | null =>
      !own && !owner && settings[key] ? null : value
    const stats = db.prepare<[number], ProfileView['stats']>('SELECT * FROM character_stats WHERE character_id=?').get(id)
    if (!stats) throw new Error('Estatísticas indisponíveis.')
    return {
      id, own, owner, online: Boolean(live), name: data.name, country: show('country', data.country),
      language: data.language, timezone: own ? data.timezone : '', gender: show('gender', data.gender),
      birthday: show('birthday', data.birthday), bio: data.bio, gralats: show('gralats', live?.gralats ?? data.gralats),
      time: show('time', Math.floor((live?.playedMs ?? data.time ?? 0) / 1000)), alignment: live?.alignment ?? data.alignment,
      stats, awards: db.prepare<[number], ProfileView['awards'][number]>('SELECT metric,period_key,position,tipo FROM awards WHERE character_id=? ORDER BY period_key DESC,position').all(id),
      cosmetics: appearance(id), colors: colors.parse(live?.colors ?? retrieve(data.storedColors, COLORS)),
      options: own ? settings : undefined,
      optionsStored: own ? Boolean(db.prepare('SELECT 1 FROM player_settings WHERE account_id=?').get(data.accountId)) : undefined,
    }
  }

  function run(id: number, command: ProfileCommand, now = Date.now()) {
    if (command.kind === 'profile') return view(id, command.id ?? id)
    const data = row.get(id)
    if (!data) throw new Error('Personagem indisponível.')
    const live = active.get(id)
    if (command.kind === 'profileInfo') {
      const input = command.info
      const name = fold(input.name) === 'player' ? 'player' : input.name
      if (!/^[\p{L}\p{N}_]{3,16}$/u.test(name)) throw new Error('Use de 3 a 16 letras, números ou sublinhado.')
      const changed = name !== data.name
      if (changed && data.renamed && now - data.renamed < NAME_COOLDOWN_MS) throw new Error('Aguarde 30 segundos para trocar o nome.')
      const banned = badWords().map(fold)
      if ([name, input.bio].some(value => banned.some(word => fold(value).includes(word)))) throw new Error('O texto contém palavras bloqueadas.')
      const duplicate = findName(name)
      if (duplicate && duplicate.id !== id) throw new Error('Nome já está em uso.')
      try { new Intl.DateTimeFormat('pt-BR', { timeZone: input.timezone }) } catch { throw new Error('Fuso horário inválido.') }
      if (input.birthday && input.birthday > new Date(now).toISOString().slice(0, 10)) throw new Error('Aniversário inválido.')
      db.prepare('UPDATE characters SET nome=?,name_key=?,country=?,language=?,timezone=?,gender=?,birthday=?,bio=?,renamed=? WHERE id=?')
        .run(name, name === 'player' ? null : fold(name), input.country, input.language, input.timezone, input.gender, input.birthday, input.bio, changed ? now : data.renamed, id)
      if (live) live.name = name
    } else if (command.kind === 'profileReset') {
      db.prepare("UPDATE characters SET nome='player',name_key=NULL,renamed=? WHERE id=?").run(now, id)
      if (live) live.name = 'player'
    } else if (command.kind === 'profileOptions') {
      const newOptions = preferences.parse(command.options)
      if (ownerEmail && data.email === ownerEmail) for (const key of ['gralats','time','gender','birthday','country'] as const) newOptions[key] = false
      db.prepare('INSERT INTO player_settings VALUES(?,?) ON CONFLICT(account_id) DO UPDATE SET options=excluded.options').run(data.accountId, JSON.stringify(newOptions))
    } else {
      if ((command.cosmetics.Hat === 4 || command.cosmetics.Accessory === 4) && !vip(id, now)) throw new Error('Cosmético reservado a VIP ativo.')
      db.transaction(() => {
        db.prepare('INSERT INTO character_appearance VALUES(?,?) ON CONFLICT(character_id) DO UPDATE SET cosmetics=excluded.cosmetics').run(id, JSON.stringify(command.cosmetics))
        db.prepare('UPDATE characters SET cores=? WHERE id=?').run(JSON.stringify(command.colors), id)
      })()
      if (live) { live.colors = command.colors; live.cosmetics = command.cosmetics }
    }
    return view(id, id)
  }
  return { run, view, options, appearance, vip, findName, row }
}
export type Profiles = ReturnType<typeof createProfiles>
