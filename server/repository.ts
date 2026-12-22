import { randomUUID } from 'node:crypto'
import {
  BusinessDto,
  ClaimAssessment,
  ClaimCategory,
  ClaimDto,
  EvidenceDto,
  EvidenceKind,
  MemoryEventDto,
  ProofPackContent,
  ProofPackDto,
  VerificationDto,
} from '../shared/domain.js'
import { SqlDb } from './db.js'

/**
 * Repository: all persistence for Verifi behind one interface-shaped module.
 * API handlers and services call these functions only — never SQL directly —
 * so the driver (SQLite dev / Postgres prod today, PrismaClient tomorrow)
 * can change without touching handlers. Every business-scoped read/write is
 * ownership-checked by the caller via getOwnedBusiness().
 */

type Row = Record<string, unknown>

const nowIso = () => new Date().toISOString()
const id = () => randomUUID()

function asIso(v: unknown): string {
  if (v instanceof Date) return v.toISOString()
  return String(v)
}
function asJson<T>(v: unknown, fallback: T): T {
  if (v == null) return fallback
  if (typeof v === 'string') {
    try {
      return JSON.parse(v) as T
    } catch {
      return fallback
    }
  }
  return v as T
}
const asBool = (v: unknown) => v === true || v === 1 || v === '1'
const asNumOrNull = (v: unknown) => (v == null ? null : Number(v))
const asStrOrNull = (v: unknown) => (v == null ? null : String(v))

// ---------------------------------------------------------------- users
export interface UserRow {
  id: string
  email: string
  name: string | null
  authProvider: string
  authSubject: string | null
}

export async function upsertUser(
  db: SqlDb,
  input: { email: string; name?: string; authProvider: string; authSubject?: string },
): Promise<UserRow> {
  const existing = await db.query<Row>('SELECT * FROM users WHERE email = ?', [input.email])
  if (existing[0]) {
    const r = existing[0]
    const user: UserRow = {
      id: String(r.id),
      email: String(r.email),
      name: asStrOrNull(r.name),
      authProvider: String(r.authProvider),
      authSubject: asStrOrNull(r.authSubject),
    }
    // First real sign-in for an email previously seen in dev mode (or a
    // provider change): adopt the verified provider/subject/name.
    if (
      input.authSubject &&
      (user.authSubject !== input.authSubject || user.authProvider !== input.authProvider)
    ) {
      user.authProvider = input.authProvider
      user.authSubject = input.authSubject
      user.name = input.name ?? user.name
      await db.query(
        'UPDATE users SET "authProvider" = ?, "authSubject" = ?, name = ?, "updatedAt" = ? WHERE id = ?',
        [user.authProvider, user.authSubject, user.name, nowIso(), user.id],
      )
    }
    return user
  }
  const user: UserRow = {
    id: id(),
    email: input.email,
    name: input.name ?? null,
    authProvider: input.authProvider,
    authSubject: input.authSubject ?? null,
  }
  const t = nowIso()
  await db.query(
    'INSERT INTO users (id, email, name, "authProvider", "authSubject", "createdAt", "updatedAt") VALUES (?,?,?,?,?,?,?)',
    [user.id, user.email, user.name, user.authProvider, user.authSubject, t, t],
  )
  return user
}

// ---------------------------------------------------------------- businesses
function toBusiness(r: Row): BusinessDto {
  return {
    id: String(r.id),
    name: String(r.name),
    sector: String(r.sector),
    city: String(r.city),
    country: String(r.country),
    foundedYear: Number(r.foundedYear),
    pitch: String(r.pitch),
    sensitiveFields: asJson<Record<string, string>>(r.sensitiveFields, {}),
    isDemo: asBool(r.isDemo),
    createdAt: asIso(r.createdAt),
    updatedAt: asIso(r.updatedAt),
  }
}

export async function listBusinesses(db: SqlDb, ownerId: string): Promise<BusinessDto[]> {
  const rows = await db.query<Row>(
    'SELECT * FROM businesses WHERE "ownerId" = ? ORDER BY "createdAt" ASC',
    [ownerId],
  )
  return rows.map(toBusiness)
}

export async function getOwnedBusiness(
  db: SqlDb,
  ownerId: string,
  businessId: string,
): Promise<BusinessDto | null> {
  const rows = await db.query<Row>(
    'SELECT * FROM businesses WHERE id = ? AND "ownerId" = ?',
    [businessId, ownerId],
  )
  return rows[0] ? toBusiness(rows[0]) : null
}

