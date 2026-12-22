# Verifi — proof, not promises

**Verifi verifies SME claims against evidence, remembers the business over
time, and produces privacy-preserving investor proof packs** — so a good
business isn't passed over because an investor can't tell proof from promises,
and a founder doesn't have to hand out bank statements and full books to be
believed.

Built by Naajih Siraj (Kaduna, Nigeria — founder of NaajihBiz, CS student at
Ahmadu Bello University). Mobile-first, real database, real API: this is a
production foundation that also serves the Jan 2027 hackathon season (see
[`docs/hackathon-plan.md`](docs/hackathon-plan.md)), not a demo that dies after
judging.

**Live demo: <https://verifi-agent.vercel.app>** — deployed 2026-12-22 on
Vercel (project `verifi-agent`) with Supabase Postgres + Auth + private
evidence Storage. Sign-up is instant (email confirmation currently off, see
Limitations); `GET /api/health` returns
`{"ok":true,"db":"postgres","engine":"rules-v2"}`.

> **Honest labelling:** the verification engine today is **rules-based and
> deterministic** — transparent checks over structured claim/evidence fields,
> every score decomposed into points with plain-language reasons. It is not
> an LLM judge and the UI never claims otherwise. LLM extraction, OCR and
> bank/registry APIs are documented production seams (below), not features.

## Run it locally (real database, zero setup)

Requires Node ≥ 22.5.

```bash
npm install
VITE_DEV_AUTH=true npm run dev   # http://localhost:5173 — UI + /api/*, dev user
```

That's it. `VITE_DEV_AUTH=true` (with the default server `AUTH_MODE=dev`)
skips the sign-in screen locally; production uses Supabase Auth (below).
On first request the app creates a real SQLite database at
`.data/verifi.db` (tables: users, businesses, claims, evidence,
verifications, proof_packs, memory_events) and starts **empty** — after
sign-in the first screen is the real create-business flow. No seeded
fictional SME, no localStorage state.

Optional, explicit demo data (fictional, clearly labelled `isDemo`):

```bash
npm run seed:demo    # creates "Kano Fresh Foods Ltd (demo)" — never automatic
npm test             # engine, API+DB integration, auth, storage, Stellar (33/33 passing, 2026-12-22)
npm run build        # typecheck + production build
npm run stellar:demo # anchor demo pack + release tranche on Stellar testnet (CLI)
```

Configuration is env-based; copy [`.env.example`](.env.example) to `.env` to
override. Defaults are safe for local dev only.

Screenshots (360×740 mobile + desktop, incl. empty-state onboarding):
[`docs/screenshots/`](docs/screenshots/).

## What it does

1. **Business profile** — a founder creates their real business (sector, city,
   pitch, plus private fields like CAC number / bank account that stay hidden
   unless explicitly revealed per pack).
2. **Claims** — structured claims (revenue, customers, compliance, team…),
   each optionally with a figure.
3. **Evidence** — documents attached per claim (bank statement, invoice,
   registration, platform export…), each marked *shared* or *private*, with
   optional file upload (local disk in dev, private Supabase Storage bucket
   in production, per-user RLS).
4. **Verification** — the server-side rules engine scores every claim 0–100
   (document strength, recency, relevance, numeric consistency,
   corroboration), with per-check points, reasons and gaps. Evidence that
   contradicts a claim is flagged, never hidden. Every run is persisted.
5. **Memory / audit trail** — claims, evidence, runs, score changes, packs
   and anchors are append-only `memory_events` in the database, so a verdict
   from month 1 can be audited in month 3.
6. **Investor proof pack** — persisted, fingerprinted pack with verdicts and
   only the proof the founder chose to disclose. Private evidence still counts
   toward the score ("+1 private item checked by Verifi, not disclosed").
7. **Stellar attestation + tranche** — the pack's SHA-256 hash is anchored on
   Stellar testnet and a tranche is released in proportion to the trust
   score; both results are recorded back onto the persisted pack.

