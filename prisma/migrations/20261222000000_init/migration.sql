-- Verifi initial schema (SQLite dialect; mirrors prisma/schema.prisma).
-- For Postgres, generate the provider-switched schema and let Prisma Migrate
-- produce the Postgres migration: see README "SQLite dev -> Postgres prod".
-- The runtime also creates these tables idempotently on first connect
-- (server/db.ts), so local dev needs no migration step.

CREATE TABLE IF NOT EXISTS users (
     id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT,
     "authProvider" TEXT NOT NULL DEFAULT 'dev', "authSubject" TEXT,
     "createdAt" TEXT NOT NULL, "updatedAt" TEXT NOT NULL,
     UNIQUE ("authProvider", "authSubject"));

CREATE TABLE IF NOT EXISTS businesses (
     id TEXT PRIMARY KEY, "ownerId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     name TEXT NOT NULL, sector TEXT NOT NULL, city TEXT NOT NULL, country TEXT NOT NULL,
     "foundedYear" INTEGER NOT NULL, pitch TEXT NOT NULL,
     "sensitiveFields" TEXT NOT NULL DEFAULT '{}', "isDemo" INTEGER NOT NULL DEFAULT 0,
     "createdAt" TEXT NOT NULL, "updatedAt" TEXT NOT NULL);

CREATE INDEX IF NOT EXISTS businesses_owner_idx ON businesses ("ownerId", "createdAt");

CREATE TABLE IF NOT EXISTS claims (
     id TEXT PRIMARY KEY, "businessId" TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
     category TEXT NOT NULL, statement TEXT NOT NULL, value REAL, unit TEXT,
     "createdAt" TEXT NOT NULL, "updatedAt" TEXT NOT NULL);

CREATE INDEX IF NOT EXISTS claims_business_idx ON claims ("businessId", "createdAt");

CREATE TABLE IF NOT EXISTS evidence (
     id TEXT PRIMARY KEY, "claimId" TEXT NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
     kind TEXT NOT NULL, title TEXT NOT NULL, detail TEXT NOT NULL, value REAL,
     "issuedAt" TEXT NOT NULL, shareable INTEGER NOT NULL DEFAULT 1,
     "fileKey" TEXT, "fileName" TEXT, "mimeType" TEXT, "sizeBytes" INTEGER,
     "storageProvider" TEXT, "createdAt" TEXT NOT NULL, "updatedAt" TEXT NOT NULL);

CREATE INDEX IF NOT EXISTS evidence_claim_idx ON evidence ("claimId", "createdAt");

CREATE TABLE IF NOT EXISTS verifications (
     id TEXT PRIMARY KEY, "businessId" TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
     "trustScore" INTEGER NOT NULL, "engineVersion" TEXT NOT NULL, results TEXT NOT NULL,
     "createdAt" TEXT NOT NULL);

CREATE INDEX IF NOT EXISTS verifications_business_idx ON verifications ("businessId", "createdAt");

CREATE TABLE IF NOT EXISTS proof_packs (
     id TEXT PRIMARY KEY, "businessId" TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
     "verificationId" TEXT REFERENCES verifications(id) ON DELETE SET NULL,
     fingerprint TEXT NOT NULL, "trustScore" INTEGER NOT NULL, payload TEXT NOT NULL,
     "revealedFields" TEXT NOT NULL DEFAULT '{}',
     "attestationHash" TEXT, "stellarTxHash" TEXT, "stellarLedger" INTEGER, "anchoredAt" TEXT,
     "trancheTxHash" TEXT, "trancheAmountXlm" TEXT, "trancheLedger" INTEGER, "trancheAt" TEXT,
     "createdAt" TEXT NOT NULL);

CREATE INDEX IF NOT EXISTS proof_packs_business_idx ON proof_packs ("businessId", "createdAt");

CREATE INDEX IF NOT EXISTS proof_packs_fingerprint_idx ON proof_packs (fingerprint);

CREATE TABLE IF NOT EXISTS memory_events (
     id TEXT PRIMARY KEY, "businessId" TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
     kind TEXT NOT NULL, summary TEXT NOT NULL, metadata TEXT, "createdAt" TEXT NOT NULL);

CREATE INDEX IF NOT EXISTS memory_events_business_idx ON memory_events ("businessId", "createdAt");
