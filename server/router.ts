import { z } from 'zod'
import {
  BusinessWorkspaceDto,
  CLAIM_CATEGORIES,
  EVIDENCE_KINDS,
} from '../shared/domain.js'
import { getCurrentUser, HttpError } from './auth.js'
import { getDb, SqlDb } from './db.js'
import * as repo from './repository.js'
import {
  MAX_UPLOAD_BYTES,
  newFileKey,
  planSupabaseUpload,
  presignUpload,
  storageProvider,
  storeLocalFile,
} from './storage.js'
import {
  assessBusiness,
  buildProofPackContent,
  diffRuns,
  ENGINE_VERSION,
  nextActions,
  trustScore,
} from './verification/engine.js'
import { EngineClaim, EngineEvidence } from './verification/checks.js'

/**
 * Framework-agnostic API router. The same handler serves:
 *  - Vercel serverless functions (api/*.ts thin wrappers -> server/http.ts)
 *  - local dev (Vite middleware in vite.config.ts)
 *  - tests (called directly against a temp SQLite database)
 */

export interface ApiResponse {
  status: number
  body: unknown
}

const businessInput = z.object({
  name: z.string().trim().min(2).max(120),
  sector: z.string().trim().min(2).max(120),
  city: z.string().trim().min(1).max(80),
  country: z.string().trim().min(1).max(80),
  foundedYear: z.number().int().min(1900).max(new Date().getFullYear()),
  pitch: z.string().trim().min(10).max(1000),
  sensitiveFields: z.record(z.string().max(80), z.string().max(500)).default({}),
})

const claimInput = z.object({
  category: z.enum(CLAIM_CATEGORIES),
  statement: z.string().trim().min(5).max(300),
  value: z.number().finite().positive().optional(),
  unit: z.string().trim().max(20).optional(),
})

const evidenceInput = z.object({
  kind: z.enum(EVIDENCE_KINDS),
  title: z.string().trim().min(2).max(200),
  detail: z.string().trim().min(2).max(1000),
  value: z.number().finite().nonnegative().optional(),
  issuedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'issuedAt must be YYYY-MM-DD'),
  shareable: z.boolean().default(true),
  fileKey: z.string().max(500).optional(),
  fileName: z.string().max(200).optional(),
  mimeType: z.string().max(120).optional(),
  sizeBytes: z.number().int().nonnegative().max(MAX_UPLOAD_BYTES).optional(),
  storageProvider: z.enum(['local', 's3', 'supabase']).optional(),
})

const uploadInput = z.object({
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.string().max(120).optional(),
  sizeBytes: z.number().int().nonnegative().max(MAX_UPLOAD_BYTES),
  contentBase64: z.string().optional(),
})

const stellarRecordInput = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('anchor'),
    attestationHash: z.string().regex(/^[0-9a-f]{64}$/),
    txHash: z.string().regex(/^[0-9a-f]{64}$/),
    ledger: z.number().int().positive(),
  }),
  z.object({
    kind: z.literal('tranche'),
    txHash: z.string().regex(/^[0-9a-f]{64}$/),
    amountXlm: z.string().regex(/^\d+(\.\d{1,7})?$/),
    ledger: z.number().int().positive(),
  }),
])

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body ?? {})
  if (!result.success) {
    const issue = result.error.issues[0]
    throw new HttpError(400, `${issue.path.join('.') || 'body'}: ${issue.message}`)
  }
  return result.data
}

async function workspace(db: SqlDb, ownerId: string, businessId: string): Promise<BusinessWorkspaceDto> {
  const business = await repo.getOwnedBusiness(db, ownerId, businessId)
  if (!business) throw new HttpError(404, 'Business not found')
  const [claims, latestVerification, proofPacks, memoryEvents] = await Promise.all([
    repo.listClaimsWithEvidence(db, businessId),
    repo.latestVerification(db, businessId),
    repo.listProofPacks(db, businessId),
    repo.listMemoryEvents(db, businessId),
  ])
  const engineClaims: EngineClaim[] = claims.map((c) => ({
    id: c.id, category: c.category, statement: c.statement, value: c.value, unit: c.unit,
  }))
  return {
    business,
    claims,
    latestVerification,
    proofPacks,
    memoryEvents,
    trustScore: latestVerification?.trustScore ?? null,
    nextActions: nextActions(engineClaims, latestVerification?.results ?? []),
    verificationStale: Boolean(
      latestVerification && business.updatedAt > latestVerification.createdAt,
    ),
  }
}

