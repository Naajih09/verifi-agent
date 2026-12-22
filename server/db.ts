/**
 * Database access layer.
 *
 * Canonical data model: prisma/schema.prisma (users, businesses, claims,
 * evidence, verifications, proof_packs, memory_events). This module is the
 * runtime driver seam behind the repository (server/repository.ts):
 *
 *  - Local dev (default): SQLite via Node's built-in `node:sqlite` driver —
 *    a real database file, zero setup, no native dependencies.
 *    DATABASE_URL=file:./.data/verifi.db   (or unset)
 *  - Production: Postgres (Neon / Supabase / any hosted Postgres) via `pg`.
 *    DATABASE_URL=postgresql://user:pass@host/db?sslmode=require
 *
 * Schema creation: idempotent CREATE TABLE IF NOT EXISTS on first connect,
 * mirroring prisma/schema.prisma exactly (same table/column names), so a
 * fresh database just works. For managed schema evolution in production use
 * Prisma Migrate against the same schema (see README) — the DDL here and the
 * Prisma schema must be kept in sync; repository tests cover the SQLite path.
 *
 * NOTE (2026-12-22): Prisma Client is not the runtime driver in this build
 * because the Prisma engine binaries could not be downloaded/verified in the
 * build environment. The Prisma schema is still the canonical model and the
 * repository interface is the seam where a PrismaClient implementation can
 * replace this driver without touching API handlers. See README.
 */

export interface SqlDb {
  dialect: 'sqlite' | 'postgres'
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>
  close(): Promise<void>
}

const TABLES_SQLITE = [
  `CREATE TABLE IF NOT EXISTS users (
     id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT,
     "authProvider" TEXT NOT NULL DEFAULT 'dev', "authSubject" TEXT,
     "createdAt" TEXT NOT NULL, "updatedAt" TEXT NOT NULL,
     UNIQUE ("authProvider", "authSubject"))`,
  `CREATE TABLE IF NOT EXISTS businesses (
     id TEXT PRIMARY KEY, "ownerId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     name TEXT NOT NULL, sector TEXT NOT NULL, city TEXT NOT NULL, country TEXT NOT NULL,
     "foundedYear" INTEGER NOT NULL, pitch TEXT NOT NULL,
     "sensitiveFields" TEXT NOT NULL DEFAULT '{}', "isDemo" INTEGER NOT NULL DEFAULT 0,
     "createdAt" TEXT NOT NULL, "updatedAt" TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS businesses_owner_idx ON businesses ("ownerId", "createdAt")`,
  `CREATE TABLE IF NOT EXISTS claims (
     id TEXT PRIMARY KEY, "businessId" TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
     category TEXT NOT NULL, statement TEXT NOT NULL, value REAL, unit TEXT,
     "createdAt" TEXT NOT NULL, "updatedAt" TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS claims_business_idx ON claims ("businessId", "createdAt")`,
  `CREATE TABLE IF NOT EXISTS evidence (
     id TEXT PRIMARY KEY, "claimId" TEXT NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
     kind TEXT NOT NULL, title TEXT NOT NULL, detail TEXT NOT NULL, value REAL,
     "issuedAt" TEXT NOT NULL, shareable INTEGER NOT NULL DEFAULT 1,
     "fileKey" TEXT, "fileName" TEXT, "mimeType" TEXT, "sizeBytes" INTEGER,
     "storageProvider" TEXT, "createdAt" TEXT NOT NULL, "updatedAt" TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS evidence_claim_idx ON evidence ("claimId", "createdAt")`,
  `CREATE TABLE IF NOT EXISTS verifications (
     id TEXT PRIMARY KEY, "businessId" TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
     "trustScore" INTEGER NOT NULL, "engineVersion" TEXT NOT NULL, results TEXT NOT NULL,
     "createdAt" TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS verifications_business_idx ON verifications ("businessId", "createdAt")`,
  `CREATE TABLE IF NOT EXISTS proof_packs (
     id TEXT PRIMARY KEY, "businessId" TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
     "verificationId" TEXT REFERENCES verifications(id) ON DELETE SET NULL,
     fingerprint TEXT NOT NULL, "trustScore" INTEGER NOT NULL, payload TEXT NOT NULL,
     "revealedFields" TEXT NOT NULL DEFAULT '{}',
     "attestationHash" TEXT, "stellarTxHash" TEXT, "stellarLedger" INTEGER, "anchoredAt" TEXT,
     "trancheTxHash" TEXT, "trancheAmountXlm" TEXT, "trancheLedger" INTEGER, "trancheAt" TEXT,
     "createdAt" TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS proof_packs_business_idx ON proof_packs ("businessId", "createdAt")`,
  `CREATE INDEX IF NOT EXISTS proof_packs_fingerprint_idx ON proof_packs (fingerprint)`,
  `CREATE TABLE IF NOT EXISTS memory_events (
     id TEXT PRIMARY KEY, "businessId" TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
     kind TEXT NOT NULL, summary TEXT NOT NULL, metadata TEXT, "createdAt" TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS memory_events_business_idx ON memory_events ("businessId", "createdAt")`,
]

