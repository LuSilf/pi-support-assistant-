import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import * as sqliteVec from "sqlite-vec";

let db: Database;

export function getDb(): Database {
  return db;
}

export function initDb(dbPath: string, embeddingDimension = 768): void {
  if (!Number.isInteger(embeddingDimension) || embeddingDimension <= 0) {
    throw new Error(`embeddingDimension must be a positive integer, got ${embeddingDimension}`);
  }

  mkdirSync(dirname(dbPath), { recursive: true });

  db = new Database(dbPath);
  sqliteVec.load(db);
  db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA foreign_keys = ON");

  db.exec(`
    CREATE TABLE IF NOT EXISTS chunks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      strategy TEXT NOT NULL CHECK (strategy IN ('fixed', 'structural')),
      source TEXT NOT NULL,
      title TEXT,
      section TEXT,
      chunk_index INTEGER NOT NULL,
      char_start INTEGER NOT NULL,
      char_end INTEGER NOT NULL,
      text TEXT NOT NULL,
      line_start INTEGER,
      line_end INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_chunks_strategy_source ON chunks(strategy, source);
  `);

  db.exec(`
    CREATE VIRTUAL TABLE IF NOT EXISTS chunk_vectors USING vec0(
      chunk_id INTEGER PRIMARY KEY,
      embedding float[${embeddingDimension}]
    );
  `);
}
