import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { migrateAppData } from "./migrate";
import { seedData } from "./seed";
import type { AppData } from "./types";

const DB_DIR = path.join(process.cwd(), "data");
const DB_PATH = path.join(DB_DIR, "loctech.db");

declare global {
  // eslint-disable-next-line no-var
  var __loctechDb: DatabaseSync | undefined;
}

function getDb(): DatabaseSync {
  if (globalThis.__loctechDb) return globalThis.__loctechDb;

  mkdirSync(DB_DIR, { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_data (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      payload TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
  globalThis.__loctechDb = db;
  return db;
}

export type LoadResult = {
  data: AppData;
  /** True when no row exists yet (fresh DB). */
  empty: boolean;
};

export function loadAppData(): LoadResult {
  const db = getDb();
  const row = db
    .prepare("SELECT payload FROM app_data WHERE id = 1")
    .get() as { payload: string } | undefined;

  if (!row?.payload) {
    return { data: structuredClone(seedData), empty: true };
  }

  try {
    return {
      data: migrateAppData(JSON.parse(row.payload)),
      empty: false,
    };
  } catch {
    return { data: structuredClone(seedData), empty: true };
  }
}

export function saveAppData(data: AppData): void {
  const db = getDb();
  const payload = JSON.stringify(data);
  const updatedAt = new Date().toISOString();
  db.prepare(
    `
    INSERT INTO app_data (id, payload, updated_at)
    VALUES (1, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      payload = excluded.payload,
      updated_at = excluded.updated_at
  `,
  ).run(payload, updatedAt);
}

export function resetAppData(): AppData {
  const fresh = structuredClone(seedData);
  saveAppData(fresh);
  return fresh;
}
