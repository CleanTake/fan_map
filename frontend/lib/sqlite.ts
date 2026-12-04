import { DatabaseSync } from "node:sqlite";

type Query = string | { sql: string; args: (string | number | null)[] };

type Result = {
  rows: Record<string, unknown>[];
  rowsAffected: number;
  lastInsertRowid?: bigint;
};

export interface Sqlite {
  execute(query: Query): Promise<Result>;
  executeMultiple(sql: string): Promise<void>;
  batch(queries: Query[], mode: "read" | "write"): Promise<Result[]>;
  close(): void;
}

export function localSqlite(path: string): Sqlite {
  const database = new DatabaseSync(path);
  database.exec("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");

  function execute(query: Query): Result {
    const { sql, args } = typeof query === "string" ? { sql: query, args: [] } : query;
    const statement = database.prepare(sql);
    if (statement.columns().length) return { rows: statement.all(...args), rowsAffected: 0 };
    const result = statement.run(...args);
    return { rows: [], rowsAffected: Number(result.changes), lastInsertRowid: BigInt(result.lastInsertRowid) };
  }

  return {
    async execute(query) { return execute(query); },
    async executeMultiple(sql) { database.exec(sql); },
    async batch(queries, mode) {
      database.exec(mode === "write" ? "BEGIN IMMEDIATE" : "BEGIN");
      try {
        const results = queries.map(execute);
        database.exec("COMMIT");
        return results;
      } catch (error) {
        database.exec("ROLLBACK");
        throw error;
      }
    },
    close() { database.close(); },
  };
}
