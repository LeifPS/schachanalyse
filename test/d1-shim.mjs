// Kleiner Ersatz für Cloudflare D1 auf Basis von node:sqlite, nur für Tests.
import { DatabaseSync } from 'node:sqlite';

class Stmt {
  constructor(db, sql, args = []) { this.db = db; this.sql = sql; this.args = args; }
  bind(...args) { return new Stmt(this.db, this.sql, args); }
  _run() { return this.db.prepare(this.sql).all(...this.args); }
  async first() { return this._run()[0] ?? null; }
  async all() { return { results: this._run() }; }
  async run() { this._run(); return { success: true }; }
}

export function d1() {
  const db = new DatabaseSync(':memory:');
  return {
    raw: db,
    prepare: sql => new Stmt(db, sql),
    async batch(stmts) {
      db.exec('BEGIN');
      try { const out = stmts.map(s => ({ results: s._run() })); db.exec('COMMIT'); return out; }
      catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
}
