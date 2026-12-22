import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { BusinessWorkspaceDto } from '../shared/domain.js'
import { resetDbForTests } from './db.js'
import { handleApiRequest } from './router.js'

/**
 * API integration tests against a real (temporary) SQLite database —
 * the full founder flow: empty start -> create business -> claims ->
 * evidence (+ file upload) -> verify -> proof pack -> Stellar record.
 */

const tmp = mkdtempSync(join(tmpdir(), 'verifi-test-'))

beforeAll(async () => {
  process.env.AUTH_MODE = 'dev'
  process.env.DEV_USER_EMAIL = 'founder@test.local'
  process.env.STORAGE_PROVIDER = 'local'
  process.env.UPLOAD_DIR = join(tmp, 'uploads')
  await resetDbForTests(`file:${join(tmp, 'test.db')}`)
})

async function call<T>(method: string, path: string, body?: unknown) {
  const res = await handleApiRequest(method, path, body)
  return { status: res.status, body: res.body as T }
}

describe('Verifi API (real SQLite database)', () => {
  let businessId = ''
  let claimId = ''
  let packId = ''

  it('starts empty — no seeded demo business', async () => {
    const res = await call<{ businesses: unknown[] }>('GET', '/api/businesses')
    expect(res.status).toBe(200)
    expect(res.body.businesses).toEqual([])
  })

  it('creates a real business via the onboarding flow', async () => {
    const res = await call<BusinessWorkspaceDto>('POST', '/api/businesses', {
      name: 'Amina Textiles Ltd',
      sector: 'Textile manufacturing',
      city: 'Kaduna',
      country: 'Nigeria',
      foundedYear: 2021,
      pitch: 'We weave and distribute cotton fabrics to retailers across northern Nigeria.',
      sensitiveFields: { 'CAC registration number': 'RC 1234567' },
    })
    expect(res.status).toBe(201)
    expect(res.body.business.isDemo).toBe(false)
    expect(res.body.claims).toEqual([])
    expect(res.body.trustScore).toBeNull()
    businessId = res.body.business.id
  })

  it('rejects invalid input with 400', async () => {
    const res = await call<{ error: string }>('POST', '/api/businesses', { name: 'x' })
    expect(res.status).toBe(400)
    expect(res.body.error).toBeTruthy()
  })

  it('adds a claim and evidence with an uploaded file', async () => {
    const claimRes = await call<BusinessWorkspaceDto>(
      'POST',
      `/api/businesses/${businessId}/claims`,
      {
        category: 'revenue',
        statement: 'Monthly revenue of NGN 2,000,000 from fabric sales',
        value: 2000000,
        unit: 'NGN',
      },
    )
    expect(claimRes.status).toBe(201)
    claimId = claimRes.body.claims[0].id

    const upload = await call<{ key: string; provider: string }>(
      'POST',
      `/api/businesses/${businessId}/uploads`,
      {
        fileName: 'statement.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 11,
        contentBase64: Buffer.from('fake-pdf-bytes').toString('base64'),
      },
    )
    expect(upload.status).toBe(201)
    expect(upload.body.provider).toBe('local')
    expect(upload.body.key).toContain(`businesses/${businessId}/`)

    const evRes = await call<BusinessWorkspaceDto>(
      'POST',
      `/api/businesses/${businessId}/claims/${claimId}/evidence`,
      {
        kind: 'bank_statement',
        title: 'Business bank statement — December',
        detail: 'Total credits from fabric sales customers in December',
        value: 1950000,
        issuedAt: new Date().toISOString().slice(0, 10),
        shareable: false,
        fileKey: upload.body.key,
        fileName: 'statement.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 11,
        storageProvider: 'local',
      },
    )
    expect(evRes.status).toBe(201)
    expect(evRes.body.claims[0].evidence[0].hasFile).toBe(true)
    expect(evRes.body.claims[0].evidence[0].shareable).toBe(false)
  })

  it('runs verification and persists the run + memory events', async () => {
    const res = await call<BusinessWorkspaceDto>('POST', `/api/businesses/${businessId}/verify`, {})
    expect(res.status).toBe(200)
    expect(res.body.latestVerification).not.toBeNull()
    expect(res.body.trustScore).toBeGreaterThan(50)
    expect(res.body.latestVerification?.results[0].checks).toHaveLength(5)
    expect(res.body.memoryEvents.some((m) => m.kind === 'verification_run')).toBe(true)
    expect(res.body.verificationStale).toBe(false)
  })

  it('generates a persisted proof pack that hides private evidence', async () => {
    const res = await call<{ pack: { id: string; fingerprint: string; content: unknown } }>(
      'POST',
      `/api/businesses/${businessId}/proof-packs`,
      { reveal: {} },
    )
    expect(res.status).toBe(201)
    packId = res.body.pack.id
    const json = JSON.stringify(res.body.pack.content)
    expect(json).not.toContain('Business bank statement')
    expect(json).not.toContain('RC 1234567')
    expect(res.body.pack.fingerprint).toMatch(/^vrf_/)
  })

  it('records a Stellar anchor + tranche against the persisted pack', async () => {
    const anchor = await call<BusinessWorkspaceDto>(
      'POST',
      `/api/businesses/${businessId}/proof-packs/${packId}/stellar`,
      {
        kind: 'anchor',
        attestationHash: 'a'.repeat(64),
        txHash: 'b'.repeat(64),
        ledger: 6384826,
      },
    )
    expect(anchor.status).toBe(200)
    expect(anchor.body.proofPacks[0].stellarTxHash).toBe('b'.repeat(64))
    expect(anchor.body.memoryEvents.some((m) => m.kind === 'pack_anchored')).toBe(true)

    const tranche = await call<BusinessWorkspaceDto>(
      'POST',
      `/api/businesses/${businessId}/proof-packs/${packId}/stellar`,
      { kind: 'tranche', txHash: 'c'.repeat(64), amountXlm: '72', ledger: 6384829 },
    )
    expect(tranche.status).toBe(200)
    expect(tranche.body.proofPacks[0].trancheAmountXlm).toBe('72')
  })

  it('marks verification stale after new evidence, and 404s unknown businesses', async () => {
    const res = await call<BusinessWorkspaceDto>(
      'POST',
      `/api/businesses/${businessId}/claims/${claimId}/evidence`,
      {
        kind: 'invoice',
        title: 'December invoice batch',
        detail: 'Invoices for fabric sales in December',
        value: 2010000,
        issuedAt: new Date().toISOString().slice(0, 10),
        shareable: true,
      },
    )
    expect(res.body.verificationStale).toBe(true)

    const missing = await call<{ error: string }>('GET', '/api/businesses/does-not-exist')
    expect(missing.status).toBe(404)
  })

  it('health endpoint reports the database dialect', async () => {
    const res = await call<{ ok: boolean; db: string }>('GET', '/api/health')
    expect(res.body).toMatchObject({ ok: true, db: 'sqlite' })
  })
})
