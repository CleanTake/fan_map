import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createClient, type Config } from "@libsql/client/http";
import { localSqlite, type Sqlite } from "../sqlite.ts";
import type { AuthUser } from "./types.ts";

export const SESSION_COOKIE = "fanmap_session";
export const SESSION_MAX_AGE = 7 * 24 * 60 * 60;

type UserRecord = AuthUser & { password_hash: string };

const schema = `
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    username TEXT,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'registered' CHECK (role IN ('admin', 'registered')),
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS sessions_user_id ON sessions(user_id);
  CREATE INDEX IF NOT EXISTS sessions_expires_at ON sessions(expires_at);
  CREATE TABLE IF NOT EXISTS favorites (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    location_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, location_id)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS location_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    location_id TEXT NOT NULL,
    location_name TEXT NOT NULL,
    message TEXT NOT NULL CHECK (length(message) BETWEEN 1 AND 1000),
    reporter_type TEXT NOT NULL CHECK (reporter_type IN ('guest', 'registered')),
    reporter_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
    reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS location_reports_status_id ON location_reports(status, id DESC);
  CREATE TABLE IF NOT EXISTS place_changes (
    id TEXT PRIMARY KEY,
    feature TEXT CHECK (feature IS NULL OR json_valid(feature))
  ) STRICT;
`;