## Architecture

```
┌────────────────────────────────────────────────────────────────┐
│ Web client (React + TS + Tailwind, mobile-first)               │
│  360px first: bottom nav, ≥44px targets, single-column flows   │
│  md:/lg: top tabs, two-column layouts                          │
│  src/App.tsx · src/components/* · src/lib/api.ts (typed)       │
└──────────────────────────┬─────────────────────────────────────┘
                           │ JSON over /api/*
┌──────────────────────────▼─────────────────────────────────────┐
│ API layer — one router, three hosts                            │
│  api/*.ts            Vercel serverless functions (production)  │
│  vite.config.ts      dev middleware (local, same router)       │
│  server/router.ts    framework-agnostic handler + Zod schemas  │
│  server/auth.ts      dev user (local) / Supabase JWT via JWKS   │
│  server/storage.ts   local disk (dev) / Supabase bucket (prod) │
└──────────────────────────┬─────────────────────────────────────┘
                           │
┌──────────────────────────▼─────────────────────────────────────┐
│ Services + repository                                          │
│  server/verification/  pluggable evidence checks -> scores     │
│  server/repository.ts  all persistence, ownership-scoped       │
│  server/db.ts          SQLite (dev) / Postgres (prod) driver   │
└──────────────────────────┬─────────────────────────────────────┘
                           │
        SQLite file (.data/verifi.db)  |  Supabase Postgres
        prisma/schema.prisma = canonical data model (both)
```

Stellar signing happens client-side with ephemeral testnet keypairs
(`src/lib/stellar.ts`, lazy-loaded); the API only records the resulting
public tx hashes against the proof pack.

### Data model (`prisma/schema.prisma`)

| Table | Holds |
|---|---|
| `users` | Owners; `authProvider`/`authSubject` = Supabase Auth identity |
| `businesses` | Profile + `sensitiveFields` (JSON) + `isDemo` flag; owned by a user |
| `claims` | Category, statement, optional figure/unit |
| `evidence` | Kind, title/detail, figure, date, shareable flag, file key/metadata |
| `verifications` | One row per run: trust score, engine version, full per-claim results incl. check breakdown |
| `proof_packs` | Pack payload + fingerprint + Stellar anchor/tranche records |
| `memory_events` | Append-only audit timeline per business |

Models deliberately avoid provider-specific features (no native enums/arrays;
categories are strings validated at the API), so the same schema runs on
SQLite and Postgres.

### API

```
GET    /api/health
GET    /api/me
GET    /api/businesses
POST   /api/businesses                              create business
GET    /api/businesses/:id                          full workspace bundle
PATCH  /api/businesses/:id                          edit profile
DELETE /api/businesses/:id
POST   /api/businesses/:id/claims
DELETE /api/businesses/:id/claims/:claimId
POST   /api/businesses/:id/claims/:claimId/evidence
PATCH  /api/businesses/:id/evidence/:evidenceId     { shareable }
DELETE /api/businesses/:id/evidence/:evidenceId
POST   /api/businesses/:id/uploads                  local upload / S3 presign
POST   /api/businesses/:id/verify                   run + persist verification
GET    /api/businesses/:id/proof-packs
POST   /api/businesses/:id/proof-packs              { reveal: {field: bool} }
POST   /api/businesses/:id/proof-packs/:packId/stellar   record anchor/tranche
```

Every business-scoped route ownership-checks against the signed-in user.

## Verification engine

`server/verification/checks.ts` — each check is a pure function
`(claim, evidence, now) -> { score 0..1, weight, reasons, gaps }`:

| Check | Weight | What it measures |
|---|---|---|
| Document strength | 40 | Strongest evidence type (bank statement 0.95 … testimonial 0.35) |
| Numeric consistency | 25 | Evidence figures vs claimed figure; contradiction caps the claim at 34 |
| Recency | 15 | Newest evidence age (≤45d full, decays to 0.4 after a year) |
| Relevance | 10 | Evidence wording vs claim wording (keyword overlap) |
| Corroboration | 10 | Independent evidence types agreeing |