async function runVerification(db: SqlDb, businessId: string) {
  const claims = await repo.listClaimsWithEvidence(db, businessId)
  if (claims.length === 0) {
    throw new HttpError(400, 'Add at least one claim before running verification')
  }
  const engineClaims: EngineClaim[] = claims.map((c) => ({
    id: c.id, category: c.category, statement: c.statement, value: c.value, unit: c.unit,
  }))
  const evidenceByClaim = new Map<string, EngineEvidence[]>(
    claims.map((c) => [
      c.id,
      c.evidence.map((e) => ({
        id: e.id, kind: e.kind, title: e.title, detail: e.detail, value: e.value,
        issuedAt: e.issuedAt, shareable: e.shareable, hasFile: e.hasFile,
      })),
    ]),
  )
  const previous = await repo.latestVerification(db, businessId)
  const results = assessBusiness(engineClaims, evidenceByClaim)
  const verification = await repo.createVerification(db, businessId, {
    trustScore: trustScore(results),
    engineVersion: ENGINE_VERSION,
    results,
  })
  for (const event of diffRuns(previous?.results ?? null, results, engineClaims)) {
    await repo.addMemoryEvent(db, businessId, event.kind, event.summary, {
      verificationId: verification.id,
    })
  }
  return verification
}

export async function handleApiRequest(
  method: string,
  pathname: string,
  body: unknown,
  headers: Record<string, string | string[] | undefined> = {},
): Promise<ApiResponse> {
  try {
    const seg = pathname.split('/').filter(Boolean) // ['api', ...]
    if (seg[0] !== 'api') throw new HttpError(404, 'Not found')
    const route = seg.slice(1)

    if (route.length === 1 && route[0] === 'health' && method === 'GET') {
      // Health must answer even if the database is unreachable.
      let dbStatus: string
      let dbError: string | undefined
      try {
        dbStatus = (await getDb()).dialect
      } catch (e) {
        dbStatus = 'unavailable'
        dbError = String((e as Error)?.message ?? e).replace(/postgres(ql)?:\/\/\S+/g, '[url]').slice(0, 200)
      }
      return { status: 200, body: { ok: true, db: dbStatus, ...(dbError ? { dbError } : {}), engine: ENGINE_VERSION } }
    }

    const db = await getDb()

    const user = await getCurrentUser(db, headers)

    if (route.length === 1 && route[0] === 'me' && method === 'GET') {
      return { status: 200, body: { user: { id: user.id, email: user.email, name: user.name } } }
    }

    if (route.length === 1 && route[0] === 'businesses') {
      if (method === 'GET') {
        return { status: 200, body: { businesses: await repo.listBusinesses(db, user.id) } }
      }
      if (method === 'POST') {
        const input = parse(businessInput, body)
        const business = await repo.createBusiness(db, user.id, input)
        await repo.addMemoryEvent(db, business.id, 'business_created', `Business created: ${business.name}.`)
        return { status: 201, body: await workspace(db, user.id, business.id) }
      }
    }

    if (route[0] === 'businesses' && route[1]) {
      const businessId = route[1]
      const business = await repo.getOwnedBusiness(db, user.id, businessId)
      if (!business) throw new HttpError(404, 'Business not found')
      const rest = route.slice(2)

      if (rest.length === 0) {
        if (method === 'GET') return { status: 200, body: await workspace(db, user.id, businessId) }
        if (method === 'PATCH') {
          const input = parse(businessInput.partial(), body)
          await repo.updateBusiness(db, businessId, input)
          return { status: 200, body: await workspace(db, user.id, businessId) }
        }
        if (method === 'DELETE') {
          await repo.deleteBusiness(db, businessId)
          return { status: 200, body: { deleted: true } }
        }
      }

      if (rest.length === 1 && rest[0] === 'claims' && method === 'POST') {
        const input = parse(claimInput, body)
        await repo.createClaim(db, businessId, input)
        await repo.addMemoryEvent(db, businessId, 'claim_added', `New claim added: "${input.statement}".`)
        return { status: 201, body: await workspace(db, user.id, businessId) }
      }

      if (rest.length === 2 && rest[0] === 'claims' && method === 'DELETE') {
        const ok = await repo.deleteClaim(db, businessId, rest[1])
        if (!ok) throw new HttpError(404, 'Claim not found')
        await repo.addMemoryEvent(db, businessId, 'claim_deleted', 'A claim was deleted.')
        return { status: 200, body: await workspace(db, user.id, businessId) }
      }

      if (rest.length === 3 && rest[0] === 'claims' && rest[2] === 'evidence' && method === 'POST') {
        const claimId = rest[1]
        if (!(await repo.claimBelongsToBusiness(db, businessId, claimId))) {
          throw new HttpError(404, 'Claim not found')
        }
        const input = parse(evidenceInput, body)
        if (
          input.fileKey &&
          !input.fileKey.startsWith(`businesses/${businessId}/`) &&
          !(
            user.authSubject &&
            input.fileKey.startsWith(`users/${user.authSubject}/businesses/${businessId}/`)
          )
        ) {
          throw new HttpError(400, 'fileKey does not belong to this business')
        }
        await repo.createEvidence(db, businessId, claimId, input)
        await repo.addMemoryEvent(
          db, businessId, 'evidence_added',
          `Evidence added: "${input.title}" (${input.kind.replace(/_/g, ' ')})${input.shareable ? '' : ' — kept private'}.`,
        )
        return { status: 201, body: await workspace(db, user.id, businessId) }
      }

      if (rest.length === 2 && rest[0] === 'evidence') {
        if (method === 'PATCH') {
          const input = parse(z.object({ shareable: z.boolean() }), body)
          const ok = await repo.updateEvidenceShareable(db, businessId, rest[1], input.shareable)
          if (!ok) throw new HttpError(404, 'Evidence not found')
          await repo.addMemoryEvent(
            db, businessId, 'evidence_updated',
            `Evidence visibility changed to ${input.shareable ? 'shared' : 'private'}.`,
          )
          return { status: 200, body: await workspace(db, user.id, businessId) }
        }
        if (method === 'DELETE') {
          const ok = await repo.deleteEvidence(db, businessId, rest[1])
          if (!ok) throw new HttpError(404, 'Evidence not found')
          return { status: 200, body: await workspace(db, user.id, businessId) }
        }
      }

      if (rest.length === 1 && rest[0] === 'uploads' && method === 'POST') {
        const input = parse(uploadInput, body)
        if (storageProvider() === 'supabase') {
          // Browser uploads directly to the private Supabase bucket under
          // its own users/<uid>/ prefix (RLS-enforced), then creates the
          // evidence row with the returned key.
          return {
            status: 200,
            body: planSupabaseUpload(user.authSubject, businessId, input.fileName),
          }
        }
        if (storageProvider() === 's3') {
          // Browser PUTs bytes directly to object storage with this URL,
          // then creates the evidence row with the returned key.
          return { status: 200, body: presignUpload(businessId, input.fileName) }
        }
        if (!input.contentBase64) {
          throw new HttpError(400, 'contentBase64 is required for local storage uploads')
        }
        const key = newFileKey(businessId, input.fileName)
        const stored = await storeLocalFile(key, input.contentBase64)
        return { status: 201, body: { key: stored.key, provider: stored.provider } }
      }

      if (rest.length === 1 && rest[0] === 'verify' && method === 'POST') {
        await runVerification(db, businessId)
        return { status: 200, body: await workspace(db, user.id, businessId) }
      }

      if (rest.length === 1 && rest[0] === 'proof-packs') {
        if (method === 'GET') {
          return { status: 200, body: { proofPacks: await repo.listProofPacks(db, businessId) } }
        }
        if (method === 'POST') {
          const input = parse(
            z.object({ reveal: z.record(z.string(), z.boolean()).default({}) }),
            body,
          )
          // A pack must reflect current data: re-verify first if stale/never run.
          const ws = await workspace(db, user.id, businessId)
          const verification =
            !ws.latestVerification || ws.verificationStale
              ? await runVerification(db, businessId)
              : ws.latestVerification
          const claims = await repo.listClaimsWithEvidence(db, businessId)
          const content = buildProofPackContent(
            business,
            claims.map((c) => ({
              id: c.id, category: c.category, statement: c.statement, value: c.value, unit: c.unit,
              evidence: c.evidence.map((e) => ({
                id: e.id, kind: e.kind, title: e.title, detail: e.detail, value: e.value,
                issuedAt: e.issuedAt, shareable: e.shareable, hasFile: e.hasFile,
              })),
            })),
            verification.results,
            input.reveal,
          )
          const pack = await repo.createProofPack(db, businessId, verification.id, content)
          await repo.addMemoryEvent(
            db, businessId, 'pack_generated',
            `Investor proof pack generated (trust score ${pack.trustScore}/100, fingerprint ${pack.fingerprint}).`,
            { proofPackId: pack.id },
          )
          return { status: 201, body: { pack, workspace: await workspace(db, user.id, businessId) } }
        }
      }

      if (rest.length === 3 && rest[0] === 'proof-packs' && rest[2] === 'stellar' && method === 'POST') {
        const pack = await repo.getProofPack(db, businessId, rest[1])
        if (!pack) throw new HttpError(404, 'Proof pack not found')
        const input = parse(stellarRecordInput, body)
        if (input.kind === 'anchor') {
          await repo.recordStellarAnchor(db, pack.id, input)
          await repo.addMemoryEvent(
            db, businessId, 'pack_anchored',
            `Proof pack anchored on Stellar testnet (ledger ${input.ledger}, tx ${input.txHash.slice(0, 12)}…).`,
            { proofPackId: pack.id },
          )
        } else {
          await repo.recordStellarTranche(db, pack.id, input)
          await repo.addMemoryEvent(
            db, businessId, 'tranche_released',
            `Proof-based tranche released: ${input.amountXlm} testnet XLM (ledger ${input.ledger}).`,
            { proofPackId: pack.id },
          )
        }
        return { status: 200, body: await workspace(db, user.id, businessId) }
      }
    }

    throw new HttpError(404, 'Not found')
  } catch (err) {
    if (err instanceof HttpError) {
      return { status: err.status, body: { error: err.message } }
    }
    console.error('API error:', err)
    return { status: 500, body: { error: 'Internal server error' } }
  }
}
