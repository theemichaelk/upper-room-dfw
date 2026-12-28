import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export function openDatabase(dbPath) {
  const resolved = dbPath === ":memory:" ? ":memory:" : path.resolve(dbPath);
  if (resolved !== ":memory:") {
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
  }
  const db = new DatabaseSync(resolved);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member',
      home_area TEXT DEFAULT 'Dallas',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS churches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      area TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Church',
      address TEXT DEFAULT '',
      lat REAL,
      lng REAL,
      phone TEXT DEFAULT '',
      email TEXT DEFAULT '',
      website TEXT DEFAULT '',
      times TEXT DEFAULT '',
      description TEXT DEFAULT '',
      full_description TEXT DEFAULT '',
      denomination TEXT DEFAULT 'Non-denominational',
      size TEXT DEFAULT 'Medium',
      tags_json TEXT NOT NULL DEFAULT '[]',
      image TEXT DEFAULT '',
      featured INTEGER NOT NULL DEFAULT 0,
      verified INTEGER NOT NULL DEFAULT 1,
      rating REAL NOT NULL DEFAULT 4.8,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      church_name TEXT NOT NULL,
      area TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Worship Night',
      event_date TEXT NOT NULL,
      event_time TEXT NOT NULL,
      address TEXT NOT NULL,
      description TEXT NOT NULL,
      rsvp_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS event_rsvps (
      user_id INTEGER NOT NULL,
      event_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, event_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS prayers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      author_name TEXT NOT NULL,
      area TEXT NOT NULL DEFAULT 'DFW',
      category TEXT NOT NULL DEFAULT 'Family',
      request_text TEXT NOT NULL,
      pray_count INTEGER NOT NULL DEFAULT 1,
      is_anonymous INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS resources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      speaker TEXT NOT NULL,
      category TEXT NOT NULL,
      duration TEXT NOT NULL,
      summary TEXT NOT NULL,
      scripture TEXT DEFAULT '',
      url TEXT DEFAULT 'https://upperroomdfw.com/blog.html',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS favorites (
      user_id INTEGER NOT NULL,
      church_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, church_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS visit_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      church_id INTEGER NOT NULL,
      visit_date TEXT NOT NULL,
      guests INTEGER NOT NULL DEFAULT 1,
      notes TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'planned',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_churches_area ON churches(area);
    CREATE INDEX IF NOT EXISTS idx_churches_category ON churches(category);
    CREATE INDEX IF NOT EXISTS idx_churches_denomination ON churches(denomination);
    CREATE INDEX IF NOT EXISTS idx_events_area ON events(area);
  `);

  return db;
}