Trust score = 0.7·average + 0.3·weakest claim, so one unsupported headline
claim drags the pack down — how investors actually read it.

**Production seams** (each is one new check module in the same shape):
LLM extraction reading the uploaded document, OCR for scanned statements,
bank-statement/balance APIs (e.g. Mono/Okra-style Nigerian open banking),
CAC registry lookup for registration claims, platform APIs (WhatsApp
Business / POS exports) instead of manual figures. Until those exist, the
engine is labelled rules-based everywhere.

## Database: SQLite dev → Postgres production

Local dev needs nothing: SQLite via Node's built-in driver, schema created
idempotently on first connect (`server/db.ts`), file at `.data/verifi.db`
(override with `DATABASE_URL=file:./path.db`).

Production uses **Supabase Postgres** (chosen 2026-12-22, all-in-one with
Auth + Storage — full runbook in
[`docs/supabase-setup.md`](docs/supabase-setup.md)) through the same
repository code. The live project is **`verifi`** (ref
`rqdfxfvbinkrftrocrhg`, eu-west-3): both migrations in
[`supabase/migrations/`](supabase/migrations/) have been run (tables + RLS;
private `evidence` bucket + per-user policies). The Vercel Supabase
integration provisions `POSTGRES_*` env vars, and the app resolves its
connection string as `POSTGRES_PRISMA_URL || POSTGRES_URL ||
SUPABASE_DB_URL || DATABASE_URL` — integration vars first, so a stale
manually-set `DATABASE_URL` can't shadow them. `sslmode` is stripped from
the URL and the `pg` Pool connects with `ssl: { rejectUnauthorized: false }`
(the pooler presents a cert chain Node won't verify by default). The
runtime also creates tables idempotently on first connect, mirroring
`prisma/schema.prisma` exactly.

For managed schema evolution, Prisma is the canonical tooling:

```bash
npm run db:postgres-schema   # generates prisma/schema.postgres.prisma
npx prisma migrate dev --schema prisma/schema.postgres.prisma   # author migrations
npx prisma migrate deploy --schema prisma/schema.postgres.prisma # apply in prod
```

> **Known deviation (2026-12-22):** Prisma Client is not yet the *runtime*
> driver — the Prisma engine binaries could not be downloaded/verified in the
> build environment where this rebuild was done, so the runtime uses
> `node:sqlite` (dev) and `pg` (prod) behind `server/repository.ts`. The
> Prisma schema is still the canonical model, migrations mirror it, and the
> repository interface is the seam where a PrismaClient implementation can
> replace the driver without touching handlers. Adopting Prisma Client at
> runtime is a small, mechanical follow-up once `prisma generate` runs in a
> normal environment.

## Auth

Supabase Auth, mobile-first sign-in UI (`src/components/AuthScreen.tsx`):
email+password, create account, and magic link. The workspace only opens
for a signed-in session; sign-out is in the header. A production build
without Supabase env shows a configuration error — never fake auth.
On the live project, **email confirmation is currently off** (Supabase's
built-in email sender is heavily rate-limited), so sign-up is instant;
custom SMTP + re-enabling confirmation is on the roadmap.

`server/auth.ts` verifies the Supabase access token on every API request:

- **`AUTH_MODE=supabase`** (production): ES256/RS256 tokens verified against
  the project JWKS (`<SUPABASE_URL>/auth/v1/.well-known/jwks.json`), issuer
  + audience (`authenticated`) + expiry checked; legacy HS256 projects via
  `SUPABASE_JWT_SECRET`. The verified `sub` becomes
  `users.authSubject` (`authProvider='supabase'`).
- **`AUTH_MODE=dev`** (explicit, local only): requests act as
  `DEV_USER_EMAIL`; pair with `VITE_DEV_AUTH=true` to skip the sign-in
  screen. **Refused when `NODE_ENV=production`**, and `VITE_DEV_AUTH` is
  ignored in production builds.

## Evidence file storage

`server/storage.ts` — bytes never live in the database; rows store key +
metadata.

- **`STORAGE_PROVIDER=local`** (dev): base64 upload through the API to
  `UPLOAD_DIR` (default `.data/uploads`), 5 MB cap.
- **`STORAGE_PROVIDER=supabase`** (production): private Supabase Storage
  bucket `evidence`. The API authorizes the business and names the object
  `users/<auth-uid>/businesses/<businessId>/<uuid>-<file>`; the signed-in
  browser uploads directly via supabase-js and bucket RLS policies only
  allow each user their own prefix (see
  [`supabase/migrations/20261222000002_evidence_storage.sql`](supabase/migrations/20261222000002_evidence_storage.sql)).
- **`STORAGE_PROVIDER=s3`** (alternative): S3-compatible storage
  (Cloudflare R2 / AWS S3) via SigV4 presigned PUT. Env: `S3_ENDPOINT`,
  `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_REGION`.

## Deploy (Vercel + Supabase, free-tier friendly)

Full runbook: [`docs/supabase-setup.md`](docs/supabase-setup.md). **Live
since 2026-12-22 at <https://verifi-agent.vercel.app>** — Vercel project
`verifi-agent` (team `naajih`, under biznaajih@gmail.com); pushes to `main`
auto-deploy. How it was deployed:

1. Created the Supabase project `verifi` (ref `rqdfxfvbinkrftrocrhg`,
   eu-west-3); ran both `supabase/migrations/*.sql` files (tables + RLS;
   private `evidence` bucket + policies).
2. Authentication → URL Configuration: Site URL
   `https://verifi-agent.vercel.app`, redirect allowlist
   `https://verifi-agent.vercel.app/**`. Email confirmation turned off for
   now (built-in email rate limit; custom SMTP + re-enable is roadmap).
3. Connected the Vercel Supabase integration, which provisions the
   `POSTGRES_*` env vars; set `AUTH_MODE=supabase`, `SUPABASE_URL`,
   `STORAGE_PROVIDER=supabase`, `VITE_SUPABASE_URL`,
   `VITE_SUPABASE_ANON_KEY` (+ `SUPABASE_JWT_SECRET` only for legacy HS256
   projects). Connection-string precedence in `server/db.ts`:
   `POSTGRES_PRISMA_URL || POSTGRES_URL || SUPABASE_DB_URL || DATABASE_URL`
   (integration first — an older manually-set `DATABASE_URL` is stale and
   intentionally shadowed).
4. Verified live: `GET /api/health` →
   `{"ok":true,"db":"postgres","engine":"rules-v2"}` and instant sign-up
   against the production project. Tests 33/33, production build clean.

## Stellar integration (testnet)

**Proof, anchored. Funds, released by proof.** For the latest persisted
proof pack, the Stellar tab does two real Stellar **testnet** transactions:

1. **Attestation** — SHA-256 over a privacy-minimal payload (business name,
   trust score, per-claim verdicts/scores, fingerprint — no evidence titles,
   no sensitive fields), anchored as the memo hash plus `manageData`
   `verifi:proof` / `verifi:score`. Anyone holding the pack can recompute and
   verify; the chain reveals nothing private.
2. **Proof-based tranche** — up to 100 testnet XLM released in proportion to
   the trust score (below 20/100 nothing moves), memo hash = the same
   attestation hash.

Results are recorded via the API onto the `proof_packs` row and the memory
timeline. Demo accounts are ephemeral Friendbot-funded keypairs generated in
the browser; secrets live only in memory. Production would sign with
founder/investor wallets (e.g. Freighter) and settle in USDC — same payment
operation, issued asset + trustline.

Verified testnet transactions from the earlier demo pack (2026-12-22,
trust score 27/100 under the old scoring):

| Action | Tx | Ledger |
|---|---|---|
| Attestation | [`b5f760f5…fa1cb`](https://stellar.expert/explorer/testnet/tx/b5f760f548e8471e37b5b8c56a12b1e88897b99a52dc311190e31ed10cefa1cb) | 6384826 |
| Tranche (27 XLM) | [`69d7fe12…e3e9`](https://stellar.expert/explorer/testnet/tx/69d7fe1218794846bede9236bb1cd4978ad8157f22ad1e0971e13a023e62e3e9) | 6384829 |

Reproduce: `npm run stellar:demo` (fictional demo data, fresh ephemeral
accounts) or use the Stellar tab with your own pack.

## Roadmap to production

1. ~~Auth provider + sign-in UI~~ — done: Supabase Auth (email/password +
   magic link), JWKS-verified API tokens.
2. ~~Create the Supabase project + deploy~~ — done 2026-12-22: project
   `verifi` (eu-west-3), migrations + RLS applied, live at
   <https://verifi-agent.vercel.app>. Remaining from this item: custom SMTP
   so email confirmation can be re-enabled.
3. **Evidence download endpoint** with signed URLs and per-investor access
   grants (uploads to the private bucket are done).
4. **Shareable proof-pack links** for investors (tokenised, revocable,
   view analytics) instead of copied JSON.
5. **Document intelligence checks**: OCR + LLM extraction as new engine
   checks; bank/CAC/platform API checks.
6. **Payments**: investor tranche in USDC via wallets; founder subscription
   (Paystack/Flutterwave for NGN) once there's willingness to pay.
7. **Hardening**: encrypt `sensitiveFields` at rest, rate limiting, audit
   log export, backups/PITR on the Postgres plan, error tracking.
8. **Prisma Client runtime** adoption (see deviation note above).

## Current limitations (honest)

- Rules-based scoring over founder-entered figures — a founder can type a
  figure the document doesn't show; the engine checks consistency, not
  document truth. OCR/LLM/bank-API checks are the fix, not yet built.
- Deployed and live, but **no real users yet** — the production database
  starts empty and traction is still to be earned.
- Email confirmation is off (built-in Supabase email rate limit), so
  sign-up is instant but unverified until custom SMTP lands and
  confirmation is re-enabled.
- Evidence files can be uploaded to the private bucket but not yet
  downloaded/viewed in-app.
- Proof packs are shared as JSON, not yet as investor links.
- Stellar is testnet-only with ephemeral accounts; no real funds.
- Single-owner businesses; no team/investor roles yet.

## Decisions

Decided 2026-12-22 ("choose the best"): **Supabase all-in-one** — Postgres +
Auth + Storage, free tier. Done the same day: project `verifi` created
(eu-west-3), migrations + RLS applied, Vercel env wired via the Supabase
integration, deployed to <https://verifi-agent.vercel.app> (runbook in
`docs/supabase-setup.md`).

## Demo video & hackathon mapping

▶️ Current-UI demo: v2 re-record in progress, landing at
`docs/demo/verifi-demo-v2.mp4` (recorded against the live production
deploy). Until it lands, the
[earlier demo video](docs/demo/verifi-demo.mp4) (1:53) shows the flow but
with the **pre-rebuild UI**. Captions:
[`docs/demo/captions.srt`](docs/demo/captions.srt).

| Hackathon | Deadline | Verifi angle |
|---|---|---|
| Stellar Hacks: Full Orbit | 2026-12-29 | Proof-pack attestation + tranche on Stellar testnet (built) |
| Open Agentic Web (Cognizant) | 2027-01-11 | Agent network manifest (`public/agent-manifest.json`, draft) |
| BNB Chain Privacy | 2027-01-15 | Selective-disclosure proof packs / confidential figures |
| ContextCon: Remember Everything | 2027-01-17 | Persisted memory + audit traces per business |

Full plan: [`docs/hackathon-plan.md`](docs/hackathon-plan.md).
