/**
 * Shared domain model for Verifi — used by the API server, the verification
 * engine, and the web client. Keep this file free of runtime dependencies
 * (no Prisma, no React) so it can run anywhere.
 */

export const CLAIM_CATEGORIES = [
  'revenue',
  'customers',
  'operations',
  'compliance',
  'team',
  'impact',
] as const
export type ClaimCategory = (typeof CLAIM_CATEGORIES)[number]

export const EVIDENCE_KINDS = [
  'bank_statement',
  'invoice',
  'receipt',
  'registration',
  'photo',
  'contract',
  'platform_export',
  'testimonial',
  'other',
] as const
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number]

/** How strongly an evidence type can support a claim, 0..1. */
export const EVIDENCE_STRENGTH: Record<EvidenceKind, number> = {
  bank_statement: 0.95,
  registration: 0.9,
  contract: 0.85,
  platform_export: 0.8,
  invoice: 0.75,
  receipt: 0.6,
  photo: 0.45,
  testimonial: 0.35,
  other: 0.3,
}

export type Verdict =
  | 'verified'
  | 'partially_supported'
  | 'weak'
  | 'unsupported'
  | 'contradicted'

export interface BusinessDto {
  id: string
  name: string
  sector: string
  city: string
  country: string
  foundedYear: number
  pitch: string
  sensitiveFields: Record<string, string>
  isDemo: boolean
  createdAt: string
  updatedAt: string
}

export interface EvidenceDto {
  id: string
  claimId: string
  kind: EvidenceKind
  title: string
  detail: string
  value: number | null
  issuedAt: string // ISO date
  shareable: boolean
  fileName: string | null
  mimeType: string | null
  sizeBytes: number | null
  hasFile: boolean
  createdAt: string
}

export interface ClaimDto {
  id: string
  businessId: string
  category: ClaimCategory
  statement: string
  value: number | null
  unit: string | null
  createdAt: string
  evidence: EvidenceDto[]
}

/** One pluggable evidence check's contribution to a claim score. */
export interface CheckResult {
  check: string
  label: string
  /** 0..1 quality for this check. */
  score: number
  /** Points this check can contribute to the 0..100 claim score. */
  weight: number
  /** Points actually contributed (score * weight, rounded to 1dp). */
  points: number
  reasons: string[]
  gaps: string[]
  contradicted?: boolean
}

export interface ClaimAssessment {
  claimId: string
  score: number // 0..100
  verdict: Verdict
  reasons: string[]
  gaps: string[]
  evidenceUsed: string[]
  checks: CheckResult[]
}

export interface VerificationDto {
  id: string
  businessId: string
  trustScore: number
  engineVersion: string
  results: ClaimAssessment[]
  createdAt: string
}

export type MemoryEventKind =
  | 'business_created'
  | 'claim_added'
  | 'claim_deleted'
  | 'evidence_added'
  | 'evidence_updated'
  | 'verification_run'
  | 'score_change'
  | 'pack_generated'
  | 'pack_anchored'
  | 'tranche_released'
  | 'note'

export interface MemoryEventDto {
  id: string
  kind: MemoryEventKind | string
  summary: string
  createdAt: string
}

/** The investor-facing proof pack content (exactly what gets shared). */
export interface ProofPackContent {
  generatedAt: string
  business: {
    name: string
    sector: string
    city: string
    country: string
    foundedYear: number
    pitch: string
  }
  trustScore: number
  claims: Array<{
    statement: string
    category: ClaimCategory
    verdict: Verdict
    score: number
    /** Only shareable evidence is listed; hidden evidence counts toward the score but is not disclosed. */
    evidenceTitles: string[]
    hiddenEvidenceCount: number
  }>
  revealedFields: Record<string, string>
  fingerprint: string
}

export interface ProofPackDto {
  id: string
  businessId: string
  verificationId: string | null
  fingerprint: string
  trustScore: number
  content: ProofPackContent
  attestationHash: string | null
  stellarTxHash: string | null
  stellarLedger: number | null
  anchoredAt: string | null
  trancheTxHash: string | null
  trancheAmountXlm: string | null
  trancheLedger: number | null
  trancheAt: string | null
  createdAt: string
}

/** Everything the client needs to render one business workspace. */
export interface BusinessWorkspaceDto {
  business: BusinessDto
  claims: ClaimDto[]
  latestVerification: VerificationDto | null
  proofPacks: ProofPackDto[]
  memoryEvents: MemoryEventDto[]
  trustScore: number | null
  nextActions: string[]
  /** True when claims/evidence changed after the latest verification run. */
  verificationStale: boolean
}

export function formatValue(v: number, unit?: string | null): string {
  const n = v >= 1000 ? v.toLocaleString('en-NG') : String(v)
  return unit ? `${unit} ${n}` : n
}

export function labelKind(kind: string): string {
  return kind.replace(/_/g, ' ')
}
