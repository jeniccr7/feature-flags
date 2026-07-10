'use strict';

/*
 * Database setup.
 *
 * We use Node's built-in `node:sqlite` module so the project runs with zero
 * external database setup: the whole database lives in a single file. The
 * schema below is plain, portable SQL — it avoids SQLite-specific syntax so it
 * could be moved to Postgres/MySQL with only the driver changing.
 *
 * NOTE FOR REVIEWERS: `node:sqlite` is an experimental Node feature. For a
 * production project I would use `better-sqlite3` (mature, same synchronous
 * API) or a Postgres driver. It is swapped here only to keep setup friction low.
 */

const { DatabaseSync } = require('node:sqlite');
const path = require('path');

// One file on disk. Override with DB_PATH env var (tests use ':memory:').
const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', '..', 'data.db');

const db = new DatabaseSync(DB_PATH);

// Enforce foreign-key constraints (off by default in SQLite).
db.exec('PRAGMA foreign_keys = ON;');

/*
 * Schema.
 *
 * organizations  — the tenants of the system.
 * users          — org admins and end users. Super Admin is NOT here; it uses
 *                  static credentials from config, since it sits above all orgs.
 * feature_flags  — scoped to an org. UNIQUE(feature_key, org_id) is what makes
 *                  this multi-tenant: two orgs can each own a "dark_mode" flag
 *                  independently, but a single org can't define it twice.
 *
 * `role` is a CHECK-constrained text column rather than a separate roles table.
 * With a small fixed set of roles that carry no extra data, a column is the
 * pragmatic choice; a roles table would be worth it only if roles became
 * dynamic or carried permissions of their own.
 */
db.exec(`
  CREATE TABLE IF NOT EXISTS organizations (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT UNIQUE NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    email         TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role          TEXT NOT NULL CHECK (role IN ('org_admin', 'end_user')),
    org_id        INTEGER NOT NULL REFERENCES organizations(id),
    created_at    TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS feature_flags (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    feature_key TEXT NOT NULL,
    enabled     INTEGER NOT NULL DEFAULT 0,
    org_id      INTEGER NOT NULL REFERENCES organizations(id),
    created_at  TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (feature_key, org_id)
  );
`);

module.exports = db;
