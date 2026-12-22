import {
  createLocalJWKSet,
  createRemoteJWKSet,
  decodeProtectedHeader,
  jwtVerify,
  type JWTPayload,
} from 'jose'
import { SqlDb } from './db.js'
import { upsertUser, UserRow } from './repository.js'

/**
 * Auth — Supabase Auth in production, explicit dev mode locally. No fake auth.
 *
 *  AUTH_MODE=supabase (production; default when SUPABASE_URL is set)
 *    Requires `Authorization: Bearer <Supabase access token>`. The token is
 *    verified the way Supabase documents (https://supabase.com/docs/guides/auth/jwts):
 *    - Asymmetric JWT signing keys (current Supabase projects): verified
 *      locally against the project JWKS at
 *      `${SUPABASE_URL}/auth/v1/.well-known/jwks.json` (ES256/RS256),
 *      checking issuer `${SUPABASE_URL}/auth/v1`, audience `authenticated`,
 *      and expiry. No shared secret involved.
 *    - Legacy shared-secret projects (HS256): if SUPABASE_JWT_SECRET is set,
 *      HS256 tokens are verified with it (same issuer/audience checks).
 *      Supabase recommends migrating to signing keys; the secret path exists
 *      only so a legacy project still works.
 *    The verified `sub` becomes users.authSubject (provider "supabase");
 *    businesses are owned by that user row and every handler
 *    ownership-checks.
 *
 *  AUTH_MODE=dev (local only, must be set explicitly)
 *    Requests act as DEV_USER_EMAIL so the product runs with zero setup.
 *    Refused when NODE_ENV=production.
 *
 *  AUTH_MODE=jwt (legacy alias)
 *    HS256 with AUTH_JWT_SECRET — kept for non-Supabase issuers/tests.
 */

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

export interface JwtClaims {
  sub?: string
  email?: string
  name?: string
  exp?: number
  iss?: string
  aud?: string | string[]
  user_metadata?: { full_name?: string; name?: string }
  [key: string]: unknown
}

function toClaims(payload: JWTPayload): JwtClaims {
  const claims = payload as JwtClaims
  if (!claims.email) throw new HttpError(401, 'Token has no email claim')
  if (!claims.sub) throw new HttpError(401, 'Token has no subject claim')
  return claims
}

async function verifyWith(
  token: string,
  key: Parameters<typeof jwtVerify>[1],
  options: { issuer?: string; audience?: string; algorithms: string[] },
): Promise<JwtClaims> {
  try {
    const { payload } = await jwtVerify(token, key, {
      issuer: options.issuer,
      audience: options.audience,
      algorithms: options.algorithms,
    })
    return toClaims(payload)
  } catch (err) {
    if (err instanceof HttpError) throw err
    const code = (err as { code?: string }).code
    if (code === 'ERR_JWT_EXPIRED') throw new HttpError(401, 'Token expired')
    throw new HttpError(401, 'Invalid token')
  }
}

/** HS256 verification with a shared secret (legacy Supabase / AUTH_MODE=jwt). */
export async function verifyJwt(token: string, secret: string): Promise<JwtClaims> {
  return verifyWith(token, new TextEncoder().encode(secret), { algorithms: ['HS256'] })
}

// Remote JWKS is cached by jose (keyed by URL); one set per Supabase project.
const remoteJwks = new Map<string, ReturnType<typeof createRemoteJWKSet>>()
function jwksFor(supabaseUrl: string) {
  const url = `${supabaseUrl.replace(/\/$/, '')}/auth/v1/.well-known/jwks.json`
  let set = remoteJwks.get(url)
  if (!set) {
    set = createRemoteJWKSet(new URL(url))
    remoteJwks.set(url, set)
  }
  return set
}

export interface SupabaseVerifyOptions {
  supabaseUrl?: string
  jwtSecret?: string
  /** Test seam: verify against a local JWKS document instead of fetching. */
  jwks?: { keys: Record<string, unknown>[] }
}

