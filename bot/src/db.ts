import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import sqlite3 from 'sqlite3';
import { open, type Database } from 'sqlite';

export type Db = Database<sqlite3.Database, sqlite3.Statement>;

export async function openDb(dbPath: string): Promise<Db> {
  await mkdir(dirname(dbPath), { recursive: true });
  const db = await open({
    filename: dbPath,
    driver: sqlite3.Database
  });

  await db.exec('PRAGMA foreign_keys = ON;');

  await db.exec(`
    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_reputation (
      guild_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      rep INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (guild_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS trades (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id TEXT NOT NULL,
      creator_user_id TEXT NOT NULL,
      fulfiller_user_id TEXT,
      listing_type TEXT NOT NULL CHECK (listing_type IN ('OUT','IN')),
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      listing_channel_id TEXT,
      listing_message_id TEXT,
      listing_image_url TEXT,
      ticket_channel_id TEXT,
      accepted_offer_id INTEGER,
      fulfiller_offer_image_url TEXT,
      creator_method TEXT CHECK (creator_method IN ('shipping','pickup')),
      fulfiller_method TEXT CHECK (fulfiller_method IN ('shipping','pickup')),
      receipt_number TEXT,
      receipt_post_message_id TEXT,
      FOREIGN KEY (accepted_offer_id) REFERENCES offers(id)
    );

    CREATE TABLE IF NOT EXISTS trade_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      trade_id INTEGER NOT NULL,
      side TEXT NOT NULL CHECK (side IN ('creator','requested')),
      card_name TEXT NOT NULL,
      scryfall_id TEXT,
      image_url TEXT,
      price_cents INTEGER,
      is_foil INTEGER NOT NULL DEFAULT 0,
      condition TEXT NOT NULL CHECK (condition IN ('NM','LP','MP','HP')),
      FOREIGN KEY (trade_id) REFERENCES trades(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS offers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      trade_id INTEGER NOT NULL,
      offer_user_id TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      cash_cents INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (trade_id) REFERENCES trades(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS offer_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      offer_id INTEGER NOT NULL,
      side TEXT NOT NULL CHECK (side IN ('offer_gives','offer_gets')),
      card_name TEXT NOT NULL,
      scryfall_id TEXT,
      image_url TEXT,
      price_cents INTEGER,
      is_foil INTEGER NOT NULL DEFAULT 0,
      condition TEXT NOT NULL CHECK (condition IN ('NM','LP','MP','HP')),
      FOREIGN KEY (offer_id) REFERENCES offers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS trade_confirmations (
      trade_id INTEGER NOT NULL,
      user_id TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('sent_photo','shipped_or_met','received')),
      created_at TEXT NOT NULL,
      PRIMARY KEY (trade_id, user_id, kind),
      FOREIGN KEY (trade_id) REFERENCES trades(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS trade_photos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      trade_id INTEGER NOT NULL,
      user_id TEXT NOT NULL,
      image_url TEXT NOT NULL,
      is_verified INTEGER NOT NULL DEFAULT 0,
      verified_at TEXT,
      admin_verify_channel_id TEXT,
      admin_verify_message_id TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (trade_id) REFERENCES trades(id) ON DELETE CASCADE
    );
  `);

  // Lightweight migrations for older DB files
  try {
    await db.exec('ALTER TABLE trades ADD COLUMN listing_channel_id TEXT;');
  } catch {
    // ignore
  }
  try {
    await db.exec('ALTER TABLE trades ADD COLUMN listing_message_id TEXT;');
  } catch {
    // ignore
  }
  try {
    await db.exec('ALTER TABLE trades ADD COLUMN listing_image_url TEXT;');
  } catch {
    // ignore
  }
  try {
    await db.exec('ALTER TABLE trades ADD COLUMN ticket_channel_id TEXT;');
  } catch {
    // ignore
  }
  try {
    await db.exec('ALTER TABLE trades ADD COLUMN fulfiller_user_id TEXT;');
  } catch {
    // ignore
  }

  try {
    await db.exec('ALTER TABLE trades ADD COLUMN fulfiller_offer_image_url TEXT;');
  } catch {
    // ignore
  }

  try {
    await db.exec("ALTER TABLE trades ADD COLUMN creator_method TEXT CHECK (creator_method IN ('shipping','pickup'));");
  } catch {
    // ignore
  }
  try {
    await db.exec("ALTER TABLE trades ADD COLUMN fulfiller_method TEXT CHECK (fulfiller_method IN ('shipping','pickup'));");
  } catch {
    // ignore
  }
  try {
    await db.exec('ALTER TABLE trades ADD COLUMN receipt_number TEXT;');
  } catch {
    // ignore
  }
  try {
    await db.exec('ALTER TABLE trades ADD COLUMN receipt_post_message_id TEXT;');
  } catch {
    // ignore
  }

  try {
    await db.exec('ALTER TABLE trade_items ADD COLUMN price_cents INTEGER;');
  } catch {
    // ignore
  }
  try {
    await db.exec('ALTER TABLE offer_items ADD COLUMN price_cents INTEGER;');
  } catch {
    // ignore
  }

  try {
    await db.exec('ALTER TABLE trade_photos ADD COLUMN is_verified INTEGER NOT NULL DEFAULT 0;');
  } catch {
    // ignore
  }
  try {
    await db.exec('ALTER TABLE trade_photos ADD COLUMN verified_at TEXT;');
  } catch {
    // ignore
  }
  try {
    await db.exec('ALTER TABLE trade_photos ADD COLUMN admin_verify_channel_id TEXT;');
  } catch {
    // ignore
  }
  try {
    await db.exec('ALTER TABLE trade_photos ADD COLUMN admin_verify_message_id TEXT;');
  } catch {
    // ignore
  }

  try {
    await db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_offers_trade_user ON offers(trade_id, offer_user_id);');
  } catch {
    // ignore
  }

  return db;
}