export async function createBusiness(
  db: SqlDb,
  ownerId: string,
  input: Omit<BusinessDto, 'id' | 'createdAt' | 'updatedAt' | 'isDemo'> & { isDemo?: boolean },
): Promise<BusinessDto> {
  const t = nowIso()
  const business: BusinessDto = {
    ...input,
    id: id(),
    isDemo: input.isDemo ?? false,
    createdAt: t,
    updatedAt: t,
  }
  await db.query(
    `INSERT INTO businesses (id, "ownerId", name, sector, city, country, "foundedYear", pitch,
       "sensitiveFields", "isDemo", "createdAt", "updatedAt") VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      business.id, ownerId, business.name, business.sector, business.city, business.country,
      business.foundedYear, business.pitch, JSON.stringify(business.sensitiveFields),
      business.isDemo, t, t,
    ],
  )
  return business
}

export async function updateBusiness(
  db: SqlDb,
  businessId: string,
  patch: Partial<Omit<BusinessDto, 'id' | 'createdAt' | 'updatedAt' | 'isDemo'>>,
): Promise<void> {
  const sets: string[] = []
  const params: unknown[] = []
  for (const key of ['name', 'sector', 'city', 'country', 'foundedYear', 'pitch'] as const) {
    if (patch[key] !== undefined) {
      sets.push(`"${key}" = ?`)
      params.push(patch[key])
    }
  }
  if (patch.sensitiveFields !== undefined) {
    sets.push('"sensitiveFields" = ?')
    params.push(JSON.stringify(patch.sensitiveFields))
  }
  if (sets.length === 0) return
  sets.push('"updatedAt" = ?')
  params.push(nowIso(), businessId)
  await db.query(`UPDATE businesses SET ${sets.join(', ')} WHERE id = ?`, params)
}

export async function deleteBusiness(db: SqlDb, businessId: string): Promise<void> {
  await db.query('DELETE FROM businesses WHERE id = ?', [businessId])
}

async function touchBusiness(db: SqlDb, businessId: string): Promise<void> {
  await db.query('UPDATE businesses SET "updatedAt" = ? WHERE id = ?', [nowIso(), businessId])
}

// ---------------------------------------------------------------- claims + evidence
function toEvidence(r: Row): EvidenceDto {
  return {
    id: String(r.id),
    claimId: String(r.claimId),
    kind: String(r.kind) as EvidenceKind,
    title: String(r.title),
    detail: String(r.detail),
    value: asNumOrNull(r.value),
    issuedAt: asIso(r.issuedAt).slice(0, 10),
    shareable: asBool(r.shareable),
    fileName: asStrOrNull(r.fileName),
    mimeType: asStrOrNull(r.mimeType),
    sizeBytes: asNumOrNull(r.sizeBytes),
    hasFile: r.fileKey != null,
    createdAt: asIso(r.createdAt),
  }
}

export async function listClaimsWithEvidence(db: SqlDb, businessId: string): Promise<ClaimDto[]> {
  const claimRows = await db.query<Row>(
    'SELECT * FROM claims WHERE "businessId" = ? ORDER BY "createdAt" ASC',
    [businessId],
  )
  if (claimRows.length === 0) return []
  const placeholders = claimRows.map(() => '?').join(',')
  const evidenceRows = await db.query<Row>(
    `SELECT * FROM evidence WHERE "claimId" IN (${placeholders}) ORDER BY "createdAt" ASC`,
    claimRows.map((r) => String(r.id)),
  )
  const byClaim = new Map<string, EvidenceDto[]>()
  for (const r of evidenceRows) {
    const ev = toEvidence(r)
    byClaim.set(ev.claimId, [...(byClaim.get(ev.claimId) ?? []), ev])
  }
  return claimRows.map((r) => ({
    id: String(r.id),
    businessId: String(r.businessId),
    category: String(r.category) as ClaimCategory,
    statement: String(r.statement),
    value: asNumOrNull(r.value),
    unit: asStrOrNull(r.unit),
    createdAt: asIso(r.createdAt),
    evidence: byClaim.get(String(r.id)) ?? [],
  }))
}

export async function createClaim(
  db: SqlDb,
  businessId: string,
  input: { category: ClaimCategory; statement: string; value?: number; unit?: string },
): Promise<string> {
  const claimId = id()
  const t = nowIso()
  await db.query(
    'INSERT INTO claims (id, "businessId", category, statement, value, unit, "createdAt", "updatedAt") VALUES (?,?,?,?,?,?,?,?)',
    [claimId, businessId, input.category, input.statement, input.value ?? null, input.unit ?? null, t, t],
  )
  await touchBusiness(db, businessId)
  return claimId
}

export async function deleteClaim(db: SqlDb, businessId: string, claimId: string): Promise<boolean> {
  const rows = await db.query<Row>('SELECT id FROM claims WHERE id = ? AND "businessId" = ?', [
    claimId,
    businessId,
  ])
  if (!rows[0]) return false
  await db.query('DELETE FROM claims WHERE id = ?', [claimId])
  await touchBusiness(db, businessId)
  return true
}

export async function claimBelongsToBusiness(
  db: SqlDb,
  businessId: string,
  claimId: string,
): Promise<boolean> {
  const rows = await db.query<Row>('SELECT id FROM claims WHERE id = ? AND "businessId" = ?', [
    claimId,
    businessId,
  ])
  return rows.length > 0
}

export interface NewEvidence {
  kind: EvidenceKind
  title: string
  detail: string
  value?: number
  issuedAt: string
  shareable: boolean
  fileKey?: string
  fileName?: string
  mimeType?: string
  sizeBytes?: number
  storageProvider?: string
}

export async function createEvidence(
  db: SqlDb,
  businessId: string,
  claimId: string,
  input: NewEvidence,
): Promise<string> {
  const evidenceId = id()
  const t = nowIso()
  await db.query(
    `INSERT INTO evidence (id, "claimId", kind, title, detail, value, "issuedAt", shareable,
       "fileKey", "fileName", "mimeType", "sizeBytes", "storageProvider", "createdAt", "updatedAt")
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      evidenceId, claimId, input.kind, input.title, input.detail, input.value ?? null,
      input.issuedAt, input.shareable, input.fileKey ?? null, input.fileName ?? null,
      input.mimeType ?? null, input.sizeBytes ?? null, input.storageProvider ?? null, t, t,
    ],
  )
  await touchBusiness(db, businessId)
  return evidenceId
}