/**
 * Verify a Supabase Auth access token. Algorithm is pinned by token type:
 * HS256 only via the legacy secret, ES256/RS256 only via JWKS — never both.
 */
export async function verifySupabaseJwt(
  token: string,
  options: SupabaseVerifyOptions = {},
): Promise<JwtClaims> {
  const supabaseUrl = (options.supabaseUrl ?? process.env.SUPABASE_URL)?.replace(/\/$/, '')
  const jwtSecret = options.jwtSecret ?? process.env.SUPABASE_JWT_SECRET
  const issuer = supabaseUrl ? `${supabaseUrl}/auth/v1` : undefined

  let alg: string | undefined
  try {
    alg = decodeProtectedHeader(token).alg
  } catch {
    throw new HttpError(401, 'Invalid token')
  }

  if (alg === 'HS256') {
    if (!jwtSecret) {
      throw new HttpError(
        500,
        'Token is HS256 (legacy Supabase signing) but SUPABASE_JWT_SECRET is not configured',
      )
    }
    return verifyWith(token, new TextEncoder().encode(jwtSecret), {
      issuer,
      audience: 'authenticated',
      algorithms: ['HS256'],
    })
  }

  if (alg === 'ES256' || alg === 'RS256') {
    const key = options.jwks
      ? createLocalJWKSet(options.jwks as Parameters<typeof createLocalJWKSet>[0])
      : supabaseUrl
        ? jwksFor(supabaseUrl)
        : null
    if (!key) throw new HttpError(500, 'SUPABASE_URL is not configured')
    return verifyWith(token, key, {
      issuer,
      audience: 'authenticated',
      algorithms: ['ES256', 'RS256'],
    })
  }

  throw new HttpError(401, `Unsupported token algorithm: ${alg ?? 'none'}`)
}

function bearerToken(headers: Record<string, string | string[] | undefined>): string {
  const auth = headers['authorization'] ?? headers['Authorization']
  const value = Array.isArray(auth) ? auth[0] : auth
  if (!value?.startsWith('Bearer ')) throw new HttpError(401, 'Sign in required')
  return value.slice('Bearer '.length)
}

export async function getCurrentUser(
  db: SqlDb,
  headers: Record<string, string | string[] | undefined>,
): Promise<UserRow> {
  const mode =
    process.env.AUTH_MODE ??
    (process.env.SUPABASE_URL
      ? 'supabase'
      : process.env.NODE_ENV === 'production'
        ? 'supabase'
        : 'dev')

  if (mode === 'dev') {
    if (process.env.NODE_ENV === 'production') {
      throw new HttpError(500, 'AUTH_MODE=dev is not allowed in production')
    }
    return upsertUser(db, {
      email: process.env.DEV_USER_EMAIL ?? 'founder@localhost',
      name: process.env.DEV_USER_NAME ?? 'Local founder',
      authProvider: 'dev',
      authSubject: 'local-dev-user',
    })
  }

  if (mode === 'supabase') {
    const claims = await verifySupabaseJwt(bearerToken(headers))
    return upsertUser(db, {
      email: claims.email as string,
      name: claims.user_metadata?.full_name ?? claims.user_metadata?.name ?? claims.name,
      authProvider: 'supabase',
      authSubject: claims.sub,
    })
  }

  if (mode === 'jwt') {
    const secret = process.env.AUTH_JWT_SECRET
    if (!secret) throw new HttpError(500, 'AUTH_JWT_SECRET is not configured')
    const claims = await verifyJwt(bearerToken(headers), secret)
    return upsertUser(db, {
      email: claims.email as string,
      name: claims.name,
      authProvider: process.env.AUTH_PROVIDER ?? 'jwt',
      authSubject: claims.sub,
    })
  }

  throw new HttpError(500, `Unknown AUTH_MODE: ${mode}`)
}