function withUsername<T extends AuthUser>(row: T & { username?: string | null }): T {
  const { username, ...rest } = row;
  return { ...rest, ...(username ? { username } : {}) } as T;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function isSessionToken(token: string | undefined): token is string {
  return typeof token === "string" && /^[A-Za-z0-9_-]{43}$/.test(token);
}

async function findUser(database: Sqlite, email: string): Promise<UserRecord | null> {
  const key = normalizeEmail(email);
  const { rows } = await database.execute({
    sql: "SELECT id, email, username, role, password_hash FROM users WHERE email = ? OR username = ? COLLATE NOCASE",
    args: [key, key],
  });
  const row = rows[0] as UserRecord | undefined;
  return row ? withUsername(row) : null;
}

export function usesTurso(): boolean {
  return process.env.RENDER === "true" || Boolean(process.env.TURSO_DATABASE_URL || process.env.TURSO_AUTH_TOKEN);
}

function tursoConfig(): Config {
  const url = process.env.TURSO_DATABASE_URL;
  const authToken = process.env.TURSO_AUTH_TOKEN;
  if (!url || !/^libsql:\/\/[^/?#@\s]+\/?$/.test(url) || !authToken) {
    throw new Error("Set TURSO_DATABASE_URL to a libsql URL and set TURSO_AUTH_TOKEN.");
  }
  return { url, authToken };
}

export class AuthStore {
  private readonly client: Sqlite;
  private readonly local: boolean;
  private initialized?: Promise<void>;

  constructor(source: string | Config) {
    this.local = typeof source === "string";
    if (typeof source === "string") {
      if (source !== ":memory:") mkdirSync(dirname(resolve(/* turbopackIgnore: true */ source)), { recursive: true });
      this.client = localSqlite(source);
    } else {
      this.client = createClient(source);
    }
  }

  private async initialize() {
    await this.client.executeMultiple(schema);
    const { rows } = await this.client.execute("PRAGMA table_info(users)");
    if (!rows.some((row) => row.name === "username")) {
      try {
        await this.client.execute("ALTER TABLE users ADD COLUMN username TEXT");
      } catch (error) {
        const { rows: current } = await this.client.execute("PRAGMA table_info(users)");
        if (!current.some((row) => row.name === "username")) throw error;
      }
    }
    await this.client.execute("CREATE UNIQUE INDEX IF NOT EXISTS users_username ON users(username COLLATE NOCASE) WHERE username IS NOT NULL");
  }

  async database(): Promise<Sqlite> {
    this.initialized ??= this.initialize().catch((error: unknown) => {
      this.initialized = undefined;
      throw error;
    });
    await this.initialized;
    return this.client;
  }

  async findUser(email: string): Promise<UserRecord | null> {
    return findUser(await this.database(), email);
  }

  async createUser(email: string, passwordHash: string, now = Date.now()): Promise<AuthUser> {
    const user: AuthUser = { id: randomUUID(), email: normalizeEmail(email), role: "registered" };
    await (await this.database()).execute({
      sql: "INSERT INTO users (id, email, password_hash, role, created_at, updated_at) VALUES (?, ?, ?, 'registered', ?, ?)",
      args: [user.id, user.email, passwordHash, now, now],
    });
    return user;
  }

  async createSession(userId: string, now = Date.now(), previousToken?: string): Promise<{ token: string; expires: Date }> {
    const token = randomBytes(32).toString("base64url");
    const expires = new Date(now + SESSION_MAX_AGE * 1000);
    await (await this.database()).batch([
      { sql: "DELETE FROM sessions WHERE expires_at <= ? OR token_hash = ?", args: [now, isSessionToken(previousToken) ? hashSessionToken(previousToken) : null] },
      {
        sql: "INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
        args: [hashSessionToken(token), userId, now, expires.getTime()],
      },
    ], "write");
    return { token, expires };
  }

  async findSession(token: string | undefined, now = Date.now()): Promise<AuthUser | null> {
    if (!isSessionToken(token)) return null;
    const { rows } = await (await this.database()).execute({
      sql: `SELECT users.id, users.email, users.username, users.role FROM sessions
        JOIN users ON users.id = sessions.user_id
        WHERE sessions.token_hash = ? AND sessions.expires_at > ?`,
      args: [hashSessionToken(token), now],
    });
    const row = rows[0] as AuthUser | undefined;
    return row ? withUsername(row) : null;
  }

  async revokeSession(token: string | undefined): Promise<void> {
    if (!isSessionToken(token)) return;
    await (await this.database()).execute({ sql: "DELETE FROM sessions WHERE token_hash = ?", args: [hashSessionToken(token)] });
  }

  async promoteAdmin(email: string, now = Date.now()): Promise<boolean> {
    const result = await (await this.database()).execute({
      sql: "UPDATE users SET role = 'admin', updated_at = ? WHERE email = ?",
      args: [now, normalizeEmail(email)],
    });
    return result.rowsAffected > 0;
  }

  async listFavoriteIds(userId: string): Promise<string[]> {
    const { rows } = await (await this.database()).execute({
      sql: "SELECT location_id FROM favorites WHERE user_id = ? ORDER BY created_at, location_id",
      args: [userId],
    });
    return rows.map((row) => String(row.location_id));
  }

  // Trusted local setup only.
  async setLocalAdmin(username: string, passwordHash: string): Promise<AuthUser> {
    if (!this.local) throw new Error("Use the promotion command for an existing Turso account.");
    username = normalizeEmail(username);
    if (!/^[a-z][a-z0-9_-]{0,31}$/.test(username)) throw new Error("Use a username of 1–32 letters, numbers, underscores or hyphens, starting with a letter.");
    const database = await this.database();
    const existing = await findUser(database, username);
    const id = existing?.id ?? randomUUID();
    const email = existing?.email ?? `${username}@fanmap.local`;
    const now = Date.now();
    await database.batch([
      {
        sql: `INSERT INTO users (id, email, username, password_hash, role, created_at, updated_at)
          VALUES (?, ?, ?, ?, 'admin', ?, ?)
          ON CONFLICT (id) DO UPDATE SET username = excluded.username, password_hash = excluded.password_hash,
            role = 'admin', updated_at = excluded.updated_at`,
        args: [id, email, username, passwordHash, now, now],
      },
      { sql: "DELETE FROM sessions WHERE user_id = ?", args: [id] },
    ], "write");
    return { id, email, username, role: "admin" };
  }

  async addFavorite(userId: string, locationId: string): Promise<void> {
    await (await this.database()).execute({
      sql: "INSERT INTO favorites (user_id, location_id, created_at) VALUES (?, ?, ?) ON CONFLICT (user_id, location_id) DO NOTHING",
      args: [userId, locationId, Date.now()],
    });
  }

  async removeFavorite(userId: string, locationId: string): Promise<void> {
    await (await this.database()).execute({ sql: "DELETE FROM favorites WHERE user_id = ? AND location_id = ?", args: [userId, locationId] });
  }

  close(): void {
    this.client.close();
  }
}

const shared = globalThis as typeof globalThis & {
  fanmapAuthStore?: { path: string; authToken?: string; version: number; store: AuthStore };
};

const AUTH_STORE_VERSION = 5;

export function getAuthStore(): AuthStore {
  const source = usesTurso() ? tursoConfig() : resolve(/* turbopackIgnore: true */ process.env.FANMAP_AUTH_DB || ".data/auth.sqlite");
  const path = typeof source === "string" ? source : source.url;
  const authToken = typeof source === "string" ? undefined : source.authToken;
  const existing = shared.fanmapAuthStore;
  if (existing?.path === path && existing.authToken === authToken && existing.version === AUTH_STORE_VERSION) return existing.store;
  const store = new AuthStore(source);
  existing?.store.close();
  shared.fanmapAuthStore = { path, authToken, version: AUTH_STORE_VERSION, store };
  return store;
}
