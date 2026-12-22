import { describe, expect, it } from 'vitest'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { verifyJwt, verifySupabaseJwt } from './auth.js'
import { newSupabaseFileKey, planSupabaseUpload, presignS3PutUrl } from './storage.js'

const SUPABASE_URL = 'https://testproject.supabase.co'
const ISSUER = `${SUPABASE_URL}/auth/v1`

async function signHs256(claims: Record<string, unknown>, secret: string) {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(secret))
}

describe('JWT auth seam (HS256)', () => {
  const secret = 'test-secret-not-for-production'

  it('accepts a valid HS256 token with an email claim', async () => {
    const token = await signHs256({ sub: 'user-1', email: 'founder@example.com' }, secret)
    await expect(verifyJwt(token, secret)).resolves.toMatchObject({
      email: 'founder@example.com',
    })
  })

  it('rejects a tampered token and an expired token', async () => {
    const token = await signHs256({ sub: 'user-1', email: 'founder@example.com' }, secret)
    await expect(verifyJwt(`${token}x`, secret)).rejects.toThrow(/Invalid token/)
    const expired = await new SignJWT({ sub: 'user-1', email: 'founder@example.com' })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt(Math.floor(Date.now() / 1000) - 7200)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 10)
      .sign(new TextEncoder().encode(secret))
    await expect(verifyJwt(expired, secret)).rejects.toThrow(/expired/)
  })
})

describe('Supabase Auth token verification', () => {
  it('verifies an ES256 token against the project JWKS (iss + aud checked)', async () => {
    const { publicKey, privateKey } = await generateKeyPair('ES256')
    const jwk = await exportJWK(publicKey)
    jwk.kid = 'test-key-1'
    jwk.alg = 'ES256'
    const token = await new SignJWT({
      email: 'founder@example.com',
      user_metadata: { full_name: 'Amina Bello' },
    })
      .setProtectedHeader({ alg: 'ES256', kid: 'test-key-1', typ: 'JWT' })
      .setSubject('11111111-2222-3333-4444-555555555555')
      .setIssuer(ISSUER)
      .setAudience('authenticated')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey)

    const claims = await verifySupabaseJwt(token, {
      supabaseUrl: SUPABASE_URL,
      jwks: { keys: [jwk as Record<string, unknown>] },
    })
    expect(claims.sub).toBe('11111111-2222-3333-4444-555555555555')
    expect(claims.email).toBe('founder@example.com')
    expect(claims.user_metadata?.full_name).toBe('Amina Bello')
  })

  it('rejects a JWKS token from another project (wrong issuer)', async () => {
    const { publicKey, privateKey } = await generateKeyPair('ES256')
    const jwk = await exportJWK(publicKey)
    jwk.kid = 'test-key-1'
    const token = await new SignJWT({ email: 'founder@example.com' })
      .setProtectedHeader({ alg: 'ES256', kid: 'test-key-1' })
      .setSubject('user-1')
      .setIssuer('https://otherproject.supabase.co/auth/v1')
      .setAudience('authenticated')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey)
    await expect(
      verifySupabaseJwt(token, {
        supabaseUrl: SUPABASE_URL,
        jwks: { keys: [jwk as Record<string, unknown>] },
      }),
    ).rejects.toThrow(/Invalid token/)
  })

  it('verifies a legacy HS256 Supabase token only with the JWT secret', async () => {
    const secret = 'legacy-jwt-secret-for-tests'
    const token = await new SignJWT({ email: 'founder@example.com' })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject('user-1')
      .setIssuer(ISSUER)
      .setAudience('authenticated')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode(secret))

    await expect(
      verifySupabaseJwt(token, { supabaseUrl: SUPABASE_URL, jwtSecret: secret }),
    ).resolves.toMatchObject({ email: 'founder@example.com' })
    // Without the secret configured, HS256 must not silently pass.
    await expect(
      verifySupabaseJwt(token, { supabaseUrl: SUPABASE_URL, jwtSecret: '' }),
    ).rejects.toThrow(/SUPABASE_JWT_SECRET/)
    // Anon-role tokens (aud != authenticated) are not user sessions.
    const anon = await new SignJWT({ email: 'founder@example.com' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('user-1')
      .setIssuer(ISSUER)
      .setAudience('anon')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode(secret))
    await expect(
      verifySupabaseJwt(anon, { supabaseUrl: SUPABASE_URL, jwtSecret: secret }),
    ).rejects.toThrow(/Invalid token/)
  })
})

describe('Supabase Storage upload planning', () => {
  it('names objects under the user prefix RLS checks', () => {
    const key = newSupabaseFileKey('uid-123', 'biz-9', 'Bank Statement (Jan).pdf')
    expect(key).toMatch(
      /^users\/uid-123\/businesses\/biz-9\/[0-9a-f-]{36}-Bank_Statement__Jan_\.pdf$/,
    )
    expect(planSupabaseUpload('uid-123', 'biz-9', 'a.pdf')).toMatchObject({
      provider: 'supabase',
      bucket: 'evidence',
    })
    expect(() => planSupabaseUpload(null, 'biz-9', 'a.pdf')).toThrow(/signed-in/)
  })
})

describe('S3 presigned upload URL (SigV4)', () => {
  it('produces a deterministic signed PUT URL for R2/S3-compatible storage', () => {
    const url = presignS3PutUrl({
      endpoint: 'https://acct.r2.cloudflarestorage.com',
      bucket: 'verifi-evidence',
      key: 'businesses/b1/statement.pdf',
      accessKeyId: 'AKIDEXAMPLE',
      secretAccessKey: 'secret-example',
      region: 'auto',
      now: new Date('2026-12-22T10:00:00Z'),
    })
    expect(url).toContain(
      'https://acct.r2.cloudflarestorage.com/verifi-evidence/businesses/b1/statement.pdf?',
    )
    expect(url).toContain('X-Amz-Algorithm=AWS4-HMAC-SHA256')
    expect(url).toContain('X-Amz-Credential=AKIDEXAMPLE%2F20261222%2Fauto%2Fs3%2Faws4_request')
    expect(url).toMatch(/X-Amz-Signature=[0-9a-f]{64}$/)
    // The secret itself must never appear in the URL.
    expect(url).not.toContain('secret-example')
  })
})