export async function updateEvidenceShareable(
  db: SqlDb,
  businessId: string,
  evidenceId: string,
  shareable: boolean,
): Promise<boolean> {
  const rows = await db.query<Row>(
    `SELECT e.id FROM evidence e JOIN claims c ON c.id = e."claimId"
     WHERE e.id = ? AND c."businessId" = ?`,
    [evidenceId, businessId],
  )
  if (!rows[0]) return false
  await db.query('UPDATE evidence SET shareable = ?, "updatedAt" = ? WHERE id = ?', [
    shareable,
    nowIso(),
    evidenceId,
  ])
  await touchBusiness(db, businessId)
  return true
}

export async function deleteEvidence(
  db: SqlDb,
  businessId: string,
  evidenceId: string,
): Promise<boolean> {
  const rows = await db.query<Row>(
    `SELECT e.id FROM evidence e JOIN claims c ON c.id = e."claimId"
     WHERE e.id = ? AND c."businessId" = ?`,
    [evidenceId, businessId],
  )
  if (!rows[0]) return false
  await db.query('DELETE FROM evidence WHERE id = ?', [evidenceId])
  await touchBusiness(db, businessId)
  return true
}

// ---------------------------------------------------------------- verifications
function toVerification(r: Row): VerificationDto {
  return {
    id: String(r.id),
    businessId: String(r.businessId),
    trustScore: Number(r.trustScore),
    engineVersion: String(r.engineVersion),
    results: asJson<ClaimAssessment[]>(r.results, []),
    createdAt: asIso(r.createdAt),
  }
}

export async function latestVerification(
  db: SqlDb,
  businessId: string,
): Promise<VerificationDto | null> {
  const rows = await db.query<Row>(
    'SELECT * FROM verifications WHERE "businessId" = ? ORDER BY "createdAt" DESC LIMIT 1',
    [businessId],
  )
  return rows[0] ? toVerification(rows[0]) : null
}

export async function createVerification(
  db: SqlDb,
  businessId: string,
  input: { trustScore: number; engineVersion: string; results: ClaimAssessment[] },
): Promise<VerificationDto> {
  const verification: VerificationDto = {
    id: id(),
    businessId,
    trustScore: input.trustScore,
    engineVersion: input.engineVersion,
    results: input.results,
    createdAt: nowIso(),
  }
  await db.query(
    'INSERT INTO verifications (id, "businessId", "trustScore", "engineVersion", results, "createdAt") VALUES (?,?,?,?,?,?)',
    [
      verification.id, businessId, verification.trustScore, verification.engineVersion,
      JSON.stringify(verification.results), verification.createdAt,
    ],
  )
  return verification
}

