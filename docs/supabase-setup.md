# Supabase setup — Verifi production (Postgres + Auth + Storage)

Chosen stack (2026-12-22): **Supabase all-in-one, free tier** — Postgres for
data, Supabase Auth for sign-in, Supabase Storage for evidence files.
Everything below is a one-time setup; after it, deploys are just Vercel env
vars. No real keys exist in this repo — fill them from the dashboard.

> **Status: done 2026-12-22.** Project `verifi` (ref
> `rqdfxfvbinkrftrocrhg`, eu-west-3) exists with both migrations run, RLS
> on, and the private `evidence` bucket; live at
> <https://verifi-agent.vercel.app> (`GET /api/health` →
> `{"ok":true,"db":"postgres","engine":"rules-v2"}`). The Vercel Supabase
> integration provisions `POSTGRES_*` vars and the app prefers them over
> `DATABASE_URL` (see §6). Email confirmation is currently **off** (built-in
> email rate limit) — custom SMTP + re-enable is the remaining item. The
> steps below remain as the rebuild-from-scratch runbook.

## 1. Create the project

1. supabase.com → **New project** (org: NaajihBiz, name: `verifi`,
   region: closest to Nigeria, e.g. EU West / London; strong DB password —
   save it in a password manager, it is part of `DATABASE_URL`).
2. Wait for provisioning, then collect from **Project Settings**:
   - **API**: Project URL (`https://<project-ref>.supabase.co`),
     anon/publishable key (`sb_publishable_…` or legacy `anon` JWT).
     The secret/service-role key is **not needed** by Verifi — never put it
     in the frontend or Vercel `VITE_*` vars.
   - **Database → Connection string**: the **Transaction pooler** URI
     (port `6543`, host `aws-…pooler.supabase.com`) — serverless functions
     must use the pooler, not the direct `5432` connection.
   - **JWT Keys** (only if the project uses legacy HS256 signing): the JWT
     secret. New projects use asymmetric signing keys and the API verifies
     via JWKS — no secret needed (see §5).

## 2. Create the database tables

Dashboard → **SQL Editor** → run, in order:

1. [`supabase/migrations/20261222000001_verifi_init.sql`](../supabase/migrations/20261222000001_verifi_init.sql)
   — the 7 app tables (`users`, `businesses`, `claims`, `evidence`,
   `verifications`, `proof_packs`, `memory_events`), indexes, and RLS
   enabled with no policies (the API connects as `postgres` and enforces
   ownership in code; direct Data-API access is denied).
2. [`supabase/migrations/20261222000002_evidence_storage.sql`](../supabase/migrations/20261222000002_evidence_storage.sql)
   — private `evidence` bucket (5 MB limit) + per-user RLS policies.

Both files are idempotent (safe to re-run). Equivalent CLI route:
`supabase link --project-ref <ref> && supabase db push`.

> The API also creates tables idempotently on first connect
> (`server/db.ts`), so the app would boot without step 1 — run it anyway so
> RLS is on from the start and schema changes stay reviewable.

## 3. Configure Auth

Dashboard → **Authentication**:

- **Providers → Email**: enabled (default). **Confirm email** is currently
  **off** on the live project (Supabase's built-in email sender is heavily
  rate-limited, so sign-up is instant); ON is safer and the UI handles
  both — re-enable once custom SMTP is configured. Magic links work either
  way.
- **URL Configuration**:
  - Site URL: `https://verifi-agent.vercel.app` (update when a custom
    domain lands).
  - Redirect URLs: add `https://verifi-agent.vercel.app/**` and, for local
    testing against the real project, `http://localhost:5173/**`.
    Magic-link and confirmation emails redirect to the app origin
    (`emailRedirectTo`), which must be in this allowlist.
- Optional: **Email templates** — brand the confirmation/magic-link emails.

## 4. Storage bucket

Created by migration 2 (private, 5 MB). Verify under **Storage → evidence**:
not public, and 4 policies (`evidence: users … own files`). Object keys are
`users/<auth-uid>/businesses/<businessId>/<uuid>-<file>`; RLS only allows a
signed-in user to touch their own `users/<uid>/` prefix. Uploads go
browser → Supabase directly (API authorizes the business and names the key
first). There is no public download; a signed-URL download endpoint is a
roadmap item.

## 5. How token verification works

The browser sends the Supabase access token as `Authorization: Bearer …`.
`server/auth.ts` verifies it per Supabase's documented pattern:

- **Asymmetric signing keys** (current projects): ES256/RS256 verified
  locally against `https://<project-ref>.supabase.co/auth/v1/.well-known/jwks.json`,
  with issuer (`…/auth/v1`), audience (`authenticated`) and expiry checked.
  Only `SUPABASE_URL` is needed server-side.
- **Legacy HS256**: if the project still signs with the shared JWT secret,
  set `SUPABASE_JWT_SECRET` and HS256 tokens are verified with it (same
  issuer/audience checks). Prefer migrating the project to signing keys
  (Project Settings → JWT Keys) and dropping the secret.

