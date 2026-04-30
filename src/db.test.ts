import { describe, test, expect } from "bun:test";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { initDb, getDb } from "./db";

function freshDbPath(): string {
  return join(tmpdir(), `support-test-${Date.now()}-${Math.random().toString(36).slice(2)}.db`);
}

describe("db", () => {
  test("initDb создаёт chunks и chunk_vectors", () => {
    initDb(freshDbPath());
    const db = getDb();

    const tables = db
      .query<{ name: string }, []>("SELECT name FROM sqlite_master WHERE type IN ('table','virtual') OR name='chunk_vectors' ORDER BY name")
      .all()
      .map((r) => r.name);

    expect(tables).toContain("chunks");
    expect(tables).toContain("chunk_vectors");
  });

  test("initDb идемпотентен: повторный запуск не падает", () => {
    const path = freshDbPath();
    initDb(path);
    expect(() => initDb(path)).not.toThrow();
  });
});
