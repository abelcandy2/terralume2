import type Database from 'better-sqlite3'

const migrations = [
  `
  ALTER TABLE accounts ADD COLUMN email TEXT;
  ALTER TABLE accounts ADD COLUMN verified INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE accounts ADD COLUMN role TEXT NOT NULL DEFAULT 'player';
  ALTER TABLE accounts ADD COLUMN retired INTEGER NOT NULL DEFAULT 0;
  CREATE UNIQUE INDEX accounts_email ON accounts(email);
  CREATE TABLE login_codes (id TEXT PRIMARY KEY, email TEXT NOT NULL, ip TEXT NOT NULL, purpose TEXT NOT NULL, guest_id INTEGER, hash TEXT NOT NULL, issued INTEGER NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, verified INTEGER NOT NULL DEFAULT 0, used INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX login_code_limits ON login_codes(issued, email, ip);
  CREATE TABLE sessions (hash TEXT PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES accounts(id), expires INTEGER NOT NULL, admin_until INTEGER NOT NULL DEFAULT 0);
  `,
  `
  ALTER TABLE characters ADD COLUMN country TEXT NOT NULL DEFAULT '';
  ALTER TABLE characters ADD COLUMN language TEXT NOT NULL DEFAULT 'Português';
  ALTER TABLE characters ADD COLUMN timezone TEXT NOT NULL DEFAULT 'America/Sao_Paulo';
  ALTER TABLE characters ADD COLUMN gender TEXT NOT NULL DEFAULT '';
  ALTER TABLE characters ADD COLUMN birthday TEXT NOT NULL DEFAULT '';
  ALTER TABLE characters ADD COLUMN bio TEXT NOT NULL DEFAULT '';
  ALTER TABLE characters ADD COLUMN renamed INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE characters ADD COLUMN alignment INTEGER NOT NULL DEFAULT 50;
  CREATE UNIQUE INDEX characters_unique_name ON characters(nome COLLATE NOCASE) WHERE lower(nome) <> 'player';
  CREATE TABLE character_appearance (character_id INTEGER PRIMARY KEY REFERENCES characters(id), cosmetics TEXT NOT NULL);
  CREATE TABLE player_settings (account_id INTEGER PRIMARY KEY REFERENCES accounts(id), options TEXT NOT NULL);
  `,
  `
  CREATE TABLE inventory_items (character_id INTEGER NOT NULL REFERENCES characters(id), item_id TEXT NOT NULL, quantity INTEGER NOT NULL CHECK(quantity >= 0), PRIMARY KEY(character_id,item_id));
  CREATE TABLE equipped_slots (character_id INTEGER NOT NULL REFERENCES characters(id), slot INTEGER NOT NULL CHECK(slot IN (1,2)), item_id TEXT, PRIMARY KEY(character_id,slot));
  `,
  `
  ALTER TABLE character_stats ADD COLUMN kills INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE character_stats ADD COLUMN kill_streak INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE character_stats ADD COLUMN spar_wins INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE character_stats ADD COLUMN spar_losses INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE character_stats ADD COLUMN spar_streak INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE character_stats ADD COLUMN carnival_wins INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE character_stats ADD COLUMN ctf_wins INTEGER NOT NULL DEFAULT 0;
  `,
  `
  CREATE TABLE friendships (a INTEGER NOT NULL REFERENCES characters(id), b INTEGER NOT NULL REFERENCES characters(id), CHECK(a < b), PRIMARY KEY(a,b));
  CREATE TABLE friend_requests (sender INTEGER NOT NULL REFERENCES characters(id), recipient INTEGER NOT NULL REFERENCES characters(id), created INTEGER NOT NULL, PRIMARY KEY(sender,recipient));
  CREATE TABLE private_messages (id INTEGER PRIMARY KEY, sender INTEGER NOT NULL REFERENCES characters(id), recipient INTEGER NOT NULL REFERENCES characters(id), text TEXT NOT NULL, created INTEGER NOT NULL, read INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX private_recipient ON private_messages(recipient,id);
  CREATE TABLE news (id INTEGER PRIMARY KEY, title TEXT NOT NULL, text TEXT NOT NULL, created INTEGER NOT NULL);
  CREATE TABLE news_reads (news_id INTEGER NOT NULL REFERENCES news(id) ON DELETE CASCADE, character_id INTEGER NOT NULL REFERENCES characters(id), PRIMARY KEY(news_id,character_id));
  CREATE TABLE feedback (id INTEGER PRIMARY KEY, character_id INTEGER NOT NULL REFERENCES characters(id), category TEXT NOT NULL, text TEXT NOT NULL, created INTEGER NOT NULL, read INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE feedback_rate (character_id INTEGER NOT NULL, created INTEGER NOT NULL);
  CREATE INDEX feedback_rate_player ON feedback_rate(character_id,created);
  CREATE TABLE vip (character_id INTEGER PRIMARY KEY REFERENCES characters(id), expires INTEGER NOT NULL);
  `,
  `
  CREATE TABLE ranking_scores (character_id INTEGER NOT NULL REFERENCES characters(id), metric TEXT NOT NULL, period_type TEXT NOT NULL, period_key TEXT NOT NULL, value INTEGER NOT NULL, PRIMARY KEY(character_id,metric,period_type,period_key));
  CREATE TABLE ranking_kills (attacker INTEGER NOT NULL, victim INTEGER NOT NULL, last_counted INTEGER NOT NULL, PRIMARY KEY(attacker,victim));
  CREATE TABLE awards (character_id INTEGER NOT NULL REFERENCES characters(id), metric TEXT NOT NULL, period_key TEXT NOT NULL, position INTEGER NOT NULL, tipo TEXT NOT NULL, notified INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(character_id,metric,period_key));
  CREATE TABLE ranking_months (metric TEXT NOT NULL, period_key TEXT NOT NULL, PRIMARY KEY(metric,period_key));
  `,
  `
  CREATE TABLE admin_logs (id INTEGER PRIMARY KEY, action TEXT NOT NULL, target INTEGER, params TEXT NOT NULL, created INTEGER NOT NULL, success INTEGER NOT NULL);
  CREATE TABLE bans (id INTEGER PRIMARY KEY, account_id INTEGER NOT NULL, ip TEXT NOT NULL, reason TEXT NOT NULL, expires INTEGER NOT NULL);
  CREATE INDEX bans_account ON bans(account_id,expires);
  CREATE INDEX bans_ip ON bans(ip,expires);
  CREATE TABLE moderation (character_id INTEGER PRIMARY KEY, muted INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE runtime_config (id INTEGER PRIMARY KEY CHECK(id=1), settings TEXT NOT NULL);
  `,
  `
  ALTER TABLE characters ADD COLUMN name_key TEXT;
  UPDATE characters SET name_key=lower(nome) WHERE lower(nome)<>'player';
  CREATE UNIQUE INDEX characters_name_key ON characters(name_key) WHERE name_key IS NOT NULL;
  `,
]

export function migrate(db: Database.Database) {
  const version = db.pragma('user_version', { simple: true }) as number
  if (version > migrations.length) throw new Error('Banco criado por versão mais recente.')
  for (let i = version; i < migrations.length; i++) db.transaction(() => {
    db.exec(migrations[i])
    db.pragma(`user_version = ${i + 1}`)
  })()
}