const TABLES_POSTGRES = TABLES_SQLITE.map((sql) =>
  sql
    .replaceAll('"sensitiveFields" TEXT', '"sensitiveFields" JSONB')
    .replaceAll('"isDemo" INTEGER NOT NULL DEFAULT 0', '"isDemo" BOOLEAN NOT NULL DEFAULT FALSE')
    .replaceAll('shareable INTEGER NOT NULL DEFAULT 1', 'shareable BOOLEAN NOT NULL DEFAULT TRUE')
    .replaceAll('results TEXT NOT NULL', 'results JSONB NOT NULL')
    .replaceAll('payload TEXT NOT NULL', 'payload JSONB NOT NULL')
    .replaceAll('"revealedFields" TEXT', '"revealedFields" JSONB')
    .replaceAll('metadata TEXT', 'metadata JSONB')
    .replaceAll('value REAL', 'value DOUBLE PRECISION'),
)

function sqlitePath(databaseUrl: string | undefined): string {
  if (!databaseUrl) return '.data/verifi.db'
  if (databaseUrl === ':memory:' || databaseUrl === 'file::memory:') return ':memory:'
  return databaseUrl.replace(/^file:/, '')
}

async function createSqliteDb(databaseUrl: string | undefined): Promise<SqlDb> {
  const { DatabaseSync } = await import('node:sqlite')
  const path = sqlitePath(databaseUrl)
  if (path !== ':memory:') {
    const { mkdirSync } = await import('node:fs')
    const { dirname } = await import('node:path')
    mkdirSync(dirname(path) || '.', { recursive: true })
  }
  const db = new DatabaseSync(path)
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;')
  for (const sql of TABLES_SQLITE) db.exec(sql)
  return {
    dialect: 'sqlite',
    async query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
      const stmt = db.prepare(sql)
      const bound = params.map((p) =>
        typeof p === 'boolean' ? (p ? 1 : 0) : p === undefined ? null : p,
      ) as never[]
      if (/^\s*(select|pragma)/i.test(sql)) return stmt.all(...bound) as T[]
      stmt.run(...bound)
      return []
    },
    async close() {
      db.close()
    },
  }
}


/** Strip Prisma-only query params (pgbouncer, connection_limit) that `pg`
 *  would forward to the server and choke on. */
function sanitizePgUrl(raw: string): string {
  try {
    const u = new URL(raw)
    u.searchParams.delete('pgbouncer')
    u.searchParams.delete('connection_limit')
    // sslmode=require in the URL overrides Pool ssl.rejectUnauthorized=false
    // and Supabase's chain then fails verification; Pool ssl config governs.
    u.searchParams.delete('sslmode')
    return u.toString()
  } catch {
    return raw
  }
}

async function createPostgresDb(rawUrl: string): Promise<SqlDb> {
  const databaseUrl = sanitizePgUrl(rawUrl)
  const { default: pg } = await import('pg')
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    // Hosted Postgres (Neon/Supabase) requires TLS; local Postgres usually
    // has none. sslmode in the URL wins; otherwise enable TLS for non-local.
    ssl: /sslmode=disable/.test(databaseUrl)
      ? false
      : /@(localhost|127\.0\.0\.1)/.test(databaseUrl)
        ? false
        : { rejectUnauthorized: false },
    max: 5, // serverless-friendly; use the provider's pooler URL in prod
  })
  for (const sql of TABLES_POSTGRES) await pool.query(sql)
  return {
    dialect: 'postgres',
    async query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
      let i = 0
      const pgSql = sql.replaceAll('?', () => `$${++i}`)
      const res = await pool.query(pgSql, params as never[])
      return res.rows as T[]
    },
    async close() {
      await pool.end()
    },
  }
}

let cached: Promise<SqlDb> | null = null

/** Process-wide DB handle (warm serverless instances reuse the pool). */
export function getDb(): Promise<SqlDb> {
  if (!cached) {
    // Integration-provisioned vars first: a manually set DATABASE_URL may
    // hold a stale (pre-rotation) password.
    const url =
      process.env.POSTGRES_PRISMA_URL ||
      process.env.POSTGRES_URL ||
      process.env.SUPABASE_DB_URL ||
      process.env.DATABASE_URL
    cached =
      url && /^postgres(ql)?:\/\//.test(url)
        ? createPostgresDb(url)
        : createSqliteDb(url)
    cached.catch(() => {
      cached = null
    })
  }
  return cached
}

/** Test hook: point the layer at a fresh database. */
export async function resetDbForTests(databaseUrl: string): Promise<SqlDb> {
  if (cached) {
    const old = await cached.catch(() => null)
    await old?.close().catch(() => {})
  }
  process.env.DATABASE_URL = databaseUrl
  cached = null
  return getDb()
}
