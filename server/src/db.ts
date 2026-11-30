import Database from 'better-sqlite3'
import { migrate } from './migrations.js'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { COLORS, MAX_HEARTS, SPAWN } from '../../shared/config/index.js'
import { colorsSchema, type PlayerColors } from '../../shared/protocol.js'

interface StoredCharacter {
  id: number; account_id: number; nome: string; x: number; y: number
  gralats: number; coracoes: number; cores: string; tempo_jogado: number
}
export interface Character {
  id: number; name: string; x: number; y: number
  gralats: number; hearts: number; colors: PlayerColors; playedMs: number
}
export type GralatReason = 'grass_drop' | 'monster_drop' | 'guild_create' | 'admin_adjustment'

export function createStore(path: string) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new Database(path)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      id INTEGER PRIMARY KEY, token TEXT NOT NULL UNIQUE, criado_em INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS characters (
      id INTEGER PRIMARY KEY, account_id INTEGER NOT NULL UNIQUE REFERENCES accounts(id),
      nome TEXT NOT NULL, x REAL NOT NULL, y REAL NOT NULL, gralats INTEGER NOT NULL DEFAULT 0,
      coracoes INTEGER NOT NULL, cores TEXT NOT NULL, tempo_jogado INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS character_stats (
      character_id INTEGER PRIMARY KEY REFERENCES characters(id),
      baddy_kills INTEGER NOT NULL DEFAULT 0, baddy_streak INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS gralat_transactions (
      id INTEGER PRIMARY KEY, character_id INTEGER NOT NULL REFERENCES characters(id),
      valor INTEGER NOT NULL, motivo TEXT NOT NULL, data INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS gralat_transactions_character ON gralat_transactions(character_id, id);
  `)
  migrate(db)
  const get = db.prepare<[string], StoredCharacter>(`
    SELECT c.* FROM characters c JOIN accounts a ON c.account_id = a.id WHERE a.token = ?
  `)
  const createAccount = db.prepare('INSERT INTO accounts(token, criado_em) VALUES (?, ?)')
  const createCharacter = db.prepare('INSERT INTO characters(account_id, nome, x, y, coracoes, cores) VALUES (?, ?, ?, ?, ?, ?)')
  const initStats = db.prepare('INSERT INTO character_stats(character_id) VALUES (?)')
  const createGuest = db.transaction((token: string, now: number) => {
    const account = createAccount.run(token, now)
    const character = createCharacter.run(account.lastInsertRowid, 'player', SPAWN.x, SPAWN.y, MAX_HEARTS, JSON.stringify(COLORS))
    initStats.run(character.lastInsertRowid)
  })
  const save = db.prepare('UPDATE characters SET x = ?, y = ?, coracoes = ?, cores = ?, tempo_jogado = ? WHERE id = ?')
  const updateBalance = db.prepare<[number, number, number], { gralats: number }>(`
    UPDATE characters SET gralats = gralats + ? WHERE id = ? AND gralats + ? >= 0 RETURNING gralats
  `)
  const audit = db.prepare('INSERT INTO gralat_transactions(character_id, valor, motivo, data) VALUES (?, ?, ?, ?)')
  const changeGralats = db.transaction((id: number, amount: number, reason: GralatReason, now: number) => {
    if (!Number.isSafeInteger(amount) || amount === 0) throw new Error('Valor de gralats inválido')
    const result = updateBalance.get(amount, id, amount)
    if (!result) throw new Error('Conta inválida ou saldo insuficiente')
    audit.run(id, amount, reason, now)
    return result.gralats
  })
  const kill = db.prepare('UPDATE character_stats SET baddy_kills = baddy_kills + 1, baddy_streak = baddy_streak + 1 WHERE character_id = ?')
  const resetStreak = db.prepare('UPDATE character_stats SET baddy_streak = 0 WHERE character_id = ?')
  return {
    db, createGuest, changeGralats,
    getCharacter(token: string): Character | undefined {
      const row = get.get(token)
      if (!row) return
      const parsed = colorsSchema.safeParse(JSON.parse(row.cores))
      return { id: row.id, name: row.nome, x: row.x, y: row.y, gralats: row.gralats, hearts: row.coracoes, colors: parsed.success ? parsed.data : COLORS, playedMs: row.tempo_jogado }
    },
    save(character: Character) {
      save.run(character.x, character.y, character.hearts, JSON.stringify(character.colors), Math.floor(character.playedMs), character.id)
    },
    kill: (id: number) => kill.run(id),
    resetStreak: (id: number) => resetStreak.run(id),
    close: () => db.close(),
  }
}

export type Store = ReturnType<typeof createStore>