The verified `sub` is stored as `users.authSubject` with
`authProvider='supabase'`; all business data hangs off that user row.

## 6. Environment variables

### Vercel (Production + Preview), project `verifi-agent`

| Variable | Value | Notes |
|---|---|---|
| `POSTGRES_PRISMA_URL` / `POSTGRES_URL` | provisioned by the Vercel Supabase integration | **preferred** — the app resolves `POSTGRES_PRISMA_URL \|\| POSTGRES_URL \|\| SUPABASE_DB_URL \|\| DATABASE_URL` (`server/db.ts`), integration first so a stale manual `DATABASE_URL` can't shadow it |
| `DATABASE_URL` | Transaction-pooler URI (port 6543) | fallback only: `postgresql://postgres.<ref>:<db-password>@aws-…pooler.supabase.com:6543/postgres`. `sslmode` is stripped from the URL; the `pg` Pool uses `ssl: { rejectUnauthorized: false }` |
| `AUTH_MODE` | `supabase` | |
| `SUPABASE_URL` | `https://<project-ref>.supabase.co` | server-side JWT issuer/JWKS |
| `SUPABASE_JWT_SECRET` | legacy JWT secret | **only** for HS256 projects; omit otherwise |
| `STORAGE_PROVIDER` | `supabase` | |
| `SUPABASE_STORAGE_BUCKET` | `evidence` | optional; this is the default |
| `VITE_SUPABASE_URL` | same as `SUPABASE_URL` | baked into the frontend at build |
| `VITE_SUPABASE_ANON_KEY` | anon / publishable key | safe in browser; RLS protects data |

`VITE_*` vars are build-time: after changing them, redeploy. Never set
`AUTH_MODE=dev` or `VITE_DEV_AUTH` in Vercel — dev auth is refused in
production builds/server anyway.

### Local development

Zero-setup (SQLite + dev user, no sign-in screen):

```bash
cp .env.example .env   # AUTH_MODE=dev, STORAGE_PROVIDER=local
VITE_DEV_AUTH=true npm run dev
```

Against the real Supabase project instead: set the Vercel table above in
`.env` (use the pooler `DATABASE_URL`, or keep SQLite by leaving
`DATABASE_URL=file:.data/verifi.db` — auth/storage still hit Supabase),
drop `VITE_DEV_AUTH`, and add `http://localhost:5173/**` to the Auth
redirect allowlist (§3).

## 7. Go-live checklist

- [x] Project created (`verifi`, eu-west-3); DB password saved
- [x] Both migrations run (tables + RLS; private `evidence` bucket)
- [x] Auth: Email provider on, Site URL + redirect URLs set (confirmation
      currently off — see §3)
- [x] Vercel env vars set via Supabase integration, deployed; health check
      returns `{"ok":true,"db":"postgres","engine":"rules-v2"}`
- [ ] Sign up with a real email → empty-state onboarding appears
- [ ] Create business → add claim → upload evidence file (check it lands in
      Storage → evidence → `users/<uid>/…`) → run verification → proof pack
- [ ] Sign out / sign in again (password and magic link) → data still there
- [ ] Second account cannot see the first account's businesses or files

## 8. Email code sign-in + Verifi sender branding (2026-12-25)

The UI "Email code" tab sends a 6-digit OTP (`signInWithOtp` +
`verifyOtp({ type: 'email' })`, resend cooldown 60s). For the email to
arrive as **Verifi** (not Biyani — Biyani previously shared this project
before separating to its own Supabase project on 2026-12-24), set on
project `verifi` (`rqdfxfvbinkrftrocrhg`) only — never on the Biyani
project (`sjlgnwfhqobxfrpcxpnq`):

1. **Authentication → Emails → SMTP Settings** (custom SMTP via Resend):
   Sender name `Verifi`, Sender email `noreply@biyani.com.ng` (only
   verified domain available; the display name is what users see),
   host `smtp.resend.com`, port 465, username `resend`, password =
   Resend API key. If custom SMTP is not wanted, disable it to fall
   back to Supabase's default sender instead of a Biyani-branded one.
2. **Authentication → Emails → Magic link or OTP template**:
   Subject `Your Verifi sign-in code`; body:
   `<h2>Your Verifi sign-in code</h2><p>Enter this code to sign in to Verifi:</p><p style="font-size:32px;font-weight:bold;letter-spacing:4px">{{ .Token }}</p><p>This code expires shortly and can only be used once. If you didn't request this code, you can safely ignore this email.</p>`
3. **Authentication → Sign In / Providers → Email**: Email OTP length `6`.
4. Also brand the **Confirm signup** template subject/body as Verifi.
5. Test: request a code at https://verifi-agent.vercel.app, confirm the
   email is from "Verifi", subject as above, contains a 6-digit code,
   and the code signs in.
