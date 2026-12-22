-- Verifi initial schema — Postgres dialect (Supabase).
-- Generated from prisma/schema.prisma; mirrors the runtime DDL in
-- server/db.ts (TABLES_POSTGRES) exactly: same table/column names and types,
-- so the API works whether this migration or the runtime created the tables.
-- Idempotent: safe to run more than once (SQL editor or `supabase db push`).
--
-- Timestamps are TEXT (ISO-8601) and JSON columns are JSONB, matching how
-- server/repository.ts reads/writes them across SQLite dev and Postgres prod.

CREATE TABLE IF NOT EXISTS public.users (
     id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT,
     "authProvider" TEXT NOT NULL DEFAULT 'dev', "authSubject" TEXT,
     "createdAt" TEXT NOT NULL, "updatedAt" TEXT NOT NULL,
     UNIQUE ("authProvider", "authSubject"));

CREATE TABLE IF NOT EXISTS public.businesses (
     id TEXT PRIMARY KEY, "ownerId" TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
     name TEXT NOT NULL, sector TEXT NOT NULL, city TEXT NOT NULL, country TEXT NOT NULL,
     "foundedYear" INTEGER NOT NULL, pitch TEXT NOT NULL,
     "sensitiveFields" JSONB NOT NULL DEFAULT '{}', "isDemo" BOOLEAN NOT NULL DEFAULT FALSE,
     "createdAt" TEXT NOT NULL, "updatedAt" TEXT NOT NULL);

CREATE INDEX IF NOT EXISTS businesses_owner_idx ON public.businesses ("ownerId", "createdAt");

CREATE TABLE IF NOT EXISTS public.claims (
     id TEXT PRIMARY KEY, "businessId" TEXT NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
     category TEXT NOT NULL, statement TEXT NOT NULL, value DOUBLE PRECISION, unit TEXT,
     "createdAt" TEXT NOT NULL, "updatedAt" TEXT NOT NULL);

CREATE INDEX IF NOT EXISTS claims_business_idx ON public.claims ("businessId", "createdAt");

CREATE TABLE IF NOT EXISTS public.evidence (
     id TEXT PRIMARY KEY, "claimId" TEXT NOT NULL REFERENCES public.claims(id) ON DELETE CASCADE,
     kind TEXT NOT NULL, title TEXT NOT NULL, detail TEXT NOT NULL, value DOUBLE PRECISION,
     "issuedAt" TEXT NOT NULL, shareable BOOLEAN NOT NULL DEFAULT TRUE,
     "fileKey" TEXT, "fileName" TEXT, "mimeType" TEXT, "sizeBytes" INTEGER,
     "storageProvider" TEXT, "createdAt" TEXT NOT NULL, "updatedAt" TEXT NOT NULL);

CREATE INDEX IF NOT EXISTS evidence_claim_idx ON public.evidence ("claimId", "createdAt");

CREATE TABLE IF NOT EXISTS public.verifications (
     id TEXT PRIMARY KEY, "businessId" TEXT NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
     "trustScore" INTEGER NOT NULL, "engineVersion" TEXT NOT NULL, results JSONB NOT NULL,
     "createdAt" TEXT NOT NULL);

CREATE INDEX IF NOT EXISTS verifications_business_idx ON public.verifications ("businessId", "createdAt");

CREATE TABLE IF NOT EXISTS public.proof_packs (
     id TEXT PRIMARY KEY, "businessId" TEXT NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
     "verificationId" TEXT REFERENCES public.verifications(id) ON DELETE SET NULL,
     fingerprint TEXT NOT NULL, "trustScore" INTEGER NOT NULL, payload JSONB NOT NULL,
     "revealedFields" JSONB NOT NULL DEFAULT '{}',
     "attestationHash" TEXT, "stellarTxHash" TEXT, "stellarLedger" INTEGER, "anchoredAt" TEXT,
     "trancheTxHash" TEXT, "trancheAmountXlm" TEXT, "trancheLedger" INTEGER, "trancheAt" TEXT,
     "createdAt" TEXT NOT NULL);

CREATE INDEX IF NOT EXISTS proof_packs_business_idx ON public.proof_packs ("businessId", "createdAt");

CREATE INDEX IF NOT EXISTS proof_packs_fingerprint_idx ON public.proof_packs (fingerprint);

CREATE TABLE IF NOT EXISTS public.memory_events (
     id TEXT PRIMARY KEY, "businessId" TEXT NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
     kind TEXT NOT NULL, summary TEXT NOT NULL, metadata JSONB, "createdAt" TEXT NOT NULL);

CREATE INDEX IF NOT EXISTS memory_events_business_idx ON public.memory_events ("businessId", "createdAt");

-- Row Level Security: the Verifi API connects as the postgres role (via
-- DATABASE_URL) and enforces ownership in code; it does not use PostgREST.
-- Enabling RLS with no policies therefore denies all direct anon/authenticated
-- table access through the Supabase Data API, while the API keeps working.
-- Do NOT add permissive policies unless the client starts querying tables
-- directly — and then scope them by owner.
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.proof_packs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.memory_events ENABLE ROW LEVEL SECURITY;
