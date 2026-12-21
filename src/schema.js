// Tabellen für Konten und Geräte-Abgleich (Cloudflare D1). Werden beim ersten
// Aufruf automatisch angelegt, es ist keine Migration nötig.
export const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    pass TEXT NOT NULL,
    cc_user TEXT,
    cc_verified INTEGER NOT NULL DEFAULT 0,
    cc_code TEXT,
    rev INTEGER NOT NULL DEFAULT 0,
    created INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires INTEGER NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id)',
  `CREATE TABLE IF NOT EXISTS data (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    k TEXT NOT NULL,
    v TEXT NOT NULL,
    rev INTEGER NOT NULL,
    PRIMARY KEY (user_id, k)
  )`,
  'CREATE INDEX IF NOT EXISTS data_rev ON data(user_id, rev)',
  `CREATE TABLE IF NOT EXISTS throttle (
    k TEXT PRIMARY KEY,
    n INTEGER NOT NULL,
    until INTEGER NOT NULL
  )`,
];
// Spalten: users.pass = PBKDF2-SHA256 „iter$salt$hash“; sessions.token = SHA-256
// des Tokens (das Token selbst kennt nur das Gerät); data.rev = fortlaufender
// Zähler je Konto, mit dem Geräte nur Neues abholen.