// ---------------------------------------------------------------- proof packs
function toProofPack(r: Row): ProofPackDto {
  return {
    id: String(r.id),
    businessId: String(r.businessId),
    verificationId: asStrOrNull(r.verificationId),
    fingerprint: String(r.fingerprint),
    trustScore: Number(r.trustScore),
    content: asJson<ProofPackContent>(r.payload, undefined as never),
    attestationHash: asStrOrNull(r.attestationHash),
    stellarTxHash: asStrOrNull(r.stellarTxHash),
    stellarLedger: asNumOrNull(r.stellarLedger),
    anchoredAt: r.anchoredAt ? asIso(r.anchoredAt) : null,
    trancheTxHash: asStrOrNull(r.trancheTxHash),
    trancheAmountXlm: asStrOrNull(r.trancheAmountXlm),
    trancheLedger: asNumOrNull(r.trancheLedger),
    trancheAt: r.trancheAt ? asIso(r.trancheAt) : null,
    createdAt: asIso(r.createdAt),
  }
}

export async function listProofPacks(db: SqlDb, businessId: string): Promise<ProofPackDto[]> {
  const rows = await db.query<Row>(
    'SELECT * FROM proof_packs WHERE "businessId" = ? ORDER BY "createdAt" DESC LIMIT 20',
    [businessId],
  )
  return rows.map(toProofPack)
}

export async function getProofPack(
  db: SqlDb,
  businessId: string,
  packId: string,
): Promise<ProofPackDto | null> {
  const rows = await db.query<Row>(
    'SELECT * FROM proof_packs WHERE id = ? AND "businessId" = ?',
    [packId, businessId],
  )
  return rows[0] ? toProofPack(rows[0]) : null
}

export async function createProofPack(
  db: SqlDb,
  businessId: string,
  verificationId: string | null,
  content: ProofPackContent,
): Promise<ProofPackDto> {
  const packId = id()
  const t = nowIso()
  await db.query(
    `INSERT INTO proof_packs (id, "businessId", "verificationId", fingerprint, "trustScore",
       payload, "revealedFields", "createdAt") VALUES (?,?,?,?,?,?,?,?)`,
    [
      packId, businessId, verificationId, content.fingerprint, content.trustScore,
      JSON.stringify(content), JSON.stringify(content.revealedFields), t,
    ],
  )
  const pack = await getProofPack(db, businessId, packId)
  if (!pack) throw new Error('proof pack insert failed')
  return pack
}

export async function recordStellarAnchor(
  db: SqlDb,
  packId: string,
  input: { attestationHash: string; txHash: string; ledger: number },
): Promise<void> {
  await db.query(
    'UPDATE proof_packs SET "attestationHash" = ?, "stellarTxHash" = ?, "stellarLedger" = ?, "anchoredAt" = ? WHERE id = ?',
    [input.attestationHash, input.txHash, input.ledger, nowIso(), packId],
  )
}

export async function recordStellarTranche(
  db: SqlDb,
  packId: string,
  input: { txHash: string; amountXlm: string; ledger: number },
): Promise<void> {
  await db.query(
    'UPDATE proof_packs SET "trancheTxHash" = ?, "trancheAmountXlm" = ?, "trancheLedger" = ?, "trancheAt" = ? WHERE id = ?',
    [input.txHash, input.amountXlm, input.ledger, nowIso(), packId],
  )
}

// ---------------------------------------------------------------- memory events
export async function addMemoryEvent(
  db: SqlDb,
  businessId: string,
  kind: string,
  summary: string,
  metadata?: Record<string, unknown>,
): Promise<void> {
  await db.query(
    'INSERT INTO memory_events (id, "businessId", kind, summary, metadata, "createdAt") VALUES (?,?,?,?,?,?)',
    [id(), businessId, kind, summary, metadata ? JSON.stringify(metadata) : null, nowIso()],
  )
}

export async function listMemoryEvents(
  db: SqlDb,
  businessId: string,
  limit = 100,
): Promise<MemoryEventDto[]> {
  const rows = await db.query<Row>(
    'SELECT * FROM memory_events WHERE "businessId" = ? ORDER BY "createdAt" DESC LIMIT ?',
    [businessId, limit],
  )
  return rows.map((r) => ({
    id: String(r.id),
    kind: String(r.kind),
    summary: String(r.summary),
    createdAt: asIso(r.createdAt),
  }))
}
