import Database from 'better-sqlite3'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { COLORS } from '../shared/config/index.js'
import { createAuth } from '../server/src/auth/email.js'
import { createStore } from '../server/src/db.js'

it('migra uma base da Etapa 1 duas vezes preservando token, personagem, saldo e auditoria', () => {
  const dir = mkdtempSync(join(tmpdir(),'terralume-migrate-'))
  const path = join(dir,'legacy.sqlite')
  const token = 'a'.repeat(64)
  try {
    const old = new Database(path)
    old.exec(`
      CREATE TABLE accounts(id INTEGER PRIMARY KEY,token TEXT NOT NULL UNIQUE,criado_em INTEGER NOT NULL);
      CREATE TABLE characters(id INTEGER PRIMARY KEY,account_id INTEGER NOT NULL UNIQUE REFERENCES accounts(id),nome TEXT NOT NULL,x REAL NOT NULL,y REAL NOT NULL,gralats INTEGER NOT NULL DEFAULT 0,coracoes INTEGER NOT NULL,cores TEXT NOT NULL,tempo_jogado INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE character_stats(character_id INTEGER PRIMARY KEY REFERENCES characters(id),baddy_kills INTEGER NOT NULL DEFAULT 0,baddy_streak INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE gralat_transactions(id INTEGER PRIMARY KEY,character_id INTEGER NOT NULL REFERENCES characters(id),valor INTEGER NOT NULL,motivo TEXT NOT NULL,data INTEGER NOT NULL);
    `)
    old.prepare('INSERT INTO accounts VALUES(1,?,100)').run(token)
    old.prepare('INSERT INTO characters VALUES(1,1,\'player\',656,688,5,2,?,9000)').run(JSON.stringify(COLORS))
    old.exec("INSERT INTO character_stats VALUES(1,2,1); INSERT INTO gralat_transactions VALUES(1,1,5,'grass_drop',200)")
    old.close()
    for (let index=0;index<2;index++) {
      const store = createStore(path)
      const auth=createAuth(store,'',async () => {})
      const result=auth.gameLogin(token,'legacy')
      expect(result.character).toMatchObject({ id:1,name:'player',x:656,y:688,gralats:5,hearts:2,playedMs:9000 })
      expect(auth.expiresAt(token)).toBeGreaterThan(Date.now())
      expect(store.db.prepare('SELECT * FROM gralat_transactions').all()).toHaveLength(1)
      expect(store.db.prepare('SELECT baddy_kills FROM character_stats WHERE character_id=1').get()).toEqual({ baddy_kills:2 })
      store.close()
    }
  } finally { rmSync(dir,{recursive:true,force:true}) }
})
