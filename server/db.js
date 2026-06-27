'use strict';

const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'hookah.db');

// Гарантируем, что папка существует
const dir = path.dirname(DB_PATH);
if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

/**
 * Инициализация схемы. Идемпотентно — безопасно вызывать многократно.
 */
function init() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS guests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      phone TEXT NOT NULL UNIQUE,
      nickname TEXT NOT NULL,
      internal_name TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_guests_phone ON guests(phone);
    CREATE INDEX IF NOT EXISTS idx_guests_nickname ON guests(nickname);

    CREATE TABLE IF NOT EXISTS staff (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL CHECK(role IN ('master','admin')),
      password_hash TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS tobaccos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      brand TEXT NOT NULL,
      name TEXT NOT NULL,
      name_lc TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_tobaccos_name_lc ON tobaccos(name_lc);
    CREATE UNIQUE INDEX IF NOT EXISTS uq_tobaccos_brand_name ON tobaccos(brand, name);

    CREATE TABLE IF NOT EXISTS visits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guest_id INTEGER NOT NULL,
      staff_id INTEGER,
      visit_date TEXT NOT NULL DEFAULT (datetime('now')),
      mix_json TEXT NOT NULL DEFAULT '[]',
      rating INTEGER,
      comment TEXT DEFAULT '',
      is_favorite INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (guest_id) REFERENCES guests(id) ON DELETE CASCADE,
      FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_visits_guest ON visits(guest_id);
    CREATE INDEX IF NOT EXISTS idx_visits_staff ON visits(staff_id);
    CREATE INDEX IF NOT EXISTS idx_visits_date ON visits(visit_date);

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );

    CREATE TABLE IF NOT EXISTS logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      actor_type TEXT NOT NULL,
      actor_id INTEGER,
      actor_name TEXT,
      action TEXT NOT NULL,
      entity TEXT,
      entity_id INTEGER,
      details TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_logs_date ON logs(created_at);
    CREATE INDEX IF NOT EXISTS idx_logs_entity ON logs(entity, entity_id);
  `);
}

init();

module.exports = db;
