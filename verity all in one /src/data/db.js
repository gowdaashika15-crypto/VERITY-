/**
 * SQLite database layer.
 *
 * Single file at ./verity.db (relative to the backend root). Schema is
 * created on first run; subsequent runs reuse the existing file.
 *
 * The schema is intentionally close to the Open Contracting Data Standard
 * shape (parties, awards, contract amounts, milestones) so an OCDS export
 * is a SELECT away.
 */

const path = require('path');
const Database = require('better-sqlite3');

const DB_PATH = process.env.VERITY_DB || path.join(__dirname, '..', '..', 'verity.db');

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS panchayats (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    state       TEXT NOT NULL,
    district    TEXT NOT NULL,
    population  INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS transactions (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    panchayat_id    TEXT NOT NULL REFERENCES panchayats(id),
    vendor_name     TEXT NOT NULL,
    vendor_age_days INTEGER NOT NULL,
    amount          INTEGER NOT NULL,
    purpose         TEXT NOT NULL,
    scheme          TEXT NOT NULL,
    risk_score      REAL NOT NULL DEFAULT 0,
    is_anomaly      INTEGER NOT NULL DEFAULT 0,
    flags           TEXT NOT NULL DEFAULT '[]',
    recommendation  TEXT NOT NULL DEFAULT 'APPROVE',
    timestamp       TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_tx_panchayat ON transactions(panchayat_id);
  CREATE INDEX IF NOT EXISTS idx_tx_vendor    ON transactions(vendor_name);
  CREATE INDEX IF NOT EXISTS idx_tx_timestamp ON transactions(timestamp);

  CREATE TABLE IF NOT EXISTS sms_subscriptions (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    phone        TEXT NOT NULL,
    panchayat_id TEXT REFERENCES panchayats(id),
    language     TEXT NOT NULL DEFAULT 'en',
    created_at   TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(phone, panchayat_id)
  );
`);

// Prepared statements — better-sqlite3 caches these for performance
const stmts = {
  insertPanchayat: db.prepare(`
    INSERT OR REPLACE INTO panchayats (id, name, state, district, population)
    VALUES (@id, @name, @state, @district, @population)
  `),
  getAllPanchayats: db.prepare(`SELECT * FROM panchayats ORDER BY id`),
  getPanchayat: db.prepare(`SELECT * FROM panchayats WHERE id = ?`),

  insertTransaction: db.prepare(`
    INSERT INTO transactions
      (panchayat_id, vendor_name, vendor_age_days, amount, purpose, scheme,
       risk_score, is_anomaly, flags, recommendation, timestamp)
    VALUES
      (@panchayat_id, @vendor_name, @vendor_age_days, @amount, @purpose, @scheme,
       @risk_score, @is_anomaly, @flags, @recommendation, @timestamp)
  `),
  getAllTransactions: db.prepare(`SELECT * FROM transactions ORDER BY timestamp DESC`),
  getTransactionsByPanchayat: db.prepare(`
    SELECT * FROM transactions WHERE panchayat_id = ? ORDER BY timestamp DESC
  `),
  getRecentTransactions: db.prepare(`
    SELECT * FROM transactions ORDER BY timestamp DESC LIMIT ?
  `),
  countTransactions: db.prepare(`SELECT COUNT(*) AS c FROM transactions`),
  clearTransactions: db.prepare(`DELETE FROM transactions`),

  insertSubscription: db.prepare(`
    INSERT OR IGNORE INTO sms_subscriptions (phone, panchayat_id, language)
    VALUES (?, ?, ?)
  `),
  getSubscriptions: db.prepare(`SELECT * FROM sms_subscriptions ORDER BY created_at DESC`),
};

/**
 * Parse the JSON flags column on the way out so callers get a real array.
 */
function hydrateTx(row) {
  if (!row) return row;
  return { ...row, flags: JSON.parse(row.flags || '[]'), is_anomaly: !!row.is_anomaly };
}

module.exports = {
  db,
  DB_PATH,
  stmts,
  hydrateTx,
  // High-level helpers
  getAllPanchayats: () => stmts.getAllPanchayats.all(),
  getPanchayat: (id) => stmts.getPanchayat.get(id),
  getAllTransactions: () => stmts.getAllTransactions.all().map(hydrateTx),
  getTransactionsByPanchayat: (id) =>
    stmts.getTransactionsByPanchayat.all(id).map(hydrateTx),
  getRecentTransactions: (n) => stmts.getRecentTransactions.all(n).map(hydrateTx),
  insertTransaction: (tx) => stmts.insertTransaction.run({
    ...tx,
    flags: JSON.stringify(tx.flags || []),
    is_anomaly: tx.is_anomaly ? 1 : 0,
  }),
  insertPanchayat: (p) => stmts.insertPanchayat.run(p),
  insertSubscription: (phone, panchayat_id, language) =>
    stmts.insertSubscription.run(phone, panchayat_id, language),
  getSubscriptions: () => stmts.getSubscriptions.all(),
  count: () => stmts.countTransactions.get().c,
  clear: () => stmts.clearTransactions.run(),
};
